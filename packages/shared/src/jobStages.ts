/**
 * Pagamento a tappe nei lavori lunghi (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md,
 * proposta B7 dello studio sui lavori di più giorni). Tra l'acconto e il saldo
 * il professionista può mettere fino a 2 tappe, ciascuna una percentuale del
 * prezzo minimo (come l'acconto): a ogni tappa dice "Tappa finita", il cliente
 * conferma o passano 48 ore e si addebita quella parte sulla carta
 * dell'acconto. Codice civile art. 1666: la parte pagata si presume accettata.
 * Si accende con JOB_STAGES_ENABLED sull'API, spento finché l'avvocato non
 * risponde (domanda A51).
 */

/** Giorni di lavoro minimi perché il preventivo possa avere le tappe. */
export const JOB_STAGES_MIN_DAYS = 5;
/** Tappe al massimo tra acconto e saldo. */
export const MAX_JOB_STAGES = 2;
export const MIN_STAGE_PERCENT = 10;
/** Acconto e tappe insieme lasciano almeno questa parte al saldo. */
export const MIN_BALANCE_PERCENT_WITH_STAGES = 10;
/** Ore che il cliente ha per rispondere a "Tappa finita" prima dell'addebito. */
export const STAGE_AUTO_CONFIRM_HOURS = 48;

export type JobStageStatus = "PENDING" | "DONE" | "AWAITING_PAYMENT" | "PAID" | "CANCELED";

export interface JobStage {
  id: string;
  number: number;
  percent: number;
  amountEurCents: number;
  status: JobStageStatus;
  doneAt: string | null;
  autoConfirmAt: string | null;
  paidAt: string | null;
  rejectNote: string | null;
}

/** Errore da mostrare nel modulo del preventivo, o null se le tappe vanno bene. */
export function stagePercentsError(stagePercents: readonly number[], depositPercent: number): string | null {
  if (stagePercents.length === 0) return null;
  if (stagePercents.length > MAX_JOB_STAGES) return `Al massimo ${MAX_JOB_STAGES} tappe.`;
  if (stagePercents.some((p) => !Number.isInteger(p) || p < MIN_STAGE_PERCENT)) return `Ogni tappa vale almeno il ${MIN_STAGE_PERCENT}%.`;
  const total = depositPercent + stagePercents.reduce((s, p) => s + p, 0);
  if (total > 100 - MIN_BALANCE_PERCENT_WITH_STAGES) {
    return `Acconto e tappe insieme arrivano al ${total}%: lascia almeno il ${MIN_BALANCE_PERCENT_WITH_STAGES}% per il saldo alla fine.`;
  }
  return null;
}

/** Importo di ogni tappa: percentuale sul prezzo minimo, come l'acconto. */
export function stageAmountsEurCents(quoteMinEurCents: number, stagePercents: readonly number[]): number[] {
  return stagePercents.map((p) => Math.round((quoteMinEurCents * p) / 100));
}

/** Il preventivo può avere le tappe: lavoro di almeno 5 giorni con il pagamento tutto online offerto. */
export function jobStagesAllowed(input: { workDays: number; paymentOptions: readonly string[] }): boolean {
  return input.workDays >= JOB_STAGES_MIN_DAYS && input.paymentOptions.includes("ONLINE");
}

/** Riga del piano dei pagamenti: "Acconto 30% · Tappa 1 40% · Saldo alla fine". */
export function stagePlanLine(depositPercent: number, stagePercents: readonly number[]): string {
  const parts = [`Acconto ${depositPercent}% all'accettazione`, ...stagePercents.map((p, i) => `tappa ${i + 1} ${p}% durante il lavoro`), "saldo alla fine"];
  return parts.join(" · ");
}

/** La prossima tappa da fare o in corso, in ordine. */
export function currentStage<T extends { number: number; status: JobStageStatus }>(stages: readonly T[]): T | null {
  return [...stages].sort((a, b) => a.number - b.number).find((s) => s.status !== "PAID" && s.status !== "CANCELED") ?? null;
}
