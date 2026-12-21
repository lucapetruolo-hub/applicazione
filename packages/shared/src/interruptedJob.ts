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
  // "con le sue parole": il motivo lo scrive il professionista, e il cliente si leggeva
  // in terza persona ("La cliente deve…", quinta prova alla cieca, Luca sì il 21/12,
  // docs/changelog/2026-12-21-annulla-date-prezzo-motivo.md).
  const reason = input.reason?.trim() ? ` Il motivo, con le sue parole: "${trimEndChars(input.reason.trim(), ". ")}".` : "";
  const quote = input.quoteMinEurCents > 0 || input.quoteMaxEurCents > 0 ? formatEurRange(input.quoteMinEurCents, input.quoteMaxEurCents) : null;
  const money =
    input.finalAmountEurCents != null
      ? ` Per il lavoro fatto chiede ${formatEur(input.finalAmountEurCents)}${quote ? `, al posto di ${quote} del preventivo` : ""}.`
      : "";
  return `${who}${reason}${money}`;
}

/**
 * Come e quando si paga un lavoro interrotto, e se l'acconto è già compreso
 * (terza prova alla cieca del 18/12/2026, Luca sì il 20/12,
 * docs/changelog/2026-12-20-lavoro-interrotto-pagamento.md). Segue quello che
 * fa davvero la chiusura del lavoro (`OnlineMoneyService.afterCompletion`):
 * - diretto: si paga al professionista, il sito non tiene soldi;
 * - acconto online e saldo diretto: l'acconto è compreso, il resto al professionista;
 * - online con saldo in attesa (`balanceAutoChargeAt`): carta dell'acconto
 *   quando il cliente conferma, o da sola alla scadenza se non segnala un problema;
 * - online con saldo da pagare: con il pulsante "Paga il saldo";
 * - pagato più dell'importo: la differenza torna sulla carta.
 */
const ROME_TIME = new Intl.DateTimeFormat("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" });
const romeDayTime = (iso: string) => `${ROME_DAY.format(new Date(iso))} alle ${ROME_TIME.format(new Date(iso))}`;

export type InterruptedPayment = {
  method: "ONLINE" | "DIRECT";
  balanceDirect: boolean;
  directBalanceEurCents: number | null;
  depositEurCents: number | null;
  paidEurCents: number;
  refundedEurCents: number;
  refundWaitingEurCents: number;
  finalAmountEurCents: number | null;
  balanceDueEurCents: number;
  balanceAutoChargeAt: string | null;
};

/** "Ricci S.r.l." a fine frase non prende un secondo punto. */
const toName = (businessName: string) => (businessName.endsWith(".") ? businessName : `${businessName}.`);

export function interruptedPaymentText(payment: InterruptedPayment | null, businessName: string, clientConfirmed = false): string | null {
  if (!payment || payment.method === "DIRECT") return `Non paghi nulla sul sito: lo paghi direttamente a ${toName(businessName)}`;
  if (payment.finalAmountEurCents == null) return null;
  const paid = payment.paidEurCents;
  const what = payment.depositEurCents != null && payment.depositEurCents === paid ? `L'acconto di ${formatEur(paid)} che hai già pagato online` : `I ${formatEur(paid)} che hai già pagato online`;
  const giveBack = paid - payment.finalAmountEurCents;
  if (giveBack > 0) {
    const covers = what.startsWith("L'") ? "copre" : "coprono";
    return `${what} ${covers} tutto il lavoro: la differenza, ${formatEur(giveBack)}, torna sulla tua carta in 5-10 giorni lavorativi.`;
  }
  const included = `${what} ${what.startsWith("L'") ? "è compreso" : "sono compresi"} in questa cifra`;
  if (payment.balanceDirect) {
    const rest = payment.directBalanceEurCents ?? Math.max(0, payment.finalAmountEurCents - paid);
    return rest > 0 ? `${included}: il resto, ${formatEur(rest)}, lo paghi direttamente a ${toName(businessName)}` : `${included}: non devi pagare altro.`;
  }
  if (payment.balanceDueEurCents <= 0) return `${included}: non devi pagare altro.`;
  const rest = formatEur(payment.balanceDueEurCents);
  if (payment.balanceAutoChargeAt) {
    // Già confermato: la carta aspetta solo la scadenza (`chargeHeldBalance`).
    return clientConfirmed
      ? `${included}. Il resto, ${rest}, lo addebitiamo sulla stessa carta ${romeDayTime(payment.balanceAutoChargeAt)}, se non segnali un problema prima.`
      : `${included}. Il resto, ${rest}, lo addebitiamo sulla stessa carta quando confermi, o da solo ${romeDayTime(payment.balanceAutoChargeAt)} se non segnali un problema prima.`;
  }
  return `${included}. Il resto, ${rest}, lo paghi online con il pulsante "Paga il saldo" qui sotto.`;
}
