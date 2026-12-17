import { describe, expect, it, vi } from "vitest";
import { GuidedRequestsService } from "./guided-requests.service";

/**
 * Una richiesta con il giorno scelto passato da più di 7 giorni si chiude,
 * anche se la scadenza di sempre (60 giorni) è lontana
 * (docs/changelog/2026-12-17-tuoi-mestieri-e-date-passate.md).
 */
describe("runExpiryCheck e giorno scelto passato", () => {
  it("chiude anche le richieste con il giorno scelto passato da più di 7 giorni", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-23T08:00:00Z"));
    const old = { id: "gr-1", clientId: "c-1", status: "MATCHED", waitingTrade: null, preferredDate: new Date("2026-12-15T00:00:00Z"), expiresAt: new Date("2027-02-13T10:00:00Z") };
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
    expect(closing.where.OR).toEqual([{ expiresAt: { lt: new Date("2026-12-23T08:00:00Z") } }, { preferredDate: { lt: new Date("2026-12-15T08:00:00Z") } }]);
    expect(update).toHaveBeenCalledWith({ where: { id: "gr-1" }, data: { status: "CLOSED", closedReason: "EXPIRED" } });
  });
});
