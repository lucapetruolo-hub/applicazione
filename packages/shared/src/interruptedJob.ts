import { trimEndChars } from "./trimEnd";
import { formatEur, formatEurRange } from "./professionals";

/**
 * Riga sotto "Interrotto" per il cliente: chi l'ha interrotto, quando, perché
 * e quanto chiede per il lavoro fatto (seconda prova alla cieca del
 * 17/12/2026, Luca sì il 18/12: "non so chi l'ha fermato né cosa succede ai
 * soldi", docs/changelog/2026-12-18-migliorie-prova-alla-cieca.md).
 * L'interruzione la fa sempre il professionista, anche quando la chiede il
 * cliente (docs/changelog/2026-12-09-lavori-piu-giorni-interrompere.md).
 */
const ROME_DAY = new Intl.DateTimeFormat("it-IT", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Rome" });

export function interruptedJobText(input: {
  businessName: string;
  interruptedAt: string;
  askedByClient: boolean;
  reason: string | null;
  finalAmountEurCents: number | null;
  quoteMinEurCents: number;
  quoteMaxEurCents: number;
}): string {
  const who = `${input.businessName} ha interrotto il lavoro ${ROME_DAY.format(new Date(input.interruptedAt))}${input.askedByClient ? ", come avevi chiesto" : ""}.`;
  const reason = input.reason?.trim() ? ` Motivo: "${trimEndChars(input.reason.trim(), ". ")}".` : "";
  const quote = input.quoteMinEurCents > 0 || input.quoteMaxEurCents > 0 ? formatEurRange(input.quoteMinEurCents, input.quoteMaxEurCents) : null;
  const money =
    input.finalAmountEurCents != null
      ? ` Per il lavoro fatto chiede ${formatEur(input.finalAmountEurCents)}${quote ? `, al posto di ${quote} del preventivo` : ""}.`
      : "";
  return `${who}${reason}${money}`;
}
