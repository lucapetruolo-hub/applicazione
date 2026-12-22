import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DiditIdentityProvider, canonicalJson, diditDecision, diditErrorDetail, diditReason, diditReviewerNote, workflowProblems, workflowsSeen } from "./didit.provider";
import { matchDocumentToFiscal } from "./identity-match";
import { IdentityProviderError } from "./identity-provider";
import { parseRepresentativeLinkToken, representativeLinkToken, representativeLinkValid } from "./representative-link-token";
import { diditConsoleApp, e2eDiditUrl, identityVerificationNeeded } from "./identity-provider-env";
import { EXPIRED_BADGE_REASON, IdentityVerificationService, SANDBOX_BADGE_REASON, STANDBY_PROVIDER_STATUS, badgeOverTime, documentExpiry, expectedPerson, startOfRomeDay, profileSetupMissing, reminderDue, setupReminderDue } from "./identity-verification.service";

/** Verifica di documento e selfie con Didit (docs/CHANGELOG.md §253). */
describe("Didit", () => {
  const secret = "whsec_prova";
  const provider = new DiditIdentityProvider("key", "workflow", secret);
  const now = new Date("2026-10-14T20:00:00Z");
  const timestamp = String(Math.floor(now.getTime() / 1000));
  const body = JSON.stringify({ session_id: "sess-1", status: "Approved", webhook_type: "status.updated", decision: { b: 1, a: "è" } });

  it("accetta solo webhook firmati e recenti", () => {
    const raw = createHmac("sha256", secret).update(body).digest("hex");
    expect(provider.verifyWebhook(Buffer.from(body), { "x-signature": raw, "x-timestamp": timestamp }, now)).toBe("sess-1");
    const v2 = createHmac("sha256", secret).update(canonicalJson(JSON.parse(body))).digest("hex");
    expect(provider.verifyWebhook(Buffer.from(body), { "x-signature-v2": v2, "x-timestamp": timestamp }, now)).toBe("sess-1");
    expect(provider.verifyWebhook(Buffer.from(body), { "x-signature": "0".repeat(64), "x-timestamp": timestamp }, now)).toBeNull();
    const old = String(Math.floor(now.getTime() / 1000) - 600);
    expect(provider.verifyWebhook(Buffer.from(body), { "x-signature": raw, "x-timestamp": old }, now)).toBeNull();
    expect(new DiditIdentityProvider("key", "workflow", null).verifyWebhook(Buffer.from(body), { "x-signature": raw, "x-timestamp": timestamp }, now)).toBeNull();
  });

  it("JSON canonico con chiavi ordinate", () => {
    expect(canonicalJson({ b: 1, a: [{ d: null, c: "è" }] })).toBe('{"a":[{"c":"è","d":null}],"b":1}');
  });

  it("legge esito e dati del documento", () => {
    const decision = diditDecision({
      status: "Approved",
      id_verifications: [{ first_name: "Mario", last_name: "Rossi", date_of_birth: "1980-01-01", personal_number: "RSSMRA80A01H501U" }],
    });
    expect(decision.outcome).toBe("APPROVED");
    expect(decision.person).toEqual({ firstName: "Mario", lastName: "Rossi", dateOfBirth: "1980-01-01", personalNumber: "RSSMRA80A01H501U", documentNumber: null, expiresAt: null });
    expect(diditDecision({ status: "Declined" }).outcome).toBe("DECLINED");
    expect(diditDecision({ status: "In Review" }).outcome).toBe("REVIEW");
    expect(diditDecision({ status: "Abandoned" }).outcome).toBe("EXPIRED");
    expect(diditDecision({ status: "In Progress" }).outcome).toBe("IN_PROGRESS");
    // Lo stato può arrivare anche in maiuscolo con il trattino basso.
    expect(diditDecision({ status: "APPROVED" }).outcome).toBe("APPROVED");
    expect(diditDecision({ status: "IN_REVIEW" }).outcome).toBe("REVIEW");
  });

  it("motivo per il professionista dai codici degli avvisi", () => {
    expect(diditReason(["IMAGE_TOO_BLURRY"])).toContain("sfocata");
    expect(diditReason(["IMAGE_TOO_BLURRY", "DOCUMENT_EXPIRED"])).toContain("scaduto");
    expect(diditReason(["LOW_FRONT_CAMERA_FACE_MATCH_SIMILARITY"])).toContain("selfie");
    expect(diditReason(["POSSIBLE_DUPLICATED_USER"])).toContain("già usati");
    // Foto illeggibile e dati incoerenti hanno due messaggi diversi.
    expect(diditReason(["MRZ_NOT_DETECTED"])).toContain("rifai la foto");
    expect(diditReason(["DATA_INCONSISTENT"])).toContain("non tornano tra loro");
    // Con una foto sfocata conta prima la foto: i dati incoerenti possono venire da lì.
    expect(diditReason(["IMAGE_TOO_BLURRY", "DATA_INCONSISTENT"])).toContain("sfocata");
    expect(diditReason(["DOB_MISMATCH_WITH_PROVIDED"])).toContain("dati fiscali");
    expect(diditReason(["CODICE_SCONOSCIUTO"])).toBeNull();
    // Gli avvisi solo informativi non contano.
    expect(diditDecision({ status: "Declined", warnings: [{ risk: "DOCUMENT_BACK_SIDE_NOT_AVAILABLE", log_type: "information" }] }).warnings).toEqual([]);
  });

  it("controllo a mano: usa il suo flusso, e senza flusso configurato non parte", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ session_id: "s1", url: "https://verify.didit.me/s1" }), { status: 201 }));
    const withManual = new DiditIdentityProvider("key", "workflow", secret, false, "workflow-a-mano");
    expect(withManual.manualAvailable).toBe(true);
    await withManual.createSession({ reference: "pp-1", callbackUrl: "https://x/ritorno", manualReview: true });
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)).workflow_id).toBe("workflow-a-mano");
    await withManual.createSession({ reference: "pp-1", callbackUrl: "https://x/ritorno" });
    expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body)).workflow_id).toBe("workflow");
    expect(provider.manualAvailable).toBe(false);
    await expect(provider.createSession({ reference: "pp-1", callbackUrl: "https://x/ritorno", manualReview: true })).rejects.toThrow("non configurato");
    fetchMock.mockRestore();
  });

  it("manda a Didit nome e data attesi, così confronta anche lui", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ session_id: "s1", url: "https://verify.didit.me/s1" }), { status: 201 }));
    await provider.createSession({ reference: "pp-1", callbackUrl: "https://x/ritorno", expected: { firstName: "Mario", lastName: "Rossi", dateOfBirth: "1980-01-01" } });
    const sent = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(sent.expected_details).toEqual({ first_name: "Mario", last_name: "Rossi", date_of_birth: "1980-01-01" });
    // In prova niente dati attesi: la data finta di Didit farebbe rifiutare tutto.
    await new DiditIdentityProvider("key", "workflow", secret, true).createSession({ reference: "pp-1", callbackUrl: "https://x/ritorno", expected: { firstName: "Mario", lastName: "Rossi", dateOfBirth: "1980-01-01" } });
    expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body)).expected_details).toBeUndefined();
    fetchMock.mockRestore();
  });

  it("legge i codici degli avvisi che spiegano un rifiuto", () => {
    const decision = diditDecision({
      status: "Declined",
      id_verifications: [{ status: "Declined", warnings: [{ risk: "DOCUMENT_EXPIRED", short_description: "Documento scaduto" }] }],
      face_matches: [{ warnings: [{ risk: "LOW_FACE_MATCH_SIMILARITY" }] }],
    });
    expect(decision.warnings).toEqual(["DOCUMENT_EXPIRED", "LOW_FACE_MATCH_SIMILARITY"]);
  });
});

