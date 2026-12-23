import { describe, expect, it, vi } from "vitest";
import { GuidedRequestsService, WITHDRAWN_TIMELINE_MESSAGE } from "./guided-requests.service";

/**
 * "Elimina richiesta" del cliente (docs/CHANGELOG.md §343): la richiesta
 * sparisce per lui ma resta nel database (professionisti e admin), si può
 * annullare per qualche minuto e si cancella davvero solo dopo il periodo
 * fisso, mai se è stata segnalata.
 */
type Request = { id: string; clientId: string; status: string; closedReason: string | null; deletedByClientAt: Date | null; deletedWhileOpen: boolean };

function buildService({ request, bookings = 0, leads = [{ professionalProfileId: "pro-1", status: "PENDING", professionalProfile: { userId: "user-pro-1" } }], reported = [] as string[], candidates = [] as string[], filesDeleted = 1 }: {
  request?: Partial<Request>;
  bookings?: number;
  leads?: { professionalProfileId: string; status?: string; professionalProfile?: { userId: string } }[];
  reported?: string[];
  candidates?: string[];
  filesDeleted?: number;
} = {}) {
  const row = { id: "gr-1", clientId: "client-1", status: "OPEN", closedReason: null, deletedByClientAt: null, deletedWhileOpen: false, categoryId: "cat-1", city: "Latina", description: "Perdita sotto il lavandino", ...request };
  const prisma = {
    guidedRequest: {
      findUnique: vi.fn().mockResolvedValue(row),
      // La seconda ricerca sono le altre richieste con le stesse foto: qui nessuna.
      findMany: vi.fn((args: { where: { deletedByClientAt: { lt: Date }; photoUrls?: unknown } }) =>
        Promise.resolve(
          args.where.photoUrls
            ? []
            : candidates.map((id) => ({ id, clientId: "client-1", photoUrls: [`foto-${id}`], timelineEvents: [{ mediaUrls: [`chat-${id}`], professionalProfile: { userId: "user-pro-1" } }] })),
        ),
      ),
      update: vi.fn((args: { where: { id: string }; data: Record<string, unknown> }) => args),
      delete: vi.fn((args: unknown) => args),
    },
    lead: { findMany: vi.fn().mockResolvedValue(leads), updateMany: vi.fn((args: unknown) => args) },
    booking: { count: vi.fn().mockResolvedValue(bookings) },
    category: { findUnique: vi.fn().mockResolvedValue({ label: "Idraulico" }) },
    notification: { updateMany: vi.fn((args: unknown) => args), deleteMany: vi.fn((args: unknown) => args) },
    conversationEvent: { deleteMany: vi.fn((args: unknown) => args) },
    contentReport: { findMany: vi.fn().mockResolvedValue(reported.map((targetId) => ({ targetId }))) },
    $transaction: vi.fn().mockResolvedValue([]),
  };
  const timeline = { log: vi.fn() };
  const notifications = { notify: vi.fn() };
  const cloudinary = { countOwnMedia: vi.fn().mockReturnValue(1), deleteOwnMedia: vi.fn().mockResolvedValue(filesDeleted) };
  const service = new GuidedRequestsService(prisma as never, notifications as never, {} as never, timeline as never, {} as never, undefined, cloudinary as never);
  return { service, prisma, timeline, notifications, cloudinary };
}

describe("GuidedRequestsService.deleteByClient", () => {
  it("chiude e nasconde una richiesta aperta, con il motivo, e lo scrive nella chat dei professionisti", async () => {
    const { service, prisma, timeline } = buildService();
    await service.deleteByClient("client-1", "gr-1", "FOUND_ELSEWHERE");
    expect(prisma.lead.updateMany).toHaveBeenCalledWith({ where: { guidedRequestId: "gr-1", status: "PENDING" }, data: { status: "EXPIRED" } });
    expect(prisma.guidedRequest.update).toHaveBeenCalledWith({
      where: { id: "gr-1" },
      data: expect.objectContaining({ status: "CLOSED", closedReason: "CANCELED_BY_CLIENT", deletedWhileOpen: true, withdrawReason: "FOUND_ELSEWHERE", deletedByClientAt: expect.any(Date) }),
    });
    expect(timeline.log).toHaveBeenCalledWith("gr-1", "pro-1", "CLIENT", WITHDRAWN_TIMELINE_MESSAGE);
    expect(prisma.guidedRequest.delete).not.toHaveBeenCalled();
  });

  it("avvisa sul sito chi l'aveva ricevuta e spegne il suo \"Nuova richiesta\", non chi l'aveva rifiutata (collaudo B-09)", async () => {
    const { service, prisma, notifications } = buildService({
      leads: [
        { professionalProfileId: "pro-1", status: "PENDING", professionalProfile: { userId: "user-pro-1" } },
        { professionalProfileId: "pro-2", status: "DECLINED", professionalProfile: { userId: "user-pro-2" } },
      ],
    });
    await service.deleteByClient("client-1", "gr-1", "FOUND_ELSEWHERE");
    expect(notifications.notify).toHaveBeenCalledTimes(1);
    expect(notifications.notify).toHaveBeenCalledWith("user-pro-1", "REQUEST_WITHDRAWN", expect.objectContaining({ guidedRequestId: "gr-1", category: "Idraulico", reason: "FOUND_ELSEWHERE" }));
    expect(prisma.notification.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ userId: "user-pro-1", type: "NEW_LEAD" }) }));
  });

  it("una richiesta scaduta si nasconde soltanto, senza cambiarne lo stato", async () => {
    const { service, prisma, timeline } = buildService({ request: { status: "CLOSED", closedReason: "EXPIRED" } });
    await service.deleteByClient("client-1", "gr-1");
    const data = prisma.guidedRequest.update.mock.calls[0]?.[0].data;
    expect(data?.status).toBeUndefined();
    expect(data?.deletedWhileOpen).toBe(false);
    expect(prisma.lead.updateMany).not.toHaveBeenCalled();
    expect(timeline.log).not.toHaveBeenCalled();
  });

  it("non elimina una richiesta diventata un lavoro", async () => {
    const { service, prisma } = buildService({ bookings: 1 });
    await expect(service.deleteByClient("client-1", "gr-1")).rejects.toThrow("archiviarla");
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("rifiuta chi non è il cliente e una richiesta già eliminata", async () => {
    await expect(buildService().service.deleteByClient("altro", "gr-1")).rejects.toThrow("Questa richiesta non è tua.");
    await expect(buildService({ request: { deletedByClientAt: new Date() } }).service.deleteByClient("client-1", "gr-1")).rejects.toThrow("Richiesta non trovata.");
  });
});

