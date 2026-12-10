import { describe, expect, it, vi } from "vitest";
import { BookingsService } from "./bookings.service";
import { JobDayRemindersService } from "../booking-reminders/job-day-reminders.service";

// "Un giorno non ci sei?" e promemoria ogni sera nei lavori di più giorni
// (docs/changelog/2026-12-09-lavori-piu-giorni-promemoria-ogni-giorno.md).

// Da lunedì 7 a giovedì 10 dicembre 2026, 8-17. Martedì 8 alle 12 italiane.
const TUESDAY = new Date("2026-12-08T11:00:00.000Z");

function setup(over: Record<string, unknown> = {}) {
  const booking: Record<string, unknown> = {
    id: "b1",
    clientId: "c1",
    status: "CONFIRMED",
    professionalProfileId: "p1",
    scheduledAt: new Date("2026-12-07T08:00:00.000Z"),
    scheduledEndAt: new Date("2026-12-10T17:00:00.000Z"),
    skippedDays: [],
    skipDayRequestedFor: null,
    skipDayRequestNote: null,
    rescheduleRequestedAt: null,
    quote: { id: "q1", guidedRequestId: "r1" },
    professionalProfile: { userId: "pro1" },
    ...over,
  };
  const quoteUpdate = vi.fn(async () => ({}));
  const prisma = {
    professionalProfile: { findUnique: vi.fn(async () => ({ id: "p1" })) },
    booking: {
      findUnique: vi.fn(async () => booking),
      updateMany: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        Object.assign(booking, data);
        return { count: 1 };
      }),
    },
    quote: { update: quoteUpdate },
  };
  const notify = vi.fn(async () => undefined);
  const emailOnly = vi.fn();
  const log = vi.fn(async () => undefined);
  const service = new BookingsService(
    prisma as never,
    { notify, emailOnly } as never,
    { touchActivity: vi.fn() } as never,
    { log } as never,
    {} as never,
    {} as never,
    {} as never,
  );
  return { service, booking, notify, emailOnly, log, quoteUpdate };
}

describe("Un giorno non ci sei?", () => {
  it("il cliente chiede di saltare mercoledì: avvisa il professionista, non cambia le date", async () => {
    const { service, booking, notify } = setup();
    await service.requestSkipDay("c1", "b1", { date: "2026-12-09", note: "Ho il medico" }, TUESDAY);
    expect(booking.skipDayRequestedFor).toBe("2026-12-09");
    expect((booking.scheduledEndAt as Date).toISOString()).toBe("2026-12-10T17:00:00.000Z");
    expect(notify).toHaveBeenCalledWith("pro1", "JOB_DAY_SKIP_REQUESTED", { bookingId: "b1", guidedRequestId: "r1", date: "2026-12-09", note: "Ho il medico" });
  });

  it("solo un giorno futuro del lavoro, e una richiesta alla volta", async () => {
    await expect(setup().service.requestSkipDay("c1", "b1", { date: "2026-12-08" }, TUESDAY)).rejects.toThrow("prossimi giorni");
    await expect(setup().service.requestSkipDay("c1", "b1", { date: "2026-12-12" }, TUESDAY)).rejects.toThrow("prossimi giorni");
    await expect(setup({ skipDayRequestedFor: "2026-12-10" }).service.requestSkipDay("c1", "b1", { date: "2026-12-09" }, TUESDAY)).rejects.toThrow("già chiesto");
    await expect(setup().service.requestSkipDay("c1", "b1", { date: "2026-12-09" }, new Date("2026-12-05T11:00:00.000Z"))).rejects.toThrow("già cominciato");
  });

  it("il professionista dice va bene: mercoledì saltato, si finisce venerdì 11", async () => {
    const { service, booking, notify, emailOnly, quoteUpdate } = setup({ skipDayRequestedFor: "2026-12-09" });
    const result = await service.answerSkipDay("pro1", "b1", true, TUESDAY);
    expect(result.scheduledEndAt).toBe("2026-12-11T17:00:00.000Z");
    expect(booking.skippedDays).toEqual(["2026-12-09"]);
    expect(booking.skipDayRequestedFor).toBeNull();
    expect(quoteUpdate).toHaveBeenCalledWith({ where: { id: "q1" }, data: { estimatedEndDate: new Date("2026-12-11T17:00:00.000Z"), skippedDays: ["2026-12-09"] } });
    expect(notify).toHaveBeenCalledWith("c1", "JOB_DAY_SKIP_ANSWERED", expect.objectContaining({ date: "2026-12-09", accepted: true }));
    expect(emailOnly).toHaveBeenCalledWith("pro1", "JOB_DATES_UPDATED", expect.objectContaining({ skipDay: true }));
  });

  it("mi serve quel giorno: tutto com'era e il cliente lo sa", async () => {
    const { service, booking, notify, emailOnly } = setup({ skipDayRequestedFor: "2026-12-09" });
    await service.answerSkipDay("pro1", "b1", false, TUESDAY);
    expect((booking.scheduledEndAt as Date).toISOString()).toBe("2026-12-10T17:00:00.000Z");
    expect(booking.skipDayRequestedFor).toBeNull();
    expect(notify).toHaveBeenCalledWith("c1", "JOB_DAY_SKIP_ANSWERED", { bookingId: "b1", guidedRequestId: "r1", date: "2026-12-09", accepted: false });
    expect(emailOnly).not.toHaveBeenCalled();
  });
});