describe("motivo di Didit e flussi configurati (docs/changelog/2026-12-15-motivo-didit-e-controllo-flussi.md)", () => {
  it("il motivo dell'errore, corto e senza i valori mandati", async () => {
    expect(diditErrorDetail({ detail: "Workflow not found." })).toBe("Workflow not found.");
    expect(diditErrorDetail({ workflow_id: ["Invalid UUID."], callback: "Enter a valid URL." })).toBe("workflow_id: Invalid UUID.; callback: Enter a valid URL.");
    expect(diditErrorDetail(null)).toBeNull();
    expect(diditErrorDetail({ detail: "x".repeat(500) })).toHaveLength(200);
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ workflow_id: ["Invalid workflow."] }), { status: 400 }));
    await expect(new DiditIdentityProvider("key", "workflow", null).createSession({ reference: "pp-1", callbackUrl: "https://x/r" })).rejects.toThrow("risposta 400 (workflow_id: Invalid workflow.)");
    fetchMock.mockRestore();
  });

  it("flussi: pubblicato va bene; bozza, ID di una versione o flusso che non c'è danno il motivo", () => {
    const items = [
      { uuid: "v2", workflow_id: "selfie", status: "published", is_archived: false },
      { uuid: "selfie", workflow_id: "selfie", status: "published", is_archived: false },
      { uuid: "bozza", workflow_id: "bozza", status: "draft", is_archived: false },
      { uuid: "mano-v2", workflow_id: "mano", status: "published", is_archived: false },
    ];
    expect(workflowProblems(items, [{ label: "selfie", id: "selfie", variable: "DIDIT_WORKFLOW_ID" }])).toEqual([]);
    expect(workflowProblems(items, [{ label: "selfie", id: "bozza", variable: "DIDIT_WORKFLOW_ID" }])[0]).toContain("non è pubblicato");
    expect(workflowProblems(items, [{ label: "controllo a mano", id: "mano-v2", variable: "DIDIT_MANUAL_WORKFLOW_ID" }])[0]).toContain("usa l'ID del flusso, mano");
    expect(workflowProblems(items, [{ label: "controllo a mano", id: "nessuno", variable: "DIDIT_MANUAL_WORKFLOW_ID" }])[0]).toContain("non esiste");
  });

  it("legge l'elenco dei flussi da Didit, anche su più pagine", async () => {
    const pages = [
      { results: [{ uuid: "a", workflow_id: "selfie", status: "published" }], next: "pagina-2" },
      { results: [{ uuid: "b", workflow_id: "mano", status: "published" }], next: null },
    ];
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify(pages.shift()), { status: 200 }));
    expect(await new DiditIdentityProvider("key", "selfie", null, false, "mano").checkWorkflows()).toEqual([]);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/workflows/?limit=100&offset=0");
    fetchMock.mockRestore();
  });

  it("con un flusso che non va elenca quelli che la chiave vede, con l'ID da copiare (docs/changelog/2026-12-16-controlla-ora.md)", async () => {
    const page = { results: [{ uuid: "a", workflow_id: "selfie", workflow_label: "Basic KYC", status: "published" }], next: null };
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify(page), { status: 200 }));
    const problems = await new DiditIdentityProvider("key", "selfie", null, false, "mano").checkWorkflows();
    expect(problems[0]).toContain("non esiste");
    expect(problems[1]).toBe("Flussi che questa chiave vede: Basic KYC = selfie (published).");
    expect(workflowsSeen([])).toContain("nessun flusso");
    fetchMock.mockRestore();
  });
});

describe("commento di chi rifiuta a mano (docs/changelog/2026-12-11-motivo-e-coda-verifica-a-mano.md)", () => {
  it("prende l'ultimo rifiuto con un commento, anche dentro decision", () => {
    const reviews = [
      { user: "a@x.it", new_status: "Declined", comment: "Prima volta", created_at: "2026-12-10T09:00:00Z" },
      { user: "a@x.it", new_status: "Approved", comment: "", created_at: "2026-12-10T10:00:00Z" },
      { user: "b@x.it", new_status: "Declined", comment: "  Foto\nsfocata:\trifalla  ", created_at: "2026-12-11T09:00:00Z" },
    ];
    expect(diditReviewerNote({ reviews })).toBe("Foto sfocata: rifalla");
    expect(diditReviewerNote({ decision: { reviews } })).toBe("Foto sfocata: rifalla");
    expect(diditDecision({ status: "Declined", reviews }).reviewerNote).toBe("Foto sfocata: rifalla");
  });

  it("niente commento, niente nota: resta il motivo dagli avvisi", () => {
    expect(diditReviewerNote({ reviews: [] })).toBeNull();
    expect(diditReviewerNote({ reviews: [{ new_status: "Declined", comment: "   " }] })).toBeNull();
    expect(diditReviewerNote({})).toBeNull();
    // Un commento di un'approvazione non diventa un motivo di rifiuto.
    expect(diditDecision({ status: "Approved", reviews: [{ new_status: "Declined", comment: "x" }] }).reviewerNote).toBeNull();
  });

  it("commento lungo: tagliato a 300 caratteri", () => {
    const note = diditReviewerNote({ reviews: [{ new_status: "Declined", comment: "a".repeat(500) }] });
    expect(note).toHaveLength(300);
    expect(note!.endsWith("…")).toBe(true);
  });

  it("finto Didit delle prove: solo un indirizzo su questa macchina", () => {
    expect(e2eDiditUrl("http://localhost:3009/v3")).toBe("http://localhost:3009/v3");
    expect(e2eDiditUrl("http://127.0.0.1:3009/v3/")).toBe("http://127.0.0.1:3009/v3");
    expect(e2eDiditUrl("https://attacker.example/v3")).toBeUndefined();
    expect(e2eDiditUrl("http://localhost.example.com:80/v3")).toBeUndefined();
    expect(e2eDiditUrl(undefined)).toBeUndefined();
  });
});

describe("il documento è della persona dei dati fiscali?", () => {
  const expected = { firstName: "Maria Grazia", lastName: "De Luca", dateOfBirth: "1990-05-12", codiceFiscale: "DLCMGR90E52L219X" };

  it("basta il codice fiscale stampato sulla CIE", () => {
    expect(matchDocumentToFiscal({ firstName: "X", lastName: "Y", dateOfBirth: null, personalNumber: "DLCMGR90E52L219X" }, expected).matched).toBe(true);
  });

  it("altrimenti nome, cognome e data, senza badare ad accenti, spazi e secondi nomi", () => {
    expect(matchDocumentToFiscal({ firstName: "MARIA", lastName: "DELUCA", dateOfBirth: "1990-05-12", personalNumber: null }, expected).matched).toBe(true);
    const wrong = matchDocumentToFiscal({ firstName: "Mario", lastName: "De Luca", dateOfBirth: "1990-05-13", personalNumber: null }, expected);
    expect(wrong.matched).toBe(false);
    expect(wrong.reason).toContain("nome, data di nascita");
    expect(matchDocumentToFiscal(null, expected).matched).toBe(false);
  });

  it("per un'azienda si confronta il legale rappresentante", () => {
    const person = expectedPerson({
      entityType: "BUSINESS",
      representative: { firstName: "Mario", lastName: "Rossi", codiceFiscale: "rssmra80a01h501u" },
    } as never);
    expect(person).toEqual({ firstName: "Mario", lastName: "Rossi", dateOfBirth: "1980-01-01", codiceFiscale: "RSSMRA80A01H501U" });
  });
});

describe("obbligo prima dei preventivi", () => {
  afterEach(() => {
    delete process.env.DIDIT_API_KEY;
    delete process.env.DIDIT_WORKFLOW_ID;
  });

  it("solo dove la verifica è attiva, mai per demo o profili già verificati", () => {
    expect(identityVerificationNeeded({ isDemo: false, verified: false, identityExpiredAt: null })).toBe(false);
    process.env.DIDIT_API_KEY = "k";
    process.env.DIDIT_WORKFLOW_ID = "w";
    expect(identityVerificationNeeded({ isDemo: false, verified: false, identityExpiredAt: null })).toBe(true);
    expect(identityVerificationNeeded({ isDemo: true, verified: false, identityExpiredAt: null })).toBe(false);
    expect(identityVerificationNeeded({ isDemo: false, verified: true, identityExpiredAt: null })).toBe(false);
    // Badge tolto per documento scaduto (§338): si continua a inviare preventivi mentre si rifà la verifica.
    expect(identityVerificationNeeded({ isDemo: false, verified: false, identityExpiredAt: new Date() })).toBe(false);
  });
});