describe("GuidedRequestsService.restoreDeletedByClient", () => {
  it("riapre la richiesta che era aperta e toglie la riga dalla chat", async () => {
    const deletedAt = new Date(Date.now() - 5_000);
    const { service, prisma } = buildService({ request: { status: "CLOSED", closedReason: "CANCELED_BY_CLIENT", deletedByClientAt: deletedAt, deletedWhileOpen: true } });
    await service.restoreDeletedByClient("client-1", "gr-1");
    expect(prisma.guidedRequest.update).toHaveBeenCalledWith({
      where: { id: "gr-1" },
      data: { deletedByClientAt: null, deletedWhileOpen: false, withdrawReason: null, status: "OPEN", closedReason: null },
    });
    expect(prisma.lead.updateMany).toHaveBeenCalled();
    expect(prisma.conversationEvent.deleteMany).toHaveBeenCalledWith({
      where: { guidedRequestId: "gr-1", automatic: true, message: WITHDRAWN_TIMELINE_MESSAGE, createdAt: { gte: deletedAt } },
    });
  });

  it("una richiesta già chiusa torna visibile ma resta chiusa", async () => {
    const { service, prisma } = buildService({ request: { status: "CLOSED", closedReason: "EXPIRED", deletedByClientAt: new Date(), deletedWhileOpen: false } });
    await service.restoreDeletedByClient("client-1", "gr-1");
    expect(prisma.guidedRequest.update.mock.calls[0]?.[0].data.status).toBeUndefined();
    expect(prisma.lead.updateMany).not.toHaveBeenCalled();
  });

  it("dopo il tempo massimo non si annulla più", async () => {
    const { service } = buildService({ request: { status: "CLOSED", closedReason: "CANCELED_BY_CLIENT", deletedByClientAt: new Date(Date.now() - 60 * 60_000), deletedWhileOpen: true } });
    await expect(service.restoreDeletedByClient("client-1", "gr-1")).rejects.toThrow("troppo tempo");
  });
});

describe("GuidedRequestsService.purgeClientDeletedRequests", () => {
  it("cancella davvero solo le richieste non segnalate", async () => {
    const { service, prisma } = buildService({ candidates: ["gr-a", "gr-b"], reported: ["gr-b"] });
    const deleted = await service.purgeClientDeletedRequests(new Date("2027-03-01T00:00:00Z"));
    expect(deleted).toBe(1);
    expect(prisma.guidedRequest.delete).toHaveBeenCalledTimes(1);
    expect(prisma.guidedRequest.delete).toHaveBeenCalledWith({ where: { id: "gr-a" } });
    const where = prisma.guidedRequest.findMany.mock.calls[0]?.[0].where;
    expect(where?.deletedByClientAt.lt.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    // Segnalata: si tiene solo con la segnalazione aperta o decisa da meno di 12 mesi (docs/changelog/2026-12-23-scadenze-chat-foto.md).
    const reportedWhere = prisma.contentReport.findMany.mock.calls[0]?.[0].where;
    expect(reportedWhere?.OR).toContainEqual({ status: "OPEN" });
    expect(reportedWhere?.OR).toContainEqual({ resolvedAt: { gte: new Date("2026-03-01T00:00:00Z") } });
  });

  it("cancella anche foto e video da Cloudinary, del cliente e dei professionisti", async () => {
    const { service, cloudinary } = buildService({ candidates: ["gr-a"] });
    await service.purgeClientDeletedRequests(new Date("2027-03-01T00:00:00Z"));
    expect(cloudinary.deleteOwnMedia).toHaveBeenCalledWith("client-1", ["foto-gr-a", "chat-gr-a"]);
    expect(cloudinary.deleteOwnMedia).toHaveBeenCalledWith("user-pro-1", ["foto-gr-a", "chat-gr-a"]);
  });

  it("se Cloudinary non risponde la richiesta resta e si riprova la notte dopo", async () => {
    const { service, prisma } = buildService({ candidates: ["gr-a"], filesDeleted: 0 });
    expect(await service.purgeClientDeletedRequests(new Date("2027-03-01T00:00:00Z"))).toBe(0);
    expect(prisma.guidedRequest.delete).not.toHaveBeenCalled();
  });
});
