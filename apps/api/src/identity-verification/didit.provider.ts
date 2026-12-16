import { createHmac, timingSafeEqual } from "node:crypto";
import { IdentityProviderError, type DocumentPerson, type ExpectedDocumentPerson, type IdentityDecision, type IdentityProvider } from "./identity-provider";

const API = "https://verification.didit.me/v3";
const TIMEOUT_MS = 10_000;
/** Il webhook è valido solo se firmato da meno di 5 minuti (come consiglia Didit). */
const WEBHOOK_TOLERANCE_SECONDS = 300;

/**
 * Didit (didit.me): documento (CIE, patente, passaporto) + selfie con prova
 * di vita, su una pagina ospitata da Didit. Chiavi su Render:
 * `DIDIT_API_KEY`, `DIDIT_WORKFLOW_ID` (il flusso "documento + selfie"
 * creato nella console Didit) e `DIDIT_WEBHOOK_SECRET`. Foto e selfie
 * restano a Didit: noi leggiamo solo l'esito e i dati per il confronto.
 * `DIDIT_MANUAL_WORKFLOW_ID` (facoltativo): il flusso del controllo a mano,
 * documento + foto con il documento in mano, senza prova di vita né confronto
 * del volto, che finisce sempre "In Review" per una persona
 * (docs/changelog/2026-12-10-verifica-a-mano.md).
 */
export class DiditIdentityProvider implements IdentityProvider {
  readonly name = "didit";

  constructor(
    private readonly apiKey: string,
    private readonly workflowId: string,
    private readonly webhookSecret: string | null,
    /**
     * `DIDIT_SANDBOX=true` su Render con la chiave di un'applicazione Didit
     * in modalità prova: Didit approva con dati finti (sempre nato il
     * 15/06/1990), quindi il nostro confronto con i dati fiscali fallirebbe
     * sempre (docs/CHANGELOG.md §272). Da togliere con la chiave vera.
     */
    readonly sandbox = false,
    private readonly manualWorkflowId: string | null = null,
    /** Solo per le prove nel browser: un finto Didit su localhost (`E2E_DIDIT_URL`, identity-provider-env.ts). */
    private readonly apiBase: string = API,
    /**
     * `DIDIT_ORG_ID` e `DIDIT_APP_ID` (non segreti, dall'indirizzo della
     * console): il link "Apri le foto del documento" in Admin apre subito la
     * verifica di quella persona invece della pagina iniziale della console
     * (Luca 16/12/2026, docs/changelog/2026-12-16-controllo-a-mano-scritta-admin.md).
     */
    private readonly consoleApp: { orgId: string; appId: string } | null = null,
  ) {}

  get manualAvailable(): boolean {
    return this.manualWorkflowId !== null;
  }

  consoleUrl(sessionId: string): string | null {
    if (this.consoleApp && /^[\w-]+$/.test(sessionId)) {
      return `https://business.didit.me/it/console/${this.consoleApp.orgId}/${this.consoleApp.appId}/kyc/verifications/${sessionId}`;
    }
    return "https://business.didit.me";
  }