describe("esito applicato", () => {
  function build() {
    const row = { id: "iv-1", professionalProfileId: "pp-1", provider: "didit", providerSessionId: "s", status: "STARTED", providerStatus: null, reviewedByUserId: null, decidedAt: null };
    const prisma = {
      professionalProfile: {
        findUnique: vi.fn().mockResolvedValue({
          id: "pp-1",
          userId: "u-1",
          verified: false,
          fiscalProfile: { entityType: "PRIVATE_INDIVIDUAL", fiscalFirstName: "Mario", fiscalLastName: "Rossi", dateOfBirth: new Date("1980-01-01"), fiscalCodiceFiscale: "RSSMRA80A01H501U" },
        }),
      },
      identityVerification: {
        update: vi.fn(async ({ data }) => ({ ...row, ...data })),
        // Altri account con lo stesso documento: nessuno, se la prova non dice altro.
        findMany: vi.fn().mockResolvedValue([]),
      },
      user: { findMany: vi.fn().mockResolvedValue([{ id: "admin-1" }]) },
    };
    const verification = { markVerifiedByProvider: vi.fn() };
    const notifications = { notify: vi.fn() };
    const service = new IdentityVerificationService(prisma as never, { record: vi.fn() } as never, notifications as never, verification as never);
    return { service, row, prisma, verification, notifications };
  }

  it("documento giusto: badge Verificato senza admin", async () => {
    const { service, row, verification } = build();
    const updated = await service.apply(row as never, {
      providerStatus: "Approved",
      outcome: "APPROVED",
      person: { firstName: "Mario", lastName: "Rossi", dateOfBirth: "1980-01-01", personalNumber: null },
      warnings: [],
      reason: null,
    });
    expect(updated.status).toBe("APPROVED");
    expect(verification.markVerifiedByProvider).toHaveBeenCalledWith("pp-1", "didit");
  });

  it("documento che non coincide: niente badge, il professionista sa cosa correggere (nessun admin)", async () => {
    const { service, row, verification, notifications } = build();
    const updated = await service.apply(row as never, {
      providerStatus: "Approved",
      outcome: "APPROVED",
      person: { firstName: "Luigi", lastName: "Bianchi", dateOfBirth: "1985-02-02", personalNumber: null },
      warnings: [],
      reason: null,
    });
    expect(updated.status).toBe("DECLINED");
    expect(updated.reason).toContain("correggilo");
    expect(verification.markVerifiedByProvider).not.toHaveBeenCalled();
    expect(notifications.notify).toHaveBeenCalledWith("u-1", "IDENTITY_VERIFICATION_DECLINED", expect.anything());
  });

  it("rifiutata o da rivedere per il fornitore: avviso al professionista, che riprova da solo", async () => {
    const { service, row, notifications } = build();
    await service.apply(row as never, { providerStatus: "Declined", outcome: "DECLINED", person: null, warnings: [], reason: null });
    expect(notifications.notify).toHaveBeenCalledWith("u-1", "IDENTITY_VERIFICATION_DECLINED", expect.anything());
    const inReview = await service.apply(row as never, { providerStatus: "In Review", outcome: "REVIEW", person: null, warnings: [], reason: null });
    expect(inReview.status).toBe("DECLINED");
  });

  it("controllo a mano: \"In Review\" resta in attesa di una persona e avvisa gli admin (docs/changelog/2026-12-10-verifica-a-mano.md)", async () => {
    const { service, row, notifications } = build();
    const manual = { ...row, manualReview: true };
    const inReview = await service.apply(manual as never, { providerStatus: "In Review", outcome: "REVIEW", person: null, warnings: [], reason: null });
    expect(inReview.status).toBe("NEEDS_REVIEW");
    expect(notifications.notify).toHaveBeenCalledWith("admin-1", "ADMIN_IDENTITY_MANUAL_REVIEW", expect.objectContaining({}));
    expect(notifications.notify).not.toHaveBeenCalledWith("u-1", "IDENTITY_VERIFICATION_DECLINED", expect.anything());
  });

  it("controllo a mano approvato: badge solo se il documento coincide con i dati fiscali", async () => {
    const { service, row, verification } = build();
    const manual = { ...row, manualReview: true, status: "NEEDS_REVIEW" };
    const approved = await service.apply(manual as never, {
      providerStatus: "Approved",
      outcome: "APPROVED",
      person: { firstName: "Mario", lastName: "Rossi", dateOfBirth: "1980-01-01", personalNumber: null },
      warnings: [],
      reason: null,
    });
    expect(approved.status).toBe("APPROVED");
    expect(verification.markVerifiedByProvider).toHaveBeenCalledWith("pp-1", "didit");
  });

  it("controllo a mano approvato senza dati letti dal documento: decide la persona (docs/changelog/2026-12-15-controllo-a-mano-dati-documento.md)", async () => {
    const { service, row, verification } = build();
    const manual = { ...row, manualReview: true, status: "NEEDS_REVIEW" };
    const approved = await service.apply(manual as never, { providerStatus: "Approved", outcome: "APPROVED", person: null, warnings: [], reason: null });
    expect(approved.status).toBe("APPROVED");
    expect(verification.markVerifiedByProvider).toHaveBeenCalledWith("pp-1", "didit");
    // Il selfie automatico senza dati letti resta rifiutato.
    const auto = await build().service.apply(row as never, { providerStatus: "Approved", outcome: "APPROVED", person: null, warnings: [], reason: null });
    expect(auto.status).toBe("DECLINED");
  });

  it("controllo a mano approvato ma con dati diversi: resta il confronto, niente badge", async () => {
    const { service, row, verification } = build();
    const manual = { ...row, manualReview: true, status: "NEEDS_REVIEW" };
    const updated = await service.apply(manual as never, {
      providerStatus: "Approved",
      outcome: "APPROVED",
      person: { firstName: "Luigi", lastName: "Bianchi", dateOfBirth: "1985-02-02", personalNumber: null },
      warnings: [],
      reason: null,
    });
    expect(updated.status).toBe("DECLINED");
    expect(verification.markVerifiedByProvider).not.toHaveBeenCalled();
  });

  it("salva solo l'impronta del numero del documento, mai il numero", async () => {
    const { service, row, prisma } = build();
    await service.apply(row as never, {
      providerStatus: "Approved",
      outcome: "APPROVED",
      person: { firstName: "Mario", lastName: "Rossi", dateOfBirth: "1980-01-01", personalNumber: null, documentNumber: "CA12345AB" },
      warnings: [],
      reason: null,
    });
    const data = (prisma.identityVerification.update.mock.calls[0] as unknown as [{ data: Record<string, unknown> }])[0].data;
    expect(data.documentNumberHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(data)).not.toContain("CA12345AB");
  });

  it("rifiuto a mano con un commento: il professionista legge il commento (docs/changelog/2026-12-11-motivo-e-coda-verifica-a-mano.md)", async () => {
    const { service, row, notifications } = build();
    const manual = { ...row, manualReview: true, status: "NEEDS_REVIEW" };
    const updated = await service.apply(manual as never, {
      providerStatus: "Declined",
      outcome: "DECLINED",
      person: null,
      warnings: ["DOCUMENT_EXPIRED"],
      reason: "Il documento è scaduto.",
      reviewerNote: "La foto con il documento in mano è sfocata.",
    });
    expect(updated.reason).toBe("Chi ha controllato il documento ha scritto: «La foto con il documento in mano è sfocata.»");
    expect(notifications.notify).toHaveBeenCalledWith("u-1", "IDENTITY_VERIFICATION_DECLINED", { reason: updated.reason });
  });

  it("il motivo preciso del fornitore arriva al professionista (§272)", async () => {
    const { service, row } = build();
    const updated = await service.apply(row as never, { providerStatus: "Declined", outcome: "DECLINED", person: null, warnings: ["DOCUMENT_EXPIRED"], reason: "Il documento è scaduto." });
    expect(updated.reason).toBe("Il documento è scaduto.");
  });

  it("ambiente di prova di Didit: approvata anche con i dati finti del documento", async () => {
    const { service, row, verification } = build();
    (service as unknown as { provider: unknown }).provider = { name: "didit", sandbox: true };
    const updated = await service.apply(row as never, {
      providerStatus: "Approved",
      outcome: "APPROVED",
      person: { firstName: "Gustavo", lastName: "Matsumoto", dateOfBirth: "1990-06-15", personalNumber: null },
      warnings: [],
      reason: null,
    });
    expect(updated.status).toBe("APPROVED");
    expect(verification.markVerifiedByProvider).toHaveBeenCalled();
  });
});

