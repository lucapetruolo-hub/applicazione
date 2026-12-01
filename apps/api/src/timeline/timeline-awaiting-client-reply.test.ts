import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@professionisti/database";
import { TimelineService } from "./timeline.service";

/**
 * "Tocca a te" in Le mie richieste (docs/changelog/2026-12-01-tocca-a-te-cliente.md):
 * le chat in cui l'ultima parola scritta a mano è del professionista, solo con
 * professionisti ancora in gioco, una riga per chat, mai il testo.
 */
const now = new Date("2026-12-01T12:00:00.000Z");
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000);
const event = (guidedRequestId: string, professionalProfileId: string, actor: "CLIENT" | "PROFESSIONAL" | "SYSTEM", h: number, automatic = false) => ({
  guidedRequestId,
  professionalProfileId,
  actor,
  automatic,
  hiddenAt: null,
  createdAt: hoursAgo(h),
});
const request = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  closedReason: null,
  leads: [],
  quotes: [],
  clientChatReplyDismissals: [],
  ...over,
});

function service(events: ReturnType<typeof event>[], requests: ReturnType<typeof request>[], profiles = [{ id: "p", businessName: "Mario Rossi" }, { id: "q", businessName: "Anna Neri" }]) {
  const findMany = vi.fn().mockResolvedValue(requests);
  const prisma = {
    conversationEvent: { findMany: vi.fn().mockResolvedValue([...events].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())) },
    guidedRequest: { findMany },
    professionalProfile: { findMany: vi.fn().mockResolvedValue(profiles) },
  };
  return { svc: new TimelineService(prisma as unknown as PrismaClient, {} as never, {} as never), findMany };
}

describe("chat che aspettano la risposta del cliente", () => {
  it("una riga per chat (richiesta e professionista), la più recente prima", async () => {
    const { svc } = service(
      [event("a", "p", "PROFESSIONAL", 5), event("a", "p", "PROFESSIONAL", 4), event("a", "q", "PROFESSIONAL", 2), event("b", "p", "CLIENT", 1), event("b", "p", "PROFESSIONAL", 3)],
      [request("a"), request("b")],
    );
    const rows = await svc.listAwaitingReplyForClient("u", now);
    expect(rows).toEqual([
      { guidedRequestId: "a", professionalProfileId: "q", businessName: "Anna Neri", messageCount: 1 },
      { guidedRequestId: "a", professionalProfileId: "p", businessName: "Mario Rossi", messageCount: 2 },
    ]);
  });

  it("niente se il cliente ha risposto o se il professionista ha solo mandato il preventivo", async () => {
    const { svc, findMany } = service([event("a", "p", "CLIENT", 1), event("a", "p", "PROFESSIONAL", 2), event("b", "p", "PROFESSIONAL", 1, true)], []);
    expect(await svc.listAwaitingReplyForClient("u", now)).toEqual([]);
    expect(findMany).not.toHaveBeenCalled();
  });

  it("niente con professionisti fuori gioco, profili eliminati o dopo 'Non serve risposta'", async () => {
    const { svc } = service(
      ["a", "b", "c", "d", "e"].map((id) => event(id, "p", "PROFESSIONAL", 2)).concat(event("f", "x", "PROFESSIONAL", 2)),
      [
        request("a", { quotes: [{ professionalProfileId: "q", status: "ACCEPTED", booking: { status: "CONFIRMED" } }] }),
        request("b", { leads: [{ professionalProfileId: "p", status: "DECLINED" }] }),
        request("c", { quotes: [{ professionalProfileId: "p", status: "ACCEPTED", booking: { status: "CANCELED" } }] }),
        request("d", { clientChatReplyDismissals: [{ professionalProfileId: "p", dismissedAt: hoursAgo(1) }] }),
        request("e", { quotes: [{ professionalProfileId: "p", status: "WITHDRAWN", booking: null }] }),
        request("f"),
      ],
    );
    expect(await svc.listAwaitingReplyForClient("u", now)).toEqual([]);
  });

  it("dopo 'Non serve risposta' torna con un messaggio nuovo del professionista", async () => {
    const { svc } = service([event("a", "p", "PROFESSIONAL", 1)], [request("a", { clientChatReplyDismissals: [{ professionalProfileId: "p", dismissedAt: hoursAgo(3) }] })]);
    expect(await svc.listAwaitingReplyForClient("u", now)).toHaveLength(1);
  });
});
