import type { UnreadNotification } from "./AuthContext";
import { BOARD_FROM_PARAM, clientToDoPath, isProfessionalCategorySlug } from "@professionisti/shared";

/**
 * A quale sezione/tab appartiene ogni tipo di notifica — usato per i
 * numeretti per sezione su /dashboard e /le-mie-richieste (richiesta
 * esplicita dell'utente: "indica anche in quale sezione c'è stato
 * l'aggiornamento"), non solo il totale nell'header.
 */
const PROFESSIONAL_RICHIESTE_TYPES = new Set(["NEW_LEAD", "QUOTE_DATE_PROPOSED", "BOOKING_DATE_CHANGE_UNANSWERED", "QUOTE_REJECTED", "QUOTE_NOT_CHOSEN", "REQUEST_WITHDRAWN", "REQUEST_SLOT_CHANGED", "REQUEST_EDITED", "BOARD_CLAIM_ARRIVED", "BOARD_NEARBY", "TIMELINE_MESSAGE_FROM_CLIENT"]);
const PROFESSIONAL_LAVORI_TYPES = new Set(["QUOTE_ACCEPTED", "JOB_STAGE_PAID", "JOB_STAGE_REJECTED", "JOB_INVOICE_REQUESTED", "BOOKING_NO_SHOW_REPORTED", "BOOKING_CANCELED_BY_CLIENT", "BOOKING_REOPENED_BY_CLIENT", "BOOKING_CLIENT_CONFIRMED", "BOOKING_CLIENT_CANT_COME", "BOOKING_CLIENT_CANT_COME_UNDONE", "QUOTE_DATE_CONFIRMED_BY_CLIENT", "QUOTE_DATE_REJECTED_BY_CLIENT", "JOB_ISSUE_REPORTED", "JOB_ISSUE_SETTLED", "JOB_ISSUE_ESCALATED", "JOB_ISSUE_AUTO_ESCALATED", "JOB_ISSUE_INFO_REQUESTED", "JOB_ISSUE_DEADLINE_REMINDER", "JOB_ISSUE_UNRESOLVED", "JOB_DEPOSIT_PAID", "JOB_BALANCE_PAID", "JOB_PAYOUT_SENT", "NEW_REVIEW", "JOB_CLOSE_REMINDER", "JOB_CLOSE_EXPIRED", "JOB_TO_CLOSE", "JOB_INTERRUPT_REQUESTED", "RECURRING_VISIT_SKIPPED", "RECURRING_JOB_STOPPED", "JOB_DAY_SKIP_REQUESTED", "JOB_EXTRA_ANSWERED"]);
const CLIENT_RICHIESTE_TYPES = new Set([
  "NEW_QUOTE",
  "QUOTE_DATE_CONFIRMED",
  "QUOTE_DATE_REJECTED",
  "QUOTE_WITHDRAWN",
  "QUOTE_DEPOSIT_REFUNDED",
  "LEAD_DECLINED",
  "QUOTE_DATE_CHANGED",
  "BOOKING_DATE_CHANGE_UNANSWERED",
  "QUOTE_UPDATED",
  "GUIDED_REQUEST_EXPIRED",
  "REQUEST_FORWARDED",
  "REQUEST_FORWARD_NO_MATCH",
  "REQUEST_MATCHED_LATER",
  "WAITING_REQUEST_STILL_NEEDED",
  "REQUEST_CHOICE_REMINDER",
  "TIMELINE_MESSAGE_FROM_PROFESSIONAL",
]);
const CLIENT_LAVORI_TYPES = new Set(["JOB_COMPLETED", "JOB_WITHDRAWAL_RECEIVED", "JOB_STAGE_DONE", "JOB_STAGE_CHARGED", "JOB_STAGE_PAYMENT_DUE", "JOB_DOCUMENT_READY", "PROFESSIONAL_ON_THE_WAY", "JOB_DAY_DONE", "JOB_DATES_UPDATED", "JOB_NEXT_DAY_REMINDER", "JOB_DAY_SKIP_ANSWERED", "JOB_EXTRA_PROPOSED", "BOOKING_ARRIVAL_TIME", "JOB_CONFIRM_REMINDER", "JOB_EARLY_DONE_ASKED", "JOB_AUTO_CONFIRMED", "REVIEW_REMINDER", "BOOKING_CANCELED_BY_PROFESSIONAL", "BOOKING_REOPENED_BY_PROFESSIONAL", "JOB_ISSUE_REFUND_OFFERED", "RECURRING_VISIT_SKIPPED", "RECURRING_JOB_STOPPED"]);
// Messaggi di chat non letti, indipendentemente dal ruolo — un viewer
// riceve sempre e solo il tipo pertinente al proprio lato (mai entrambi),
// quindi sommare i due insiemi è sicuro. Usato per il pallino sulla voce
// di menu "Chat" (richiesta esplicita dell'utente).
const CHAT_MESSAGE_TYPES = new Set(["TIMELINE_MESSAGE_FROM_CLIENT", "TIMELINE_MESSAGE_FROM_PROFESSIONAL"]);