describe("stesso documento su un altro account (docs/changelog/2026-12-15-controllo-a-mano-dati-documento.md)", () => {
  const person = { firstName: "Mario", lastName: "Rossi", dateOfBirth: "1980-01-01", personalNumber: null, documentNumber: "CA12345AB", expiresAt: "2031-01-01" };

  function build(row: Record<string, unknown> = {}) {
    const base = { id: "iv-1", professionalProfileId: "pp-1", provider: "didit", providerSessionId: "s", status: "STARTED", providerStatus: null, reviewedByUserId: null, decidedAt: null, manualReview: false, duplicateHeldAt: null, documentNumberHash: null, documentExpiresAt: null, providerDeletedAt: null, ...row };
    const prisma = {
      professionalProfile: {
        findUnique: vi.fn().mockResolvedValue({
          id: "pp-1",
          userId: "u-1",
          verified: false,
          deletedAt: null,
          businessName: "Rossi Idraulica",
          fiscalProfile: { entityType: "PRIVATE_INDIVIDUAL", fiscalFirstName: "Mario", fiscalLastName: "Rossi", dateOfBirth: new Date("1980-01-01"), fiscalCodiceFiscale: "RSSMRA80A01H501U" },
        }),
      },
      identityVerification: {
        update: vi.fn(async ({ data }) => ({ ...base, ...data })),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        findFirst: vi.fn().mockResolvedValue(base),
        findMany: vi.fn().mockResolvedValue([{ professionalProfileId: "pp-altro" }]),
      },
      user: { findMany: vi.fn().mockResolvedValue([{ id: "admin-1" }]) },
    };
    const verification = { markVerifiedByProvider: vi.fn() };
    const notifications = { notify: vi.fn() };
    const audit = { record: vi.fn() };
    const service = new IdentityVerificationService(prisma as never, audit as never, notifications as never, verification as never);
    const provider = { name: "didit", sandbox: false, manualAvailable: true, getDecision: vi.fn().mockResolvedValue({ documentExpiresAt: "2031-01-01" }), updateStatus: vi.fn().mockResolvedValue(undefined), consoleUrl: () => null };
    (service as unknown as { provider: unknown }).provider = provider;
    return { service, row: base, prisma, verification, notifications, provider, audit };
  }

  it("verifica automatica riuscita: niente badge, il caso va a una persona e la voce agli admin", async () => {
    const { service, row, verification, notifications } = build();
    const updated = await service.apply(row as never, { providerStatus: "Approved", outcome: "APPROVED", person, warnings: [], reason: null, documentExpiresAt: "2031-01-01" } as never);
    expect(updated.status).toBe("NEEDS_REVIEW");
    expect(updated.reason).toContain("già su un altro account");
    expect((updated as { duplicateHeldAt: Date | null }).duplicateHeldAt).toBeInstanceOf(Date);
    expect(verification.markVerifiedByProvider).not.toHaveBeenCalled();
    expect(notifications.notify).toHaveBeenCalledWith("admin-1", "ADMIN_IDENTITY_MANUAL_REVIEW", expect.objectContaining({ duplicate: true }));
    expect(notifications.notify).not.toHaveBeenCalledWith("u-1", "IDENTITY_VERIFICATION_DECLINED", expect.anything());
  });

  it("senza altri account con quel documento: badge come sempre", async () => {
    const { service, row, prisma, verification } = build();
    prisma.identityVerification.findMany.mockResolvedValue([]);
    const updated = await service.apply(row as never, { providerStatus: "Approved", outcome: "APPROVED", person, warnings: [], reason: null } as never);
    expect(updated.status).toBe("APPROVED");
    expect(verification.markVerifiedByProvider).toHaveBeenCalledWith("pp-1", "didit");
  });

  it("Approva in Admin: badge subito, decisione scritta anche nel fornitore, e il suo webhook dopo non la cambia", async () => {
    const { service, prisma, verification, provider, audit } = build({ status: "NEEDS_REVIEW", manualReview: true });
    await expect(service.adminDecide("admin-1", "pp-1", { decision: "APPROVE" })).resolves.toEqual({ status: "APPROVED" });
    expect(provider.updateStatus).toHaveBeenCalledWith("s", "Approved", expect.any(String));
    const data = (prisma.identityVerification.updateMany.mock.calls.at(-1) as unknown as [{ data: Record<string, unknown> }])[0].data;
    expect(data).toMatchObject({ status: "APPROVED", reviewedByUserId: "admin-1" });
    expect(verification.markVerifiedByProvider).toHaveBeenCalledWith("pp-1", "didit", "admin-1");
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ changedByUserId: "admin-1", newValue: "APPROVED" }));
    // Il fornitore poi manda il suo esito: resta quello deciso in Admin.
    const decided = { ...build().row, status: "APPROVED", reviewedByUserId: "admin-1", providerStatus: "In Review" };
    await service.apply(decided as never, { providerStatus: "Declined", outcome: "DECLINED", person: null, warnings: [], reason: null } as never);
    expect(prisma.identityVerification.update).toHaveBeenLastCalledWith({ where: { id: "iv-1" }, data: { providerStatus: "Declined" } });
  });

  it("Rifiuta in Admin: il professionista legge il motivo e può rifare la verifica", async () => {
    const { service, prisma, notifications, provider, verification } = build({ status: "NEEDS_REVIEW", manualReview: true });
    await service.adminDecide("admin-1", "pp-1", { decision: "DECLINE", reason: "La foto del documento non si legge bene." });
    expect(provider.updateStatus).toHaveBeenCalledWith("s", "Declined", "La foto del documento non si legge bene.");
    const data = (prisma.identityVerification.updateMany.mock.calls.at(-1) as unknown as [{ data: Record<string, unknown> }])[0].data;
    expect(data.status).toBe("DECLINED");
    expect(data.reason).toBe("Chi ha controllato il documento ha scritto: «La foto del documento non si legge bene.»");
    expect(notifications.notify).toHaveBeenCalledWith("u-1", "IDENTITY_VERIFICATION_DECLINED", { reason: data.reason });
    expect(verification.markVerifiedByProvider).not.toHaveBeenCalled();
  });

  it("controllo a mano con il fornitore fermo: la decisione non parte, l'admin riprova", async () => {
    const { service, prisma, provider } = build({ status: "NEEDS_REVIEW", manualReview: true });

    provider.updateStatus.mockRejectedValue(new IdentityProviderError("giù"));
    await expect(service.adminDecide("admin-1", "pp-1", { decision: "APPROVE" })).rejects.toThrow("non risponde");
    // Il documento preso viene lasciato: l'admin (o un altro) può riprovare.
    const calls = prisma.identityVerification.updateMany.mock.calls as unknown as [{ data: Record<string, unknown> }][];
    expect(calls.map((c) => c[0].data)).toEqual([{ reviewedByUserId: "admin-1" }, { reviewedByUserId: null }]);
  });

  it("il webhook del fornitore arriva mentre l'admin decide: il documento è già preso, apply() non decide al posto suo", async () => {
    const { service, prisma, provider } = build({ status: "NEEDS_REVIEW", manualReview: true });
    const order: string[] = [];
    prisma.identityVerification.updateMany.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => {
      order.push(data.status ? `stato ${String(data.status)}` : "preso");
      return { count: 1 };
    });
    provider.updateStatus.mockImplementation(async () => {
      order.push("fornitore");
    });
    await service.adminDecide("admin-1", "pp-1", { decision: "APPROVE" });
    expect(order).toEqual(["preso", "fornitore", "stato APPROVED"]);
    // Con il documento preso il webhook aggiorna solo lo stato del fornitore, anche se i dati non tornano.
    const taken = { ...build().row, status: "NEEDS_REVIEW", manualReview: true, reviewedByUserId: "admin-1", providerStatus: "In Review" };
    await service.apply(taken as never, { providerStatus: "Approved", outcome: "APPROVED", person, warnings: [], reason: null } as never);
    expect(prisma.identityVerification.update).toHaveBeenLastCalledWith({ where: { id: "iv-1" }, data: { providerStatus: "Approved" } });
  });

  it("documento fermato perché doppio, fornitore fermo: la decisione vale lo stesso", async () => {
    const { service, prisma, provider } = build({ status: "NEEDS_REVIEW", duplicateHeldAt: new Date(), documentExpiresAt: new Date("2031-01-01") });

    provider.updateStatus.mockRejectedValue(new IdentityProviderError("giù"));
    await expect(service.adminDecide("admin-1", "pp-1", { decision: "APPROVE" })).resolves.toEqual({ status: "APPROVED" });
    expect(prisma.identityVerification.updateMany).toHaveBeenCalled();
  });

  it("niente da decidere o già deciso da un altro admin: errore chiaro", async () => {
    const { service } = build({ status: "APPROVED" });
    await expect(service.adminDecide("admin-1", "pp-1", { decision: "APPROVE" })).rejects.toThrow("aggiorna la pagina");
    const other = build({ status: "NEEDS_REVIEW", manualReview: true });
    other.prisma.identityVerification.updateMany.mockResolvedValue({ count: 0 });
    await expect(other.service.adminDecide("admin-1", "pp-1", { decision: "APPROVE" })).rejects.toThrow("Un altro admin");
  });
});

