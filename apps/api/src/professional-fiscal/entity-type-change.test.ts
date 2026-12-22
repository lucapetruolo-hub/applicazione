import { describe, expect, it, vi } from "vitest";
import { ProfessionalFiscalService, samePerson } from "./professional-fiscal.service";

/**
 * Passaggio tra privato, partita IVA e azienda
 * (docs/changelog/2026-12-22-cambio-tipo-privato-partita-iva.md).
 */
const person = {
  id: "fp-1",
  professionalProfileId: "pro-1",
  fiscalFirstName: "Mario",
  fiscalLastName: "Rossi",
  fiscalCodiceFiscale: "RSSMRA85M01H501Q",
  dateOfBirth: new Date("1985-08-01T00:00:00Z"),
  vatNumber: null as string | null,
  businessRegistrationNumber: null,
  chargesVat: null as boolean | null,
  stripeConnectAccountId: null as string | null,
  representative: null as { firstName: string; lastName: string; codiceFiscale: string | null } | null,
  registeredStreet: "Via Roma",
  registeredHouseNumber: "1",
  registeredCity: "Pisa",
  registeredPostalCode: "56100",
  registeredProvince: "PI",
  registeredCountry: "IT",
};
const VAT = "12345678903";

function build(existing: Partial<typeof person> & { entityType: string }, open: { jobs?: number; issues?: number; bankDisputes?: number; heldEurCents?: number; owedEurCents?: number } = {}) {
  const before = { ...person, ...existing };
  let row: Record<string, unknown> = before;
  const prisma = {
    professionalProfile: { findUnique: vi.fn().mockResolvedValue({ id: "pro-1", businessName: "Mario Rossi" }) },
    professionalFiscalProfile: {
      findUnique: vi.fn(async () => row),
      findMany: vi.fn().mockResolvedValue([]),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => (row = { ...row, ...data })),
    },
    fiscalRepresentative: { upsert: vi.fn() },
    fiscalEntityPeriod: { create: vi.fn() },
    user: { findUnique: vi.fn().mockResolvedValue({ testAccountAt: null }) },
    booking: { count: vi.fn().mockResolvedValue(open.jobs ?? 0) },
    jobIssue: { count: vi.fn().mockResolvedValue(open.issues ?? 0) },
    dispute: { count: vi.fn().mockResolvedValue(0) },
    jobPayment: {
      count: vi.fn().mockResolvedValue(open.bankDisputes ?? 0),
      findMany: vi.fn().mockResolvedValue(open.heldEurCents ? [{ paidEurCents: open.heldEurCents, refundedEurCents: 0 }] : []),
      aggregate: vi.fn().mockResolvedValue({ _sum: { professionalDebtEurCents: open.owedEurCents ?? 0 } }),
    },
  };
  const audit = { record: vi.fn() };
  const verification = { revokeAfterOwnChange: vi.fn() };
  const service = new ProfessionalFiscalService(prisma as never, audit as never, verification as never, {} as never, { syncForFiscalProfile: vi.fn() } as never);
  const save = (input: Record<string, unknown>) => service.upsertMine("user-1", input as never);
  return { prisma, audit, verification, save, service };
}

