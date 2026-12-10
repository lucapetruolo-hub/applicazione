import { Inject, Injectable } from "@nestjs/common";
import type { PrismaClient } from "@professionisti/database";
import { formatAppointmentTime, jobDayOf, nextDate, wallClockNow } from "@professionisti/shared";
import { PRISMA } from "../prisma/prisma.module";
import { NotificationsService } from "../notifications/notifications.service";
import { ScheduledJob } from "../common/scheduled-job";

/** Promemoria di "Domani non ci sono" solo per richieste di almeno 3 ore fa. */
const SKIP_REMINDER_MIN_AGE_MS = 3 * 60 * 60 * 1000;

/**
 * Lavori su più giorni (docs/changelog/2026-12-09-lavori-piu-giorni-promemoria-ogni-giorno.md):
 * la sera prima di ogni giorno dal secondo in poi un promemoria leggero al
 * cliente, nel sito e per email, mai su WhatsApp: "Domani alle 08:00 torna
 * Mario, giorno 3 di 4", con "Domani non ci sono". Il primo giorno ha già il
 * promemoria di sempre, il professionista il riepilogo della sera.
 *
 * Nello stesso giro: se il cliente ha chiesto di saltare domani e il
 * professionista non ha ancora risposto, un promemoria a lui (uno solo, e non
 * se la richiesta è arrivata da meno di 3 ore); le richieste per un giorno già
 * passato senza risposta si chiudono da sole, così il cliente non resta ad
 * aspettare.
 */
@Injectable()
export class JobDayRemindersService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly notificationsService: NotificationsService,
  ) {}

  /** Alle 18 italiane; fino alle 20 recupera un giro saltato. Uno solo per giorno. */
  @ScheduledJob("0 18-20 * * *", { timeZone: "Europe/Rome" })
  async remindNextDay(now: Date = new Date()): Promise<number> {
    const wall = wallClockNow(now);
    const hour = wall.getUTCHours();
    if (hour < 18 || hour >= 21) return 0;
    const today = wall.toISOString().slice(0, 10);
    const tomorrow = nextDate(today);
    const bookings = await this.prisma.booking.findMany({
      where: {
        status: "CONFIRMED",
        recurringJobId: null,
        // Cominciato entro oggi e non ancora finito domani.
        scheduledAt: { lt: new Date(`${tomorrow}T00:00:00.000Z`) },
        scheduledEndAt: { gte: new Date(`${tomorrow}T00:00:00.000Z`) },
        OR: [{ nextDayReminderFor: null }, { nextDayReminderFor: { not: tomorrow } }],
      },
      select: {
        id: true,
        clientId: true,
        scheduledAt: true,
        scheduledEndAt: true,
        skippedDays: true,
        serviceMode: true,
        nextDayReminderFor: true,
        skipDayRequestedFor: true,
        quote: { select: { guidedRequestId: true } },
      },
    });
    let sent = 0;
    for (const booking of bookings) {
      const day = jobDayOf(booking.scheduledAt, booking.scheduledEndAt, tomorrow, booking.skippedDays);
      // Domani non si lavora (giorno saltato) o è il primo giorno.
      if (!day || day.day === 1) continue;
      const claimed = await this.prisma.booking.updateMany({
        where: { id: booking.id, status: "CONFIRMED", nextDayReminderFor: booking.nextDayReminderFor },
        data: { nextDayReminderFor: tomorrow },
      });
      if (claimed.count === 0) continue;
      await this.notificationsService.notify(booking.clientId, "JOB_NEXT_DAY_REMINDER", {
        bookingId: booking.id,
        guidedRequestId: booking.quote?.guidedRequestId ?? null,
        date: tomorrow,
        time: formatAppointmentTime(booking.scheduledAt),
        day: day.day,
        total: day.total,
        serviceMode: booking.serviceMode,
        // Già chiesto di saltare domani: niente "Domani non ci sono" di nuovo.
        ...(booking.skipDayRequestedFor === tomorrow ? { skipAsked: true } : {}),
      });
      sent++;
    }
    return sent + (await this.remindSkipUnanswered(now, today, tomorrow));
  }

  /** Il professionista non ha risposto a "Domani non ci sono": promemoria la sera prima. */
  async remindSkipUnanswered(now: Date, today: string, tomorrow: string): Promise<number> {
    // Giorno ormai passato senza risposta: la richiesta non serve più.
    await this.prisma.booking.updateMany({
      where: { skipDayRequestedFor: { lt: today } },
      data: { skipDayRequestedFor: null, skipDayRequestNote: null, skipDayRequestedAt: null, skipDayReminderAt: null },
    });
    const pending = await this.prisma.booking.findMany({
      where: {
        status: "CONFIRMED",
        skipDayRequestedFor: tomorrow,
        skipDayReminderAt: null,
        skipDayRequestedAt: { lte: new Date(now.getTime() - SKIP_REMINDER_MIN_AGE_MS) },
      },
      select: {
        id: true,
        skipDayRequestedAt: true,
        skipDayRequestNote: true,
        professionalProfile: { select: { userId: true } },
        quote: { select: { guidedRequestId: true } },
      },
    });
    let sent = 0;
    for (const booking of pending) {
      const claimed = await this.prisma.booking.updateMany({
        where: { id: booking.id, skipDayRequestedFor: tomorrow, skipDayReminderAt: null },
        data: { skipDayReminderAt: now },
      });
      if (claimed.count === 0) continue;
      await this.notificationsService.notify(booking.professionalProfile.userId, "JOB_DAY_SKIP_REQUESTED", {
        bookingId: booking.id,
        guidedRequestId: booking.quote?.guidedRequestId ?? null,
        date: tomorrow,
        reminder: true,
        ...(booking.skipDayRequestNote ? { note: booking.skipDayRequestNote } : {}),
      });
      sent++;
    }
    return sent;
  }
}