describe("link alle foto nella console Didit", () => {
  it("con organizzazione e applicazione apre la verifica di quella persona, senza resta la pagina iniziale", () => {
    const org = "900173b7-61ed-4256-9991-1ca21095c277";
    const app = "6faaf616-97c4-4120-8c19-3745e1e8c7e0";
    const withApp = new DiditIdentityProvider("key", "workflow", null, false, null, undefined, diditConsoleApp(org, app));
    expect(withApp.consoleUrl("e34ccce9-df0b-451d-a86c-0ea8c9640533")).toBe(`https://business.didit.me/it/console/${org}/${app}/kyc/verifications/e34ccce9-df0b-451d-a86c-0ea8c9640533`);
    expect(new DiditIdentityProvider("key", "workflow", null).consoleUrl("s")).toBe("https://business.didit.me");
    expect(diditConsoleApp("non-un-codice", app)).toBeNull();
    expect(diditConsoleApp(org, undefined)).toBeNull();
  });
});

describe("servizio di verifica che non risponde (§256)", () => {
  const fiscal = { entityType: "PRIVATE_INDIVIDUAL", fiscalFirstName: "Mario", fiscalLastName: "Rossi", dateOfBirth: new Date("1980-01-01"), fiscalCodiceFiscale: "RSSMRA80A01H501U", fiscalDataCompleteAt: new Date(), fiscalDeclarationAcceptedAt: new Date(), foreignTin: null, businessName: null, vatNumber: null, registeredStreet: "Via Roma 1", registeredCity: "Milano", registeredPostalCode: "20100", taxIdChecks: [], representative: null };

  function build(createSession: () => Promise<{ sessionId: string; url: string }>) {
    const rows: Record<string, unknown>[] = [];
    const prisma = {
      professionalProfile: { findUnique: vi.fn().mockResolvedValue({ id: "pp-1", userId: "u-1", isDemo: false, verified: false, deletedAt: null, fiscalProfile: fiscal }) },
      professionalFiscalProfile: { findUnique: vi.fn().mockResolvedValue(fiscal) },
      identityVerification: {
        findFirst: vi.fn(async () => rows[rows.length - 1] ?? null),
        count: vi.fn().mockResolvedValue(0),
        create: vi.fn(async ({ data }) => {
          const row = { id: `iv-${rows.length + 1}`, status: "STARTED", createdAt: new Date(), updatedAt: new Date(), ...data };
          rows.push(row);
          return row;
        }),
        update: vi.fn(async ({ where, data }) => Object.assign(rows.find((r) => r.id === where.id) ?? {}, data)),
        findMany: vi.fn(async ({ where }) =>
          where.providerStatus === STANDBY_PROVIDER_STATUS
            ? rows.filter((r) => r.providerStatus === STANDBY_PROVIDER_STATUS).map((r) => ({ ...r, professionalProfile: { userId: "u-1", verified: false, deletedAt: null } }))
            : [],
        ),
      },
    };
    const notifications = { notify: vi.fn() };
    const service = new IdentityVerificationService(prisma as never, { record: vi.fn() } as never, notifications as never, {} as never);
    const provider = { name: "didit", sandbox: false, manualAvailable: false, createSession: vi.fn(createSession), getDecision: vi.fn(), verifyWebhook: vi.fn(), consoleUrl: () => null };
    (service as unknown as { provider: unknown }).provider = provider;
    return { service, rows, provider, notifications };
  }

  it("controllo a mano: niente consenso biometrico salvato, e senza flusso configurato non si può chiedere", async () => {
    const { service, rows, provider } = build(async () => ({ sessionId: "sess-m", url: "https://didit/sess-m" }));
    await expect(service.start("u-1", true)).rejects.toThrow("non è ancora attivo");
    (provider as unknown as { manualAvailable: boolean }).manualAvailable = true;
    await expect(service.start("u-1", true)).resolves.toEqual({ url: "https://didit/sess-m", standby: false });
    expect(rows[0]).toMatchObject({ manualReview: true, biometricConsentAt: null, biometricConsentVersion: null });
    expect(provider.createSession).toHaveBeenCalledWith(expect.objectContaining({ manualReview: true }));
  });

  it("non dà errore: la verifica resta in attesa e si riprende appena il servizio torna, con un avviso", async () => {
    let up = false;
    const { service, rows, provider, notifications } = build(async () => {
      if (!up) throw new Error("down");
      return { sessionId: "sess-9", url: "https://didit/sess-9" };
    });
    await expect(service.start("u-1")).resolves.toEqual({ url: null, standby: true });
    expect(rows[0]).toMatchObject({ providerStatus: STANDBY_PROVIDER_STATUS, sessionUrl: null });

    await service.followUp();
    expect(notifications.notify).not.toHaveBeenCalled();

    up = true;
    await service.followUp();
    expect(rows[0]).toMatchObject({ providerSessionId: "sess-9", sessionUrl: "https://didit/sess-9", providerStatus: null });
    expect(notifications.notify).toHaveBeenCalledWith("u-1", "IDENTITY_VERIFICATION_READY", {});
    expect(rows).toHaveLength(1);
    expect(provider.createSession).toHaveBeenCalledTimes(3);
  });

  it("in attesa: il motivo del fornitore finisce nel registro azioni (docs/changelog/2026-12-15-motivo-didit-e-controllo-flussi.md)", async () => {
    const { service } = build(async () => {
      throw new IdentityProviderError("Didit /session/: risposta 400 (workflow_id: Invalid.)");
    });
    const record = (service as unknown as { auditLogService: { record: ReturnType<typeof vi.fn> } }).auditLogService.record;
    await service.start("u-1");
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ reason: expect.stringContaining("risposta 400 (workflow_id: Invalid.)") }));
  });

  it("riprovando a mano dalla pagina si riusa lo stesso tentativo", async () => {
    let up = false;
    const { service, rows } = build(async () => {
      if (!up) throw new Error("down");
      return { sessionId: "sess-2", url: "https://didit/sess-2" };
    });
    await service.start("u-1");
    up = true;
    await expect(service.start("u-1")).resolves.toEqual({ url: "https://didit/sess-2", standby: false });
    expect(rows).toHaveLength(1);
  });
});

