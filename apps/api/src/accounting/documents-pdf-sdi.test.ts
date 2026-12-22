import { afterEach, describe, expect, it, vi } from "vitest";
import { ConflictException, NotFoundException } from "@nestjs/common";
import { invoicePaymentCardLabel, courtesyAmountChanged, courtesyDocumentLabel, courtesyTotalEurCents, courtesyYearCsv, courtesyYearTotals, type CourtesyDocumentSummary, type CourtesyYearSummary, type MonthlyStatement } from "@professionisti/shared";
import { courtesyDocumentSummary } from "./courtesy-documents";
import { layout, pdfText, renderDocumentPdf, type PdfBlock } from "./document-pdf";
import { courtesyPdfModel, courtesyYearPdfModel, dac7PdfModel, invoicePdfModel, pdfFileName, statementPdfModel } from "./document-pdf-models";
import { issuerParty, sandboxTestInvoiceXml, sdiCompanyOf, type IssuerSnapshot } from "./invoice-documents";
import { OpenapiSdiProvider, sdiOutcomeFromNotifications, sdiRejectionMessage } from "./sdi-provider";
import { CourtesyCopyService } from "./courtesy-copy.service";
import { StatementsService, accountantStatementEmail } from "./statements.service";
import { renderEmail } from "../email/email-layout";
import { notificationEmail } from "../email/templates/notification-emails";

// PDF, numero della copia di cortesia e invio allo SdI (docs/CHANGELOG.md §379);
// elenco dei documenti ai clienti in Admin (§380); riepilogo dell'anno (§382),
// che a gennaio va anche al commercialista (§390); avviso di dicembre (§391).

const issuer: IssuerSnapshot = {
  companyName: "Professionisti S.r.l.",
  vatNumber: "12345678903",
  taxCode: null,
  street: "Via Milano",
  houseNumber: "2",
  postalCode: "20100",
  city: "Milano",
  province: "MI",
  country: "IT",
  taxRegime: "RF01",
  reaOffice: null,
  reaNumber: null,
  shareCapital: null,
  pecEmail: "societa@pec.it",
};

const party = { name: "Mario Rossi", lines: ["Via Roma 1, 00100 Roma (RM)"] };

