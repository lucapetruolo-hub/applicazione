import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@professionisti/database";
import { TimelineService } from "./timeline.service";
import { canceledMediaWindowOf, isInWithheldWindow } from "./canceled-media";

/** Lavoro annullato: foto e video del cliente tolti al professionista (docs/changelog/2026-12-14-migliorie-attacchi.md). */
const at = (time: string) => new Date(`2026-12-10T${time}:00Z`);
const canceled = { status: "CANCELED", createdAt: at("10:00"), canceledAt: at("12:00"), updatedAt: at("12:00") };

function service(bookings: unknown[]) {
  const prisma = {
    guidedRequest: { findUnique: vi.fn().mockResolvedValue({ clientId: "cliente" }) },
    professionalProfile: { findUnique: vi.fn().mockResolvedValue({ userId: "professionista" }) },
    lead: { findUnique: vi.fn().mockResolvedValue({ id: "l" }) },
    quote: { findFirst: vi.fn().mockResolvedValue(null) },
    booking: { findMany: vi.fn().mockResolvedValue(bookings) },
    conversationEvent: {
      findFirst: vi.fn(),
      findMany: vi.fn().mockResolvedValue([
        { id: "prima", actor: "CLIENT", message: "Ecco il bagno", mediaUrls: ["https://x/a.jpg"], automatic: false, hiddenAt: null, createdAt: at("09:00") },
        { id: "durante", actor: "CLIENT", message: "Il portone", mediaUrls: ["https://x/b.jpg", "https://x/c.jpg"], automatic: false, hiddenAt: null, createdAt: at("11:00") },
        { id: "mio", actor: "PROFESSIONAL", message: "Foto del lavoro", mediaUrls: ["https://x/d.jpg"], automatic: false, hiddenAt: null, createdAt: at("11:30") },
        { id: "dopo", actor: "CLIENT", message: "Per un altro lavoro", mediaUrls: ["https://x/e.jpg"], automatic: false, hiddenAt: null, createdAt: at("13:00") },
      ]),
    },
  };
  return { prisma, svc: new TimelineService(prisma as unknown as PrismaClient, {} as never, {} as never) };
}

describe("foto del cliente dopo un annullamento", () => {
  it("il professionista non vede quelle mandate mentre il lavoro era preso", async () => {
    const events = await service([canceled]).svc.listForUser("professionista", "r", "p");
    const byId = Object.fromEntries(events.map((event) => [event.id, event]));
    expect(byId.prima).toMatchObject({ mediaUrls: ["https://x/a.jpg"] });
    expect(byId.durante).toMatchObject({ message: "Il portone", mediaUrls: [], mediaWithheld: 2 });
    expect(byId.mio).toMatchObject({ mediaUrls: ["https://x/d.jpg"] });
    expect(byId.dopo).toMatchObject({ mediaUrls: ["https://x/e.jpg"] });
  });

  it("il cliente le vede sempre, e con il lavoro riaperto tornano anche al professionista", async () => {
    const forClient = await service([canceled]).svc.listForUser("cliente", "r", "p");
    expect(forClient.find((event) => event.id === "durante")).not.toHaveProperty("mediaWithheld");
    const reopened = await service([{ ...canceled, status: "CONFIRMED", canceledAt: null }]).svc.listForUser("professionista", "r", "p");
    expect(reopened.find((event) => event.id === "durante")).toMatchObject({ mediaUrls: ["https://x/b.jpg", "https://x/c.jpg"] });
  });

  it("finestra: senza lavori o con un lavoro attivo non si toglie nulla; senza canceledAt vale l'ultima modifica", () => {
    expect(canceledMediaWindowOf([])).toBeNull();
    expect(canceledMediaWindowOf([canceled, { ...canceled, status: "CONFIRMED" }])).toBeNull();
    const old = canceledMediaWindowOf([{ ...canceled, canceledAt: null, updatedAt: at("14:00") }]);
    expect(old).toEqual({ from: at("10:00"), until: at("14:00") });
    expect(isInWithheldWindow({ actor: "PROFESSIONAL", createdAt: at("11:00") }, old)).toBe(false);
  });

  it("il professionista non scarica più un allegato del cliente di quella finestra", async () => {
    const { prisma, svc } = service([canceled]);
    Object.assign(prisma, { user: { findUnique: vi.fn().mockResolvedValue({ role: "PROFESSIONAL", adminRoles: [], adminTotpEnabledAt: null }) } });
    const row = { id: "durante", guidedRequestId: "r", professionalProfileId: "p", actor: "CLIENT", createdAt: at("11:00"), guidedRequest: { clientId: "cliente" } };
    prisma.conversationEvent.findFirst.mockResolvedValue(row);
    await expect(svc.canDownloadAttachment("professionista", "https://x/b.jpg")).resolves.toBe(false);
    await expect(svc.canDownloadAttachment("cliente", "https://x/b.jpg")).resolves.toBe(true);
    prisma.conversationEvent.findFirst.mockResolvedValue({ ...row, createdAt: at("13:00") });
    await expect(svc.canDownloadAttachment("professionista", "https://x/e.jpg")).resolves.toBe(true);
  });
});

describe("anteprima nell'elenco delle chat dopo un annullamento", () => {
  function list(bookings: unknown[], message: string) {
    const event = {
      guidedRequestId: "r",
      professionalProfileId: "p",
      actor: "CLIENT",
      automatic: false,
      hiddenAt: null,
      message,
      mediaUrls: ["https://x/b.jpg"],
      createdAt: at("11:00"),
      guidedRequest: {
        clientId: "cliente",
        description: "Perdita",
        photoUrls: [],
        deletedByClientAt: null,
        client: { name: "Anna", surname: "Rossi", imageUrl: null, deletedAt: null },
        category: { label: "Idraulico" },
        quotes: [{ professionalProfileId: "p" }],
      },
      professionalProfile: { businessName: "Idraulica Bianchi", imageUrl: null, userId: "professionista" },
    };
    const prisma = { conversationEvent: { findMany: vi.fn().mockResolvedValue([event]) }, booking: { findMany: vi.fn().mockResolvedValue(bookings) } };
    return new TimelineService(prisma as unknown as PrismaClient, {} as never, {} as never);
  }

  it("il professionista non legge più \"Foto/video allegati\" per un allegato nascosto", async () => {
    const [onlyPhoto] = await list([canceled], "").listThreadsForUser("professionista");
    expect(onlyPhoto).toMatchObject({ lastMessage: "Allegato non più visibile", lastMessageHasMedia: false });
    const [withText] = await list([canceled], "Il portone").listThreadsForUser("professionista");
    expect(withText).toMatchObject({ lastMessage: "Il portone", lastMessageHasMedia: false });
  });

  it("il cliente e un lavoro non annullato restano come prima", async () => {
    expect((await list([canceled], "").listThreadsForUser("cliente"))[0]).toMatchObject({ lastMessageHasMedia: true });
    expect((await list([{ ...canceled, status: "CONFIRMED" }], "").listThreadsForUser("professionista"))[0]).toMatchObject({ lastMessageHasMedia: true });
  });
});