describe("Promemoria della sera prima di ogni giorno", () => {
  function reminders(booking: Record<string, unknown>) {
    const prisma = {
      booking: {
        findMany: vi.fn(async ({ where }: { where: { skipDayRequestedFor?: string; skipDayRequestedAt?: { lte: Date } } }) => {
          // Seconda lettura: richieste di saltare domani ancora senza risposta.
          if (where.skipDayRequestedFor) {
            const askedAt = booking.skipDayRequestedAt as Date | null | undefined;
            const due = booking.skipDayRequestedFor === where.skipDayRequestedFor && !booking.skipDayReminderAt && askedAt && askedAt <= where.skipDayRequestedAt!.lte;
            return due ? [booking] : [];
          }
          return booking.nextDayReminderFor === "2026-12-09" ? [] : [booking];
        }),
        updateMany: vi.fn(async ({ where, data }: { where: { skipDayRequestedFor?: { lt: string } }; data: Record<string, unknown> }) => {
          // Pulizia delle richieste per un giorno già passato.
          if (where.skipDayRequestedFor && typeof where.skipDayRequestedFor === "object") {
            const old = typeof booking.skipDayRequestedFor === "string" && booking.skipDayRequestedFor < where.skipDayRequestedFor.lt;
            if (old) Object.assign(booking, data);
            return { count: old ? 1 : 0 };
          }
          Object.assign(booking, data);
          return { count: 1 };
        }),
      },
    };
    const notify = vi.fn(async () => undefined);
    return { service: new JobDayRemindersService(prisma as never, { notify } as never), notify };
  }
  const base = {
    id: "b1",
    clientId: "c1",
    scheduledAt: new Date("2026-12-07T08:00:00.000Z"),
    scheduledEndAt: new Date("2026-12-10T17:00:00.000Z"),
    skippedDays: [] as string[],
    serviceMode: "HOME",
    nextDayReminderFor: null,
    skipDayRequestedFor: null as string | null,
    skipDayRequestNote: null as string | null,
    skipDayRequestedAt: null as Date | null,
    skipDayReminderAt: null as Date | null,
    professionalProfile: { userId: "p1" },
    quote: { guidedRequestId: "r1" },
  };
  // Martedì 8 alle 18 italiane.
  const EVENING = new Date("2026-12-08T17:00:00.000Z");

  it("domani giorno 3 di 4: uno solo, nel sito e per email", async () => {
    const booking = { ...base };
    const { service, notify } = reminders(booking);
    expect(await service.remindNextDay(EVENING)).toBe(1);
    expect(notify).toHaveBeenCalledWith("c1", "JOB_NEXT_DAY_REMINDER", { bookingId: "b1", guidedRequestId: "r1", date: "2026-12-09", time: "08:00", day: 3, total: 4, serviceMode: "HOME" });
    expect(await service.remindNextDay(new Date("2026-12-08T18:00:00.000Z"))).toBe(0);
  });

  it("niente se domani è un giorno saltato, o di pomeriggio", async () => {
    expect(await reminders({ ...base, skippedDays: ["2026-12-09"] }).service.remindNextDay(EVENING)).toBe(0);
    expect(await reminders({ ...base }).service.remindNextDay(new Date("2026-12-08T13:00:00.000Z"))).toBe(0);
  });

  it("il cliente non c'è domani e il professionista non ha risposto: un promemoria a lui, uno solo", async () => {
    const booking = { ...base, nextDayReminderFor: "2026-12-09", skipDayRequestedFor: "2026-12-09", skipDayRequestNote: "Sono dal medico", skipDayRequestedAt: new Date("2026-12-08T09:00:00.000Z") };
    const { service, notify } = reminders(booking);
    expect(await service.remindNextDay(EVENING)).toBe(1);
    expect(notify).toHaveBeenCalledWith("p1", "JOB_DAY_SKIP_REQUESTED", { bookingId: "b1", guidedRequestId: "r1", date: "2026-12-09", reminder: true, note: "Sono dal medico" });
    expect(await service.remindNextDay(new Date("2026-12-08T18:00:00.000Z"))).toBe(0);
  });

  it("niente promemoria se la richiesta è arrivata da meno di 3 ore", async () => {
    const booking = { ...base, nextDayReminderFor: "2026-12-09", skipDayRequestedFor: "2026-12-09", skipDayRequestedAt: new Date("2026-12-08T16:00:00.000Z") };
    expect(await reminders(booking).service.remindNextDay(EVENING)).toBe(0);
  });

  it("richiesta per un giorno già passato senza risposta: si chiude da sola", async () => {
    const booking = { ...base, nextDayReminderFor: "2026-12-09", skipDayRequestedFor: "2026-12-07", skipDayRequestedAt: new Date("2026-12-06T09:00:00.000Z") };
    await reminders(booking).service.remindNextDay(EVENING);
    expect(booking.skipDayRequestedFor).toBeNull();
    expect(booking.skipDayRequestedAt).toBeNull();
  });
});
