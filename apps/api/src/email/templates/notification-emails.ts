import {
  PAST_DUE_GRACE_DAYS,
  AGENDA_LOOKAHEAD_DAYS,
  CONTENT_REPORT_TARGET_LABEL,
  JOB_ISSUE_SANCTION_WINDOW_DAYS,
  jobIssueSanctionNotice,
  JOB_ISSUE_INFO_HOURS,
  JOB_ISSUE_LABEL,
  JOB_ISSUE_PRO_REPLY_HOURS,
  JOB_ISSUE_SANCTION_LABEL,
  BAD_WORK_REPORT_DAYS,
  ONLINE_LONG_HOLD_ALERT_DAYS,
  ONLINE_APP_FEE_PERCENT,
  ONLINE_RELEASE_DAYS,
  ONLINE_PAYMENT_HOW_HREF,
  ONLINE_RELEASE_RULE,
  PAYOUT_BANK_DAYS,
  REFUND_CARD_WHEN,
  ONLINE_MAX_HOLD_DAYS,
  SEARCH_DEMAND_ALERT_DAYS,
  SITE_ADVICE_LEVEL_LABEL,
  type SiteAdviceLevel,
  asScheduleChange,
  formatItalianUntil,
  jobPlaceLabel,
  serviceModeLabel,
  moderationActionOwnerText,
  moderationGround,
  ACCOUNT_CLOSURE_NOTICE_DAYS,
  quoteChangeWhat,
  scheduleChangeAlternative,
  scheduleChangeObject,
  type ContentReportTargetType,
  type JobIssueSanction,
  type JobIssueType,
  type ModerationAction,
  TERMS_CHANGES,
  findTermsChange,
  formatTermsDate,
  onlineFeeWithVatEurCents,
  requestEditPartsText,
  requestSlotText,
  type RequestEditPart,
  type RequestSlot,
  CLIENT_TO_DO_WORDS,
  formatAppointmentDate,
  clientToDoPath,
  type ClientToDoAction,
  type ClientToDoKind,
  ilGiorno,
  rescheduleFreeCancelText,
  formatAutoChargeDay, formatPhoneForDisplay, withdrawalRightLine, withdrawalFormText, withdrawalHowText, withdrawnAtLabel, formatEurCents, type QuoteSellerContacts } from "@professionisti/shared";
import { EMAIL_BRAND, frontendUrl } from "../email-brand";
import type { EmailContent, EmailDetail } from "../email-layout";
import { requestPhotos } from "./job-emails";
import { descriptionDetail, formatAppointment, formatAppointmentSpan, formatCard, formatDay, formatDeadline, formatEur } from "../email-format";

/**
 * Testi delle email che accompagnano le notifiche del sito
 * (docs/CHANGELOG.md §185). Una voce per ogni tipo di notifica che parte
 * anche via email; i tipi assenti restano solo sul sito (chat, promemoria
 * "ricordamelo", rifiuto di un singolo professionista: arrivano spesso e
 * riempirebbero la casella).
 *
 * Il payload delle notifiche è volutamente piccolo (id e poco altro): i dati
 * da mostrare (categoria, nome dell'attività, data) li carica
 * `NotificationsService` e arrivano qui come contesto.
 *
 * Mai un dato di contatto del cliente prima dell'accettazione del
 * preventivo (CLAUDE.md §5 punto 9): al professionista si scrivono solo
 * categoria e città.
 */
export type NotificationEmailContext = {
  /** Nome del destinatario, per il saluto. */
  name: string | null;
  category: string | null;
  city: string | null;
  /** Nome dell'attività del professionista coinvolto. */
  businessName: string | null;
  /** Appuntamento: data del preventivo o della prenotazione. */
  when: Date | null;
  /** Data proposta dal cliente (QUOTE_DATE_PROPOSED). */
  proposedWhen: Date | null;
  /** Descrizione della richiesta, per capire di quale lavoro si tratta (docs/CHANGELOG.md §228). */
  description?: string | null;
};

type Payload = Record<string, unknown>;
type Builder = (payload: Payload, ctx: NotificationEmailContext) => EmailContent | null;

/** Nota scritta dall'altra parte, riportata nell'email (docs/CHANGELOG.md §196). */
/** Titolo dell'email sul preventivo con data o orario cambiati: un avviso, non un ordine. */
const QUOTE_SCHEDULE_CHANGED_TITLE: Record<"date" | "time" | "both", string> = {
  date: "Nuova data nel preventivo",
  time: "Nuovo orario nel preventivo",
  both: "Nuova data e nuovo orario nel preventivo",
};

function quotedNote(payload: Payload): string[] {
  return typeof payload.note === "string" && payload.note.trim() ? [`Nota: "${payload.note.trim()}"`] : [];
}

/** Nota di prima e nota nuova, per le modifiche che cambiano solo la nota (docs/CHANGELOG.md §228). */
function noteChange(payload: Payload, previousLabel = "Nota di prima", newLabel = "Nota nuova"): string[] {
  const previous = typeof payload.previousNote === "string" ? payload.previousNote.trim() : "";
  const current = typeof payload.note === "string" ? payload.note.trim() : "";
  if (!previous || previous === current) return quotedNote(payload);
  return [`${previousLabel}: "${previous}"`, current ? `${newLabel}: "${current}"` : "La nota è stata tolta."];
}

/** Appuntamento invariato dal payload, per le modifiche che cambiano solo la nota (§228). */
function unchangedSlot(payload: Payload): { label: string; value: string }[] {
  const slot = slotText(payload.to);
  return slot ? [{ label: "Appuntamento (invariato)", value: slot }] : [];
}

/**
 * Pulsante di un promemoria al cliente: stessa parola e stesso indirizzo della
 * voce di "Tocca a te", che apre la scheda con la finestra giusta
 * (docs/changelog/2026-12-02-email-e-tocca-a-te.md).
 */
