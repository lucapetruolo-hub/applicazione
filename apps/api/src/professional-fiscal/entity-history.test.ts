import { describe, expect, it, vi } from "vitest";
import { CourtesyCopyService } from "../accounting/courtesy-copy.service";
import { JobDocumentsService } from "../accounting/job-documents.service";
import { CashbookService } from "../cashbook/cashbook.service";
import { SubscriptionWithdrawalService } from "../billing/subscription-withdrawal.service";
import { encryptFiscal } from "../common/fiscal-crypto";
import { entityTypeAt, jobDoneAt } from "./entity-history";

/**
 * Ogni lavoro tiene il tipo che il professionista aveva quando l'ha finito
 * (docs/changelog/2026-12-22-cambio-tipo-privato-partita-iva.md): qui ha
 * aperto la partita IVA il 1° giugno.
 */
const OPENED = new Date("2026-06-01T10:00:00Z");
const fiscal = {
  entityType: "SOLE_PROPRIETOR",
  chargesVat: true,
  fiscalFirstName: "Mario",
  fiscalLastName: "Rossi",
  fiscalCodiceFiscale: "RSSMRA85M01H501Q",
  businessName: null,
  vatNumber: "12345678903",
  registeredStreet: "Via Nuova",
  registeredHouseNumber: "2",
  registeredCity: "Pisa",
  registeredPostalCode: "56100",
  registeredProvince: "PI",
  registeredCountry: "IT",
  sdiRecipientCode: null,
  pecEmail: null,
  entityPeriods: [
    {
      entityType: "PRIVATE_INDIVIDUAL",
      chargesVat: null,
      endedAt: OPENED,
      issuer: { entityType: "PRIVATE_INDIVIDUAL", companyName: null, firstName: "Mario", lastName: "Rossi", vatNumber: null, taxCode: encryptFiscal("RSSMRA85M01H501Q"), street: "Via Vecchia", houseNumber: "1", postalCode: "56100", city: "Pisa", province: "PI", country: "IT", sdiRecipientCode: null, pecEmail: null, chargesVat: false },
    },
  ],
};

function booking(completedAt: string, over: Record<string, unknown> = {}) {
  return {
    id: "b1",
    clientId: "client-1",
    professionalProfileId: "p1",
    status: "COMPLETED",
    scheduledAt: new Date(completedAt),
    professionalCompletedAt: new Date(completedAt),
    recipientName: null,
    recipientSurname: null,
    client: { name: "Anna", surname: "Bianchi" },
    finalItems: [],
    jobPayment: null,
    courtesyDocument: null,
    professionalProfile: { userId: "pro-1", businessName: "Mario Rossi", fiscalProfile: fiscal },
    quote: null,
    ...over,
  };
}

describe("il tipo in un dato momento", () => {
  it("prima del cambio quello di allora, dopo quello di oggi, anche con più cambi", () => {
    const back = { entityType: "PRIVATE_INDIVIDUAL", entityPeriods: [{ entityType: "SOLE_PROPRIETOR", endedAt: new Date("2026-09-01T00:00:00Z") }, { entityType: "PRIVATE_INDIVIDUAL", endedAt: OPENED }] };
    expect(entityTypeAt(back, new Date("2026-05-01T00:00:00Z"))).toBe("PRIVATE_INDIVIDUAL");
    expect(entityTypeAt(back, new Date("2026-07-01T00:00:00Z"))).toBe("SOLE_PROPRIETOR");
    expect(entityTypeAt(back, new Date("2026-10-01T00:00:00Z"))).toBe("PRIVATE_INDIVIDUAL");
    expect(entityTypeAt(back, null)).toBe("PRIVATE_INDIVIDUAL");
  });

  it("un lavoro non finito segue il tipo di oggi", () => {
    expect(jobDoneAt({ status: "CONFIRMED", professionalCompletedAt: null, scheduledAt: new Date("2026-05-01T00:00:00Z") })).toBeNull();
  });
});

describe("ricevute dei lavori fatti da privato, dopo aver aperto la partita IVA", () => {
  const courtesy = (found: unknown) =>
    new CourtesyCopyService(
      { booking: { findUnique: vi.fn().mockResolvedValue(found) }, courtesyDocument: { findUnique: vi.fn().mockResolvedValue(null), findFirst: vi.fn().mockResolvedValue(null) } } as never,
      { profileIdOf: vi.fn().mockResolvedValue("p1") } as never,
      {} as never,
      {} as never,
    );

  it("la ricevuta si fa ancora, coi dati di allora e senza la partita IVA", async () => {
    const copy = await courtesy(booking("2026-05-10T09:00:00Z")).forProfessional("pro-1", "b1");
    expect(copy.issuer.lines.join(" ")).not.toContain("P.IVA");
    expect(copy.issuer.lines.join(" ")).toContain("Via Vecchia");
    expect(copy.issuer.lines.join(" ")).toContain("RSSMRA85M01H501Q");
  });

  it("il lavoro finito dopo vuole la fattura", async () => {
    await expect(courtesy(booking("2026-06-10T09:00:00Z")).forProfessional("pro-1", "b1")).rejects.toThrow("Con la partita IVA la fattura");
  });

  it("anche i documenti del lavoro seguono la data", async () => {
    const view = (completedAt: string) => new JobDocumentsService({ booking: { findUnique: vi.fn().mockResolvedValue(booking(completedAt)) } } as never).forUser("pro-1", "b1");
    expect((await view("2026-05-10T09:00:00Z")).ownInvoice).toBe(false);
    expect((await view("2026-06-10T09:00:00Z")).ownInvoice).toBe(true);
  });
});

