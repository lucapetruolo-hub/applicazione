import { describe, expect, it, vi } from "vitest";
import { BookingsService } from "./bookings.service";

/**
 * "Tappa finita" e risposta del cliente (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md):
 * lavoro dal 4 al 10 dicembre, tappa 1 del 40%, oggi è il 6.
 */
const NOW = new Date("2026-12-06T14:00:00.000Z");

function stages(first: Record<string, unknown> = {}) {
  return [
    { id: "st-1", number: 1, percent: 40, amountEurCents: 40000, status: "PENDING", doneAt: null, autoConfirmAt: null, paidAt: null, rejectNote: null, ...first },
    { id: "st-2", number: 2, percent: 20, amountEurCents: 20000, status: "PENDING", doneAt: null, autoConfirmAt: null, paidAt: null, rejectNote: null },
  ];
}

function buildService(booking: Record<string, unknown> = {}) {
  const row = {
    id: "bk-1",
    professionalProfileId: "pro-1",
    clientId: "client-1",
    status: "CONFIRMED",
    professionalCompletedAt: null,
    scheduledAt: new Date("2026-12-04T08:00:00.000Z"),
    quote: { guidedRequestId: "gr-1" },
    issue: null,
    jobPayment: { stages: stages() },
    ...booking,
  };
  const prisma = {
    professionalProfile: { findUnique: vi.fn().mockResolvedValue({ id: "pro-1" }) },
    booking: { findUnique: vi.fn().mockResolvedValue(row) },
    jobPaymentStage: {
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn().mockResolvedValue({ ...stages()[0], status: "PENDING", rejectNote: "Manca la cucina" }),
    },
  };
  const notify = vi.fn();
  const log = vi.fn();
  const jobPayments = { chargeStage: vi.fn().mockResolvedValue(true) };
  const service = new BookingsService(
    prisma as never,
    { notify } as never,
    { touchActivity: vi.fn() } as never,
    { log } as never,
    jobPayments as never,
    {} as never,
    {} as never,
  );
  return { service, prisma, notify, log, jobPayments };
}

describe("tappe del lavoro", () => {
  it("Tappa finita: passa al cliente con 48 ore per rispondere", async () => {
    const { service, prisma, notify } = buildService();
    const result = await service.markStageDone("pro-user-1", "bk-1", "st-1", NOW);
    expect(result.status).toBe("DONE");
    expect(prisma.jobPaymentStage.updateMany).toHaveBeenCalledWith({
      where: { id: "st-1", status: "PENDING" },
      data: expect.objectContaining({ status: "DONE", autoConfirmAt: new Date("2026-12-08T14:00:00.000Z") }),
    });
    expect(notify).toHaveBeenCalledWith("client-1", "JOB_STAGE_DONE", expect.objectContaining({ stageNumber: 1, amountEurCents: 40000 }));
  });

  it("le tappe vanno in ordine e mai prima del lavoro né con un problema aperto", async () => {
    await expect(buildService().service.markStageDone("pro-user-1", "bk-1", "st-2", NOW)).rejects.toThrow("cambiata");
    await expect(buildService({ scheduledAt: new Date("2026-12-07T08:00:00.000Z") }).service.markStageDone("pro-user-1", "bk-1", "st-1", NOW)).rejects.toThrow("primo giorno");
    await expect(buildService({ issue: { status: "OPEN" } }).service.markStageDone("pro-user-1", "bk-1", "st-1", NOW)).rejects.toThrow("problema");
    await expect(buildService({ status: "COMPLETED" }).service.markStageDone("pro-user-1", "bk-1", "st-1", NOW)).rejects.toThrow("chiuso");
  });

  it("Va bene: parte l'addebito; Non ancora: torna al professionista con il motivo", async () => {
    const { service, prisma, notify, jobPayments } = buildService();
    prisma.jobPaymentStage.findUnique.mockResolvedValue({
      ...stages({ status: "DONE" })[0],
      jobPayment: { booking: { id: "bk-1", clientId: "client-1", status: "CONFIRMED", professionalProfileId: "pro-1", professionalProfile: { userId: "pro-user-1" }, quote: { guidedRequestId: "gr-1" } } },
    });
    await service.answerStage("client-1", "bk-1", "st-1", { accept: true }, NOW);
    expect(jobPayments.chargeStage).toHaveBeenCalledWith("st-1");

    await service.answerStage("client-1", "bk-1", "st-1", { accept: false, note: "Manca la cucina" }, NOW);
    expect(prisma.jobPaymentStage.updateMany).toHaveBeenLastCalledWith({
      where: { id: "st-1", status: "DONE" },
      data: expect.objectContaining({ status: "PENDING", rejectNote: "Manca la cucina", autoConfirmAt: null }),
    });
    expect(notify).toHaveBeenCalledWith("pro-user-1", "JOB_STAGE_REJECTED", expect.objectContaining({ note: "Manca la cucina" }));
  });

  it("solo il cliente del lavoro risponde", async () => {
    const { service, prisma } = buildService();
    prisma.jobPaymentStage.findUnique.mockResolvedValue({
      ...stages({ status: "DONE" })[0],
      jobPayment: { booking: { id: "bk-1", clientId: "client-1", status: "CONFIRMED", professionalProfileId: "pro-1", professionalProfile: { userId: "pro-user-1" }, quote: null } },
    });
    await expect(service.answerStage("altro", "bk-1", "st-1", { accept: true }, NOW)).rejects.toThrow("non è tuo");
  });
});
