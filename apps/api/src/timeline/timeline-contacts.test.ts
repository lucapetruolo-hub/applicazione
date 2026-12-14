import { describe, expect, it, vi } from "vitest";
import { BadRequestException } from "@nestjs/common";
import type { PrismaClient } from "@professionisti/database";
import { TimelineService } from "./timeline.service";

/** Contatti in chat solo dopo l'accettazione (docs/changelog/2026-11-02-admin-protezioni.md). */
function service({ booked = false, canceled = false } = {}) {
  const create = vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: "e", createdAt: new Date(), automatic: false, ...data }));
  const prisma = {
    guidedRequest: { findUnique: vi.fn().mockResolvedValue({ clientId: "cliente", deletedByClientAt: null }) },
    professionalProfile: { findUnique: vi.fn().mockResolvedValue({ userId: "professionista", jobLimitReachedAt: null }) },
    lead: { findUnique: vi.fn().mockResolvedValue({ id: "l" }) },
    quote: { findFirst: vi.fn().mockResolvedValue(null) },
    booking: { findMany: vi.fn().mockResolvedValue(booked ? [{ status: "CONFIRMED" }] : canceled ? [{ status: "CANCELED" }] : []) },
    conversationEvent: { findFirst: vi.fn().mockResolvedValue(null), create },
  };
  const notifications = { notify: vi.fn().mockResolvedValue(undefined) };
  const realtime = { publish: vi.fn(), publishToUser: vi.fn() };
  return { svc: new TimelineService(prisma as unknown as PrismaClient, notifications as never, realtime as never), create };
}

describe("contatti in chat prima dell'accettazione", () => {
  it("blocca telefono, email, link e WhatsApp per il cliente e per il professionista, e dice cosa togliere", async () => {
    for (const [user, text, what] of [
      ["professionista", "chiamami al 333 123 4567", "il numero di telefono"],
      ["cliente", "scrivimi a mario.rossi@gmail.com", "l'indirizzo email"],
      ["professionista", "guarda www.mioSito.it", "il link"],
      ["cliente", "sentiamoci su WhatsApp", "il riferimento a WhatsApp"],
    ] as const) {
      const { svc, create } = service();
      const error = await svc.addUpdate(user, "r", "p", text, []).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as Error).message).toContain(`togli ${what}`);
      expect(create).not.toHaveBeenCalled();
    }
  });

  it("lascia passare un messaggio senza contatti e, dopo l'accettazione, anche i contatti", async () => {
    const free = service();
    await free.svc.addUpdate("cliente", "r", "p", "Passo il 12.11.2026 alle 9, costo 1.250 euro", []).catch(() => undefined);
    expect(free.create).toHaveBeenCalled();
    const booked = service({ booked: true });
    await booked.svc.addUpdate("professionista", "r", "p", "Il mio numero è 333 123 4567", []).catch(() => undefined);
    expect(booked.create).toHaveBeenCalled();
  });

  it("dopo un annullamento blocca di nuovo i contatti e dice perché", async () => {
    // docs/changelog/2026-11-24-annullato-senza-contatti.md
    const { svc, create } = service({ canceled: true });
    const error = await svc.addUpdate("professionista", "r", "p", "Il mio numero è 333 123 4567", []).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as Error).message).toContain("annullato");
    expect(create).not.toHaveBeenCalled();
  });
});

// Security Review del 30/11 (docs/changelog/2026-12-01-correzioni-security-review.md):
// le note fuori dalla chat (preventivo, rifiuto, date, annullamento) finiscono
// anch'esse nella conversazione e nelle email.
describe("contatti nelle note prima dell'accettazione", () => {
  it("blocca il numero nella nota del preventivo o nel nome di una voce", async () => {
    const { svc } = service();
    await expect(svc.assertNoContactsInNotes("r", "p", ["Lavoro pulito", "Chiamami al 333 123 4567"])).rejects.toThrow(/togli il numero di telefono/);
    await expect(svc.assertNoContactsInNotes("r", "p", [undefined, "scrivimi su WhatsApp"])).rejects.toThrow(BadRequestException);
  });

  it("lascia passare note senza contatti, note vuote e, dopo l'accettazione, anche i contatti", async () => {
    const { svc } = service();
    await expect(svc.assertNoContactsInNotes("r", "p", ["Passo il 12.11.2026 alle 9, costo 1.250 euro", null, ""])).resolves.toBeUndefined();
    const booked = service({ booked: true });
    await expect(booked.svc.assertNoContactsInNotes("r", "p", ["Il mio numero è 333 123 4567"])).resolves.toBeUndefined();
  });
});

describe("allegati della chat per l'admin", () => {
  function attachmentService(user: Record<string, unknown>) {
    const findFirst = vi.fn().mockResolvedValue({ id: "e", guidedRequestId: "r", professionalProfileId: "p", actor: "CLIENT", createdAt: new Date(), guidedRequest: { clientId: "c" } });
    const prisma = { user: { findUnique: vi.fn().mockResolvedValue(user) }, conversationEvent: { findFirst }, booking: { findMany: vi.fn().mockResolvedValue([]) } };
    return { svc: new TimelineService(prisma as unknown as PrismaClient, {} as never, {} as never), findFirst };
  }
  const now = Math.floor(Date.now() / 1000);

  it("l'admin vede tutti gli allegati solo con la verifica in due passaggi recente e il ruolo delle chat", async () => {
    const admin = { role: "ADMIN", adminRoles: ["MODERATOR"], adminTotpEnabledAt: new Date(Date.now() - 86_400_000) };
    const fresh = attachmentService(admin);
    await fresh.svc.canDownloadAttachment("a", "url", now);
    expect(fresh.findFirst.mock.calls[0]![0].where).toEqual({ mediaUrls: { has: "url" } });

    // Senza codice recente: solo come partecipante, come chiunque.
    const stale = attachmentService(admin);
    await stale.svc.canDownloadAttachment("a", "url", undefined);
    expect(stale.findFirst.mock.calls[0]![0].where).toMatchObject({ hiddenAt: null, OR: expect.any(Array) });

    // Ruolo senza le chat (per esempio solo contabilità).
    const finance = attachmentService({ ...admin, adminRoles: ["FINANCE"] });
    await finance.svc.canDownloadAttachment("a", "url", now);
    expect(finance.findFirst.mock.calls[0]![0].where).toMatchObject({ hiddenAt: null });
  });
});