describe("PDF dei documenti", () => {
  it("i caratteri che il PDF non sa scrivere si sostituiscono", () => {
    expect(pdfText("−12,00 € → fine")).toBe("-12,00 € -> fine");
    expect(pdfText("Perché è così… «sì»")).toBe("Perché è così… «sì»");
    expect(pdfText("Città ✓ ok")).toBe("Città  ok");
  });

  it("nome del file senza barre né spazi", () => {
    expect(pdfFileName("fattura-COM/2026/0017")).toBe("fattura-COM-2026-0017.pdf");
    expect(pdfFileName("ricevuta-4/2026")).toBe("ricevuta-4-2026.pdf");
  });

  it("fattura, estratto, copia di cortesia e DAC7 diventano PDF", async () => {
    const invoice = invoicePdfModel({
      id: "i",
      number: "COM/2026/0017",
      source: "JOB_FEES",
      creditNote: false,
      periodMonth: "2026-09",
      issuedAt: "2026-09-30T10:00:00Z",
      totalEurCents: 854,
      sdiStatus: "SENT",
      issuer: party,
      recipient: { name: "Idraulica Rossi", lines: ["Codice destinatario ABC1234"] },
      lines: [{ description: "Trattenuta sull'acconto", detail: null, group: "Idraulico, perdita", taxableEurCents: 700 }],
      taxableEurCents: 700,
      vatEurCents: 154,
      roundingEurCents: 0,
      vatRatePercent: 22,
      relatedNumber: null,
      vatRecoverable: true,
      onlinePaidEurCents: 10000,
    } as never);
    expect(invoice.title).toBe("Fattura");
    expect(invoice.footer).toContain("COM/2026/0017");
    // Dove scriverci, sotto i nostri dati (docs/changelog/2026-11-26-pdf-puliti.md).
    expect(issuerParty({ companyName: "Prova S.r.l.", vatNumber: "12345678903", taxCode: null, street: "Via Roma", houseNumber: "1", postalCode: "00100", city: "Roma", province: "RM", country: "IT", taxRegime: "RF01", reaOffice: null, reaNumber: null, shareCapital: null, pecEmail: null } as never).lines.at(-1)).toMatch(/^Assistenza \S+@\S+$/);
    expect(invoicePaymentCardLabel("visa", "4242")).toBe("Carta Visa che finisce con 4242");
    expect(invoicePaymentCardLabel("link", "1234")).toBe("Carta che finisce con 1234");
    expect(invoicePaymentCardLabel("visa", null)).toBeNull();
    expect(JSON.stringify(invoice.blocks)).toContain("L'IVA la recuperi nella tua dichiarazione IVA.");

    const statement = statementPdfModel(
      {
        month: "2026-09",
        monthLabel: "settembre 2026",
        totals: { onlineEurCents: 10000, directEurCents: 0, feesEurCents: 854, payoutsArrivedEurCents: 0, refundsEurCents: 0, disputedEurCents: 0 },
        rows: [{ jobPaymentId: "j", date: "2026-09-12T10:00:00Z", job: "Idraulico, perdita", jobCode: "L-AB12CD", client: "Anna", onlineEurCents: 10000, directEurCents: 0, feesEurCents: 854, payoutEurCents: null, payoutNote: "In attesa 91,46 €: arrivano alla conferma del lavoro", refundsEurCents: 0, disputed: false }],
        blockedEurCents: 9146,
        blockedMonths: [{ month: "2026-09", eurCents: 9146 }],
        feeInvoice: null,
        feeInvoiceExpected: false,
        documentHint: "Per ogni pagamento ricordati di fare la fattura al cliente.",
      },
      "Idraulica Rossi",
    );
    expect(statement.subtitle).toContain("Idraulica Rossi");
    // Prima che partano le nostre fatture non si promette la fattura delle trattenute (collaudo G-16).
    expect(JSON.stringify(statement.blocks)).toContain("le fatture partono con l'apertura del sito");
    expect(JSON.stringify(statement.blocks)).not.toContain("arriva il 1° del mese dopo");

    const receipt = courtesyPdfModel({
      kind: "RECEIPT",
      issuer: party,
      customer: party,
      date: "2026-10-20T10:00:00Z",
      lines: [{ description: "Pulizie", amountEurCents: 18000 }],
      totalEurCents: 18000,
      withholding: { applies: true, amountEurCents: 3600, netEurCents: 14400 },
      paidHow: null,
      notes: [],
      hints: ["Consiglio solo per il professionista"],
      invoiceRequested: true,
      customerFields: null,
      number: "4/2026",
      missing: [],
    });
    expect(JSON.stringify(receipt.blocks)).toContain("4/2026");
    expect(receipt.blocks.some((b) => b.type === "signature")).toBe(true);
    // Lordo, ritenuta e netto (C-04); i consigli restano fuori dal documento; in alto chi lo emette (G-11).
    expect(JSON.stringify(receipt.blocks)).toContain("Ritenuta d'acconto 20% (art. 25 DPR 600/1973)");
    expect(JSON.stringify(receipt.blocks)).toContain('"label":"Cliente"');
    expect(JSON.stringify(receipt.blocks)).toContain("144,00");
    expect(JSON.stringify(receipt.blocks)).not.toContain("Consiglio solo per il professionista");
    expect(receipt.issuedBy).toBe(party.name);

    const dac7 = dac7PdfModel({ year: 2026, quarters: [{ quarter: 3, directEurCents: 1000, onlineEurCents: 0, feesEurCents: 0, jobs: 1 }], totalEurCents: 1000, submittedAt: null, notifiedAt: null }, null, "Mario Rossi", new Date("2026-10-27T10:00:00Z"));
    expect(JSON.stringify(dac7.blocks)).toContain("Anno in corso");
    // Zero online nel trimestre: il trattino, come nei trimestri vuoti, non "0,00 €".
    expect(JSON.stringify(dac7.blocks)).not.toMatch(/"0,00/);
    expect(JSON.stringify(invoice.blocks)).toContain("Copia di cortesia in PDF.");

    for (const model of [invoice, statement, receipt, dac7]) {
      const pdf = await renderDocumentPdf(model);
      expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
      expect(pdf.length).toBeGreaterThan(1000);
    }
  });
});

describe("impaginazione del PDF", () => {
  it("se l'ultima pagina avrebbe solo qualche riga, stringe gli spazi e resta su una pagina", async () => {
    // Una fattura delle trattenute vera, con in fondo righe di nota finché non sborda.
    const invoice = invoicePdfModel({
      id: "i", number: "COM/2026/0001", source: "JOB_FEES", creditNote: false, periodMonth: "2026-10", issuedAt: "2026-10-31T12:00:00Z", totalEurCents: 4270, sdiStatus: "SENT",
      issuer: party, recipient: { name: "Mario Rossi", lines: ["P.IVA 01234567897", "Codice destinatario ABC1234"] },
      lines: [1, 2].map((i) => ({ description: `Trattenuta ${i}`, detail: "su 100,00 € pagati online", group: `Lavoro ${i}`, taxableEurCents: 700 })),
      taxableEurCents: 2800, vatEurCents: 616, roundingEurCents: 0, vatRatePercent: 22, relatedNumber: null, vatRecoverable: true, onlinePaidEurCents: 40000,
    } as never);
    const model = (notes: number) => ({ ...invoice, blocks: [...invoice.blocks, { type: "text", lines: Array.from({ length: notes }, () => "Nota finale."), muted: true }] }) as never;
    // La prima nota che con lo spazio normale andrebbe da sola su una seconda pagina.
    let notes = 1;
    expect(layout(model(notes), 16).doc.bufferedPageRange().count).toBe(1);
    while (layout(model(notes), 16).doc.bufferedPageRange().count === 1) notes += 1;
    const pdf = await renderDocumentPdf(model(notes));
    expect((pdf.toString("latin1").match(/\/Type \/Page\b/g) ?? []).length).toBe(1);
  });
});

describe("ricevuta occasionale, modello numerato dal professionista", () => {
  function build(kind: "PRIVATE_INDIVIDUAL" | "SOLE_PROPRIETOR", saved: Record<string, unknown> | null, lastNumber: string | null) {
    const prisma = {
      booking: {
        findUnique: vi.fn().mockResolvedValue({
          id: "b1",
          professionalProfileId: "pro-1",
          status: "COMPLETED",
          professionalCompletedAt: new Date("2026-10-20T10:00:00Z"),
          scheduledAt: new Date("2026-10-19T10:00:00Z"),
          street: "Via Roma",
          houseNumber: "1",
          postalCode: "00100",
          city: "Roma",
          province: "RM",
          recipientName: null,
          recipientSurname: null,
          client: { name: "Anna", surname: "Bianchi" },
          jobPayment: { paymentMethod: "DIRECT", balanceDirect: false, paidEurCents: 0, refundedEurCents: 0, grossAmountEurCents: 12000, balancePaidAt: null, directReportedAt: new Date("2026-10-20T10:00:00Z") },
          finalItems: [
            { name: "Manodopera", priceEurCents: 10000 },
            { name: "Materiali", priceEurCents: 2000 },
          ],
          professionalProfile: { businessName: "Mario", fiscalProfile: { entityType: kind, fiscalFirstName: "Mario", fiscalLastName: "Rossi", chargesVat: false } },
          quote: null,
        }),
      },
      courtesyDocument: {
        findUnique: vi.fn().mockResolvedValue(saved),
        findFirst: vi.fn().mockResolvedValue(lastNumber ? { receiptNumber: lastNumber } : null),
        upsert: vi.fn().mockImplementation(({ create }) => Promise.resolve(create)),
        findMany: vi.fn().mockResolvedValue([]),
      },
    };
    const invoices = { profileIdOf: vi.fn().mockResolvedValue("pro-1") };
    const audit = { record: vi.fn().mockResolvedValue(undefined) };
    return { service: new CourtesyCopyService(prisma as never, invoices as never, audit as never, {} as never), prisma, audit };
  }

  it("il numero non lo diamo noi: la ricevuta nuova è senza, con l'ultimo usato come aiuto", async () => {
    const first = build("PRIVATE_INDIVIDUAL", null, null);
    const copy = await first.service.forProfessional("u1", "b1");
    expect(copy.number).toBeNull();
    expect(copy.lastNumber).toBeNull();
    expect(copy.missing).toContain("il numero della ricevuta");
    expect(first.prisma.courtesyDocument.upsert).not.toHaveBeenCalled();
    const next = build("PRIVATE_INDIVIDUAL", null, "3/2026");
    expect((await next.service.forProfessional("u1", "b1")).lastNumber).toBe("3/2026");
  });

  it("senza numero il PDF non parte", async () => {
    const { service, prisma } = build("PRIVATE_INDIVIDUAL", null, null);
    await expect(service.forProfessionalPdf("u1", "b1")).rejects.toThrow("il numero della ricevuta");
    expect(prisma.courtesyDocument.upsert).not.toHaveBeenCalled();
  });

  it("il numero scritto dal professionista resta suo, e due ricevute non possono avere lo stesso", async () => {
    const { service, prisma } = build("PRIVATE_INDIVIDUAL", { receiptNumber: "7", year: 2026 }, null);
    expect((await service.forProfessional("u1", "b1")).number).toBe("7");
    await service.saveDetails("u1", "b1", { number: " 8/2026 " });
    expect(prisma.courtesyDocument.upsert).toHaveBeenCalledWith(expect.objectContaining({ update: { receiptNumber: "8/2026", year: 2026 } }));
    prisma.courtesyDocument.findFirst.mockResolvedValue({ id: "other", receiptNumber: "5/2026" });
    await expect(service.saveDetails("u1", "b1", { number: "5/2026" })).rejects.toThrow("già usato");
  });

  it("con la partita IVA niente copia: la fattura la fa il professionista col suo programma", async () => {
    const { service, prisma } = build("SOLE_PROPRIETOR", null, null);
    await expect(service.forProfessional("u1", "b1")).rejects.toBeInstanceOf(ConflictException);
    await expect(service.forProfessionalPdf("u1", "b1")).rejects.toThrow("fai col tuo programma");
    expect(prisma.courtesyDocument.upsert).not.toHaveBeenCalled();
  });

  it("scaricando il PDF ci segniamo quando e con che importo", async () => {
    const { service, prisma } = build("PRIVATE_INDIVIDUAL", { receiptNumber: "2/2026", year: 2026 }, null);
    const copy = await service.forProfessionalPdf("u1", "b1");
    // Le righe sono le voci del lavoro terminato (B-03).
    expect(copy.lines).toEqual([
      { description: "Manodopera", amountEurCents: 10000 },
      { description: "Materiali", amountEurCents: 2000 },
    ]);
    expect(copy.customer.name).toBe("Anna Bianchi");
    expect(copy.paidHow).toBe("Pagato direttamente al professionista");
    expect(prisma.courtesyDocument.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ kind: "RECEIPT", year: 2026, pdfTotalEurCents: 12000, pdfDownloadedAt: expect.any(Date) }),
        update: { pdfDownloadedAt: expect.any(Date), pdfTotalEurCents: 12000, year: 2026 },
      }),
    );
  });

  it("prima di \"Lavoro terminato\" niente documento (C-02, B-02)", async () => {
    const { service, prisma } = build("PRIVATE_INDIVIDUAL", null, null);
    prisma.booking.findUnique.mockResolvedValueOnce({ ...(await prisma.booking.findUnique()), status: "CONFIRMED", professionalCompletedAt: null });
    await expect(service.forProfessional("u1", "b1")).rejects.toThrow("si prepara dopo");
    expect(prisma.courtesyDocument.upsert).not.toHaveBeenCalled();
  });

  it("ricevuta: diciture, promemoria del bollo e data del pagamento", async () => {
    const receipt = build("PRIVATE_INDIVIDUAL", null, null);
    const copy = await receipt.service.forProfessional("u1", "b1");
    expect(copy.notes).toContain("Operazione fuori campo IVA ai sensi dell'art. 5 del DPR n. 633/1972.");
    expect(copy.notes).toContain("Marca da bollo da 2 € sull'originale (importo oltre 77,47 €).");
    expect(copy.date).toBe("2026-10-20T10:00:00.000Z");
    expect(copy.withholding).toBeNull();
  });

  it("ricevuta a una partita IVA: ritenuta del 20% salvo spunta tolta, niente codice destinatario (C-01, C-04)", async () => {
    const { service, prisma } = build("PRIVATE_INDIVIDUAL", { receiptNumber: "3/2026", year: 2026 }, null);
    const vatRequest = { kind: "VAT", name: "Bar Sport S.r.l.", taxCode: "RSSMRA80A01H501U", vatNumber: "12345678903", sdiRecipientCode: "ABC1234", pecEmail: null, street: "Via Roma", houseNumber: "1", postalCode: "00100", city: "Roma", province: "RM", updatedAt: new Date() };
    prisma.booking.findUnique.mockResolvedValue({ ...(await prisma.booking.findUnique()), quote: { invoiceRequest: vatRequest, guidedRequest: { description: "Babysitter", category: { label: "Babysitter" } } } });
    const copy = await service.forProfessional("u1", "b1");
    expect(copy.withholding).toEqual({ applies: true, amountEurCents: 2400, netEurCents: 9600 });
    expect(copy.customer.lines.join(" ")).not.toContain("Codice destinatario");
    // Alla ditta solo la partita IVA, mai il codice fiscale di una persona (G-06).
    expect(copy.customer.lines.join(" ")).not.toContain("RSSMRA80A01H501U");
    expect(copy.customerFields).toBeNull();
    expect(copy.hints[0]).toContain("Certificazione Unica");

    prisma.courtesyDocument.findUnique.mockResolvedValue({ receiptNumber: "3/2026", year: 2026, withholding: false });
    expect((await service.forProfessional("u1", "b1")).withholding).toEqual({ applies: false, amountEurCents: 0, netEurCents: 12000 });
  });

  it("l'admin vede solo i documenti preparati e resta nel registro", async () => {
    const missing = build("PRIVATE_INDIVIDUAL", null, "3");
    await expect(missing.service.forAdmin("b1", "admin-1")).rejects.toThrow("Documento non trovato.");
    expect(missing.prisma.courtesyDocument.upsert).not.toHaveBeenCalled();

    const { service, prisma, audit } = build("PRIVATE_INDIVIDUAL", { id: "d1", kind: "RECEIPT", receiptNumber: "2/2026", year: 2026 }, "9");
    expect((await service.forAdmin("b1", "admin-1")).number).toBe("2/2026");
    expect(prisma.courtesyDocument.upsert).not.toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ entityType: "CourtesyDocument", entityId: "b1", fieldName: "read", changedByUserId: "admin-1" }));
  });

  it("ricerca per numero della ricevuta o nome, solo ricevute", async () => {
    const { service, prisma } = build("PRIVATE_INDIVIDUAL", null, null);
    await service.adminList({ q: "4/2026" });
    const where = prisma.courtesyDocument.findMany.mock.calls[0]![0].where;
    expect(where.kind).toBe("RECEIPT");
    expect(where.OR).toContainEqual({ receiptNumber: { contains: "4/2026", mode: "insensitive" } });
    await service.adminList({ q: "Rossi", year: 2026 });
    const second = prisma.courtesyDocument.findMany.mock.calls[1]![0].where;
    expect(second).toMatchObject({ kind: "RECEIPT", year: 2026 });
    expect(second.OR).not.toContainEqual(expect.objectContaining({ receiptNumber: expect.anything() }));
  });

  it("sulla copia c'è l'importo dell'ultimo PDF, e si scrive \"Pagato online\" senza dire con cosa", async () => {
    const { service, prisma } = build("PRIVATE_INDIVIDUAL", { receiptNumber: "2/2026", year: 2026, pdfTotalEurCents: 12000 }, null);
    prisma.booking.findUnique.mockResolvedValueOnce({
      ...(await prisma.booking.findUnique()),
      jobPayment: { paymentMethod: "MANOVIA", balanceDirect: false, paidEurCents: 12000, refundedEurCents: 2000, grossAmountEurCents: 12000, balancePaidAt: null, directReportedAt: null },
    });
    const copy = await service.forProfessional("u1", "b1");
    expect(copy).toMatchObject({ totalEurCents: 10000, pdfTotalEurCents: 12000, paidHow: "Pagato online" });
    expect(courtesyAmountChanged(copy.pdfTotalEurCents ?? null, copy.totalEurCents)).toBe(true);
  });

  it("documenti del professionista: importo cambiato dopo il PDF e totali dell'anno", () => {
    const booking = (refunded: number) => ({
      recipientName: null,
      recipientSurname: null,
      jobPayment: { paymentMethod: "MANOVIA", balanceDirect: false, paidEurCents: 12000, refundedEurCents: refunded, grossAmountEurCents: 12000 },
      client: { name: "Anna", surname: "Bianchi", deletedAt: null },
      quote: { invoiceRequest: null, guidedRequest: { category: { label: "Idraulico" } } },
    });
    const doc = { bookingId: "b1", kind: "RECEIPT", receiptNumber: "4/2026", year: 2026, customerName: null, pdfDownloadedAt: new Date("2026-10-20T10:00:00Z"), pdfTotalEurCents: 12000 };
    expect(courtesyDocumentSummary(doc, booking(0))).toMatchObject({ label: "Ricevuta n. 4/2026", customerName: "Anna Bianchi", jobLabel: "Idraulico", totalEurCents: 12000, amountChanged: false });
    expect(courtesyDocumentSummary(doc, booking(2000)).amountChanged).toBe(true);
    // Mai "cambiato" prima del primo PDF.
    expect(courtesyAmountChanged(null, 5000)).toBe(false);
    expect(courtesyTotalEurCents(null)).toBeNull();

    const summary = (year: number, total: number | null): CourtesyDocumentSummary => ({
      bookingId: `${year}-${total}`, kind: "RECEIPT", label: "", year, customerName: null, jobLabel: null, totalEurCents: total, pdfDownloadedAt: null, pdfTotalEurCents: null, amountChanged: false,
    });
    expect(courtesyYearTotals([summary(2026, 10000), summary(2026, 5000), summary(2026, null), summary(2027, 3000)])).toEqual([
      { year: 2027, kind: "RECEIPT", count: 1, totalEurCents: 3000, missingAmounts: 0 },
      { year: 2026, kind: "RECEIPT", count: 3, totalEurCents: 15000, missingAmounts: 1 },
    ]);
  });

  it("nome del documento nelle liste", () => {
    expect(courtesyDocumentLabel({ receiptNumber: "4/2026" })).toBe("Ricevuta n. 4/2026");
    expect(courtesyDocumentLabel({ receiptNumber: null })).toBe("Ricevuta senza numero");
  });
});