  private async call(path: string, init?: RequestInit): Promise<Record<string, unknown>> {
    let response: Response;
    try {
      response = await fetch(`${this.apiBase}${path}`, {
        ...init,
        headers: { "x-api-key": this.apiKey, "Content-Type": "application/json", Accept: "application/json", ...init?.headers },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      throw new IdentityProviderError(`Didit non raggiungibile: ${error instanceof Error ? error.message : String(error)}`);
    }
    const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    if (!response.ok || !body) {
      const detail = diditErrorDetail(body);
      throw new IdentityProviderError(`Didit ${path}: risposta ${response.status}${detail ? ` (${detail})` : ""}`);
    }
    return body;
  }

  /**
   * I due flussi configurati su Render esistono in Didit e sono pubblicati?
   * `GET /v3/workflows/` (docs.didit.me/management-api/workflows/list): il
   * `workflow_id` è l'ID fisso del flusso, `uuid` quello di una sola versione
   * (docs/changelog/2026-12-15-motivo-didit-e-controllo-flussi.md).
   */
  async checkWorkflows(): Promise<string[]> {
    const items: Record<string, unknown>[] = [];
    for (let offset = 0; offset < 500; offset += 100) {
      const page = await this.call(`/workflows/?limit=100&offset=${offset}`);
      const results = Array.isArray(page.results) ? (page.results as Record<string, unknown>[]) : [];
      items.push(...results);
      if (!page.next || results.length === 0) break;
    }
    const problems = workflowProblems(items, [
      { label: "selfie", id: this.workflowId, variable: "DIDIT_WORKFLOW_ID" },
      ...(this.manualWorkflowId ? [{ label: "controllo a mano", id: this.manualWorkflowId, variable: "DIDIT_MANUAL_WORKFLOW_ID" }] : []),
    ]);
    // Con un problema si elencano i flussi che questa chiave vede davvero:
    // l'ID giusto da copiare si legge lì (docs/changelog/2026-12-16-controlla-ora.md).
    return problems.length ? [...problems, workflowsSeen(items)] : problems;
  }

  async createSession(input: { reference: string; callbackUrl: string; expected?: ExpectedDocumentPerson; manualReview?: boolean }): Promise<{ sessionId: string; url: string }> {
    if (input.manualReview && !this.manualWorkflowId) throw new IdentityProviderError("Didit: flusso del controllo a mano non configurato.");
    // Didit confronta anche lui nome e data con il documento e lo segnala negli avvisi.
    // Non in prova: Didit restituisce sempre la stessa data di nascita finta
    // (15/06/1990) e rifiuterebbe ogni verifica per "data diversa" (§277).
    const expected = this.sandbox ? undefined : input.expected;
    const expectedDetails = expected
      ? Object.fromEntries(
          Object.entries({ first_name: expected.firstName, last_name: expected.lastName, date_of_birth: expected.dateOfBirth?.slice(0, 10) }).filter(([, value]) => !!value),
        )
      : {};
    const body = await this.call("/session/", {
      method: "POST",
      body: JSON.stringify({
        workflow_id: input.manualReview ? this.manualWorkflowId : this.workflowId,
        vendor_data: input.reference,
        callback: input.callbackUrl,
        language: "it",
        ...(Object.keys(expectedDetails).length > 0 ? { expected_details: expectedDetails } : {}),
      }),
    });
    const sessionId = body.session_id;
    const url = body.url;
    if (typeof sessionId !== "string" || typeof url !== "string") throw new IdentityProviderError("Didit: sessione senza id o link.");
    return { sessionId, url };
  }

  async getDecision(sessionId: string): Promise<IdentityDecision> {
    const body = await this.call(`/session/${encodeURIComponent(sessionId)}/decision/`);
    return diditDecision(body);
  }

  /**
   * `PATCH /v3/session/{id}/update-status/` (docs.didit.me/sessions-api/update-status):
   * la decisione presa in Admin arriva anche nella console, con il motivo
   * nel registro della sessione. Stesso esito già presente = nessun cambio.
   */
  async updateStatus(sessionId: string, status: "Approved" | "Declined", comment: string): Promise<void> {
    const path = `/session/${encodeURIComponent(sessionId)}/update-status/`;
    let response: Response;
    try {
      response = await fetch(`${this.apiBase}${path}`, {
        method: "PATCH",
        headers: { "x-api-key": this.apiKey, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ new_status: status, comment }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      throw new IdentityProviderError(`Didit non raggiungibile: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (!response.ok) throw new IdentityProviderError(`Didit ${path}: risposta ${response.status}`);
  }

  /** `DELETE /v3/session/{id}/delete/` (docs.didit.me/console/data-retention): 404 = già cancellata. */
  async deleteSession(sessionId: string, erasure: boolean): Promise<void> {
    const path = `/session/${encodeURIComponent(sessionId)}/delete/`;
    let response: Response;
    try {
      response = await fetch(`${this.apiBase}${path}`, {
        method: "DELETE",
        headers: { "x-api-key": this.apiKey, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ deletion_instruction: erasure ? "privacy_erasure" : "operational_session_delete" }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      throw new IdentityProviderError(`Didit non raggiungibile: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (!response.ok && response.status !== 404) throw new IdentityProviderError(`Didit ${path}: risposta ${response.status}`);
  }

  verifyWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>, now: Date = new Date()): string | null {
    if (!this.webhookSecret) return null;
    const header = (name: string) => {
      const value = headers[name];
      return Array.isArray(value) ? value[0] : value;
    };
    const timestamp = Number(header("x-timestamp"));
    if (!Number.isFinite(timestamp) || Math.abs(now.getTime() / 1000 - timestamp) > WEBHOOK_TOLERANCE_SECONDS) return null;
    const raw = rawBody.toString("utf8");
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return null;
    }
    const sign = (content: string) => createHmac("sha256", this.webhookSecret as string).update(content, "utf8").digest("hex");
    const signatureV2 = header("x-signature-v2");
    const signature = header("x-signature");
    const valid = (signatureV2 && safeEqual(signatureV2, sign(canonicalJson(parsed)))) || (signature && safeEqual(signature, sign(raw)));
    if (!valid) return null;
    const sessionId = (parsed as Record<string, unknown>)?.session_id;
    return typeof sessionId === "string" ? sessionId : null;
  }
}

/**
 * Il motivo che Didit scrive in una risposta d'errore, corto e senza i valori
 * mandati: `detail`, oppure "campo: messaggio" per gli errori dei campi.
 */
export function diditErrorDetail(body: Record<string, unknown> | null): string | null {
  if (!body) return null;
  const text = (value: unknown): string | null => (typeof value === "string" ? value : Array.isArray(value) ? value.filter((v) => typeof v === "string").join(" ") : null);
  const parts =
    typeof body.detail === "string"
      ? [body.detail]
      : Object.entries(body)
          .map(([key, value]) => (text(value) ? `${key}: ${text(value)}` : null))
          .filter((part): part is string => !!part);
  const joined = parts.join("; ").replace(/\s+/g, " ").trim();
  return joined ? joined.slice(0, 200) : null;
}

/** Cosa non va nei flussi configurati, in parole semplici (vuoto se va tutto bene). */
/** I flussi che la chiave vede: nome, ID del flusso e stato, al massimo 10. */
export function workflowsSeen(items: Record<string, unknown>[]): string {
  if (items.length === 0) return "Questa chiave non vede nessun flusso in Didit.";
  const list = items
    .filter((item) => item.is_archived !== true)
    .slice(0, 10)
    .map((item) => `${typeof item.workflow_label === "string" ? item.workflow_label : typeof item.name === "string" ? item.name : "senza nome"} = ${String(item.workflow_id ?? "?")} (${String(item.status ?? "?")})`);
  return `Flussi che questa chiave vede: ${list.join("; ")}.`;
}

export function workflowProblems(items: Record<string, unknown>[], wanted: { label: string; id: string; variable: string }[]): string[] {
  const problems: string[] = [];
  for (const flow of wanted) {
    const group = items.filter((item) => item.workflow_id === flow.id && item.is_archived !== true);
    if (group.some((item) => item.status === "published")) continue;
    const version = items.find((item) => item.uuid === flow.id);
    if (group.length > 0) problems.push(`Il flusso del ${flow.label} non è pubblicato in Didit: pubblicalo (${flow.variable}).`);
    else if (version && typeof version.workflow_id === "string")
      problems.push(`${flow.variable} è l'ID di una sola versione del flusso del ${flow.label}: usa l'ID del flusso, ${version.workflow_id}.`);
    else problems.push(`Il flusso del ${flow.label} (${flow.variable}) non esiste nell'app Didit di questa chiave: copia l'ID giusto dalla console.`);
  }
  return problems;
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a.trim().toLowerCase());
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** JSON con chiavi ordinate e senza spazi, come lo firma Didit per `X-Signature-V2`. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.keys(value as Record<string, unknown>)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson((value as Record<string, unknown>)[key])}`);
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

const str = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value.trim() : null);

const OUTCOMES: Record<string, IdentityDecision["outcome"]> = {
  approved: "APPROVED",
  declined: "DECLINED",
  "in review": "REVIEW",
  abandoned: "EXPIRED",
  expired: "EXPIRED",
  "kyc expired": "EXPIRED",
  "not started": "IN_PROGRESS",
  "in progress": "IN_PROGRESS",
  "awaiting user": "IN_PROGRESS",
  resubmitted: "IN_PROGRESS",
};

/** Avvisi di Didit (`warnings[]`, a livello di sessione e di ogni controllo): solo i codici, mai i dati della persona. */
function diditWarnings(body: Record<string, unknown>): string[] {
  const codes = new Set<string>();
  const collect = (value: unknown) => {
    if (!Array.isArray(value)) return;
    for (const warning of value) {
      // Gli avvisi solo informativi non pesano sull'esito.
      if (str((warning as Record<string, unknown> | null)?.log_type)?.toLowerCase() === "information") continue;
      const code = str((warning as Record<string, unknown> | null)?.risk) ?? str((warning as Record<string, unknown> | null)?.short_description);
      if (code) codes.add(code);
    }
  };
  const decision = (body.decision as Record<string, unknown> | undefined) ?? body;
  collect(decision.warnings);
  for (const key of ["id_verifications", "liveness_checks", "face_matches", "id_verification", "liveness", "face_match"]) {
    const value = decision[key];
    for (const item of Array.isArray(value) ? value : value ? [value] : []) collect((item as Record<string, unknown>).warnings);
  }
  return [...codes].slice(0, 10);
}

/** Risposta "decision" di Didit → esito per il sito. */
export function diditDecision(body: Record<string, unknown>): IdentityDecision {
  const providerStatus = str(body.status) ?? "Unknown";
  // Didit scrive lo stato a volte "In Review", a volte "IN_REVIEW": si confronta senza maiuscole né trattini bassi.
  const outcome = OUTCOMES[providerStatus.toLowerCase().replace(/_/g, " ")] ?? "PROCESSING";
  const list = body.id_verifications ?? (body.decision as Record<string, unknown> | undefined)?.id_verifications;
  const single = body.id_verification ?? (body.decision as Record<string, unknown> | undefined)?.id_verification;
  const entry = (Array.isArray(list) ? list[0] : single) as Record<string, unknown> | undefined;
  const person: DocumentPerson | null = entry
    ? {
        firstName: str(entry.first_name),
        lastName: str(entry.last_name),
        dateOfBirth: str(entry.date_of_birth),
        personalNumber: str(entry.personal_number) ?? str(entry.tax_number),
        documentNumber: str(entry.document_number),
        expiresAt: (str(entry.expiration_date) ?? str(entry.date_of_expiry))?.slice(0, 10) ?? null,
      }
    : null;
  const warnings = diditWarnings(body);
  const documentExpiresAt = person?.expiresAt ?? null;
  const reviewerNote = outcome === "DECLINED" ? diditReviewerNote(body) : null;
  return { providerStatus, outcome, person, warnings, reason: diditReason(warnings), documentExpiresAt, reviewerNote };
}

const REVIEWER_NOTE_MAX = 300;

/**
 * Commento dell'ultimo rifiuto a mano (`reviews[]`: `new_status`, `comment`,
 * `created_at`, docs.didit.me "Retrieve session"). Solo testo semplice e
 * corto: arriva da una persona del nostro team ma finisce in pagina e in email.
 */
export function diditReviewerNote(body: Record<string, unknown>): string | null {
  const list = body.reviews ?? (body.decision as Record<string, unknown> | undefined)?.reviews;
  if (!Array.isArray(list)) return null;
  const declines = list
    .map((item) => item as Record<string, unknown> | null)
    .filter((item) => item && str(item.new_status)?.toLowerCase().replace(/_/g, " ") === "declined" && str(item.comment))
    .sort((a, b) => String(a!.created_at ?? "").localeCompare(String(b!.created_at ?? "")));
  const comment = str(declines.at(-1)?.comment);
  if (!comment) return null;
  // eslint-disable-next-line no-control-regex
  const clean = comment.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  if (!clean) return null;
  return clean.length > REVIEWER_NOTE_MAX ? `${clean.slice(0, REVIEWER_NOTE_MAX - 1)}…` : clean;
}

/**
 * Motivo del rifiuto per il professionista, dal primo avviso riconosciuto
 * (codici di Didit, docs.didit.me "warnings"; miglioria scelta dall'utente,
 * docs/CHANGELOG.md §272). Frasi brevi che dicono cosa rifare; l'ordine
 * conta: prima i motivi che non si risolvono rifacendo la foto.
 */
const REASONS: [RegExp, string][] = [
  [/MINIMUM_AGE|AGE_BELOW/, "Per lavorare sul sito serve avere almeno 18 anni."],
  [/DOCUMENT_EXPIRED/, "Il documento è scaduto: rifai la verifica con un documento valido."],
  [/DUPLICATED|BLOCKLIST/, "Questo documento o questo volto risultano già usati per un altro account: scrivici dalla pagina Contatti."],
  [/SCREEN_CAPTURE|PRINTED_COPY|PUBLIC_DOCUMENT|PORTRAIT_MANIPULATION/, "Serve il documento originale: non una foto presa da uno schermo né una fotocopia."],
  [/NOT_SUPPORTED|COULD_NOT_RECOGNIZE|COULD_NOT_DETECT_DOCUMENT_TYPE|HAS_NO_PORTRAIT/, "Documento non riconosciuto: usa carta d'identità, patente o passaporto."],
  [/SIDES_MISMATCH/, "Fronte e retro non erano dello stesso documento: rifai la verifica fotografando lo stesso documento."],
  [/MISMATCH_WITH_PROVIDED|NAME_DIFFERENT|DATA_MISMATCH_BETWEEN/, "Il documento non coincide con i dati fiscali: se c'è un errore correggilo scrivendoli come sul documento, poi rifai la verifica."],
  [/FACE_MATCH|FACE_SIMILARITY/, "Il selfie non somiglia abbastanza alla foto del documento: rifallo con il viso ben illuminato, senza occhiali né cappello."],
  [/LIVENESS|NO_FACE|MULTIPLE_FACES|FACE_ATTACK|CAPTURED_DOCUMENT/, "Il selfie non è riuscito: rifallo da solo, guardando la fotocamera, con il viso ben illuminato."],
  [/BLURRY|RESOLUTION|QUALITY_TOO_LOW/, "La foto del documento era sfocata: rifalla tenendo fermo il telefono."],
  [/TOO_DARK|TOO_BRIGHT/, "Troppa o poca luce sul documento: rifai la foto con una luce uniforme, senza riflessi."],
  [/NOT_FULLY_VISIBLE|OCCLUSION/, "Il documento non si vedeva per intero: inquadralo tutto, senza dita sopra."],
  // Righe o codici del documento non letti: quasi sempre è la foto.
  [/NOT_DETECTED|VALIDATION_FAILED/, "Non siamo riusciti a leggere i dati del documento: rifai la foto più nitida, con buona luce e senza riflessi."],
  // Dati letti ma che non tornano tra loro (date, numeri, firma): rifare la foto di solito non basta.
  [/INVALID_DATE|FORMAT_MISMATCH|NOT_SAME|DATA_INCONSISTENT|SIGNATURE_INVALID/, "I dati del documento non tornano tra loro (date o numeri): rifai la verifica con un documento integro e valido, oppure con un altro documento."],
];

export function diditReason(warnings: string[]): string | null {
  for (const [pattern, reason] of REASONS) if (warnings.some((code) => pattern.test(code))) return reason;
  return null;
}
