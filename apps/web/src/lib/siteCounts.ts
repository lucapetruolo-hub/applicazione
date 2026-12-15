import {
  NO_COUNT_COOKIE,
  type BoardUseAction,
  type ClientToDoEvent,
  type ClientToDoKind,
  type DeviceKind,
  type PriceToolStepKey,
  type ProfileRequestSource,
  type RequestOrigin,
  type RequestStepKey,
  type SubmitFailureKind,
  type SubmitFormKey,
} from "@professionisti/shared";
import { API_URL } from "./apiUrl";

/**
 * Conteggi dell'andamento del sito mandati dal browser (docs/CHANGELOG.md
 * §372): un passo della richiesta raggiunto, un invio non riuscito. Solo
 * il nome del passo o del modulo, mai chi è la persona né cosa ha scritto;
 * nessun cookie di profilazione. Non si conta chi ha scelto "Non contare
 * questo browser" (gli admin lo hanno da soli); i robot li scarta l'API.
 */


/** Un anno: chi prova il sito non deve ricordarsi di riattivarlo. */
const NO_COUNT_MAX_AGE = 365 * 24 * 60 * 60;

export function isCountingDisabled(): boolean {
  if (typeof document === "undefined") return true;
  return document.cookie.split("; ").includes(`${NO_COUNT_COOKIE}=1`);
}

/**
 * "Non contare questo browser": un cookie tecnico chiesto da chi usa il
 * browser (admin e chi prova il sito), letto anche dalle pagine di ricerca
 * fatte dal server. Nessun consenso: serve solo a non contarlo.
 */
export function setCountingDisabled(disabled: boolean): void {
  if (typeof document === "undefined") return;
  const secure = window.location.protocol === "https:" ? "; secure" : "";
  document.cookie = disabled
    ? `${NO_COUNT_COOKIE}=1; path=/; max-age=${NO_COUNT_MAX_AGE}; samesite=lax${secure}`
    : `${NO_COUNT_COOKIE}=; path=/; max-age=0; samesite=lax${secure}`;
}

const CHOICE_KEY = "non_contare_scelto";

/**
 * Chi entra nell'area admin non viene più contato, la prima volta da solo:
 * se poi riaccende il conteggio dall'interruttore, la sua scelta resta.
 */
export function disableCountingForAdminOnce(): void {
  try {
    if (window.localStorage.getItem(CHOICE_KEY)) return;
    window.localStorage.setItem(CHOICE_KEY, "1");
  } catch {
    // Senza localStorage si spegne a ogni ingresso: va bene lo stesso.
  }
  setCountingDisabled(true);
}

/** L'interruttore "Non contare questo browser" della pagina Andamento. */
export function chooseCountingDisabled(disabled: boolean): void {
  try {
    window.localStorage.setItem(CHOICE_KEY, "1");
  } catch {
    // Ignorato: vale comunque il cookie.
  }
  setCountingDisabled(disabled);
}