function toDoLink(payload: Payload, kind: ClientToDoKind, action: ClientToDoAction, label: string, problem = false): { label: string; url: string } {
  const guidedRequestId = str(payload.guidedRequestId);
  if (!guidedRequestId) return { label, url: `${frontendUrl()}/le-mie-richieste` };
  return { label, url: `${frontendUrl()}${clientToDoPath({ guidedRequestId, bookingId: str(payload.bookingId), professionalProfileId: null, action }, problem, kind)}` };
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

/** Ultime 4 cifre di un conto dal payload, solo se sono davvero 4 cifre o lettere. */
function last4Of(payload: Payload, key: string): string | null {
  const value = payload[key];
  return typeof value === "string" && /^[0-9A-Za-z]{4}$/.test(value) ? value : null;
}

function pro(ctx: NotificationEmailContext): string {
  return ctx.businessName ?? "Il professionista";
}

/** " entro il 6 gennaio 2027" per restituire i soldi dopo il ripensamento di 14 giorni (art. 56). */
function refundByText(payload: Record<string, unknown>): string {
  const by = str(payload.refundBy);
  return by ? ` entro il ${formatLongDate(by)}` : " entro 14 giorni";
}

function job(ctx: NotificationEmailContext): string {
  return ctx.category ? `${ctx.category}${ctx.city ? ` a ${ctx.city}` : ""}` : "il tuo lavoro";
}

/** Fatti e regola violata di una misura sull'account (E4-03). */
function accountMeasureReasons(payload: Record<string, unknown>, note: string | null): string[] {
  const ground = moderationGround(str(payload.ground));
  return [
    ...(note ? [`**Cosa è successo:** ${note}`] : []),
    ...(ground ? [`**${ground.kind === "law" ? "Legge violata" : "Regola violata"}:** ${ground.label}`] : []),
  ];
}

function accountMeasureAfter(): string[] {
  return [
    "Pensi che sia un errore? Rispondi a questa email o scrivici dal modulo Contatti. Una persona del nostro team rivede la decisione e ti risponde.",
    // scritte-admin: ok (nome ufficiale tra parentesi, DSA artt. 17 e 21)
    "Puoi anche andare dal giudice, o da un ente che aiuta a fare pace senza tribunale (organismo di risoluzione extragiudiziale).",
  ];
}

/** "8 dicembre 2026". */
function formatLongDate(iso: string): string {
  return new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Rome" });
}

/** "venerdì 15 novembre alle 17:30", ora italiana: per le ore vere (non gli appuntamenti). */
function formatDayTime(iso: string): string {
  const date = new Date(iso);
  const day = date.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Rome" });
  const time = date.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" });
  return `${day} alle ${time}`;
}

function jobDetails(ctx: NotificationEmailContext, extra: EmailDetail[] = []): EmailDetail[] {
  return [
    ...(ctx.category ? [{ label: "Lavoro", value: ctx.city ? `${ctx.category}, ${ctx.city}` : ctx.category }] : []),
    ...(ctx.businessName ? [{ label: "Professionista", value: ctx.businessName }] : []),
    ...(ctx.when ? [{ label: "Appuntamento", value: formatAppointment(ctx.when) }] : []),
    ...extra,
  ];
}

/** Totale del preventivo nel riquadro: "120 €" o "da 100 € a 150 €"; niente se tutte le voci sono "Su richiesta" (miglioria del collaudo 08/11). */
function quoteTotalDetail(payload: Record<string, unknown>): { label: string; value: string }[] {
  const min = typeof payload.totalMinEurCents === "number" ? payload.totalMinEurCents : 0;
  const max = typeof payload.totalMaxEurCents === "number" ? payload.totalMaxEurCents : 0;
  if (min <= 0 && max <= 0) return [];
  return [{ label: "Totale", value: min === max ? formatEur(min) : `da ${formatEur(min)} a ${formatEur(max)}` }];
}

/** Il professionista non vede il proprio nome nel riquadro. */
/**
 * Trattenuta sul pagamento online e dove trovare l'avviso (commercialista,
 * docs/changelog/2026-11-26-avviso-trattenuta.md): la stessa cifra che Stripe
 * trattiene al pagamento (onlineApplicationFeeHoldEurCents).
 */
// Cosa sono "avviso di trattenuta" e "cassetto fiscale", in mezza riga: alla prova alla cieca nessuno dei due
// lettori sapeva dirlo (Luca, 20/12/2026, docs/changelog/2026-12-20-scritte-pagamenti-quinto-giro.md).
// "Non devi pagare nulla": una fattura in arrivo sembrava un conto da pagare, come in "Come vieni pagato"
// (Luca, 21/12/2026, docs/changelog/2026-12-21-scritte-pagamenti-sesto-giro.md).
// Corta, sotto il pulsante: che la fattura delle trattenute arriva ogni mese e i giorni del bonifico li dice
// "Come vieni pagato", a un tocco; il cassetto fiscale qui non è più nominato (scelta 106 di Luca del
// 22/12/2026, docs/changelog/2026-12-22-scritte-pagamenti-meno-parole.md).
const FEE_NOTICE_LINE = "L'avviso di trattenuta non è una fattura: le trattenute sono già tolte da quello che ricevi, non devi pagare nulla.";
/** Apre il lavoro con i documenti già aperti, dove c'è "Avviso di trattenuta" (docs/changelog/2026-11-26-avviso-trattenuta.md). */
const proFeeNoticeLink = (payload: Payload) => ({
  label: "Scarica l'avviso di trattenuta",
  url: `${frontendUrl()}/dashboard/richieste${str(payload.guidedRequestId) ? `?open=${encodeURIComponent(str(payload.guidedRequestId)!)}&documenti=1` : ""}`,
});
/**
 * Quando il professionista riceve i soldi pagati online, con la regola intera: "quando il cliente conferma"
 * da solo lasciava la domanda "e se non conferma mai?" (prova alla cieca e Luca, 20/12/2026,
 * docs/changelog/2026-12-20-email-pagamenti.md).
 */
// "Lo ricevi in banca quando conferma" non era esatto: alla conferma si sblocca, poi il bonifico ci mette
// `PAYOUT_BANK_DAYS` (Luca, 20/12/2026, docs/changelog/2026-12-20-scritte-pagamenti-quinto-giro.md).
const PRO_RELEASE_LINE = `Si sblocca quando il cliente conferma che il lavoro è terminato, o ${ONLINE_RELEASE_DAYS} giorni dopo che l'hai segnato come terminato, se non segnala problemi.`;
// Su una riga sua: tolta dall'email, due lettori su due non sapevano più quando i soldi arrivano in banca
// (prova alla cieca del 22/12/2026, docs/changelog/2026-12-22-scritte-pagamenti-meno-parole.md).
const PRO_BANK_LINE = `Poi il bonifico arriva sulla tua banca in ${PAYOUT_BANK_DAYS}.`;
/** Nelle email la "i" non esiste: il dettaglio sta nella pagina (Luca, 22/12/2026, docs/changelog/2026-12-22-scritte-pagamenti-meno-parole.md). */
const clientHowLink = () => ({ label: "Come funziona il pagamento online", url: `${frontendUrl()}${ONLINE_PAYMENT_HOW_HREF}` });
const proHowLink = () => ({ label: "Come vieni pagato", url: `${frontendUrl()}/per-professionisti/pagamenti` });
/** Saldo che non parte da solo: prezzo finale sopra il massimo del preventivo, o voci che nel preventivo non c'erano. */
function balanceNeedsCheck(payload: Payload): boolean {
  return payload.aboveQuote === true || payload.newItems === true;
}
/**
 * Com'è finita la segnalazione che aveva fermato il saldo (`balanceChargeableAfterIssue`): respinta
 * (da una persona o in automatico, per questo non si dice "il nostro team"), oppure chiusa dal
 * cliente con "abbiamo risolto" senza un rimborso concordato.
 */
function issueClosedLine(payload: Payload, ctx: NotificationEmailContext): string {
  const about = `sul lavoro per **${job(ctx)}** con **${pro(ctx)}**`;
  if (payload.issueOutcome === "REJECTED") return `La tua segnalazione ${about} non è stata accolta: il motivo è nell'email "Decisione sulla segnalazione".`;
  if (payload.issueOutcome === "RESOLVED") return `Hai chiuso la segnalazione ${about}: ci hai detto che avete risolto.`;
  return `La segnalazione ${about} è chiusa.`;
}
/**
 * Cosa succede ai soldi già pagati, nell'email del saldo sopra il preventivo: con una segnalazione restano fermi,
 * senza passano al professionista il giorno dello sblocco (`releaseDueAt`). Prima c'era la regola generica e alla
 * prova alla cieca non si capiva "quali soldi", né entro quando decidere (Luca, 22/12/2026).
 */
/** Dopo una segnalazione chiusa: perché il resto non lo prendiamo da soli e chi lo paga. */
function balanceLeftAfterIssue(payload: Payload): string {
  const why =
    payload.newItems === true
      ? "Nel prezzo finale ci sono voci che nel preventivo non c'erano"
      : payload.aboveQuote === true
        ? "Il prezzo finale supera il massimo del preventivo"
        : null;
  return why ? `${why}: il resto non lo prendiamo noi dalla carta, lo paghi tu qui sotto.` : "Il resto lo paghi tu qui sotto: non lo prendiamo noi dalla carta.";
}
/**
 * Entro quando, e cosa succede quel giorno (`releaseIfDue`): il già pagato passa al professionista comunque, pagato o
 * no il resto. "Se non paghi… passano al professionista" sembrava una punizione (prova alla cieca del 22/12/2026).
 */
function paidGoesIfUnpaid(payload: Payload): string {
  const day = str(payload.releaseDueAt) ? formatDayTime(str(payload.releaseDueAt)!) : null;
  const paid = typeof payload.paidEurCents === "number" && payload.paidEurCents > 0 ? formatEur(payload.paidEurCents) : null;
  // "Te lo ricordiamo e ti scrive il nostro team" sta nella pagina che il link in fondo apre: nell'email era
  // letto come un sollecito anche con "ti scrive" (prova alla cieca del 22/12/2026).
  if (!day) return "Se non lo paghi, te lo ricordiamo per email.";
  return `Pagalo entro **${day}**.${paid ? ` Quel giorno i **${paid}** che hai già pagato passano al professionista, anche se il resto non è pagato.` : ""}`;
}
/**
 * Saldo che non parte da solo dalla carta (`autoChargeBalance` in BookingsService): il perché, poi le tre strade,
 * una riga l'una. Prima erano due paragrafi fitti e i lettori della prova alla cieca chiedevano proprio
 * "sei d'accordo / non sei d'accordo / non fai nulla" su tre righe (Luca, 22/12/2026,
 * docs/changelog/2026-12-22-scritte-pagamenti-meno-parole.md). Il resto ("restano fermi finché…") sta nella pagina.
 */
function balanceDueReason(payload: Payload): string[] {
  const over = typeof payload.finalAmountEurCents === "number" && typeof payload.quoteMaxEurCents === "number" ? payload.finalAmountEurCents - payload.quoteMaxEurCents : 0;
  if (payload.autoChargeFailed === true && !balanceNeedsCheck(payload)) return ["Non siamo riusciti a prendere il saldo dalla carta dell'acconto: pagalo con il pulsante qui sotto."];
  if (!balanceNeedsCheck(payload)) return ["Resta da pagare il saldo: lo paghi con il pulsante qui sotto."];
  const why =
    payload.aboveQuote === true
      ? `Il prezzo finale supera ${over > 0 && payload.quoteMaxEurCents ? `di **${formatEur(over)}** il massimo del` : "il"} preventivo`
      : "Nel prezzo finale ci sono voci che nel preventivo non c'erano";
  const day = str(payload.releaseDueAt) ? formatDayTime(str(payload.releaseDueAt)!) : null;
  const paid = typeof payload.paidEurCents === "number" && payload.paidEurCents > 0 ? formatEur(payload.paidEurCents) : null;
  return [
    `${why}: il saldo non lo prendiamo noi dalla carta.`,
    "Se sei d'accordo, apri il lavoro e paga il saldo con la carta.",
    `Se non lo sei, apri il lavoro e scegli "${CLIENT_TO_DO_WORDS.problem}"${day ? ` entro **${day}**` : ""}.`,
    day && paid
      ? `Se non fai nulla, quel giorno i **${paid}** già pagati passano al professionista. Il saldo resta da pagare: te lo ricordiamo per email.`
      : "Se non fai nulla non prendiamo niente dalla carta: il saldo resta da pagare e te lo ricordiamo.",
  ];
}
/**
 * Il conto del pagamento sbloccato: quanto ha pagato il cliente, quanto abbiamo trattenuto, quanto parte in
 * bonifico. Solo se le righe tornano al centesimo; altrimenti resta la sola riga del bonifico.
 */
function payoutDetails(payload: Payload): { label: string; value: string }[] | undefined {
  if (typeof payload.amountEurCents !== "number") return undefined;
  const bonifico = { label: "Bonifico", value: formatEur(payload.amountEurCents) };
  const num = (value: unknown) => (typeof value === "number" && value > 0 ? value : 0);
  if (typeof payload.collectedEurCents !== "number" || typeof payload.feeEurCents !== "number") return [bonifico];
  const debt = num(payload.debtRecoveredEurCents);
  const disputeFee = num(payload.disputeFeeEurCents);
  const taken = num(payload.takenByStripeEurCents);
  if (payload.collectedEurCents - payload.feeEurCents - debt - disputeFee - taken !== payload.amountEurCents) return [bonifico];
  return [
    { label: "Pagato online dal cliente", value: formatEur(payload.collectedEurCents) },
    { label: "Nostra trattenuta", value: `− ${formatEur(payload.feeEurCents)}` },
    ...(debt > 0 ? [{ label: "Restituito per un lavoro precedente", value: `− ${formatEur(debt)}` }] : []),
    ...(disputeFee > 0 ? [{ label: "Commissione di Stripe per una contestazione", value: `− ${formatEur(disputeFee)}` }] : []),
    ...(taken > 0 ? [{ label: "Già preso da Stripe per rimborsi o contestazioni", value: `− ${formatEur(taken)}` }] : []),
    bonifico,
  ];
}
function feeDetail(amountEurCents: number): { label: string; value: string } {
  return { label: `Nostra trattenuta (${ONLINE_APP_FEE_PERCENT}% + IVA)`, value: `− ${formatEur(onlineFeeWithVatEurCents(amountEurCents))}` };
}
/** Trattenuta e netto sotto la cifra pagata: prima il conto "acconto meno trattenuta" andava fatto a mano (Luca, 20/12/2026). */
function paidNetDetails(label: string, amountEurCents: number): { label: string; value: string }[] {
  return [
    { label, value: formatEur(amountEurCents) },
    feeDetail(amountEurCents),
    { label: "Ti arrivano", value: formatEur(amountEurCents - onlineFeeWithVatEurCents(amountEurCents)) },
  ];
}
/**
 * Il conto di "Paga il saldo": preventivo accettato, prezzo finale, già pagato online e saldo. Prima c'era solo
 * la cifra da pagare e non si vedeva di quanto era salito il prezzo (Luca, 20/12/2026). Le righe in più solo se
 * tornano al centesimo con il saldo.
 */
function balanceDueDetails(payload: Payload): { label: string; value: string }[] | undefined {
  if (typeof payload.amountEurCents !== "number") return undefined;
  const due = { label: "Saldo da pagare", value: formatEur(payload.amountEurCents) };
  const final = payload.finalAmountEurCents;
  const paid = payload.paidEurCents;
  if (typeof final !== "number" || typeof paid !== "number" || paid < 0 || final - paid !== payload.amountEurCents) return [due];
  const min = payload.quoteMinEurCents;
  const max = payload.quoteMaxEurCents;
  const quoted = typeof min === "number" && typeof max === "number" && max > 0 ? [{ label: "Preventivo accettato", value: min < max ? `da ${formatEur(min)} a ${formatEur(max)}` : formatEur(max) }] : [];
  return [...quoted, { label: "Prezzo finale", value: formatEur(final) }, ...(paid > 0 ? [{ label: "Già pagato online", value: `− ${formatEur(paid)}` }] : []), due];
}

function proJobDetails(ctx: NotificationEmailContext, extra: { label: string; value: string }[] = []) {
  return jobDetails({ ...ctx, businessName: null }, extra);
}

/** Appuntamento "prima"/"dopo" dal payload: "martedì 14 ottobre, 09:00–13:00" (docs/CHANGELOG.md §228). */
function slotText(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const slot = value as { start?: unknown; end?: unknown };
  const start = str(slot.start);
  if (!start) return null;
  return formatAppointmentSpan(start, str(slot.end));
}

/** Lavoro, descrizione e appuntamento prima → dopo, per le email di modifica (richiesta esplicita dell'utente, §228). */
/**
 * Cifre nuove del preventivo modificato (collaudo 08/11, gruppo 7): voce per
 * voce e totale, per decidere dall'email senza aprire il sito.
 */
function quoteFigureRows(payload: Payload): { label: string; value: string }[] {
  const items = Array.isArray(payload.items)
    ? payload.items.filter(
        (item): item is { name: string; price: string } =>
          typeof item === "object" && item !== null && typeof (item as { name?: unknown }).name === "string" && typeof (item as { price?: unknown }).price === "string",
      )
    : [];
  return [
    ...items.map((item) => ({ label: item.name, value: item.price })),
    // Il totale anche quando non cambia (Luca sì il 20/12, docs/changelog/2026-12-20-migliorie-prova-alla-cieca.md).
    ...(typeof payload.priceAfter === "string"
      ? [{ label: "Totale indicativo", value: payload.priceAfter }]
      : typeof payload.total === "string"
        ? [{ label: "Totale indicativo", value: payload.totalUnchanged === true ? `${payload.total} (non cambia)` : payload.total }]
        : []),
  ];
}

/** "Il totale indicativo passa da … a …", solo se il totale cambia. */
function priceChangeLine(payload: Payload): string[] {
  return typeof payload.priceBefore === "string" && typeof payload.priceAfter === "string"
    ? [`Il totale indicativo passa da ${payload.priceBefore} a **${payload.priceAfter}**.`]
    : [];
}

function changeDetails(ctx: NotificationEmailContext, payload: Payload, fromLabel: string, toLabel: string, withPro: boolean) {
  const from = slotText(payload.from);
  const to = slotText(payload.to);
  // La descrizione la aggiunge notificationEmail, come in tutte le email di una richiesta.
  return [
    ...(ctx.category ? [{ label: "Lavoro", value: ctx.city ? `${ctx.category}, ${ctx.city}` : ctx.category }] : []),
    ...(withPro && ctx.businessName ? [{ label: "Professionista", value: ctx.businessName }] : []),
    ...(from ? [{ label: fromLabel, value: from }] : []),
    ...(to ? [{ label: toLabel, value: to }] : []),
  ];
}

const clientRequests = () => ({ label: "Apri la richiesta", url: `${frontendUrl()}/le-mie-richieste` });
// Stati di una contestazione in banca (Stripe Dispute.status), docs/CHANGELOG.md §236.
const DISPUTE_STATUS_LABEL: Record<string, string> = {
  needs_response: "aperta, serve la nostra risposta",
  warning_needs_response: "richiesta di informazioni, serve la nostra risposta",
  under_review: "in esame dalla banca",
  warning_under_review: "in esame dalla banca",
  won: "vinta",
  warning_closed: "chiusa senza contestazione",
  prevented: "evitata",
  lost: "persa",
};

const proRequests = (label = "Apri la richiesta") => ({ label, url: `${frontendUrl()}/dashboard/richieste` });
const subscriptionPage = () => ({ label: "Apri la pagina Abbonamento", url: `${frontendUrl()}/dashboard/abbonamento` });

/** "giovedì 11 dicembre" da un giorno AAAA-MM-GG. */
const dayLabel = (value: unknown) => (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? formatDay(`${value}T12:00:00.000Z`) : "un giorno");

const clientJobUrl = (payload: Payload) =>
  `${frontendUrl()}/le-mie-richieste?tab=lavori${str(payload.guidedRequestId) ? `&open=${str(payload.guidedRequestId)}` : ""}`;

/** Link dei pulsanti "Abbiamo risolto" / "Non abbiamo risolto" del promemoria al cliente. */
// Stesso link di "Tocca a te" (voce ISSUE, tocco contato dall'email) più la conferma da aprire.
function issueOutcomeUrl(payload: Payload, esito: "risolto" | "non-risolto"): string {
  const url = toDoLink(payload, "ISSUE", "open", "").url;
  const bookingId = str(payload.bookingId);
  return bookingId ? `${url}${url.includes("?") ? "&" : "?"}segnalazione=${encodeURIComponent(bookingId)}&esito=${esito}` : url;
}

/**
 * Riepilogo di un acconto o saldo pagato online, per il cliente
 * (docs/changelog/2026-11-03-conferme-pagamento-e-abbonamento.md): come la
 * ricevuta di un acquisto online, una riga per dato.
 */
function paymentDetails(payload: Payload, ctx: NotificationEmailContext, paidLabel: string): { label: string; value: string }[] {
  const amount = typeof payload.amountEurCents === "number" ? payload.amountEurCents : null;
  const total = typeof payload.paidTotalEurCents === "number" ? payload.paidTotalEurCents : null;
  const remaining = typeof payload.remainingEurCents === "number" ? payload.remainingEurCents : null;
  const card = formatCard(payload.cardBrand, payload.cardLast4, payload.cardWallet);
  const paidAt = formatDeadline(str(payload.paidAt));
  let still: string | null = null;
  if (remaining !== null) still = remaining > 0 ? formatEur(remaining) : null;
  else if (payload.part === "deposit") still = payload.balanceDirect === true ? "il resto direttamente al professionista" : "il saldo, a lavoro finito";
  return jobDetails(ctx, [
    ...(amount !== null ? [{ label: paidLabel, value: formatEur(amount) }] : []),
    ...(total !== null && amount !== null && total !== amount ? [{ label: "Pagato in tutto", value: formatEur(total) }] : []),
    ...(still ? [{ label: "Da pagare ancora", value: still }] : []),
    ...(card ? [{ label: "Metodo di pagamento", value: card }] : []),
    ...(paidAt ? [{ label: "Data del pagamento", value: paidAt }] : []),
    ...(str(payload.paymentRef) ? [{ label: "Numero del pagamento", value: str(payload.paymentRef)! }] : []),
  ]);
}

/** Il pagamento non è il documento fiscale: quello lo fa il professionista. */
const NOT_A_RECEIPT = "Questa email conferma il pagamento. La ricevuta o la fattura la fa il professionista: puoi chiedergliela dal menu Documenti del lavoro.";

const documentsLink = () => ({ label: "Apri Fatture e documenti", url: `${frontendUrl()}/dashboard/documenti` });

/**
 * Riepilogo del pagamento dell'abbonamento, come nelle email di conferma
 * degli abbonamenti online (docs/changelog/2026-11-03-conferme-pagamento-e-abbonamento.md):
 * cosa, quanto con l'IVA, carta, data e prossimo addebito.
 */
function subscriptionReceiptDetails(payload: Payload, what: string): { label: string; value: string }[] {
  const amount = typeof payload.amountEurCents === "number" ? payload.amountEurCents : null;
  const vat = typeof payload.vatEurCents === "number" ? payload.vatEurCents : null;
  const card = formatCard(payload.cardBrand, payload.cardLast4, payload.cardWallet);
  const paidAt = formatDeadline(str(payload.paidAt));
  const next = formatDay(str(payload.nextChargeAt) ?? (payload.endsAt === undefined ? str(payload.date) : null));
  const ends = formatDay(str(payload.endsAt));
  return [
    ...(what ? [{ label: "Abbonamento", value: what }] : []),
    ...(amount !== null ? [{ label: "Totale pagato", value: vat !== null && vat > 0 ? `${formatEur(amount)} (di cui IVA ${formatEur(vat)})` : formatEur(amount) }] : []),
    ...(card ? [{ label: "Metodo di pagamento", value: card }] : []),
    ...(paidAt ? [{ label: "Data del pagamento", value: paidAt }] : []),
    ...(next ? [{ label: "Prossimo addebito", value: next }] : ends ? [{ label: "Finisce il", value: ends }] : []),
  ];
}

/** Come cambiare carta o annullare: sempre in pagina Abbonamento. */
function subscriptionManageNote(payload: Payload): string[] {
  return payload.endsAt !== undefined
    ? ["Hai annullato il rinnovo: puoi riattivarlo quando vuoi dalla pagina Abbonamento."]
    : ["Puoi cambiare la carta o annullare quando vuoi dalla pagina Abbonamento: resta attivo fino alla scadenza."];
}

/**
 * Dopo un ricorso accolto la misura si riconta senza quella segnalazione
 * (docs/changelog/2026-12-01-avviso-misure-e-ricorso.md): se ne restano
 * altre accolte, il profilo può avere ancora una conseguenza più leggera.
 */
function appealSanctionLine(payload: Record<string, unknown>): string {
  const now = payload.sanctionNow as JobIssueSanction | undefined;
  const until = str(payload.sanctionNowUntil);
  if (now === "DEMOTED" && until) return `Restano altre segnalazioni accolte negli ultimi ${JOB_ISSUE_SANCTION_WINDOW_DAYS} giorni: il profilo resta più in basso nella ricerca fino al ${formatDay(until)}, ma puoi ricevere richieste.`;
  if (now === "BLOCKED" && until) return `Restano altre segnalazioni accolte negli ultimi ${JOB_ISSUE_SANCTION_WINDOW_DAYS} giorni: niente nuove richieste fino al ${formatDay(until)}.`;
  return "Sul tuo profilo non c'è più nessuna conseguenza.";
}

const NOT_BINDING = "Anche dopo la nostra decisione puoi andare da un ente di mediazione o dal giudice.";

/** Fascia { date, timeSlot } dal payload dei cambi di richiesta. */
/** Avviso agli admin 12 ore prima della scadenza (docs/changelog/2026-12-10-tempi-segnalazioni-migliorie.md). */
function adminIssueDueSoon(what: string, promise: string, payload: Payload): EmailContent {
  return {
    kind: "notification",
    tone: "urgent",
    subject: `Tra poco scade il tempo per decidere ${what}`,
    title: "Decisione in scadenza",
    paragraphs: [`Il tempo per decidere ${what} scade${str(payload.dueAt) ? ` **${formatDeadline(str(payload.dueAt))}**` : " tra meno di 12 ore"}.`, promise],
    cta: { label: "Apri Problemi segnalati", url: `${frontendUrl()}/admin/problemi` },
  };
}

function requestSlotOf(value: unknown): RequestSlot | null {
  if (!value || typeof value !== "object") return null;
  const slot = value as { date?: unknown; timeSlot?: unknown };
  const date = str(slot.date);
  const timeSlot = str(slot.timeSlot);
  return date && timeSlot ? { date, timeSlot } : null;
}

function requestEditParts(payload: Payload): RequestEditPart[] {
  return Array.isArray(payload.parts) ? payload.parts.filter((part): part is RequestEditPart => part === "description" || part === "photos" || part === "address") : [];
}

/**
 * Richiesta cambiata dal cliente prima del preventivo
 * (docs/changelog/2026-12-01-cambiare-orario-richiesta.md): cosa è cambiato,
 * e la data nuova in evidenza. Mai dati di contatto (§5 punto 9).
 */
function requestEditedEmail(payload: Payload, ctx: NotificationEmailContext): EmailContent {
  const category = str(payload.category) ?? ctx.category ?? "un lavoro";
  const city = str(payload.city) ?? ctx.city;
  const place = jobPlaceLabel(category, city, payload.serviceMode);
  const parts = requestEditParts(payload);
  const others = requestEditPartsText(parts);
  const slotChanged = "to" in payload || "from" in payload;
  const from = requestSlotOf(payload.from);
  const to = requestSlotOf(payload.to);
  const details: { label: string; value: string }[] = [
    { label: "Richiesta", value: place },
    ...(slotChanged && from ? [{ label: "Orario di prima", value: requestSlotText(from.date, from.timeSlot) }] : []),
    ...(slotChanged ? [{ label: "Orario nuovo", value: to ? requestSlotText(to.date, to.timeSlot) : "Nessuna preferenza" }] : []),
  ];
  const lead = slotChanged
    ? to
      ? from
        ? `Il cliente ha cambiato l'orario della richiesta per **${place}**.`
        : `Il cliente ha scelto un orario per la richiesta per **${place}**.`
      : `Il cliente ha tolto l'orario che aveva scelto per **${place}**: ora non ha preferenze.`
    : `Il cliente ha cambiato ${others} della richiesta per **${place}**.`;
  return {
    kind: "notification",
    subject: slotChanged ? `Orario cambiato: ${place}` : `Richiesta modificata: ${place}`,
    greeting: ctx.name,
    title: slotChanged ? "Il cliente ha cambiato l'orario" : "Il cliente ha modificato la richiesta",
    paragraphs: [
      lead,
      ...(slotChanged && others ? [`Ha cambiato anche ${others}.`] : []),
      "Non hai ancora mandato il preventivo: guarda la richiesta aggiornata prima di rispondere.",
    ],
    details,
    // Si apre proprio quella richiesta (scelta di Luca).
    cta: str(payload.guidedRequestId)
      ? { label: "Apri la richiesta", url: `${frontendUrl()}/dashboard/richieste?open=${encodeURIComponent(str(payload.guidedRequestId)!)}` }
      : proRequests("Apri la richiesta"),
  };
}

/** Il cliente accetta l'altra data proposta dal professionista per un appuntamento fissato. */
const quoteDateConfirmedByClient: Builder = (payload, ctx) => ({
    kind: "notification",
    subject: "Il cliente ha accettato la nuova data",
    greeting: ctx.name,
    title: "Appuntamento spostato",
    paragraphs: [
      `Il cliente ha accettato la data che hai proposto per **${job(ctx)}**: l'appuntamento è spostato.`,
      ...(typeof payload.cancelNotice === "string" ? [payload.cancelNotice] : []),
    ],
    details: changeDetails(ctx, payload, "Prima", "Adesso", false),
    cta: proRequests("Apri la richiesta"),
  });

const BUILDERS: Record<string, Builder> = {
  // ── Richieste ──────────────────────────────────────────────────────────
  REQUEST_SLOT_CHANGED: (payload, ctx) => requestEditedEmail(payload, ctx),
  REQUEST_EDITED: (payload, ctx) => requestEditedEmail(payload, ctx),
  NEW_LEAD: (payload, ctx) => {
    const category = str(payload.category) ?? ctx.category ?? "un lavoro";
    const city = str(payload.city) ?? ctx.city;
    // A domicilio o online, già nell'oggetto (richiesta di Luca,
    // docs/changelog/2026-11-24-domicilio-online-nelle-notifiche.md): le fasce
    // dell'agenda sono separate. Senza il tipo (notifiche di prima) il testo di sempre.
    const online = payload.serviceMode === "ONLINE";
    const home = payload.serviceMode === "HOME";
    const where = online ? " online" : `${home ? " a domicilio" : ""}${city ? ` a ${city}` : ""}`;
    const urgent = payload.isUrgent === true;
    const respondUntil = urgent ? null : str(payload.respondUntil);
    // Solo per te, scelto tra pochi o a più professionisti: il professionista
    // lo capisce già dall'oggetto (docs/changelog/2026-11-10-richiesta-solo-per-te.md).
    // Senza `audience` (notifiche di prima) il testo resta quello di sempre.
    const direct = payload.audience === "direct";
    const among = payload.audience === "chosen" && typeof payload.among === "number" && payload.among > 1 ? payload.among : null;
    // Diretta con "inoltrala se non risponde" (§209): l'ora in cui va anche ad altri.
    const forwardAt = direct ? str(payload.forwardAt) : null;
    // Nell'email giorno e ora per intero: "stanotte" o "domani" dipendono da
    // quando la si legge (seconda prova alla cieca, docs/changelog/2026-12-17-prova-alla-cieca.md).
    const forwardSoon = forwardAt && new Date(forwardAt).getTime() > Date.now() ? formatDayTime(forwardAt) : null;
    const others = among !== null ? (among === 2 ? "un altro professionista" : `altri ${among - 1} professionisti`) : null;
    return {
      kind: "notification",
      tone: urgent ? "urgent" : "default",
      subject: `${urgent ? "URGENTE — " : ""}${direct ? "Richiesta per te" : "Nuova richiesta"}: ${jobPlaceLabel(category, city, payload.serviceMode)}`,
      greeting: ctx.name,
      title: direct ? (urgent ? "Richiesta urgente per te" : "Un cliente ha scelto te") : urgent ? "Nuova richiesta urgente" : "Hai una nuova richiesta",
      paragraphs: [
        direct
          ? `Un cliente cerca un professionista per **${category}**${where} e ha mandato la richiesta **solo a te**.`
          : others
            ? `Un cliente cerca un professionista per **${category}**${where} e ha scelto **te e ${others}**.`
            : `Un cliente cerca un professionista per **${category}**${where}.`,
        ...(forwardSoon ? [`**Se non rispondi entro ${forwardSoon}** la richiesta va anche ad altri professionisti della zona: potrai rispondere lo stesso.`] : []),
        ...(payload.audience === "shared" ? ["La richiesta è arrivata anche ad altri professionisti della zona."] : []),
        ...(urgent ? ["**È una richiesta urgente:** il cliente cerca qualcuno disponibile subito."] : []),
        ...(home ? [`**Dove:** a casa del cliente${city ? `, a ${city}` : ""}.`] : online ? ["**Dove:** online, a distanza: non devi andare dal cliente."] : []),
        // Quando serve, scelto dal cliente (docs/CHANGELOG.md §344).
        ...(payload.timing === "WEEK" ? ["**Quando:** entro 7 giorni."] : payload.timing === "CALM" ? ["**Quando:** con calma, il cliente non ha fretta."] : []),
        ...(respondUntil ? [`**Puoi rispondere fino ${formatItalianUntil(respondUntil)}.**`] : []),
        // Nessuna gara se la richiesta è solo tua: niente "chi risponde per primo".
        direct
          ? "Apri la richiesta, guarda le foto e invia il tuo preventivo."
          : "Chi risponde per primo ha più probabilità di aggiudicarsi il lavoro: apri la richiesta, guarda le foto e invia il tuo preventivo.",
      ],
      cta: proRequests("Rispondi alla richiesta"),
    };
  },
  GUIDED_REQUEST_EXPIRED: (payload, ctx) =>
    // In attesa di un mestiere per 60 giorni senza nessuno (docs/changelog/2026-11-17-richieste-in-attesa.md):
    // "Ripeti la richiesta" in Le mie richieste la rimanda con gli stessi dati.
    payload.waiting === true
      ? {
          kind: "notification",
          subject: "La tua richiesta è chiusa",
          greeting: ctx.name,
          title: "Non abbiamo trovato nessuno in tempo",
          paragraphs: [
            `In 60 giorni non si è iscritto nessuno che fa **${job(ctx)}** vicino a te, e la richiesta è chiusa.`,
            "Se ti serve ancora, rimandala con un clic da Le mie richieste: riparte con gli stessi dati.",
          ],
          cta: { label: "Rimanda la richiesta", url: `${frontendUrl()}/le-mie-richieste` },
        }
      : {
          kind: "notification",
          subject: "La tua richiesta è scaduta",
          greeting: ctx.name,
          title: "La tua richiesta è scaduta",
          paragraphs: [
            `La tua richiesta per **${job(ctx)}** è scaduta senza ricevere preventivi.`,
            "Può succedere quando in zona i professionisti sono tutti impegnati. Prova a inviarla di nuovo, magari con una data più flessibile.",
          ],
          cta: { label: "Invia una nuova richiesta", url: `${frontendUrl()}/preventivo` },
        },
  REQUEST_FORWARDED: (_payload, ctx) => {
    // Senza il numero dei professionisti (docs/CHANGELOG.md §211).
    return {
      kind: "notification",
      subject: "Abbiamo inoltrato la tua richiesta ad altri professionisti",
      greeting: ctx.name,
      title: "Abbiamo inoltrato la tua richiesta",
      paragraphs: [
        `Il professionista che avevi scelto non ha ancora risposto. Come avevi chiesto, abbiamo inviato la tua richiesta per **${job(ctx)}** anche agli altri professionisti simili della zona.`,
        "Anche il professionista che avevi scelto può ancora risponderti. Ti avviseremo appena arriva un preventivo.",
      ],
      cta: clientRequests(),
    };
  },
  REQUEST_FORWARD_NO_MATCH: (_payload, ctx) => ({
    kind: "notification",
    subject: "Il professionista scelto non ha risposto",
    greeting: ctx.name,
    title: "Il professionista non ha risposto",
    paragraphs: [
      `Il professionista che avevi scelto non ha ancora risposto alla tua richiesta per **${job(ctx)}** e in zona, per ora, non ce ne sono altri disponibili a cui inoltrarla.`,
      "La richiesta resta aperta e lui può ancora risponderti. Intanto puoi cercare un altro professionista.",
    ],
    cta: { label: "Cerca un professionista", url: `${frontendUrl()}/cerca` },
  }),

  // "Ti serve ancora?" dopo 30 giorni in attesa di un mestiere che nessuno fa
  // vicino al cliente (docs/changelog/2026-11-17-richieste-in-attesa.md).
  WAITING_REQUEST_STILL_NEEDED: (payload, ctx) => ({
    kind: "notification",
    subject: "Ti serve ancora? La tua richiesta è in attesa",
    greeting: ctx.name,
    title: "La tua richiesta è ancora in attesa",
    paragraphs: [
      `Non si è ancora iscritto nessuno che fa **${job(ctx)}** vicino a te.`,
      // Il giorno di chiusura e lo stesso nome del pulsante di "Hai trovato
      // qualcuno?" (prova alla cieca, docs/changelog/2026-12-17-prova-alla-cieca.md).
      `Se ti serve ancora non devi fare nulla: la teniamo aperta ${str(payload.openUntil) ? `fino ${formatItalianUntil(str(payload.openUntil)!, { withTime: false })}` : "fino alla scadenza"} e la mandiamo appena arriva qualcuno. Se hai già risolto, apri Le mie richieste e usa “Elimina richiesta”.`,
    ],
    cta: clientRequests(),
  }),

  // "Hai trovato qualcuno?" a metà del tempo della richiesta, se il cliente ha
  // preventivi ma non ne ha accettato nessuno (docs/changelog/2026-12-17-scadenze-richieste.md).
  REQUEST_CHOICE_REMINDER: (_payload, ctx) => ({
    kind: "notification",
    subject: "Hai trovato qualcuno? Hai dei preventivi da guardare",
    greeting: ctx.name,
    title: "Hai trovato qualcuno?",
    paragraphs: [
      `Per la tua richiesta per **${job(ctx)}** hai ricevuto dei preventivi, ma non ne hai ancora scelto uno.`,
      "Se ti serve ancora, guardali e scegli quello che preferisci. Se hai già trovato qualcuno, apri Le mie richieste e usa “Elimina richiesta”: così i professionisti sanno che non serve più.",
    ],
    cta: clientRequests(),
  }),

  // Richiesta inviata quando in zona non c'era nessuno: si è iscritto un
  // professionista compatibile e l'ha ricevuta (docs/CHANGELOG.md §271).
  REQUEST_MATCHED_LATER: (_payload, ctx) => ({
    kind: "notification",
    subject: "Un professionista ha ricevuto la tua richiesta",
    greeting: ctx.name,
    title: "Abbiamo trovato un professionista",
    paragraphs: [
      `Si è iscritto un professionista compatibile con la tua richiesta per **${job(ctx)}** e gliel'abbiamo inviata.`,
      "Ti scriviamo appena ti manda un preventivo.",
    ],
    cta: clientRequests(),
  }),

  // ── Preventivi e date ──────────────────────────────────────────────────
  NEW_QUOTE: (payload, ctx) => {
    // Nuovo preventivo dopo un rifiuto (docs/CHANGELOG.md §188).
    const resent = payload.resent === true;
    return {
      kind: "notification",
      subject: resent ? `${pro(ctx)} ti ha inviato un nuovo preventivo` : `Nuovo preventivo da ${pro(ctx)}`,
      greeting: ctx.name,
      title: resent ? "Hai ricevuto un nuovo preventivo" : "Hai ricevuto un preventivo",
      paragraphs: [
        resent
          ? `**${pro(ctx)}** ti ha inviato un nuovo preventivo per ${ctx.category ? `la tua richiesta di **${job(ctx)}**` : "la tua richiesta"}, al posto di quello che avevi rifiutato.`
          : `**${pro(ctx)}** ti ha inviato un preventivo per ${ctx.category ? `la tua richiesta di **${job(ctx)}**` : "la tua richiesta"}.`,
        "Aprilo per vedere le voci, il prezzo e la data proposta. Puoi accettarlo, proporre un'altra data o scrivere al professionista in chat prima di decidere.",
      ],
      details: jobDetails(ctx, quoteTotalDetail(payload)),
      cta: { label: "Vedi il preventivo", url: `${frontendUrl()}/le-mie-richieste` },
    };
  },
  QUOTE_ACCEPTED: (payload, ctx) => {
    // Dati del cliente subito nell'email: a preventivo accettato si sbloccano
    // (richiesta esplicita dell'utente, docs/CHANGELOG.md §228).
    const clientName = str(payload.clientName);
    const clientPhone = str(payload.clientPhone);
    const clientAddress = str(payload.clientAddress);
    // Fattura chiesta dal cliente accettando (docs/CHANGELOG.md §378): i dati
    // nel riquadro, pronti da copiare nel programma delle fatture.
    const invoiceLines = Array.isArray(payload.invoiceLines) ? payload.invoiceLines.filter((line): line is string => typeof line === "string") : [];
    const details = [
      ...(ctx.category ? [{ label: "Lavoro", value: ctx.city && payload.serviceMode !== "ONLINE" ? `${ctx.category}, ${ctx.city}` : ctx.category }] : []),
      // A domicilio o online (docs/changelog/2026-11-24-domicilio-online-nelle-notifiche.md).
      ...(serviceModeLabel(payload.serviceMode) ? [{ label: "Dove", value: serviceModeLabel(payload.serviceMode)! }] : []),
      ...(ctx.when ? [{ label: "Appuntamento", value: formatAppointmentSpan(ctx.when, str(payload.scheduledEndAt)) }] : []),
      ...(clientName ? [{ label: "Cliente", value: clientName }] : []),
      ...(str(payload.recipientName) ? [{ label: "Nome sulla richiesta", value: str(payload.recipientName)! }] : []),
      ...(clientPhone ? [{ label: "Telefono", value: clientPhone }] : []),
      ...(clientAddress ? [{ label: "Indirizzo", value: clientAddress }] : []),
      // Come paga il cliente: tipo e cifre, mai la carta (docs/changelog/2026-11-19-pagamento-scelto-al-professionista.md).
      ...(str(payload.paymentLine) ? [{ label: "Pagamento", value: str(payload.paymentLine)!, long: true }] : []),
      ...(invoiceLines.length > 0 ? [{ label: payload.receipt === true ? "Ricevuta a" : "Fattura a", value: invoiceLines.join("\n"), long: true }] : []),
    ];
    return {
      kind: "notification",
      // Mestiere e tipo già nell'oggetto (docs/changelog/2026-11-24-domicilio-online-nelle-notifiche.md).
      subject: `Il cliente ha accettato il tuo preventivo${ctx.category && serviceModeLabel(payload.serviceMode) ? ` · ${jobPlaceLabel(ctx.category, null, payload.serviceMode)}` : ""}`,
      greeting: ctx.name,
      title: "Preventivo accettato!",
      paragraphs: [
        `Ottima notizia: il cliente ha accettato il tuo preventivo per **${job(ctx)}**.`,
        clientName || clientPhone || clientAddress
          ? "Qui sotto trovi i dati del cliente e dell'appuntamento, già nella tua agenda."
          : "Nella richiesta ora trovi i suoi contatti e l'indirizzo del lavoro. L'appuntamento è già nella tua agenda.",
        ...(payload.invoiceRequested === true
          ? [`**Il cliente ti chiede ${payload.receipt === true ? "la ricevuta" : "la fattura"}.** I dati sono qui sotto e nella scheda del lavoro.`]
          : []),
      ],
      details: details.length > 0 ? details : undefined,
      cta: proRequests("Apri il lavoro"),
    };
  },
  QUOTE_REJECTED: (payload, ctx) => {
    // Nota del cliente e nuovo preventivo (docs/CHANGELOG.md §188): la nota
    // va nel riquadro, mai nel testo, così non passa la formattazione.
    const note = str(payload.note);
    const canResend = payload.canResend === true;
    const resendUntil = str(payload.resendUntil);
    return {
      kind: "notification",
      subject: "Il cliente ha rifiutato il tuo preventivo",
      greeting: ctx.name,
      title: "Preventivo non accettato",
      paragraphs: [
        `Il cliente ha rifiutato il tuo preventivo per **${job(ctx)}**${note ? " e ti ha lasciato una nota" : ""}.`,
        canResend
          ? `Se vuoi, puoi inviargli un nuovo preventivo${resendUntil ? ` entro **${formatDeadline(resendUntil)}**, quando scade la richiesta` : ""}: aprilo dalla richiesta e correggi le voci, il prezzo o la data.`
          : "Succede. I preventivi con le voci ben separate e una data vicina vengono scelti più spesso: tienilo a mente per le prossime richieste.",
      ],
      details: note ? [{ label: "Nota del cliente", value: note }] : undefined,
      cta: proRequests(canResend ? "Invia un nuovo preventivo" : "Apri la richiesta"),
    };
  },
  QUOTE_WITHDRAWN: (_payload, ctx) => ({
    kind: "notification",
    subject: `${pro(ctx)} ha ritirato il preventivo`,
    greeting: ctx.name,
    title: "Preventivo ritirato",
    paragraphs: [
      `**${pro(ctx)}** ha ritirato il preventivo che ti aveva inviato per **${job(ctx)}**.`,
      "Gli eventuali altri preventivi ricevuti li trovi sempre nella tua richiesta.",
    ],
    cta: clientRequests(),
  }),
  // Acconto pagato su un preventivo non più disponibile (docs/CHANGELOG.md §240).
  QUOTE_DEPOSIT_REFUNDED: (payload, ctx) => ({
    kind: "notification",
    subject: "Ti abbiamo rimborsato l'acconto",
    greeting: ctx.name,
    title: "Acconto rimborsato",
    paragraphs: [
      `Il preventivo di **${pro(ctx)}** per **${job(ctx)}** non si poteva più confermare quando è arrivato il tuo pagamento: per esempio era cambiato o era stato ritirato.`,
      payload.refundPending === true
        ? "Il rimborso di tutto l'acconto è in arrivo: ti scriviamo appena parte verso la carta. Se il preventivo è ancora disponibile puoi accettarlo di nuovo."
        : `Ti abbiamo rimborsato tutto l'acconto: lo rivedi sulla carta ${REFUND_CARD_WHEN}. Se il preventivo è ancora disponibile puoi accettarlo di nuovo.`,
    ],
    details: typeof payload.amountEurCents === "number" ? [{ label: "Rimborso", value: formatEur(payload.amountEurCents) }] : undefined,
    cta: clientRequests(),
  }),
  QUOTE_DATE_PROPOSED: (payload, ctx) => {
    // Stessa data e stesso orario: il cliente ha solo aggiunto una nota
    // (docs/CHANGELOG.md §196).
    if (payload.noteOnly === true) {
      return {
        kind: "notification",
        subject: "Il cliente ha aggiunto una nota al preventivo",
        greeting: ctx.name,
        title: "Il cliente ha aggiunto una nota",
        paragraphs: [
          `Per il tuo preventivo per **${job(ctx)}** il cliente ha aggiunto una nota, senza cambiare data e orario.`,
          ...noteChange(payload),
          "Il preventivo resta valido così com'è: il cliente può ancora accettarlo. Se vuoi rispondere, scrivigli dalla richiesta.",
        ],
        details: unchangedSlot(payload).length ? proJobDetails({ ...ctx, when: null }, unchangedSlot(payload)) : proJobDetails(ctx),
        cta: proRequests("Apri la richiesta"),
      };
    }
    const change = asScheduleChange(payload.change) ?? "both";
    // Appuntamento già fissato: "Non posso più" → "Proponi un'altra data"
    // (docs/changelog/2026-10-28-promemoria-whatsapp.md).
    if (payload.booked === true) {
      // Promemoria dopo 12 ore senza risposta.
      const reminder = payload.reminder === true;
      return {
        kind: "notification",
        tone: "urgent",
        subject: reminder ? "Il cliente aspetta la tua risposta sulla nuova data" : `Il cliente propone ${scheduleChangeAlternative(change)} per l'appuntamento`,
        greeting: ctx.name,
        title: reminder ? "Il cliente aspetta la tua risposta" : `Il cliente propone ${scheduleChangeAlternative(change)}`,
        paragraphs: [
          reminder
            ? `Il cliente ti ha proposto un'altra data per l'appuntamento per **${job(ctx)}** e aspetta ancora la tua risposta.`
            : `Il cliente non può più esserci all'appuntamento per **${job(ctx)}** e ti propone ${scheduleChangeAlternative(change)}.`,
          ...quotedNote(payload),
          "Se la accetti l'appuntamento si sposta, con il pagamento com'era. Se la rifiuti resta com'è.",
        ],
        details: changeDetails(ctx, payload, "Appuntamento di adesso", "Nuova proposta del cliente", false),
        cta: proRequests("Rispondi alla proposta"),
      };
    }
    return {
      kind: "notification",
      subject: `Il cliente propone ${scheduleChangeAlternative(change)}`,
      greeting: ctx.name,
      title: `Il cliente propone ${scheduleChangeAlternative(change)}`,
      paragraphs: [
        `Per il tuo preventivo per **${job(ctx)}** il cliente ha proposto ${scheduleChangeAlternative(change)}.`,
        ...quotedNote(payload),
        "Confermala se ti va bene, oppure rispondi con un'alternativa.",
      ],
      details: slotText(payload.to)
        ? changeDetails(ctx, payload, "Appuntamento del preventivo", "Nuova proposta del cliente", false)
        : proJobDetails({ ...ctx, when: null }, ctx.proposedWhen ? [{ label: "Proposta del cliente", value: formatAppointment(ctx.proposedWhen) }] : []),
      cta: proRequests("Rispondi alla proposta"),
    };
  },
  QUOTE_DATE_CHANGED: (payload, ctx) => {
    // Appuntamento già fissato: con "Modifica" il professionista propone
    // un'altra data, che il cliente accetta o rifiuta
    // (docs/changelog/2026-10-28-promemoria-whatsapp.md).
    // "Serve un giorno in più" dall'ultimo giorno del lavoro (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md).
    if (payload.booked === true && payload.extraDay === true) {
      // Più giorni in una volta (docs/changelog/2026-12-09-lavori-piu-giorni-giorni-a-scelta.md).
      const n = typeof payload.extraDays === "number" && payload.extraDays > 1 ? payload.extraDays : 1;
      const more = n === 1 ? "un giorno in più" : `${n} giorni in più`;
      return {
        kind: "notification",
        tone: "urgent",
        subject: `${pro(ctx)} chiede ${more}`,
        greeting: ctx.name,
        title: n === 1 ? "Serve un giorno in più" : `Servono ${n} giorni in più`,
        paragraphs: [
          `**${pro(ctx)}** ha bisogno di ${more} per finire **${job(ctx)}**, con lo stesso orario.`,
          `Se ${n === 1 ? "lo accetti" : "li accetti"} il lavoro finisce più tardi. Se ${n === 1 ? "lo rifiuti" : "li rifiuti"} resta com'è: potete parlarne in chat.`,
        ],
        details: changeDetails(ctx, payload, "Adesso", n === 1 ? "Con il giorno in più" : "Con i giorni in più", true),
        cta: clientRequests(),
      };
    }
    if (payload.booked === true) {
      const reminder = payload.reminder === true;
      return {
        kind: "notification",
        tone: "urgent",
        subject: reminder ? `${pro(ctx)} aspetta la tua risposta sulla nuova data` : `${pro(ctx)} propone un'altra data per l'appuntamento`,
        greeting: ctx.name,
        // Stessa etichetta della voce di "Tocca a te" (docs/changelog/2026-12-02-email-e-tocca-a-te.md).
        title: "Nuova data proposta",
        paragraphs: [
          reminder
            ? `**${pro(ctx)}** ti ha proposto un'altra data per l'appuntamento per **${job(ctx)}** e aspetta ancora la tua risposta.`
            : payload.fromProfessional === true
              ? `**${pro(ctx)}** ha bisogno di spostare l'appuntamento per **${job(ctx)}** e ti propone un'altra data.`
              : `**${pro(ctx)}** non può nella data che hai proposto per **${job(ctx)}** e te ne propone un'altra.`,
          ...quotedNote(payload),
          "Se la accetti l'appuntamento si sposta, con il pagamento com'era. Se la rifiuti resta com'è.",
          // Lo spostamento lo chiede il professionista: annullare non costa nulla
          // finché la proposta aspetta una risposta (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md).
          ...(payload.fromProfessional === true ? [rescheduleFreeCancelText("client", payload.onlineDeposit === true, typeof payload.noticeHours === "number" ? payload.noticeHours : null, typeof payload.depositPaidEurCents === "number" ? payload.depositPaidEurCents : null)] : []),
        ],
        details: changeDetails(ctx, payload, "Appuntamento di adesso", "Nuova proposta", true),
        cta: toDoLink(payload, "DATE_CHANGE", "open", CLIENT_TO_DO_WORDS.answer),
      };
    }
    // Stessa data e stesso orario: il professionista ha solo aggiunto una
    // nota (docs/CHANGELOG.md §196).
    if (payload.noteOnly === true) {
      return {
        kind: "notification",
        subject: `${pro(ctx)} ha aggiunto una nota al preventivo`,
        greeting: ctx.name,
        title: "Nuova nota sul preventivo",
        paragraphs: [`**${pro(ctx)}** ha aggiunto una nota al preventivo per **${job(ctx)}**, senza cambiare data e orario.`, ...noteChange(payload)],
        details: unchangedSlot(payload).length ? jobDetails({ ...ctx, when: null }, unchangedSlot(payload)) : jobDetails(ctx),
        cta: clientRequests(),
      };
    }
    const change = asScheduleChange(payload.change) ?? "both";
    return {
      kind: "notification",
      subject: `${pro(ctx)} ha modificato ${scheduleChangeObject(change)} dell'appuntamento`,
      greeting: ctx.name,
      // Prima "Cambia l'orario dell'appuntamento": alla prova alla cieca sembrava
      // un ordine (docs/changelog/2026-12-17-prova-alla-cieca.md).
      title: QUOTE_SCHEDULE_CHANGED_TITLE[change],
      paragraphs: [
        `**${pro(ctx)}** ha modificato ${scheduleChangeObject(change)} nel preventivo per **${job(ctx)}**. Ecco come è ora:`,
        ...priceChangeLine(payload),
        ...quotedNote(payload),
      ],
      details: [...(slotText(payload.to) ? changeDetails(ctx, payload, "Prima", "Nuova proposta", true) : jobDetails(ctx)), ...quoteFigureRows(payload)],
      cta: clientRequests(),
      // Prima diceva solo cosa fare se non va bene (prova alla cieca, docs/changelog/2026-12-20-migliorie-prova-alla-cieca.md).
      after: ["Se ti va bene, accetta il preventivo: così l'appuntamento è fissato. Se non ti va bene puoi proporre un'altra data o scrivere al professionista in chat."],
    };
  },
  // Preventivo aggiornato (voci o note) senza cambio di data (docs/CHANGELOG.md §196).
  QUOTE_UPDATED: (payload, ctx) => {
    const what =
      quoteChangeWhat({ itemsChanged: payload.itemsChanged === true, notesChanged: payload.notesChanged === true, paymentChanged: payload.paymentChanged === true }) ??
      "il contenuto";
    return {
      kind: "notification",
      subject: `${pro(ctx)} ha aggiornato il preventivo`,
      greeting: ctx.name,
      title: "Preventivo aggiornato",
      paragraphs: [
        `**${pro(ctx)}** ha aggiornato ${what} del preventivo per **${job(ctx)}**, senza cambiare data e orario.`,
        ...priceChangeLine(payload),
        // Modi di pagamento offerti (docs/CHANGELOG.md §239).
        ...(typeof payload.paymentOffer === "string" ? [`Come puoi pagare: ${payload.paymentOffer}.`] : []),
        ...noteChange(payload, "Note di prima", "Note nuove"),
        "Rileggilo prima di accettarlo.",
      ],
      details: jobDetails(ctx, quoteFigureRows(payload)),
      cta: clientRequests(),
    };
  },
  QUOTE_DATE_CONFIRMED: (payload, ctx) => {
    // Appuntamento già fissato che si sposta (docs/changelog/2026-10-28-promemoria-whatsapp.md).
    if (payload.booked === true) {
      return {
        kind: "notification",
        subject: `${pro(ctx)} ha spostato l'appuntamento`,
        greeting: ctx.name,
        title: "Appuntamento spostato",
        paragraphs: [
          `**${pro(ctx)}** ha accettato la data che hai proposto per **${job(ctx)}**: l'appuntamento è spostato.`,
          // La nuova scadenza per annullare (docs/changelog/2026-11-13-annullare-spostamento.md).
          ...(typeof payload.cancelNotice === "string" ? [payload.cancelNotice] : []),
        ],
        details: changeDetails(ctx, payload, "Prima", "Adesso", true),
        cta: clientRequests(),
      };
    }
    return {
      kind: "notification",
      subject: `${pro(ctx)} ha accettato la data che hai proposto`,
      greeting: ctx.name,
      title: "Data accettata",
      // Il lavoro si fissa accettando il preventivo, col pagamento (collaudo 08/11, E1-02).
      // "Accetta il preventivo per fissare" accanto a "Appuntamento:" faceva
      // credere che fosse già fissato (docs/changelog/2026-12-17-prova-alla-cieca.md).
      paragraphs: [
        `**${pro(ctx)}** ha accettato la data che avevi proposto per **${job(ctx)}**.`,
        "L'appuntamento non è ancora fissato: lo diventa quando accetti il preventivo.",
      ],
      details: jobDetails(ctx),
      cta: clientRequests(),
    };
  },
  // Il cliente risponde all'altra data proposta dal professionista per un
  // appuntamento fissato (docs/changelog/2026-10-28-promemoria-whatsapp.md).
  QUOTE_DATE_CONFIRMED_BY_CLIENT: (payload, ctx) =>
    payload.extraDay === true
      ? {
          // "Serve un giorno in più" accettato (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md).
          kind: "notification",
          subject: "Il cliente ha accettato il giorno in più",
          greeting: ctx.name,
          title: "Un giorno in più",
          paragraphs: [`Il cliente ha accettato il giorno in più per **${job(ctx)}**: è già in agenda, stesso orario.`],
          details: changeDetails(ctx, payload, "Prima", "Adesso", false),
          cta: proRequests("Apri la richiesta"),
        }
      : quoteDateConfirmedByClient(payload, ctx),
  QUOTE_DATE_REJECTED_BY_CLIENT: (payload, ctx) => ({
    kind: "notification",
    tone: "urgent",
    subject: "Il cliente non può nella data che hai proposto",
    greeting: ctx.name,
    title: "Data non accettata",
    paragraphs: [`Il cliente non può nella data che hai proposto per **${job(ctx)}**: l'appuntamento resta com'era.`, "Se serve, scrivigli in chat per trovare insieme il momento giusto."],
    details: changeDetails(ctx, payload, "Data che avevi proposto", "Resta valida", false),
    cta: proRequests("Apri la richiesta"),
  }),
  QUOTE_DATE_REJECTED: (payload, ctx) => {
    const details = changeDetails(ctx, payload, "Data che avevi proposto", "Resta valida", true);
    if (payload.booked === true) {
      return {
        kind: "notification",
        tone: "urgent",
        subject: `${pro(ctx)} non può nella data che hai proposto`,
        greeting: ctx.name,
        title: "Data non disponibile",
        paragraphs: [
          `**${pro(ctx)}** non può nella data che hai proposto per **${job(ctx)}**: l'appuntamento resta com'era.`,
          "Puoi proporre un'altra data, scrivergli in chat o annullare dalla tua richiesta.",
        ],
        details: details.length > 0 ? details : undefined,
        cta: clientRequests(),
      };
    }
    return {
      kind: "notification",
      subject: `${pro(ctx)} non è disponibile nella data proposta`,
      greeting: ctx.name,
      title: "Data non disponibile",
      paragraphs: [
        `**${pro(ctx)}** non è disponibile nella data che avevi proposto per **${job(ctx)}**.`,
        "Puoi accettare la data del preventivo, proporne un'altra o scrivergli in chat per trovare insieme il momento giusto.",
      ],
      details: details.length > 0 ? details : undefined,
      cta: clientRequests(),
    };
  },

  // ── Lavori e appuntamenti ──────────────────────────────────────────────
  JOB_COMPLETED: (payload, ctx) => {
    // Importo diverso dal preventivo: il motivo scritto dal professionista (docs/CHANGELOG.md §228).
    const reason = str(payload.changeReason);
    // Solo pagato online: la stessa data della riga di "Com'è andata?" (docs/changelog/2026-12-02-email-e-tocca-a-te.md).
    const refundAt = str(payload.refundDeadline);
    const refundDay = refundAt ? formatAppointmentDate(new Date(refundAt), { weekday: "long", day: "numeric", month: "long" }) : null;
    const interrupted = payload.interrupted === true;
    const confirmAsked = payload.confirmAsked === true;
    const problemAllowed = payload.problemAllowed === true;
    const details = [
      ...(typeof payload.finalAmountEurCents === "number" ? [{ label: interrupted ? "Importo del lavoro fatto" : "Importo finale", value: formatEur(payload.finalAmountEurCents) }] : []),
      ...(reason ? [{ label: interrupted ? "Motivo" : "Diverso dal preventivo perché", value: reason }] : []),
    ];
    // Lavoro su più giorni interrotto a metà (docs/changelog/2026-12-09-lavori-piu-giorni-interrompere.md).
    if (interrupted && payload.withdrawal === true) {
      return {
        kind: "notification",
        subject: `${pro(ctx)} ha scritto quanto vale la parte fatta`,
        greeting: ctx.name,
        title: "La parte di lavoro già fatta",
        paragraphs: [
          `Ci hai ripensato e il lavoro per **${job(ctx)}** si è fermato. **${pro(ctx)}** ha scritto quanto vale la parte già fatta: paghi solo quella.`,
          "Apri la richiesta: se la cifra è giusta confermala, se non sei d'accordo segnala un problema. Dal conto togliamo quello che hai già pagato online: lì vedi se resta qualcosa da pagare o se ti torna la differenza.",
        ],
        details: details.map((row) => (row.label === "Motivo" ? { ...row, label: "Cosa ha fatto" } : row)),
        cta: { label: "Apri la richiesta", url: clientJobUrl(payload) },
      };
    }
    if (interrupted) {
      return {
        kind: "notification",
        subject: `${pro(ctx)} ha interrotto il lavoro`,
        greeting: ctx.name,
        title: "Lavoro interrotto",
        paragraphs: [
          `**${pro(ctx)}** ha interrotto il lavoro per **${job(ctx)}** e ha scritto quanto vale il lavoro fatto finora.`,
          ...(str(payload.freedDays) ? [`Non servono più ${str(payload.freedDays)}: il calendario è aggiornato.`] : []),
          "Controlla l'importo nella richiesta. Se non sei d'accordo, segnalalo da lì.",
        ],
        details,
        cta: { label: "Apri la richiesta", url: clientJobUrl(payload) },
        after: [
          refundDay
            ? `Se qualcosa non è andato bene, puoi chiedere un rimborso fino a **${refundDay}**: tocca "${CLIENT_TO_DO_WORDS.problem}" nella richiesta.`
            : `Se qualcosa non è andato bene, puoi segnalarlo dalla richiesta entro ${BAD_WORK_REPORT_DAYS} giorni.`,
        ],
      };
    }
    return {
      kind: "notification",
      subject: `${pro(ctx)} ha terminato il lavoro: com'è andata?`,
      greeting: ctx.name,
      title: "Com'è andata?",
      paragraphs: [
        `**${pro(ctx)}** ha segnato come terminato il lavoro per **${job(ctx)}**.`,
        // Lavoro su più giorni finito prima (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md).
        ...(str(payload.freedDays) ? [`Il lavoro è finito prima del previsto: ${str(payload.freedDays)} non servono più.`] : []),
        confirmAsked
          ? `Se è tutto a posto tocca **${CLIENT_TO_DO_WORDS.allGood}**: dopo puoi lasciare una recensione, bastano un voto e due righe.`
          : "Lascia una recensione: bastano un voto e due righe. Aiuta gli altri clienti a scegliere e il professionista a farsi conoscere.",
      ],
      details: details.length > 0 ? details : undefined,
      // Gli stessi due pulsanti di "Com'è andata?" in Tocca a te (docs/changelog/2026-12-10-email-terminato-pulsanti.md).
      cta: confirmAsked
        ? toDoLink(payload, "CONFIRM_DONE", "complete", CLIENT_TO_DO_WORDS.allGood)
        : { label: "Lascia una recensione", url: `${frontendUrl()}/le-mie-richieste` },
      ...(confirmAsked && problemAllowed ? { secondaryLink: toDoLink(payload, "CONFIRM_DONE", "complete", CLIENT_TO_DO_WORDS.problem, true) } : {}),
      after: [
        refundDay
          ? `Se qualcosa non è andato bene, puoi chiedere un rimborso fino a **${refundDay}**: tocca "${CLIENT_TO_DO_WORDS.problem}" nella richiesta.`
          : `Se qualcosa non è andato bene, puoi segnalarlo dalla richiesta entro ${BAD_WORK_REPORT_DAYS} giorni.`,
      ],
    };
  },
  BOOKING_CANCELED_BY_PROFESSIONAL: (payload, ctx) => {
    const note = str(payload.cancellationNote);
    // Visita di un lavoro ricorrente saltata: le altre restano (docs/changelog/2026-11-09-lavori-ricorrenti.md).
    if (payload.recurringSkip) {
      return {
        kind: "notification",
        subject: `${pro(ctx)} salta una visita`,
        greeting: ctx.name,
        title: "Questa volta la visita salta",
        paragraphs: [`**${pro(ctx)}** salta la visita per **${job(ctx)}**. Le altre visite restano in programma.`],
        details: jobDetails(ctx, note ? [{ label: "Motivo", value: note }] : []),
        cta: { label: "Vedi le visite", url: clientJobUrl(payload) },
        // L'acconto della visita saltata torna (`refundOnCancel`), e prima non lo diceva nessuno
        // (Luca, 22/12/2026, docs/changelog/2026-12-22-scritte-pagamenti-decimo-giro.md). Con la sola
        // frase del rimborso i lettori della prova alla cieca pensavano al lavoro annullato o a un acconto
        // da ripagare: le visite dopo la prima non hanno acconto (`createForRecurringVisit`).
        ...(typeof payload.onlineRefundEurCents === "number" && payload.onlineRefundEurCents > 0
          ? { after: [`L'acconto di **${formatEur(payload.onlineRefundEurCents)}** ti torna per intero sulla carta: non devi fare nulla. Le prossime visite le paghi una alla volta, a visita terminata, senza un altro acconto.`] }
          : {}),
      };
    }
    return {
      kind: "notification",
      tone: "urgent",
      subject: `${pro(ctx)} ha annullato il lavoro`,
      greeting: ctx.name,
      title: "Lavoro annullato",
      paragraphs: [`Ci dispiace: **${pro(ctx)}** ha annullato il lavoro per **${job(ctx)}**.`],
      details: jobDetails(ctx, note ? [{ label: "Motivo", value: note }] : []),
      cta: { label: "Chiedi un nuovo preventivo", url: `${frontendUrl()}/preventivo` },
      // "Scrivere in chat" senza un pulsante: non si sapeva da dove (prova alla cieca e Luca, 21/12/2026,
      // docs/changelog/2026-12-21-scritte-pagamenti-sesto-giro.md). Stesso indirizzo delle email dei messaggi.
      ...(!payload.accountClosed && str(payload.guidedRequestId) && str(payload.chatProfessionalProfileId)
        ? {
            secondaryLink: {
              label: `Scrivi a ${pro(ctx)} in chat`,
              url: `${frontendUrl()}/le-mie-richieste?tab=richieste&open=${encodeURIComponent(str(payload.guidedRequestId)!)}&chat=${encodeURIComponent(str(payload.chatProfessionalProfileId)!)}`,
            },
          }
        : {}),
      // Account chiuso (docs/CHANGELOG.md §348): non c'è più nessuno a cui scrivere.
      // L'acconto pagato online torna sempre (`refundOnCancel`): detto qui, con la cifra, e non solo
      // nell'email del rimborso che arriva dopo (Luca, 20/12/2026, docs/changelog/2026-12-20-email-pagamenti.md).
      after: [
        ...(typeof payload.onlineRefundEurCents === "number" && payload.onlineRefundEurCents > 0
          ? [`L'acconto di **${formatEur(payload.onlineRefundEurCents)}** che avevi pagato online ti torna per intero sulla carta. Non devi fare nulla: ti scriviamo quando il rimborso parte, poi lo rivedi sulla carta ${REFUND_CARD_WHEN}.`]
          : []),
        payload.accountClosed
          ? `${typeof payload.onlineRefundEurCents === "number" && payload.onlineRefundEurCents > 0 ? "" : "Se avevi pagato un acconto online ti torna tutto. "}Puoi chiedere un preventivo ad altri professionisti della zona.`
          : // "Scrivere a questo in chat dalla richiesta" non si capiva a chi né da dove (Luca, 20/12/2026).
            `Puoi chiedere un preventivo ad altri professionisti della zona, o scrivere a ${pro(ctx)} in chat.`,
      ],
    };
  },
  // Il cliente annulla (docs/CHANGELOG.md §235): solo lui può riaprirla.
  BOOKING_CANCELED_BY_CLIENT: (payload, ctx) =>
    payload.recurringSkip
      ? {
          kind: "notification",
          subject: "Il cliente salta una visita",
          greeting: ctx.name,
          title: "Questa volta la visita salta",
          paragraphs: [
            `Il cliente salta la visita per **${job(ctx)}**: è tolta dalla tua agenda. Le altre visite restano in programma.`,
            ...(typeof payload.lateNotice === "string" ? [`L'ha saltata con meno di ${payload.lateNotice} di preavviso.`] : []),
          ],
          details: proJobDetails(ctx),
          cta: { label: "Apri l'agenda", url: `${frontendUrl()}/dashboard/agenda` },
        }
      : payload.withdrawal === true
        ? {
            // Ripensamento di legge, non un annullamento all'ultimo (Luca, 23/12/2026, docs/changelog/2026-12-23-ripensamento-14-giorni-recedi.md).
            kind: "notification",
            tone: "urgent",
            subject: "Il cliente ci ha ripensato: lavoro annullato",
            greeting: ctx.name,
            title: "Il cliente ci ha ripensato",
            paragraphs: [
              `Il lavoro per **${job(ctx)}** è annullato e non è più nella tua agenda.`,
              "Per legge il cliente può ripensarci nei primi 14 giorni da quando ha accettato (recesso).",
              `Quello che ha pagato sul sito gli torna da solo. Se ti ha già dato dei soldi di persona, restituiscili${refundByText(payload)}.`,
            ],
            details: proJobDetails(ctx),
            cta: { label: "Apri l'agenda", url: `${frontendUrl()}/dashboard/agenda` },
          }
      : ({
    kind: "notification",
    tone: "urgent",
    subject: "Il cliente ha annullato il lavoro",
    greeting: ctx.name,
    title: "Lavoro annullato",
    paragraphs: [
      `Il cliente ha annullato il lavoro per **${job(ctx)}**: l'appuntamento non è più nella tua agenda.`,
      // Dentro il preavviso scelto dal professionista (docs/CHANGELOG.md §347).
      ...(typeof payload.lateNotice === "string" ? [`Ha annullato con meno di ${payload.lateNotice} di preavviso.`] : []),
      // Acconto trattenuto come scritto nel preventivo (docs/CHANGELOG.md §348).
      ...(typeof payload.keptDepositEurCents === "number"
        ? [`Come scritto nel tuo preventivo, di quello che ha pagato online restano a te **${formatEur(payload.keptDepositEurCents)}**: li ricevi tra ${ONLINE_RELEASE_DAYS} giorni.`]
        : []),
    ],
    details: proJobDetails(ctx),
    cta: { label: "Apri l'agenda", url: `${frontendUrl()}/dashboard/agenda` },
    after: ["Se il cliente la riapre ti avvisiamo noi."],
  }),
  // Lavori ricorrenti (docs/changelog/2026-11-09-lavori-ricorrenti.md): visita saltata da sola perché l'ora era già occupata.
  RECURRING_VISIT_SKIPPED: (payload, ctx) => ({
    kind: "notification",
    subject: "Una visita del lavoro ricorrente salta",
    greeting: ctx.name,
    title: "Questa volta la visita salta",
    paragraphs: [
      payload.audience === "PROFESSIONAL"
        ? `La visita per **${job(ctx)}** salta: a quell'ora hai già un altro lavoro. Le altre visite restano in programma; se serve, scrivi al cliente in chat.`
        : `La visita per **${job(ctx)}** salta: a quell'ora il professionista ha già un altro lavoro. Le altre visite restano in programma; se ti serve, scrivigli in chat.`,
    ],
    details: payload.audience === "PROFESSIONAL" ? proJobDetails(ctx) : jobDetails(ctx),
    cta: payload.audience === "PROFESSIONAL" ? proRequests("Apri il lavoro") : { label: "Vedi le visite", url: clientJobUrl(payload) },
  }),
  // "Interrompi": niente più visite. Lo riceve l'altra parte.
  RECURRING_JOB_STOPPED: (payload, ctx) => ({
    kind: "notification",
    subject: `Lavoro ricorrente interrotto: ${job(ctx)}`,
    greeting: ctx.name,
    title: "Niente più visite",
    paragraphs: [
      `${payload.stoppedBy === "CLIENT" ? "Il cliente" : `**${pro(ctx)}**`} ha interrotto il lavoro ricorrente per **${job(ctx)}**: non ci sono più visite in programma.`,
      "Le visite già fatte restano, con i loro pagamenti.",
    ],
    cta: payload.audience === "PROFESSIONAL" ? proRequests("Apri il lavoro") : { label: "Vedi le visite", url: clientJobUrl(payload) },
  }),
  // "Non posso più" sotto il promemoria WhatsApp (docs/changelog/2026-10-28-promemoria-whatsapp.md):
  // l'appuntamento resta finché il cliente non lo annulla o non cambiate data.
  BOOKING_CLIENT_CANT_COME: (_payload, ctx) => ({
    kind: "notification",
    tone: "urgent",
    subject: "Il cliente non può più esserci",
    greeting: ctx.name,
    title: "Il cliente non può più esserci",
    paragraphs: [
      `Il cliente ha risposto al promemoria che non può più esserci all'appuntamento per **${job(ctx)}**.`,
      "L'appuntamento resta nella tua agenda finché non lo annulla o non ti propone un'altra data: te lo diciamo subito. Intanto puoi scrivergli in chat.",
    ],
    details: proJobDetails(ctx),
    cta: { label: "Apri l'agenda", url: `${frontendUrl()}/dashboard/agenda` },
  }),
  // "Ho sbagliato" o "Ci sarò" dopo "Non posso più": l'appuntamento resta com'era.
  BOOKING_CLIENT_CANT_COME_UNDONE: (_payload, ctx) => ({
    kind: "notification",
    subject: "Il cliente ci sarà: aveva premuto per errore",
    greeting: ctx.name,
    title: "Il cliente ci sarà",
    paragraphs: [`Il cliente aveva risposto per errore che non poteva più esserci all'appuntamento per **${job(ctx)}**: ci sarà.`],
    details: proJobDetails(ctx),
    cta: { label: "Apri l'agenda", url: `${frontendUrl()}/dashboard/agenda` },
  }),
  BOOKING_REOPENED_BY_PROFESSIONAL: (payload, ctx) => {
    // Acconto rimborsato all'annullamento: torna da pagare (docs/changelog/2026-12-10-tralasciate-email.md).
    const deposit = typeof payload.depositDueEurCents === "number" ? formatEur(payload.depositDueEurCents) : null;
    return {
      kind: "notification",
      subject: deposit ? `${pro(ctx)} ha rimesso in agenda il lavoro: paga l'acconto` : `${pro(ctx)} ha rimesso in agenda il lavoro`,
      greeting: ctx.name,
      title: "Lavoro di nuovo fissato",
      paragraphs: [
        `**${pro(ctx)}** ha rimesso in agenda il lavoro annullato per **${job(ctx)}**${deposit ? "." : ": l'appuntamento torna valido."}`,
        ...(deposit ? [`L'acconto ti era stato rimborsato: il lavoro si conferma quando paghi di nuovo l'acconto di **${deposit}**.`] : []),
      ],
      details: jobDetails(ctx),
      cta: deposit ? toDoLink(payload, "DEPOSIT", "pay-deposit", `Paga ${deposit}`) : clientRequests(),
    };
  },
  // Riapertura su richiesta (collaudo F-08): risponde chi non ha annullato.
  BOOKING_REOPEN_REQUESTED: (payload, ctx) => ({
    kind: "notification",
    subject: payload.audience === "PROFESSIONAL" ? "Il cliente vuole riaprire un lavoro annullato" : `${pro(ctx)} vuole riaprire il lavoro annullato`,
    greeting: ctx.name,
    title: "Riaprire il lavoro?",
    paragraphs: [
      payload.audience === "PROFESSIONAL"
        ? `Il cliente aveva annullato il lavoro per **${job(ctx)}** e ora chiede di riaprirlo.`
        : `**${pro(ctx)}** aveva annullato il lavoro per **${job(ctx)}** e ora chiede di riaprirlo.`,
      "Accetta o rifiuta dalla scheda del lavoro: finché non rispondi resta annullato.",
    ],
    details: payload.audience === "PROFESSIONAL" ? proJobDetails(ctx) : jobDetails(ctx),
    cta: payload.audience === "PROFESSIONAL" ? proRequests("Rispondi") : clientRequests(),
  }),
  BOOKING_REOPEN_DECLINED: (payload, ctx) => ({
    kind: "notification",
    subject: "Lavoro non riaperto",
    greeting: ctx.name,
    title: "Lavoro non riaperto",
    paragraphs: [
      payload.audience === "PROFESSIONAL"
        ? `Il cliente non ha accettato di riaprire il lavoro per **${job(ctx)}**: resta annullato.`
        : `**${pro(ctx)}** non ha accettato di riaprire il lavoro per **${job(ctx)}**: resta annullato. Puoi ripetere la richiesta ad altri professionisti.`,
    ],
    cta: payload.audience === "PROFESSIONAL" ? proRequests("Apri il lavoro") : clientRequests(),
  }),
  BOOKING_REOPENED_BY_CLIENT: (payload, ctx) => ({
    kind: "notification",
    subject: "Il cliente ha rimesso in agenda un lavoro",
    greeting: ctx.name,
    title: "Lavoro di nuovo fissato",
    paragraphs: [
      `Il cliente ha rimesso in agenda il lavoro annullato per **${job(ctx)}**: l'appuntamento torna nella tua agenda.`,
      ...(typeof payload.depositDueEurCents === "number" ? ["L'acconto gli era stato rimborsato: il lavoro si conferma quando lo paga di nuovo. Ti avvisiamo appena lo fa."] : []),
    ],
    details: proJobDetails(ctx),
    cta: { label: "Apri l'agenda", url: `${frontendUrl()}/dashboard/agenda` },
  }),
  // Recensione del cliente: pubblica subito sul profilo (docs/CHANGELOG.md
  // §215). Il voto non si anticipa nell'email.
  NEW_REVIEW: (payload, ctx) => ({
    kind: "notification",
    subject: payload.updated === true ? "Un cliente ha aggiornato la sua recensione" : "Hai ricevuto una nuova recensione",
    greeting: ctx.name,
    title: payload.updated === true ? "Recensione aggiornata" : "Nuova recensione",
    paragraphs:
      payload.updated === true
        ? [
            `Il cliente ha aggiornato la recensione del lavoro per **${job(ctx)}** dopo la segnalazione arrivata a lavoro chiuso: la trovi sul tuo profilo.`,
            "Puoi rispondere dalla pagina Recensioni della tua area: la tua risposta compare sotto la recensione e la leggono tutti.",
          ]
        : payload.professionalCompleted === false
        ? [
            `Il cliente ha segnato come terminato il lavoro per **${job(ctx)}** e lo ha recensito: la recensione è già visibile sul tuo profilo.`,
            "Ricordati di segnare anche tu il lavoro come terminato.",
          ]
        : [
            `Il cliente ha recensito il lavoro per **${job(ctx)}**: la recensione è già visibile sul tuo profilo.`,
            "Se vuoi, rispondi dalla pagina Recensioni della tua area: la tua risposta compare sotto la recensione e la leggono tutti.",
          ],
    cta:
      payload.professionalCompleted === false && payload.updated !== true
        ? proRequests("Segna il lavoro come terminato")
        : { label: "Leggi e rispondi", url: `${frontendUrl()}/dashboard/recensioni${str(payload.reviewId) ? `#recensione-${str(payload.reviewId)}` : ""}` },
  }),

  // Al professionista: recensione da 1-2 stelle senza risposta da 3 giorni,
  // un promemoria solo (docs/changelog/2026-10-30-collaudo-soldi-online.md).
  REVIEW_REPLY_REMINDER: (payload, ctx) => {
    const count = typeof payload.count === "number" && payload.count > 1 ? payload.count : 1;
    return {
      kind: "notification",
      subject: count > 1 ? `${count} recensioni critiche aspettano una tua risposta` : "Una recensione critica aspetta una tua risposta",
      greeting: ctx.name,
      title: count > 1 ? "Recensioni senza risposta" : "Recensione senza risposta",
      paragraphs: [
        count > 1
          ? `Da qualche giorno hai **${count} recensioni con 1 o 2 stelle** senza risposta.`
          : `Da qualche giorno la recensione con 1 o 2 stelle per **${job(ctx)}** è senza risposta.`,
        "Chi sceglie un professionista legge soprattutto come risponde alle critiche: bastano due righe calme, per ringraziare o spiegare com'è andata.",
      ],
      cta: { label: "Rispondi", url: `${frontendUrl()}/dashboard/recensioni${count === 1 && str(payload.reviewId) ? `#recensione-${str(payload.reviewId)}` : ""}` },
    };
  },

  // Al cliente: risposta del professionista alla sua recensione (docs/changelog/2026-10-30-collaudo-soldi-online.md).
  // "Ricordamelo tra…" scelto dal cliente a lavoro terminato (docs/changelog/2026-11-08-promemoria-manutenzione.md).
  // Il cliente l'ha chiesto lui: niente promozione, solo il lavoro di allora e "Prenota di nuovo".
  REBOOK_REMINDER: (payload, ctx) => ({
    kind: "notification",
    subject: `Il promemoria che avevi chiesto: ${ctx.category ?? "il lavoro"} con ${pro(ctx)}`,
    greeting: ctx.name,
    title: "È il momento che avevi scelto",
    paragraphs: [
      `Avevi chiesto di ricordarti il lavoro fatto da **${pro(ctx)}**. Se ti serve di nuovo, prenoti dallo stesso professionista con indirizzo e dati già scritti.`,
    ],
    details: jobDetails({ ...ctx, when: null }),
    cta: { label: "Prenota di nuovo", url: clientJobUrl(payload) },
  }),

  REVIEW_REPLIED: (payload, ctx) => ({
    kind: "notification",
    subject: `${pro(ctx)} ha risposto alla tua recensione`,
    greeting: ctx.name,
    title: "Risposta alla tua recensione",
    paragraphs: [
      `**${pro(ctx)}** ha risposto alla recensione che hai lasciato per **${job(ctx)}**. La risposta è pubblica, sotto la tua recensione.`,
    ],
    cta: { label: "Leggi la risposta", url: `${frontendUrl()}/le-mie-recensioni${str(payload.reviewId) ? `#recensione-${str(payload.reviewId)}` : ""}` },
  }),

  // Agli admin: una recensione è in controllo, o ci resta da 7 giorni (stessa voce del changelog).
  ADMIN_REVIEW_HELD: (payload) => {
    const late = payload.late === true;
    const clientId = str(payload.clientId);
    return {
      kind: "notification",
      subject: late ? "Una recensione aspetta da 7 giorni" : "Una recensione da controllare",
      title: late ? "Recensione ferma da 7 giorni" : "Recensione da controllare",
      paragraphs: [
        late
          ? "Una recensione è in controllo da 7 giorni e nessuno ha deciso. Al cliente abbiamo scritto che ci vuole più del previsto."
          : "Una recensione ha un segnale di possibile falsità e non è stata pubblicata: resta nascosta finché non decidi.",
        "Aprila, guarda i motivi e scegli **Pubblica** o **Nascondi**. Al cliente abbiamo promesso una risposta di solito entro 2 giorni.",
      ],
      cta: { label: "Apri la recensione", url: `${frontendUrl()}/admin${clientId ? `/utenti/${clientId}?scheda=recensioni` : ""}` },
    };
  },

  // Segnalazioni di un problema sul lavoro (docs/CHANGELOG.md §164, §167).
  JOB_ISSUE_REPORTED: (payload, ctx) => {
    const type = payload.issueType as JobIssueType | undefined;
    const assisted = payload.assisted !== false;
    return {
      kind: "notification",
      tone: "urgent",
      subject: "Un cliente ha segnalato un problema su un lavoro",
      greeting: ctx.name,
      title: "Un cliente ha segnalato un problema",
      paragraphs: [
        `Il cliente ha segnalato un problema sul lavoro per **${job(ctx)}**${type ? `: "${JOB_ISSUE_LABEL[type].toLowerCase()}"` : ""}.`,
        payload.late === true
          ? "Sono passati i giorni per un rimborso dal sito, quindi il nostro team non interviene: rispondigli in chat per trovare insieme una soluzione. Ricorda che per legge rispondi comunque dei difetti del tuo lavoro."
          : assisted
          ? `Rispondigli in chat **entro ${JOB_ISSUE_PRO_REPLY_HOURS} ore** per trovare insieme una soluzione. Se non rispondi, la segnalazione passa al nostro team.`
          : "Rispondigli in chat per trovare insieme una soluzione.",
      ],
      cta: proRequests("Rispondi in chat"),
    };
  },
  JOB_ISSUE_SETTLED: (payload, ctx) => ({
    kind: "notification",
    subject: "Segnalazione risolta",
    greeting: ctx.name,
    title: "Segnalazione risolta",
    paragraphs: [
      typeof payload.agreedRefundEurCents === "number"
        ? `Il cliente ha accettato il rimborso di ${formatEur(payload.agreedRefundEurCents)} sul lavoro per **${job(ctx)}**: la segnalazione è chiusa e il resto del pagamento segue il suo corso.`
        : `Il cliente ha indicato che il problema sul lavoro per **${job(ctx)}** è stato risolto con te. Grazie per averlo seguito.`,
    ],
    cta: proRequests(),
  }),
  // Rimborso proposto dal professionista in chat (collaudo F-03).
  JOB_ISSUE_REFUND_OFFERED: (payload, ctx) => ({
    kind: "notification",
    subject: "Ti propongono un rimborso",
    greeting: ctx.name,
    title: "Proposta di rimborso",
    paragraphs: [
      `Per il problema sul lavoro per **${job(ctx)}** il professionista ti propone un rimborso di ${formatEur(typeof payload.amountEurCents === "number" ? payload.amountEurCents : 0)}.`,
      "Se ti va bene, accettalo dalla scheda del lavoro: il rimborso parte subito sulla tua carta e la segnalazione si chiude.",
    ],
    details: typeof payload.amountEurCents === "number" ? [{ label: "Rimborso proposto", value: formatEur(payload.amountEurCents) }] : undefined,
    cta: clientRequests(),
  }),
  JOB_ISSUE_UNRESOLVED: (payload, ctx) => ({
    kind: "notification",
    subject: "Nessun accordo sulla segnalazione",
    greeting: ctx.name,
    title: "Nessun accordo sulla segnalazione",
    paragraphs: [
      `Il cliente ha indicato che non avete trovato un accordo sul problema del lavoro per **${job(ctx)}**.`,
      payload.late === true
        ? "La segnalazione è arrivata dopo i giorni per un rimborso dal sito: la questione resta tra te e il cliente, il nostro team non interviene."
        : "Il lavoro era pagato direttamente: la questione resta tra te e il cliente, il nostro team non interviene.",
    ],
    cta: proRequests(),
  }),
  JOB_ISSUE_ESCALATED: (payload, ctx) => ({
    kind: "notification",
    tone: "urgent",
    subject: payload.accountClosed === true ? "La segnalazione è passata al nostro team" : "Il cliente ha chiesto al nostro team di decidere",
    greeting: ctx.name,
    title: "La segnalazione passa al nostro team",
    paragraphs: [
      payload.accountClosed === true
        ? `Il cliente ha chiuso l'account mentre la chat della segnalazione sul lavoro per **${job(ctx)}** era aperta: ora la esamina il nostro team.`
        : `Il cliente ha chiesto al nostro team di decidere sulla segnalazione del lavoro per **${job(ctx)}**.`,
      `Invia la tua versione${str(payload.evidenceDueAt) ? ` **entro ${formatDeadline(str(payload.evidenceDueAt))}**` : " entro 72 ore"}, con foto o documenti se li hai: una persona del nostro team la leggerà prima di decidere.`,
    ],
    cta: proRequests("Invia la tua versione"),
  }),
  JOB_ISSUE_AUTO_ESCALATED: (payload, ctx) => ({
    kind: "notification",
    tone: "urgent",
    subject: "La segnalazione è passata al nostro team",
    greeting: ctx.name,
    title: "La segnalazione passa al nostro team",
    paragraphs: [
      `Non hai risposto in chat entro ${JOB_ISSUE_PRO_REPLY_HOURS} ore alla segnalazione sul lavoro per **${job(ctx)}**: ora la esamina il nostro team.`,
      `Invia la tua versione${str(payload.evidenceDueAt) ? ` **entro ${formatDeadline(str(payload.evidenceDueAt))}**` : " entro 72 ore"}, con foto o documenti se li hai.`,
    ],
    cta: proRequests("Invia la tua versione"),
  }),
  JOB_ISSUE_TEAM_REVIEW: (_payload, ctx) => ({
    kind: "notification",
    subject: "La tua segnalazione passa al nostro team",
    greeting: ctx.name,
    title: "Ora se ne occupa il nostro team",
    paragraphs: [
      `${pro(ctx)} non ti ha risposto in chat entro ${JOB_ISSUE_PRO_REPLY_HOURS} ore: la tua segnalazione sul lavoro per **${job(ctx)}** ora la esamina una persona del nostro team.`,
      "Ti scriveremo appena c'è una decisione.",
    ],
    cta: clientRequests(),
  }),
  JOB_ISSUE_INFO_REQUESTED: (payload, ctx) => {
    // Anche al cliente (docs/changelog/2026-12-02-tempi-segnalazioni.md): per lui niente decisione automatica.
    const client = payload.audience === "CLIENT";
    const until = str(payload.dueAt) ? `**entro ${formatDeadline(str(payload.dueAt))}**` : `**entro ${JOB_ISSUE_INFO_HOURS} ore** dalla richiesta`;
    return {
      kind: "notification",
      tone: "urgent",
      subject: "Il nostro team ti chiede altre informazioni",
      greeting: ctx.name,
      title: "Ci servono altre informazioni",
      paragraphs: [
        `Ci serve qualche informazione in più sulla segnalazione per **${job(ctx)}**. Poi decidiamo.`,
        client
          ? `Rispondi ${until}: trovi la domanda nella scheda del lavoro. Se non rispondi, decidiamo con quello che abbiamo.`
          : `Rispondi ${until}: trovi la domanda nella scheda del lavoro. Se non rispondi, la segnalazione è accolta.`,
      ],
      cta: client ? clientRequests() : proRequests("Rispondi"),
    };
  },
  JOB_ISSUE_DEADLINE_REMINDER: (payload, ctx) => {
    const kind = str(payload.reminderKind);
    const until = str(payload.dueAt) ? `**entro ${formatDeadline(str(payload.dueAt))}**` : "a breve";
    return {
      kind: "notification",
      tone: "urgent",
      subject: kind === "CHAT" ? "Promemoria: rispondi al cliente in chat" : kind === "INFO" ? "Promemoria: il nostro team aspetta le tue informazioni" : "Promemoria: invia la tua versione",
      greeting: ctx.name,
      title: "Tra poco scade il tempo per rispondere",
      paragraphs: [
        kind === "CHAT"
          ? `Il cliente ha segnalato un problema sul lavoro per **${job(ctx)}** e aspetta una tua risposta in chat ${until}. Se non rispondi, la segnalazione passa al nostro team.`
          : kind === "INFO"
            ? `Il nostro team aspetta le informazioni che ti ha chiesto sulla segnalazione per **${job(ctx)}**, ${until}. Se non rispondi, la segnalazione è accolta.`
            : `Il nostro team aspetta la tua versione sulla segnalazione per **${job(ctx)}**, ${until}. Se non rispondi, la segnalazione è accolta.`,
      ],
      cta: proRequests(kind === "CHAT" ? "Rispondi in chat" : "Rispondi"),
    };
  },
  JOB_ISSUE_CLIENT_NUDGE: (payload, ctx) => ({
    kind: "notification",
    subject: "Avete risolto il problema?",
    greeting: ctx.name,
    title: `${pro(ctx)} ti ha risposto`,
    paragraphs: [
      `Sulla segnalazione del lavoro per **${job(ctx)}**, ${pro(ctx)} ti ha risposto in chat.`,
      payload.assisted === true
        ? "Se avete risolto, dicci che è tutto a posto. Se no, il nostro team decide: ti chiediamo conferma sul sito prima di procedere."
        : "Se avete risolto, dicci che è tutto a posto. Se no, la segnalazione si chiude tra voi e potrai lasciare una recensione: ti chiediamo conferma sul sito.",
    ],
    // I pulsanti aprono la conferma sulla scheda, mai l'azione da soli
    // (docs/changelog/2026-12-10-tempi-segnalazioni-migliorie.md).
    cta: { label: "Abbiamo risolto", url: issueOutcomeUrl(payload, "risolto") },
    secondaryLink: { label: "Non abbiamo risolto", url: issueOutcomeUrl(payload, "non-risolto") },
  }),
  JOB_ISSUE_RESOLVED: (payload, ctx) => {
    const client = payload.audience === "CLIENT";
    return {
      kind: "notification",
      subject: "Decisione sulla segnalazione",
      greeting: ctx.name,
      title: "Decisione sulla segnalazione",
      paragraphs: [str(payload.text) ?? `Il nostro team ha deciso sulla segnalazione del lavoro per ${job(ctx)}. ${NOT_BINDING}`],
      cta: client ? clientRequests() : proRequests(),
      // Respinta: come muoversi ancora, fuori dal sito (Luca, 22/12/2026,
      // docs/changelog/2026-12-22-dopo-la-conferma-quattro-migliorie.md).
      ...(client && payload.decision === "REJECTED" ? { secondaryLink: { label: "Cosa puoi fare se non sei d'accordo", url: `${frontendUrl()}/problemi-e-rimborsi#se-non-sei-d-accordo` } } : {}),
    };
  },
  JOB_ISSUE_APPEAL_DECIDED: (payload, ctx) => {
    const client = payload.audience === "CLIENT";
    const accepted = payload.decision === "ACCEPTED";
    const note = str(payload.note);
    return {
      kind: "notification",
      // "Decisione rivista" anche quando restava com'era: alla prova alla cieca
      // sembrava cambiata (docs/changelog/2026-12-17-prova-alla-cieca.md).
      subject: client || accepted ? "Abbiamo cambiato la decisione" : "Abbiamo rivisto la decisione: resta com'era",
      greeting: ctx.name,
      title: client || accepted ? "Decisione cambiata" : "La decisione resta com'era",
      paragraphs: [
        client
          ? `Il professionista ha chiesto di cambiare la decisione sul lavoro per **${job(ctx)}**. Un'altra persona del nostro team gli ha dato ragione: la tua segnalazione ora non è più accolta.`
          : accepted
            ? `Hai chiesto di cambiare la decisione sul lavoro per **${job(ctx)}**: ti abbiamo dato ragione. La segnalazione non è più accolta. ${appealSanctionLine(payload)}`
            : `Abbiamo rivisto la decisione sulla segnalazione per **${job(ctx)}**: resta com'era.`,
        ...(note ? [`**Motivazione:** ${note}`] : []),
        NOT_BINDING,
      ],
      cta: client ? clientRequests() : proRequests(),
    };
  },
  // Avviso con fatti, regola, durata e vie per contestare (DSA art. 17, P2B
  // art. 4: docs/changelog/2026-12-01-avviso-misure-e-ricorso.md).
  JOB_ISSUE_SANCTION: (payload, ctx) => {
    const sanction = (payload.sanction as JobIssueSanction | undefined) ?? "WARNING";
    const until = str(payload.until);
    const count = typeof payload.count === "number" ? payload.count : 1;
    const issueType = str(payload.issueType);
    const notice = jobIssueSanctionNotice({
      sanction,
      count,
      issueType: issueType === "NO_SHOW" || issueType === "BAD_WORK" ? issueType : null,
    });
    return {
      kind: "account",
      tone: "urgent",
      subject: "Una segnalazione accolta ha una conseguenza sul tuo profilo",
      greeting: ctx.name,
      title: "Conseguenza sul tuo profilo",
      paragraphs: [notice.why],
      details: [
        ...(str(payload.bookingId) ? proJobDetails({ ...ctx, when: null }) : []),
        { label: "Conseguenza", value: JOB_ISSUE_SANCTION_LABEL[sanction] },
        ...(until ? [{ label: "Fino al", value: formatDay(until) }] : []),
      ],
      cta: proRequests("Apri il lavoro"),
      after: [...(notice.next ? [notice.next] : []), notice.appeal],
    };
  },

  // Pagamenti online dei lavori (docs/CHANGELOG.md §168).
  JOB_DEPOSIT_PAID: (payload, ctx) => ({
    kind: "notification",
    subject: "Il cliente ha pagato l'acconto",
    greeting: ctx.name,
    title: "Acconto pagato",
    paragraphs: [
      `Il cliente ha pagato online l'acconto per il lavoro **${job(ctx)}**.`,
      PRO_RELEASE_LINE,
      PRO_BANK_LINE,
    ],
    details: proJobDetails(ctx, typeof payload.amountEurCents === "number" ? paidNetDetails("Acconto", payload.amountEurCents) : []),
    cta: proFeeNoticeLink(payload),
    secondaryLink: proRequests("Apri il lavoro"),
    after: [FEE_NOTICE_LINE],
    helpLink: proHowLink(),
  }),
  JOB_BALANCE_PAID: (payload, ctx) => ({
    kind: "notification",
    subject: "Il cliente ha pagato il saldo",
    greeting: ctx.name,
    title: "Saldo pagato",
    paragraphs: [
      `Il cliente ha pagato online il saldo per il lavoro **${job(ctx)}**.`,
      PRO_RELEASE_LINE,
      PRO_BANK_LINE,
    ],
    details: typeof payload.amountEurCents === "number" ? paidNetDetails("Saldo", payload.amountEurCents) : undefined,
    cta: proFeeNoticeLink(payload),
    secondaryLink: proRequests("Apri il lavoro"),
    after: [FEE_NOTICE_LINE],
    helpLink: proHowLink(),
  }),
  JOB_BALANCE_DUE: (payload, ctx) =>
    // Promemoria a metà dei 7 giorni, una volta sola e mai di notte (`remindUnpaidBalances`, Luca 22/12/2026,
    // docs/changelog/2026-12-22-dopo-la-conferma-quattro-migliorie.md).
    payload.reminder === true
      ? {
          kind: "notification",
          subject: "Promemoria: resta da pagare il saldo del lavoro",
          greeting: ctx.name,
          title: "Resta da pagare il saldo",
          paragraphs: [
            `Per il lavoro **${job(ctx)}** con **${pro(ctx)}** restano da pagare **${formatEur(payload.amountEurCents)}**.`,
            "Questo resto non lo prendiamo noi dalla carta: lo paghi tu.",
            paidGoesIfUnpaid(payload),
            `Paghi con il pulsante **Paga il saldo** qui sotto. Se non sei d'accordo con il conto, prima di pagare apri il lavoro e tocca **${CLIENT_TO_DO_WORDS.problem}**.`,
          ],
          details: balanceDueDetails(payload),
          cta: { label: "Paga il saldo", url: clientJobUrl(payload) },
        }
      : typeof payload.autoChargeAt === "string"
      ? {
          kind: "notification",
          // Dopo una segnalazione chiusa: "Il saldo riparte" non diceva né cosa succede né com'è finita la segnalazione
          // (prova alla cieca e Luca, 22/12/2026, docs/changelog/2026-12-22-scritte-pagamenti-ottavo-giro.md).
          subject: payload.afterIssue === true ? "Segnalazione chiusa: prendiamo il resto dalla carta" : "Controlla il prezzo finale del lavoro",
          greeting: ctx.name,
          title: payload.afterIssue === true ? "Prendiamo il resto dalla carta" : "Controlla il prezzo finale",
          paragraphs: [
            ...(payload.afterIssue === true
              ? [
                  issueClosedLine(payload, ctx),
                  `Per questo **${formatAutoChargeDay(payload.autoChargeAt)}** prendiamo il resto dalla carta che hai usato per l'acconto. Se tocchi **${CLIENT_TO_DO_WORDS.allGood}** nella scheda del lavoro, lo prendiamo subito.`,
                ]
              : [
                  `**${pro(ctx)}** ha segnato come terminato il lavoro per **${job(ctx)}**${typeof payload.finalAmountEurCents === "number" ? `, con un prezzo finale di **${formatEur(payload.finalAmountEurCents)}**` : ""}: è dentro il preventivo che hai accettato.`,
                  `Se va bene non devi fare nulla: **${formatAutoChargeDay(payload.autoChargeAt)}** prendiamo il resto dalla carta dell'acconto.${payload.clientConfirmed === true ? "" : ` Se tocchi **${CLIENT_TO_DO_WORDS.allGood}** nella scheda del lavoro, lo prendiamo subito.`}`,
                  `Se non sei d'accordo, prima di quel momento apri il lavoro e scegli "${CLIENT_TO_DO_WORDS.problem}": non prendiamo nulla.`,
                ]),
          ],
          // Dopo una segnalazione il conto intero: senza, "resto 144 €" su "prezzo finale 244 €" lasciava da fare la sottrazione.
          details:
            payload.afterIssue === true && typeof payload.paidEurCents === "number"
              ? balanceDueDetails(payload)?.map((row) => (row.label === "Saldo da pagare" ? { ...row, label: "Resto da pagare con la carta" } : row))
              : typeof payload.amountEurCents === "number"
                ? [{ label: "Resto da pagare con la carta", value: formatEur(payload.amountEurCents) }]
                : undefined,
          cta: { label: "Controlla il lavoro", url: `${frontendUrl()}/le-mie-richieste` },
          helpLink: clientHowLink(),
        }
      : {
    kind: "notification",
    // Sopra il preventivo o con voci nuove "Paga il saldo" sembrava un ordine anche per chi non è d'accordo:
    // titolo "Controlla il conto finale" (prova alla cieca e Luca, 22/12/2026,
    // docs/changelog/2026-12-22-scritte-pagamenti-settimo-giro.md).
    // Dopo una segnalazione chiusa, con il prezzo sopra il massimo o con voci nuove: il resto non lo prendiamo da soli,
    // lo paga il cliente (Luca, 22/12/2026, docs/changelog/2026-12-22-scritte-pagamenti-nono-giro.md).
    subject: payload.afterIssue === true ? "Segnalazione chiusa: il resto rimane da pagare" : balanceNeedsCheck(payload) ? "Controlla il conto finale del lavoro" : "Paga il saldo del lavoro",
    greeting: ctx.name,
    title: payload.afterIssue === true ? "Il resto rimane da pagare" : balanceNeedsCheck(payload) ? "Controlla il conto finale" : "Paga il saldo",
    paragraphs:
      payload.afterIssue === true
        ? [issueClosedLine(payload, ctx), balanceLeftAfterIssue(payload), paidGoesIfUnpaid(payload)]
        : [`**${pro(ctx)}** ha segnato come terminato il lavoro per **${job(ctx)}**.`, ...balanceDueReason(payload)],
    details: balanceDueDetails(payload),
    helpLink: clientHowLink(),
    // Apre il lavoro, non l'elenco: lì ci sono sia il pagamento sia "Segnala un problema". Con il prezzo sopra il
    // preventivo o con voci nuove il pulsante si chiama "Apri il lavoro": "Paga il saldo" come unica strada anche
    // per segnalare faceva paura (prova alla cieca e Luca, 21/12/2026).
    cta: { label: balanceNeedsCheck(payload) && payload.afterIssue !== true ? "Apri il lavoro" : "Paga il saldo", url: clientJobUrl(payload) },
        },
  // Al cliente: acconto o saldo pagato online, con il riepilogo
  // (docs/changelog/2026-11-03-conferme-pagamento-e-abbonamento.md).
  JOB_PAYMENT_CONFIRMED: (payload, ctx) => {
    const balance = payload.part === "balance";
    const amount = formatEur(payload.amountEurCents);
    return {
      kind: "notification",
      subject: `Pagamento confermato: ${balance ? "saldo" : "acconto"}${amount ? ` di ${amount}` : ""}`,
      greeting: ctx.name,
      title: "Pagamento confermato",
      paragraphs: [
        `Abbiamo ricevuto il tuo pagamento${amount ? ` di **${amount}**` : ""} per ${balance ? "il saldo" : "l'acconto"} del lavoro con **${pro(ctx)}**.`,
      ],
      detailsTitle: "Il tuo pagamento",
      details: paymentDetails(payload, ctx, balance ? "Saldo pagato" : "Acconto pagato"),
      cta: { label: "Apri il lavoro", url: clientJobUrl(payload) },
      after: [
        `Il professionista li riceve quando confermi che il lavoro è terminato, o ${ONLINE_RELEASE_DAYS} giorni dopo che l'ha segnato come terminato, se non segnali problemi.`,
        NOT_A_RECEIPT,
      ],
      helpLink: clientHowLink(),
    };
  },
  // Saldo addebitato da solo sulla carta dell'acconto (§267).
  JOB_BALANCE_AUTO_CHARGED: (payload, ctx) => ({
    kind: "notification",
    subject: `Saldo del lavoro pagato${formatEur(payload.amountEurCents) ? `: ${formatEur(payload.amountEurCents)}` : ""}`,
    greeting: ctx.name,
    title: "Saldo pagato",
    paragraphs: [
      `**${pro(ctx)}** ha segnato come terminato il lavoro per **${job(ctx)}**: abbiamo preso il saldo dalla carta dell'acconto, come previsto dal preventivo che hai accettato.`,
      // La data, come nell'email del conto finale: "7 giorni dopo che l'ha segnato" lasciava da indovinare il giorno
      // (prova alla cieca e Luca, 22/12/2026, docs/changelog/2026-12-22-scritte-pagamenti-ottavo-giro.md).
      // Una riga per caso, come nell'email del conto finale: in un paragrafo solo erano 44 parole
      // (scelta 106 di Luca del 22/12/2026, docs/changelog/2026-12-22-scritte-pagamenti-meno-parole.md).
      ...(str(payload.releaseDueAt)
        ? [
            `Se è tutto a posto tocca **${CLIENT_TO_DO_WORDS.allGood}** e confermi sul sito: leggere questa email non basta.`,
            `Se qualcosa non va tocca **${CLIENT_TO_DO_WORDS.problem}** entro **${formatDayTime(str(payload.releaseDueAt)!)}**.`,
            "Se non fai nulla, quel giorno i soldi passano al professionista.",
          ]
        : [`${ONLINE_RELEASE_RULE} Se qualcosa non va, prima di confermare apri il lavoro e scegli "${CLIENT_TO_DO_WORDS.problem}".`]),
    ],
    detailsTitle: "Il tuo pagamento",
    details: paymentDetails(payload, ctx, "Saldo pagato"),
    cta: toDoLink(payload, "CONFIRM_DONE", "complete", CLIENT_TO_DO_WORDS.allGood),
    // Il secondo pulsante, come in "Com'è andata?": senza, per segnalare c'era solo il pulsante di conferma
    // (prova alla cieca e Luca, 22/12/2026, docs/changelog/2026-12-22-scritte-pagamenti-nono-giro.md).
    // Solo finché il cliente può ancora segnalare (stessa condizione della data).
    ...(str(payload.releaseDueAt) ? { secondaryLink: toDoLink(payload, "CONFIRM_DONE", "complete", CLIENT_TO_DO_WORDS.problem, true) } : {}),
    after: [NOT_A_RECEIPT],
    helpLink: clientHowLink(),
  }),
  JOB_BALANCE_UNPAID: (_payload, ctx) => ({
    kind: "notification",
    tone: "urgent",
    subject: "Il saldo di un lavoro non risulta pagato",
    greeting: ctx.name,
    title: "Saldo non pagato",
    paragraphs: [
      `Il saldo del lavoro per **${job(ctx)}** con ${pro(ctx)} non risulta ancora pagato.`,
      "Puoi pagarlo ora dalla richiesta. Se c'è un problema, scrivici: ti aiutiamo a sistemarlo.",
    ],
    cta: { label: "Paga il saldo", url: `${frontendUrl()}/le-mie-richieste` },
  }),
  // Soldi sbloccati sul conto Stripe del professionista (§249): parte il bonifico.
  JOB_PAYOUT_SENT: (payload, ctx) => ({
    kind: "notification",
    subject: `Pagamento sbloccato: ${formatEur(payload.amountEurCents) || "un bonifico"} in arrivo`,
    greeting: ctx.name,
    title: "Pagamento sbloccato",
    paragraphs: [
      `Abbiamo sbloccato il pagamento del lavoro per **${job(ctx)}**. La nostra trattenuta è già tolta dal bonifico: non devi pagare altro. La trovi, già pagata, nella fattura del mese.`,
      ...(typeof payload.debtRecoveredEurCents === "number" && payload.debtRecoveredEurCents > 0
        ? [`Abbiamo trattenuto ${formatEur(payload.debtRecoveredEurCents)} che dovevi restituire per un lavoro precedente.`]
        : []),
      `Il bonifico arriva in banca in ${PAYOUT_BANK_DAYS}.`,
    ],
    detailsTitle: "Il conto",
    details: payoutDetails(payload),
    cta: proRequests("Apri il lavoro"),
  }),
  JOB_PAYOUT_FAILED: (payload, ctx) => ({
    kind: "notification",
    tone: "urgent",
    subject: "Il bonifico verso la tua banca non è riuscito",
    greeting: ctx.name,
    title: "Bonifico non riuscito",
    paragraphs: [
      `Il bonifico${typeof payload.amountEurCents === "number" ? ` di ${formatEur(payload.amountEurCents)}` : ""} per il lavoro **${job(ctx)}** non è arrivato alla tua banca. I soldi sono al sicuro sul tuo conto Stripe.`,
      "Controlla il conto bancario: il bonifico riparte da solo.",
    ],
    cta: { label: "Controlla i dati bancari", url: `${frontendUrl()}/dashboard/fiscale/pagamenti` },
  }),
  JOB_PAYOUT_ACCOUNT_NEEDED: (_payload, ctx) => ({
    kind: "notification",
    tone: "urgent",
    subject: "Attiva i pagamenti per ricevere i tuoi soldi",
    greeting: ctx.name,
    title: "Hai un pagamento da ricevere",
    paragraphs: [
      `Hai un pagamento online da ricevere per il lavoro **${job(ctx)}**, ma non hai ancora attivato i pagamenti.`,
      "Attivali in Fisco e pagamenti, scheda Pagamenti online: bastano pochi minuti e poi l'accredito parte da solo.",
    ],
    cta: { label: "Attiva i pagamenti", url: `${frontendUrl()}/dashboard/fiscale/pagamenti` },
  }),
  // Solo una parte ha chiuso il lavoro (docs/CHANGELOG.md §190).
  JOB_CONFIRM_REMINDER: (payload, ctx) => {
    const deadline = str(payload.deadline);
    return {
      kind: "notification",
      subject: `${CLIENT_TO_DO_WORDS.question} Conferma che il lavoro con ${pro(ctx)} è terminato`,
      greeting: ctx.name,
      title: CLIENT_TO_DO_WORDS.question,
      paragraphs: [
        `**${pro(ctx)}** ha segnato come terminato il lavoro per **${job(ctx)}**.`,
        `Se è tutto a posto tocca **${CLIENT_TO_DO_WORDS.allGood}**, se qualcosa non va tocca **${CLIENT_TO_DO_WORDS.problem}**${deadline ? ` **entro ${formatDeadline(deadline)}**` : ""}. Dopo quella data il lavoro sarà considerato terminato e non potrai più segnalare problemi.`,
      ],
      cta: toDoLink(payload, "CONFIRM_DONE", "complete", CLIENT_TO_DO_WORDS.allGood),
      secondaryLink: toDoLink(payload, "CONFIRM_DONE", "complete", CLIENT_TO_DO_WORDS.problem, true),
    };
  },
  // Proposta di un'altra data ancora senza risposta a poche ore
  // dall'appuntamento: a tutti e due, vale l'orario di adesso
  // (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md).
  BOOKING_DATE_CHANGE_UNANSWERED: (payload, ctx) => {
    const now = slotText(payload.from) ?? "quello già fissato";
    const forClient = payload.audience === "client";
    const byProfessional = payload.proposedBy === "PROFESSIONAL";
    const toAnswer = forClient === byProfessional;
    const paragraphs = forClient
      ? byProfessional
        ? [
            `**${pro(ctx)}** ti ha proposto un'altra data per **${job(ctx)}** e aspetta ancora la tua risposta.`,
            `Se non rispondi resta l'appuntamento di adesso: **${now}**.`,
            ...(payload.clientCancelsFree === true ? [rescheduleFreeCancelText("client", payload.onlineDeposit === true, typeof payload.noticeHours === "number" ? payload.noticeHours : null, typeof payload.depositPaidEurCents === "number" ? payload.depositPaidEurCents : null)] : []),
          ]
        : [
            `**${pro(ctx)}** non ha ancora risposto alla data che hai proposto per **${job(ctx)}**.`,
            `Per ora resta l'appuntamento di adesso: **${now}**. Se non puoi esserci, scrivigli in chat.`,
          ]
      : byProfessional
        ? [
            `Il cliente non ha ancora risposto alla data che hai proposto per **${job(ctx)}**.`,
            `Resta l'appuntamento di adesso: **${now}**. Se non riesci a venire, annullalo dalla richiesta: il cliente riavrà l'acconto.`,
          ]
        : [
            `Il cliente ti ha chiesto un'altra data per **${job(ctx)}** e aspetta ancora la tua risposta.`,
            `Ha detto che all'appuntamento di adesso (**${now}**) non può esserci: rispondi alla proposta o scrivigli in chat.`,
          ];
    return {
      kind: "notification",
      tone: "urgent",
      subject: toAnswer ? "Rispondi alla nuova data: l'appuntamento è tra poco" : "Nessuna risposta sulla nuova data: vale l'appuntamento di adesso",
      greeting: ctx.name,
      title: toAnswer ? "Manca poco all'appuntamento" : "Vale l'appuntamento di adesso",
      paragraphs,
      details: changeDetails(ctx, payload, "Appuntamento di adesso", "Data proposta", forClient),
      cta: forClient ? (toAnswer ? toDoLink(payload, "DATE_CHANGE", "open", CLIENT_TO_DO_WORDS.answer) : clientRequests()) : proRequests(),
    };
  },
  // "Lavoro terminato" del professionista prima del giorno fissato
  // (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md).
  JOB_EARLY_DONE_ASKED: (payload, ctx) => ({
    kind: "notification",
    subject: payload.reminder === true ? `${pro(ctx)} aspetta la tua conferma: il lavoro è già finito?` : `${pro(ctx)} dice che il lavoro è già finito`,
    greeting: ctx.name,
    title: "Il lavoro è già finito?",
    paragraphs: [
      `**${pro(ctx)}** dice di aver già finito il lavoro per **${job(ctx)}**${str(payload.scheduledAt) ? `, fissato per ${new Date(str(payload.scheduledAt) ?? "").toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}` : ""}.`,
      `Se è così, tocca **${CLIENT_TO_DO_WORDS.earlyDone}**: poi il professionista scrive l'importo finale e puoi lasciare una recensione. Se non è ancora finito, non fare niente: l'appuntamento resta com'è.`,
    ],
    cta: toDoLink(payload, "EARLY_DONE", "complete", CLIENT_TO_DO_WORDS.earlyDone),
  }),
  JOB_AUTO_CONFIRMED: (_payload, ctx) => ({
    kind: "notification",
    subject: "Il lavoro è stato considerato terminato",
    greeting: ctx.name,
    title: "Lavoro terminato",
    paragraphs: [
      `Non ci hai confermato né segnalato problemi sul lavoro per **${job(ctx)}** entro ${BAD_WORK_REPORT_DAYS} giorni: lo consideriamo terminato.`,
      "Puoi ancora lasciare una recensione al professionista.",
    ],
    cta: { label: "Lascia una recensione", url: `${frontendUrl()}/le-mie-richieste` },
  }),
  // Un solo promemoria, uguale per tutti, a chi ha confermato il lavoro senza
  // recensire (docs/changelog/2026-11-09-passaparola.md): mai premi, mai
  // "lascia 5 stelle" (regole di Google e Trustpilot, skill referrals).
  REVIEW_REMINDER: (payload, ctx) => ({
    kind: "notification",
    subject: ctx.businessName ? `Com'è andata con ${ctx.businessName}?` : "Com'è andato il lavoro?",
    greeting: ctx.name,
    title: CLIENT_TO_DO_WORDS.question,
    paragraphs: [
      `Qualche giorno fa hai confermato il lavoro per **${job(ctx)}** con **${pro(ctx)}**.`,
      "Se vuoi, racconta com'è andata: bastano un voto e due righe, positive o negative. Aiuta gli altri clienti a scegliere. Non te lo chiederemo di nuovo.",
    ],
    cta: toDoLink(payload, "REVIEW", "review", CLIENT_TO_DO_WORDS.review),
  }),
  JOB_CLOSE_REMINDER: (payload, ctx) => ({
    kind: "notification",
    subject: "Il cliente ha confermato il lavoro terminato",
    greeting: ctx.name,
    title: "Segna il lavoro come terminato",
    paragraphs: [
      `Il cliente ha confermato che il lavoro per **${job(ctx)}** è terminato.`,
      `Segnalalo anche tu con l'importo finale${str(payload.deadline) ? ` **entro ${formatDeadline(str(payload.deadline))}**` : ""}.`,
    ],
    cta: proRequests("Segna il lavoro come terminato"),
  }),
  // La mattina dopo un lavoro che nessuno ha chiuso: uno solo (docs/changelog/2026-11-18-oggi-ti-stanno-aspettando.md).
  JOB_TO_CLOSE: (_payload, ctx) => ({
    kind: "notification",
    subject: "Com'è andato il lavoro? Segnalo come terminato",
    greeting: ctx.name,
    title: "Segna il lavoro come terminato",
    paragraphs: [
      `Il lavoro per **${job(ctx)}** era fissato nei giorni scorsi e risulta ancora aperto.`,
      "Segnalo come terminato con l'importo finale: così il cliente può confermarlo e lasciarti una recensione.",
    ],
    cta: proRequests("Segna il lavoro come terminato"),
  }),
  JOB_CLOSE_EXPIRED: (_payload, ctx) => ({
    kind: "notification",
    tone: "urgent",
    subject: "Non hai segnato il lavoro come terminato",
    greeting: ctx.name,
    title: "Termine scaduto",
    paragraphs: [
      `Non hai segnato come terminato il lavoro per **${job(ctx)}** entro ${BAD_WORK_REPORT_DAYS} giorni dalla conferma del cliente.`,
      "Puoi ancora segnare il lavoro come terminato con l'importo finale.",
    ],
    cta: proRequests("Apri il lavoro"),
  }),
  ADMIN_JOB_NOT_CLOSED: () => ({
    kind: "notification",
    tone: "urgent",
    subject: "Lavoro pagato online non chiuso dal professionista",
    title: "Lavoro non chiuso",
    paragraphs: [`Il cliente ha confermato un lavoro pagato online, ma il professionista non l'ha chiuso entro ${BAD_WORK_REPORT_DAYS} giorni: i soldi sono ancora bloccati.`],
    cta: { label: "Apri l'area admin", url: `${frontendUrl()}/admin` },
  }),
  JOB_STRIPE_DISPUTE: (payload, ctx) => {
    const closed = !!payload.status && ["won", "lost", "warning_closed", "prevented"].includes(String(payload.status));
    // Commissione di Stripe, sempre a suo carico (docs/changelog/2026-11-03-commissione-contestazioni.md).
    const fee = typeof payload.feeEurCents === "number" && payload.feeEurCents > 0 ? formatEur(payload.feeEurCents) : "";
    return {
      kind: "notification",
      tone: "urgent",
      subject: closed ? "Contestazione in banca chiusa" : "Un cliente ha contestato un pagamento in banca",
      greeting: ctx.name,
      title: "Contestazione in banca",
      paragraphs: [
        `Il cliente del lavoro **${job(ctx)}** ha contestato un pagamento online presso la sua banca.`,
        "Decide la banca: finché la contestazione è aperta la cifra contestata resta sospesa. Il nostro team risponde con le prove (preventivo accettato, chat, foto).",
        "Aiutaci a vincerla: nella scheda del lavoro, sotto il pagamento, scrivi come è andato e aggiungi le foto che hai. Le mandiamo noi alla banca.",
        "Se la banca dà ragione a te la cifra torna sul tuo conto; se dà ragione al cliente resta a lui.",
        ...(closed
          ? []
          : [
              fee
                ? `Stripe trattiene anche ${fee} di commissione per la contestazione: non torna, nemmeno se la banca ti dà ragione.`
                : "Stripe trattiene anche la sua commissione per la contestazione, con l'importo del suo listino: non torna, nemmeno se la banca ti dà ragione.",
            ]),
      ],
      cta: proRequests("Apri il lavoro"),
    };
  },
  // Promemoria 5 giorni prima della scadenza delle prove (docs/changelog/2026-10-28-stripe-prova.md).
  JOB_STRIPE_DISPUTE_NOTE_DUE: (payload, ctx) => {
    const dueBy = str(payload.dueBy);
    const day = dueBy ? new Date(dueBy).toLocaleDateString("it-IT", { day: "numeric", month: "long", timeZone: "Europe/Rome" }) : null;
    return {
      kind: "notification",
      tone: "urgent",
      subject: "Contestazione in banca: scrivi come è andato il lavoro",
      greeting: ctx.name,
      title: "La tua spiegazione per la banca",
      paragraphs: [
        `Il cliente del lavoro **${job(ctx)}** ha contestato un pagamento in banca e mandiamo le prove${day ? ` entro il ${day}` : " tra pochi giorni"}.`,
        "Nella scheda del lavoro, sotto il pagamento, scrivi come è andato e aggiungi le foto che hai: aiutano a vincere la contestazione.",
      ],
      cta: proRequests("Scrivi la spiegazione"),
    };
  },
  // Cifra da restituire (§267): rimborso o contestazione persa quando i soldi non erano più sul conto.
  JOB_PAYMENT_DEBT: (payload, ctx) => ({
    kind: "notification",
    subject: "Un importo da restituire su un lavoro",
    greeting: ctx.name,
    title: "Importo da restituire",
    paragraphs: [
      `Per il lavoro **${job(ctx)}** devi restituire ${formatEur(payload.amountEurCents) || "un importo"} (rimborso al cliente o contestazione in banca).`,
      "Lo tratteniamo dai tuoi prossimi pagamenti online, prima del bonifico. Non devi fare nulla.",
    ],
    cta: proRequests("Apri il lavoro"),
  }),
  // Rimborso in attesa di fondi sul conto Stripe del professionista (§269).
  JOB_REFUND_PENDING: (payload, ctx) => ({
    kind: "notification",
    subject: "Il tuo rimborso è in arrivo",
    greeting: ctx.name,
    title: "Rimborso in arrivo",
    paragraphs: [
      payload.duplicate === true
        ? `Per **${job(ctx)}** avevi pagato due volte: il rimborso del secondo pagamento è chiesto, ma serve qualche giorno in più per completarlo.`
        : `Il rimborso per **${job(ctx)}** è stato chiesto, ma serve qualche giorno in più per completarlo.`,
      "Non devi fare nulla: ti scriviamo appena parte verso la tua carta.",
    ],
    details: typeof payload.amountEurCents === "number" ? [{ label: "Rimborso", value: formatEur(payload.amountEurCents) }] : undefined,
    cta: clientRequests(),
  }),
  // "Completato" e poi "è partito": alla prova alla cieca non si capiva se i soldi
  // erano già sulla carta (docs/changelog/2026-12-17-prova-alla-cieca.md).
  JOB_REFUND_COMPLETED: (payload, ctx) => ({
    kind: "notification",
    subject: "Rimborso partito",
    greeting: ctx.name,
    title: "Rimborso partito",
    paragraphs: [
      payload.duplicate === true
        ? `Per **${job(ctx)}** avevi pagato due volte: il secondo pagamento ti è già stato rimborsato. Lo rivedi sulla carta ${REFUND_CARD_WHEN}.`
        : `Il rimborso per **${job(ctx)}** è partito: lo rivedi sulla carta ${REFUND_CARD_WHEN}.`,
    ],
    details: typeof payload.amountEurCents === "number" ? [{ label: "Rimborso", value: formatEur(payload.amountEurCents) }] : undefined,
    cta: clientRequests(),
  }),
  JOB_REFUND_REJECTED: (payload, ctx) => ({
    kind: "notification",
    subject: "Richiesta di rimborso non accolta",
    greeting: ctx.name,
    title: "Rimborso non accolto",
    paragraphs: [
      `Abbiamo letto la tua richiesta di rimborso per **${job(ctx)}** e non possiamo accoglierla.`,
      typeof payload.note === "string" && payload.note ? `Il motivo: ${payload.note}` : "",
      "Se non sei d'accordo, rispondi a questa email: la guardiamo di nuovo.",
    ].filter(Boolean),
    details: typeof payload.amountEurCents === "number" ? [{ label: "Rimborso chiesto", value: formatEur(payload.amountEurCents) }] : undefined,
    cta: payload.audience === "PROFESSIONAL" ? proRequests("Apri il lavoro") : clientRequests(),
  }),
  JOB_REFUND_WAITING_FUNDS: (payload, ctx) => ({
    kind: "notification",
    subject: "Un rimborso aspetta fondi sul tuo conto Stripe",
    greeting: ctx.name,
    title: "Rimborso in attesa",
    paragraphs: [
      `Il rimborso al cliente per **${job(ctx)}** aspetta fondi sul tuo conto Stripe: il saldo disponibile non basta.`,
      "Parte da solo appena arrivano i prossimi pagamenti. Non devi fare nulla.",
    ],
    details: typeof payload.amountEurCents === "number" ? [{ label: "Rimborso", value: formatEur(payload.amountEurCents) }] : undefined,
    cta: proRequests("Apri il lavoro"),
  }),
  ADMIN_JOB_REFUND_FAILED: (payload) => ({
    kind: "notification",
    tone: "urgent",
    subject: "Rimborso al cliente non riuscito",
    title: "Rimborso non riuscito",
    paragraphs: [
      `Un rimborso di ${formatEur(payload.amountEurCents) || "un importo"} rimasto in attesa sul conto del professionista non è riuscito.`,
      "Controllalo dalla Dashboard Stripe e decidi come rimborsare il cliente.",
    ],
    cta: { label: "Apri l'area admin", url: `${frontendUrl()}/admin/pagamenti` },
  }),
  ADMIN_JOB_REFUND_OUTSIDE: (payload) => ({
    kind: "notification",
    tone: "urgent",
    subject: "Lavoro rimborsato fuori dal sito",
    title: "Rimborso fatto da Stripe",
    paragraphs: [
      `Su Stripe è partito un rimborso di ${formatEur(payload.amountEurCents) || "un importo"} che il sito non aveva chiesto, per esempio dalla Dashboard Stripe.`,
      payload.afterRelease
        ? "I soldi erano già stati sbloccati al professionista: controlla il suo saldo e se serve una cifra da recuperare."
        : "L'abbiamo registrato sul lavoro: quella cifra non arriverà al professionista.",
    ],
    cta: { label: "Apri l'area admin", url: `${frontendUrl()}/admin/pagamenti` },
  }),
  // Richiesta di recesso da approvare (docs/changelog/2026-11-26-recesso-abbonamento.md).
  ADMIN_SUBSCRIPTION_WITHDRAWAL: (payload) => ({
    kind: "notification",
    subject: payload.refundBy ? "Rimborso di un recesso da approvare" : "Recesso dall'abbonamento",
    title: "Rimborso del recesso da approvare",
    paragraphs: [
      `${str(payload.businessName) ?? "Un professionista"} ha receduto dall'abbonamento entro 14 giorni: l'abbonamento è già chiuso.`,
      `${typeof payload.refundEurCents === "number" ? `Rimborso calcolato: **${formatEur(payload.refundEurCents)}**. ` : ""}Approva il rimborso in Pagamenti${str(payload.refundBy) ? ` entro il ${formatLongDate(String(payload.refundBy))}` : ""}: la legge dà 14 giorni dal recesso.`,
    ],
    cta: { label: "Apri Pagamenti", url: `${frontendUrl()}/admin/pagamenti` },
  }),
  // Secondo abbonamento dello stesso professionista (due schede): annullato, addebito da rimborsare (E3-01).
  ADMIN_SUBSCRIPTION_DUPLICATE: (payload) => ({
    kind: "notification",
    tone: "urgent",
    subject: "Abbonamento pagato due volte",
    title: payload.refunded ? "Abbonamento doppio rimborsato" : "Abbonamento doppio da rimborsare",
    paragraphs: payload.refunded
      ? [
          `Un professionista ha attivato l'abbonamento due volte. Il secondo l'abbiamo annullato e i ${formatEur(payload.amountEurCents) || "soldi"} pagati sono già stati rimborsati.`,
          "Controlla in Finanza che la nota di credito della fattura dell'abbonamento ci sia.",
        ]
      : [
          `Un professionista ha attivato l'abbonamento due volte. Il secondo l'abbiamo già annullato, ma ha pagato ${formatEur(payload.amountEurCents) || "un importo"} e il rimborso automatico non è partito.`,
          "Rimborsalo dalla Dashboard di Stripe: la nota di credito della fattura dell'abbonamento nasce dal rimborso.",
        ],
    details: [...(typeof payload.stripeSubscriptionId === "string" ? [{ label: "Abbonamento", value: payload.stripeSubscriptionId }] : [])],
    cta: { label: "Apri Finanza", url: `${frontendUrl()}/admin/finanza` },
  }),
  ADMIN_STRIPE_UNKNOWN_PAYMENT: (payload) => ({
    kind: "notification",
    tone: "urgent",
    subject: "Pagamento per un preventivo sconosciuto",
    title: "Pagamento da controllare",
    paragraphs: [
      `Su Stripe è arrivato un acconto di ${formatEur(payload.amountEurCents) || "un importo"} per un preventivo che il sito non conosce. Non l'abbiamo rimborsato: potrebbe essere di un altro ambiente collegato allo stesso Stripe.`,
      "Controllalo dalla Dashboard Stripe e, se è di un cliente vero, rimborsalo da lì.",
    ],
    details: [
      ...(typeof payload.paymentIntentId === "string" ? [{ label: "Pagamento", value: payload.paymentIntentId }] : []),
      ...(typeof payload.stripeAccount === "string" ? [{ label: "Conto", value: payload.stripeAccount }] : []),
    ],
    cta: { label: "Apri l'area admin", url: `${frontendUrl()}/admin/pagamenti` },
  }),
  ADMIN_STRIPE_ACCOUNT_UNREADABLE: (payload) => ({
    kind: "notification",
    tone: "urgent",
    subject: "Stato di un conto Stripe non leggibile",
    title: "Conto Stripe non leggibile",
    paragraphs: [
      `Il sito non riesce a leggere su Stripe lo stato del conto di ${typeof payload.businessName === "string" && payload.businessName ? payload.businessName : "un professionista"}${typeof payload.stripeAccountId === "string" ? ` (${payload.stripeAccountId})` : ""}: finché non si risolve, i suoi pagamenti online possono risultare spenti anche se su Stripe sono attivi.`,
      typeof payload.error === "string" && payload.error ? `Risposta di Stripe: ${payload.error}` : "Controlla l'errore in Sentry.",
    ],
    cta: { label: "Apri l'area admin", url: `${frontendUrl()}/admin/pagamenti` },
  }),
  // Segnalazione da decidere o ricorso: i Termini promettono una decisione entro 2 giorni lavorativi.
  ADMIN_JOB_ISSUE_TO_REVIEW: (payload) =>
    payload.stage === "DUE_SOON"
      ? adminIssueDueSoon("una segnalazione", "Ai clienti diciamo che decidiamo entro 2 giorni lavorativi.", payload)
      : payload.stage === "SANCTION"
      ? {
          kind: "notification",
          tone: "urgent",
          subject: "Conseguenza da confermare",
          title: "Conseguenza da confermare",
          paragraphs: [
            "Un professionista non ha risposto in tempo e la segnalazione del cliente è stata accolta da sola.",
            "Decidi tu se applicare la conseguenza prevista dai Termini. Finché non decidi, il suo profilo resta com'è.",
          ],
          cta: { label: "Apri Problemi segnalati", url: `${frontendUrl()}/admin/problemi?vista=sanctions` },
        }
      : {
    kind: "notification",
    tone: "urgent",
    subject: payload.stage === "VERSION" ? "Segnalazione da decidere" : "Segnalazione passata al nostro team",
    title: payload.stage === "VERSION" ? "Segnalazione da decidere" : "Segnalazione al nostro team",
    paragraphs: [
      payload.stage === "VERSION"
        ? "Il professionista ha mandato la sua versione: la segnalazione è pronta per la decisione."
        : "Una segnalazione su un lavoro è passata al nostro team. Il professionista ha 72 ore per mandare la sua versione, poi si decide.",
      "Ai clienti diciamo che decidiamo entro 2 giorni lavorativi.",
    ],
    cta: { label: "Apri Problemi segnalati", url: `${frontendUrl()}/admin/problemi` },
  },
  ADMIN_JOB_ISSUE_APPEAL: (payload) =>
    payload.stage === "DUE_SOON"
      ? adminIssueDueSoon("un ricorso", "Al professionista diciamo che il ricorso si decide entro 5 giorni lavorativi.", payload)
      : {
    kind: "notification",
    tone: "urgent",
    subject: "Ricorso su una segnalazione",
    title: "Ricorso da decidere",
    paragraphs: ["Un professionista ha fatto ricorso su una segnalazione accolta. Se c'è un altro admin, lo decide lui."],
    cta: { label: "Apri Problemi segnalati", url: `${frontendUrl()}/admin/problemi` },
  },
  ADMIN_STRIPE_DISPUTE: (payload) => ({
    kind: "notification",
    tone: "urgent",
    subject: "Contestazione in banca su un pagamento",
    title: "Contestazione in banca",
    paragraphs: [
      `Stato della contestazione: ${DISPUTE_STATUS_LABEL[str(payload.status) ?? ""] ?? "aperta"}. Se serve una risposta, rileggi e manda le prove da Admin → Pagamenti prima della scadenza.`,
      payload.alreadyReleased
        ? "I soldi erano già passati al professionista: quello che non si riprende dal suo conto si trattiene dai suoi prossimi pagamenti."
        : "Se riguarda un lavoro, la cifra si riprende subito dai soldi bloccati del professionista e l'accredito resta sospeso finché la banca non decide.", // glossario: ok (email solo agli admin)
    ],
    cta: { label: "Apri l'area admin", url: `${frontendUrl()}/admin/pagamenti` },
  }),
  // Prove non ancora mandate a 3 giorni dalla scadenza (docs/changelog/2026-10-28-stripe-prova.md).
  ADMIN_STRIPE_DISPUTE_DUE: (payload) => {
    const dueBy = str(payload.dueBy);
    const day = dueBy ? new Date(dueBy).toLocaleDateString("it-IT", { day: "numeric", month: "long", timeZone: "Europe/Rome" }) : null;
    return {
      kind: "notification",
      tone: "urgent",
      subject: "Contestazione in banca: prove da mandare",
      title: "Prove da mandare alla banca",
      paragraphs: [
        `Le prove di una contestazione in banca non sono ancora partite${day ? ` e la scadenza è il ${day}` : " e la scadenza è vicina"}. Senza prove la banca dà ragione al cliente.`,
        payload.professionalNote ? "Il professionista ha già scritto la sua spiegazione: la trovi nelle prove da rileggere." : "Il professionista non ha ancora scritto la sua spiegazione: puoi mandare le prove anche senza.",
      ],
      cta: { label: "Apri le contestazioni", url: `${frontendUrl()}/admin/pagamenti` },
    };
  },
  ADMIN_JOB_PAYMENT_LONG_HOLD: (payload) => ({
    kind: "notification",
    tone: "urgent",
    subject: "Pagamento online bloccato da quasi 90 giorni",
    title: "Pagamento bloccato da troppo tempo", // glossario: ok (email solo agli admin)
    paragraphs: [
      `Un pagamento online è bloccato da ${typeof payload.days === "number" ? payload.days : ONLINE_LONG_HOLD_ALERT_DAYS} giorni. Dopo ${ONLINE_MAX_HOLD_DAYS} giorni Stripe lo manda comunque in banca al professionista.`,
      "Decidi prima se sbloccarlo o rimborsare il cliente.",
    ],
    cta: { label: "Apri l'area admin", url: `${frontendUrl()}/admin/pagamenti` },
  }),
  ADMIN_DAC7_NEEDS_CORRECTION: (payload) => ({
    kind: "notification",
    tone: "urgent",
    subject: `DAC7 ${typeof payload.year === "number" ? payload.year : ""}: importi cambiati dopo l'invio`,
    title: "DAC7 da correggere",
    paragraphs: ["Dopo l'invio all'Agenzia delle Entrate alcuni importi sono cambiati (rimborso o lavoro riaperto). Usa \"Correggi\" sull'anno, poi esporta e invia la correzione."],
    cta: { label: "Apri Finanza e DAC7", url: `${frontendUrl()}/admin/finanza` },
  }),
  // Promemoria di gennaio (docs/changelog/2026-11-02-admin-protezioni.md).
  ADMIN_DAC7_DUE: (payload) => {
    const year = typeof payload.year === "number" ? payload.year : "";
    const days = typeof payload.daysLeft === "number" ? payload.daysLeft : null;
    return {
      kind: "notification",
      tone: "urgent",
      subject: `DAC7 ${year}: comunicazione da inviare entro il 31 gennaio`,
      title: "DAC7 da inviare",
      paragraphs: [
        `La comunicazione DAC7 del ${year} all'Agenzia delle Entrate non risulta ancora inviata${days !== null ? `: mancano ${days} giorni` : ""}.`,
        "Esporta l'anno da Finanza → DAC7, invialo e poi usa \"Segna come inviato\": parte anche l'avviso ai professionisti, che va mandato entro la stessa data.",
      ],
      cta: { label: "Apri DAC7", url: `${frontendUrl()}/admin/finanza/dac7` },
    };
  },
  ADMIN_URGENCY_ALERT: (payload) => ({
    kind: "notification",
    tone: "urgent",
    subject: "Richieste urgenti da controllare",
    title: "Richieste urgenti fuori soglia",
    paragraphs: [
      ...(Array.isArray(payload.alerts) ? payload.alerts.filter((a): a is string => typeof a === "string") : []),
      "Numeri degli ultimi 7 giorni, nella Home dell'area admin.",
    ],
    cta: { label: "Apri l'area admin", url: `${frontendUrl()}/admin` },
  }),
  ADMIN_SEARCH_DEMAND_ALERT: (payload) => ({
    kind: "notification",
    subject: "Dove cercano e non trovano professionisti",
    title: "Ricerche senza professionisti vicino",
    paragraphs: [
      `Negli ultimi ${SEARCH_DEMAND_ALERT_DAYS} giorni queste ricerche non hanno trovato nessun professionista che lavori fin lì:`,
      ...(Array.isArray(payload.zones)
        ? payload.zones.flatMap((zone) => {
            if (!zone || typeof zone !== "object") return [];
            const z = zone as Record<string, unknown>;
            if (typeof z.categoryLabel !== "string" || typeof z.city !== "string" || typeof z.empty !== "number") return [];
            return [`**${z.categoryLabel}, ${z.city}**: ${z.empty} ${z.empty === 1 ? "ricerca" : "ricerche"}`];
          })
        : []),
      "Lì conviene cercare nuovi professionisti.",
    ],
    cta: { label: "Vedi i numeri", url: `${frontendUrl()}/admin/numeri-professionisti` },
  }),
  // Province con tante richieste in "Lavori cercati" e nessuno entro 100 km (docs/changelog/2026-11-20-misure-lavori-cercati.md).
  ADMIN_BOARD_UNCOVERED: (payload) => ({
    kind: "notification",
    subject: "Lavori cercati senza professionisti vicino",
    title: "Qui mancano professionisti",
    paragraphs: [
      "In Lavori cercati ci sono queste richieste e nessun professionista che possa rispondere entro 100 km:",
      ...(Array.isArray(payload.zones)
        ? payload.zones.flatMap((zone) => {
            if (!zone || typeof zone !== "object") return [];
            const z = zone as Record<string, unknown>;
            if (typeof z.tradeLabel !== "string" || typeof z.provinceName !== "string" || typeof z.count !== "number") return [];
            return [`**${z.tradeLabel}, ${z.provinceName}**: ${z.count} ${z.count === 1 ? "richiesta" : "richieste"}`];
          })
        : []),
      "Lì conviene cercare nuovi professionisti, uno per uno.",
    ],
    cta: { label: "Vedi dove", url: `${frontendUrl()}/admin/richieste-da-seguire` },
  }),
  // Documenti contabili (docs/CHANGELOG.md §378).
  // Chi lavora senza partita IVA fa una ricevuta (collaudo C-01): la prepara dal sito a lavoro terminato.
  JOB_INVOICE_REQUESTED: (payload, ctx) => {
    const invoiceLines = Array.isArray(payload.invoiceLines) ? payload.invoiceLines.filter((line): line is string => typeof line === "string") : [];
    const receipt = payload.receipt === true;
    const what = receipt ? "la ricevuta" : "la fattura";
    return {
      kind: "notification",
      subject: payload.changed === true ? `Il cliente ha cambiato i dati per ${what}` : `Il cliente ti chiede ${what}`,
      greeting: ctx.name,
      title: payload.changed === true ? `Dati per ${what} cambiati` : `Ti chiede ${what}`,
      paragraphs: [
        payload.changed === true
          ? `Il cliente ha cambiato i dati per ${what} del lavoro **${job(ctx)}**.`
          : `Il cliente ti chiede ${what} per il lavoro **${job(ctx)}**.`,
        receipt
          ? "Dopo \"Lavoro terminato\" trovi la ricevuta già compilata: è un documento tuo, la controlli, le dai il tuo numero, la firmi e la dai al cliente. Qui sotto i suoi dati."
          : "La fai tu, col tuo programma delle fatture: qui sotto i dati da copiare.",
      ],
      details: invoiceLines.length > 0 ? [{ label: receipt ? "Ricevuta a" : "Fattura a", value: invoiceLines.join("\n"), long: true }] : undefined,
      cta: proRequests("Apri il lavoro"),
    };
  },
  // Il 15 dicembre (docs/CHANGELOG.md §391): documenti dati ai clienti da
  // sistemare prima del riepilogo dell'anno, uno per riga; dal §387 anche i
  // lavori terminati senza ricevuta o con la ricevuta mai scaricata.
  CLIENT_DOCUMENTS_TO_FIX: (payload, ctx) => {
    const reasons: Record<string, string> = {
      AMOUNT_CHANGED: "Importo cambiato dopo il PDF",
      MISSING_AMOUNT: "Senza importo",
      NOT_DOWNLOADED: "Ricevuta mai scaricata",
      NO_RECEIPT: "Manca la ricevuta",
    };
    const rows = Array.isArray(payload.documents)
      ? payload.documents.flatMap((doc) => {
          if (!doc || typeof doc !== "object") return [];
          const d = doc as Record<string, unknown>;
          if (typeof d.label !== "string") return [];
          const reason = typeof d.reason === "string" && d.reason in reasons ? d.reason : "AMOUNT_CHANGED";
          return [{ reason, label: typeof d.customerName === "string" ? `${d.label}, ${d.customerName}` : d.label, value: reasons[reason]! }];
        })
      : [];
    const has = (...kinds: string[]) => rows.some((row) => kinds.includes(row.reason));
    const year = typeof payload.year === "number" ? ` del ${payload.year}` : " dell'anno";
    // Solo ricevute da fare: si preparano dal lavoro, in Richieste.
    const onlyMissing = rows.length > 0 && rows.every((row) => row.reason === "NO_RECEIPT");
    return {
      kind: "notification",
      subject: rows.length === 1 ? "Un documento da sistemare prima di fine anno" : "Documenti da sistemare prima di fine anno",
      greeting: ctx.name,
      title: "Documenti da sistemare",
      paragraphs: [
        rows.length === 1
          ? `Prima del riepilogo${year} c'è un documento dato a un cliente da sistemare.`
          : `Prima del riepilogo${year} ci sono ${rows.length > 0 ? `${rows.length} ` : ""}documenti dati ai clienti da sistemare.`,
        ...(rows.length === 0 || has("AMOUNT_CHANGED") ? ["Se l'importo è cambiato, per esempio dopo un rimborso, scarica di nuovo il PDF dal lavoro e ridallo al cliente."] : []),
        ...(rows.length === 0 || has("MISSING_AMOUNT") ? ['Se manca l\'importo, apri il lavoro da Richieste, tocca "Lavoro terminato" e scrivi il prezzo finale.'] : []),
        ...(has("NO_RECEIPT", "NOT_DOWNLOADED")
          ? ["Se manca la ricevuta, preparala dal lavoro, scarica il PDF e dalla al cliente. Se l'hai fatta a mano, dillo al tuo commercialista: nel riepilogo non c'è."]
          : []),
        payload.accountant === true ? "Il 1° gennaio il riepilogo parte da solo al tuo commercialista." : "Poi scarica il riepilogo dell'anno per il tuo commercialista.",
      ],
      details: rows.length > 0 ? rows.map(({ label, value }) => ({ label, value })) : undefined,
      cta: onlyMissing ? { label: "Apri le richieste", url: `${frontendUrl()}/dashboard/richieste` } : { label: "Apri Fatture e documenti", url: `${frontendUrl()}/dashboard/documenti` },
    };
  },
  // Il 15 gennaio (docs/changelog/2026-11-26-recesso-abbonamento.md, risposta del commercialista):
  // al professionista senza partita IVA, le aziende che hanno trattenuto la ritenuta l'anno prima,
  // a cui chiedere la Certificazione Unica (la danno entro il 16 marzo).
  WITHHOLDING_CERTIFICATES_REMINDER: (payload, ctx) => {
    const rows = Array.isArray(payload.customers)
      ? payload.customers.flatMap((c) => {
          if (!c || typeof c !== "object") return [];
          const d = c as Record<string, unknown>;
          if (typeof d.name !== "string") return [];
          const amount = typeof d.withholdingEurCents === "number" ? `Ritenuta ${formatEur(d.withholdingEurCents)}` : "Ritenuta trattenuta";
          return [{ label: typeof d.taxId === "string" ? `${d.name} (${d.taxId})` : d.name, value: amount }];
        })
      : [];
    const year = typeof payload.year === "number" ? payload.year : new Date().getFullYear() - 1;
    return {
      kind: "notification",
      subject: rows.length === 1 ? `Chiedi la Certificazione Unica ${year} a un'azienda` : `Chiedi la Certificazione Unica ${year} alle aziende`,
      greeting: ctx.name,
      title: "Certificazione Unica da chiedere",
      paragraphs: [
        rows.length === 1
          ? `Nel ${year} un'azienda ti ha pagato trattenendo la ritenuta d'acconto del 20%.`
          : `Nel ${year} ${rows.length > 0 ? `${rows.length} aziende` : "alcune aziende"} ti hanno pagato trattenendo la ritenuta d'acconto del 20%.`,
        `Devono darti la Certificazione Unica entro il 16 marzo ${year + 1}: se non arriva, chiedila. Ti serve per la dichiarazione dei redditi, dove la ritenuta già versata si scala dalle tasse.`,
        "Dalla al tuo commercialista insieme al riepilogo dell'anno.",
      ],
      details: rows.length > 0 ? rows : undefined,
      cta: { label: "Apri Fatture e documenti", url: `${frontendUrl()}/dashboard/documenti` },
    };
  },
  // Al cliente (docs/CHANGELOG.md §387): il professionista ha scaricato la
  // ricevuta o la copia della fattura, che ora è nei documenti della richiesta.
  JOB_DOCUMENT_READY: (payload, ctx) => {
    const receipt = payload.kind === "RECEIPT";
    const label = str(payload.label);
    const updated = payload.updated === true;
    const guidedRequestId = str(payload.guidedRequestId);
    const what = receipt ? "la ricevuta" : "la copia della fattura";
    return {
      kind: "notification",
      subject: updated ? (receipt ? "Ricevuta aggiornata" : "Copia della fattura aggiornata") : receipt ? "La ricevuta del lavoro è pronta" : "La copia della fattura è pronta",
      greeting: ctx.name,
      title: updated ? (receipt ? "Ricevuta aggiornata" : "Copia della fattura aggiornata") : receipt ? "Ricevuta pronta" : "Copia della fattura pronta",
      paragraphs: [
        updated
          ? `${pro(ctx)} ha aggiornato ${what} per **${job(ctx)}**, per esempio dopo un rimborso.`
          : `${pro(ctx)} ha preparato ${what} per **${job(ctx)}**.`,
        receipt ? "L'originale firmato te lo dà il professionista: una copia la trovi nei documenti della richiesta." : "La fattura valida te la dà il professionista: una copia la trovi nei documenti della richiesta.",
      ],
      details: jobDetails(ctx, label ? [{ label: "Documento", value: label }] : []),
      cta: { label: "Apri i documenti", url: `${frontendUrl()}/le-mie-richieste?tab=lavori${guidedRequestId ? `&open=${guidedRequestId}&documenti=1` : ""}` },
    };
  },
  // Quadratura del mese o fattura scartata dallo SdI (`kind: "sdi"`).
  ADMIN_FEE_RECONCILIATION: (payload) => {
    const alerts = Array.isArray(payload.alerts) ? payload.alerts.filter((a): a is string => typeof a === "string") : [];
    const sdi = payload.kind === "sdi";
    // Promemoria del lunedì sulle fatture ferme (docs/changelog/2026-11-02-admin-protezioni.md).
    const stuck = payload.kind === "sdi-stuck";
    // Fatture del mese ancora mancanti il 10 e professionisti all'estero (collaudo dell'08/11/2026, E5-02/E5-04).
    const unbilled = payload.kind === "unbilled";
    const abroad = payload.kind === "abroad";
    // Zip del 5 non arrivato al commercialista della società (docs/changelog/2026-11-24-fatture-del-mese-zip.md).
    const accountantZip = payload.kind === "accountant-zip";
    const plain = sdi || stuck || unbilled || abroad || accountantZip;
    return {
      kind: "notification",
      tone: "urgent",
      subject: accountantZip
        ? "Fatture non arrivate al commercialista"
        : stuck
        ? "Fatture ferme allo SdI"
        : sdi
          ? "Fattura scartata dallo SdI"
          : unbilled
            ? "Fatture del mese ancora da emettere"
            : abroad
              ? "Fattura da fare a mano"
              : `Trattenute di ${str(payload.month) ?? "questo mese"} da controllare`,
      title: accountantZip ? "Fatture da mandare al commercialista" : stuck ? "Fatture ferme allo SdI" : sdi ? "Fattura da correggere" : unbilled ? "Fatture del mese da emettere" : abroad ? "Residenza fiscale all'estero" : "Trattenute che non tornano",
      paragraphs: plain ? alerts : [...alerts, "Confronta le trattenute del mese con il resoconto di Stripe."],
      cta: { label: "Apri Finanza", url: `${frontendUrl()}/admin/finanza` },
    };
  },
  // Consigli della settimana dai numeri del sito (docs/CHANGELOG.md §372).
  ADMIN_WEEKLY_ADVICE: (payload) => {
    const items = Array.isArray(payload.advice)
      ? payload.advice.flatMap((item) => {
          if (!item || typeof item !== "object") return [];
          const a = item as Record<string, unknown>;
          if (typeof a.title !== "string" || typeof a.todo !== "string") return [];
          const level = typeof a.level === "string" && a.level in SITE_ADVICE_LEVEL_LABEL ? SITE_ADVICE_LEVEL_LABEL[a.level as SiteAdviceLevel] : null;
          return [`${level ? `${level} · ` : ""}**${a.title}**. ${a.todo}`];
        })
      : [];
    // Proposte già pronte da approvare con un clic (docs/changelog/2026-11-03-automazioni-admin.md).
    const proposals = typeof payload.proposals === "number" && payload.proposals > 0 ? payload.proposals : 0;
    const proposalsLine = proposals
      ? `**${proposals === 1 ? "Una proposta da approvare" : `${proposals} proposte da approvare`}** in Da fare: sono già pronte, basta un clic. Ci vogliono circa ${Math.max(1, Math.ceil(proposals / 2))} ${Math.ceil(proposals / 2) > 1 ? "minuti" : "minuto"}.`
      : null;
    // "Il sito impara" (docs/changelog/2026-11-27-il-sito-impara.md): righe già scritte dall'API.
    const learning = Array.isArray(payload.learning) ? payload.learning.filter((l): l is string => typeof l === "string" && l.length > 0).slice(0, 6) : [];
    const learningBlock = learning.length ? ["**Il sito impara.** Cosa è cambiato questa settimana:", ...learning] : [];
    if (items.length === 0) {
      return {
        kind: "notification",
        subject: proposals === 0 ? "Cosa ha imparato il sito questa settimana" : proposals === 1 ? "Una proposta da approvare" : `${proposals} proposte da approvare`,
        title: proposals === 0 ? "Il sito impara" : "Da approvare",
        paragraphs: [...(proposalsLine ? [proposalsLine] : []), ...learningBlock],
        cta: proposals === 0 ? { label: "Apri Proposte dell'IA", url: `${frontendUrl()}/admin/proposte-ia` } : { label: "Apri Da approvare", url: `${frontendUrl()}/admin#da-approvare` },
      };
    }
    return {
      kind: "notification",
      subject: items.length === 1 ? "Una cosa da fare questa settimana" : `${items.length} cose da fare questa settimana`,
      title: "Cosa fare questa settimana",
      paragraphs: ["Dai numeri del sito, ecco cosa conviene fare:", ...items, ...(proposalsLine ? [proposalsLine] : []), ...learningBlock],
      cta: { label: "Vedi i consigli", url: `${frontendUrl()}/admin/andamento` },
    };
  },
  // Casi presi con "Prendo io" che scadono entro 24 ore (docs/changelog/2026-10-30-admin-riordino.md).
  ADMIN_CLAIMED_CASES_DUE: (payload) => {
    const items = Array.isArray(payload.cases)
      ? payload.cases.flatMap((item) => {
          if (!item || typeof item !== "object") return [];
          const c = item as Record<string, unknown>;
          if (typeof c.title !== "string" || typeof c.due !== "string") return [];
          return [`**${c.title}**${typeof c.who === "string" ? `, ${c.who}` : ""}: ${c.due}.`];
        })
      : [];
    return {
      kind: "notification",
      tone: "urgent",
      subject: items.length === 1 ? "Un caso che hai preso scade oggi" : `${items.length} casi che hai preso scadono oggi`,
      title: "Casi in scadenza",
      paragraphs: ["Hai detto \"Prendo io\" su questi casi e la scadenza è vicina:", ...items],
      cta: { label: "Apri i tuoi casi", url: `${frontendUrl()}/admin?chi=mie` },
    };
  },
  // Spesa dell'IA del mese vicina al tetto o al tetto (docs/changelog/2026-11-30-costi-ia-admin.md).
  ADMIN_AI_BUDGET: (payload) => {
    const closed = payload.level === "CLOSED";
    const spent = typeof payload.spentEur === "number" ? payload.spentEur.toLocaleString("it-IT", { style: "currency", currency: "EUR" }) : "";
    const budget = typeof payload.budgetEur === "number" ? payload.budgetEur.toLocaleString("it-IT", { style: "currency", currency: "EUR" }) : "";
    return {
      kind: "notification",
      tone: closed ? "urgent" : "default",
      subject: closed ? "L'IA si è fermata: tetto del mese raggiunto" : "Spesa per l'IA vicina al tetto del mese",
      title: closed ? "Tetto dell'IA raggiunto" : "Spesa per l'IA all'80%",
      paragraphs: [
        `Questo mese l'IA è costata circa ${spent}, su un tetto di ${budget}.`,
        closed
          ? "Fino al mese prossimo l'IA è ferma: la ricerca usa solo il dizionario e i casi dell'Admin si decidono senza proposta. Se va bene così non serve fare niente; per alzare il tetto si cambia AI_MONTHLY_BUDGET_EUR su Render."
          : "Il sito continua a funzionare. Se il tetto si riempie, l'IA si ferma fino al mese prossimo: guarda quale funzione spende di più.",
      ],
      cta: { label: "Vedi la spesa", url: `${frontendUrl()}/admin/proposte-ia` },
    };
  },
  // Account sospetti nuovi con il consiglio già scritto (docs/changelog/2026-10-30-admin-persone.md).
  ADMIN_SUSPICIOUS_ACCOUNTS: (payload) => {
    const levelLabel: Record<string, string> = { ALTA: "Da fare subito", MEDIA: "Da guardare" };
    const items = Array.isArray(payload.accounts)
      ? payload.accounts.flatMap((item) => {
          if (!item || typeof item !== "object") return [];
          const a = item as Record<string, unknown>;
          if (typeof a.label !== "string" || typeof a.text !== "string") return [];
          const level = typeof a.level === "string" ? levelLabel[a.level] : undefined;
          return [`${level ? `${level} · ` : ""}**${a.label}**: ${a.text}`];
        })
      : [];
    return {
      kind: "notification",
      subject: items.length === 1 ? "Un account sospetto da guardare" : `${items.length} account sospetti da guardare`,
      title: "Account sospetti",
      paragraphs: ["Il controllo di stamattina ha trovato questi account, con cosa conviene fare:", ...items],
      cta: { label: "Apri gli account sospetti", url: `${frontendUrl()}/admin/account-sospetti` },
    };
  },
  ADMIN_JOB_BALANCE_UNPAID: () => ({
    kind: "notification",
    tone: "urgent",
    subject: "Saldo non pagato entro 7 giorni",
    title: "Saldo non pagato",
    paragraphs: ["Un cliente non ha pagato il saldo di un lavoro entro 7 giorni dalla chiusura."],
    cta: { label: "Apri l'area admin", url: `${frontendUrl()}/admin` },
  }),

  // ── Account e sicurezza (non si spengono) ──────────────────────────────
  // Segnalazioni (DSA art. 16 c. 4-5, docs/CHANGELOG.md §319): chi segnala
  // riceve la presa in carico e, solo per un contenuto illegale, l'esito in
  // una riga, mai la motivazione.
  CONTENT_REPORT_RECEIVED: (payload, ctx) => {
    const targetType = payload.targetType as ContentReportTargetType | undefined;
    const what = targetType ? CONTENT_REPORT_TARGET_LABEL[targetType].toLowerCase() : "contenuto";
    return {
      kind: "account",
      subject: "Abbiamo preso in carico la tua segnalazione",
      greeting: ctx.name,
      title: "Segnalazione presa in carico",
      paragraphs: [`Grazie, abbiamo preso in carico la tua segnalazione (${what}). La esaminerà una persona del nostro team.`],
    };
  },
  CONTENT_REPORT_DECISION: (payload, ctx) => {
    const targetType = payload.targetType as ContentReportTargetType | undefined;
    const what = targetType ? CONTENT_REPORT_TARGET_LABEL[targetType].toLowerCase() : "contenuto";
    const upheld = payload.status === "RESOLVED";
    return {
      kind: "account",
      subject: "Esito della tua segnalazione",
      greeting: ctx.name,
      title: "Esito della tua segnalazione",
      paragraphs: [
        upheld
          ? `Abbiamo letto la tua segnalazione (${what}) e siamo intervenuti sul contenuto.`
          : `Abbiamo letto la tua segnalazione (${what}): il contenuto resta com'è.`,
      ],
      after: ["Se non sei d'accordo puoi rivolgerti all'autorità giudiziaria."],
    };
  },
  CONTENT_REPORT_UPHELD: (payload, ctx) => {
    const targetType = payload.targetType as ContentReportTargetType | undefined;
    const what = targetType ? CONTENT_REPORT_TARGET_LABEL[targetType].toLowerCase() : "contenuto";
    const note = str(payload.note);
    const suspended = payload.action === "SUSPEND_USER";
    const ground = moderationGround(str(payload.ground));
    const site = frontendUrl();
    return {
      kind: "account",
      subject: "Decisione su una segnalazione che riguarda un tuo contenuto",
      greeting: ctx.name,
      title: "Decisione su un tuo contenuto",
      paragraphs: [
        `Abbiamo esaminato una segnalazione su un tuo contenuto (${what}).`,
        `**${moderationActionOwnerText((payload.action as ModerationAction | null) ?? null, targetType ?? "REVIEW")}**`,
        ...(ground ? [`**${ground.kind === "law" ? "Legge violata" : "Regola violata"}:** ${ground.label}`] : []),
        ...(note ? [`**Motivazione:** ${note}`] : []),
        "La decisione è stata presa da una persona del nostro team, non da un sistema automatico.",
      ],
      cta: suspended
        ? { label: "Scrivici dal modulo Contatti", url: `${site}/contatti` }
        : { label: "Contesta la decisione", url: `${site}/segnalazioni` },
      after: [
        suspended ? "Se ritieni che sia un errore, rispondi a questa email o scrivici dal modulo Contatti." : "Se ritieni che sia un errore puoi contestare la decisione.",
        // scritte-admin: ok (nome ufficiale tra parentesi, DSA artt. 17 e 21)
        "Puoi anche andare dal giudice, o da un ente che aiuta a fare pace senza tribunale (organismo di risoluzione extragiudiziale).",
      ],
    };
  },
  // Sospensione e chiusura dalla scheda utente in Admin: fatti, regola o legge
  // violata e come contestare (controllo pre-lancio 08/11, E4-03; Reg. UE
  // 2019/1150 art. 4, DSA art. 17 c. 3; Termini punto 10).
  ACCOUNT_SUSPENDED: (payload, ctx) => {
    const note = str(payload.note);
    return {
      kind: "account",
      tone: "urgent",
      subject: "Il tuo account è stato sospeso",
      greeting: ctx.name,
      title: "Account sospeso",
      paragraphs: [
        "Abbiamo sospeso il tuo account: per ora non puoi entrare. Se sei un professionista, per ora nessuno trova il tuo profilo nella ricerca.",
        ...accountMeasureReasons(payload, note),
        "La decisione è stata presa da una persona del nostro team, non da un sistema automatico.",
      ],
      cta: { label: "Contesta la decisione", url: `${frontendUrl()}/contatti` },
      after: accountMeasureAfter(),
    };
  },
  ACCOUNT_CLOSURE_SCHEDULED: (payload, ctx) => {
    const note = str(payload.note);
    const closureAt = str(payload.closureAt);
    const day = closureAt ? formatLongDate(closureAt) : `tra ${ACCOUNT_CLOSURE_NOTICE_DAYS} giorni`;
    return {
      kind: "account",
      tone: "urgent",
      subject: `Il tuo account verrà chiuso ${ilGiorno(day)}`,
      greeting: ctx.name,
      title: "Chiusura dell'account",
      paragraphs: [
        `Abbiamo deciso di chiudere il tuo account: la chiusura avverrà il **${day}**. Fino ad allora l'account funziona come sempre e puoi finire i lavori in corso.`,
        ...accountMeasureReasons(payload, note),
        "La decisione è stata presa da una persona del nostro team, non da un sistema automatico. Se ci scrivi prima di quella data, la rivediamo.",
      ],
      cta: { label: "Contesta la decisione", url: `${frontendUrl()}/contatti` },
      after: accountMeasureAfter(),
    };
  },
  ACCOUNT_CLOSED: (payload, ctx) => {
    const note = str(payload.note);
    return {
      kind: "account",
      tone: "urgent",
      subject: "Il tuo account è stato chiuso",
      greeting: ctx.name,
      title: "Account chiuso",
      paragraphs: [
        `Come ti avevamo scritto ${ACCOUNT_CLOSURE_NOTICE_DAYS} giorni fa, il tuo account è chiuso: non puoi più entrare. Se sei un professionista, il tuo profilo non compare più sul sito.`,
        ...accountMeasureReasons(payload, note),
      ],
      cta: { label: "Scrivici dal modulo Contatti", url: `${frontendUrl()}/contatti` },
      after: accountMeasureAfter(),
    };
  },
  // Cambio dei Termini annunciato a tutti (punto 12 dei Termini, TermsNoticeService).
  TERMS_CHANGED: (payload, ctx) => {
    // Senza versione (non succede) si annuncia l'ultima.
    const change = findTermsChange(str(payload.version) ?? "") ?? TERMS_CHANGES[TERMS_CHANGES.length - 1]!;
    const from = formatTermsDate(change.effectiveAt);
    return {
      kind: "account",
      subject: `Cambiano i Termini di Servizio dal ${from}`,
      greeting: ctx.name,
      title: "Cambiano i Termini di Servizio",
      paragraphs: [`Dal **${from}** valgono i nuovi Termini di Servizio. Cosa cambia:`, ...change.summary.map((line) => `• ${line}`)],
      cta: { label: "Leggi i Termini", url: `${frontendUrl()}/termini` },
      after: ["Se non sei d'accordo puoi chiudere l'account prima di quella data da Impostazioni, senza costi. I preventivi già accettati e i lavori in corso non cambiano."],
    };
  },
  ACCOUNT_REACTIVATED: (payload, ctx) => {
    const note = str(payload.note);
    return {
      kind: "account",
      subject: "Il tuo account è di nuovo attivo",
      greeting: ctx.name,
      title: "Account di nuovo attivo",
      paragraphs: [
        payload.closureCanceled === true ? "La chiusura del tuo account è stata annullata: l'account resta attivo." : "La sospensione del tuo account è stata annullata: puoi di nuovo accedere.",
        ...(note ? [`**Motivazione:** ${note}`] : []),
      ],
      cta: { label: "Accedi", url: `${frontendUrl()}/accedi` },
    };
  },
  PROFILE_VERIFIED: (_payload, ctx) => ({
    kind: "account",
    subject: "La tua identità è verificata",
    greeting: ctx.name,
    title: "Identità verificata",
    paragraphs: [
      "La verifica con documento e selfie è riuscita: il tuo profilo ora mostra il bollino **Verificato** nella ricerca e nella tua pagina pubblica.",
      "Da adesso puoi anche inviare preventivi ai clienti.",
    ],
    cta: { label: "Vedi il tuo profilo", url: `${frontendUrl()}/dashboard/profilo` },
  }),
  STRIPE_ACCOUNT_ACTIVE: (_payload, ctx) => ({
    kind: "account",
    subject: "Stripe ha verificato la tua identità",
    greeting: ctx.name,
    title: "Pagamenti online attivi",
    paragraphs: [
      "Stripe ha completato la verifica della tua identità: ora puoi offrire nei preventivi l'acconto online, e il tuo profilo mostra il bollino **Pagamenti online**.",
      "I soldi dei pagamenti online ti arrivano sul conto che hai indicato a Stripe.",
    ],
    cta: { label: "Vai ai pagamenti online", url: `${frontendUrl()}/dashboard/fiscale/pagamenti` },
  }),
  // Avviso annuale DAC7 (docs/CHANGELOG.md §246): obbligatorio per legge.
  DAC7_ANNUAL_NOTICE: (payload, ctx) => {
    const year = typeof payload.year === "number" ? payload.year : null;
    const corrected = payload.corrected === true;
    return {
      kind: "account",
      subject: corrected ? `Abbiamo corretto i dati DAC7 ${year ?? ""} comunicati al fisco` : `I tuoi dati DAC7 ${year ?? ""} comunicati al fisco`,
      greeting: ctx.name,
      title: corrected ? "Dati DAC7 corretti" : "Comunicazione DAC7 inviata",
      paragraphs: [
        `${corrected ? "Abbiamo corretto" : "Abbiamo inviato"} al fisco i compensi${year ? ` del ${year}` : ""} che hai ricevuto su ${EMAIL_BRAND.name}, come chiede la legge (DAC7). Il dettaglio è nella tua area, in Fisco e pagamenti, alla scheda "Dati DAC7".`,
      ],
      details: typeof payload.totalEurCents === "number" ? [{ label: "Compensi comunicati", value: formatEur(payload.totalEurCents) }] : undefined,
      cta: { label: "Vedi i dati DAC7", url: `${frontendUrl()}/dashboard/fiscale/dac7` },
    };
  },
  // Promemoria di novembre (docs/CHANGELOG.md §247).
  DAC7_DATA_REMINDER: (payload, ctx) => {
    const year = typeof payload.year === "number" ? payload.year : null;
    const missing = [payload.missingFiscalData === true ? "i dati fiscali" : null, payload.missingIban === true ? "l'IBAN dei pagamenti online" : null].filter(Boolean).join(" e ");
    return {
      kind: "account",
      subject: `Completa ${missing || "i tuoi dati"} entro dicembre`,
      greeting: ctx.name,
      title: "Mancano dei dati per il fisco",
      paragraphs: [`A gennaio comunichiamo al fisco i compensi${year ? ` del ${year}` : ""} (DAC7): completa ${missing || "i tuoi dati"} entro dicembre.`],
      cta: { label: "Completa i dati", url: `${frontendUrl()}/dashboard/fiscale` },
    };
  },
  PAYOUT_IBAN_MISMATCH: (payload, ctx) => {
    // Ultime 4 cifre dei due conti quando ci sono (docs/changelog/2026-11-12-notifiche-positive-verdi.md):
    // si capisce subito quale dei due è sbagliato.
    const ours = last4Of(payload, "ibanLast4");
    const stripe = last4Of(payload, "stripeLast4");
    return {
      kind: "account",
      subject: "L'IBAN non corrisponde al conto su Stripe",
      greeting: ctx.name,
      title: "Controlla l'IBAN",
      paragraphs: [
        ours && stripe
          ? `L'IBAN che ci hai dato finisce con **${ours}**, il conto indicato a Stripe con **${stripe}**. Se il conto giusto è quello su Stripe, correggi l'IBAN in Fisco e pagamenti, scheda Pagamenti online; altrimenti cambia il conto su Stripe.`
          : "Le ultime 4 cifre dell'IBAN che ci hai dato non sono quelle del conto indicato a Stripe. Correggilo in Fisco e pagamenti, scheda Pagamenti online.",
      ],
      cta: { label: "Controlla l'IBAN", url: `${frontendUrl()}/dashboard/fiscale/pagamenti` },
    };
  },
  PAYOUT_IBAN_MATCHED: (payload, ctx) => {
    const ours = last4Of(payload, "ibanLast4");
    return {
      kind: "account",
      subject: "L'IBAN ora corrisponde al conto su Stripe",
      greeting: ctx.name,
      title: "IBAN a posto",
      paragraphs: [
        `L'IBAN che ci hai dato${ours ? ` (finisce con **${ours}**)` : ""} ora è lo stesso del conto indicato a Stripe: non devi fare nulla.`,
      ],
      cta: { label: "Vai ai pagamenti online", url: `${frontendUrl()}/dashboard/fiscale/pagamenti` },
    };
  },
  STRIPE_ACCOUNT_RESTRICTED: (_payload, ctx) => ({
    kind: "account",
    subject: "Stripe ha sospeso i pagamenti online sul tuo account",
    greeting: ctx.name,
    title: "Pagamenti online sospesi",
    paragraphs: [
      "Stripe ci ha comunicato che il tuo account non può più ricevere pagamenti, di solito perché mancano dei dati o un documento da aggiornare.",
      "Finché non lo sistemi non puoi offrire l'acconto online nei nuovi preventivi e il bollino **Pagamenti online** non compare. Il tuo profilo resta visibile e puoi continuare a farti pagare direttamente. I soldi già pagati online restano al sicuro e ti arrivano appena l'account torna attivo.",
    ],
    cta: { label: "Completa i dati su Stripe", url: `${frontendUrl()}/dashboard/fiscale/pagamenti` },
  }),
  PROFILE_VERIFICATION_REMOVED: (payload, ctx) => {
    const note = str(payload.note);
    return {
      kind: "account",
      subject: "Bollino Verificato tolto dal tuo profilo",
      greeting: ctx.name,
      title: "Bollino Verificato tolto",
      paragraphs: [
        "Il tuo profilo non mostra più il bollino Verificato.",
        ...(note ? [`**Motivazione:** ${note}`] : []),
        "Per riaverlo rifai la verifica con documento e selfie. Ci vogliono circa 2 minuti. Se pensi che sia un errore, scrivici dal modulo Contatti.",
      ],
      cta: { label: "Rifai la verifica", url: `${frontendUrl()}/dashboard/verifica-identita` },
    };
  },
  // Portfolio di Babysitter e Dogsitter (docs/changelog/2026-12-17-mestieri-di-cura-migliorie.md).
  PORTFOLIO_PHOTOS_REMOVED: (payload, ctx) => {
    const count = typeof payload.count === "number" && payload.count > 0 ? Math.floor(payload.count) : 0;
    return {
      kind: "account",
      subject: "Abbiamo tolto delle foto dal tuo Portfolio",
      greeting: ctx.name,
      title: "Foto tolte dal Portfolio",
      paragraphs: [
        count === 1 ? "Abbiamo tolto dal tuo Portfolio **1 foto o video**." : count > 1 ? `Abbiamo tolto dal tuo Portfolio **${count} tra foto e video**.` : "Abbiamo tolto delle foto dal tuo Portfolio.",
        "**Motivazione:** tra i tuoi mestieri c'è Babysitter o Dogsitter. Sul profilo di chi fa questi lavori non si mostrano foto con bambini, documenti, targhe o numeri di telefono, e nemmeno video, che non possiamo controllare (sono le regole per Babysitter e Dogsitter, al punto 14 dei Termini di servizio).",
        "Le altre foto restano. Puoi caricarne di nuove, per esempio giochi, un parco o un animale che hai accudito.",
        "Le foto le ha guardate il computer, con un controllo automatico: se pensi che abbia sbagliato, scrivici dal link qui sotto e le ricontrolla una persona.",
      ],
      cta: { label: "Apri il Portfolio", url: `${frontendUrl()}/dashboard/profilo#profilo-portfolio` },
      secondaryLink: { label: "Chiedi che le ricontrolli una persona", url: `${frontendUrl()}/contatti` },
    };
  },
  // Tipo cambiato dall'admin (migliorie del collaudo, gruppo 8).
  FISCAL_ENTITY_TYPE_CHANGED: (payload, ctx) => {
    const label = str(payload.label);
    const note = str(payload.note);
    return {
      kind: "account",
      subject: "Abbiamo cambiato il tipo del tuo account",
      greeting: ctx.name,
      title: "Completa i dati fiscali",
      paragraphs: [
        label ? `Il tuo account ora è **${label}**.` : "Abbiamo cambiato il tipo del tuo account.",
        ...(note ? [`**Motivazione:** ${note}`] : []),
        "Completa i dati fiscali che servono per questo tipo: ci vogliono pochi minuti. Se pensi che sia un errore, scrivici dal modulo Contatti.",
      ],
      cta: { label: "Completa i dati fiscali", url: `${frontendUrl()}/dashboard/fiscale` },
    };
  },
  // Verifica fiscale e d'identità (docs/CHANGELOG.md §253).
  IDENTITY_VERIFICATION_DECLINED: (payload, ctx) => {
    const reason = str(payload.reason);
    return {
      kind: "account",
      subject: "Verifica dell'identità da rifare",
      greeting: ctx.name,
      title: "La verifica dell'identità non è andata a buon fine",
      paragraphs: [
        ...(reason ? [reason] : ["Il documento o il selfie non sono stati accettati."]),
        "Puoi riprovare subito: tieni a portata di mano un documento valido (carta d'identità, patente o passaporto) e mettiti in un posto con buona luce.",
      ],
      cta: { label: "Riprova la verifica", url: `${frontendUrl()}/dashboard/verifica-identita` },
    };
  },
  // Controllo a mano dell'identità: si decide in Admin, Verifica profili
  // (docs/changelog/2026-12-15-controllo-a-mano-dati-documento.md).
  ADMIN_IDENTITY_MANUAL_REVIEW: (payload) => ({
    kind: "notification",
    subject: "Verifica dell'identità da controllare a mano",
    title: "Controllo a mano da fare",
    paragraphs: [
      payload.duplicate === true
        ? `La verifica di ${str(payload.businessName) ?? "un professionista"} è andata bene, ma lo stesso documento è già su un altro account: il bollino è fermo finché non decide una persona.`
        : `${str(payload.businessName) ?? "Un professionista"} ha scelto il controllo a mano al posto del selfie: ha caricato il documento e una foto con il documento in mano.`,
      "Apri Verifica profili: trovi i dati scritti accanto a quelli letti dal documento e il link alle foto. Poi premi **Approva** o **Rifiuta**. Se rifiuti, scegli il motivo: il professionista lo legge sul sito e rifà la verifica.",
      payload.duplicate === true ? "Il professionista vede che stiamo controllando il suo documento." : "Gli abbiamo detto che ci vogliono di solito 2 giorni lavorativi.",
    ],
    cta: { label: "Apri Verifica profili", url: `${frontendUrl()}/admin/verifiche` },
  }),
  // Esito fermato: documento già su un altro account (docs/changelog/2026-12-15-controllo-a-mano-dati-documento.md).
  IDENTITY_VERIFICATION_HELD: (_payload, ctx) => ({
    kind: "account",
    subject: "Stiamo controllando il tuo documento",
    greeting: ctx.name,
    title: "Il tuo documento lo controlla una persona",
    paragraphs: [
      "La verifica è andata bene, ma lo stesso documento risulta già su un altro account. Per sicurezza lo controlla una persona del nostro team prima di darti il bollino Verificato.",
      "Non devi fare nulla: ti scriviamo appena abbiamo deciso, di solito entro 2 giorni lavorativi. Se hai due account, scrivici dalla pagina Contatti.",
    ],
    cta: { label: "Vedi la verifica", url: `${frontendUrl()}/dashboard/verifica-identita` },
  }),
  // Verifica in attesa ripresa e promemoria (§256).
  IDENTITY_VERIFICATION_READY: (_payload, ctx) => ({
    kind: "account",
    subject: "Puoi continuare la verifica dell'identità",
    greeting: ctx.name,
    title: "La verifica è di nuovo disponibile",
    paragraphs: ["Prima il servizio di verifica non rispondeva, ora funziona: riprendi da dove eri, servono circa 2 minuti."],
    cta: { label: "Continua la verifica", url: `${frontendUrl()}/dashboard/verifica-identita` },
  }),
  IDENTITY_VERIFICATION_REMINDER: (_payload, ctx) => ({
    kind: "account",
    subject: "Ti manca solo la verifica dell'identità",
    greeting: ctx.name,
    title: "Completa la verifica per inviare preventivi",
    paragraphs: [
      "Per inviare il tuo primo preventivo serve una verifica veloce con documento e selfie: circa 2 minuti.",
      "Così i clienti vedono il bollino **Verificato** sul tuo profilo.",
    ],
    cta: { label: "Fai la verifica", url: `${frontendUrl()}/dashboard/verifica-identita` },
  }),
  // Documento della verifica in scadenza (§338): 30 giorni prima, una volta.
  IDENTITY_VERIFICATION_EXPIRING: (payload, ctx) => {
    const expiresOn = str(payload.expiresOn);
    const day = expiresOn ? new Date(expiresOn).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Rome" }) : null;
    return {
      kind: "account",
      subject: "Il documento della tua verifica sta per scadere",
      greeting: ctx.name,
      title: "Rinnova la verifica dell'identità",
      paragraphs: [
        `Il documento che hai usato per la verifica scade${day ? ` ${ilGiorno(day)}` : " tra poco"}. Da quel giorno il tuo profilo non mostra più il bollino **Verificato**.`,
        "Per tenerlo rifai la verifica con un documento valido: circa 2 minuti. Puoi continuare a inviare preventivi.",
      ],
      cta: { label: "Rinnova la verifica", url: `${frontendUrl()}/dashboard/verifica-identita` },
    };
  },
  // "Completa il profilo" il giorno dopo l'iscrizione, solo se manca qualcosa (§261).
  PROFILE_SETUP_REMINDER: (payload, ctx) => {
    const missing = Array.isArray(payload.missing) ? payload.missing : [];
    const lines: string[] = [];
    // Avviso del giorno in cui si fissa la data del lancio (docs/changelog/2026-12-11-avviso-data-del-lancio.md).
    const launchDay = str(payload.launchDate);
    if (launchDay && missing.includes("CARD"))
      lines.push(`**Il sito apre ai clienti ${ilGiorno(dayLabel(launchDay))}.** Da oggi puoi attivare i mesi gratis: partono da quel giorno. Subito dopo compili i dati fiscali, che servono per comparire nelle ricerche.`);
    // Carta per i mesi gratis (docs/changelog/2026-10-30-iscrizione-carta-solida.md): va detto il rinnovo automatico.
    if (missing.includes("CARD"))
      lines.push("**Aggiungi la carta per attivare i mesi gratis**: oggi non paghi nulla. Alla fine dei mesi gratis parte Base a 19 € + IVA al mese, in automatico, e puoi annullare quando vuoi.");
    if (missing.includes("SEARCH")) lines.push("**Non compari ancora nelle ricerche**: completa i dati fiscali.");
    if (missing.includes("QUOTES")) lines.push("**Non puoi ancora rispondere alle richieste di preventivo**: verifica la tua identità con documento e selfie, circa 2 minuti.");
    if (missing.includes("ONLINE_PAYMENTS")) lines.push("**Non puoi ancora ricevere pagamenti online**: attivali da Fisco e pagamenti, scheda Pagamenti online.");
    if (lines.length === 0) lines.push("Ti mancano ancora alcuni passi per comparire nelle ricerche e rispondere ai clienti.");
    return {
      kind: "account",
      subject: launchDay && missing.includes("CARD") ? `Il sito apre ${ilGiorno(dayLabel(launchDay))}: attiva i mesi gratis` : missing.includes("CARD") ? "Attiva i tuoi mesi gratis" : "Completa il tuo profilo",
      greeting: ctx.name,
      title: missing.includes("CARD") ? "Manca solo la carta per i mesi gratis" : "Ti manca poco per iniziare",
      paragraphs: [...lines, "Trovi tutto in Oggi, con il prossimo passo da fare."],
      cta: missing.includes("CARD")
        ? { label: "Attiva i mesi gratis", url: `${frontendUrl()}/dashboard/abbonamento#livelli` }
        : { label: "Completa il profilo", url: `${frontendUrl()}/dashboard` },
    };
  },
  // Agenda vuota o senza disponibilità nei prossimi giorni (§274).
  AGENDA_REMINDER: (payload, ctx) => {
    const empty = payload.attention !== "RUNNING_LOW";
    return {
      kind: "notification",
      subject: empty ? "Inserisci le tue disponibilità" : "La tua agenda è vuota nei prossimi giorni",
      greeting: ctx.name,
      title: empty ? "Fatti trovare libero" : "Aggiungi disponibilità",
      paragraphs: [
        empty
          ? "Non hai ancora orari liberi in agenda. Aggiungili: i clienti vedono quando sei disponibile e ti prenotano prima."
          : `Nei prossimi ${AGENDA_LOOKAHEAD_DAYS} giorni non hai orari liberi in agenda: aggiungili per farti prenotare.`,
      ],
      cta: { label: "Apri l'agenda", url: `${frontendUrl()}/dashboard/agenda?tab=disponibilita` },
    };
  },
  // "Metti in pausa": il giorno prima del ritorno (docs/changelog/2026-11-02-iscrizione-verifica-professionisti.md).
  AWAY_ENDING: (payload, ctx) => {
    const day = str(payload.dayLabel);
    return {
      kind: "notification",
      subject: day ? `La tua pausa finisce: torni ${day}` : "La tua pausa finisce domani",
      greeting: ctx.name,
      title: "Domani torni nella ricerca",
      paragraphs: [
        "Da domani ricompari nella ricerca e ricevi di nuovo richieste e appuntamenti.",
        "Controlla che gli orari in agenda siano giusti. Se ti serve qualche giorno in più, cambia la data della pausa.",
      ],
      cta: { label: "Apri l'agenda", url: `${frontendUrl()}/dashboard/agenda?tab=orari` },
    };
  },
  // Consiglio di mettersi in pausa a chi non risponde alle richieste, solo dopo l'ok di un admin (docs/changelog/2026-11-03-automazioni-admin.md).
  AWAY_SUGGESTED: (payload, ctx) => {
    const requests = typeof payload.requests === "number" && payload.requests > 0 ? payload.requests : null;
    return {
      kind: "notification",
      subject: "Hai poco tempo per le richieste?",
      greeting: ctx.name,
      title: "Puoi metterti in pausa",
      paragraphs: [
        requests
          ? `Nelle ultime due settimane ti sono arrivate ${requests} richieste di preventivo e sono ancora senza risposta.`
          : "Nelle ultime due settimane ti sono arrivate richieste di preventivo che sono ancora senza risposta.",
        "Se hai troppo lavoro o sei via, **mettiti in pausa** fino al giorno che scegli: non ricevi nuove richieste, i lavori già fissati restano e torni nella ricerca da solo.",
        "Se invece le richieste ti interessano, rispondi o rifiuta con un clic: il cliente sa subito se può contare su di te.",
      ],
      cta: { label: "Metti in pausa", url: `${frontendUrl()}/dashboard/agenda?tab=orari` },
    };
  },
  // "Sto arrivando" dall'agenda (§288).
  // Conferma al cliente appena accetta (docs/CHANGELOG.md §346): prima col
  // pagamento diretto non riceveva nulla, e il calendario arrivava solo col
  // promemoria del giorno prima.
  // Dal controllo pre-lancio dell'08/11 (E4-04) è anche la conferma del
  // contratto su supporto durevole (Codice del consumo art. 51 c. 7): prezzo,
  // pagamento, chi esegue il lavoro, preavviso e recesso, come nel riquadro
  // "Prima di accettare". I dati li prepara BookingsService.bookingContractSummary.
  BOOKING_CONFIRMED: (payload, ctx) => {
    // "account": non si spegne dalle preferenze (voce "lavori.conferma", sempre attiva).
    const price = str(payload.price);
    const priceNote = str(payload.priceNote);
    const payment = str(payload.payment);
    const executor = str(payload.executor);
    const notice = str(payload.notice);
    // Acconto non rimborsabile dopo il preavviso, con giorno e ora (docs/changelog/2026-11-11-rosso-solo-errori.md).
    const depositNotice = str(payload.depositNotice);
    // Ripensamento di 14 giorni con tutto dentro l'email (docs/changelog/2026-12-23-ripensamento-14-giorni-accettazione.md).
    const withdrawalUntil = str(payload.withdrawalUntil);
    const earlyStartRequest = str(payload.earlyStartRequest);
    const seller = (payload.seller ?? null) as QuoteSellerContacts | null;
    const site = frontendUrl();
    return {
      kind: "account",
      subject: `Appuntamento prenotato con ${pro(ctx)}`,
      greeting: ctx.name,
      title: "Appuntamento prenotato",
      paragraphs: [
        `Hai scelto **${pro(ctx)}** per **${job(ctx)}**: ha già ricevuto la conferma e i tuoi contatti.`,
        "Ti ricordiamo l'appuntamento anche il giorno prima.",
      ],
      detailsTitle: "Il tuo accordo",
      details: jobDetails(ctx, [
        ...(price ? [{ label: "Prezzo", value: priceNote ? `${price}, ${priceNote.replace(/^Tutto/, "tutto")}` : price }] : []),
        ...(payment ? [{ label: "Pagamento", value: payment }] : []),
        ...(executor ? [{ label: "Esegue il lavoro", value: executor }] : []),
        ...(seller?.address && !executor?.includes(seller.address) ? [{ label: "Sede", value: seller.address }] : []),
        ...(seller?.phone ? [{ label: "Telefono", value: formatPhoneForDisplay(seller.phone) }] : []),
        ...(seller?.email ? [{ label: "Email", value: seller.email }] : []),
        ...(depositNotice
          ? [{ label: "Per annullare", value: depositNotice, long: true }]
          : notice
            ? [{ label: "Per annullare senza costi", value: `almeno ${notice} prima` }]
            : []),
        ...(withdrawalUntil
          ? [
              { label: "Se ci ripensi (recesso)", value: `${withdrawalRightLine(withdrawalUntil, !!earlyStartRequest)} ${withdrawalHowText(payload.paidOnline === true)}`, long: true },
              ...(earlyStartRequest ? [{ label: "Hai chiesto", value: `"${earlyStartRequest}"`, long: true }] : []),
              ...(seller ? [{ label: "Modulo facoltativo per ripensarci", value: withdrawalFormText(seller), long: true }] : []),
            ]
          : []),
        { label: "Recesso e annullamento", value: "Termini, punto 11", url: `${site}/termini#recesso` },
      ]),
      cta: { label: "Apri l'appuntamento", url: `${site}/le-mie-richieste${str(payload.guidedRequestId) ? `?open=${str(payload.guidedRequestId)}` : ""}` },
      after: [
        "Serve cambiare? Scrivi al professionista dalla richiesta, oppure annulla l'appuntamento prima dell'orario.",
        "Conserva questa email: è la conferma del tuo accordo con il professionista, che esegue il lavoro e ne risponde.",
      ],
    };
  },
  // "No, solo per oggi" in un lavoro su più giorni (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md).
  JOB_DAY_DONE: (payload, ctx) => {
    const at = str(payload.nextTime);
    const online = payload.serviceMode === "ONLINE";
    return {
      kind: "notification",
      subject: `${pro(ctx)} ha finito per oggi`,
      greeting: ctx.name,
      title: "Si continua domani",
      paragraphs: [
        `**${pro(ctx)}** ha finito per oggi il lavoro per **${job(ctx)}**${at ? `: ${online ? "si continua" : "torna"} domani alle ${at}` : ": si continua domani"}.`,
        // Diario del giorno (docs/changelog/2026-12-10-lavori-diario-del-giorno.md).
        ...(typeof payload.photoCount === "number" && payload.photoCount > 0
          ? [`Ha lasciato ${payload.photoCount === 1 ? "una foto" : `${payload.photoCount} foto`} di oggi: le trovi nella scheda del lavoro.`]
          : []),
      ],
      details: str(payload.note) ? [{ label: "Fatto oggi", value: str(payload.note)!, long: true }] : undefined,
      cta: { label: typeof payload.photoCount === "number" && payload.photoCount > 0 ? "Vedi le foto" : "Apri la richiesta", url: clientJobUrl(payload) },
      after: ["Se serve, scrivigli in chat dalla richiesta."],
    };
  },
  // Lavori su più giorni (docs/changelog/2026-12-09-lavori-piu-giorni-interrompere.md):
  // calendario aggiornato a chi ha accettato la data nuova, solo email.
  JOB_DATES_UPDATED: (payload, ctx) => {
    const client = payload.audience === "CLIENT";
    return {
      kind: "notification",
      subject: payload.skipDay === true ? "Il lavoro ha le date nuove" : payload.extraDay === true ? "Il lavoro ha un giorno in più" : "L'appuntamento è spostato",
      greeting: ctx.name,
      title: "Calendario aggiornato",
      paragraphs: [
        payload.skipDay === true
          ? `Hai spostato in fondo il giorno chiesto dal cliente per **${job(ctx)}**: ecco il calendario con le date nuove, stesso orario.`
          : payload.extraDay === true
          ? `Hai accettato il giorno in più per **${job(ctx)}**: ecco il calendario con la fine nuova, stesso orario.`
          : `Hai accettato la data nuova per **${job(ctx)}**: ecco il calendario aggiornato.`,
      ],
      details: changeDetails(ctx, payload, "Prima", "Adesso", client),
      cta: client ? { label: "Apri la richiesta", url: clientJobUrl(payload) } : proRequests("Apri la richiesta"),
    };
  },
  // Lavori su più giorni (docs/changelog/2026-12-09-lavori-piu-giorni-promemoria-ogni-giorno.md).
  JOB_NEXT_DAY_REMINDER: (payload, ctx) => {
    const online = payload.serviceMode === "ONLINE";
    const at = str(payload.time);
    const day = typeof payload.day === "number" && typeof payload.total === "number" ? `giorno ${payload.day} di ${payload.total}` : null;
    return {
      kind: "notification",
      subject: `Domani si continua${at ? ` alle ${at}` : ""}`,
      greeting: ctx.name,
      title: "Domani si continua",
      paragraphs: [`Domani${at ? ` alle ${at}` : ""} ${online ? "si continua" : `torna **${pro(ctx)}**`} per **${job(ctx)}**${day ? `: ${day}` : ""}.`],
      cta: { label: "Apri la richiesta", url: clientJobUrl(payload) },
      // "Domani non ci sono": apre la richiesta con domani già scelto in "Un giorno non ci sei?".
      secondaryLink:
        payload.skipAsked !== true && str(payload.guidedRequestId) && str(payload.bookingId) && str(payload.date)
          ? { label: "Domani non ci sono", url: `${clientJobUrl(payload)}&nonCiSono=${str(payload.bookingId)}&giorno=${str(payload.date)}` }
          : undefined,
      after: [payload.skipAsked === true ? "Hai già chiesto di saltare domani: aspettiamo la risposta del professionista." : "Se domani non ci sei, il professionista può spostare quel giorno in fondo al lavoro, stesso orario."],
    };
  },
  JOB_DAY_SKIP_REQUESTED: (payload, ctx) => ({
    kind: "notification",
    tone: "urgent",
    subject: payload.reminder === true ? `Domani il cliente non c'è: rispondi` : `Il cliente non c'è ${dayLabel(payload.date)}`,
    greeting: ctx.name,
    title: payload.reminder === true ? "Il cliente aspetta una risposta" : "Un giorno da spostare",
    paragraphs: [
      payload.reminder === true
        ? `Il cliente non c'è **domani, ${dayLabel(payload.date)}**, per **${job(ctx)}** e aspetta ancora la tua risposta.`
        : `Il cliente non c'è **${dayLabel(payload.date)}** per **${job(ctx)}** e chiede di spostare quel giorno in fondo al lavoro.`,
      "Apri l'appuntamento in Agenda: con **Va bene** il lavoro finisce un giorno dopo, stesso orario; se quel giorno ti serve, premi **Mi serve quel giorno** e scrivigli in chat.",
    ],
    details: str(payload.note) ? [{ label: "Il cliente scrive", value: str(payload.note)!, long: true }] : undefined,
    cta: { label: "Apri l'agenda", url: `${frontendUrl()}/dashboard/agenda${str(payload.bookingId) ? `?booking=${str(payload.bookingId)}` : ""}` },
  }),
  JOB_DAY_SKIP_ANSWERED: (payload, ctx) => ({
    kind: "notification",
    subject: payload.accepted === true ? `Va bene: ${dayLabel(payload.date)} non si lavora` : `Al professionista serve ${dayLabel(payload.date)}`,
    greeting: ctx.name,
    title: payload.accepted === true ? "Giorno spostato in fondo" : "Il giorno resta",
    paragraphs: [
      payload.accepted === true
        ? `**${pro(ctx)}** ha spostato in fondo **${dayLabel(payload.date)}** per **${job(ctx)}**: ecco il calendario con le date nuove, stesso orario.`
        : `A **${pro(ctx)}** serve **${dayLabel(payload.date)}** per **${job(ctx)}**: il lavoro resta com'è. Se non puoi esserci, scrivigli in chat dalla richiesta.`,
    ],
    details: payload.accepted === true ? changeDetails(ctx, payload, "Prima", "Adesso", true) : undefined,
    cta: { label: "Apri la richiesta", url: clientJobUrl(payload) },
  }),
  // Pagamento a tappe (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md).
  JOB_STAGE_DONE: (payload, ctx) => ({
    kind: "notification",
    tone: "urgent",
    subject: payload.reminder === true ? `Promemoria: la tappa ${typeof payload.stageNumber === "number" ? payload.stageNumber : ""} aspetta la tua risposta` : `Tappa ${typeof payload.stageNumber === "number" ? payload.stageNumber : ""} finita: confermala`,
    greeting: ctx.name,
    title: payload.reminder === true ? "La tappa aspetta la tua risposta" : "Una tappa del lavoro è finita",
    paragraphs: [
      `**${pro(ctx)}** dice di aver finito la **tappa ${typeof payload.stageNumber === "number" ? payload.stageNumber : ""}** di **${job(ctx)}**.`,
      `Se va bene premi **Va bene, paga la tappa**: addebitiamo **${formatEur(payload.amountEurCents)}** sulla carta dell'acconto. Se non rispondi, lo facciamo da soli ${typeof payload.autoConfirmAt === "string" ? formatDayTime(payload.autoConfirmAt) : "tra 48 ore"}.`,
      "Pagando una tappa accetti la parte di lavoro fatta fin qui (art. 1666 del Codice civile). Se manca qualcosa premi **Non ancora** e scrivi cosa: la tappa torna al professionista.",
    ],
    details: [{ label: `Tappa ${typeof payload.stageNumber === "number" ? payload.stageNumber : ""}`.trim(), value: formatEur(payload.amountEurCents) }],
    // Promemoria (docs/changelog/2026-12-11-lavori-tappe-migliorie.md): stesso pulsante di "Tocca a te".
    cta: payload.reminder === true ? toDoLink(payload, "STAGE", "open", CLIENT_TO_DO_WORDS.answer) : { label: "Controlla la tappa", url: clientJobUrl(payload) },
  }),
  JOB_STAGE_CHARGED: (payload, ctx) => ({
    kind: "notification",
    subject: `Hai pagato la tappa ${typeof payload.stageNumber === "number" ? payload.stageNumber : ""} del lavoro`,
    greeting: ctx.name,
    title: "Tappa pagata",
    paragraphs: [
      `Abbiamo addebitato **${formatEur(payload.amountEurCents)}** per la **tappa ${typeof payload.stageNumber === "number" ? payload.stageNumber : ""}** di **${job(ctx)}** con **${pro(ctx)}**.`,
      "Il resto lo paghi alla fine del lavoro, come sempre con la stessa carta.",
    ],
    details: [
      { label: "Importo", value: formatEur(payload.amountEurCents) },
      ...(str(payload.cardLast4) ? [{ label: "Carta", value: `${str(payload.cardBrand) ?? "Carta"} •••• ${str(payload.cardLast4)}` }] : []),
    ],
    cta: { label: "Apri la richiesta", url: clientJobUrl(payload) },
  }),
  JOB_STAGE_PAYMENT_DUE: (payload, ctx) => ({
    kind: "notification",
    tone: "urgent",
    subject: "Paga la tappa del lavoro",
    greeting: ctx.name,
    title: "La carta non ha pagato la tappa",
    paragraphs: [
      `La banca non ha accettato l'addebito della **tappa ${typeof payload.stageNumber === "number" ? payload.stageNumber : ""}** di **${job(ctx)}** con **${pro(ctx)}**.`,
      "Apri la richiesta e premi **Paga la tappa** per pagarla con una carta.",
    ],
    details: [{ label: "Da pagare", value: formatEur(payload.amountEurCents) }],
    cta: { label: "Paga la tappa", url: clientJobUrl(payload) },
  }),
  JOB_STAGE_PAID: (payload, ctx) => ({
    kind: "notification",
    subject: `Il cliente ha pagato la tappa ${typeof payload.stageNumber === "number" ? payload.stageNumber : ""}`,
    greeting: ctx.name,
    title: "Tappa pagata",
    paragraphs: [
      `Il cliente ha pagato **${formatEur(payload.amountEurCents)}** per la **tappa ${typeof payload.stageNumber === "number" ? payload.stageNumber : ""}** di **${job(ctx)}**.`,
      "I soldi restano bloccati sul tuo conto Stripe fino alla fine del lavoro, come l'acconto: poi partono con il saldo.",
    ],
    cta: { label: "Apri l'agenda", url: `${frontendUrl()}/dashboard/agenda${str(payload.bookingId) ? `?booking=${str(payload.bookingId)}` : ""}` },
  }),
  JOB_STAGE_REJECTED: (payload, ctx) => ({
    kind: "notification",
    tone: "urgent",
    subject: "Il cliente dice che la tappa non è ancora finita",
    greeting: ctx.name,
    title: "Tappa non ancora finita",
    paragraphs: [
      `Il cliente dice che la **tappa ${typeof payload.stageNumber === "number" ? payload.stageNumber : ""}** di **${job(ctx)}** non è ancora finita.`,
      ...(str(payload.note) ? [`Cosa manca, secondo il cliente: "${str(payload.note)}"`] : []),
      "Quando hai finito premi di nuovo **Tappa finita**. Se non siete d'accordo, parlatene in chat.",
    ],
    cta: { label: "Apri l'agenda", url: `${frontendUrl()}/dashboard/agenda${str(payload.bookingId) ? `?booking=${str(payload.bookingId)}` : ""}` },
  }),
  // "Aggiungi al lavoro" (docs/changelog/2026-12-10-lavori-aggiungi-al-lavoro.md).
  JOB_EXTRA_PROPOSED: (payload, ctx) => ({
    kind: "notification",
    tone: "urgent",
    subject: payload.reminder === true ? "Promemoria: una voce in più aspetta la tua risposta" : `Il professionista vuole aggiungere una voce al lavoro`,
    greeting: ctx.name,
    title: payload.reminder === true ? "Aspetta la tua risposta" : "Una voce in più da guardare",
    paragraphs: [
      payload.reminder === true
        ? typeof payload.count === "number" && payload.count > 1
          ? `Da ieri **${pro(ctx)}** aspetta la tua risposta su **${payload.count} voci** da aggiungere a **${job(ctx)}**, tra cui **${str(payload.name) ?? "una voce"}** per **${formatEur(payload.priceEurCents)}**.`
          : `Da ieri **${pro(ctx)}** aspetta la tua risposta: vuole aggiungere **${str(payload.name) ?? "una voce"}** per **${formatEur(payload.priceEurCents)}** a **${job(ctx)}**.`
        : `**${pro(ctx)}** propone di aggiungere **${str(payload.name) ?? "una voce"}** per **${formatEur(payload.priceEurCents)}** a **${job(ctx)}**.`,
      "Apri la richiesta e premi **Accetta** o **No, grazie**: se accetti, la voce entra nella cifra finale del lavoro. Se hai dubbi, scrivigli prima in chat.",
    ],
    details: [{ label: str(payload.name) ?? "Voce", value: formatEur(payload.priceEurCents) }],
    cta: payload.reminder === true ? toDoLink(payload, "EXTRA_ITEM", "open", CLIENT_TO_DO_WORDS.answer) : { label: "Rispondi", url: clientJobUrl(payload) },
  }),
  JOB_EXTRA_ANSWERED: (payload, ctx) => ({
    kind: "notification",
    subject: payload.accepted === true ? `Il cliente accetta: ${str(payload.name) ?? "voce aggiunta"}` : `Il cliente non vuole: ${str(payload.name) ?? "voce aggiunta"}`,
    greeting: ctx.name,
    title: payload.accepted === true ? "Voce accettata" : "Voce non accettata",
    paragraphs: [
      payload.accepted === true
        ? `Il cliente ha accettato **${str(payload.name) ?? "la voce"}** per **${formatEur(payload.priceEurCents)}** in **${job(ctx)}**: la trovi già scritta quando segni il lavoro come terminato.`
        : `Il cliente non vuole aggiungere **${str(payload.name) ?? "la voce"}** a **${job(ctx)}**: il lavoro resta com'era. Se serve, parlatene in chat.`,
    ],
    cta: { label: "Apri l'agenda", url: `${frontendUrl()}/dashboard/agenda${str(payload.bookingId) ? `?booking=${str(payload.bookingId)}` : ""}` },
  }),
  // Il cliente chiede di interrompere un lavoro su più giorni.
  JOB_INTERRUPT_REQUESTED: (payload, ctx) => payload.withdrawal === true ? {
    kind: "notification",
    tone: "urgent",
    subject: payload.reminder === true ? "Promemoria: scrivi quanto vale la parte fatta" : "Fermati: il cliente ci ha ripensato, scrivi la parte fatta",
    greeting: ctx.name,
    title: payload.reminder === true ? "Manca la cifra della parte fatta" : "Ferma il lavoro e scrivi la parte fatta",
    paragraphs: [
      `Il cliente ci ha ripensato${str(payload.withdrawnAt) ? ` (${withdrawnAtLabel(str(payload.withdrawnAt)!)})` : ""}: il lavoro per **${job(ctx)}** si ferma. Per legge può farlo nei primi 14 giorni da quando ha accettato (recesso).`,
      "Ti paga la parte già fatta, materiale già usato compreso. Apri l'appuntamento, premi **Scrivi la parte fatta** e indica quanto vale. La cifra la legge il cliente e dopo non si cambia.",
      `Scrivila oggi, se puoi. Se il cliente ha già pagato di più, i soldi in più vanno restituiti${refundByText(payload)}. Quelli pagati sul sito tornano da soli, quelli dati a te li restituisci tu.`,
    ],
    details: proJobDetails(ctx),
    cta: { label: "Apri l'appuntamento", url: `${frontendUrl()}/dashboard/agenda${str(payload.bookingId) ? `?booking=${encodeURIComponent(str(payload.bookingId)!)}` : ""}` },
  } : ({
    kind: "notification",
    tone: "urgent",
    subject: payload.reminder === true ? "Promemoria: il cliente aspetta una risposta" : "Il cliente chiede di interrompere il lavoro",
    greeting: ctx.name,
    title: payload.reminder === true ? "Il cliente aspetta da ieri" : "Il cliente chiede di fermarsi",
    paragraphs: [
      payload.reminder === true
        ? `Ieri il cliente ha chiesto di interrompere il lavoro per **${job(ctx)}** e aspetta ancora una risposta.`
        : `Il cliente chiede di interrompere il lavoro per **${job(ctx)}**.`,
      "Se siete d'accordo, apri l'appuntamento in Agenda e premi **Interrompi il lavoro**: scrivi quanto vale il lavoro fatto finora e il motivo. Se serve, prima scrivigli in chat.",
    ],
    details: str(payload.note) ? [{ label: "Il cliente scrive", value: str(payload.note)!, long: true }] : undefined,
    cta: { label: "Apri l'agenda", url: `${frontendUrl()}/dashboard/agenda` },
  }),
  PROFESSIONAL_ON_THE_WAY: (_payload, ctx) => ({
    kind: "notification",
    subject: `${pro(ctx)} sta arrivando`,
    greeting: ctx.name,
    title: "Il professionista è in viaggio",
    paragraphs: [`**${pro(ctx)}** sta arrivando per **${job(ctx)}**.`],
    details: jobDetails(ctx),
    cta: { label: "Apri la richiesta", url: `${frontendUrl()}/le-mie-richieste` },
    after: ["Se serve, scrivigli in chat dalla richiesta."],
  }),
  // Ora indicativa di arrivo dentro una fascia lunga (docs/changelog/2026-11-11-fasce-ampie.md).
  BOOKING_ARRIVAL_TIME: (payload, ctx) => {
    const window = typeof payload.arrivalWindow === "string" ? payload.arrivalWindow : null;
    // Online "ti contatta" invece di "arriva" (docs/changelog/2026-11-25-orari-di-arrivo-validi.md).
    const verb = payload.serviceMode === "ONLINE" ? "ti contatta" : "arriva";
    return {
      kind: "notification",
      subject: window ? `${pro(ctx)} ${verb} ${window}` : `${pro(ctx)} ti ha detto verso che ora ${verb}`,
      greeting: ctx.name,
      title: payload.serviceMode === "ONLINE" ? "Ora del contatto" : "Ora di arrivo",
      paragraphs: [window ? `**${pro(ctx)}** ${verb} ${window} per **${job(ctx)}**.` : `**${pro(ctx)}** ti ha detto verso che ora ${verb} per **${job(ctx)}**.`],
      details: jobDetails(ctx),
      cta: { label: "Apri la richiesta", url: `${frontendUrl()}/le-mie-richieste` },
      after: ["È un orario indicativo: se cambia qualcosa, il professionista ti scrive in chat."],
    };
  },
  // Riepilogo della sera prima, senza orario di partenza (§288).
  AGENDA_TOMORROW_SUMMARY: (payload, ctx) => {
    const items = Array.isArray(payload.items) ? payload.items.filter(isSummaryItem) : [];
    const count = items.length;
    const arrivalMissing = typeof payload.arrivalMissing === "number" ? payload.arrivalMissing : 0;
    return {
      kind: "notification",
      subject: count === 1 ? "Domani hai 1 lavoro" : `Domani hai ${count || "dei"} lavori`,
      greeting: ctx.name,
      title: "Il tuo domani",
      paragraphs: [
        ...(count > 0 ? items.map((item) => `**${item.time}** · ${[item.name, item.place].filter(Boolean).join(", ")}${typeof item.jobDay === "string" ? ` · ${item.jobDay}` : ""}`) : ["Domani hai lavori in agenda."]),
        // Più lavori nella stessa fascia lunga senza ora di arrivo (docs/changelog/2026-11-11-fasce-ampie.md).
        ...(arrivalMissing > 0 ? [`**Dì ai clienti verso che ora passi**: ${arrivalMissing === 1 ? "1 cliente non sa" : `${arrivalMissing} clienti non sanno`} ancora a che ora arrivi: scrivila in Oggi, riceveranno una finestra di un’ora.`] : []),
      ],
      cta: arrivalMissing > 0 ? { label: "Scrivi l'ora di arrivo", url: `${frontendUrl()}/dashboard` } : { label: "Apri l'agenda", url: `${frontendUrl()}/dashboard/agenda` },
    };
  },
  TAX_ID_INVALID: (payload, ctx) => {
    const isVat = payload.kind === "PARTITA_IVA";
    return {
      kind: "account",
      subject: isVat ? "Controlla la tua partita IVA" : "Controlla il tuo codice fiscale",
      greeting: ctx.name,
      title: isVat ? "La partita IVA non risulta attiva" : "Non riusciamo a verificare il codice fiscale",
      paragraphs: [
        isVat
          ? "Abbiamo verificato la partita IVA che hai inserito nei dati fiscali e non risulta attiva."
          : "Il codice fiscale che hai inserito nei dati fiscali non risulta valido: forse c'è un errore di battitura.",
        "Finché non lo correggi il tuo profilo non compare nelle ricerche. Se il dato è giusto, scrivici dal modulo Contatti e lo controlliamo insieme.",
      ],
      cta: { label: "Correggi i dati fiscali", url: `${frontendUrl()}/dashboard/fiscale` },
    };
  },
  CONTENT_REPORT_REVERTED: (payload, ctx) => {
    const targetType = payload.targetType as ContentReportTargetType | undefined;
    const what = targetType ? CONTENT_REPORT_TARGET_LABEL[targetType].toLowerCase() : "contenuto";
    const note = str(payload.note);
    return {
      kind: "account",
      subject: "Abbiamo annullato la decisione su un tuo contenuto",
      greeting: ctx.name,
      title: "Decisione annullata",
      paragraphs: [`Abbiamo annullato la decisione su un tuo contenuto (${what}): ora è di nuovo come prima.`, ...(note ? [`**Motivazione:** ${note}`] : [])],
    };
  },
  CONTENT_REPORT_APPEAL_REJECTED: (payload, ctx) => {
    const note = str(payload.note);
    return {
      kind: "account",
      subject: "Esito della tua contestazione",
      greeting: ctx.name,
      title: "Esito della tua contestazione",
      paragraphs: [
        "Abbiamo esaminato la tua contestazione: la decisione resta valida.",
        ...(note ? [`**Motivazione:** ${note}`] : []),
        // scritte-admin: ok (nome ufficiale tra parentesi, DSA artt. 17 e 21)
        "Puoi anche andare dal giudice, o da un ente che aiuta a fare pace senza tribunale (organismo di risoluzione extragiudiziale).",
      ],
    };
  },

  // Abbonamento (docs/CHANGELOG.md §161-§162): addebiti e visibilità.
  SUBSCRIPTION_BONUS_MONTH: (payload, ctx) => ({
    kind: "account",
    subject: "Sorpresa: ti regaliamo un altro mese gratis",
    greeting: ctx.name,
    title: "Un altro mese gratis, offerto da noi",
    paragraphs: [
      "Sappiamo che all'inizio i lavori possono tardare ad arrivare. Per questo ti regaliamo un altro mese gratuito: il tuo profilo resta visibile e continui a ricevere richieste senza pagare nulla.",
    ],
    details: str(payload.date) ? [{ label: "Gratis fino al", value: formatDay(str(payload.date)) }] : undefined,
    cta: subscriptionPage(),
  }),
  // Mesi gratis senza carta che stanno per finire (docs/changelog/2026-10-29-offerta-mesi-gratis.md).
  SUBSCRIPTION_TRIAL_ENDING: (payload, ctx) => {
    const months = typeof payload.freeMonths === "number" ? payload.freeMonths : payload.founder === true ? 3 : 1;
    const what = months === 1 ? "Il tuo mese gratis" : `I tuoi ${months} mesi gratis`;
    return {
      kind: "account",
      subject: `${what} ${months === 1 ? "sta" : "stanno"} per finire`,
      greeting: ctx.name,
      title: `${months === 1 ? "Il mese gratis sta" : `I ${months} mesi gratis stanno`} per finire`,
      paragraphs: [
        `${what} ${months === 1 ? "finisce" : "finiscono"} il **${formatDay(str(payload.date))}**.`,
        "Scegli un livello per restare visibile nelle ricerche e continuare a ricevere richieste.",
      ],
      cta: { label: "Scegli un livello", url: `${frontendUrl()}/dashboard/abbonamento` },
    };
  },
  // Plus proposto una volta sola nei mesi gratis (docs/changelog/2026-11-25-conti-del-mese.md):
  // buona notizia, mai allarme; si spegne in Notifiche → Nuove richieste.
  SUBSCRIPTION_PLUS_SUGGESTED: (payload, ctx) => {
    const requests = typeof payload.requests === "number" ? payload.requests : null;
    const limit = typeof payload.limit === "number" ? payload.limit : null;
    const plusJobs = typeof payload.plusJobs === "number" ? payload.plusJobs : null;
    const until = str(payload.until) ? formatDay(str(payload.until)) : null;
    const amount = typeof payload.amountEurCents === "number" ? payload.amountEurCents : null;
    const monthly = typeof payload.monthlyEurCents === "number" ? payload.monthlyEurCents : null;
    const price =
      amount !== null && monthly !== null
        ? amount > 0
          ? `Passare a Plus adesso costa ${formatEur(amount)} + IVA${str(payload.quoteUntil) ? ` fino al ${formatDay(str(payload.quoteUntil))}` : ""}, poi ${formatEur(monthly)} al mese + IVA.`
          : `Passare a Plus adesso non costa nulla, poi ${formatEur(monthly)} al mese + IVA.`
        : null;
    return {
      kind: "notification",
      subject: "Ti arrivano tante richieste",
      greeting: ctx.name,
      title: "Ti arrivano tante richieste",
      paragraphs: [
        requests !== null && limit !== null
          ? `In questo periodo hai ricevuto **${requests} richieste**, ma nei mesi gratis puoi accettare ${limit} lavori${until ? ` fino al ${until}` : ""}.`
          : "In questo periodo hai ricevuto più richieste dei lavori che puoi accettare nei mesi gratis.",
        `${plusJobs !== null ? `Con Plus ne accetti ${plusJobs} al mese.` : "Con Plus ne accetti di più."}${price ? ` ${price}` : ""} Se ti bastano, non devi fare nulla.`,
      ],
      cta: { label: "Vedi i livelli", url: `${frontendUrl()}/dashboard/abbonamento#livelli` },
    };
  },
  SUBSCRIPTION_LIMIT_NEAR: (payload, ctx) => {
    const used = typeof payload.used === "number" ? payload.used : null;
    const limit = typeof payload.limit === "number" ? payload.limit : null;
    const until = str(payload.until) ? formatDay(str(payload.until)) : null;
    return {
      kind: "account",
      subject: "Ti stai avvicinando ai lavori compresi nel tuo livello",
      greeting: ctx.name,
      title: "Quasi al limite",
      paragraphs: [
        used !== null && limit !== null
          ? `Hai già **${used} lavori accettati su ${limit}** compresi nel tuo livello${until ? ` fino al ${until}` : ""}.`
          : "Ti stai avvicinando ai lavori accettati compresi nel tuo livello.",
        // Al limite si resta nella ricerca (decisione dell'utente, docs/CHANGELOG.md §362).
        "Quando li finisci resti nella ricerca e ricevi le richieste, ma per mandare preventivi dovrai passare al livello superiore: in Abbonamento trovi quanto costa adesso.",
      ],
      cta: subscriptionPage(),
    };
  },
  SUBSCRIPTION_LIMIT_REACHED: (payload, ctx) => {
    const tier = str(payload.tierLabel) ?? "Base";
    const until = str(payload.until) ? formatDay(str(payload.until)) : null;
    return {
      kind: "account",
      tone: "urgent",
      subject: `Hai finito i lavori di ${tier}`,
      greeting: ctx.name,
      title: `Hai finito i lavori di ${tier}`,
      paragraphs: [
        "Hai usato tutti i lavori compresi nel tuo livello. Il tuo profilo resta nella ricerca e continui a ricevere le richieste, ma per mandare un preventivo o rispondere a una richiesta nuova passa al livello superiore.",
        `I lavori già presi e i preventivi già mandati restano validi.${until ? ` I lavori ripartono il **${until}**.` : ""}`,
      ],
      cta: subscriptionPage(),
    };
  },
  SUBSCRIPTION_PAUSED: (payload, ctx) => ({
    kind: "account",
    tone: "urgent",
    subject: "Il tuo account è in pausa",
    greeting: ctx.name,
    title: "Account in pausa",
    paragraphs:
      // Mesi gratis senza la carta (docs/changelog/2026-10-29-offerta-mesi-gratis.md).
      payload.reason === "PAYMENT_FAILED"
        ? [
            "Il rinnovo del tuo abbonamento non è stato pagato: finché il pagamento non passa il tuo profilo non compare nelle ricerche e non ricevi nuove richieste.",
            "Cambia la carta dalla pagina Abbonamento, con \"Cambia la carta\": appena l'addebito riesce torni visibile.",
          ]
        : payload.reason === "CARD_NEEDED"
        ? [
            "Per usare i mesi gratis serve la carta: finché non la aggiungi il tuo profilo non compare nelle ricerche e non ricevi nuove richieste.",
            "Oggi non paghi nulla. Alla fine dei mesi gratis parte Base a 19 € + IVA al mese, e puoi annullare quando vuoi.",
          ]
        : [
            payload.reason === "SUBSCRIPTION_ENDED"
              ? "Il tuo abbonamento è concluso: il tuo profilo non compare più nelle ricerche e non ricevi nuove richieste."
              : "I tuoi mesi gratis sono finiti: il tuo profilo non compare più nelle ricerche e non ricevi nuove richieste.",
            "Scegli un livello per renderlo di nuovo visibile e operativo.",
          ],
    cta:
      payload.reason === "CARD_NEEDED"
        ? { label: "Attiva i mesi gratis", url: `${frontendUrl()}/dashboard/abbonamento` }
        : payload.reason === "PAYMENT_FAILED"
          ? { label: "Cambia la carta", url: `${frontendUrl()}/dashboard/abbonamento` }
          : { label: "Scegli un livello", url: `${frontendUrl()}/dashboard/abbonamento` },
  }),
  SUBSCRIPTION_FREE_MONTHS_STARTED: (payload, ctx) => {
    const date = formatDay(str(payload.date));
    return {
      kind: "account",
      subject: "I tuoi mesi gratis sono attivi",
      greeting: ctx.name,
      title: "Mesi gratis attivi",
      paragraphs: [
        `Abbiamo salvato la tua carta: oggi non hai pagato nulla. I mesi gratis durano fino al **${date}**, poi parte Base in automatico ogni mese.`,
        "Ti avvisiamo una settimana prima del primo addebito. Puoi annullare quando vuoi dalla pagina Abbonamento, anche prima della fine dei mesi gratis: non ti addebitiamo nulla.",
      ],
      details: typeof payload.amountEurCents === "number" ? [{ label: "Dopo i mesi gratis", value: `${formatEur(payload.amountEurCents)} al mese + IVA, dal ${date}` }] : undefined,
      cta: subscriptionPage(),
    };
  },
  // Mesi gratis una volta per persona o impresa (docs/changelog/2026-11-02-collaudo-recensioni-abusi.md).
  SUBSCRIPTION_FREE_MONTHS_USED: (payload, ctx) => {
    const until = str(payload.date) ? `Fino al lancio del **${formatDay(str(payload.date))}**` : "Fino al lancio";
    const launched = payload.launched === true;
    const card = payload.card === true;
    const amount = typeof payload.amountEurCents === "number" ? `${formatEur(payload.amountEurCents)} al mese + IVA` : "al prezzo indicato";
    return {
      kind: "account",
      subject: "I mesi gratis li hai già avuti",
      greeting: ctx.name,
      title: "Mesi gratis già usati",
      paragraphs: [
        "I mesi gratis spettano una volta per persona o impresa. Con questa partita IVA o questo codice fiscale li hai già avuti con un account che hai chiuso, quindi a questo account non si applicano.",
        card
          ? launched
            ? `Da oggi parte Base, ${amount}, sulla carta che hai dato. Se non vuoi continuare puoi annullare dalla pagina Abbonamento.`
            : `${until} non paghi nulla. Da quel giorno parte Base, ${amount}, sulla carta che hai dato. Puoi annullare prima dalla pagina Abbonamento: non ti addebitiamo nulla.`
          : launched
            ? "Per restare visibile nelle ricerche scegli un livello dalla pagina Abbonamento."
            : `${until} non paghi nulla. Da quel giorno, per restare visibile, scegli un livello dalla pagina Abbonamento.`,
        "Se pensi che sia un errore, scrivici da Contatti.",
      ],
      cta: subscriptionPage(),
    };
  },
  SUBSCRIPTION_RENEWING: (payload, ctx) => {
    const tier = str(payload.tierLabel) ?? "";
    const date = formatDay(str(payload.date));
    if (payload.freeMonthsEnding === true) {
      // Primo addebito dopo i mesi gratis: importo, data e come annullare (regole Visa e Mastercard).
      return {
        kind: "account",
        subject: `I tuoi mesi gratis finiscono il ${date}`,
        greeting: ctx.name,
        title: "Finiscono i mesi gratis",
        paragraphs: [
          `I tuoi mesi gratis finiscono il **${date}**. Da quel giorno parte ${tier || "Base"} in automatico, ogni mese, sulla carta che hai dato.`,
          "Se non vuoi continuare puoi annullare dalla pagina Abbonamento prima di quella data: non ti addebitiamo nulla.",
        ],
        details: typeof payload.amountEurCents === "number" ? [{ label: "Primo addebito", value: `${formatEur(payload.amountEurCents)} al mese + IVA, il ${date}` }] : undefined,
        cta: subscriptionPage(),
      };
    }
    return {
      kind: "account",
      subject: `Il tuo abbonamento ${tier} si rinnova il ${date}`.replace(/\s+/g, " "),
      greeting: ctx.name,
      title: "Rinnovo in arrivo",
      paragraphs: [
        `Il tuo abbonamento ${tier} si rinnova automaticamente il **${date}**.`.replace(/\s+/g, " "),
        "Se non vuoi rinnovarlo puoi annullarlo dalla pagina Abbonamento: resta attivo fino a quella data.",
      ],
      details: typeof payload.amountEurCents === "number" ? [{ label: "Importo", value: `${formatEur(payload.amountEurCents)} ${payload.interval === "YEAR" ? "all'anno" : "al mese"} + IVA` }] : undefined,
      cta: subscriptionPage(),
    };
  },
  SUBSCRIPTION_RENEWED: (payload, ctx) => {
    const tier = str(payload.tierLabel) ?? "";
    return {
      kind: "account",
      subject: `Abbonamento ${tier} rinnovato`.replace(/\s+/g, " "),
      greeting: ctx.name,
      title: "Abbonamento rinnovato",
      paragraphs: [
        `Abbiamo rinnovato il tuo abbonamento ${tier}. Grazie per continuare con noi!`.replace(/\s+/g, " "),
        ...(payload.invoice === true ? ["La fattura è in Fatture e documenti, nella tua area."] : []),
      ],
      detailsTitle: "Il tuo pagamento",
      details: subscriptionReceiptDetails(payload, tier),
      cta: subscriptionPage(),
      secondaryLink: payload.invoice === true ? documentsLink() : undefined,
      after: subscriptionManageNote(payload),
    };
  },
  // Livello scelto o quota di passaggio pagati (collaudo E-13).
  SUBSCRIPTION_PAID: (payload, ctx) => {
    const tier = str(payload.tierLabel) ?? "";
    const amount = typeof payload.amountEurCents === "number" ? formatEur(payload.amountEurCents) : null;
    const what = payload.upgradeFee === true ? `il passaggio al livello ${tier}` : `l'abbonamento ${tier}`;
    return {
      kind: "account",
      subject: `Pagamento ricevuto${amount ? `: ${amount}` : ""}`,
      greeting: ctx.name,
      title: "Pagamento ricevuto",
      paragraphs: [
        `Abbiamo ricevuto il pagamento per ${what}${amount ? `: **${amount}**, IVA compresa` : ""}. Grazie!`.replace(/\s+/g, " "),
        payload.invoice === true
          ? "La fattura è già in Fatture e documenti, nella tua area."
          : "La fattura la trovi in Fatture e documenti, nella tua area, appena è pronta.",
      ],
      detailsTitle: "Il tuo pagamento",
      details: subscriptionReceiptDetails(payload, payload.upgradeFee === true ? `Passaggio a ${tier}`.trim() : tier),
      cta: subscriptionPage(),
      secondaryLink: documentsLink(),
      after: subscriptionManageNote(payload),
    };
  },
  // Recesso entro 14 giorni (docs/changelog/2026-11-26-recesso-abbonamento.md).
  // Ricevuta del recesso su supporto durevole (art. 54-bis, comma 6): contenuto, data e ora dell'invio.
  SUBSCRIPTION_WITHDRAWAL_RECEIVED: (payload, ctx) => {
    const sentAt = str(payload.sentAt);
    const when = sentAt ? `il ${formatLongDate(sentAt)} alle ${new Date(sentAt).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" })}` : "oggi";
    const refundBy = str(payload.refundBy);
    return {
      kind: "account",
      subject: "Recesso ricevuto: abbonamento chiuso",
      greeting: ctx.name,
      title: "Recesso ricevuto",
      paragraphs: [
        `Abbiamo ricevuto ${when} il tuo recesso dal contratto di abbonamento ${str(payload.tierLabel) ?? ""}. Il recesso vale da quel momento: l'abbonamento è chiuso e il tuo profilo non compare più nelle ricerche.`.replace(/\s+/g, " "),
        ...(str(payload.reason) ? [`Motivo che hai scritto: ${str(payload.reason)}`] : []),
        typeof payload.refundEurCents === "number" && payload.refundEurCents > 0
          ? `Il rimborso previsto è di **${formatEur(payload.refundEurCents)}**, IVA compresa: quanto hai pagato meno la parte già usata. Arriva sulla carta usata per pagare${refundBy ? ` entro il ${formatLongDate(refundBy)}` : " entro 14 giorni"}.`
          : "Hai già usato tutto il periodo pagato: non c'è nulla da rimborsare.",
        "Tieni questa email come ricevuta del recesso. Puoi scegliere di nuovo un livello quando vuoi dalla pagina Abbonamento.",
      ],
      cta: subscriptionPage(),
    };
  },
  // Ricevuta del ripensamento su un lavoro (art. 54-bis c. 6, docs/changelog/2026-12-23-ripensamento-14-giorni-recedi.md): non si spegne.
  JOB_WITHDRAWAL_RECEIVED: (payload, ctx) => {
    const started = payload.started === true;
    const refund = typeof payload.refundEurCents === "number" && payload.refundEurCents > 0 ? payload.refundEurCents : 0;
    return {
      kind: "account",
      subject: `Ricevuta: ci hai ripensato, ${started ? "il lavoro si ferma" : "lavoro annullato"}`,
      greeting: ctx.name,
      title: started ? "Recesso ricevuto: il lavoro si ferma" : "Recesso ricevuto: lavoro annullato",
      paragraphs: [
        started
          ? `Il lavoro si ferma adesso. **${pro(ctx)}** scrive quanto vale la parte già fatta e ti avvisiamo appena c'è la cifra. Paghi solo quella, mai più del preventivo.`
          : `Il lavoro è annullato e non paghi niente. Abbiamo avvisato **${pro(ctx)}**.`,
        ...(refund ? [`I **${formatEurCents(refund)}** che hai pagato online ti tornano tutti sulla carta${refundByText(payload)}. Non devi fare nulla.`] : []),
        ...(started && payload.paidOnline === true ? [`Se quello che hai pagato online è più della parte fatta, la differenza ti torna sulla carta${refundByText(payload)}.`] : []),
        ...(started ? ["Se la cifra non ti sembra giusta, lo segnali dalla richiesta."] : []),
        ...(payload.paidOnline === true ? [] : [`Se gli avevi già dato dei soldi di persona, ${started ? "quelli in più te li deve" : "te li deve"} restituire${refundByText(payload)}.`]),
      ],
      detailsTitle: "La tua ricevuta",
      details: jobDetails(ctx, [
        { label: "Cosa hai comunicato", value: `Recedo dal contratto con ${pro(ctx)} per ${job(ctx)}.`, long: true },
        ...(str(payload.sentAt) ? [{ label: "Ricevuto", value: withdrawnAtLabel(str(payload.sentAt)!) }] : []),
      ]),
      cta: { label: "Apri la richiesta", url: clientJobUrl(payload) },
      after: ["Conserva questa email: è la prova che ci hai ripensato in tempo."],
    };
  },
  ADMIN_JOB_WITHDRAWAL_LATE: (payload) => ({
    kind: "notification",
    tone: "urgent",
    subject: "Recesso di un cliente ancora da chiudere",
    title: "Recesso di un cliente ancora da chiudere",
    paragraphs: [
      payload.waitingForProfessional === true
        ? `**${str(payload.businessName) ?? "Un professionista"}** non ha ancora scritto quanto vale la parte di lavoro fatta. Sentilo: finché non lo fa, al cliente non torna niente.`
        : `Il rimborso di un lavoro di **${str(payload.businessName) ?? "un professionista"}** non è ancora arrivato al cliente. Controllalo in Pagamenti.`,
      `La legge vuole che i soldi tornino al cliente${refundByText(payload)}.`,
    ],
    cta: { label: payload.waitingForProfessional === true ? "Apri i lavori" : "Apri Pagamenti", url: `${frontendUrl()}${payload.waitingForProfessional === true ? "/admin/lavori" : "/admin/pagamenti"}` },
  }),
  SUBSCRIPTION_WITHDRAWAL_DONE: (payload, ctx) => ({
    kind: "account",
    subject: "Rimborso del recesso approvato",
    greeting: ctx.name,
    title: "Rimborso approvato",
    paragraphs: [
      `Abbiamo chiuso il tuo recesso dall'abbonamento ${str(payload.tierLabel) ?? ""}: l'abbonamento è chiuso e il tuo profilo non compare nelle ricerche.`.replace(/\s+/g, " "),
      typeof payload.refundEurCents === "number" && payload.refundEurCents > 0
        ? `Ti rimborsiamo **${formatEur(payload.refundEurCents)}** sulla carta: arrivano in 5-10 giorni lavorativi. La nota di credito la trovi in Fatture e documenti.`
        : "Non c'è nulla da rimborsare: il periodo pagato era già stato usato.",
      "Puoi scegliere di nuovo un livello quando vuoi dalla pagina Abbonamento.",
    ],
    cta: subscriptionPage(),
  }),
  // Non parte più dal 2/12/2026: il recesso non si rifiuta (art. 54-bis,
  // docs/changelog/2026-12-02-recesso-54-bis.md). Resta per gli avvisi già inviati.
  SUBSCRIPTION_WITHDRAWAL_REJECTED: (payload, ctx) => ({
    kind: "account",
    subject: "La tua richiesta di recesso non è stata accolta",
    greeting: ctx.name,
    title: "Richiesta di recesso non accolta",
    paragraphs: [
      `Abbiamo guardato la tua richiesta di recesso dall'abbonamento ${str(payload.tierLabel) ?? ""} e non possiamo accoglierla.`.replace(/\s+/g, " "),
      ...(str(payload.reason) ? [`Motivo: ${str(payload.reason)}`] : []),
      "L'abbonamento resta attivo. Puoi annullare il rinnovo quando vuoi dalla pagina Abbonamento. Se non sei d'accordo, rispondi a questa email.",
    ],
    cta: subscriptionPage(),
  }),
  SUBSCRIPTION_ENDING: (payload, ctx) => {
    const tier = str(payload.tierLabel) ?? "";
    const date = formatDay(str(payload.date));
    return {
      kind: "account",
      subject: `Il tuo abbonamento finisce il ${date}`,
      greeting: ctx.name,
      title: "Il tuo abbonamento sta per finire",
      paragraphs: [
        `Hai annullato l'abbonamento ${tier}: resta attivo fino al **${date}**, poi il tuo profilo non comparirà più nelle ricerche.`.replace(/\s+/g, " "),
        "Puoi riattivarlo in qualsiasi momento dalla pagina Abbonamento.",
      ],
      cta: subscriptionPage(),
    };
  },
  SUBSCRIPTION_PAYMENT_FAILED: (payload, ctx) => {
    // Ultimo avviso, 3 giorni prima della chiusura (docs/changelog/2026-11-08-abbonamento-chiusure-e-rinnovi.md).
    const closesOn = str(payload.closesOn);
    if (closesOn) {
      return {
        kind: "account",
        tone: "urgent",
        subject: "Ultimo avviso: il tuo abbonamento sta per chiudersi",
        greeting: ctx.name,
        title: "Rinnovo ancora da pagare",
        paragraphs: [
          `Non siamo ancora riusciti ad addebitare il rinnovo e il tuo profilo è in pausa. Se entro ${ilGiorno(formatDay(closesOn))} il pagamento non riesce, l'abbonamento si chiude e per tornare visibile dovrai sceglierne uno nuovo.`,
          "Cambia la carta dalla pagina Abbonamento, con \"Cambia la carta\": il prossimo tentativo userà quella nuova.",
        ],
        cta: subscriptionPage(),
      };
    }
    return {
    kind: "account",
    tone: "urgent",
    subject: "Pagamento dell'abbonamento non riuscito",
    greeting: ctx.name,
    title: "Pagamento non riuscito",
    paragraphs: [
      "Non siamo riusciti ad addebitare l'abbonamento sulla tua carta. Riproveremo nei prossimi giorni.",
      `Controlla la carta o cambiala dalla pagina Abbonamento, con "Cambia la carta": se entro domani il pagamento non riesce, il profilo va in pausa finché non passa, e dopo ${PAST_DUE_GRACE_DAYS} giorni l'abbonamento si chiude.`,
    ],
    cta: subscriptionPage(),
    };
  },
  // Documenti del mese (docs/CHANGELOG.md §378): stesso riepilogo della
  // pagina, col totale in cima. I mesi gratis compaiono a 0 €.
  MONTHLY_DOCUMENTS_READY: (payload, ctx) => {
    const month = str(payload.monthLabel) ?? "del mese";
    const lines = Array.isArray(payload.lines)
      ? payload.lines.flatMap((line) => {
          if (!line || typeof line !== "object") return [];
          const l = line as Record<string, unknown>;
          return typeof l.label === "string" && typeof l.amountEurCents === "number" ? [{ label: l.label, value: formatEur(l.amountEurCents) }] : [];
        })
      : [];
    return {
      kind: "account",
      subject: `I tuoi documenti di ${month}`,
      greeting: ctx.name,
      title: `Documenti di ${month}`,
      paragraphs: [
        typeof payload.totalEurCents === "number"
          ? `Questo mese ti abbiamo addebitato **${formatEur(payload.totalEurCents)}** in tutto, IVA compresa.`
          : "Il riepilogo del mese è pronto.",
        "Fatture ed estratto sono nella pagina Fatture e documenti, da scaricare o girare al commercialista.",
      ],
      details: lines.length > 0 ? lines : undefined,
      cta: { label: "Apri Fatture e documenti", url: `${frontendUrl()}/dashboard/documenti` },
    };
  },
};

/** Tipi di notifica che partono anche via email. */
export const NOTIFICATION_EMAIL_TYPES: ReadonlySet<string> = new Set(Object.keys(BUILDERS));

export function notificationEmail(type: string, payload: Payload, ctx: NotificationEmailContext): EmailContent | null {
  const builder = BUILDERS[type];
  const content = builder ? builder(payload, ctx) : null;
  return content ? withDescription(content, ctx) : null;
}

/**
 * Descrizione dell'intervento in ogni email che riguarda una richiesta, per
 * capire subito di quale si tratta (richiesta esplicita dell'utente,
 * docs/CHANGELOG.md §228): nel riquadro, dopo "Lavoro" se c'è. Il
 * professionista la vede già prima dell'accettazione, quindi non è un dato
 * di contatto (CLAUDE.md §5 punto 9).
 */
function withDescription(content: EmailContent, ctx: NotificationEmailContext): EmailContent {
  const row = descriptionDetail(ctx.description)[0];
  if (!row) return content;
  const details = content.details ?? [];
  const jobIndex = details.findIndex((d) => d.label === "Lavoro");
  return {
    ...content,
    details: jobIndex >= 0 ? [...details.slice(0, jobIndex + 1), row, ...details.slice(jobIndex + 1)] : [row, ...details],
  };
}

/** Contesto vuoto, per i tipi che non riguardano un lavoro. */
export const EMPTY_EMAIL_CONTEXT: NotificationEmailContext = {
  name: null,
  category: null,
  city: null,
  businessName: null,
  when: null,
  proposedWhen: null,
};

type SummaryItem = { time: string; name: string | null; place: string | null; jobDay?: string };

function isSummaryItem(value: unknown): value is SummaryItem {
  return !!value && typeof value === "object" && typeof (value as Record<string, unknown>).time === "string";
}

/**
 * Messaggi in chat non letti (docs/CHANGELOG.md §332): un'email sola per
 * conversazione, mandata da `ChatMessageEmailsService` solo se dopo qualche
 * minuto chi riceve non li ha ancora visti sul sito. Fuori da `BUILDERS`,
 * che partono subito con la notifica. Mai il testo del messaggio: si legge
 * sul sito, dove valgono le regole sui dati di contatto (CLAUDE.md §5 punto 9).
 */
export function chatMessageEmail(
  type: "TIMELINE_MESSAGE_FROM_CLIENT" | "TIMELINE_MESSAGE_FROM_PROFESSIONAL",
  count: number,
  ctx: NotificationEmailContext,
  url: string,
  /** Foto della richiesta: la prima, piccola nel riquadro (docs/changelog/2026-11-03-foto-richiesta-nei-messaggi.md). */
  requestPhotoUrls: string[] = [],
): EmailContent {
  const fromClient = type === "TIMELINE_MESSAGE_FROM_CLIENT";
  const firstPhoto = requestPhotos(requestPhotoUrls)?.images[0];
  const who = fromClient ? "Il cliente" : pro(ctx);
  const messages = count > 1 ? `${count} messaggi` : "un messaggio";
  return withDescription(
    {
      kind: "notification",
      subject: fromClient ? `${count > 1 ? "Nuovi messaggi" : "Nuovo messaggio"} dal cliente per ${job(ctx)}` : `${pro(ctx)} ti ha scritto`,
      greeting: ctx.name,
      title: count > 1 ? "Nuovi messaggi in chat" : "Nuovo messaggio in chat",
      paragraphs: [`**${who}** ti ha scritto ${messages} per **${job(ctx)}**.`],
      details: fromClient ? jobDetails({ ...ctx, businessName: null }) : jobDetails(ctx),
      cta: { label: count > 1 ? "Leggi i messaggi" : "Leggi il messaggio", url },
      ...(firstPhoto ? { detailImages: { label: "Foto", images: [firstPhoto] } } : {}),
    },
    ctx,
  );
}

/**
 * Riassunto delle email rimandate
 * (docs/changelog/2026-10-29-notifiche-email-riassunto-e-notte.md): alle 19
 * le novità senza fretta della giornata, alle 7 quelle arrivate di notte.
 * Una riga per avviso, ognuna apre il suo punto del sito. Si manda solo con
 * almeno due avvisi: con uno parte la sua email normale, con nessuno niente.
 */
export function heldEmailsSummary(
  items: { time: string; subject: string; url?: string }[],
  ctx: { name: string | null; morning: boolean; today?: boolean; leads?: { urgent: number } },
  siteUrl: string,
): EmailContent {
  // Solo nuove richieste (le richieste già aperte in zona al primo profilo, o
  // quelle arrivate di notte): un conteggio e un pulsante, non un elenco che
  // con tante richieste diventava lunghissimo
  // (docs/changelog/2026-11-19-completa-profilo-migliorie.md, scelta di Luca).
  if (ctx.leads) {
    const urgent = ctx.leads.urgent > 0 ? ` (${ctx.leads.urgent === 1 ? "1 urgente" : `${ctx.leads.urgent} urgenti`})` : "";
    return {
      kind: "notification",
      subject: `Ci sono ${items.length} richieste nella tua zona`,
      preheader: "Clienti vicino a te aspettano un preventivo.",
      greeting: ctx.name,
      title: `Ci sono ${items.length} richieste nella tua zona${urgent}`,
      paragraphs: ["Clienti vicino a te aspettano un preventivo: aprile e rispondi a quelle che ti interessano."],
      cta: { label: "Vedi le richieste", url: `${siteUrl}/dashboard/richieste` },
      after: ["Se preferisci le email subito, puoi sceglierlo dalle preferenze di notifica."],
    };
  }
  // Promemoria del mattino al professionista tutti insieme (docs/changelog/2026-11-19-email-del-mattino.md).
  if (ctx.today) {
    return {
      kind: "notification",
      subject: `Le cose di oggi: ${items.length} promemoria`,
      preheader: items.slice(0, 2).map((item) => item.subject).join(" · "),
      greeting: ctx.name,
      title: "Le cose di oggi",
      paragraphs: ["I promemoria della mattina, in un'unica email."],
      detailsTitle: `${items.length} promemoria`,
      details: items.map((item) => ({ label: item.time, value: item.subject, ...(item.url ? { url: item.url } : {}) })),
      cta: { label: "Apri Oggi", url: `${siteUrl}/dashboard` },
    };
  }
  const when = ctx.morning ? "della notte" : "di oggi";
  return {
    kind: "notification",
    subject: `${items.length} novità ${when}`,
    preheader: items.slice(0, 2).map((item) => item.subject).join(" · "),
    greeting: ctx.name,
    title: `Le novità ${when}`,
    paragraphs: [
      ctx.morning
        ? "Di notte non ti mandiamo email: ecco cosa è arrivato mentre dormivi."
        : "Gli avvisi senza fretta di oggi, in un'unica email.",
    ],
    detailsTitle: `${items.length} avvisi`,
    details: items.map((item) => ({ label: item.time, value: item.subject, ...(item.url ? { url: item.url } : {}) })),
    cta: { label: "Apri il sito", url: siteUrl },
    after: ["Se preferisci le email subito, puoi sceglierlo dalle preferenze di notifica."],
  };
}
