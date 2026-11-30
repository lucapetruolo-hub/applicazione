import type { RequestStage } from "./requestStage";

/**
 * Etichetta della scheda in "Richieste e lavori" del professionista
 * (docs/changelog/2026-11-30-etichetta-cosa-e-successo.md): "Nuovo" solo su
 * una richiesta da preventivare; dopo dice cosa è successo, "Novità" se il
 * tipo non ha una parola sua, "N novità" se le cose arrivate sono diverse,
 * "Da leggere" se la scheda è stata segnata a mano.
 */
const NEWS_BY_TYPE: Record<string, string> = {
  TIMELINE_MESSAGE_FROM_CLIENT: "Nuovo messaggio",
  QUOTE_ACCEPTED: "Preventivo accettato",
  QUOTE_REJECTED: "Preventivo rifiutato",
  QUOTE_NOT_CHOSEN: "Scelto un altro",
  REQUEST_WITHDRAWN: "Richiesta ritirata",
  QUOTE_DATE_PROPOSED: "Data proposta",
  BOOKING_DATE_CHANGE_UNANSWERED: "Data proposta",
  QUOTE_DATE_CONFIRMED_BY_CLIENT: "Data confermata",
  QUOTE_DATE_REJECTED_BY_CLIENT: "Data rifiutata",
  BOOKING_CLIENT_CONFIRMED: "Confermato dal cliente",
  BOOKING_CLIENT_CANT_COME: "Il cliente non può",
  BOOKING_CLIENT_CANT_COME_UNDONE: "Il cliente ci sarà",
  BOOKING_CANCELED_BY_CLIENT: "Annullato dal cliente",
  BOOKING_REOPENED_BY_CLIENT: "Riaperto dal cliente",
  JOB_DEPOSIT_PAID: "Acconto pagato",
  JOB_BALANCE_PAID: "Saldo pagato",
  JOB_PAYOUT_SENT: "Pagamento inviato",
  JOB_INVOICE_REQUESTED: "Fattura richiesta",
  JOB_ISSUE_REPORTED: "Problema segnalato",
  JOB_ISSUE_INFO_REQUESTED: "Problema segnalato",
  JOB_ISSUE_ESCALATED: "Problema segnalato",
  JOB_ISSUE_AUTO_ESCALATED: "Problema segnalato",
  JOB_ISSUE_UNRESOLVED: "Problema segnalato",
  JOB_ISSUE_SETTLED: "Problema risolto",
  JOB_TO_CLOSE: "Da chiudere",
  JOB_CLOSE_REMINDER: "Da chiudere",
  NEW_REVIEW: "Nuova recensione",
};

const CHAT_MESSAGE = "TIMELINE_MESSAGE_FROM_CLIENT";

export function requestNewsLabel({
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
}): string | null {
  if (types.length === 0 && !markedUnread) return null;
  if (stage === "da_quotare") return "Nuovo";
  if (markedUnread) return "Da leggere";
  if (chatSeen) return null;
  const onlyMessages = types.every((type) => type === CHAT_MESSAGE);
  if (onlyMessages) {
    if (isOpen) return null;
    return types.length > 1 ? "Nuovi messaggi" : "Nuovo messaggio";
  }
  const labels = new Set(types.map((type) => NEWS_BY_TYPE[type] ?? "Novità"));
  if (labels.size === 1) return [...labels][0]!;
  return `${types.length} novità`;
}
