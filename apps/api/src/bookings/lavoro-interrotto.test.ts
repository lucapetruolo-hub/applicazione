import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { completionDeclaration } from "@professionisti/shared";
import { BookingsService, pastFirstJobDay } from "./bookings.service";

/**
 * Lavori su più giorni interrotti a metà
 * (docs/changelog/2026-12-09-lavori-piu-giorni-interrompere.md): dal 4 al 7
 * dicembre, ogni giorno 08:00-17:00; oggi è il 5 alle 15 (ora italiana).
 */
const BOOKING = {
  id: "bk-1",
  professionalProfileId: "pro-1",
  clientId: "client-1",
  status: "CONFIRMED",
  serviceMode: "HOME",
  scheduledAt: new Date("2026-12-04T08:00:00.000Z"),
  scheduledEndAt: new Date("2026-12-07T17:00:00.000Z"),
  clientConfirmedCompletedAt: null,
  earlyCompletionAskedAt: null,
  rescheduleRequestedAt: null,
  dayDoneAt: null,
  interruptRequestedAt: null,
  recurringJobId: null,
  recurringJob: null,
  professionalProfile: { userId: "pro-user-1" },
  quote: { id: "q-1", guidedRequestId: "gr-1", items: [{ name: "Tinteggiatura", priceMinEurCents: 100000, priceMaxEurCents: 100000 }] },
};

