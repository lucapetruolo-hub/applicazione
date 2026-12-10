import { describe, expect, it, vi } from "vitest";
import { JobIssueOutcomeService } from "./job-issue-outcome.service";

/** Promemoria al professionista e domande al cliente (docs/changelog/2026-12-02-tempi-segnalazioni.md). */
const HOUR = 60 * 60 * 1000;
const created = new Date("2026-12-01T09:00:00Z");

function build(issueOverrides: Record<string, unknown> = {}, claimed = 1) {
  const issue = {
    id: "is-1",
    type: "BAD_WORK",
    status: "CHAT",
    createdAt: created,
    escalatedAt: null,
    professionalRespondedAt: null,
    refundOfferedAt: null,
    infoRequestedAt: null,
    infoRespondedAt: null,
    clientInfoRequestedAt: null,
    clientInfoRespondedAt: null,
    proReminderKey: null,
    late: false,
    booking: {
      id: "bk-1",
      clientId: "client-1",
      status: "COMPLETED",
      professionalProfileId: "pro-1",
      professionalProfile: { userId: "pro-user-1", demotedUntil: null, requestsBlockedUntil: null },
      quote: { guidedRequestId: "gr-1" },
      jobPayment: { id: "jp-1", paymentMethod: "MANOVIA", status: "PENDING", grossAmountEurCents: 10000 },
    },
    ...issueOverrides,
  };
  const prisma = {
    jobIssue: {
      findMany: vi.fn().mockResolvedValue([issue]),
      findUnique: vi.fn().mockResolvedValue(issue),
      updateMany: vi.fn().mockResolvedValue({ count: claimed }),
      update: vi.fn(),
    },
    conversationEvent: { findFirst: vi.fn().mockResolvedValue(null) },
  };
  const notify = vi.fn();
  const audit = { record: vi.fn() };
  const service = new JobIssueOutcomeService(prisma as never, { notify } as never, {} as never, audit as never, {} as never, {} as never, {} as never);
  return { service, prisma, notify, audit };
}

describe("promemoria al professionista prima delle scadenze", () => {
  it("24 ore prima della risposta in chat: notifica una volta, con la scadenza", async () => {
    const { service, prisma, notify } = build();
    expect(await service.sendProReminders(new Date(created.getTime() + 25 * HOUR))).toBe(1);
    expect(prisma.jobIssue.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { proReminderKey: "CHAT-24" } }));
    expect(notify).toHaveBeenCalledWith(
      "pro-user-1",
      "JOB_ISSUE_DEADLINE_REMINDER",
      expect.objectContaining({ reminderKind: "CHAT", dueAt: new Date(created.getTime() + 48 * HOUR).toISOString(), audience: "PROFESSIONAL" }),
    );
  });
  it("se un'altra copia dell'API l'ha già mandato, non parte di nuovo", async () => {
    const { service, notify } = build({}, 0);
    expect(await service.sendProReminders(new Date(created.getTime() + 25 * HOUR))).toBe(0);
    expect(notify).not.toHaveBeenCalled();
  });
  it("pagamento diretto: nessun promemoria (le 48 ore non fanno perdere nulla)", async () => {
    const { service, notify } = build({
      booking: { id: "bk-1", clientId: "client-1", professionalProfileId: "pro-1", professionalProfile: { userId: "pro-user-1" }, quote: { guidedRequestId: "gr-1" }, jobPayment: { paymentMethod: "DIRECT" } },
    });
    expect(await service.sendProReminders(new Date(created.getTime() + 45 * HOUR))).toBe(0);
    expect(notify).not.toHaveBeenCalled();
  });
});

describe("informazioni chieste al cliente", () => {
  it("l'admin chiede al cliente: salva la domanda del cliente e avvisa lui, non il professionista", async () => {
    const { service, prisma, notify } = build({ status: "OPEN", escalatedAt: created });
    await service.requestInfo("admin-1", "is-1", "Mandaci una foto del difetto.", "CLIENT");
    expect(prisma.jobIssue.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ clientInfoRequestText: "Mandaci una foto del difetto.", clientInfoResponse: null }) }),
    );
    expect(notify).toHaveBeenCalledWith("client-1", "JOB_ISSUE_INFO_REQUESTED", expect.objectContaining({ audience: "CLIENT" }));
  });
  it("risponde solo il cliente di quel lavoro, e solo se c'è una domanda", async () => {
    const asked = build({ status: "OPEN", escalatedAt: created, clientInfoRequestedAt: created });
    await expect(asked.service.answerClientInfo("altro-utente", "bk-1", "Ecco la foto")).rejects.toThrow("Questo lavoro non è tuo.");
    await asked.service.answerClientInfo("client-1", "bk-1", "Ecco la foto", ["https://res.cloudinary.com/x/difetto.jpg"]);
    expect(asked.prisma.jobIssue.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ clientInfoResponse: "Ecco la foto", clientInfoPhotoUrls: ["https://res.cloudinary.com/x/difetto.jpg"] }) }),
    );
    const notAsked = build({ status: "OPEN", escalatedAt: created });
    await expect(notAsked.service.answerClientInfo("client-1", "bk-1", "Ecco")).rejects.toThrow("Non ci sono informazioni da inviare.");
  });
});

/** Migliorie del 10/12 (docs/changelog/2026-12-10-tempi-segnalazioni-migliorie.md). */
describe("promemoria al cliente e avviso agli admin", () => {
  it("3 giorni dopo la risposta del professionista: \"avete risolto?\" al cliente, una volta", async () => {
    const replied = new Date("2026-12-01T10:00:00Z");
    const { service, prisma, notify } = build({ professionalRespondedAt: replied, clientReminderKey: null });
    expect(await service.sendClientNudges(new Date("2026-12-04T10:00:00Z"))).toBe(1);
    expect(prisma.jobIssue.updateMany).toHaveBeenCalledWith({ where: { id: "is-1", status: "CHAT", clientReminderKey: null }, data: { clientReminderKey: "D3" } });
    expect(notify).toHaveBeenCalledWith("client-1", "JOB_ISSUE_CLIENT_NUDGE", expect.objectContaining({ days: 3, assisted: true, audience: "CLIENT" }));
  });
  it("niente promemoria al cliente se il professionista non ha risposto", async () => {
    const { service, notify } = build();
    expect(await service.sendClientNudges(new Date("2026-12-08T10:00:00Z"))).toBe(0);
    expect(notify).not.toHaveBeenCalled();
  });
  it("12 ore prima della scadenza del ricorso: avviso a tutti gli admin", async () => {
    const { service, prisma, notify } = build({
      status: "UPHELD",
      escalatedAt: created,
      appealedAt: new Date("2026-12-11T09:00:00Z"),
      appealDecision: null,
      adminReminderKey: null,
    });
    (prisma as unknown as { user: unknown }).user = { findMany: vi.fn().mockResolvedValue([{ id: "admin-1" }, { id: "admin-2" }]) };
    expect(await service.sendAdminDueReminders(new Date("2026-12-17T19:00:00Z"))).toBe(1);
    expect(notify).toHaveBeenCalledTimes(2);
    expect(notify).toHaveBeenCalledWith("admin-1", "ADMIN_JOB_ISSUE_APPEAL", expect.objectContaining({ stage: "DUE_SOON", dueAt: "2026-12-18T09:00:00.000Z" }));
  });
});