function send(path: "step" | "failure" | "profile-view" | "price-tool" | "faq-feedback" | "board" | "todo" | "missing-job", body: object): void {
  if (isCountingDisabled()) return;
  // `keepalive`: parte anche se la pagina cambia subito dopo (invio riuscito).
  void fetch(`${API_URL}/site/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive: true }).catch(
    () => undefined,
  );
}

/** TELEFONO fino a 767 px, come la barra "Richiedi un preventivo"; il resto è COMPUTER (§402). */
export function deviceKind(): DeviceKind {
  return typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches ? "TELEFONO" : "COMPUTER";
}

/**
 * `origin`: PROFILE se la richiesta parte dalla pagina di un professionista;
 * allora vanno anche il pulsante da cui è partita (`source`) e il
 * dispositivo (§402).
 */
export function countRequestStep(step: RequestStepKey, categorySlug?: string | null, origin: RequestOrigin = "GENERAL", source?: ProfileRequestSource): void {
  send("step", { step, origin, ...(categorySlug ? { categorySlug } : {}), ...(origin === "PROFILE" ? { source: source ?? "ALTRO", device: deviceKind() } : {}) });
}

/** "Non c'è il tuo lavoro? Scrivilo": solo la parola, contata come le ricerche senza risultato. */
export function countMissingJob(term: string): void {
  const clean = term.trim().slice(0, 40);
  if (clean.length >= 3) send("missing-job", { term: clean });
}

/** Profilo pubblico aperto, solo il dispositivo (§402). */
export function countProfileView(): void {
  send("profile-view", { device: deviceKind() });
}

/**
 * Chi arriva da una voce di "Quanto costa" (§399): un segno solo in questa
 * scheda del browser (sessionStorage, nessun cookie), per contare il
 * profilo aperto e la richiesta inviata che partono da lì.
 */
const PRICE_TOOL_KEY = "da_quanto_costa";

function fromPriceTool(): boolean {
  try {
    return window.sessionStorage.getItem(PRICE_TOOL_KEY) === "1";
  } catch {
    return false;
  }
}

/** Voce toccata: si conta e si segna la scheda. */
export function countPriceToolEntry(): void {
  try {
    window.sessionStorage.setItem(PRICE_TOOL_KEY, "1");
  } catch {
    // Senza sessionStorage si conta solo la voce.
  }
  send("price-tool", { step: "VOCE" satisfies PriceToolStepKey });
}

/** Profilo aperto dall'elenco di una voce: conta solo se la scheda è partita da lì. */
export function countPriceToolProfile(): void {
  if (fromPriceTool()) send("price-tool", { step: "PROFILO" satisfies PriceToolStepKey });
}

/** Richiesta inviata: conta una volta, poi il segno si toglie. */
export function countPriceToolRequest(): void {
  if (!fromPriceTool()) return;
  send("price-tool", { step: "RICHIESTA" satisfies PriceToolStepKey });
  try {
    window.sessionStorage.removeItem(PRICE_TOOL_KEY);
  } catch {
    // Ignorato.
  }
}

/** Modulo a cui appartiene una chiamata all'API, solo per gli invii che contano. */
export function submitFormOf(method: string, path: string): SubmitFormKey | null {
  if (method.toUpperCase() !== "POST") return null;
  const clean = path.split("?")[0] ?? path;
  if (clean === "/auth/register" || clean === "/auth/google/verify") return "REGISTRAZIONE";
  if (clean === "/auth/login") return "ACCESSO";
  if (clean === "/billing/subscription/checkout" || clean === "/billing/boost/checkout" || /^\/bookings\/[^/]+\/job-payment\/checkout\/[^/]+$/.test(clean)) return "PAGAMENTO";
  if (clean === "/guided-requests" || clean === "/guided-requests/photos") return "RICHIESTA";
  if (clean === "/quotes") return "PREVENTIVO";
  if (clean.startsWith("/bookings/from-quote/")) return "ACCETTAZIONE";
  if (/^\/guided-requests\/[^/]+\/timeline$/.test(clean) || clean === "/guided-requests/timeline-photos") return "MESSAGGIO";
  return null;
}

/**
 * Tipo di errore: rete assente, errore del sito, dati rifiutati. Un accesso
 * scaduto o negato (401, 403) non è un invio fallito del modulo: non conta.
 */
export function submitFailureKindOf(status: number | null): SubmitFailureKind | null {
  if (status === null) return "RETE";
  if (status === 401 || status === 403) return null;
  if (status >= 500 || status === 429) return "SERVER";
  if (status >= 400) return "DATI";
  return null;
}

/** Da passare a `createApiClient({ onFailure })`. */
export function countSubmitFailure({ method, path, status }: { method: string; path: string; status: number | null }): void {
  const form = submitFormOf(method, path);
  const kind = submitFailureKindOf(status);
  if (form && kind) send("failure", { form, kind });
}

/** "Ti è stata utile?" sotto una domanda frequente: solo l'id e sì/no (docs/changelog/2026-11-16-domande-frequenti.md). */
export function countFaqFeedback(faqId: string, helpful: boolean): void {
  send("faq-feedback", { faqId, helpful });
}

/**
 * "Lavori cercati" (docs/changelog/2026-11-20-misure-lavori-cercati.md):
 * un'azione su pagina o mappa, o "Rispondi" per punto di partenza. Solo
 * l'azione; il giorno lo mette l'API.
 */
export function countBoardUse(action: BoardUseAction): void {
  send("board", { action });
}

/** Riquadro "Tocca a te" del cliente: una voce mostrata, toccata, fatta. Solo il tipo di voce. */
export function countClientToDo(kind: ClientToDoKind, event: ClientToDoEvent): void {
  send("todo", { kind, event });
}

/**
 * Segno nella scheda del browser (sessionStorage, nessun cookie) di chi è
 * passato da "Lavori cercati" o da "Rispondi": se poi si iscrive come
 * professionista, l'account lo ricorda (proposta D).
 */
const BOARD_VISIT_KEY = "da_lavori_cercati";

export function markBoardVisit(): void {
  try {
    window.sessionStorage.setItem(BOARD_VISIT_KEY, "1");
  } catch {
    // Senza sessionStorage l'iscrizione parte senza il segno.
  }
}

export function visitedBoard(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage.getItem(BOARD_VISIT_KEY) === "1";
  } catch {
    return false;
  }
}
