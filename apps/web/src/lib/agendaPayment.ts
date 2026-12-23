import { formatEurCents, formatServicePriceRange, quotePriceTotals, type ProfessionalBooking } from "@professionisti/shared";

/**
 * Pagamento nel riquadro dell'appuntamento (docs/CHANGELOG.md §288), a righe
 * come un conto (richiesta di Luca, docs/changelog/2026-11-19-pagamento-in-agenda.md):
 * totale del preventivo, pagato online, quello che resta. `strong` è la riga
 * che interessa di più adesso (quanto resta da incassare), `done` una cifra già pagata.
 */
export type AgendaPaymentRow = { label: string; value: string; strong?: boolean; done?: boolean };
export type AgendaPayment = { rows: AgendaPaymentRow[]; note: string; paid: boolean };

type BookingPaymentInput = Pick<ProfessionalBooking, "status" | "items" | "finalAmountEurCents" | "payment" | "jobStages" | "withdrawnAt">;

/**
 * Pagamento a tappe (docs/changelog/2026-12-11-lavori-tappe-migliorie.md): una riga per ogni
 * tappa pagata, sotto l'acconto. `paidEurCents` le comprende già, quindi l'acconto è il resto.
 */
function stageRows(booking: BookingPaymentInput, paid: number): { depositPaid: number; rows: AgendaPaymentRow[] } {
  const stages = (booking.jobStages ?? []).filter((st) => st.status === "PAID").sort((a, b) => a.number - b.number);
  const stagesPaid = stages.reduce((sum, st) => sum + st.amountEurCents, 0);
  return {
    depositPaid: Math.max(0, paid - stagesPaid),
    rows: stages.map((st) => ({ label: `Tappa ${st.number} pagata online`, value: formatEurCents(st.amountEurCents), done: true })),
  };
}

function quoteRange(items: BookingPaymentInput["items"], minusCents = 0): string | null {
  if (items.length === 0) return null;
  const { totalMinEurCents, totalMaxEurCents } = quotePriceTotals(items);
  if (totalMaxEurCents === 0) return null;
  return formatServicePriceRange(Math.max(0, totalMinEurCents - minusCents), Math.max(0, totalMaxEurCents - minusCents));
}

// Col saldo diretto le righe dicono da dove arriva ogni cifra, come nella scheda del lavoro
// (docs/changelog/2026-12-01-riquadro-pagamenti.md): l'acconto passa dal sito, il saldo no.
const SITE_DEPOSIT = "Acconto online, dal sito";
const DIRECT_BALANCE = "Saldo, in mano dal cliente";
const SPLIT_NOTE = "L'acconto ti arriva in banca dal sito, meno la trattenuta. Il saldo te lo dà il cliente: non passa dal sito.";

export function agendaPayment(booking: BookingPaymentInput): AgendaPayment {
  const payment = booking.payment;
  const online = payment?.method === "ONLINE";
  const paid = payment?.paidEurCents ?? 0;
  const rows: AgendaPaymentRow[] = [];

  // Ci ha ripensato: il resto del preventivo non è più da incassare (docs/changelog/2026-12-23-ripensamento-14-giorni-recedi.md).
  if (booking.status === "CONFIRMED" && booking.withdrawnAt) {
    const quoted = quoteRange(booking.items);
    if (quoted) rows.push({ label: "Il preventivo era", value: quoted });
    if (paid > 0) rows.push({ label: "Pagato online", value: formatEurCents(paid), done: true });
    return { rows, note: `Ti paga solo la parte già fatta: la cifra la scrivi tu.${online && !payment?.balanceDirect ? "" : " Ti paga direttamente il cliente, non passa dal sito."}`, paid: false };
  }

  if (online && payment?.balanceDirect && paid > 0) {
    if (booking.status === "COMPLETED" && booking.finalAmountEurCents !== null) {
      rows.push({ label: "Importo finale", value: formatEurCents(booking.finalAmountEurCents) });
      rows.push({ label: SITE_DEPOSIT, value: formatEurCents(paid), done: true });
      const direct = payment.directBalanceEurCents ?? Math.max(0, booking.finalAmountEurCents - paid);
      if (direct > 0) rows.push({ label: DIRECT_BALANCE, value: formatEurCents(direct), strong: true });
      return { rows, note: SPLIT_NOTE, paid: true };
    }
    const total = quoteRange(booking.items);
    if (total) rows.push({ label: "Totale del preventivo", value: total });
    rows.push({ label: SITE_DEPOSIT, value: formatEurCents(paid), done: true });
    const rest = quoteRange(booking.items, paid);
    if (rest) rows.push({ label: DIRECT_BALANCE, value: rest, strong: true });
    return { rows, note: SPLIT_NOTE, paid: true };
  }

  if (booking.status === "COMPLETED" && booking.finalAmountEurCents !== null) {
    rows.push({ label: "Importo finale", value: formatEurCents(booking.finalAmountEurCents) });
    if (!online) return { rows, note: "Pagamento diretto: ti paga il cliente.", paid: false };
    if (paid > 0) {
      const staged = stageRows(booking, paid);
      if (staged.rows.length > 0) {
        // A lavoro finito `paidEurCents` comprende anche il saldo: acconto, tappe, saldo, ognuno con la sua riga.
        const deposit = Math.min(staged.depositPaid, payment?.depositEurCents ?? staged.depositPaid);
        rows.push({ label: "Acconto pagato online", value: formatEurCents(deposit), done: true });
        rows.push(...staged.rows);
        if (staged.depositPaid > deposit) rows.push({ label: "Saldo pagato online", value: formatEurCents(staged.depositPaid - deposit), done: true });
      } else rows.push({ label: "Pagato online", value: formatEurCents(paid), done: true });
    }
    const due = payment?.balanceDueEurCents ?? 0;
    if (due > 0) {
      rows.push({ label: payment?.balanceDirect ? "Resta da incassare" : "Resta da pagare online", value: formatEurCents(due), strong: true });
      return { rows, note: payment?.balanceDirect ? "Il saldo te lo paga il cliente." : "Il saldo lo paga il cliente online.", paid: false };
    }
    if (payment?.balanceDirect && payment.directBalanceEurCents) rows.push({ label: "Saldo diretto", value: formatEurCents(payment.directBalanceEurCents) });
    return { rows, note: payment?.balanceDirect ? "Pagato: acconto online, saldo diretto." : "Pagato tutto online.", paid: true };
  }

  const total = quoteRange(booking.items);
  if (total) rows.push({ label: "Totale del preventivo", value: total });
  if (!online) return { rows, note: "Pagamento diretto: ti paga il cliente a fine lavoro.", paid: false };

  if (paid > 0) {
    const staged = stageRows(booking, paid);
    rows.push({ label: "Acconto pagato online", value: formatEurCents(staged.depositPaid), done: true });
    rows.push(...staged.rows);
    const rest = quoteRange(booking.items, paid);
    if (rest) rows.push({ label: "Resta a fine lavoro", value: rest, strong: true });
    return { rows, note: payment?.balanceDirect ? "Il saldo te lo paga il cliente a fine lavoro." : "Il saldo lo paga online a fine lavoro.", paid: true };
  }
  if (payment?.depositEurCents) rows.push({ label: "Acconto online da pagare", value: formatEurCents(payment.depositEurCents), strong: true });
  return { rows, note: "Acconto online non ancora pagato: il lavoro si conferma col pagamento.", paid: false };
}
