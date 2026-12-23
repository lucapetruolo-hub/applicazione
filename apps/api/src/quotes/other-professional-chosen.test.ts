import { afterEach, describe, expect, it, vi } from "vitest";
import { ConflictException, ForbiddenException } from "@nestjs/common";
import { CLAUSES_VERSION } from "@professionisti/shared";
import type { PrismaClient } from "@professionisti/database";
import { QuotesService } from "./quotes.service";
import type { NotificationsService } from "../notifications/notifications.service";
import type { ProfessionalMetricsService } from "../professional-metrics/professional-metrics.service";
import type { TimelineService } from "../timeline/timeline.service";
import type { SubscriptionsService } from "../subscriptions/subscriptions.service";
import type { WhatsAppService } from "../whatsapp/whatsapp.service";

// Appena il cliente accetta il preventivo di un altro professionista, la
// richiesta si chiude per tutti gli altri: niente preventivi nuovi
// (docs/changelog/2026-12-17-scadenze-richieste.md).
function setup(otherJob: boolean, profile: object = {}, entityType = "PRIVATE_INDIVIDUAL") {
  const prisma = {
    professionalProfile: { findUnique: vi.fn(async () => ({ id: "p2", ...profile })) },
    professionalFiscalProfile: { findUnique: vi.fn(async () => ({ entityType })) },
    lead: {
      findUnique: vi.fn(async () => ({
        id: "l2",
        guidedRequestId: "r1",
        guidedRequest: { id: "r1", closedReason: null, client: { deletedAt: null }, category: { label: "Idraulico", slug: "idraulico" } },
      })),
    },
    quote: { findFirst: vi.fn(async () => null) },
    booking: { findFirst: vi.fn(async () => (otherJob ? { id: "b1" } : null)) },
  };
  const service = new QuotesService(
    prisma as unknown as PrismaClient,
    {} as unknown as NotificationsService,
    {} as unknown as ProfessionalMetricsService,
    {} as unknown as TimelineService,
    {} as unknown as SubscriptionsService,
    {} as unknown as WhatsAppService,
  );
  return { service, prisma };
}

describe("Richiesta già affidata a un altro professionista", () => {
  it("non si può più mandare un preventivo nuovo", async () => {
    const { service, prisma } = setup(true);
    await expect(service.createOrUpdate("pro2", { requestId: "r1" } as never)).rejects.toThrow(ConflictException);
    await expect(service.createOrUpdate("pro2", { requestId: "r1" } as never)).rejects.toThrow("Il cliente ha già scelto un altro professionista");
    expect(prisma.booking.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ quote: { guidedRequestId: "r1" } }) }));
  });

  it("senza lavori di altri il controllo non ferma l'invio", async () => {
    const { service } = setup(false);
    // Va avanti e si ferma più in là (verifica d'identità, mock vuoti): basta che non sia il 409.
    await expect(service.createOrUpdate("pro2", { requestId: "r1" } as never)).rejects.not.toThrow("Il cliente ha già scelto un altro professionista");
  });
});

// Clausole pesanti dei Termini approvate a parte
// (docs/changelog/2026-12-23-clausole-da-approvare.md).
describe("Clausole da approvare prima di un preventivo nuovo", () => {
  afterEach(() => {
    delete process.env.EMAIL_VERIFICATION_REQUIRED;
  });
  const profile = { isDemo: false, verified: true, clausesApprovedVersion: null };

  it("con partita IVA il preventivo non parte finché non le approva", async () => {
    process.env.EMAIL_VERIFICATION_REQUIRED = "true";
    const { service } = setup(false, profile, "SOLE_PROPRIETOR");
    await expect(service.createOrUpdate("pro2", { requestId: "r1" } as never)).rejects.toThrow(ForbiddenException);
    await expect(service.createOrUpdate("pro2", { requestId: "r1" } as never)).rejects.toThrow("approva le clausole");
  });

  it("approvate, o da privato, non fermano nulla", async () => {
    process.env.EMAIL_VERIFICATION_REQUIRED = "true";
    const approved = setup(false, { ...profile, clausesApprovedVersion: CLAUSES_VERSION }, "SOLE_PROPRIETOR");
    await expect(approved.service.createOrUpdate("pro2", { requestId: "r1" } as never)).rejects.not.toThrow("approva le clausole");
    const individual = setup(false, profile, "PRIVATE_INDIVIDUAL");
    await expect(individual.service.createOrUpdate("pro2", { requestId: "r1" } as never)).rejects.not.toThrow("approva le clausole");
  });
});
