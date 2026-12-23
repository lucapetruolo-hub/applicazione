import { isItalianHoliday } from "./agendaTools";
import { wallClockNow } from "./appointmentTime";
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
