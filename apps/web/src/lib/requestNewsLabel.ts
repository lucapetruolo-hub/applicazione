import type { RequestStage } from "./requestStage";

/**
 * Etichetta delle schede in "Richieste e lavori" (professionista) e "Le mie
 * richieste" (cliente): dice cosa è successo invece di "Novità"
 * (docs/changelog/2026-11-30-etichetta-cosa-e-successo.md). "N novità" se le
 * cose arrivate sono diverse, "Novità" se il tipo non ha una parola sua,
 * "Da leggere" se la scheda è stata segnata a mano. `needsAction` = chiede di
 * fare qualcosa: colore delle scadenze invece di quello delle notizie.
 */
export type RequestNews = { text: string; needsAction: boolean };

type Entry = readonly [text: string, needsAction?: boolean];

const PROFESSIONAL_NEWS: Record<string, Entry> = {
  TIMELINE_MESSAGE_FROM_CLIENT: ["Nuovo messaggio"],
  QUOTE_ACCEPTED: ["Preventivo accettato"],
  QUOTE_REJECTED: ["Preventivo rifiutato"],
  QUOTE_NOT_CHOSEN: ["Scelto un altro"],
  REQUEST_WITHDRAWN: ["Richiesta ritirata"],
  // Cambi del cliente prima del preventivo (docs/changelog/2026-12-01-cambiare-orario-richiesta.md).
  REQUEST_SLOT_CHANGED: ["Orario cambiato"],
  REQUEST_EDITED: ["Richiesta modificata"],
  QUOTE_DATE_PROPOSED: ["Data proposta", true],
  BOOKING_DATE_CHANGE_UNANSWERED: ["Data proposta", true],
  QUOTE_DATE_CONFIRMED_BY_CLIENT: ["Data confermata"],
  QUOTE_DATE_REJECTED_BY_CLIENT: ["Data rifiutata", true],
  BOOKING_CLIENT_CONFIRMED: ["Confermato dal cliente"],
  BOOKING_CLIENT_CANT_COME: ["Il cliente non può", true],
  BOOKING_CLIENT_CANT_COME_UNDONE: ["Il cliente ci sarà"],
  BOOKING_CANCELED_BY_CLIENT: ["Annullato dal cliente"],
  BOOKING_REOPENED_BY_CLIENT: ["Riaperto dal cliente"],
  JOB_DEPOSIT_PAID: ["Acconto pagato"],
  JOB_BALANCE_PAID: ["Saldo pagato"],
  JOB_PAYOUT_SENT: ["Pagamento inviato"],
  JOB_INVOICE_REQUESTED: ["Fattura richiesta", true],
  JOB_ISSUE_REPORTED: ["Problema segnalato", true],
  JOB_ISSUE_INFO_REQUESTED: ["Problema segnalato", true],
  JOB_ISSUE_DEADLINE_REMINDER: ["Problema segnalato", true],
  JOB_ISSUE_ESCALATED: ["Problema segnalato", true],
  JOB_ISSUE_AUTO_ESCALATED: ["Problema segnalato", true],
  JOB_ISSUE_UNRESOLVED: ["Problema segnalato", true],
  JOB_ISSUE_SETTLED: ["Problema risolto"],
  JOB_TO_CLOSE: ["Da chiudere", true],
  JOB_CLOSE_REMINDER: ["Da chiudere", true],
  NEW_REVIEW: ["Nuova recensione"],
};

const CLIENT_NEWS: Record<string, Entry> = {
  TIMELINE_MESSAGE_FROM_PROFESSIONAL: ["Nuovo messaggio"],
  NEW_QUOTE: ["Nuovo preventivo", true],
  QUOTE_UPDATED: ["Preventivo aggiornato", true],
  QUOTE_WITHDRAWN: ["Preventivo ritirato"],
  QUOTE_DATE_CHANGED: ["Data proposta", true],
  BOOKING_DATE_CHANGE_UNANSWERED: ["Data proposta", true],
  QUOTE_DATE_CONFIRMED: ["Data confermata"],
  QUOTE_DATE_REJECTED: ["Data rifiutata"],
  QUOTE_DEPOSIT_REFUNDED: ["Acconto rimborsato"],
  LEAD_DECLINED: ["Un professionista non può"],
  GUIDED_REQUEST_EXPIRED: ["Richiesta scaduta"],
  REQUEST_MATCHED_LATER: ["Professionista trovato"],
  WAITING_REQUEST_STILL_NEEDED: ["Ti serve ancora?", true],
  REQUEST_CHOICE_REMINDER: ["Hai trovato qualcuno?", true],
  PROFESSIONAL_ON_THE_WAY: ["In arrivo"],
  JOB_DAY_DONE: ["Si continua domani"],
  JOB_DATES_UPDATED: ["Calendario aggiornato"],
  JOB_INTERRUPT_REQUESTED: ["Chiede di interrompere", true],
  JOB_NEXT_DAY_REMINDER: ["Domani si continua"],
  JOB_DAY_SKIP_REQUESTED: ["Un giorno non c'è", true],
  JOB_DAY_SKIP_ANSWERED: ["Risposta sul giorno"],
  JOB_EXTRA_PROPOSED: ["Voce da guardare", true],
  JOB_EXTRA_ANSWERED: ["Risposta sulla voce"],
  JOB_STAGE_DONE: ["Tappa da confermare", true],
  JOB_STAGE_CHARGED: ["Tappa pagata"],
  JOB_STAGE_PAYMENT_DUE: ["Tappa da pagare", true],
  JOB_STAGE_PAID: ["Tappa pagata"],
  JOB_STAGE_REJECTED: ["Tappa non ancora finita", true],
  BOOKING_ARRIVAL_TIME: ["Orario di arrivo"],
  JOB_COMPLETED: ["Lavoro terminato"],
  JOB_WITHDRAWAL_RECEIVED: ["Recesso ricevuto"],
  JOB_EARLY_DONE_ASKED: ["Conferma richiesta", true],
  JOB_CONFIRM_REMINDER: ["Da confermare", true],
  JOB_AUTO_CONFIRMED: ["Lavoro confermato"],
  JOB_DOCUMENT_READY: ["Documento pronto"],
  REVIEW_REMINDER: ["Da recensire", true],
  BOOKING_CANCELED_BY_PROFESSIONAL: ["Annullato dal professionista"],
  BOOKING_REOPENED_BY_PROFESSIONAL: ["Riaperto"],
  JOB_ISSUE_REFUND_OFFERED: ["Rimborso proposto", true],
};

