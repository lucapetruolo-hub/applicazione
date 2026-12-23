import { describe, expect, it, vi } from "vitest";
import { JobContentRetentionService } from "./job-content-retention.service";

/** Chat e foto dei lavori vecchi (docs/changelog/2026-12-23-scadenze-chat-foto.md). */
const NOW = new Date("2029-03-10T05:45:00Z");
const CUTOFF = new Date("2027-01-10T05:45:00Z");

function build(opts: { reported?: string[]; own?: number; deleted?: number; shared?: string[] } = {}) {
  const request = {
    id: "gr-1",
    clientId: "cliente",
    photoUrls: ["foto-richiesta"],
    timelineEvents: [{ id: "ev-1", mediaUrls: ["foto-chat"], professionalProfile: { userId: "pro" } }],
  };
  const booking = {
    id: "bk-1",
    clientId: "cliente",
    professionalProfile: { userId: "pro" },
    professionalCompletionPhotoUrls: ["fine-pro"],
    clientCompletionPhotoUrls: [],
    extraItems: [{ photoUrls: ["voce"] }],
    dayLogs: [{ photoUrls: ["giorno"] }],
    issue: { photoUrls: ["problema"], clientInfoPhotoUrls: [] },
  };
  const prisma = {
    guidedRequest: { findMany: vi.fn().mockResolvedValueOnce([request]).mockResolvedValue(opts.shared ? [{ photoUrls: opts.shared }] : []), update: vi.fn() },
    contentReport: { findMany: vi.fn().mockResolvedValue((opts.reported ?? []).map((targetId) => ({ targetId }))) },
    conversationEvent: { deleteMany: vi.fn() },
    booking: { findMany: vi.fn().mockResolvedValue([booking]), update: vi.fn() },
    bookingExtraItem: { updateMany: vi.fn() },
    bookingDayLog: { updateMany: vi.fn() },
    jobIssue: { updateMany: vi.fn() },
    $transaction: vi.fn().mockResolvedValue([]),
  };
  const cloudinary = { countOwnMedia: vi.fn().mockReturnValue(opts.own ?? 1), deleteOwnMedia: vi.fn().mockResolvedValue(opts.deleted ?? 1) };
  return { service: new JobContentRetentionService(prisma as never, cloudinary as never), prisma, cloudinary };
}

describe("JobContentRetentionService", () => {
  it("dopo 26 mesi cancella chat e foto, prima i file di ognuno e poi il database", async () => {
    const { service, prisma, cloudinary } = build();
    expect(await service.nightly(NOW)).toEqual({ chats: 1, jobs: 1 });
    const where = prisma.guidedRequest.findMany.mock.calls[0]?.[0].where;
    expect(where.createdAt).toEqual({ lt: CUTOFF });
    expect(where.updatedAt).toBeUndefined();
    expect(where.deletedByClientAt).toBeNull();
    expect(where.timelineEvents).toEqual({ none: { createdAt: { gte: CUTOFF } } });
    expect(cloudinary.deleteOwnMedia).toHaveBeenCalledWith("cliente", ["foto-richiesta", "foto-chat"]);
    expect(cloudinary.deleteOwnMedia).toHaveBeenCalledWith("pro", ["fine-pro", "voce", "giorno", "problema"]);
    expect(prisma.conversationEvent.deleteMany).toHaveBeenCalledWith({ where: { guidedRequestId: "gr-1" } });
    expect(prisma.guidedRequest.update).toHaveBeenCalledWith({ where: { id: "gr-1" }, data: { photoUrls: [] } });
  });

  it("con un reclamo aperto su un messaggio la chat resta", async () => {
    const { service, prisma } = build({ reported: ["ev-1"] });
    expect((await service.nightly(NOW)).chats).toBe(0);
    expect(prisma.conversationEvent.deleteMany).not.toHaveBeenCalled();
  });

  it("se Cloudinary non risponde non tocca il database: si riprova la notte dopo", async () => {
    const { service, prisma } = build({ own: 2, deleted: 0 });
    expect(await service.nightly(NOW)).toEqual({ chats: 0, jobs: 0 });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("una foto usata anche da un'altra richiesta (più mestieri insieme) resta finché serve all'altra", async () => {
    const { service, prisma, cloudinary } = build({ shared: ["foto-richiesta"] });
    expect((await service.nightly(NOW)).chats).toBe(1);
    expect(cloudinary.deleteOwnMedia).toHaveBeenCalledWith("cliente", ["foto-chat"]);
    expect(prisma.guidedRequest.update).toHaveBeenCalledWith({ where: { id: "gr-1" }, data: { photoUrls: [] } });
  });
});
