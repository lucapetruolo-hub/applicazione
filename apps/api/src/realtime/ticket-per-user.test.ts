import { describe, expect, it, vi } from "vitest";
import { ThrottlerException } from "@nestjs/throttler";
import { RealtimeController, TICKETS_PER_USER_PER_MINUTE } from "./realtime.controller";

/** Biglietti per il tempo reale contati per persona (docs/changelog/2026-12-14-mille-persone-insieme.md). */
describe("POST /realtime/ticket — limite per persona", () => {
  function build() {
    const hits = new Map<string, number>();
    const storage = {
      increment: vi.fn(async (key: string, _ttl: number, limit: number) => {
        const totalHits = (hits.get(key) ?? 0) + 1;
        hits.set(key, totalHits);
        return { totalHits, timeToExpire: 60, isBlocked: totalHits > limit, timeToBlockExpire: 0 };
      }),
    };
    const prisma = { user: { findUnique: vi.fn().mockResolvedValue({ sessionVersion: 0 }) } };
    const tickets = { issue: vi.fn().mockResolvedValue("biglietto") };
    const controller = new RealtimeController({} as never, tickets as never, prisma as never, storage as never);
    const req = (userId: string) => ({ user: { userId } }) as never;
    return { controller, req, storage };
  }

  it("oltre 20 al minuto per la stessa persona: 429; un'altra persona dallo stesso indirizzo passa", async () => {
    const { controller, req, storage } = build();
    for (let i = 0; i < TICKETS_PER_USER_PER_MINUTE; i++) await expect(controller.ticket(req("u-1"))).resolves.toEqual({ ticket: "biglietto" });
    await expect(controller.ticket(req("u-1"))).rejects.toBeInstanceOf(ThrottlerException);
    await expect(controller.ticket(req("u-2"))).resolves.toEqual({ ticket: "biglietto" });
    expect(storage.increment).toHaveBeenCalledWith("realtime-ticket:u-1", 60_000, TICKETS_PER_USER_PER_MINUTE, 0, "default");
  });
});
