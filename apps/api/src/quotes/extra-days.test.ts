import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@professionisti/database";
import { QuotesService } from "./quotes.service";
import type { NotificationsService } from "../notifications/notifications.service";
import type { ProfessionalMetricsService } from "../professional-metrics/professional-metrics.service";
import type { TimelineService } from "../timeline/timeline.service";
import type { SubscriptionsService } from "../subscriptions/subscriptions.service";
import type { WhatsAppService } from "../whatsapp/whatsapp.service";

// "Servono altri giorni?": più giorni in una volta, in un giorno qualsiasi del
// lavoro, saltando sabato e domenica se finora non si è lavorato nel fine
// settimana (docs/changelog/2026-12-09-lavori-piu-giorni-giorni-a-scelta.md).

// Da lunedì 7 a giovedì 10 dicembre 2026, 8-17.
function setup(skippedDays: string[] = []) {
  const booking: Record<string, unknown> = {
    id: "b1",
    status: "CONFIRMED",
    professionalProfileId: "p1",
    recurringJobId: null,
    scheduledAt: new Date("2026-12-07T08:00:00.000Z"),
    scheduledEndAt: new Date("2026-12-10T17:00:00.000Z"),
    skippedDays,
    rescheduleRequestedAt: null,
    quote: { id: "q1", status: "ACCEPTED", guidedRequestId: "r1", guidedRequest: { clientId: "c1" } },
  };
  const quoteUpdate = vi.fn(async () => ({}));
  const prisma = {
    professionalProfile: { findUnique: vi.fn(async () => ({ id: "p1" })) },
    booking: {
      findUnique: vi.fn(async () => booking),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    quote: { update: quoteUpdate },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma)),
  };
  const notify = vi.fn(async () => undefined);
  const log = vi.fn(async () => undefined);
  const service = new QuotesService(
    prisma as unknown as PrismaClient,
    { notify } as unknown as NotificationsService,
    { touchActivity: vi.fn() } as unknown as ProfessionalMetricsService,
    { log } as unknown as TimelineService,
    {} as unknown as SubscriptionsService,
    {} as unknown as WhatsAppService,
  );
  return { service, quoteUpdate, notify, log };
}

// Martedì 8 dicembre 2026 alle 12 italiane.
const TUESDAY = new Date("2026-12-08T11:00:00.000Z");

describe("Servono altri giorni", () => {
  it("due giorni in più dal secondo giorno: si salta il fine settimana", async () => {
    const { service, quoteUpdate, notify, log } = setup();
    const result = await service.proposeExtraDay("pro1", "b1", 2, TUESDAY);
    expect(result.end).toBe("2026-12-14T17:00:00.000Z");
    expect(quoteUpdate).toHaveBeenCalledWith({
      where: { id: "q1" },
      data: expect.objectContaining({ clientProposedEndDate: new Date("2026-12-14T17:00:00.000Z"), clientProposedSkippedDays: ["2026-12-12", "2026-12-13"] }),
    });
    expect(notify).toHaveBeenCalledWith("c1", "QUOTE_DATE_CHANGED", expect.objectContaining({ extraDay: true, extraDays: 2 }));
    expect(log).toHaveBeenCalledWith("r1", "p1", "PROFESSIONAL", expect.stringContaining("2 giorni in più"));
  });

  it("un giorno in più non scrive extraDays", async () => {
    const { service, notify } = setup();
    await service.proposeExtraDay("pro1", "b1", 1, TUESDAY);
    expect(notify).toHaveBeenCalledWith("c1", "QUOTE_DATE_CHANGED", expect.not.objectContaining({ extraDays: expect.anything() }));
  });

  it("prima che il lavoro inizi no", async () => {
    const { service } = setup();
    await expect(service.proposeExtraDay("pro1", "b1", 1, new Date("2026-12-05T11:00:00.000Z"))).rejects.toThrow("durante il lavoro");
  });

  it("da 1 a 5 giorni alla volta", async () => {
    const { service } = setup();
    await expect(service.proposeExtraDay("pro1", "b1", 6, TUESDAY)).rejects.toThrow("da 1 a 5");
  });
});
