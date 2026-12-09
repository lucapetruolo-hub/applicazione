import { Inject, Injectable } from "@nestjs/common";
import type { PrismaClient } from "@professionisti/database";
import { formatAppointmentTime, jobDayOf, nextDate, wallClockNow } from "@professionisti/shared";
import { PRISMA } from "../prisma/prisma.module";
import { NotificationsService } from "../notifications/notifications.service";
import { ScheduledJob } from "../common/scheduled-job";

/**
 * Lavori su più giorni (docs/changelog/2026-12-09-lavori-piu-giorni-promemoria-ogni-giorno.md):
 * la sera prima di ogni giorno dal secondo in poi un promemoria leggero al
 * cliente, nel sito e per email, mai su WhatsApp: "Domani alle 08:00 torna
 * Mario, giorno 3 di 4", con "Domani non ci sono". Il primo giorno ha già il
 * promemoria di sempre, il professionista il riepilogo della sera.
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
    return sent;
  }
}
