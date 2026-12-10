import { describe, expect, it, vi } from "vitest";
import { formatEurCents, statementCsv, statementOnlineNote, statementOnlineTileNote, toJobPaymentSummary } from "@professionisti/shared";
import { StatementsService } from "./statements.service";
import { CourtesyCopyService } from "./courtesy-copy.service";

/**
 * Estratto del mese con rimborsi, contestazioni in banca e soldi bloccati
 * (collaudo G-12, G-14, G-15): le cifre vengono da `toJobPaymentSummary`,
 * come la scheda del lavoro e "Pagamenti online".
 */
const oct = (day: number) => new Date(Date.UTC(2026, 9, day, 10));

const booking = (name: string) => ({
  finalAmountEurCents: null as number | null,
  scheduledAt: oct(1),
  recipientName: null,
  recipientSurname: null,
  client: { name, surname: null },
  courtesyDocument: null,
  quote: { invoiceRequest: null, guidedRequest: { description: "Lavoro", category: { label: "Idraulico" } } },
});

function payment(id: string, name: string, over: Record<string, unknown>) {
  return {
    id,
    paymentMethod: "MANOVIA",
    balanceDirect: false,
    onlineStage: "DEPOSIT_PAID",
    depositEurCents: null,
    paidEurCents: 0,
    refundedEurCents: 0,
    platformFeeEurCents: 0,
    stripeFeeEurCents: 0,
    netAmountEurCents: 0,
    releaseDueAt: null,
    releasedAt: null,
    balanceUnpaidAt: null,
    stripeDestinationAccountId: "acct_1",
    payoutPendingEurCents: 0,
    payoutSentEurCents: 0,
    payoutSentAt: null,
    payoutPaidAt: null,
    payoutFailedAt: null,
    stripeDisputeId: null,
    stripeDisputeStatus: null,
    stripeDisputedAt: null,
    stripeDisputeClosedAt: null,
    ...over,
    booking: booking(name),
  };
}

const hold = (jobPayment: ReturnType<typeof payment>, paid: number, fee: number, at: Date) => ({
  jobPaymentId: jobPayment.id,
  jobPayment,
  kind: "HOLD",
  grossEurCents: fee,
  taxableEurCents: Math.round(fee / 1.22),
  vatEurCents: fee - Math.round(fee / 1.22),
  paymentEurCents: paid,
  description: "Acconto online",
  dedupeKey: `HOLD:pi_${jobPayment.id}`,
  occurredAt: at,
  invoice: null,
});

