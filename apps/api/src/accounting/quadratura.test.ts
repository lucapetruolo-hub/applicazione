import { describe, expect, it, vi } from "vitest";
import fc from "fast-check";
import { splitVatEurCents, statementCsv, PLATFORM_VAT_RATE_BASIS_POINTS } from "@professionisti/shared";
import { StatementsService } from "./statements.service";
import { feeEntriesForInvoice, invoiceTotals, monthlyFeeInvoiceDraft, xmlLineDescription } from "./invoice-documents";
import { buildFatturaPaXml } from "./invoice-xml";
import { renderDocumentPdf } from "./document-pdf";
import { invoicePdfModel, statementPdfModel } from "./document-pdf-models";

/**
 * Prova di quadratura tra i documenti del mese (docs/changelog/2026-12-02-documenti-quadratura.md):
 * dagli stessi movimenti delle trattenute escono l'estratto, il foglio di
 * calcolo per il commercialista, la fattura delle trattenute e il suo XML.
 * Devono dare le stesse cifre e gli stessi codici lavoro, nei casi difficili
 * e in centinaia di mesi inventati.
 */
const oct = (day: number, hour = 10) => new Date(Date.UTC(2026, 9, day, hour));

type Scenario = { name: string; entries: ReturnType<typeof entry>[]; payments: ReturnType<typeof payment>[] };

function payment(id: string, client: string, over: Record<string, unknown> = {}, job = "Riparazione perdita sotto il lavello", category = "Idraulico") {
  return {
    id,
    paymentMethod: "MANOVIA",
    balanceDirect: false,
    onlineStage: "RELEASED",
    depositEurCents: null,
    paidEurCents: 0,
    refundedEurCents: 0,
    platformFeeEurCents: 0,
    stripeFeeEurCents: 0,
    netAmountEurCents: 0,
    releaseDueAt: null,
    releasedAt: oct(28),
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
    booking: {
      id: `${id}-0000-booking`,
      finalAmountEurCents: null as number | null,
      scheduledAt: oct(1),
      recipientName: null,
      recipientSurname: null,
      client: { name: client, surname: null },
      courtesyDocument: null,
      professionalCompletedAt: null as Date | null,
      quote: { invoiceRequest: null, guidedRequest: { description: job, category: { label: category } } },
    },
  };
}

/** Un movimento della trattenuta come lo scrive `recordFeeEntry`: imponibile da `splitVatEurCents`, col segno. */
function entry(jp: ReturnType<typeof payment>, kind: "HOLD" | "RETURN" | "COSTS", gross: number, paid: number, at: Date, key: string) {
  const sign = gross < 0 ? -1 : 1;
  const taxable = sign * splitVatEurCents(Math.abs(gross)).taxableEurCents;
  return {
    jobPaymentId: jp.id,
    jobPayment: jp,
    kind,
    grossEurCents: gross,
    taxableEurCents: taxable,
    vatEurCents: gross - taxable,
    paymentEurCents: paid,
    description: kind === "HOLD" ? "Acconto online" : kind === "RETURN" ? "Trattenuta restituita" : "Costi della contestazione",
    dedupeKey: `${kind}:${key}`,
    occurredAt: at,
    invoice: null,
  };
}

/** Trattenuta del 7% + IVA, o con la percentuale data (trattenuta personalizzata). */
const fee = (paid: number, percent = 7) => Math.round(((paid * percent) / 100) * 1.22);

function service(s: Scenario) {
  const prisma = {
    platformFeeEntry: { findMany: vi.fn().mockResolvedValue(s.entries) },
    jobPayment: { findMany: vi.fn((args: { where: { paymentMethod?: string } }) => Promise.resolve(args.where.paymentMethod === "MANOVIA" ? s.payments : [])) },
    invoice: { findMany: vi.fn().mockResolvedValue([]), findFirst: vi.fn().mockResolvedValue(null) },
    professionalFiscalProfile: { findUnique: vi.fn().mockResolvedValue({ entityType: "SOLE_TRADER" }) },
    auditLog: { findMany: vi.fn().mockResolvedValue([]) },
  };
  return new StatementsService(prisma as never, {} as never, { activeIssuer: vi.fn().mockResolvedValue(null) } as never, {} as never);
}

