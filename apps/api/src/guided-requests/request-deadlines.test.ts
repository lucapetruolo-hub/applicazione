import { describe, expect, it, vi } from "vitest";
import { GuidedRequestsService } from "./guided-requests.service";

/**
 * Scadenze scelte da Luca il 17/12: urgenti una settimana dall'invio, con un
 * giorno scelto fino a 15 giorni dopo, anche se la scadenza salvata (60
 * giorni) è lontana (docs/changelog/2026-12-17-scadenze-richieste.md).
 */
describe("runExpiryCheck e scadenze del 17/12", () => {
  it("chiude le richieste con il giorno passato da più di 15 giorni e le urgenti dopo una settimana", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-31T08:00:00Z"));
    const old = { id: "gr-1", clientId: "c-1", status: "MATCHED", waitingTrade: null, preferredDate: new Date("2026-12-14T00:00:00Z"), expiresAt: new Date("2027-02-13T10:00:00Z") };
    const findMany = vi.fn().mockImplementation(({ where }: { where: { OR?: unknown } }) => Promise.resolve(where.OR ? [old] : []));
    const update = vi.fn().mockResolvedValue({});
    const notify = vi.fn().mockResolvedValue(undefined);
    const prisma = {
      lead: { findMany: vi.fn().mockResolvedValueOnce([]).mockResolvedValue([{ professionalProfileId: "p-1" }]), updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      guidedRequest: { findMany, update, updateMany: vi.fn() },
      quote: { findMany: vi.fn().mockResolvedValue([]) },
    };
    const timeline = { log: vi.fn().mockResolvedValue(undefined) };
    const service = new GuidedRequestsService(prisma as never, { notify } as never, {} as never, timeline as never, {} as never);
    try {
      await service.runExpiryCheck();
    } finally {
      vi.useRealTimers();
    }
    const closing = findMany.mock.calls.find(([arg]) => (arg as { where: { OR?: unknown } }).where.OR)?.[0] as { where: { OR: unknown[] } };
    expect(closing.where.OR).toEqual([
      { expiresAt: { lt: new Date("2026-12-31T08:00:00Z") } },
      { expiresAt: { not: null }, waitingTrade: null, isUrgent: false, preferredDate: { lt: new Date("2026-12-15T08:00:00Z") } },
      { expiresAt: { not: null }, waitingTrade: null, isUrgent: true, createdAt: { lt: new Date("2026-12-24T08:00:00Z") } },
      { expiresAt: { not: null }, waitingTrade: null, isUrgent: false, preferredDate: null, timing: "WEEK", createdAt: { lt: new Date("2026-12-16T08:00:00Z") } },
      { expiresAt: { not: null }, waitingTrade: null, isUrgent: false, preferredDate: null, createdAt: { lt: new Date("2026-12-01T08:00:00Z") } },
    ]);
    expect(update).toHaveBeenCalledWith({ where: { id: "gr-1" }, data: { status: "CLOSED", closedReason: "EXPIRED" } });
  });
  function reminderSetup(now: string, requests: Record<string, unknown>[]) {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(now));
    const findMany = vi.fn().mockImplementation(({ where }: { where: { choiceReminderSentAt?: unknown } }) =>
      Promise.resolve("choiceReminderSentAt" in where ? requests : []),
    );
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const notify = vi.fn().mockResolvedValue(undefined);
    const prisma = {
      lead: { findMany: vi.fn().mockResolvedValue([]), updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
      guidedRequest: { findMany, update: vi.fn(), updateMany },
      quote: { findMany: vi.fn().mockResolvedValue([]) },
    };
    const service = new GuidedRequestsService(prisma as never, { notify } as never, {} as never, { log: vi.fn() } as never, {} as never);
    return { service, findMany, updateMany, notify };
  }

  // "Con calma" inviata il 1/12: 30 giorni, a metà il 16/12 alle 10 (ora italiana 11).
  const calm = { id: "gr-2", clientId: "c-2", createdAt: new Date("2026-12-01T10:00:00Z"), expiresAt: new Date("2027-01-30T10:00:00Z"), preferredDate: null, isUrgent: false, timing: "CALM", waitingTrade: null };

  it("a metà del tempo, con preventivi e nessuno accettato, chiede al cliente se ha trovato qualcuno, una volta sola", async () => {
    const { service, findMany, updateMany, notify } = reminderSetup("2026-12-17T10:00:00Z", [calm]);
    try {
      await service.runExpiryCheck();
    } finally {
      vi.useRealTimers();
    }
    const query = findMany.mock.calls.find(([arg]) => "choiceReminderSentAt" in (arg as { where: object }).where)?.[0] as { where: Record<string, unknown> };
    expect(query.where).toMatchObject({ choiceReminderSentAt: null, waitingTrade: null, quotes: { some: { status: "SENT" } }, NOT: { quotes: { some: { booking: { is: { status: { not: "CANCELED" } } } } } } });
    expect(updateMany).toHaveBeenCalledWith({ where: { id: "gr-2", choiceReminderSentAt: null }, data: { choiceReminderSentAt: new Date("2026-12-17T10:00:00Z") } });
    expect(notify).toHaveBeenCalledWith("c-2", "REQUEST_CHOICE_REMINDER", { guidedRequestId: "gr-2" });
  });

  it("prima di metà tempo e di notte non parte", async () => {
    const early = reminderSetup("2026-12-15T10:00:00Z", [calm]);
    try {
      await early.service.runExpiryCheck();
    } finally {
      vi.useRealTimers();
    }
    expect(early.notify).not.toHaveBeenCalledWith("c-2", "REQUEST_CHOICE_REMINDER", expect.anything());
    const night = reminderSetup("2026-12-17T23:30:00Z", [calm]);
    try {
      await night.service.runExpiryCheck();
    } finally {
      vi.useRealTimers();
    }
    expect(night.notify).not.toHaveBeenCalledWith("c-2", "REQUEST_CHOICE_REMINDER", expect.anything());
  });
});