describe("estratto del mese: rimborsi, contestazioni e soldi bloccati", () => {
  const refunded = payment("f15", "Ugo", { onlineStage: "REFUNDED", paidEurCents: 4000, refundedEurCents: 4000, releasedAt: oct(12) });
  const disputed = payment("f22", "Paola", { paidEurCents: 8000, stripeDisputeId: "dp_1", stripeDisputeStatus: "needs_response", stripeDisputedAt: oct(20) });
  const blocked = payment("f13", "Bruno", { onlineStage: "PAID", paidEurCents: 38000 });
  const lost = payment("f30", "Lia", { onlineStage: "REFUNDED", paidEurCents: 5000, refundedEurCents: 5000, releasedAt: oct(25), stripeDisputeId: "dp_2", stripeDisputeStatus: "lost", stripeDisputedAt: oct(15), stripeDisputeClosedAt: oct(25) });
  blocked.booking.finalAmountEurCents = 38000;
  const online = [refunded, disputed, blocked, lost];

  function build() {
    const prisma = {
      platformFeeEntry: { findMany: vi.fn().mockResolvedValue([hold(refunded, 4000, 342, oct(10)), hold(disputed, 8000, 684, oct(11)), hold(blocked, 38000, 3245, oct(5)), hold(lost, 5000, 427, oct(9))]) },
      jobPayment: {
        findMany: vi.fn((args: { where: { paymentMethod?: string; payoutPaidAt?: unknown } }) =>
          Promise.resolve(args.where.paymentMethod === "MANOVIA" ? online : []),
        ),
      },
      invoice: { findMany: vi.fn().mockResolvedValue([]), findFirst: vi.fn().mockResolvedValue(null) },
      professionalFiscalProfile: { findUnique: vi.fn().mockResolvedValue({ entityType: "PRIVATE" }) },
      auditLog: { findMany: vi.fn().mockResolvedValue([{ entityId: "f15", oldValue: "0", newValue: "4000", createdAt: oct(12) }]) },
    };
    const invoices = { activeIssuer: vi.fn().mockResolvedValue(null) };
    return new StatementsService(prisma as never, {} as never, invoices as never, {} as never);
  }

  it("rimborso con la sua riga, contestazione fuori dai totali, bloccati come in Pagamenti online", async () => {
    const { statement, csvRows } = await build().build("pro-1", "2026-10");
    const row = (id: string) => statement.rows.find((r) => r.jobPaymentId === id)!;

    // G-12: il rimborso ha la sua riga e non è più "In arrivo sul tuo conto".
    expect(row("f15")).toMatchObject({ onlineEurCents: 4000, refundsEurCents: 4000, payoutNote: "Rimborsato al cliente" });
    expect(row("f30")).toMatchObject({ refundsEurCents: 5000, payoutNote: "Contestazione persa: soldi tornati al cliente" });
    const csv = statementCsv(csvRows);
    expect(csv).toContain("Rimborso al cliente;Idraulico, Lavoro;;Ugo;-40,00");
    expect(csv).toContain("Contestazione in banca persa: soldi tornati al cliente;Idraulico, Lavoro;;Lia;-50,00");

    // G-15: la contestazione aperta è scritta e resta fuori da "Pagato online" e dai bloccati.
    expect(row("f22")).toMatchObject({ disputed: true, payoutNote: "Contestato in banca: può tornare al cliente" });
    expect(csv).toContain("Contestazione in banca aperta: il pagamento può tornare al cliente");

    // Codice Stripe di ogni movimento, per la quadratura del commercialista.
    expect(csv.split("\r\n")[0]).toMatch(/;Documento;Codice Stripe$/);
    expect(csvRows.find((r) => r.kind === "Pagamento online del cliente" && r.client === "Ugo")?.stripeRef).toBe("pi_f15");
    expect(csvRows.find((r) => r.kind === "Trattenuta" && r.client === "Ugo")?.stripeRef).toBe("pi_f15");
    expect(csvRows.find((r) => r.kind.startsWith("Contestazione in banca aperta"))?.stripeRef).toBe("dp_1");
    expect(statement.totals).toMatchObject({ onlineEurCents: 38000, refundsEurCents: 9000, disputedEurCents: 8000 });
    expect(statementOnlineNote(statement)).toContain("senza i rimborsi ai clienti");
    // Sotto "Pagato online": quanto è già stato tolto (decisione di Luca del 09/12/2026).
    expect(statementOnlineTileNote(statement)?.replace(/\u00a0/g, " ")).toBe("Pagati 550,00 €, poi tolti 170,00 € per rimborsi e contestazioni");
    expect(statementOnlineTileNote({ totals: { ...statement.totals, refundsEurCents: 0, disputedEurCents: 0 } })).toBeNull();

    // G-14: la cifra bloccata è quella della scheda del lavoro e di "Pagamenti online".
    const summary = toJobPaymentSummary(blocked as never, 38000, true)!;
    expect(statement.blockedEurCents).toBe(summary.payoutEurCents);
    expect(row("f13").payoutNote).toBe(`In attesa ${formatEurCents(summary.payoutEurCents!)}: arrivano quando il cliente conferma, o dopo 7 giorni`);
  });

  // Prova di coerenza (docs/changelog/2026-11-19-entrate-e-uscite.md): Entrate
  // e uscite e Statistiche leggono gli stessi soldi dell'estratto, quindi per
  // lo stesso mese le cifre devono coincidere al centesimo.
  it("Entrate e uscite dà le stesse cifre dell'estratto del mese", async () => {
    const service = build();
    const { statement } = await service.build("pro-1", "2026-10");
    const cash = await service.cashMovements("pro-1", new Date(Date.UTC(2026, 8, 30, 22)), new Date(Date.UTC(2026, 9, 31, 23)));
    const sum = (sources: string[]) => cash.filter((m) => sources.includes(m.source)).reduce((s, m) => s + m.amountEurCents, 0);
    expect(sum(["ONLINE", "REFUND"])).toBe(statement.totals.onlineEurCents);
    expect(sum(["DIRECT"])).toBe(statement.totals.directEurCents);
    expect(-sum(["FEE"])).toBe(statement.totals.feesEurCents);
    // La contestazione aperta resta fuori, come nei totali dell'estratto; i bonifici non sono entrate.
    expect(cash.some((m) => m.detail && m.source === "ONLINE" && m.amountEurCents === 8000)).toBe(false);
    expect(cash.every((m) => !m.label.startsWith("Bonifico"))).toBe(true);
  });
});