describe("promemoria a chi non ha fatto la verifica (§256)", () => {
  const day = 24 * 60 * 60_000;
  const now = new Date("2026-10-20T10:00:00Z");
  const ago = (days: number) => new Date(now.getTime() - days * day);

  it("il primo dopo 3 giorni, il secondo dopo un'altra settimana, poi basta", () => {
    expect(reminderDue({ profileCreatedAt: ago(2), sent: 0, lastSentAt: null, now })).toBe(false);
    expect(reminderDue({ profileCreatedAt: ago(3), sent: 0, lastSentAt: null, now })).toBe(true);
    expect(reminderDue({ profileCreatedAt: ago(8), sent: 1, lastSentAt: ago(5), now })).toBe(false);
    expect(reminderDue({ profileCreatedAt: ago(10), sent: 1, lastSentAt: ago(7), now })).toBe(true);
    expect(reminderDue({ profileCreatedAt: ago(30), sent: 2, lastSentAt: ago(20), now })).toBe(false);
  });
});

describe("email \"Completa il profilo\" (§261)", () => {
  it("elenca solo quello che manca, i pagamenti online solo dove sono attivi", () => {
    expect(profileSetupMissing({ publicVisible: false, canSendQuotes: false }, false, true)).toEqual(["SEARCH", "QUOTES"]);
    expect(profileSetupMissing({ publicVisible: true, canSendQuotes: true }, false, true)).toEqual(["ONLINE_PAYMENTS"]);
    expect(profileSetupMissing({ publicVisible: true, canSendQuotes: false }, false, false)).toEqual(["QUOTES"]);
    expect(profileSetupMissing({ publicVisible: true, canSendQuotes: true }, true, true)).toEqual([]);
  });

  it("il giorno dopo l'iscrizione e dopo una settimana, mai di più (§262)", () => {
    const day = 24 * 60 * 60_000;
    const now = new Date("2026-10-20T09:00:00Z");
    const ago = (days: number) => new Date(now.getTime() - days * day);
    expect(setupReminderDue({ profileCreatedAt: ago(0.5), sent: 0, lastSentAt: null, now })).toBe(false);
    expect(setupReminderDue({ profileCreatedAt: ago(1), sent: 0, lastSentAt: null, now })).toBe(true);
    expect(setupReminderDue({ profileCreatedAt: ago(2), sent: 1, lastSentAt: ago(1), now })).toBe(false);
    expect(setupReminderDue({ profileCreatedAt: ago(5), sent: 1, lastSentAt: ago(4), now })).toBe(false);
    expect(setupReminderDue({ profileCreatedAt: ago(7), sent: 1, lastSentAt: ago(6), now })).toBe(true);
    expect(setupReminderDue({ profileCreatedAt: ago(8), sent: 2, lastSentAt: ago(1), now })).toBe(false);
    expect(setupReminderDue({ profileCreatedAt: ago(12), sent: 1, lastSentAt: ago(11), now })).toBe(false);
  });

  it("senza la carta: il giorno dopo e dopo 3 giorni (docs/changelog/2026-10-30-iscrizione-carta-solida.md)", () => {
    const day = 24 * 60 * 60_000;
    const now = new Date("2026-10-20T09:00:00Z");
    const ago = (days: number) => new Date(now.getTime() - days * day);
    const card = { cardMissing: true, now };
    expect(setupReminderDue({ ...card, profileCreatedAt: ago(0.5), sent: 0, lastSentAt: null })).toBe(false);
    expect(setupReminderDue({ ...card, profileCreatedAt: ago(1), sent: 0, lastSentAt: null })).toBe(true);
    expect(setupReminderDue({ ...card, profileCreatedAt: ago(2), sent: 1, lastSentAt: ago(1) })).toBe(false);
    expect(setupReminderDue({ ...card, profileCreatedAt: ago(3), sent: 1, lastSentAt: ago(2) })).toBe(true);
    expect(setupReminderDue({ ...card, profileCreatedAt: ago(4), sent: 2, lastSentAt: ago(1) })).toBe(false);
    expect(setupReminderDue({ ...card, profileCreatedAt: ago(7), sent: 2, lastSentAt: ago(4) })).toBe(false);
  });
});

describe("tentativi del giorno (§276)", () => {
  it("si contano dalla mezzanotte di Roma, non dalle ultime 24 ore", () => {
    // Ora legale (UTC+2): le 14:48 del 21 ottobre a Roma.
    expect(startOfRomeDay(new Date("2026-10-21T12:48:00Z")).toISOString()).toBe("2026-10-20T22:00:00.000Z");
    // Ora solare (UTC+1).
    expect(startOfRomeDay(new Date("2026-12-05T08:00:00Z")).toISOString()).toBe("2026-12-04T23:00:00.000Z");
    // Le 00:30 a Roma sono già il giorno nuovo.
    expect(startOfRomeDay(new Date("2026-12-04T23:30:00Z")).toISOString()).toBe("2026-12-04T23:00:00.000Z");
    // Giorno del cambio d'ora (25 ottobre): mezzanotte era ancora in ora legale.
    expect(startOfRomeDay(new Date("2026-10-25T12:00:00Z")).toISOString()).toBe("2026-10-24T22:00:00.000Z");
  });
});