describe("cambio del tipo e Stripe", () => {
  it("con Stripe collegato un'azienda non diventa una persona, né il contrario", async () => {
    const toCompany = build({ entityType: "SOLE_PROPRIETOR", vatNumber: VAT, stripeConnectAccountId: "acct_1" });
    await expect(toCompany.save({ entityType: "BUSINESS" })).rejects.toThrow("il conto di una persona non può diventare");
    const toPerson = build({ entityType: "BUSINESS", vatNumber: VAT, stripeConnectAccountId: "acct_1" });
    await expect(toPerson.save({ entityType: "PRIVATE_INDIVIDUAL", vatClosedConfirmed: true })).rejects.toThrow("il conto di una persona non può diventare");
    expect(toCompany.prisma.professionalFiscalProfile.update).not.toHaveBeenCalled();
    expect(toPerson.prisma.professionalFiscalProfile.update).not.toHaveBeenCalled();
  });

  it("con Stripe collegato privato e partita IVA si scambiano: per Stripe è la stessa persona", async () => {
    const opens = build({ entityType: "PRIVATE_INDIVIDUAL", stripeConnectAccountId: "acct_1" });
    await expect(opens.save({ entityType: "SOLE_PROPRIETOR", vatNumber: VAT, chargesVat: false })).resolves.toMatchObject({ entityType: "SOLE_PROPRIETOR", stripeConnectAccountId: "acct_1" });
    const closes = build({ entityType: "SOLE_PROPRIETOR", vatNumber: VAT, stripeConnectAccountId: "acct_1" });
    await expect(closes.save({ entityType: "PRIVATE_INDIVIDUAL", vatClosedConfirmed: true })).resolves.toMatchObject({ entityType: "PRIVATE_INDIVIDUAL", stripeConnectAccountId: "acct_1" });
  });
});

describe("quando il passaggio si ferma", () => {
  it("aprire la partita IVA non si ferma mai, anche con lavori e segnalazioni aperte", async () => {
    const { save } = build({ entityType: "PRIVATE_INDIVIDUAL" }, { jobs: 2, issues: 1, heldEurCents: 5000 });
    await expect(save({ entityType: "SOLE_PROPRIETOR", vatNumber: VAT, chargesVat: true })).resolves.toMatchObject({ entityType: "SOLE_PROPRIETOR" });
  });

  it.each([
    [{ jobs: 2 }, "2 lavori accettati da finire"],
    [{ issues: 1 }, "1 segnalazione di un cliente"],
    [{ bankDisputes: 1 }, "1 contestazione in banca"],
    [{ heldEurCents: 5000 }, "50,00 € pagati online"],
    [{ owedEurCents: 3000 }, "30,00 € da restituire"],
  ])("chiudere la partita IVA o passare ad azienda si ferma con %j", async (open, text) => {
    for (const [from, to] of [
      ["SOLE_PROPRIETOR", "PRIVATE_INDIVIDUAL"],
      ["SOLE_PROPRIETOR", "BUSINESS"],
      ["PRIVATE_INDIVIDUAL", "BUSINESS"],
    ]) {
      const { save, prisma } = build({ entityType: from!, vatNumber: from === "PRIVATE_INDIVIDUAL" ? null : VAT }, open);
      const error = await save({ entityType: to, vatClosedConfirmed: true }).then(
        () => "",
        (err: Error) => err.message.replace(/\u00a0/g, " "),
      );
      expect(error).toContain(text);
      expect(prisma.professionalFiscalProfile.update).not.toHaveBeenCalled();
    }
  });

  it("senza cambiare tipo i dati si correggono sempre", async () => {
    const { save, prisma } = build({ entityType: "SOLE_PROPRIETOR", vatNumber: VAT }, { jobs: 3 });
    await expect(save({ entityType: "SOLE_PROPRIETOR", registeredStreet: "Via Nuova" })).resolves.toMatchObject({ registeredStreet: "Via Nuova" });
    expect(prisma.fiscalEntityPeriod.create).not.toHaveBeenCalled();
  });
});