const issuer = {
  companyName: "Professionisti S.r.l.",
  firstName: null,
  lastName: null,
  vatNumber: "01234567897",
  taxCode: "01234567897",
  address: { street: "Via Milano", houseNumber: "2", postalCode: "20100", city: "Milano", province: "MI", country: "IT" },
  taxRegime: "RF01",
  rea: { office: "MI", number: "123456", shareCapital: "10000.00" },
};
const customer = { companyName: null, firstName: "Mario", lastName: "Rossi", vatNumber: "12345678903", taxCode: "RSSMRA80A01H501U", address: { street: "Via Roma", houseNumber: "1", postalCode: "00100", city: "Roma", province: "RM", country: "IT" } };

const cents = (xml: string, tag: string) => [...xml.matchAll(new RegExp(`<${tag}>(-?[0-9.]+)</${tag}>`, "g"))].map((m) => Math.round(Number(m[1]) * 100));

/** PDF dei casi difficili da guardare a occhio: `QUADRATURA_PDF=<cartella> npx vitest run src/accounting/quadratura.test.ts`. */
async function writePdfs(s: Scenario, dir: string) {
  const { mkdirSync, writeFileSync } = await import("node:fs");
  mkdirSync(dir, { recursive: true });
  const slug = s.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase();
  const { statement } = await service(s).build("pro-1", "2026-10");
  writeFileSync(`${dir}/${slug}-estratto.pdf`, await renderDocumentPdf(statementPdfModel(statement, "Mario Rossi")));
  const draft = monthlyFeeInvoiceDraft(feeEntriesForInvoice(s.entries));
  if (!draft) return;
  const totals = invoiceTotals(draft.lines, draft.grossEurCents);
  const party = { name: "Mario Rossi", lines: ["Via Roma 1, 00100 Roma (RM)", "P.IVA 12345678903"] };
  const view = {
    id: slug, number: "COM/2026/0001", source: "JOB_FEES", creditNote: draft.creditNote, periodMonth: "2026-10", issuedAt: "2026-10-31T12:00:00Z",
    totalEurCents: draft.grossEurCents, sdiStatus: "SENT", lines: draft.lines, ...totals, vatRatePercent: 22, issuer: party, recipient: party,
    relatedNumber: draft.creditNote ? "COM/2026/0000" : null, vatRecoverable: true, onlinePaidEurCents: draft.onlinePaidEurCents, feePercent: draft.feePercent,
  };
  writeFileSync(`${dir}/${slug}-fattura.pdf`, await renderDocumentPdf(invoicePdfModel(view as never)));
}

export type Quadratura = {
  feesStatement: number;
  feesCsv: number;
  invoiceGross: number | null;
  invoiceSigned: number;
  xmlTotal: number | null;
  xmlLines: number | null;
  xmlTaxable: number | null;
  rounding: number;
  codesStatement: string[];
  codesInvoice: string[];
  codesXml: string[];
  creditNote: boolean;
};

/** Tutte le cifre dello stesso mese, prese da ciascun documento. */
export async function quadratura(s: Scenario): Promise<Quadratura> {
  const { statement, csvRows } = await service(s).build("pro-1", "2026-10");
  const csv = statementCsv(csvRows);
  // Il foglio di calcolo, letto come lo legge il commercialista: colonna Movimento e Importo.
  const header = (csv.split("\r\n")[0] ?? "").split(";");
  const kindAt = header.indexOf("Movimento");
  const amountAt = header.indexOf("Importo");
  const feeKinds = new Set(s.entries.map((e) => (e.kind === "HOLD" ? "Trattenuta" : e.description)));
  const feesCsv = 0 - csv
    .split("\r\n")
    .slice(1)
    .filter(Boolean)
    .map((line) => line.split(";"))
    .filter((cols) => feeKinds.has(cols[kindAt] ?? ""))
    .reduce((sum, cols) => sum + Math.round(Number((cols[amountAt] ?? "").replace(/[^0-9,-]/g, "").replace(",", ".")) * 100), 0);

  const draft = monthlyFeeInvoiceDraft(feeEntriesForInvoice(s.entries));
  let xml = "";
  let rounding = 0;
  if (draft) {
    const totals = invoiceTotals(draft.lines, draft.grossEurCents);
    rounding = totals.roundingEurCents;
    xml = buildFatturaPaXml({
      progressive: "COM0001",
      recipientCode: "0000000",
      recipientPec: null,
      issuer,
      customer,
      documentType: draft.creditNote ? "TD04" : "TD24",
      date: "2026-10-31",
      number: "COM/2026/0001",
      lines: draft.lines.map((line) => ({ description: xmlLineDescription(line), taxableEurCents: line.taxableEurCents })),
      vatRateBasisPoints: PLATFORM_VAT_RATE_BASIS_POINTS,
      taxableEurCents: totals.taxableEurCents,
      vatEurCents: totals.vatEurCents,
      roundingEurCents: totals.roundingEurCents,
      totalEurCents: draft.grossEurCents,
      paymentMethod: "MP22",
      related: null,
      causale: ["Trattenute sui pagamenti online di ottobre 2026"],
    });
  }
  const codes = (text: string) => [...new Set(text.match(/L-[A-Z0-9]{6}/g) ?? [])].sort();
  return {
    feesStatement: statement.totals.feesEurCents,
    feesCsv,
    invoiceGross: draft?.grossEurCents ?? null,
    invoiceSigned: draft ? (draft.creditNote ? -1 : 1) * draft.grossEurCents : 0,
    xmlTotal: draft ? (cents(xml, "ImportoTotaleDocumento")[0] ?? null) : null,
    xmlLines: draft ? cents(xml, "PrezzoTotale").reduce((a, b) => a + b, 0) : null,
    xmlTaxable: draft ? (cents(xml, "ImponibileImporto")[0] ?? null) : null,
    rounding,
    codesStatement: [...new Set(statement.rows.filter((r) => r.jobCode && s.entries.some((e) => e.jobPaymentId === r.jobPaymentId)).map((r) => r.jobCode!))].sort(),
    codesInvoice: codes(draft?.lines.map((l) => l.group).join(" ") ?? ""),
    codesXml: codes(xml),
    creditNote: draft?.creditNote ?? false,
  };
}