describe("estratto: acconto online e saldo pagato direttamente", () => {
  it("il saldo diretto entra nel giorno di Lavoro terminato, una volta sola", async () => {
    const mixed = payment("m1", "Sara", { balanceDirect: true, depositEurCents: 10000, depositPaidAt: oct(1), paidEurCents: 10000 });
    Object.assign(mixed.booking, { id: "bk-m1", finalAmountEurCents: 60000, professionalCompletedAt: oct(15) });
    const prisma = {
      platformFeeEntry: { findMany: vi.fn().mockResolvedValue([hold(mixed, 10000, 854, oct(1))]) },
      jobPayment: { findMany: vi.fn((args: { where: { paymentMethod?: string } }) => Promise.resolve(args.where.paymentMethod === "MANOVIA" ? [mixed] : [])) },
      invoice: { findMany: vi.fn().mockResolvedValue([]), findFirst: vi.fn().mockResolvedValue(null) },
      professionalFiscalProfile: { findUnique: vi.fn().mockResolvedValue({ entityType: "SOLE_PROPRIETOR" }) },
      auditLog: { findMany: vi.fn().mockResolvedValue([]) },
    };
    const service = new StatementsService(prisma as never, {} as never, { activeIssuer: vi.fn().mockResolvedValue(null) } as never, {} as never);
    const { statement, csvRows } = await service.build("pro-1", "2026-10");
    expect(statement.totals).toMatchObject({ onlineEurCents: 10000, directEurCents: 50000 });
    expect(csvRows.filter((r) => r.kind === "Saldo pagato direttamente dal cliente")).toEqual([expect.objectContaining({ amountEurCents: 50000, date: "2026-10-15" })]);
    const cash = await service.cashMovements("pro-1", new Date(Date.UTC(2026, 8, 30, 22)), new Date(Date.UTC(2026, 9, 31, 23)));
    expect(cash.filter((m) => m.source === "DIRECT")).toEqual([expect.objectContaining({ amountEurCents: 50000, bookingId: "bk-m1" })]);
  });
});

describe("lavori pagati online senza documento al cliente", () => {
  it("ricevuta per il lavoro occasionale, importo al netto dei rimborsi, niente lavori rimborsati del tutto", async () => {
    const bookingRow = (id: string, paid: number, refunded: number) => ({
      id,
      scheduledAt: new Date("2026-10-01T09:00:00Z"),
      professionalCompletedAt: new Date("2026-10-02T09:00:00Z"),
      recipientName: null,
      recipientSurname: null,
      jobPayment: { paymentMethod: "MANOVIA", balanceDirect: false, paidEurCents: paid, refundedEurCents: refunded, grossAmountEurCents: paid },
      client: { name: "Anna", surname: "Bianchi", deletedAt: null },
      quote: { invoiceRequest: null, guidedRequest: { category: { label: "Pulizie" } } },
      courtesyDocument: null,
    });
    const prisma = {
      professionalFiscalProfile: { findUnique: vi.fn().mockResolvedValue({ entityType: "PRIVATE_INDIVIDUAL" }) },
      booking: { findMany: vi.fn().mockResolvedValue([bookingRow("b1", 18000, 3000), bookingRow("b2", 5000, 5000)]) },
    };
    const invoices = { profileIdOf: vi.fn().mockResolvedValue("pro-1") };
    const service = new CourtesyCopyService(prisma as never, invoices as never, {} as never, {} as never);
    expect(await service.missingForProfessional("user-1")).toEqual([
      { bookingId: "b1", date: "2026-10-02T09:00:00.000Z", jobLabel: "Pulizie", customerName: "Anna Bianchi", amountEurCents: 15000 },
    ]);
    const where = prisma.booking.findMany.mock.calls[0]![0].where;
    expect(where).toMatchObject({ professionalProfileId: "pro-1", status: "COMPLETED" });
  });
});