/**
 * Pagina+tab a cui porta un click sul toast di una notifica (richiesta
 * esplicita dell'utente: "se ci cliccano sopra fagli aprire l'aggiornamento
 * relativo a quel banner") — ogni `type` appartiene già a esattamente uno
 * dei quattro insiemi sopra (pagina professionista/cliente × sezione
 * richieste/lavori, mai ambiguo), stessa fonte di verità riusata invece di
 * una seconda mappa parallela.
 */
export function notificationDestination(type: string): { page: "/dashboard" | "/le-mie-richieste"; tab: "richieste" | "lavori" } | null {
  if (PROFESSIONAL_RICHIESTE_TYPES.has(type)) return { page: "/dashboard", tab: "richieste" };
  if (PROFESSIONAL_LAVORI_TYPES.has(type)) return { page: "/dashboard", tab: "lavori" };
  if (CLIENT_RICHIESTE_TYPES.has(type)) return { page: "/le-mie-richieste", tab: "richieste" };
  if (CLIENT_LAVORI_TYPES.has(type)) return { page: "/le-mie-richieste", tab: "lavori" };
  return null;
}

function countByTypes(notifications: UnreadNotification[], types: Set<string>): number {
  return notifications.filter((n) => types.has(n.type)).length;
}

export function professionalSectionCounts(notifications: UnreadNotification[]): { richieste: number; lavori: number } {
  return {
    richieste: countByTypes(notifications, PROFESSIONAL_RICHIESTE_TYPES),
    lavori: countByTypes(notifications, PROFESSIONAL_LAVORI_TYPES),
  };
}

export function clientSectionCounts(notifications: UnreadNotification[]): { richieste: number; lavori: number } {
  return {
    richieste: countByTypes(notifications, CLIENT_RICHIESTE_TYPES),
    lavori: countByTypes(notifications, CLIENT_LAVORI_TYPES),
  };
}

function getPayloadValue(payload: unknown, key: string): string | null {
  if (payload && typeof payload === "object" && key in payload) {
    const value = (payload as Record<string, unknown>)[key];
    if (typeof value === "string") return value;
  }
  return null;
}

function payloadString(n: UnreadNotification, key: string): string | null {
  return getPayloadValue(n.payload, key);
}

/**
 * Path completo (con query) a cui portare il click su una notifica —
 * richiesta esplicita dell'utente: "sia quella popup [toast] che quella del
 * pulsante della campanella deve portare alla richiesta specifica in
 * richieste ricevute non in dashboard". Scoped al lato professionista, la
 * sola metà nominata dall'utente: `/dashboard/richieste` (la pipeline
 * completa, CLAUDE.md §41, che mostra sia le richieste da quotare sia i
 * lavori accettati/completati nello stesso posto) sostituisce sempre la
 * generica `/dashboard?tab=...` quando il payload porta un
 * `guidedRequestId` (arricchito lato backend anche per i tipi booking-only
 * che prima avevano solo `bookingId`) — mai più la pagina /dashboard per un
 * click su una notifica professionista. Lato cliente resta il
 * comportamento generico pagina+tab già esistente (`notificationDestination`),
 * non toccato: `/le-mie-richieste?open=` naviga solo tra le "Le mie
 * richieste", non tra "Lavori accettati", un deep-link lì rischierebbe di
 * atterrare sul tab sbagliato per le notifiche di lavoro.
 *
 * Per un messaggio di chat (`TIMELINE_MESSAGE_FROM_CLIENT`/
 * `FROM_PROFESSIONAL`) il click non deve solo scrollare/evidenziare la card,
 * deve aprire direttamente la conversazione (richiesta esplicita
 * dell'utente: "quando c'è un nuovo messaggio, porta direttamente nella
 * chat aperta") — un nuovo parametro `&chat=<professionalProfileId>` (già
 * presente nel payload di questi due tipi, vedi `unreadThreadCounts`)
 * lascia che la pagina di destinazione apra da sola il `TimelineModal`
 * giusto una volta trovata la card, senza introdurre un secondo canale di
 * comunicazione parallelo all'URL già usato per `open`/`tab`.
 */