/** Le regole sempre vere tra i documenti dello stesso mese. */
function expectSquared(q: Quadratura) {
  expect(q.feesCsv, "foglio di calcolo = estratto").toBe(q.feesStatement);
  expect(q.invoiceSigned, "fattura (o nota di credito) = estratto").toBe(q.feesStatement);
  if (q.invoiceGross !== null) {
    expect(q.xmlTotal, "XML totale = fattura").toBe(q.invoiceGross);
    expect(q.xmlLines, "XML righe = imponibile").toBe(q.xmlTaxable);
    expect(q.codesInvoice, "codici lavoro fattura = estratto").toEqual(q.codesStatement);
    expect(q.codesXml, "codici lavoro XML = estratto").toEqual(q.codesStatement);
  } else {
    expect(q.feesStatement).toBe(0);
  }
}

// I casi difficili del punto 1d (analisi/documenti-chiari-versione-profonda.md).
const scenarios: Scenario[] = (() => {
  const list: Scenario[] = [];
  {
    const a = payment("rimb01", "Ugo", { onlineStage: "REFUNDED", paidEurCents: 40000, refundedEurCents: 40000 });
    const b = payment("norm01", "Anna", { paidEurCents: 20000 });
    list.push({ name: "rimborso al cliente", payments: [a, b], entries: [entry(a, "HOLD", fee(40000), 40000, oct(3), "a"), entry(a, "RETURN", -fee(40000), 0, oct(12), "a"), entry(b, "HOLD", fee(20000), 20000, oct(5), "b")] });
  }
  {
    const open = payment("cont01", "Paola", { onlineStage: "DEPOSIT_PAID", paidEurCents: 8000, stripeDisputeId: "dp_1", stripeDisputeStatus: "needs_response", stripeDisputedAt: oct(20) });
    const lost = payment("cont02", "Lia", { onlineStage: "REFUNDED", paidEurCents: 5000, refundedEurCents: 5000, stripeDisputeId: "dp_2", stripeDisputeStatus: "lost", stripeDisputedAt: oct(9), stripeDisputeClosedAt: oct(25) });
    list.push({
      name: "contestazione aperta e persa",
      payments: [open, lost],
      entries: [entry(open, "HOLD", fee(8000), 8000, oct(11), "o"), entry(lost, "HOLD", fee(5000), 5000, oct(4), "l"), entry(lost, "RETURN", -fee(5000), 0, oct(25), "l"), entry(lost, "COSTS", 2000, 0, oct(25), "l")],
    });
  }
  {
    const mixed = payment("mist01", "Sara", { balanceDirect: true, depositEurCents: 10000, depositPaidAt: oct(1), paidEurCents: 10000 });
    Object.assign(mixed.booking, { finalAmountEurCents: 60000, professionalCompletedAt: oct(15) });
    list.push({ name: "acconto online e saldo diretto", payments: [mixed], entries: [entry(mixed, "HOLD", fee(10000), 10000, oct(1), "m")] });
  }
  {
    const a = payment("cred01", "Carlo", { onlineStage: "REFUNDED", paidEurCents: 30000, refundedEurCents: 30000 });
    list.push({ name: "nota di credito (solo restituzioni)", payments: [a], entries: [entry(a, "RETURN", -fee(30000), 0, oct(6), "c")] });
  }
  {
    const a = payment("pers01", "Rita", { paidEurCents: 33333 });
    list.push({ name: "trattenuta personalizzata 4,5%", payments: [a], entries: [entry(a, "HOLD", fee(33333, 4.5), 33333, oct(8), "p")] });
  }
  {
    const pays = Array.from({ length: 40 }, (_, i) => payment(`q${String(i).padStart(5, "0")}`, `Cliente ${i}`, { paidEurCents: 1000 + i * 1237 }));
    list.push({ name: "40 lavori", payments: pays, entries: pays.map((p, i) => entry(p, "HOLD", fee(1000 + i * 1237), 1000 + i * 1237, oct(1 + (i % 28), 8 + (i % 10)), p.id)) });
  }
  {
    const a = payment("lung01", "Maria Antonietta Giovanna Bartolomei Ferraris de' Medici di Montevarchi", { paidEurCents: 125000 }, "Rifacimento completo dell'impianto elettrico di un appartamento di tre piani con quadro nuovo, prese, punti luce, citofono e messa a norma", "Elettricista");
    list.push({ name: "nomi lunghi", payments: [a], entries: [entry(a, "HOLD", fee(125000), 125000, oct(14), "lu")] });
  }
  {
    const a = payment("piva01", "Bar Centrale S.n.c.", { paidEurCents: 61000 });
    list.push({ name: "cliente con partita IVA", payments: [a], entries: [entry(a, "HOLD", fee(61000), 61000, oct(18), "pi")] });
  }
  {
    const a = payment("forf01", "Giulio", { paidEurCents: 15000 });
    list.push({ name: "professionista forfettario", payments: [a], entries: [entry(a, "HOLD", fee(15000), 15000, oct(30, 22), "f")] });
  }
  list.push({ name: "mese senza movimenti", payments: [], entries: [] });
  return list;
})();

