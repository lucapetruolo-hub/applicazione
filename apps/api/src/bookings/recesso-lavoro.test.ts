import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { completionDeclaration, withdrawalEnd } from "@professionisti/shared";
import { BookingsService } from "./bookings.service";
import { CompletionDeadlineService } from "./completion-deadline.service";

/**
 * "Recedi dal contratto qui" (docs/changelog/2026-12-23-ripensamento-14-giorni-recedi.md):
 * accettato martedì 1 dicembre 2026, lavoro sabato 5 dalle 8 alle 12.
 */
const BOOKING = {
  id: "bk-1",
  professionalProfileId: "pro-1",
  clientId: "client-1",
  status: "CONFIRMED",
  serviceMode: "HOME",
  scheduledAt: new Date("2026-12-05T08:00:00.000Z"),
  scheduledEndAt: new Date("2026-12-05T12:00:00.000Z"),
  withdrawalUntil: withdrawalEnd(new Date("2026-12-01T10:00:00.000Z")),
  withdrawnAt: null as Date | null,
  clientConfirmedCompletedAt: null,
  earlyCompletionAskedAt: null as Date | null,
  interruptRequestedAt: null,
  cancellationNoticeHours: 24,
  recurringJobId: null as string | null,
  recurringJob: null as unknown,
  professionalProfile: { userId: "pro-user-1" },
  extraItems: [],
  quote: { id: "q-1", guidedRequestId: "gr-1", lateCancelKeepsDeposit: true, items: [{ name: "Tinteggiatura", priceMinEurCents: 80000, priceMaxEurCents: 100000 }] },
};

function buildService(booking: Partial<typeof BOOKING> = {}, claimed = 1) {
  const prisma = {
    professionalProfile: { findUnique: vi.fn().mockResolvedValue({ id: "pro-1", userId: "pro-user-1" }) },
    booking: { findUnique: vi.fn().mockResolvedValue({ ...BOOKING, ...booking }), update: vi.fn(), updateMany: vi.fn().mockResolvedValue({ count: claimed }) },
    quote: { update: vi.fn() },
    professionalFiscalProfile: { findUnique: vi.fn().mockResolvedValue({ entityType: "SOLE_PROPRIETOR" }) },
    jobPayment: { findUnique: vi.fn().mockResolvedValue({ paymentMethod: "MANOVIA", paidEurCents: 20000 }) },
    bookingFinalItem: { deleteMany: vi.fn(), createMany: vi.fn() },
    $transaction: vi.fn().mockResolvedValue([]),
  };
  const notify = vi.fn();
  const refundOnCancel = vi.fn().mockResolvedValue(20000);
  const keepDepositOnLateCancel = vi.fn();
  const createOnCompletion = vi.fn().mockResolvedValue(null);
  const stopSeries = vi.fn();
  const service = new BookingsService(
    prisma as never,
    { notify } as never,
    { recordJobCompleted: vi.fn(), recordAppointmentOutcome: vi.fn(), touchActivity: vi.fn() } as never,
    { log: vi.fn() } as never,
    { createOnCompletion, confirmDirect: vi.fn(), refundOnCancel, keepDepositOnLateCancel } as never,
    { afterJobAccepted: vi.fn() } as never,
    {} as never,
  );
  (service as unknown as { recurringJobsService: unknown }).recurringJobsService = { stopSeries };
  return { service, prisma, notify, refundOnCancel, keepDepositOnLateCancel, createOnCompletion, stopSeries };
}

const completion = (priceEurCents: number, extra: { name: string; priceEurCents: number }[] = []) => ({
  items: [{ name: "Tinteggiatura", priceEurCents }, ...extra],
  photoUrls: [],
  changeReason: "Finita la prima stanza",
  declarationVersion: completionDeclaration("SOLE_PROPRIETOR").version,
});