describe("riepilogo dell'anno per il commercialista", () => {
  const paid = (cents: number) => ({ paymentMethod: "DIRECT", balanceDirect: false, paidEurCents: 0, refundedEurCents: 0, grossAmountEurCents: cents, balancePaidAt: null, depositPaidAt: null, directReportedAt: new Date("2026-06-02T09:00:00Z") });
  const vatRequest = { kind: "VAT", name: "Bar Sport S.r.l.", taxCode: null, vatNumber: "12345678903", sdiRecipientCode: "ABC1234", pecEmail: null, street: "Via Roma", houseNumber: "1", postalCode: "00100", city: "Roma", province: "RM", updatedAt: new Date("2026-06-01T09:00:00Z") };
  const doc = (over: Record<string, unknown>, booking: Record<string, unknown>) => ({
    bookingId: "b",
    kind: "RECEIPT",
    receiptNumber: null,
    year: 2026,
    pdfDownloadedAt: null,
    pdfTotalEurCents: null,
    customerName: null,
    customerTaxCode: null,
    withholding: null,
    ...over,
    booking: {
      recipientName: null,
      recipientSurname: null,
      scheduledAt: new Date("2026-05-01T08:00:00Z"),
      professionalCompletedAt: null,
      jobPayment: null,
      client: { name: "Anna", surname: "Bianchi", deletedAt: null },
      quote: { invoiceRequest: null, guidedRequest: { category: { label: "Idraulico" } } },
      ...booking,
    },
  });
  function build(documents: unknown[], fiscal: Record<string, unknown> = { entityType: "PRIVATE_INDIVIDUAL", chargesVat: false, businessName: null, fiscalFirstName: "Mario", fiscalLastName: "Rossi" }) {
    const prisma = {
      professionalProfile: { findUnique: vi.fn().mockResolvedValue({ businessName: "Mario idraulico", fiscalProfile: fiscal }) },
      courtesyDocument: { findMany: vi.fn().mockResolvedValue(documents) },
    };
    const invoices = { profileIdOf: vi.fn().mockResolvedValue("pro-1") };
    return { service: new CourtesyCopyService(prisma as never, invoices as never, { record: vi.fn() } as never, {} as never), prisma };
  }

  it("ricevute in ordine di data col numero del professionista, bollo e clienti con partita IVA", async () => {
    const at = (day: string) => ({ ...paid(0), directReportedAt: new Date(`2026-06-${day}T09:00:00Z`) });
    const { service, prisma } = build([
      doc({ bookingId: "r2", receiptNumber: "2/2026", pdfTotalEurCents: 10000 }, { jobPayment: { ...at("02"), grossAmountEurCents: 10000 }, quote: { invoiceRequest: vatRequest, guidedRequest: { category: { label: "Elettricista" } } } }),
      doc({ bookingId: "r3", receiptNumber: "3/2026", pdfTotalEurCents: 15000 }, { jobPayment: { ...at("03"), grossAmountEurCents: 12200 } }),
      doc({ bookingId: "r1", receiptNumber: "1/2026" }, { jobPayment: { ...at("01"), grossAmountEurCents: 5000 } }),
    ]);
    const summary = await service.yearSummaryForProfessional("user-1", 2026);

    expect(prisma.courtesyDocument.findMany.mock.calls[0]![0].where).toEqual({ professionalProfileId: "pro-1", year: 2026, kind: "RECEIPT", booking: { status: "COMPLETED" } });
    expect(summary.who).toBe("Mario Rossi");
    expect(summary.receipts.map((r) => r.number)).toEqual(["1/2026", "2/2026", "3/2026"]);
    expect(summary.receipts[1]).toMatchObject({ customerName: "Bar Sport S.r.l.", customerHasVatNumber: true, customerTaxId: "12345678903", stampDuty: true, totalEurCents: 10000, withholdingEurCents: 2000 });
    expect(summary.receipts[0]).toMatchObject({ customerName: "Anna Bianchi", customerHasVatNumber: false, stampDuty: false, withholdingEurCents: null });
    // L'importo è quello del PDF dato al cliente, quello di oggi a parte (G-10).
    expect(summary.receipts[2]).toMatchObject({ totalEurCents: 15000, currentEurCents: 12200, amountChanged: true });

    const csv = courtesyYearCsv(summary);
    const lines = csv.replace(/^\ufeff/, "").trim().split("\r\n");
    expect(lines[0]).toBe("Documento;Numero;Data;Cliente;Codice fiscale o partita IVA;Tipo di codice;Cliente con partita IVA;Data di incasso;Lavoro;Importo;Ritenuta d'acconto;Marca da bollo;Importo di oggi");
    expect(lines[2]).toBe("Ricevuta per prestazione occasionale;2/2026;2026-06-02;Bar Sport S.r.l.;12345678903;Partita IVA;Sì;2026-06-02;Elettricista;100,00;20,00;Sì;");

    const model = courtesyYearPdfModel(summary, new Date("2027-01-15T10:00:00Z"));
    const texts = JSON.stringify(model.blocks);
    // Il tipo del codice del cliente davanti al codice (commercialista, 25/11/2026).
    expect(texts).toContain("P.IVA 12345678903");
    expect(model.title).toBe("Ricevute del 2026");
    expect(texts).toContain("Totale ricevute");
    expect(texts.replace(/\u00a0|\u202f/g, " ")).toMatch(/Ritenute d'acconto trattenute dai clienti con partita IVA: 20,00\s€/);
    expect(texts).toContain("marca da bollo");
    expect(texts).toContain("1 documento ha l'importo cambiato dopo il PDF");
    // Ricevuta a una partita IVA sopra 77,47 €: ritenuta e bollo insieme (controllo dei PDF del 16/11/2026).
    expect(texts.replace(/\u00a0|\u202f/g, " ")).toMatch(/ritenuta 20,00\s€ · bollo 2 €/);
    expect(texts).toContain("compensi lordi, prima della ritenuta");
    expect(texts).not.toContain("contributi INPS");
    const over = courtesyYearPdfModel({ ...summary, receipts: [{ ...summary.receipts[0]!, totalEurCents: 510000 }] }, new Date("2027-01-15T10:00:00Z"));
    expect(JSON.stringify(over.blocks)).toContain("Nel 2026 le ricevute superano 5.000 €");
    const pdf = await renderDocumentPdf(model);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  });

  it("anno senza ricevute", async () => {
    await expect(build([]).service.yearSummaryForProfessional("user-1", 2025)).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe("riepilogo dell'anno al commercialista a gennaio", () => {
  const statement: MonthlyStatement = {
    month: "2026-12",
    monthLabel: "dicembre 2026",
    totals: { onlineEurCents: 20000, directEurCents: 0, feesEurCents: 1708, payoutsArrivedEurCents: 18292, refundsEurCents: 0, disputedEurCents: 0 },
    rows: [],
    blockedEurCents: 0,
    blockedMonths: [],
    feeInvoice: { id: "inv-1", number: "COM/2026/0012" },
    feeInvoiceExpected: true,
    documentHint: "",
  };
  const row = {
    number: "1/2026",
    date: "2026-06-02T09:00:00.000Z",
    customerName: "Anna Bianchi",
    customerHasVatNumber: false,
    customerTaxId: null,
    paidAt: "2026-06-02T09:00:00.000Z",
    jobLabel: "Idraulico",
    totalEurCents: 5000,
    currentEurCents: 5000,
    withholdingEurCents: null,
    stampDuty: false,
    amountChanged: false,
  };
  const yearly = (receipts: (typeof row)[]): CourtesyYearSummary => ({ year: 2026, who: "Mario Rossi", receipts });

  const invoiceView = {
    id: "i",
    number: "COM/2026/0012",
    source: "JOB_FEES",
    creditNote: false,
    periodMonth: "2026-12",
    issuedAt: "2027-01-01T06:00:00Z",
    totalEurCents: 1708,
    sdiStatus: "SENT",
    issuer: { name: "Società", lines: [] },
    recipient: { name: "Mario Rossi", lines: [] },
    lines: [{ description: "Trattenuta", detail: null, group: "Idraulico", taxableEurCents: 1400 }],
    taxableEurCents: 1400,
    vatEurCents: 308,
    roundingEurCents: 0,
    vatRatePercent: 22,
    relatedNumber: null,
    vatRecoverable: true,
    onlinePaidEurCents: 20000,
  };

  function build(movementsByProfile: Record<string, number>, yearlyByProfile: Record<string, CourtesyYearSummary>, invoicesByProfile: Record<string, number> = {}) {
    const recipient = (id: string) => ({ professionalProfileId: id, accountantEmail: `studio-${id}@esempio.it`, fiscalFirstName: "Mario", fiscalLastName: "Rossi", businessName: null, professionalProfile: { businessName: null } });
    const sends = new Set<string>();
    const prisma = {
      professionalFiscalProfile: { findMany: vi.fn().mockResolvedValue(Object.keys(movementsByProfile).map(recipient)) },
      accountantStatementSend: {
        findMany: vi.fn(({ where }: { where: { month: string } }) =>
          Promise.resolve([...sends].filter((k) => k.endsWith(`@${where.month}`)).map((k) => ({ professionalProfileId: k.split("@")[0] }))),
        ),
        create: vi.fn(({ data }: { data: { professionalProfileId: string; month: string } }) => {
          sends.add(`${data.professionalProfileId}@${data.month}`);
          return Promise.resolve(data);
        }),
        deleteMany: vi.fn(({ where }: { where: { professionalProfileId: string; month: string } }) => {
          sends.delete(`${where.professionalProfileId}@${where.month}`);
          return Promise.resolve({ count: 1 });
        }),
      },
    };
    const email = { send: vi.fn().mockResolvedValue(true) };
    const courtesy = { yearSummaryForProfile: vi.fn((id: string) => Promise.resolve(yearlyByProfile[id] ?? yearly([]))) };
    const invoices = { invoiceView: vi.fn().mockResolvedValue(invoiceView) };
    const service = new StatementsService(prisma as never, email as never, invoices as never, courtesy as never);
    vi.spyOn(service, "build").mockImplementation((id: string) =>
      Promise.resolve({ statement, csvRows: [], movements: movementsByProfile[id] ?? 0, invoices: Array.from({ length: invoicesByProfile[id] ?? 0 }, () => ({ id: "i" }) as never) }),
    );
    return { service, email, courtesy };
  }

  it("il 1° gennaio parte con l'estratto di dicembre, o da solo se dicembre è vuoto", async () => {
    const { service, email, courtesy } = build({ a: 3, b: 0, c: 0 }, { a: yearly([row]), b: yearly([row]) });
    const sent = await service.sendAccountantStatements(new Date("2027-01-01T07:00:00Z"));

    expect(sent).toBe(2);
    expect(courtesy.yearSummaryForProfile).toHaveBeenCalledWith("a", 2026);
    const byTo = (to: string) => email.send.mock.calls.find(([p]) => p.to === to)?.[0];
    // Con i movimenti di dicembre: estratto e riepilogo nella stessa email.
    const withStatement = byTo("studio-a@esempio.it");
    expect(withStatement.subject).toBe("Estratto di dicembre 2026 e riepilogo del 2026 di Mario Rossi");
    expect(withStatement.attachments.map((a: { filename: string }) => a.filename)).toEqual(["estratto-2026-12.pdf", "estratto-2026-12.csv", "documenti-clienti-2026.pdf", "documenti-clienti-2026.csv"]);
    // Dicembre senza movimenti: solo il riepilogo.
    const onlyYearly = byTo("studio-b@esempio.it");
    expect(onlyYearly.subject).toBe("Riepilogo del 2026 di Mario Rossi");
    expect(onlyYearly.attachments.map((a: { filename: string }) => a.filename)).toEqual(["documenti-clienti-2026.pdf", "documenti-clienti-2026.csv"]);
    expect(onlyYearly.attachments[1].content).toContain("Ricevuta per prestazione occasionale;1/2026");
    // Niente movimenti e nessun documento: nessuna email.
    expect(byTo("studio-c@esempio.it")).toBeUndefined();
  });

  it("negli altri mesi il riepilogo non c'è", async () => {
    const { service, email, courtesy } = build({ a: 2, b: 0 }, { a: yearly([row]), b: yearly([row]) });
    expect(await service.sendAccountantStatements(new Date("2027-02-01T07:00:00Z"))).toBe(1);
    expect(courtesy.yearSummaryForProfile).not.toHaveBeenCalled();
    expect(email.send.mock.calls[0]![0].attachments).toHaveLength(2);
  });

  it("le nostre fatture del mese vanno al commercialista con l'estratto", async () => {
    const { service, email } = build({ a: 2 }, {}, { a: 1 });
    expect(await service.sendAccountantStatements(new Date("2027-02-01T07:00:00Z"))).toBe(1);
    const sent = email.send.mock.calls[0]![0];
    expect(sent.attachments.map((a: { filename: string }) => a.filename)).toEqual(["estratto-2027-01.pdf", "estratto-2027-01.csv", "fattura-COM-2026-0012.pdf"]);
    expect(sent.text).toContain("In allegato anche la nostra fattura del mese in PDF.");
  });

  it("rilanciato da Admin, l'estratto già mandato non riparte; quello non riuscito sì", async () => {
    const { service, email } = build({ a: 2, b: 1 }, {});
    email.send.mockImplementation((p: { to: string }) => Promise.resolve(p.to !== "studio-b@esempio.it"));
    expect(await service.sendAccountantStatements(new Date("2027-02-01T07:00:00Z"))).toBe(1);
    email.send.mockClear();
    email.send.mockResolvedValue(true);
    expect(await service.sendAccountantStatementsFor("2027-01")).toBe(1);
    expect(email.send.mock.calls.map(([p]) => p.to)).toEqual(["studio-b@esempio.it"]);
  });

  it("testo dell'email con e senza estratto", () => {
    const both = accountantStatementEmail("Mario Rossi", statement, yearly([row]));
    expect(both.paragraphs.join(" ")).toContain("C'è anche il **riepilogo del 2026**: le ricevute per prestazione occasionale date ai clienti nell'anno, in PDF e nel foglio di calcolo.");
    expect(both.details).toContainEqual({ label: "Ricevute del 2026", value: "50,00 €" });

    const alone = accountantStatementEmail("Mario Rossi", null, yearly([row]));
    expect(alone.title).toBe("Riepilogo del 2026");
    expect(alone.paragraphs).toEqual(["Le mandiamo il **riepilogo del 2026** di **Mario Rossi**, come ci ha chiesto: le ricevute per prestazione occasionale date ai clienti nell'anno, in PDF e nel foglio di calcolo. A dicembre non ci sono stati movimenti, quindi niente estratto del mese."]);
    expect(alone.details).toEqual([{ label: "Ricevute del 2026", value: "50,00 €" }]);
  });
});

describe("documenti da sistemare a dicembre", () => {
  const doc = (professionalProfileId: string, bookingId: string, number: number, pdfTotalEurCents: number | null, grossAmountEurCents: number | null) => ({
    bookingId,
    professionalProfileId,
    kind: "RECEIPT",
    receiptNumber: `${number}/2026`,
    year: 2026,
    pdfDownloadedAt: pdfTotalEurCents !== null ? new Date("2026-06-02T09:00:00Z") : null,
    pdfTotalEurCents,
    customerName: null,
    booking: {
      recipientName: null,
      recipientSurname: null,
      scheduledAt: new Date("2026-06-01T08:00:00Z"),
      professionalCompletedAt: new Date("2026-06-02T09:00:00Z"),
      jobPayment: grossAmountEurCents !== null ? { paymentMethod: "DIRECT", balanceDirect: false, paidEurCents: 0, refundedEurCents: 0, grossAmountEurCents } : null,
      client: { name: "Anna", surname: "Bianchi", deletedAt: null },
      quote: { invoiceRequest: null, guidedRequest: { category: { label: "Idraulico" } } },
    },
  });

  it("il 15 dicembre avvisa solo chi ha documenti con l'importo cambiato o senza importo", async () => {
    const prisma = {
      courtesyDocument: {
        findMany: vi.fn().mockResolvedValue([
          doc("p1", "b1", 1, 10000, 8000),
          doc("p1", "b2", 2, null, 5000),
          doc("p1", "b3", 3, null, null),
          doc("p2", "b4", 1, 5000, 5000),
          doc("p3", "b5", 1, 9000, 7000),
        ]),
      },
      booking: { findMany: vi.fn().mockResolvedValue([]) },
      // p3 ha chiuso l'account: non torna dalla ricerca.
      professionalProfile: { findMany: vi.fn().mockResolvedValue([{ id: "p1", userId: "u1", fiscalProfile: { accountantStatementsAt: new Date(), accountantEmail: "studio@esempio.it" } }]) },
    };
    const notifications = { notify: vi.fn().mockResolvedValue(undefined) };
    const service = new CourtesyCopyService(prisma as never, {} as never, {} as never, notifications as never);

    expect(await service.remindDocumentsToFix(new Date("2026-12-15T08:00:00Z"))).toBe(1);
    expect(prisma.courtesyDocument.findMany.mock.calls[0]![0].where).toEqual({ year: 2026, kind: "RECEIPT", booking: { status: "COMPLETED" } });
    expect(prisma.professionalProfile.findMany.mock.calls[0]![0].where).toEqual({ id: { in: ["p1", "p3"] }, user: { deletedAt: null } });
    expect(notifications.notify).toHaveBeenCalledTimes(1);
    expect(notifications.notify).toHaveBeenCalledWith("u1", "CLIENT_DOCUMENTS_TO_FIX", {
      year: 2026,
      accountant: true,
      documents: [
        { label: "Ricevuta n. 1/2026", customerName: "Anna Bianchi", reason: "AMOUNT_CHANGED" },
        { label: "Ricevuta n. 3/2026", customerName: "Anna Bianchi", reason: "MISSING_AMOUNT" },
      ],
    });
  });

  it("email con l'elenco e cosa fare", () => {
    const ctx = { name: "Mario", category: null, city: null, businessName: null, when: null, proposedWhen: null };
    const payload = { year: 2026, accountant: true, documents: [{ label: "Ricevuta n. 1/2026", customerName: "Anna Bianchi", reason: "AMOUNT_CHANGED" }, { label: "Ricevuta n. 3/2026", customerName: null, reason: "MISSING_AMOUNT" }] };
    const email = renderEmail(notificationEmail("CLIENT_DOCUMENTS_TO_FIX", payload, ctx)!);
    expect(email.subject).toBe("Documenti da sistemare prima di fine anno");
    expect(email.text).toContain("Prima del riepilogo del 2026 ci sono 2 documenti dati ai clienti da sistemare.");
    expect(email.text).toContain("Ricevuta n. 1/2026, Anna Bianchi: Importo cambiato dopo il PDF");
    expect(email.text).toContain("Ricevuta n. 3/2026: Senza importo");
    expect(email.text).toContain("Il 1° gennaio il riepilogo parte da solo al tuo commercialista.");
    const single = renderEmail(notificationEmail("CLIENT_DOCUMENTS_TO_FIX", { ...payload, accountant: false, documents: payload.documents.slice(0, 1) }, ctx)!);
    expect(single.subject).toBe("Un documento da sistemare prima di fine anno");
    expect(single.text).toContain("Poi scarica il riepilogo dell'anno per il tuo commercialista.");
  });

  it("per chi fa le ricevute anche i lavori terminati senza ricevuta o con la ricevuta mai scaricata (§387)", async () => {
    const completed = (bookingId: string, at: string | null, scheduledAt: string) => ({
      professionalProfileId: "p1",
      status: "COMPLETED",
      professionalProfile: { fiscalProfile: { entityType: "PRIVATE_INDIVIDUAL" } },
      professionalCompletedAt: at ? new Date(at) : null,
      scheduledAt: new Date(scheduledAt),
      jobPayment: null,
      client: { name: "Sara", surname: "Neri", deletedAt: null },
      quote: { guidedRequest: { category: { label: "Idraulico" } } },
    });
    const notDownloaded = { ...doc("p1", "b6", 6, null, 5000), booking: { ...doc("p1", "b6", 6, null, 5000).booking, status: "COMPLETED" } };
    const unnumbered = { ...doc("p1", "b11", 0, null, null), receiptNumber: null, booking: { ...doc("p1", "b11", 0, null, null).booking, status: "COMPLETED" } };
    const notFinished = { ...doc("p1", "b7", 7, null, 5000), booking: { ...doc("p1", "b7", 7, null, 5000).booking, status: "CONFIRMED" } };
    const prisma = {
      courtesyDocument: { findMany: vi.fn().mockResolvedValue([notDownloaded, unnumbered, notFinished]) },
      booking: {
        findMany: vi.fn().mockResolvedValue([
          completed("b8", "2026-11-12T10:00:00Z", "2026-11-12T08:00:00Z"),
          // Terminato a Capodanno 2027 alle 0:30 di Roma: è dell'anno dopo.
          completed("b9", "2026-12-31T23:30:00Z", "2026-12-31T20:00:00Z"),
          completed("b10", null, "2026-03-02T08:00:00Z"),
        ]),
      },
      professionalProfile: { findMany: vi.fn().mockResolvedValue([{ id: "p1", userId: "u1", fiscalProfile: null }]) },
    };
    const notifications = { notify: vi.fn().mockResolvedValue(undefined) };
    const service = new CourtesyCopyService(prisma as never, {} as never, {} as never, notifications as never);

    expect(await service.remindDocumentsToFix(new Date("2026-12-15T08:00:00Z"))).toBe(1);
    const where = prisma.booking.findMany.mock.calls[0]![0].where;
    expect(where).toMatchObject({ status: "COMPLETED", courtesyDocument: { is: null }, professionalProfile: { fiscalProfile: { is: { OR: [{ entityType: "PRIVATE_INDIVIDUAL" }, { entityPeriods: { some: { entityType: "PRIVATE_INDIVIDUAL" } } }] } } } });
    expect(where.OR[0].professionalCompletedAt).toEqual({ gte: new Date("2025-12-31T23:00:00Z"), lt: new Date("2026-12-31T23:00:00Z") });
    expect(notifications.notify.mock.calls[0]![2].documents).toEqual([
      { label: "Ricevuta n. 6/2026", customerName: "Anna Bianchi", reason: "NOT_DOWNLOADED" },
      // Senza numero: il lavoro e la data, non "Ricevuta senza numero".
      { label: "Ricevuta per Idraulico del 2 giugno 2026", customerName: "Anna Bianchi", reason: "MISSING_AMOUNT" },
      { label: "Idraulico del 2 marzo 2026", customerName: "Sara Neri", reason: "NO_RECEIPT" },
      { label: "Idraulico del 12 novembre 2026", customerName: "Sara Neri", reason: "NO_RECEIPT" },
    ]);
  });

  it("email con le ricevute da fare: cosa fare e il link alle richieste", () => {
    const ctx = { name: "Mario", category: null, city: null, businessName: null, when: null, proposedWhen: null };
    const missing = renderEmail(notificationEmail("CLIENT_DOCUMENTS_TO_FIX", { year: 2026, accountant: false, documents: [{ label: "Idraulico del 12 novembre 2026", customerName: "Sara Neri", reason: "NO_RECEIPT" }] }, ctx)!);
    expect(missing.text).toContain("Idraulico del 12 novembre 2026, Sara Neri: Manca la ricevuta");
    expect(missing.text).toContain("Se manca la ricevuta, preparala dal lavoro, scarica il PDF e dalla al cliente. Se l'hai fatta a mano, dillo al tuo commercialista: nel riepilogo non c'è.");
    expect(missing.text).not.toContain("Se l'importo è cambiato");
    expect(missing.text).toContain("/dashboard/richieste");
    const mixed = renderEmail(
      notificationEmail("CLIENT_DOCUMENTS_TO_FIX", { year: 2026, accountant: false, documents: [{ label: "Ricevuta n. 6/2026", customerName: null, reason: "NOT_DOWNLOADED" }, { label: "Ricevuta n. 1/2026", customerName: null, reason: "AMOUNT_CHANGED" }] }, ctx)!,
    );
    expect(mixed.text).toContain("Ricevuta n. 6/2026: Ricevuta mai scaricata");
    expect(mixed.text).toContain("Se l'importo è cambiato");
    expect(mixed.text).not.toContain("Se manca l'importo");
    expect(mixed.text).toContain("/dashboard/documenti");
  });
});

describe("promemoria della Certificazione Unica a gennaio", () => {
  const booking = (professionalProfileId: string, userId: string, name: string, vatNumber: string, withholdingAgent: boolean | null, withholding: boolean | null, completedAt: string) => ({
    professionalProfileId,
    status: "COMPLETED",
    professionalCompletedAt: new Date(completedAt),
    scheduledAt: new Date(completedAt),
    professionalProfile: { userId, fiscalProfile: { entityType: "PRIVATE_INDIVIDUAL" } },
    jobPayment: { paymentMethod: "DIRECT", balanceDirect: false, paidEurCents: 0, refundedEurCents: 0, grossAmountEurCents: 10000, balancePaidAt: null, depositPaidAt: null, directReportedAt: null },
    courtesyDocument: withholding === null ? null : { withholding, pdfTotalEurCents: 20000 },
    quote: { invoiceRequest: { name, vatNumber, withholdingAgent } },
  });

  it("il 15 gennaio elenca al professionista senza partita IVA le aziende che hanno trattenuto la ritenuta l'anno prima", async () => {
    const prisma = {
      booking: {
        findMany: vi.fn().mockResolvedValue([
          booking("p1", "u1", "Rossi Srl", "01234567890", null, null, "2026-05-10T09:00:00Z"),
          booking("p1", "u1", "Rossi Srl", "01234567890", true, true, "2026-09-10T09:00:00Z"),
          // Forfettario: non trattiene.
          booking("p1", "u1", "Verdi Studio", "09876543210", false, null, "2026-06-10T09:00:00Z"),
          // Il professionista ha tolto la spunta sulla ricevuta.
          booking("p2", "u2", "Neri Spa", "11111111111", true, false, "2026-06-10T09:00:00Z"),
        ]),
      },
    };
    const notifications = { notify: vi.fn().mockResolvedValue(undefined) };
    const service = new CourtesyCopyService(prisma as never, {} as never, {} as never, notifications as never);

    expect(await service.remindWithholdingCertificates(new Date("2027-01-15T08:00:00Z"))).toBe(1);
    expect(prisma.booking.findMany.mock.calls[0]![0].where).toMatchObject({
      status: "COMPLETED",
      professionalProfile: { fiscalProfile: { is: { OR: [{ entityType: "PRIVATE_INDIVIDUAL" }, { entityPeriods: { some: { entityType: "PRIVATE_INDIVIDUAL" } } }] } } },
      quote: { invoiceRequest: { is: { kind: "VAT" } } },
    });
    // 20% di 100 € (dal pagamento) + 20% di 200 € (dalla ricevuta).
    expect(notifications.notify).toHaveBeenCalledWith("u1", "WITHHOLDING_CERTIFICATES_REMINDER", {
      year: 2026,
      customers: [{ name: "Rossi Srl", taxId: "01234567890", withholdingEurCents: 6000 }],
    });
  });
});

describe("invio allo SdI con Openapi", () => {
  afterEach(() => vi.unstubAllGlobals());

  function stubFetch(responses: { status: number; body: unknown }[]) {
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string, init: RequestInit) => {
        calls.push({ url, init });
        const next = responses.shift() ?? { status: 500, body: null };
        return Promise.resolve(new Response(JSON.stringify(next.body), { status: next.status, headers: { "Content-Type": "application/json" } }));
      }),
    );
    return calls;
  }

  it("motivo dello scarto, con uno o più errori", () => {
    expect(sdiRejectionMessage({ lista_errori: { Errore: { Codice: "00305", Descrizione: "IdFiscaleIVA del cessionario non valido" } } })).toBe("00305: IdFiscaleIVA del cessionario non valido");
    expect(sdiRejectionMessage({ lista_errori: { Errore: [{ Codice: "00400", Descrizione: "A" }, { Descrizione: "B" }] } })).toBe("00400: A; B");
    expect(sdiRejectionMessage({})).toBeNull();
  });

  it("vale l'ultimo esito della fattura", () => {
    const body = {
      data: [
        { type: "NS", created_at: "2026-10-01T10:00:00+00:00", message: { lista_errori: { Errore: { Codice: "00305", Descrizione: "X" } } } },
        { type: "RC", created_at: "2026-10-02T10:00:00+00:00", message: {} },
      ],
    };
    expect(sdiOutcomeFromNotifications("u1", body)).toEqual({ sdiId: "u1", status: "DELIVERED", message: null });
    expect(sdiOutcomeFromNotifications("u1", { data: [body.data[0]] })).toEqual({ sdiId: "u1", status: "REJECTED", message: "00305: X" });
    expect(sdiOutcomeFromNotifications("u1", { data: [] })).toBeNull();
  });

  it("registra la società una volta sola, poi manda l'XML e legge l'esito della fattura", async () => {
    const calls = stubFetch([
      { status: 404, body: { success: false, message: "Fiscal ID not found or not registered" } },
      { status: 200, body: { success: true, data: { fiscal_id: "12345678903", active: true } } },
      { status: 200, body: { success: true, data: { uuid: "abc-123" } } },
      { status: 404, body: { success: false } },
    ]);
    const provider = new OpenapiSdiProvider("tok", true);
    await provider.ensureRegistered(sdiCompanyOf(issuer));
    await provider.ensureRegistered(sdiCompanyOf(issuer));
    expect((await provider.send("<xml/>")).sdiId).toBe("abc-123");
    expect(await provider.outcome("abc-123")).toBeNull();

    expect(calls.map((c) => `${c.init.method} ${c.url}`)).toEqual([
      "GET https://test.sdi.openapi.it/business_registry_configurations/12345678903",
      "POST https://test.sdi.openapi.it/business_registry_configurations",
      "POST https://test.sdi.openapi.it/invoices_legal_storage",
      "GET https://test.sdi.openapi.it/invoices_notifications/abc-123",
    ]);
    expect(JSON.parse(String(calls[1]!.init.body))).toEqual({ fiscal_id: "12345678903", name: "Professionisti S.r.l.", email: "societa@pec.it", apply_signature: false, apply_legal_storage: true });
    expect((calls[2]!.init.headers as Record<string, string>)["Content-Type"]).toBe("application/xml");
  });

  it("società sospesa e simulazione solo nella prova", async () => {
    stubFetch([{ status: 200, body: { data: { active: false } } }]);
    await expect(new OpenapiSdiProvider("tok", false).ensureRegistered(sdiCompanyOf(issuer))).rejects.toThrow("sospesa");
    await expect(new OpenapiSdiProvider("tok", false).simulateOutcome("abc", "RC")).rejects.toThrow("solo nella prova");
  });

  it("senza PEC la società non si registra", () => {
    expect(() => sdiCompanyOf({ ...issuer, pecEmail: null })).toThrow("PEC");
  });

  it("fattura di prova: cliente inventato, numero fuori dalle nostre serie", () => {
    const xml = sandboxTestInvoiceXml(issuer, new Date("2026-10-27T10:00:00Z"));
    expect(xml).toContain("<TipoDocumento>TD01</TipoDocumento>");
    expect(xml).toContain("<CodiceFiscale>RSSMRA80A01H501U</CodiceFiscale>");
    expect(xml).toMatch(/<Numero>PROVA-[0-9A-Z]+<\/Numero>/);
    expect(xml).toContain("<ImportoTotaleDocumento>1.22</ImportoTotaleDocumento>");
  });
});

describe("preventivo con la seconda pagina quasi vuota", () => {
  it("stringe spazi, titoli e totale e resta su una pagina", async () => {
    const blocks: PdfBlock[] = [{ type: "highlight", label: "Totale", value: "90 €", detail: "Tutto compreso" }];
    for (let i = 0; i < 9; i += 1) blocks.push({ type: "heading", text: `Parte ${i + 1}` }, { type: "text", lines: ["Una riga di testo del preventivo, abbastanza lunga da occupare la sua riga intera."] });
    let extra = 0;
    const model = () => ({ title: "Preventivo", blocks: [...blocks, ...Array.from({ length: extra }, (_, i): PdfBlock => ({ type: "heading", text: `In più ${i}` }))] });
    // Il primo titolo in più che, con gli spazi normali, porta su una seconda pagina.
    while (layout(model(), 16).doc.bufferedPageRange().count === 1) extra += 1;
    const pdf = await renderDocumentPdf(model());
    expect((pdf.toString("latin1").match(/\/Type \/Page\b/g) ?? []).length).toBe(1);
  });
});