describe("passaggio a Privato", () => {
  it("chiede di confermare che la partita IVA è chiusa, e lo scrive nel registro", async () => {
    const without = build({ entityType: "SOLE_PROPRIETOR", vatNumber: VAT });
    await expect(without.save({ entityType: "PRIVATE_INDIVIDUAL" })).rejects.toThrow("aver chiuso la partita IVA");
    expect(without.prisma.professionalFiscalProfile.update).not.toHaveBeenCalled();
    const confirmed = build({ entityType: "SOLE_PROPRIETOR", vatNumber: VAT });
    await confirmed.save({ entityType: "PRIVATE_INDIVIDUAL", vatClosedConfirmed: true });
    expect(confirmed.audit.record).toHaveBeenCalledWith(expect.objectContaining({ fieldName: "vatClosedConfirmed", newValue: true }));
  });

  it("cancella Partita IVA, REA e IVA nelle fatture del tipo di prima", async () => {
    const { save, prisma } = build({ entityType: "SOLE_PROPRIETOR", vatNumber: VAT, businessRegistrationNumber: "LT-123456" as never, chargesVat: true });
    await save({ entityType: "PRIVATE_INDIVIDUAL", vatNumber: VAT, vatClosedConfirmed: true });
    expect(prisma.professionalFiscalProfile.update.mock.calls[0]?.[0].data).toMatchObject({ entityType: "PRIVATE_INDIVIDUAL", vatNumber: null, businessRegistrationNumber: null, chargesVat: null });
  });
});

describe("il tipo di prima resta per i lavori già fatti", () => {
  it("salva tipo e intestazione di allora, col codice fiscale cifrato", async () => {
    const { save, prisma } = build({ entityType: "PRIVATE_INDIVIDUAL" });
    await save({ entityType: "SOLE_PROPRIETOR", vatNumber: VAT, chargesVat: true });
    const data = prisma.fiscalEntityPeriod.create.mock.calls[0]?.[0].data;
    expect(data).toMatchObject({ fiscalProfileId: "fp-1", entityType: "PRIVATE_INDIVIDUAL", issuer: { firstName: "Mario", vatNumber: null, city: "Pisa" } });
    expect(data.issuer.taxCode).not.toContain("RSSMRA");
  });
});

describe("documento e selfie quando cambia il tipo", () => {
  it("restano validi tra privato e partita IVA", async () => {
    const { save, verification } = build({ entityType: "PRIVATE_INDIVIDUAL" });
    await save({ entityType: "SOLE_PROPRIETOR", vatNumber: VAT, chargesVat: true, fiscalFirstName: "mario", dateOfBirth: "1985-08-01" });
    expect(verification.revokeAfterOwnChange).not.toHaveBeenCalled();
  });

  it("restano validi verso un'azienda solo se il legale rappresentante ha lo stesso codice fiscale", async () => {
    const company = { entityType: "BUSINESS", vatNumber: VAT, businessName: "Rossi S.r.l.", businessRegistrationNumber: "PI-123456" };
    const same = build({ entityType: "SOLE_PROPRIETOR", vatNumber: VAT });
    await same.save({ ...company, representative: { firstName: "Mario", lastName: "Rossi", codiceFiscale: "RSSMRA85M01H501Q" } });
    expect(same.verification.revokeAfterOwnChange).not.toHaveBeenCalled();
    // Stesso nome senza codice fiscale: può essere un omonimo.
    const unknown = build({ entityType: "SOLE_PROPRIETOR", vatNumber: VAT });
    await unknown.save({ ...company, representative: { firstName: "Mario", lastName: "Rossi" } });
    expect(unknown.verification.revokeAfterOwnChange).toHaveBeenCalled();
  });

  it("si rifanno se cambia la persona, anche con lo stesso tipo", async () => {
    const { save, verification } = build({ entityType: "PRIVATE_INDIVIDUAL" });
    await save({ fiscalFirstName: "Marco", fiscalCodiceFiscale: "RSSMRC85M01H501S" });
    expect(verification.revokeAfterOwnChange).toHaveBeenCalled();
  });
});

describe("link del legale rappresentante quando cambia (docs/changelog/2026-12-15-verifica-legale-pagina-ferma.md)", () => {
  it("resta solo per la stessa persona, maiuscole e spazi a parte", () => {
    expect(samePerson({ firstName: "marco", lastName: "rossi" }, { firstName: " Marco", lastName: "ROSSI" })).toBe(true);
    expect(samePerson({ firstName: "Marco", lastName: "Rossi" }, { firstName: "Anna", lastName: "Rossi" })).toBe(false);
    expect(samePerson(null, { firstName: "Marco", lastName: "Rossi" })).toBe(false);
  });
});