export function notificationDeepLink(type: string, payload: unknown): string | null {
  // Richiesta nuova in "Lavori cercati" (docs/changelog/2026-11-19-lavori-cercati-in-oggi.md):
  // una sola porta a "Rispondi", più di una alla pagina con la mappa.
  if (type === "BOARD_NEARBY") {
    const id = getPayloadValue(payload, "boardRequestId");
    const count = typeof payload === "object" && payload !== null ? (payload as { count?: unknown }).count : undefined;
    if (!id || (typeof count === "number" && count > 1)) return "/lavora-con-noi";
    const trade = getPayloadValue(payload, "boardTrade");
    // `da=avviso` serve solo a contare da dove parte "Rispondi" (docs/changelog/2026-11-20-migliorie-lavori-cercati.md).
    return `/rispondi?richiesta=${encodeURIComponent(id)}${trade && isProfessionalCategorySlug(trade) ? `&categoria=${trade}` : ""}&${BOARD_FROM_PARAM}=avviso`;
  }
  // Richiesta cambiata dal cliente: si apre proprio quella (scelta di Luca,
  // docs/changelog/2026-12-01-cambiare-orario-richiesta.md).
  if (type === "REQUEST_SLOT_CHANGED" || type === "REQUEST_EDITED") {
    const guidedRequestId = getPayloadValue(payload, "guidedRequestId");
    return guidedRequestId ? `/dashboard/richieste?open=${guidedRequestId}` : "/dashboard/richieste";
  }
  // Promemoria (docs/CHANGELOG.md §130): stesso tipo per entrambi i ruoli,
  // il lato è nel payload (`audience`), non deducibile dal solo `type`.
  if (type === "REQUEST_REMINDER") {
    const guidedRequestId = getPayloadValue(payload, "guidedRequestId");
    if (!guidedRequestId) return null;
    return getPayloadValue(payload, "audience") === "PROFESSIONAL"
      ? `/dashboard/richieste?open=${guidedRequestId}`
      : `/le-mie-richieste?tab=richieste&open=${guidedRequestId}`;
  }
  // Lavori ricorrenti (docs/changelog/2026-11-09-lavori-ricorrenti.md): a tutti e due, il lato è nel payload.
  if (type === "RECURRING_VISIT_SKIPPED" || type === "RECURRING_JOB_STOPPED") {
    const guidedRequestId = getPayloadValue(payload, "guidedRequestId");
    if (getPayloadValue(payload, "audience") === "PROFESSIONAL") return guidedRequestId ? `/dashboard/richieste?open=${guidedRequestId}` : "/dashboard/agenda";
    return guidedRequestId ? `/le-mie-richieste?tab=lavori&open=${guidedRequestId}` : "/le-mie-richieste?tab=lavori";
  }
  // Promemoria di una voce di "Tocca a te": porta allo stesso punto del pulsante del riquadro e dell'email
  // (docs/changelog/2026-12-02-email-e-tocca-a-te.md).
  // "Il lavoro è terminato" con "Com'è andata?" ancora da rispondere: come i pulsanti dell'email
  // (docs/changelog/2026-12-10-email-terminato-pulsanti.md).
  const confirmAsked = type === "JOB_COMPLETED" && !!payload && typeof payload === "object" && (payload as Record<string, unknown>).confirmAsked === true;
  if (type === "JOB_CONFIRM_REMINDER" || type === "JOB_EARLY_DONE_ASKED" || type === "REVIEW_REMINDER" || confirmAsked) {
    const guidedRequestId = getPayloadValue(payload, "guidedRequestId");
    if (!guidedRequestId) return "/le-mie-richieste?tab=lavori";
    return clientToDoPath({ guidedRequestId, bookingId: getPayloadValue(payload, "bookingId"), professionalProfileId: null, action: type === "REVIEW_REMINDER" ? "review" : "complete" });
  }
  // Lavori su più giorni: il promemoria della sera e la risposta su "Domani non ci sono"
  // aprono proprio quel lavoro (docs/changelog/2026-12-09-lavori-piu-giorni-promemoria-ogni-giorno.md).
  if (type === "JOB_DAY_SKIP_REQUESTED" || type === "JOB_EXTRA_ANSWERED" || type === "JOB_STAGE_PAID" || type === "JOB_STAGE_REJECTED") {
    const bookingId = getPayloadValue(payload, "bookingId");
    return bookingId ? `/dashboard/agenda?booking=${bookingId}` : "/dashboard/agenda";
  }
  if (type === "JOB_NEXT_DAY_REMINDER" || type === "JOB_DAY_SKIP_ANSWERED" || type === "JOB_EXTRA_PROPOSED" || type === "JOB_STAGE_DONE" || type === "JOB_STAGE_CHARGED" || type === "JOB_STAGE_PAYMENT_DUE") {
    const guidedRequestId = getPayloadValue(payload, "guidedRequestId");
    return guidedRequestId ? `/le-mie-richieste?tab=lavori&open=${guidedRequestId}` : "/le-mie-richieste?tab=lavori";
  }
  if (type === "REBOOK_REMINDER") {
    const guidedRequestId = getPayloadValue(payload, "guidedRequestId");
    return guidedRequestId ? `/le-mie-richieste?tab=lavori&open=${guidedRequestId}` : "/le-mie-richieste?tab=lavori";
  }
  // Chi segnala non ha una pagina (docs/CHANGELOG.md §319): presa in carico
  // ed esito stanno nella notifica e nell'email.
  if (type === "CONTENT_REPORT_RECEIVED" || type === "CONTENT_REPORT_DECISION") return null;
  // Decisioni sui propri contenuti (docs/CHANGELOG.md §144): nella pagina
  // /segnalazioni, fuori dal menu, con motivazione e contestazione.
  if (type.startsWith("CONTENT_REPORT_")) {
    const contentReportId = getPayloadValue(payload, "contentReportId");
    return contentReportId ? `/segnalazioni#segnalazione-${contentReportId}` : "/segnalazioni";
  }
  // Pagamento ricevuto: porta dove c'è la fattura (collaudo E-13).
  if (type === "SUBSCRIPTION_PAID") return "/dashboard/documenti";
  if (type === "SUBSCRIPTION_WITHDRAWAL_RECEIVED" || type === "SUBSCRIPTION_WITHDRAWAL_DONE" || type === "SUBSCRIPTION_WITHDRAWAL_REJECTED") return "/dashboard/abbonamento";
  if (type === "ADMIN_JOB_WITHDRAWAL_LATE") return (payload as { waitingForProfessional?: unknown } | null)?.waitingForProfessional === true ? "/admin/lavori" : "/admin/pagamenti";
  if (type === "ADMIN_SUBSCRIPTION_WITHDRAWAL") return "/admin/pagamenti";
  if (type.startsWith("SUBSCRIPTION_")) return "/dashboard/abbonamento";
  if (type === "TERMS_CHANGED") return "/termini#versioni";
  // Decisione su una segnalazione (docs/CHANGELOG.md §164): arriva a
  // entrambe le parti, il lato è nel payload come per i promemoria.
  // Anche le notifiche delle controversie (§167): senza `audience` sono del professionista.
  // La misura porta al lavoro, dove c'è il ricorso (docs/changelog/2026-12-01-avviso-misure-e-ricorso.md);
  // gli avvisi vecchi senza lavoro vanno alle richieste.
  if (type === "JOB_ISSUE_SANCTION") {
    const guidedRequestId = getPayloadValue(payload, "guidedRequestId");
    return guidedRequestId ? `/dashboard/richieste?open=${guidedRequestId}` : "/dashboard/richieste";
  }
  // Pagamenti online dei lavori (§168).
  // Pagamenti online: la loro scheda (docs/changelog/2026-10-28-fisco-e-pagamenti-schede.md).
  if (type === "JOB_PAYOUT_ACCOUNT_NEEDED" || type === "JOB_PAYOUT_FAILED" || type === "PAYOUT_IBAN_MISMATCH" || type === "PAYOUT_IBAN_MATCHED") return "/dashboard/fiscale/pagamenti";
  if (type === "DAC7_ANNUAL_NOTICE") return "/dashboard/fiscale/dac7";
  if (type === "DAC7_DATA_REMINDER") return "/dashboard/fiscale";
  if (type === "ADMIN_DAC7_NEEDS_CORRECTION") return "/admin/finanza";
  if (type === "ADMIN_DAC7_DUE") return "/admin/finanza/dac7";
  if (type === "ADMIN_URGENCY_ALERT") return "/admin";
  if (type === "ADMIN_SEARCH_DEMAND_ALERT") return "/admin/numeri-professionisti";
  if (type === "ADMIN_BOARD_UNCOVERED") return "/admin/richieste-da-seguire";
  if (type === "ADMIN_WEEKLY_ADVICE") return "/admin/andamento";
  if (type === "ADMIN_CLAIMED_CASES_DUE") return "/admin?chi=mie";
  if (type === "ADMIN_SUSPICIOUS_ACCOUNTS") return "/admin/account-sospetti";
  if (type === "ADMIN_IDENTITY_MANUAL_REVIEW") return "/admin/verifiche";
  if (type === "ADMIN_AI_BUDGET") return "/admin/proposte-ia";
  // Documenti contabili (docs/CHANGELOG.md §378).
  if (type === "MONTHLY_DOCUMENTS_READY" || type === "CLIENT_DOCUMENTS_TO_FIX" || type === "WITHHOLDING_CERTIFICATES_REMINDER") return "/dashboard/documenti";
  if (type === "ADMIN_FEE_RECONCILIATION" || type === "ADMIN_SUBSCRIPTION_DUPLICATE") return "/admin/finanza";
  if (type === "ADMIN_JOB_ISSUE_TO_REVIEW" || type === "ADMIN_JOB_ISSUE_APPEAL") return "/admin/problemi";
  // Copia del documento per il cliente (§387): apre subito i documenti della richiesta.
  if (type === "JOB_DOCUMENT_READY") {
    const guidedRequestId = getPayloadValue(payload, "guidedRequestId");
    return guidedRequestId ? `/le-mie-richieste?tab=lavori&open=${guidedRequestId}&documenti=1` : "/le-mie-richieste?tab=lavori";
  }
  // Verifica fiscale e d'identità (docs/CHANGELOG.md §253).
  if (type === "TAX_ID_INVALID" || type === "FISCAL_ENTITY_TYPE_CHANGED") return "/dashboard/fiscale";
  if (type === "PROFILE_SETUP_REMINDER") {
    // Carta per i mesi gratis (docs/changelog/2026-10-30-iscrizione-carta-solida.md): dritti ai livelli.
    const missing = payload && typeof payload === "object" ? (payload as { missing?: unknown }).missing : null;
    return Array.isArray(missing) && missing.includes("CARD") ? "/dashboard/abbonamento#livelli" : "/dashboard";
  }
  if (type === "AGENDA_REMINDER") return "/dashboard/agenda?tab=disponibilita";
  if (type === "AWAY_ENDING" || type === "AWAY_SUGGESTED") return "/dashboard/agenda?tab=orari";
  if (type === "AGENDA_TOMORROW_SUMMARY") return "/dashboard/agenda";
  if (type.startsWith("IDENTITY_VERIFICATION_") || type === "PROFILE_VERIFICATION_REMOVED") return "/dashboard/verifica-identita";
  if (type === "PORTFOLIO_PHOTOS_REMOVED") return "/dashboard/profilo#profilo-portfolio";
  if (type === "ADMIN_JOB_BALANCE_UNPAID" || type === "ADMIN_JOB_NOT_CLOSED" || type === "ADMIN_STRIPE_DISPUTE" || type === "ADMIN_STRIPE_DISPUTE_DUE" || type === "ADMIN_JOB_PAYMENT_LONG_HOLD" || type === "ADMIN_JOB_REFUND_FAILED" || type === "ADMIN_JOB_REFUND_OUTSIDE" || type === "ADMIN_STRIPE_UNKNOWN_PAYMENT" || type === "ADMIN_STRIPE_ACCOUNT_UNREADABLE") return "/admin/pagamenti";
  if (type === "JOB_DEPOSIT_PAID" || type === "JOB_BALANCE_PAID" || type === "JOB_PAYOUT_SENT" || type === "JOB_STRIPE_DISPUTE" || type === "JOB_STRIPE_DISPUTE_NOTE_DUE" || type === "JOB_PAYMENT_DEBT" || type === "JOB_REFUND_WAITING_FUNDS") {
    const guidedRequestId = getPayloadValue(payload, "guidedRequestId");
    return guidedRequestId ? `/dashboard/richieste?open=${guidedRequestId}` : "/dashboard/richieste";
  }
  if (type === "JOB_BALANCE_DUE" || type === "JOB_BALANCE_UNPAID" || type === "JOB_BALANCE_AUTO_CHARGED" || type === "JOB_PAYMENT_CONFIRMED" || type === "JOB_REFUND_PENDING" || type === "JOB_REFUND_COMPLETED") {
    const guidedRequestId = getPayloadValue(payload, "guidedRequestId");
    return guidedRequestId ? `/le-mie-richieste?tab=lavori&open=${guidedRequestId}` : "/le-mie-richieste?tab=lavori";
  }
  if (type === "BOOKING_REOPEN_REQUESTED" || type === "BOOKING_REOPEN_DECLINED") {
    const guidedRequestId = getPayloadValue(payload, "guidedRequestId");
    if (getPayloadValue(payload, "audience") === "PROFESSIONAL") return guidedRequestId ? `/dashboard/richieste?open=${guidedRequestId}` : "/dashboard/richieste";
    return guidedRequestId ? `/le-mie-richieste?tab=lavori&open=${guidedRequestId}` : "/le-mie-richieste?tab=lavori";
  }
  // Recensioni: il professionista risponde dalla sua pagina Recensioni, il cliente legge la risposta tra le sue.
  if (type === "NEW_REVIEW" || type === "REVIEW_REPLY_REMINDER") {
    const reviewId = getPayloadValue(payload, "reviewId");
    return `/dashboard/recensioni${reviewId ? `#recensione-${reviewId}` : ""}`;
  }
  if (type === "ADMIN_REVIEW_HELD") {
    const clientId = getPayloadValue(payload, "clientId");
    return clientId ? `/admin/utenti/${clientId}?scheda=recensioni` : "/admin";
  }
  if (type === "REVIEW_REPLIED") {
    const reviewId = getPayloadValue(payload, "reviewId");
    return `/le-mie-recensioni${reviewId ? `#recensione-${reviewId}` : ""}`;
  }
  if (type === "JOB_REFUND_REJECTED") {
    // Chi aveva chiesto il rimborso può essere il cliente o il professionista.
    const guidedRequestId = getPayloadValue(payload, "guidedRequestId");
    if (getPayloadValue(payload, "audience") === "PROFESSIONAL") return guidedRequestId ? `/dashboard/richieste?open=${guidedRequestId}` : "/dashboard/richieste";
    return guidedRequestId ? `/le-mie-richieste?tab=lavori&open=${guidedRequestId}` : "/le-mie-richieste?tab=lavori";
  }
  if (type.startsWith("JOB_ISSUE_")) {
    const guidedRequestId = getPayloadValue(payload, "guidedRequestId");
    const professional = getPayloadValue(payload, "audience") !== "CLIENT";
    if (!guidedRequestId) return professional ? "/dashboard/richieste" : "/le-mie-richieste?tab=lavori";
    return professional ? `/dashboard/richieste?open=${guidedRequestId}` : `/le-mie-richieste?tab=lavori&open=${guidedRequestId}`;
  }
  const destination = notificationDestination(type);
  if (!destination) return null;
  const guidedRequestId = getPayloadValue(payload, "guidedRequestId");
  const professionalProfileId = CHAT_MESSAGE_TYPES.has(type) ? getPayloadValue(payload, "professionalProfileId") : null;
  const chatSuffix = professionalProfileId ? `&chat=${professionalProfileId}` : "";
  if (destination.page !== "/dashboard") {
    // Richiesta esplicita dell'utente: il click non deve solo cambiare tab,
    // deve portare all'esatta altezza dell'aggiornamento — `?open=` (già
    // gestito da /le-mie-richieste per la tab "richieste") porta ora anche
    // il `guidedRequestId` di origine per gli eventi "lavori" (JOB_COMPLETED,
    // BOOKING_CANCELED_BY_PROFESSIONAL, ecc. lo portano già nel payload,
    // arricchito lato backend — vedi bookings.service.ts), disambiguato dal
    // `tab` esplicito già presente in URL.
    return guidedRequestId
      ? `${destination.page}?tab=${destination.tab}&open=${guidedRequestId}${chatSuffix}`
      : `${destination.page}?tab=${destination.tab}`;
  }
  return guidedRequestId ? `/dashboard/richieste?open=${guidedRequestId}${chatSuffix}` : "/dashboard/richieste";
}