function buildService(booking: Record<string, unknown> = BOOKING) {
  const prisma = {
    professionalProfile: { findUnique: vi.fn().mockResolvedValue({ id: "pro-1", userId: "pro-user-1", onlineLimitRemovedAt: null }) },
    booking: { findUnique: vi.fn().mockResolvedValue(booking), update: vi.fn(), updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    quote: { update: vi.fn() },
    professionalFiscalProfile: { findUnique: vi.fn().mockResolvedValue({ entityType: "PRIVATE_INDIVIDUAL" }) },
    jobPayment: { findUnique: vi.fn().mockResolvedValue(null) },
    bookingFinalItem: { deleteMany: vi.fn(), createMany: vi.fn() },
    $transaction: vi.fn().mockResolvedValue([]),
  };
  const notify = vi.fn();
  const log = vi.fn();
  const createOnCompletion = vi.fn().mockResolvedValue(null);
  const refundOnCancel = vi.fn();
  const service = new BookingsService(
    prisma as never,
    { notify } as never,
    { recordJobCompleted: vi.fn(), recordAppointmentOutcome: vi.fn(), touchActivity: vi.fn() } as never,
    { log } as never,
    { createOnCompletion, confirmDirect: vi.fn(), refundOnCancel } as never,
    { afterJobAccepted: vi.fn() } as never,
    {} as never,
  );
  return { service, prisma, notify, log, createOnCompletion, refundOnCancel };
}

const input = {
  items: [{ name: "Tinteggiatura", priceEurCents: 40000 }],
  photoUrls: [],
  declarationVersion: completionDeclaration("PRIVATE_INDIVIDUAL").version,
};

describe("Interrompi il lavoro", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-05T14:00:00.000Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("chiede sempre il motivo, anche dentro il preventivo", async () => {
    const { service, prisma } = buildService();
    await expect(service.completeWithFinalAmount("pro-user-1", "bk-1", { ...input, items: [{ name: "Tinteggiatura", priceEurCents: 100000 }], interrupted: true })).rejects.toThrow(/perché il lavoro si ferma/);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("chiude con il lavoro fatto, libera i giorni dopo e il cliente legge il motivo", async () => {
    const { service, prisma, notify, log, createOnCompletion } = buildService();
    await service.completeWithFinalAmount("pro-user-1", "bk-1", { ...input, interrupted: true, changeReason: "D'accordo, ci fermiamo dopo il soggiorno" });
    const data = (prisma.booking.update.mock.calls.at(-1) as [{ data: Record<string, unknown> }])[0].data;
    expect(data.completionChangeReason).toBe("D'accordo, ci fermiamo dopo il soggiorno");
    expect(data.interruptedAt).toBeInstanceOf(Date);
    expect((data.scheduledEndAt as Date).toISOString()).toBe("2026-12-05T17:00:00.000Z");
    expect(notify).toHaveBeenCalledWith(
      "client-1",
      "JOB_COMPLETED",
      expect.objectContaining({ interrupted: true, changeReason: "D'accordo, ci fermiamo dopo il soggiorno", freedDays: "i giorni 6 e 7 dicembre", finalAmountEurCents: 40000 }),
    );
    expect(log).toHaveBeenCalledWith("gr-1", "pro-1", "PROFESSIONAL", expect.stringMatching(/^Il professionista ha interrotto il lavoro: i giorni 6 e 7 dicembre/));
    // Il cliente ha sempre 48 ore prima che il saldo parta dalla carta.
    expect(createOnCompletion).toHaveBeenCalledWith(expect.objectContaining({ waitForClient: true }));
  });

  it("non vale prima che il lavoro cominci né per un lavoro di un giorno", async () => {
    vi.setSystemTime(new Date("2026-12-03T10:00:00.000Z"));
    const before = buildService({ ...BOOKING, clientConfirmedCompletedAt: new Date() });
    await expect(before.service.completeWithFinalAmount("pro-user-1", "bk-1", { ...input, interrupted: true, changeReason: "x" })).rejects.toThrow(/già cominciato/);
    vi.setSystemTime(new Date("2026-12-07T10:00:00.000Z"));
    const oneDay = buildService({ ...BOOKING, scheduledAt: new Date("2026-12-07T08:00:00.000Z"), scheduledEndAt: new Date("2026-12-07T12:00:00.000Z") });
    await expect(oneDay.service.completeWithFinalAmount("pro-user-1", "bk-1", { ...input, interrupted: true, changeReason: "x" })).rejects.toThrow(/già cominciato/);
  });

  it("dal secondo giorno non si annulla più (l'acconto tornerebbe tutto)", async () => {
    expect(pastFirstJobDay(BOOKING.scheduledAt, BOOKING.scheduledEndAt)).toBe(true);
    const { service, refundOnCancel, prisma } = buildService();
    await expect(service.cancelByProfessional("pro-user-1", "bk-1", {})).rejects.toThrow(/Interrompi il lavoro/);
    expect(prisma.booking.update).not.toHaveBeenCalled();
    expect(refundOnCancel).not.toHaveBeenCalled();
    // Il primo giorno sì, come prima.
    vi.setSystemTime(new Date("2026-12-04T09:00:00.000Z"));
    expect(pastFirstJobDay(BOOKING.scheduledAt, BOOKING.scheduledEndAt)).toBe(false);
  });
});

describe("il cliente chiede di interrompere", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-05T14:00:00.000Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("avvisa il professionista una volta sola, con la riga del cliente", async () => {
    const { service, notify, prisma, log } = buildService();
    await expect(service.requestInterrupt("client-1", "bk-1", { note: "Ho cambiato idea sul colore" })).resolves.toMatchObject({ bookingId: "bk-1" });
    expect(prisma.booking.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ interruptRequestNote: "Ho cambiato idea sul colore" }) }));
    expect(notify).toHaveBeenCalledWith("pro-user-1", "JOB_INTERRUPT_REQUESTED", expect.objectContaining({ bookingId: "bk-1", note: "Ho cambiato idea sul colore" }));
    expect(log).toHaveBeenCalledWith("gr-1", "pro-1", "CLIENT", expect.stringMatching(/chiesto di interrompere/));

    const again = buildService({ ...BOOKING, interruptRequestedAt: new Date("2026-12-05T10:00:00.000Z") });
    await again.service.requestInterrupt("client-1", "bk-1", {});
    expect(again.notify).not.toHaveBeenCalled();
  });

  it("solo il cliente del lavoro, solo prima dell'ultimo giorno", async () => {
    const { service } = buildService();
    await expect(service.requestInterrupt("client-2", "bk-1", {})).rejects.toThrow(/non è tuo/);
    vi.setSystemTime(new Date("2026-12-07T10:00:00.000Z"));
    await expect(service.requestInterrupt("client-1", "bk-1", {})).rejects.toThrow(/prima dell'ultimo giorno/);
  });
});
