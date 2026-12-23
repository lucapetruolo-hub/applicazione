import { isItalianHoliday } from "./agendaTools";
import { formatAppointmentDate, wallClockNow } from "./appointmentTime";
import { MOVING_CATEGORY, movingWork } from "./movingWork";
import type { ProfessionalTraderStatus } from "./fiscalCompleteness";

/**
 * Ripensamento di 14 giorni (recesso) sui lavori accettati dal sito
 * (docs/changelog/2026-12-23-ripensamento-14-giorni-soldi.md, decisioni di
 * Luca del 23/12/2026). Il contratto si fa a distanza: se il cliente è un
 * consumatore e chi lavora ha la partita IVA, entro 14 giorni
 * dall'accettazione il cliente può ripensarci senza motivo e senza penale
 * (artt. 45, 52 e 56 del Codice del consumo). Una sola fonte per frasi,
 * promemoria e soldi.
 */
export const WITHDRAWAL_DAYS = 14;

/** Perché su un lavoro il ripensamento non c'è. */
export type NoWithdrawalReason =
  /** Chi lavora da privato non è un professionista per il Codice del consumo (Luca, scelta 5: no). */
  | "PRIVATE"
  /** Assistenza all'infanzia (art. 47 lett. a). */
  | "CHILDCARE"
  /** Trasporto di beni con una data fissata (art. 59 lett. n). */
  | "TRANSPORT";

/**
 * Perché il ripensamento non vale, o null se vale. Nel dubbio vale: negarlo a
 * chi ce l'ha è l'errore più grave. Le urgenze seguono la regola di tutti
 * (Luca, scelta 4). `traderStatus` è quello pubblico (`publicTraderStatusOf`).
 */
export function noWithdrawalReason(job: {
  traderStatus: ProfessionalTraderStatus | null | undefined;
  categorySlug: string | null | undefined;
  description: string | null | undefined;
}): NoWithdrawalReason | null {
  if (job.traderStatus === "PRIVATE") return "PRIVATE";
  if (job.categorySlug === "babysitter") return "CHILDCARE";
  if (job.categorySlug === MOVING_CATEGORY && movingWork(job.description ?? "").kind === "TRANSPORT") return "TRANSPORT";
  return null;
}

/**
 * Ultimo momento per ripensarci: la fine del 14° giorno dopo l'accettazione,
 * in orario "di parete" italiano come `scheduledAt`. Se cade di sabato,
 * domenica o in un giorno di festa si arriva al primo giorno lavorativo
 * (art. 3 c. 4 del Regolamento CEE 1182/71, richiamato dal considerando 41
 * della direttiva 2011/83).
 */
export function withdrawalEnd(acceptedAt: Date = new Date()): Date {
  const end = wallClockNow(acceptedAt);
  end.setUTCHours(23, 59, 0, 0);
  end.setUTCDate(end.getUTCDate() + WITHDRAWAL_DAYS);
  while (end.getUTCDay() === 0 || end.getUTCDay() === 6 || isItalianHoliday(end.toISOString().slice(0, 10))) {
    end.setUTCDate(end.getUTCDate() + 1);
  }
  return end;
}

/** Fine del ripensamento per un lavoro accettato adesso, o null se non c'è. */
export function withdrawalUntilFor(job: Parameters<typeof noWithdrawalReason>[0], acceptedAt: Date = new Date()): Date | null {
  return noWithdrawalReason(job) ? null : withdrawalEnd(acceptedAt);
}

/**
 * Detto al professionista con partita IVA accanto alla scelta "Resta a me": la
 * maggior parte dei lavori si fa entro i 14 giorni, quindi di solito non si applica.
 */
export const WITHDRAWAL_KEEP_DEPOSIT_NOTE =
  "Se il cliente annulla nei primi 14 giorni da quando ha accettato, l'acconto gli torna sempre, anche all'ultimo: per legge può ripensarci.";

/** Parte del prezzo che può restare al professionista se il cliente annulla tardi (Luca, 23/12/2026; artt. 33 e 1384 c.c.). */
export const MAX_KEPT_DEPOSIT_PERCENT = 30;