/**
 * Conteggio (non solo presenza) delle notifiche non lette per id — richiesta
 * esplicita dell'utente: "aggiungere un pallino rosso di fianco al pulsante
 * contatta/cronologia con un numero all'interno del numero degli
 * aggiornamenti ricevuti". `extractPayloadId` (sotto) resta per il badge
 * booleano "Nuovo" già esistente, derivata da questa mappa per non
 * duplicare il filtro.
 */
function countPayloadId(notifications: UnreadNotification[], key: "guidedRequestId" | "bookingId" | "quoteId"): Map<string, number> {
  const counts = new Map<string, number>();
  for (const n of notifications) {
    const value = payloadString(n, key);
    if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}

function extractPayloadId(notifications: UnreadNotification[], key: "guidedRequestId" | "bookingId" | "quoteId"): Set<string> {
  return new Set(countPayloadId(notifications, key).keys());
}

/**
 * ID delle richieste guidate/prenotazioni con un aggiornamento non letto —
 * richiesta esplicita dell'utente ("rendilo evidente anche nella lista"):
 * oltre al numeretto per sezione (già esistente), la singola card/riga
 * della lista che ha generato la notifica deve distinguersi visivamente
 * (badge "Nuovo"), non solo il conteggio aggregato del tab. Ogni tipo di
 * notifica porta `guidedRequestId` o `bookingId` nel payload (mai
 * entrambi assenti — vedi i punti di creazione in NotificationsService),
 * quindi basta un set per tipo di chiave.
 */
export function unreadGuidedRequestIds(notifications: UnreadNotification[]): Set<string> {
  return extractPayloadId(notifications, "guidedRequestId");
}

export function unreadBookingIds(notifications: UnreadNotification[]): Set<string> {
  return extractPayloadId(notifications, "bookingId");
}

/**
 * ID dei singoli preventivi con un aggiornamento non letto (richiesta
 * esplicita dell'utente: "metti un simbolo sul preventivo... per far capire
 * che è proprio quello che ha ricevuto un aggiornamento") — a differenza di
 * `unreadGuidedRequestIds`, serve a distinguere QUALE preventivo tra più
 * ricevuti per la stessa richiesta (il fan-out, CLAUDE.md §14, può
 * raggiungere più professionisti: una richiesta può avere più preventivi,
 * il numeretto a livello di richiesta da solo non basta a capire quale sia
 * cambiato). La maggior parte degli eventi legati a un preventivo porta già
 * `quoteId` nel payload (NEW_QUOTE, QUOTE_DATE_*, QUOTE_REJECTED,
 * QUOTE_WITHDRAWN — vedi i punti di notify in quotes.service.ts).
 */
export function unreadQuoteIds(notifications: UnreadNotification[]): Set<string> {
  return extractPayloadId(notifications, "quoteId");
}

/**
 * Varianti "conteggio" delle tre mappe sopra (richiesta esplicita
 * dell'utente: il pallino accanto a "Contatta/Cronologia" deve avere "un
 * numero all'interno del numero degli aggiornamenti ricevuti", non solo un
 * indicatore booleano) — stessa granularità già in uso per il badge "Nuovo"
 * (per richiesta guidata, per prenotazione, per singolo preventivo).
 */
export function unreadGuidedRequestCounts(notifications: UnreadNotification[]): Map<string, number> {
  return countPayloadId(notifications, "guidedRequestId");
}
export function unreadBookingCounts(notifications: UnreadNotification[]): Map<string, number> {
  return countPayloadId(notifications, "bookingId");
}
export function unreadQuoteCounts(notifications: UnreadNotification[]): Map<string, number> {
  return countPayloadId(notifications, "quoteId");
}

/**
 * Conteggio per singolo thread cliente↔professionista (richiesta esplicita
 * dell'utente: il pallino su "Contatta/Cronologia" nella sezione "Inviata a"
 * — prima che esista un preventivo — deve riflettere gli aggiornamenti di
 * QUEL professionista specifico, non di un altro nella stessa richiesta a
 * più destinatari). Chiave composita `guidedRequestId:professionalProfileId`
 * — solo i tipi con entrambi i campi nel payload (LEAD_DECLINED,
 * TIMELINE_MESSAGE_FROM_CLIENT/FROM_PROFESSIONAL) contribuiscono; gli altri
 * (es. GUIDED_REQUEST_EXPIRED, senza un professionista specifico) restano
 * fuori per costruzione, corretto: non appartengono a un thread preciso.
 */
export function unreadThreadCounts(notifications: UnreadNotification[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const n of notifications) {
    const guidedRequestId = payloadString(n, "guidedRequestId");
    const professionalProfileId = payloadString(n, "professionalProfileId");
    if (!guidedRequestId || !professionalProfileId) continue;
    const key = `${guidedRequestId}:${professionalProfileId}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

/**
 * Somma additiva di due mappe conteggio (nuova istanza, mai muta gli
 * argomenti) — usata per i poll periodici di `/dashboard`,
 * `/dashboard/richieste` e `/le-mie-richieste` (richiesta esplicita
 * dell'utente: "al professionista ancora non si capisce che è arrivato un
 * nuovo messaggio da quella particolare richiesta"): ogni tick del poll
 * interroga `GET /notifications/unread`, che per costruzione restituisce
 * solo le notifiche arrivate DOPO l'ultimo `markNotificationsRead()` (il
 * tick precedente le ha già segnate come lette) — sommare invece di
 * sostituire mantiene visibili i pallini già mostrati in questa sessione
 * finché non vengono esplicitamente aperti/letti in UI.
 */
export function mergeCounts(base: Map<string, number>, extra: Map<string, number>): Map<string, number> {
  if (extra.size === 0) return base;
  const merged = new Map(base);
  for (const [key, value] of extra) merged.set(key, (merged.get(key) ?? 0) + value);
  return merged;
}

/**
 * Tipi delle notifiche non lette per richiesta guidata, dal più recente
 * (`listUnread` le dà già in quest'ordine): servono all'etichetta della
 * scheda del professionista per dire cosa è successo invece di "Novità"
 * (docs/changelog/2026-11-30-etichetta-cosa-e-successo.md).
 */
export function unreadGuidedRequestTypes(notifications: UnreadNotification[]): Map<string, string[]> {
  const types = new Map<string, string[]>();
  for (const n of notifications) {
    const id = payloadString(n, "guidedRequestId");
    if (id) types.set(id, [...(types.get(id) ?? []), n.type]);
  }
  return types;
}

/** Come `mergeCounts`: i tipi arrivati dopo vanno davanti, sono i più recenti. */
export function mergeTypes(base: Map<string, string[]>, extra: Map<string, string[]>): Map<string, string[]> {
  if (extra.size === 0) return base;
  const merged = new Map(base);
  for (const [key, value] of extra) merged.set(key, [...value, ...(merged.get(key) ?? [])]);
  return merged;
}

export function mergeIds(base: Set<string>, extra: Set<string>): Set<string> {
  if (extra.size === 0) return base;
  return new Set([...base, ...extra]);
}

/**
 * Somma più conteggi non letti provenienti da mappe diverse (bug reale
 * trovato da un agente di verifica: `AcceptedJobCard`/`BookingRow` erano
 * cablati solo su `unreadBookingCounts`/`unreadQuoteCounts`, che indicizzano
 * per `bookingId`/`quoteId` — ma un messaggio di chat
 * (`TIMELINE_MESSAGE_FROM_CLIENT`/`FROM_PROFESSIONAL`) porta solo
 * `guidedRequestId`+`professionalProfileId` nel payload, mai `bookingId`/
 * `quoteId`: il pallino non si accendeva mai per un nuovo messaggio su un
 * lavoro già accettato o su un preventivo). Sicuro contro il doppio
 * conteggio: nessun tipo di notifica porta contemporaneamente `bookingId`/
 * `quoteId` E la coppia `guidedRequestId`+`professionalProfileId` usata da
 * `unreadThreadCounts` (verificato sui punti di notify esistenti — solo
 * `LEAD_DECLINED`/`TIMELINE_MESSAGE_*` portano quella coppia, nessuno dei
 * due porta anche `bookingId`/`quoteId`), quindi sommare le mappe non
 * duplica mai lo stesso evento.
 */
export function combineUnreadCounts(...counts: (number | undefined)[]): number | undefined {
  const total = counts.reduce((sum: number, c) => sum + (c ?? 0), 0);
  return total > 0 ? total : undefined;
}

/**
 * Numeretto per voce del menu account (AccountMenu, header) — richiesta
 * esplicita dell'utente: oltre al totale accanto al nome, il numero deve
 * comparire anche sulla voce di menu che porta alla pagina con la novità
 * (es. "Dashboard" per un professionista, "Le mie visite" per un cliente).
 * Tutte le notifiche esistenti per un ruolo confluiscono oggi in un'unica
 * pagina (rispettivamente /dashboard e /le-mie-richieste — le due liste già
 * coperte da professionalSectionCounts/clientSectionCounts sopra), quindi
 * la mappa è {"href": count} con una sola voce diversa da zero.
 */
export function accountMenuUnreadCounts(isProfessional: boolean, notifications: UnreadNotification[]): Record<string, number> {
  const chat = countByTypes(notifications, CHAT_MESSAGE_TYPES);
  if (isProfessional) {
    const { richieste, lavori } = professionalSectionCounts(notifications);
    // Menu a sezioni (docs/CHANGELOG.md §147): richieste e lavori vivono
    // entrambi in "Richieste e lavori", che porta il totale. "Oggi" non ha
    // numeretto (mostra già i propri contatori in pagina, un secondo badge
    // uguale sarebbe un doppione). "Messaggi" (richiesta esplicita
    // dell'utente) porta solo i messaggi di conversazione non letti.
    return { "/dashboard/richieste": richieste + lavori, "/chat": chat };
  }
  const { richieste, lavori } = clientSectionCounts(notifications);
  return { "/le-mie-richieste": richieste + lavori, "/chat": chat };
}