describe("badge Verificato nel tempo (§338)", () => {
  const now = new Date("2026-11-01T08:00:00Z");
  const approved = (fields: Partial<{ decidedAt: Date; documentExpiresAt: Date | null; expiryRemindedAt: Date | null }>) => ({
    createdAt: new Date("2026-10-25T10:00:00Z"),
    decidedAt: new Date("2026-10-25T10:00:00Z"),
    documentExpiresAt: null,
    expiryRemindedAt: null,
    ...fields,
  });

  it("dal documento si legge solo la scadenza", () => {
    const decision = diditDecision({ status: "Approved", id_verifications: [{ first_name: "Mario", expiration_date: "2031-03-15" }] });
    expect(decision.documentExpiresAt).toBe("2031-03-15");
    expect(diditDecision({ status: "Approved", id_verifications: [{ date_of_expiry: "2030-01-02T00:00:00Z" }] }).documentExpiresAt).toBe("2030-01-02");
    expect(diditDecision({ status: "Approved" }).documentExpiresAt ?? null).toBeNull();
    expect(documentExpiry("2031-03-15")?.toISOString().slice(0, 10)).toBe("2031-03-15");
    expect(documentExpiry("non è una data")).toBeNull();
  });

  it("senza una verifica approvata con le chiavi vere il badge cade", () => {
    expect(badgeOverTime(null, now)).toBe("REVOKE_SANDBOX");
  });

  it("avviso 30 giorni prima della scadenza, una volta sola, poi badge tolto", () => {
    expect(badgeOverTime(approved({ documentExpiresAt: new Date("2027-05-01T00:00:00Z") }), now)).toBe("KEEP");
    expect(badgeOverTime(approved({ documentExpiresAt: new Date("2026-11-20T00:00:00Z") }), now)).toBe("REMIND");
    expect(badgeOverTime(approved({ documentExpiresAt: new Date("2026-11-20T00:00:00Z"), expiryRemindedAt: now }), now)).toBe("KEEP");
    expect(badgeOverTime(approved({ documentExpiresAt: new Date("2026-10-31T00:00:00Z"), expiryRemindedAt: now }), now)).toBe("REVOKE_EXPIRED");
  });

  it("senza data di scadenza la verifica vale 5 anni", () => {
    const old = approved({ decidedAt: new Date("2021-10-30T10:00:00Z") });
    expect(badgeOverTime(old, now)).toBe("REVOKE_EXPIRED");
    expect(badgeOverTime(approved({ decidedAt: new Date("2021-11-20T10:00:00Z") }), now)).toBe("REMIND");
  });

  function buildCron(sandbox: boolean, rows: Record<string, unknown>) {
    const prisma = {
      professionalProfile: { findMany: vi.fn().mockResolvedValue(Object.keys(rows).map((id) => ({ id, userId: `u-${id}` }))) },
      identityVerification: {
        findFirst: vi.fn(async ({ where }: { where: { professionalProfileId: string; sandbox: boolean } }) => {
          expect(where.sandbox).toBe(false);
          return rows[where.professionalProfileId] ?? null;
        }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
    };
    const verification = { revokeOverTime: vi.fn() };
    const notifications = { notify: vi.fn() };
    const service = new IdentityVerificationService(prisma as never, { record: vi.fn() } as never, notifications as never, verification as never);
    (service as unknown as { provider: unknown }).provider = { name: "didit", sandbox };
    return { service, prisma, verification, notifications };
  }

  it("con le chiavi vere: badge di prova e documenti scaduti tolti, avviso a chi scade presto", async () => {
    const { service, verification, notifications } = buildCron(false, {
      prova: null,
      scaduto: { id: "iv-s", ...approved({ documentExpiresAt: new Date("2026-10-30T00:00:00Z") }) },
      inScadenza: { id: "iv-i", ...approved({ documentExpiresAt: new Date("2026-11-20T00:00:00Z") }) },
      valido: { id: "iv-v", ...approved({ documentExpiresAt: new Date("2030-01-01T00:00:00Z") }) },
    });
    await service.checkBadgesOverTime(now);
    expect(verification.revokeOverTime).toHaveBeenCalledWith("prova", SANDBOX_BADGE_REASON, false);
    expect(verification.revokeOverTime).toHaveBeenCalledWith("scaduto", EXPIRED_BADGE_REASON, true);
    expect(verification.revokeOverTime).toHaveBeenCalledTimes(2);
    expect(notifications.notify).toHaveBeenCalledTimes(1);
    expect(notifications.notify).toHaveBeenCalledWith("u-inScadenza", "IDENTITY_VERIFICATION_EXPIRING", { expiresOn: "2026-11-20T00:00:00.000Z" });
  });

  it("in prova (DIDIT_SANDBOX) non si tocca nessun badge", async () => {
    const { service, prisma, verification } = buildCron(true, { prova: null });
    await service.checkBadgesOverTime(now);
    expect(prisma.professionalProfile.findMany).not.toHaveBeenCalled();
    expect(verification.revokeOverTime).not.toHaveBeenCalled();
  });

  it("verifica approvata: si salva la scadenza del documento", async () => {
    const row = { id: "iv-1", professionalProfileId: "pp-1", provider: "didit", providerSessionId: "s", status: "STARTED", providerStatus: null, decidedAt: null };
    const update = vi.fn(async ({ data }) => ({ ...row, ...data }));
    const prisma = {
      professionalProfile: {
        findUnique: vi.fn().mockResolvedValue({
          id: "pp-1",
          userId: "u-1",
          verified: false,
          fiscalProfile: { entityType: "PRIVATE_INDIVIDUAL", fiscalFirstName: "Mario", fiscalLastName: "Rossi", dateOfBirth: new Date("1980-01-01"), fiscalCodiceFiscale: null },
        }),
      },
      identityVerification: { update },
    };
    const service = new IdentityVerificationService(prisma as never, { record: vi.fn() } as never, { notify: vi.fn() } as never, { markVerifiedByProvider: vi.fn() } as never);
    await service.apply(row as never, {
      providerStatus: "Approved",
      outcome: "APPROVED",
      person: { firstName: "Mario", lastName: "Rossi", dateOfBirth: "1980-01-01", personalNumber: null },
      warnings: [],
      reason: null,
      documentExpiresAt: "2031-03-15",
    });
    expect(update.mock.calls[0]![0].data.documentExpiresAt?.toISOString().slice(0, 10)).toBe("2031-03-15");
  });
});

describe("link del legale rappresentante (collaudo E-03, M-07)", () => {
  const profileId = "0b6f4c1e-7d1a-4c8e-9a51-2f5a3c9d7e10";
  const paolo = { firstName: "Paolo", lastName: "Collaudo" };

  it("vale per lo stesso legale rappresentante finché non scade", () => {
    const now = new Date("2026-11-02T10:00:00Z");
    const { token } = representativeLinkToken(profileId, paolo, now);
    const parsed = parseRepresentativeLinkToken(token)!;
    expect(parsed.profileId).toBe(profileId);
    expect(representativeLinkValid(parsed, { firstName: " paolo", lastName: "COLLAUDO" }, now)).toBe(true);
    expect(representativeLinkValid(parsed, paolo, new Date("2026-11-10T10:00:00Z"))).toBe(false);
  });

  it("non vale più se cambia il legale rappresentante o se il link è manomesso", () => {
    const { token } = representativeLinkToken(profileId, paolo);
    const parsed = parseRepresentativeLinkToken(token)!;
    expect(representativeLinkValid(parsed, { firstName: "Anna", lastName: "Collaudo" })).toBe(false);
    expect(representativeLinkValid({ ...parsed, profileId: "1b6f4c1e-7d1a-4c8e-9a51-2f5a3c9d7e10" }, paolo)).toBe(false);
    expect(parseRepresentativeLinkToken("non-un-link")).toBeNull();
  });
});

describe("foto e selfie cancellati da Didit (docs/changelog/2026-12-02-dati-didit-e-ia.md)", () => {
  it("chiama la cancellazione di Didit, con la richiesta della persona solo per l'account chiuso, e accetta una sessione già cancellata", async () => {
    const provider = new DiditIdentityProvider("key", "workflow", null);
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("{}", { status: 200 }));
    await provider.deleteSession("s/1", true);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toBe("https://verification.didit.me/v3/session/s%2F1/delete/");
    expect(init?.method).toBe("DELETE");
    expect(JSON.parse(String(init?.body))).toEqual({ deletion_instruction: "privacy_erasure" });
    await provider.deleteSession("s2", false);
    expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))).toEqual({ deletion_instruction: "operational_session_delete" });
    fetchMock.mockImplementation(async () => new Response("{}", { status: 404 }));
    await expect(provider.deleteSession("s3", false)).resolves.toBeUndefined();
    fetchMock.mockImplementation(async () => new Response("{}", { status: 500 }));
    await expect(provider.deleteSession("s4", false)).rejects.toThrow();
    fetchMock.mockRestore();
  });

  function build(rows: { id: string; providerSessionId: string; professionalProfile: { deletedAt: Date | null; user: { deletedAt: Date | null } } }[], fail = false) {
    const update = vi.fn(async () => ({}));
    const findMany = vi.fn(async () => rows);
    const prisma = { identityVerification: { findMany, update } };
    const service = new IdentityVerificationService(prisma as never, { record: vi.fn() } as never, { notify: vi.fn() } as never, {} as never);
    const deleteSession = vi.fn(async () => {
      if (fail) throw new Error("down");
    });
    (service as unknown as { provider: unknown }).provider = { name: "didit", sandbox: false, deleteSession };
    return { service, deleteSession, update, findMany };
  }

  it("cancella le sessioni con esito da più di 3 anni, quelle senza esito dopo 30 o 60 giorni e subito quelle degli account chiusi, poi lo segna", async () => {
    const now = new Date("2026-12-02T03:30:00Z");
    const { service, deleteSession, update, findMany } = build([
      { id: "a", providerSessionId: "s-a", professionalProfile: { deletedAt: null, user: { deletedAt: null } } },
      { id: "b", providerSessionId: "s-b", professionalProfile: { deletedAt: new Date(), user: { deletedAt: null } } },
      { id: "c", providerSessionId: "standby-x", professionalProfile: { deletedAt: null, user: { deletedAt: null } } },
    ]);
    expect(await service.deleteFromProvider(now)).toBe(3);
    expect(deleteSession).toHaveBeenCalledWith("s-a", false);
    expect(deleteSession).toHaveBeenCalledWith("s-b", true);
    // Mai nata da Didit: si segna e basta.
    expect(deleteSession).toHaveBeenCalledTimes(2);
    expect(update).toHaveBeenCalledWith({ where: { id: "c" }, data: { providerDeletedAt: now } });
    // Solo sessioni non ancora cancellate, e non quelle da controllare dell'admin.
    const where = (findMany.mock.calls[0] as unknown as [{ where: { providerDeletedAt: null; OR: { status?: unknown }[] } }])[0].where;
    expect(where.providerDeletedAt).toBeNull();
    expect(JSON.stringify(where.OR)).not.toContain("REVIEW");
    const decided = where.OR.find((o) => JSON.stringify(o.status)?.includes("APPROVED")) as { OR: { decidedAt?: { lte: Date } }[] };
    expect(decided.OR[0]?.decidedAt?.lte).toEqual(new Date("2023-12-02T03:30:00Z"));
    const expired = where.OR.find((o) => o.status === "EXPIRED") as { updatedAt: { lte: Date } };
    expect(expired.updatedAt.lte).toEqual(new Date("2026-11-02T03:30:00Z"));
    const unfinished = where.OR.find((o) => JSON.stringify(o.status)?.includes("STARTED")) as { updatedAt: { lte: Date } };
    expect(unfinished.updatedAt.lte).toEqual(new Date("2026-10-03T03:30:00Z"));
  });

  it("con Didit fermo non segna nulla e riprova il giorno dopo", async () => {
    const { service, update } = build([{ id: "a", providerSessionId: "s-a", professionalProfile: { deletedAt: null, user: { deletedAt: null } } }], true);
    expect(await service.deleteFromProvider(new Date())).toBe(0);
    expect(update).not.toHaveBeenCalled();
  });
});