describe("Recedi dal contratto", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-05T06:00:00.000Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("prima dell'inizio annulla, rimborsa tutto e manda la ricevuta con data e ora", async () => {
    const { service, prisma, notify, refundOnCancel, keepDepositOnLateCancel } = buildService();
    await expect(service.withdrawForClient("client-1", "bk-1")).resolves.toMatchObject({ status: "CANCELED" });
    expect(prisma.booking.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "CANCELED", canceledLate: false, withdrawnAt: expect.any(Date) }) }));
    expect(refundOnCancel).toHaveBeenCalledWith("bk-1", "client-1");
    expect(keepDepositOnLateCancel).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith("client-1", "JOB_WITHDRAWAL_RECEIVED", expect.objectContaining({ sentAt: "2026-12-05T06:00:00.000Z", refundBy: "2026-12-19T06:00:00.000Z", started: false, refundEurCents: 20000 }));
    expect(notify).toHaveBeenCalledWith("pro-user-1", "BOOKING_CANCELED_BY_CLIENT", expect.objectContaining({ withdrawal: true }));
  });

  it("a lavoro iniziato lo ferma senza annullarlo: niente rimborso finché non c'è la parte fatta", async () => {
    vi.setSystemTime(new Date("2026-12-05T09:00:00.000Z"));
    const { service, prisma, notify, refundOnCancel } = buildService();
    await expect(service.withdrawForClient("client-1", "bk-1")).resolves.toMatchObject({ status: "CONFIRMED" });
    expect(prisma.booking.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ withdrawnAt: null }), data: expect.objectContaining({ withdrawnAt: expect.any(Date), interruptRequestedAt: expect.any(Date) }) }));
    expect(refundOnCancel).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith("pro-user-1", "JOB_INTERRUPT_REQUESTED", expect.objectContaining({ withdrawal: true }));
    expect(notify).toHaveBeenCalledWith("client-1", "JOB_WITHDRAWAL_RECEIVED", expect.objectContaining({ started: true, paidOnline: true }));
  });

  it("se il professionista dice di aver già finito prima della data, si paga la parte fatta e non si annulla", async () => {
    vi.setSystemTime(new Date("2026-12-04T10:00:00.000Z"));
    const { service, refundOnCancel } = buildService({ earlyCompletionAskedAt: new Date("2026-12-04T09:00:00.000Z") });
    await expect(service.withdrawForClient("client-1", "bk-1")).resolves.toMatchObject({ status: "CONFIRMED" });
    expect(refundOnCancel).not.toHaveBeenCalled();
  });

  it("il doppio tocco non manda due ricevute, e chi arriva secondo si ferma", async () => {
    const again = buildService({ withdrawnAt: new Date("2026-12-05T05:59:00.000Z") });
    await expect(again.service.withdrawForClient("client-1", "bk-1")).resolves.toMatchObject({ withdrawnAt: "2026-12-05T05:59:00.000Z" });
    expect(again.notify).not.toHaveBeenCalled();
    vi.setSystemTime(new Date("2026-12-05T09:00:00.000Z"));
    const race = buildService({}, 0);
    await expect(race.service.withdrawForClient("client-1", "bk-1")).rejects.toThrow(/Non puoi più recedere/);
    expect(race.notify).not.toHaveBeenCalled();
  });

  it("non vale dopo i 14 giorni, a lavoro finito, con chi lavora da privato né sul lavoro di un altro", async () => {
    await expect(buildService({ status: "COMPLETED" }).service.withdrawForClient("client-1", "bk-1")).rejects.toThrow(/Non puoi più recedere/);
    await expect(buildService({ withdrawalUntil: null as never }).service.withdrawForClient("client-1", "bk-1")).rejects.toThrow(/Non puoi più recedere/);
    await expect(buildService().service.withdrawForClient("client-2", "bk-1")).rejects.toThrow(/non è tuo/);
    vi.setSystemTime(new Date("2026-12-16T10:00:00.000Z"));
    await expect(buildService().service.withdrawForClient("client-1", "bk-1")).rejects.toThrow(/Non puoi più recedere/);
  });

  it("in un lavoro ricorrente ferma tutta la serie; saltare una visita invece non è un recesso", async () => {
    const recurring = { recurringJobId: "rj-1", recurringJob: { id: "rj-1", stoppedAt: null, quote: { guidedRequestId: "gr-1", lateCancelKeepsDeposit: false, items: [] } } };
    const { service, stopSeries, prisma } = buildService(recurring);
    await service.withdrawForClient("client-1", "bk-1");
    expect(stopSeries).toHaveBeenCalledWith("rj-1", "CLIENT", "bk-1");
    expect(prisma.booking.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ withdrawnAt: expect.any(Date) }) }));

    const skip = buildService(recurring);
    await skip.service.cancelForClient("client-1", "bk-1");
    expect((skip.prisma.booking.update.mock.calls[0] as [{ data: Record<string, unknown> }])[0].data).not.toHaveProperty("withdrawnAt");
    expect(skip.notify).not.toHaveBeenCalledWith("client-1", "JOB_WITHDRAWAL_RECEIVED", expect.anything());
  });

  it("dopo il recesso il professionista scrive la parte fatta anche in un lavoro di un giorno, mai più del preventivo né voci nuove", async () => {
    vi.setSystemTime(new Date("2026-12-05T10:00:00.000Z"));
    const withdrawnAt = new Date("2026-12-05T09:00:00.000Z");
    const ok = buildService({ withdrawnAt });
    await ok.service.completeWithFinalAmount("pro-user-1", "bk-1", completion(30000));
    expect((ok.prisma.booking.update.mock.calls.at(-1) as [{ data: Record<string, unknown> }])[0].data.interruptedAt).toBeInstanceOf(Date);
    expect(ok.notify).toHaveBeenCalledWith("client-1", "JOB_COMPLETED", expect.objectContaining({ withdrawal: true, interrupted: true, finalAmountEurCents: 30000 }));

    await expect(buildService({ withdrawnAt }).service.completeWithFinalAmount("pro-user-1", "bk-1", completion(110000))).rejects.toThrow(/mai più del preventivo/);
    await expect(buildService({ withdrawnAt }).service.completeWithFinalAmount("pro-user-1", "bk-1", completion(30000, [{ name: "Trasferta", priceEurCents: 5000 }]))).rejects.toThrow(/senza voci nuove/);
    await expect(buildService({ withdrawnAt }).service.completeWithFinalAmount("pro-user-1", "bk-1", { ...completion(30000), changeReason: undefined })).rejects.toThrow(/cosa hai fatto finora/);
  });
});

it("dal 10° giorno la Finanza sa quali recessi sono fermi e perché", async () => {
  const notify = vi.fn();
  const findMany = vi.fn().mockResolvedValue([{ id: "bk-1", status: "CONFIRMED", withdrawnAt: new Date("2026-12-05T09:00:00.000Z"), professionalProfile: { businessName: "Idraulica Rossi" } }]);
  const prisma = { booking: { findMany }, user: { findMany: vi.fn().mockResolvedValue([{ id: "admin-1" }]) } };
  const service = new CompletionDeadlineService(prisma as never, { notify } as never, {} as never);
  await expect(service.remindUnsettledWithdrawals(new Date("2026-12-15T09:00:00.000Z"))).resolves.toBe(1);
  expect((findMany.mock.calls[0] as [{ where: { withdrawnAt: { lte: Date } } }])[0].where.withdrawnAt.lte.toISOString()).toBe("2026-12-05T09:00:00.000Z");
  expect(notify).toHaveBeenCalledWith("admin-1", "ADMIN_JOB_WITHDRAWAL_LATE", expect.objectContaining({ bookingId: "bk-1", waitingForProfessional: true, refundBy: "2026-12-19T09:00:00.000Z" }));
});
