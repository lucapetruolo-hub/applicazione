import { describe, expect, it, vi } from "vitest";
import { FISCAL_DATA_AFTER_CARD, ProfessionalFiscalService } from "./professional-fiscal.service";

/** Dati fiscali solo dopo la carta (checklist del lancio punto 5bis, docs/changelog/2026-12-11-dati-fiscali-dopo-la-carta.md). */
function build(waitsForCard: boolean, existing: { fiscalDataCompleteAt: Date | null } | null) {
  const prisma = {
    professionalProfile: { findUnique: vi.fn().mockResolvedValue({ id: "pro-1" }) },
    professionalFiscalProfile: {
      findUnique: vi.fn().mockResolvedValue(existing ? { ...existing, representative: null, entityType: "PRIVATE_INDIVIDUAL" } : null),
      findMany: vi.fn().mockResolvedValue([]),
      create: vi.fn().mockRejectedValue(new Error("salvato")),
      update: vi.fn().mockRejectedValue(new Error("salvato")),
    },
    user: { findUnique: vi.fn().mockResolvedValue({ testAccountAt: null }) },
  };
  const subscriptions = { fiscalDataWaitsForCard: vi.fn().mockResolvedValue(waitsForCard), revokeUsedFreeMonths: vi.fn() };
  const service = new ProfessionalFiscalService(prisma as never, { record: vi.fn() } as never, {} as never, {} as never, {} as never, undefined, subscriptions as never);
  return { service, prisma, subscriptions };
}

const input = { entityType: "PRIVATE_INDIVIDUAL", fiscalFirstName: "Mario", fiscalLastName: "Rossi" } as never;

describe("ProfessionalFiscalService.upsertMine — prima la carta", () => {
  it("rifiuta i dati se la carta si può dare e manca, senza salvare", async () => {
    const { service, prisma, subscriptions } = build(true, null);
    await expect(service.upsertMine("user-1", input)).rejects.toThrow(FISCAL_DATA_AFTER_CARD);
    expect(subscriptions.fiscalDataWaitsForCard).toHaveBeenCalledWith("pro-1");
    expect(prisma.professionalFiscalProfile.create).not.toHaveBeenCalled();
    expect(prisma.professionalFiscalProfile.update).not.toHaveBeenCalled();
  });

  it("rifiuta anche la seconda parte se i dati non sono ancora completi", async () => {
    const { service, prisma } = build(true, { fiscalDataCompleteAt: null });
    await expect(service.upsertMine("user-1", input)).rejects.toThrow(FISCAL_DATA_AFTER_CARD);
    expect(prisma.professionalFiscalProfile.update).not.toHaveBeenCalled();
  });

  it("chi ha già i dati completi può correggerli anche senza carta", async () => {
    const { service, subscriptions } = build(true, { fiscalDataCompleteAt: new Date() });
    await expect(service.upsertMine("user-1", input)).rejects.toThrow("salvato");
    expect(subscriptions.fiscalDataWaitsForCard).not.toHaveBeenCalled();
  });

  it("senza Stripe o senza data di lancio si salva come prima", async () => {
    const { service } = build(false, null);
    await expect(service.upsertMine("user-1", input)).rejects.toThrow("salvato");
  });
});