describe("avviso della data del lancio (docs/changelog/2026-12-11-avviso-data-del-lancio.md)", () => {
  const NOW = new Date("2026-12-15T10:05:00Z");
  function buildLaunch(alreadySent = 0) {
    const profile = { id: "pp-1", userId: "u-1", createdAt: new Date("2026-11-01T10:00:00Z"), isDemo: false, verified: false, identityExpiredAt: null, fiscalProfile: null, subscription: { status: "TRIALING", stripeSubscriptionId: null } };
    const prisma = {
      professionalProfile: { findMany: vi.fn().mockResolvedValue([profile]) },
      notification: { count: vi.fn().mockResolvedValue(alreadySent) },
      identityVerification: { findFirst: vi.fn().mockResolvedValue(null) },
    };
    const notifications = { notify: vi.fn() };
    const service = new IdentityVerificationService(prisma as never, { record: vi.fn() } as never, notifications as never, {} as never);
    return { service, prisma, notifications };
  }
  afterEach(() => vi.unstubAllEnvs());

  it("con Stripe e LAUNCH_DATE fissata avvisa una volta chi non ha la carta, con il giorno di Roma", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
    vi.stubEnv("LAUNCH_DATE", "2027-02-01");
    const { service, prisma, notifications } = buildLaunch();
    expect(await service.remindCardAtLaunchDate(NOW)).toBe(1);
    expect(prisma.notification.count.mock.calls[0]?.[0].where.payload).toEqual({ path: ["launchDate"], equals: "2027-02-01" });
    expect(notifications.notify).toHaveBeenCalledWith("u-1", "PROFILE_SETUP_REMINDER", expect.objectContaining({ launchDate: "2027-02-01", missing: expect.arrayContaining(["CARD"]) }));
    // Solo chi si è iscritto da almeno 5 giorni e ha i mesi gratis senza carta.
    expect(prisma.professionalProfile.findMany.mock.calls[0]?.[0].where).toMatchObject({ subscription: { status: "TRIALING", stripeSubscriptionId: null } });
  });

  it("già avvisato per quella data: niente di nuovo", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
    vi.stubEnv("LAUNCH_DATE", "2027-02-01");
    const { service, notifications } = buildLaunch(1);
    expect(await service.remindCardAtLaunchDate(NOW)).toBe(0);
    expect(notifications.notify).not.toHaveBeenCalled();
  });

  it("senza data, senza Stripe o a lancio avvenuto non parte", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
    vi.stubEnv("LAUNCH_DATE", "");
    expect(await buildLaunch().service.remindCardAtLaunchDate(NOW)).toBe(0);
    vi.stubEnv("LAUNCH_DATE", "2026-12-01");
    expect(await buildLaunch().service.remindCardAtLaunchDate(NOW)).toBe(0);
    vi.stubEnv("STRIPE_SECRET_KEY", "");
    vi.stubEnv("LAUNCH_DATE", "2027-02-01");
    const { service, prisma } = buildLaunch();
    expect(await service.remindCardAtLaunchDate(NOW)).toBe(0);
    expect(prisma.professionalProfile.findMany).not.toHaveBeenCalled();
  });
});

describe("link del legale rappresentante dopo un ricaricamento (docs/changelog/2026-12-15-verifica-legale-pagina-ferma.md)", () => {
  const profileId = "0b6f4c1e-7d1a-4c8e-9a51-2f5a3c9d7e10";
  function build() {
    const rep: Record<string, unknown> = { id: "rep-1", firstName: "marco", lastName: "rossi", linkCreatedAt: null, linkExpiresAt: null };
    const fiscal = {
      entityType: "BUSINESS",
      businessName: "Rossi Impianti Srl",
      vatNumber: "12485671007",
      businessRegistrationNumber: "LT-123456",
      registeredStreet: "Via Roma 1",
      registeredCity: "Milano",
      registeredPostalCode: "20100",
      fiscalDeclarationAcceptedAt: new Date(),
      fiscalDataCompleteAt: new Date(),
      taxIdChecks: [],
      representative: rep,
    };
    const profile = { id: profileId, userId: "u-1", businessName: "Rossi Impianti", isDemo: false, verified: false, identityExpiredAt: null, deletedAt: null, fiscalProfile: fiscal };
    const prisma = {
      professionalProfile: { findUnique: vi.fn(async () => profile) },
      identityVerification: { findFirst: vi.fn().mockResolvedValue(null) },
      fiscalRepresentative: { update: vi.fn(async ({ data }) => Object.assign(rep, data)) },
    };
    const service = new IdentityVerificationService(prisma as never, { record: vi.fn() } as never, { notify: vi.fn() } as never, {} as never);
    (service as unknown as { provider: unknown }).provider = { name: "didit", sandbox: false, manualAvailable: false };
    return { service, profile, prisma };
  }

  it("il link creato si rimostra uguale finché vale, con il nome a iniziali maiuscole", async () => {
    const { service, profile } = build();
    const before = await service.myStatus("u-1");
    expect(before.representativeLink).toBeNull();
    expect(before.representativeName).toBe("Marco Rossi");

    const created = await service.representativeLink("u-1");
    expect(created.name).toBe("Marco Rossi");
    const after = await service.myStatus("u-1");
    expect(after.representativeLink).toEqual({ url: created.url, expiresAt: created.expiresAt, createdAt: expect.any(String) });
    // Il link rimostrato apre davvero la pagina del legale rappresentante.
    await expect(service.representativeStatus(created.url.split("/verifica-legale/")[1]!)).resolves.toMatchObject({ representativeName: "Marco Rossi" });

    // Verificato o scaduto: non si rimostra più.
    profile.verified = true;
    expect((await service.myStatus("u-1")).representativeLink).toBeNull();
    profile.verified = false;
    (profile.fiscalProfile.representative as Record<string, unknown>).linkExpiresAt = new Date(Date.now() - 1000);
    expect((await service.myStatus("u-1")).representativeLink).toBeNull();
  });

  // 22/12: bollino tolto dopo la verifica fatta con quel link, restava "Link creato il 15 dicembre".
  it("un link già usato per una verifica approvata non si rimostra dopo il bollino tolto", async () => {
    const { service, prisma } = build();
    await service.representativeLink("u-1");
    expect((await service.myStatus("u-1")).representativeLink).not.toBeNull();
    prisma.identityVerification.findFirst.mockResolvedValue({ id: "v-1", status: "APPROVED", createdAt: new Date(Date.now() + 1000), updatedAt: new Date(Date.now() + 1000), sandbox: false, providerSessionId: "s-1" });
    expect((await service.myStatus("u-1")).representativeLink).toBeNull();
  });
});