describe("quadratura tra estratto, foglio di calcolo, fattura e XML", () => {
  it.each(scenarios.map((s) => [s.name, s] as const))("%s", async (_name, s) => {
    const q = await quadratura(s);
    expectSquared(q);
    if (process.env.QUADRATURA_PDF) await writePdfs(s, process.env.QUADRATURA_PDF);
  });

  it("nota di credito quando il mese restituisce più di quanto trattiene", async () => {
    const q = await quadratura(scenarios.find((s) => s.name.startsWith("nota di credito"))!);
    expect(q.creditNote).toBe(true);
    expect(q.feesStatement).toBeLessThan(0);
  });

  it("con 40 lavori l'arrotondamento dell'XML resta entro pochi centesimi", async () => {
    const q = await quadratura(scenarios.find((s) => s.name === "40 lavori")!);
    expect(q.codesStatement).toHaveLength(40);
    // Ogni riga arrotonda il suo imponibile: al massimo mezzo centesimo per riga.
    expect(Math.abs(q.rounding)).toBeLessThanOrEqual(20);
  });

  it("centinaia di mesi inventati restano in quadratura (fast-check)", async () => {
    const move = fc.record({
      job: fc.integer({ min: 0, max: 7 }),
      kind: fc.constantFrom("HOLD", "HOLD", "HOLD", "RETURN", "COSTS"),
      paid: fc.integer({ min: 100, max: 500_000 }),
      percent: fc.constantFrom(7, 7, 5, 4.5, 10),
      day: fc.integer({ min: 1, max: 31 }),
      hour: fc.integer({ min: 0, max: 23 }),
    });
    await fc.assert(
      fc.asyncProperty(fc.array(move, { maxLength: 25 }), async (moves) => {
        const pays = Array.from({ length: 8 }, (_, i) => payment(`r${String(i).padStart(5, "0")}`, `Cliente ${i}`, { paidEurCents: 10000 }));
        const entries = moves.map((m, i) => {
          const jp = pays[m.job]!;
          const at = new Date(Date.UTC(2026, 9, m.day, m.hour));
          if (m.kind === "HOLD") return entry(jp, "HOLD", fee(m.paid, m.percent), m.paid, at, String(i));
          if (m.kind === "RETURN") return entry(jp, "RETURN", -fee(m.paid, m.percent), 0, at, String(i));
          return entry(jp, "COSTS", 2000, 0, at, String(i));
        });
        const used = pays.filter((p) => entries.some((e) => e.jobPaymentId === p.id));
        const q = await quadratura({ name: "casuale", payments: used, entries });
        expectSquared(q);
      }),
      { numRuns: 300 },
    );
  });
});