const REQUEST_EDIT_TYPES = new Set(["REQUEST_SLOT_CHANGED", "REQUEST_EDITED"]);

const PLURAL: Record<string, string> = { "Nuovo messaggio": "Nuovi messaggi", "Nuovo preventivo": "Nuovi preventivi" };

function describe(types: readonly string[], table: Record<string, Entry>): RequestNews {
  const entries = types.map((type) => table[type] ?? (["Novità"] as Entry));
  const texts = new Set(entries.map(([text]) => text));
  const needsAction = entries.some(([, action]) => Boolean(action));
  if (texts.size === 1) {
    const text = [...texts][0]!;
    return { text: types.length > 1 ? (PLURAL[text] ?? text) : text, needsAction };
  }
  return { text: `${types.length} novità`, needsAction };
}

/** Scheda del professionista: "Nuovo" resta solo su una richiesta da preventivare. */
export function professionalNews({
  stage,
  types,
  markedUnread,
  isOpen,
  chatSeen,
}: {
  stage: RequestStage;
  /** Tipi delle notifiche non lette di questa richiesta, dal più recente. */
  types: readonly string[];
  /** "Segna come da leggere" dal menu. */
  markedUnread: boolean;
  /** Scheda aperta: un messaggio si vede già sul pulsante "Messaggi". */
  isOpen: boolean;
  /** Conversazione già aperta in questa pagina: il numero su "Messaggi" è sparito. */
  chatSeen: boolean;
}): RequestNews | null {
  if (types.length === 0 && !markedUnread) return null;
  // "Orario cambiato" solo su una richiesta già vista: mai aperta resta "Nuovo"
  // (scelta di Luca, docs/changelog/2026-12-01-cambiare-orario-richiesta.md).
  if (stage === "da_quotare" && (markedUnread || !types.every((type) => REQUEST_EDIT_TYPES.has(type)))) return { text: "Nuovo", needsAction: false };
  if (markedUnread) return { text: "Da leggere", needsAction: false };
  if (chatSeen) return null;
  if (isOpen && types.every((type) => type === "TIMELINE_MESSAGE_FROM_CLIENT")) return null;
  return describe(types, PROFESSIONAL_NEWS);
}

/**
 * Novità che ripetono la fase già scritta nella pillola della scheda del
 * cliente ("Preventivo ricevuto" e "Nuovo preventivo"): l'etichetta non si
 * mostra, la pillola basta.
 */
const CLIENT_SAME_AS_STAGE: Partial<Record<RequestStage, readonly string[]>> = {
  in_attesa: ["NEW_QUOTE"],
  completata: ["JOB_COMPLETED"],
  annullata: ["BOOKING_CANCELED_BY_PROFESSIONAL"],
  scaduta: ["GUIDED_REQUEST_EXPIRED"],
};

/** Scheda del cliente. Senza tipi (aggiornamento arrivato sul lavoro) resta "Novità". */
export function clientNews({ stage, types, markedUnread }: { stage: RequestStage; types: readonly string[]; markedUnread: boolean }): RequestNews | null {
  if (markedUnread && types.length === 0) return { text: "Da leggere", needsAction: false };
  if (types.length === 0) return { text: "Novità", needsAction: false };
  const sameAsStage = CLIENT_SAME_AS_STAGE[stage];
  if (sameAsStage && types.every((type) => sameAsStage.includes(type))) return markedUnread ? { text: "Da leggere", needsAction: false } : null;
  return describe(types, CLIENT_NEWS);
}