/**
 * Quanto resta al professionista di quello che il cliente ha pagato online:
 * al massimo il 30% del prezzo più basso, il resto torna. Senza prezzo noto
 * si tiene conto solo di quanto pagato.
 */
export function keptDepositEurCents(paidEurCents: number, priceMinEurCents: number | null | undefined): number {
  const paid = Math.max(0, paidEurCents);
  if (!priceMinEurCents || priceMinEurCents <= 0) return paid;
  return Math.min(paid, Math.round((priceMinEurCents * MAX_KEPT_DEPOSIT_PERCENT) / 100));
}

// ---- Prima di accettare (docs/changelog/2026-12-23-ripensamento-14-giorni-accettazione.md) ----

/** "giovedì 7 gennaio": l'ultimo giorno per ripensarci. */
export function withdrawalDayLabel(until: Date | string): string {
  return formatAppointmentDate(until, { weekday: "long", day: "numeric", month: "long" });
}

/** In vista sopra "Accetta" (art. 49 c. 1 lett. h). */
export function withdrawalRightLine(until: Date | string): string {
  return `Hai 14 giorni per ripensarci: fino a ${withdrawalDayLabel(until)}. Per legge si chiama recesso.`;
}

/**
 * Il lavoro inizia mentre il cliente può ancora ripensarci: serve la sua
 * richiesta espressa (artt. 51 c. 8 e 59 lett. a), altrimenti chi lavora
 * rischia di non essere pagato.
 */
export function needsEarlyStartRequest(start: Date | string, withdrawalUntil: Date | string | null | undefined): boolean {
  return !!withdrawalUntil && new Date(start).getTime() <= new Date(withdrawalUntil).getTime();
}

/** Casella da spuntare, mai già spuntata: le parole che restano salvate sul lavoro. */
export const EARLY_START_REQUEST_TEXT =
  "Chiedo di iniziare prima che finiscano i 14 giorni per ripensarci. So che a lavoro finito non posso più ripensarci e che, se ci ripenso a metà, pago la parte già fatta.";
/** La stessa per una voce aggiunta al lavoro, che è un accordo nuovo con i suoi 14 giorni. */
export const EXTRA_ITEM_EARLY_START_TEXT =
  "Chiedo di farla subito, prima dei 14 giorni per ripensarci. So che, una volta fatta, non posso più ripensarci.";
export const EARLY_START_REQUIRED_MESSAGE = "Per iniziare prima dei 14 giorni spunta la casella, oppure proponi una data più avanti.";
export const EXTRA_ITEM_EARLY_START_REQUIRED_MESSAGE = "Per accettare questa voce spunta la casella.";

/** Come si fa e cosa si paga: nella "i" accanto alla riga e, per esteso, nell'email di conferma. */
export const WITHDRAWAL_HOW_TEXT =
  "Prima che il lavoro inizi premi \"Annulla il lavoro\" nella tua richiesta: non paghi niente e quello che hai pagato online ti torna. A lavoro iniziato scrivi al professionista in chat: paghi solo la parte già fatta. A lavoro finito non puoi più ripensarci, se avevi chiesto di iniziare prima.";

/** Modulo tipo di recesso (allegato I, parte B, del Codice del consumo), da mandare al professionista: usarlo non è obbligatorio. */
export function withdrawalFormText(seller: { name: string; address?: string | null; email?: string | null }): string {
  const to = [seller.name, seller.address, seller.email].filter(Boolean).join(", ");
  return `A ${to}: con la presente notifico il recesso dal mio contratto per il servizio (descrizione del lavoro), ordinato il (data). Nome, indirizzo, firma (solo se su carta) e data.`;
}

/** Chi esegue il lavoro, con i contatti che la legge chiede prima di accettare (art. 49 c. 1 lett. b e c). */
export type QuoteSellerContacts = { name: string; vatNumber: string | null; /** Sede; per una ditta individuale solo la città, mai la residenza. */ address: string | null; phone: string | null; email: string | null };