describe("entrate e uscite dell'anno del passaggio", () => {
  const move = (date: string) => ({ date, source: "DIRECT", label: "", detail: "", amountEurCents: 12200, vatEurCents: null, document: "" });
  const overview = (profile: unknown, settings: unknown = null) =>
    new CashbookService(
      {
        professionalProfile: { findUnique: vi.fn().mockResolvedValue({ id: "p1" }) },
        professionalCashbookSettings: { findUnique: vi.fn().mockResolvedValue(settings) },
        professionalFiscalProfile: { findUnique: vi.fn().mockResolvedValue(profile) },
        professionalExpense: { findMany: vi.fn().mockResolvedValue([]) },
        externalJob: { count: vi.fn().mockResolvedValue(0), findMany: vi.fn().mockResolvedValue([]) },
        booking: { findMany: vi.fn().mockResolvedValue([]) },
        jobPayment: { findMany: vi.fn().mockResolvedValue([]) },
      } as never,
      { cashMovements: vi.fn().mockResolvedValue([move("2026-05-10"), move("2026-06-10")]) } as never,
    ).overview("pro-1", 2026, new Date("2026-12-22T10:00:00Z"));

  it("l'IVA solo sui soldi presi con la partita IVA", async () => {
    const data = await overview(fiscal);
    expect(data.regime).toBe("VAT");
    expect(data.regimeChangedOn).toBe("2026-06-01");
    expect(data.incomeVatEurCents).toBe(2200);
    expect(data.totals.incomeEurCents).toBe(24400);
  });

  it("la stima del forfettario non conta le entrate da privato", async () => {
    const data = await overview({ ...fiscal, chargesVat: false }, { includeExternalJobs: false, taxCoefficient: "COSTRUZIONI", taxRatePercent: 15, vatRatePercent: 22 });
    expect(data.regime).toBe("FORFETTARIO");
    expect(data.regimeIncomeEurCents).toBe(12200);
    const alone = await overview({ ...fiscal, chargesVat: false, entityPeriods: [] }, { includeExternalJobs: false, taxCoefficient: "COSTRUZIONI", taxRatePercent: 15, vatRatePercent: 22 });
    expect(JSON.stringify(data.taxEstimate)).not.toBe(JSON.stringify(alone.taxEstimate));
  });
});

describe("recesso dall'abbonamento: conta chi era quando ha pagato", () => {
  const paidOn = (paidAt: string, profile: unknown) => {
    const service = new SubscriptionWithdrawalService(
      {
        professionalProfile: { findUnique: vi.fn().mockResolvedValue({ id: "p1", businessName: "Mario Rossi", fiscalProfile: profile }) },
        subscriptionWithdrawal: { findFirst: vi.fn().mockResolvedValue(null) },
        subscription: { findUnique: vi.fn().mockResolvedValue({ stripeSubscriptionId: "sub_1", status: "ACTIVE" }) },
      } as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const internals = service as unknown as { eligiblePayment: unknown; usage: unknown };
    internals.eligiblePayment = vi.fn().mockResolvedValue({ stripeInvoiceId: "in_1", paidAt: new Date(paidAt), paidEurCents: 1900, tierLabel: "Base" });
    internals.usage = vi.fn().mockResolvedValue({ proposedRefundEurCents: 1000 });
    return service.myOption("pro-1", new Date("2026-06-05T10:00:00Z"));
  };

  it("chi ha pagato da privato non perde il recesso aprendo la partita IVA", async () => {
    expect(await paidOn("2026-05-30T10:00:00Z", fiscal)).toMatchObject({ state: "AVAILABLE" });
  });

  it("chi ha pagato con la partita IVA non lo ottiene passando a privato", async () => {
    const closed = { entityType: "PRIVATE_INDIVIDUAL", entityPeriods: [{ entityType: "SOLE_PROPRIETOR", endedAt: new Date("2026-06-03T10:00:00Z") }] };
    expect(await paidOn("2026-06-02T10:00:00Z", closed)).toBeNull();
  });
});
