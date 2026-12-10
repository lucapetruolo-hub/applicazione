import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { completionDeclaration } from "@professionisti/shared";
import { BookingsService, laterJobDays } from "./bookings.service";

/**
 * "Lavoro terminato" in un lavoro su più giorni
 * (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md): dal 4 al 7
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
  quote: { id: "q-1", guidedRequestId: "gr-1", items: [{ name: "Tinteggiatura", priceMinEurCents: 100000, priceMaxEurCents: 100000 }] },
};

function buildService(booking: Record<string, unknown> = BOOKING) {
  const prisma = {
    professionalProfile: { findUnique: vi.fn().mockResolvedValue({ id: "pro-1", userId: "pro-user-1" }) },
    booking: { findUnique: vi.fn().mockResolvedValue(booking), update: vi.fn(), updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    quote: { update: vi.fn() },
    professionalFiscalProfile: { findUnique: vi.fn().mockResolvedValue({ entityType: "PRIVATE_INDIVIDUAL" }) },
    jobPayment: { findUnique: vi.fn().mockResolvedValue(null) },
    bookingFinalItem: { deleteMany: vi.fn(), createMany: vi.fn() },
    bookingDayLog: { upsert: vi.fn(async () => ({})) },
    $transaction: vi.fn().mockResolvedValue([]),
  };
  const notify = vi.fn();
  const log = vi.fn();
  const service = new BookingsService(
    prisma as never,
    { notify } as never,
    { recordJobCompleted: vi.fn(), recordAppointmentOutcome: vi.fn(), touchActivity: vi.fn() } as never,
    { log } as never,
    { createOnCompletion: vi.fn().mockResolvedValue(null), confirmDirect: vi.fn() } as never,
    { afterJobAccepted: vi.fn() } as never,
    {} as never,
  );
  return { service, prisma, notify, log };
}

const input = { items: [{ name: "Tinteggiatura", priceEurCents: 100000 }], photoUrls: [], declarationVersion: completionDeclaration("PRIVATE_INDIVIDUAL").version };

describe("lavoro su più giorni chiuso a metà", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // 15:00 a Roma il 5 dicembre.
    vi.setSystemTime(new Date("2026-12-05T14:00:00.000Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("sa quali giorni restano dopo oggi", () => {
    expect(laterJobDays(BOOKING.scheduledAt, BOOKING.scheduledEndAt)).toEqual({ today: "2026-12-05", days: ["2026-12-06", "2026-12-07"] });
    vi.setSystemTime(new Date("2026-12-07T10:00:00.000Z"));
    expect(laterJobDays(BOOKING.scheduledAt, BOOKING.scheduledEndAt)).toBeNull();
  });

  it("chiuso il 5: la fine passa a oggi, i giorni dopo si liberano e il cliente lo sa", async () => {
    const { service, prisma, notify, log } = buildService();
    await expect(service.completeWithFinalAmount("pro-user-1", "bk-1", input)).resolves.toMatchObject({ status: "COMPLETED" });
    const data = (prisma.booking.update.mock.calls.at(-1) as [{ data: { scheduledEndAt?: Date; scheduledAt?: Date } }])[0].data;
    expect(data.scheduledEndAt?.toISOString()).toBe("2026-12-05T17:00:00.000Z");
    expect(data.scheduledAt).toBeUndefined();
    expect(notify).toHaveBeenCalledWith("client-1", "JOB_COMPLETED", expect.objectContaining({ freedDays: "i giorni 6 e 7 dicembre" }));
    expect(log).toHaveBeenCalledWith("gr-1", "pro-1", "PROFESSIONAL", "Il lavoro è finito prima del previsto: i giorni 6 e 7 dicembre non servono più.");
  });

  it("l'ultimo giorno resta tutto come prima", async () => {
    vi.setSystemTime(new Date("2026-12-07T10:00:00.000Z"));
    const { service, prisma, notify } = buildService();
    await service.completeWithFinalAmount("pro-user-1", "bk-1", input);
    const data = (prisma.booking.update.mock.calls.at(-1) as [{ data: { scheduledEndAt?: Date } }])[0].data;
    expect(data.scheduledEndAt).toBeUndefined();
    expect(notify).toHaveBeenCalledWith("client-1", "JOB_COMPLETED", expect.not.objectContaining({ freedDays: expect.anything() }));
  });

  it("chiudendo, un giorno in più ancora in sospeso si toglie", async () => {
    const { service, prisma } = buildService({ ...BOOKING, rescheduleRequestedAt: new Date() });
    await service.completeWithFinalAmount("pro-user-1", "bk-1", input);
    expect(prisma.booking.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ rescheduleRequestedAt: null }) }));
    expect(prisma.quote.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "q-1" }, data: expect.objectContaining({ clientProposedDate: null }) }));
  });

  it("il cliente non conferma prima dell'ultimo giorno, perché varrebbe come pagato", async () => {
    const { service, prisma } = buildService();
    await expect(service.clientConfirmComplete("client-1", "bk-1", { photoUrls: [] } as never)).rejects.toThrow(/l'ultimo giorno/);
    expect(prisma.booking.update).not.toHaveBeenCalled();
    vi.setSystemTime(new Date("2026-12-07T10:00:00.000Z"));
    await expect(service.clientConfirmComplete("client-1", "bk-1", { photoUrls: [] } as never)).resolves.toEqual({ bookingId: "bk-1" });
  });

  it("dopo che il professionista l'ha chiuso, il cliente conferma subito", async () => {
    const { service } = buildService({ ...BOOKING, status: "COMPLETED" });
    await expect(service.clientConfirmComplete("client-1", "bk-1", { photoUrls: [] } as never)).resolves.toEqual({ bookingId: "bk-1" });
  });
});

describe("\"No, solo per oggi\"", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-05T14:00:00.000Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("avvisa il cliente una volta al giorno con l'ora di domani", async () => {
    const { service, notify } = buildService();
    await expect(service.markDayDone("pro-user-1", "bk-1")).resolves.toMatchObject({ nextDay: "2026-12-06", nextTime: "08:00" });
    expect(notify).toHaveBeenCalledWith("client-1", "JOB_DAY_DONE", expect.objectContaining({ nextTime: "08:00", nextDay: "2026-12-06", serviceMode: "HOME" }));

    const again = buildService({ ...BOOKING, dayDoneAt: new Date("2026-12-05T13:00:00.000Z") });
    await again.service.markDayDone("pro-user-1", "bk-1");
    expect(again.notify).not.toHaveBeenCalled();

    // Il giorno dopo si può di nuovo.
    vi.setSystemTime(new Date("2026-12-06T14:00:00.000Z"));
    const nextDay = buildService({ ...BOOKING, dayDoneAt: new Date("2026-12-05T13:00:00.000Z") });
    await nextDay.service.markDayDone("pro-user-1", "bk-1");
    expect(nextDay.notify).toHaveBeenCalledTimes(1);
  });

  it("diario del giorno: riga e foto salvate per oggi, nell'avviso e nella cronologia (docs/changelog/2026-12-10-lavori-diario-del-giorno.md)", async () => {
    const { service, prisma, notify, log } = buildService();
    await service.markDayDone("pro-user-1", "bk-1", { note: "Stuccate le pareti della camera", photoUrls: ["https://res.cloudinary.com/x/a.jpg"] });
    expect(prisma.bookingDayLog.upsert).toHaveBeenCalledWith({
      where: { bookingId_date: { bookingId: "bk-1", date: "2026-12-05" } },
      create: { bookingId: "bk-1", date: "2026-12-05", note: "Stuccate le pareti della camera", photoUrls: ["https://res.cloudinary.com/x/a.jpg"] },
      update: { note: "Stuccate le pareti della camera", photoUrls: ["https://res.cloudinary.com/x/a.jpg"] },
    });
    expect(notify).toHaveBeenCalledWith("client-1", "JOB_DAY_DONE", expect.objectContaining({ note: "Stuccate le pareti della camera", photoCount: 1 }));
    expect(log).toHaveBeenCalledWith("gr-1", "pro-1", "PROFESSIONAL", expect.stringContaining('Oggi: "Stuccate le pareti della camera" (1 foto nel diario)'));
    // Senza riga né foto non si salva nulla.
    const empty = buildService();
    await empty.service.markDayDone("pro-user-1", "bk-1", { photoUrls: [] });
    expect(empty.prisma.bookingDayLog.upsert).not.toHaveBeenCalled();
    // Già avvisato oggi: il diario si aggiorna, nessun secondo avviso.
    const again = buildService({ ...BOOKING, dayDoneAt: new Date("2026-12-05T13:00:00.000Z") });
    await again.service.markDayDone("pro-user-1", "bk-1", { note: "Anche il bagno", photoUrls: [] });
    expect(again.prisma.bookingDayLog.upsert).toHaveBeenCalledTimes(1);
    expect(again.notify).not.toHaveBeenCalled();
  });

  it("non vale l'ultimo giorno né per un lavoro di un giorno", async () => {
    vi.setSystemTime(new Date("2026-12-07T10:00:00.000Z"));
    const { service } = buildService();
    await expect(service.markDayDone("pro-user-1", "bk-1")).rejects.toThrow(/Lavoro terminato/);
    const oneDay = buildService({ ...BOOKING, scheduledAt: new Date("2026-12-07T08:00:00.000Z"), scheduledEndAt: new Date("2026-12-07T12:00:00.000Z") });
    await expect(oneDay.service.markDayDone("pro-user-1", "bk-1")).rejects.toThrow(/Lavoro terminato/);
  });
});

describe("\"Sto arrivando\" in ogni giorno del lavoro", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // 07:30 a Roma il 5 dicembre, secondo giorno.
    vi.setSystemTime(new Date("2026-12-05T06:30:00.000Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("il secondo giorno avvisa il cliente anche se l'avviso è partito il primo", async () => {
    const { service, prisma, notify } = buildService({ ...BOOKING, onTheWayAt: new Date("2026-12-04T06:40:00.000Z") });
    await service.notifyOnTheWay("pro-user-1", "bk-1");
    expect(prisma.booking.updateMany).toHaveBeenCalledWith({ where: { id: "bk-1", onTheWayAt: new Date("2026-12-04T06:40:00.000Z") }, data: { onTheWayAt: expect.any(Date) } });
    expect(notify).toHaveBeenCalledWith("client-1", "PROFESSIONAL_ON_THE_WAY", expect.objectContaining({ bookingId: "bk-1" }));
  });

  it("una volta sola al giorno", async () => {
    const { service, prisma, notify } = buildService({ ...BOOKING, onTheWayAt: new Date("2026-12-05T06:10:00.000Z") });
    await service.notifyOnTheWay("pro-user-1", "bk-1");
    expect(prisma.booking.updateMany).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });

  it("due tocchi veloci: parte un solo avviso", async () => {
    const { service, prisma, notify } = buildService({ ...BOOKING, onTheWayAt: null });
    const sentAt = new Date("2026-12-05T06:29:59.000Z");
    // Il primo tocco ha già preso il posto: il secondo non trova più onTheWayAt vuoto.
    prisma.booking.updateMany.mockResolvedValueOnce({ count: 0 });
    prisma.booking.findUnique.mockResolvedValueOnce({ ...BOOKING, onTheWayAt: null }).mockResolvedValueOnce({ onTheWayAt: sentAt });
    await expect(service.notifyOnTheWay("pro-user-1", "bk-1")).resolves.toEqual({ bookingId: "bk-1", onTheWayAt: sentAt.toISOString() });
    expect(notify).not.toHaveBeenCalled();
  });

  it("non il giorno dopo la fine del lavoro", async () => {
    vi.setSystemTime(new Date("2026-12-08T06:30:00.000Z"));
    const { service } = buildService({ ...BOOKING, onTheWayAt: null });
    await expect(service.notifyOnTheWay("pro-user-1", "bk-1")).rejects.toThrow("solo il giorno dell'appuntamento");
  });
});

describe("email Il lavoro è terminato con i pulsanti di Tocca a te (docs/changelog/2026-12-10-email-terminato-pulsanti.md)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-07T10:00:00.000Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("con 'Com'è andata?' nel riquadro l'email chiede Tutto bene / C'è stato un problema", async () => {
    const { service, notify } = buildService();
    vi.spyOn(service, "clientToDosOfBooking").mockResolvedValue([{ kind: "CONFIRM_DONE", problemLabel: "C'è stato un problema" }] as never);
    await service.completeWithFinalAmount("pro-user-1", "bk-1", input);
    expect(notify).toHaveBeenCalledWith("client-1", "JOB_COMPLETED", expect.objectContaining({ confirmAsked: true, problemAllowed: true }));
  });

  it("senza quella voce (o se il calcolo non riesce) resta l'email di prima", async () => {
    const { service, notify } = buildService();
    vi.spyOn(service, "clientToDosOfBooking").mockResolvedValue([{ kind: "REVIEW" }] as never);
    await service.completeWithFinalAmount("pro-user-1", "bk-1", input);
    expect(notify).toHaveBeenLastCalledWith("client-1", "JOB_COMPLETED", expect.not.objectContaining({ confirmAsked: expect.anything() }));
    vi.spyOn(service, "clientToDosOfBooking").mockRejectedValue(new Error("giù"));
    await service.completeWithFinalAmount("pro-user-1", "bk-1", input);
    expect(notify).toHaveBeenLastCalledWith("client-1", "JOB_COMPLETED", expect.not.objectContaining({ confirmAsked: expect.anything() }));
  });
});
