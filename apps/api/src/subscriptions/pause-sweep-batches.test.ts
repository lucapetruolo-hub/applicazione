import { describe, expect, it, vi } from "vitest";
import { PAUSE_SWEEP_BATCH, SubscriptionsService } from "./subscriptions.service";

/** Giro orario delle pause a blocchi (docs/changelog/2026-12-14-mille-persone-insieme.md). */
describe("SubscriptionsService.runPauseSweep — a blocchi", () => {
  it("passa tutti i professionisti, un blocco alla volta, partendo dall'ultimo id visto", async () => {
    vi.useFakeTimers();
    try {
      const ids = Array.from({ length: PAUSE_SWEEP_BATCH + 3 }, (_, i) => `p-${String(i).padStart(4, "0")}`);
      const findMany = vi.fn(async (args: { take: number; cursor?: { id: string }; skip?: number }) => {
        const start = args.cursor ? ids.indexOf(args.cursor.id) + (args.skip ?? 0) : 0;
        return ids.slice(start, start + args.take).map((id) => ({ id }));
      });
      const prisma = { professionalProfile: { findMany }, subscription: { findMany: vi.fn().mockResolvedValue([]) } };
      const service = new SubscriptionsService(prisma as never, {} as never, {} as never);
      const seen: string[] = [];
      vi.spyOn(service, "syncPause").mockImplementation(async (id: string) => {
        seen.push(id);
        return { reason: null, limitReached: false };
      });
      const run = service.runPauseSweep(new Date("2026-12-14T10:00:00Z"));
      await vi.runAllTimersAsync();
      await run;
      expect(seen).toEqual(ids);
      expect(findMany).toHaveBeenCalledTimes(2);
      expect(findMany.mock.calls[1]?.[0]).toMatchObject({ cursor: { id: ids[PAUSE_SWEEP_BATCH - 1] }, skip: 1, orderBy: { id: "asc" } });
    } finally {
      vi.useRealTimers();
    }
  });
});
