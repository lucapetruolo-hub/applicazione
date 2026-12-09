import { Inject, Injectable } from "@nestjs/common";
import type { PrismaClient } from "@professionisti/database";
import {
  formatAppointmentTimeRange,
  jobDayOf,
  jobOccurrenceOn,
  notificationDigestHour,
  resolveNotificationPreferences,
  wallClockNow,
  wallClockToday,
} from "@professionisti/shared";
import { PRISMA } from "../prisma/prisma.module";
import { NotificationsService } from "../notifications/notifications.service";
import { touchingWindow } from "../agenda/commitments";
import { ScheduledJob } from "../common/scheduled-job";

const DAY_MS = 24 * 60 * 60_000;

/** `jobDay`: "giorno 3 di 4" per un lavoro su più giorni (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md). */
export type TomorrowSummaryItem = { time: string; name: string | null; place: string | null; jobDay?: string };

type SummaryBooking = {
  scheduledAt: Date;
  jobDay?: string | null;
  scheduledEndAt: Date | null;
  city: string | null;
  serviceMode: "HOME" | "ONLINE" | null;
  recipientName: string | null;
  recipientSurname: string | null;
  client: { name: string | null; surname: string | null };
};
type SummaryExternalJob = { scheduledAt: Date; scheduledEndAt: Date | null; clientName: string; address: string | null; jobDay?: string | null };

/**
 * Righe del riepilogo della sera prima (docs/CHANGELOG.md §288), in ordine di
 * orario: lavori della piattaforma e lavori esterni insieme. Nessun orario di
 * partenza: non sappiamo da dove parte il professionista (decisione dell'utente).
 */
export function tomorrowSummaryItems(bookings: SummaryBooking[], externalJobs: SummaryExternalJob[]): TomorrowSummaryItem[] {
  const rows = [
    ...bookings.map((b) => ({
      at: b.scheduledAt,
      item: {
        time: formatAppointmentTimeRange(b.scheduledAt, b.scheduledEndAt),
        name: [b.recipientName ?? b.client.name, b.recipientName ? b.recipientSurname : b.client.surname].filter(Boolean).join(" ") || null,
        place: b.serviceMode === "ONLINE" ? "online" : b.city,
        ...(b.jobDay ? { jobDay: b.jobDay } : {}),
      },
    })),
    ...externalJobs.map((j) => ({
      at: j.scheduledAt,
      item: { time: formatAppointmentTimeRange(j.scheduledAt, j.scheduledEndAt), name: j.clientName, place: j.address, ...(j.jobDay ? { jobDay: j.jobDay } : {}) },
    })),
  ];
  return rows.sort((a, b) => a.at.getTime() - b.at.getTime()).map((row) => row.item);
}

/**
 * Lavori di domani nella stessa fascia lunga (da 3 ore, un giorno solo) senza
 * ora di arrivo, solo se nella fascia sono almeno 2: il riepilogo invita a
 * dire ai clienti verso che ora passa (docs/changelog/2026-11-11-fasce-ampie.md).
 */
export function sameBandWithoutArrival(bookings: { scheduledAt: Date; scheduledEndAt: Date | null; arrivalTime: string | null }[]): number {
  const groups = new Map<string, { arrivalTime: string | null }[]>();
  for (const booking of bookings) {
    const end = booking.scheduledEndAt;
    if (!end || end.toISOString().slice(0, 10) !== booking.scheduledAt.toISOString().slice(0, 10)) continue;
    if (end.getTime() - booking.scheduledAt.getTime() < 3 * 60 * 60_000) continue;
    const key = `${booking.scheduledAt.toISOString()}|${end.toISOString()}`;
    groups.set(key, [...(groups.get(key) ?? []), booking]);
  }
  return [...groups.values()].filter((list) => list.length >= 2).reduce((sum, list) => sum + list.filter((b) => !b.arrivalTime).length, 0);
}

/**
 * Riepilogo della sera prima (sito + email, argomento "Lavori e
 * appuntamenti", spegnibile): a chi ha lavori confermati domani, all'ora
 * della sera scelta in Notifiche (18-21, di serie le 19), la stessa del
 * riassunto delle email (docs/changelog/2026-10-29-notifiche-email-riassunto-e-notte.md).
 */
@Injectable()
export class AgendaTomorrowSummaryService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly notificationsService: NotificationsService,
  ) {}

  @ScheduledJob("0 18-21 * * *", { timeZone: "Europe/Rome" })
  async sendTomorrowSummaries(now: Date = new Date()): Promise<void> {
    const hour = wallClockNow(now).getUTCHours();
    const tomorrow = new Date(wallClockToday(now).getTime() + DAY_MS);
    const dayAfter = new Date(tomorrow.getTime() + DAY_MS);
    const profiles = await this.prisma.professionalProfile.findMany({
      where: {
        isDemo: false,
        deletedAt: null,
        suspendedAt: null,
        user: { suspendedAt: null },
        OR: [
          { bookings: { some: { status: "CONFIRMED", ...touchingWindow(tomorrow, dayAfter) } } },
          { externalJobs: { some: { status: "SCHEDULED", ...touchingWindow(tomorrow, dayAfter) } } },
        ],
      },
      select: {
        userId: true,
        user: { select: { notificationPrefs: true } },
        bookings: {
          where: { status: "CONFIRMED", ...touchingWindow(tomorrow, dayAfter) },
          select: {
            scheduledAt: true,
            scheduledEndAt: true,
            skippedDays: true,
            arrivalTime: true,
            city: true,
            serviceMode: true,
            recipientName: true,
            recipientSurname: true,
            client: { select: { name: true, surname: true } },
          },
        },
        externalJobs: {
          where: { status: "SCHEDULED", ...touchingWindow(tomorrow, dayAfter) },
          select: { scheduledAt: true, scheduledEndAt: true, clientName: true, address: true },
        },
      },
    });
    const date = tomorrow.toISOString().slice(0, 10);
    for (const profile of profiles) {
      if (notificationDigestHour(resolveNotificationPreferences(profile.user.notificationPrefs)) !== hour) continue;
      // Un lavoro su più giorni compare ogni sera, con l'orario di quel giorno (§310).
      const onDate = <T extends { scheduledAt: Date; scheduledEndAt: Date | null; skippedDays?: string[] }>(jobs: T[]): T[] =>
        jobs.flatMap((job) => {
          const occurrence = jobOccurrenceOn(job.scheduledAt, job.scheduledEndAt, date, job.skippedDays);
          const day = jobDayOf(job.scheduledAt, job.scheduledEndAt, date, job.skippedDays);
          return occurrence ? [{ ...job, scheduledAt: occurrence.start, scheduledEndAt: occurrence.end, jobDay: day ? `giorno ${day.day} di ${day.total}` : null }] : [];
        });
      const items = tomorrowSummaryItems(onDate(profile.bookings), onDate(profile.externalJobs));
      if (items.length === 0) continue;
      // Un solo riepilogo per giorno, anche se il server si riavvia all'ora del riepilogo.
      const already = await this.prisma.notification.findFirst({
        where: { userId: profile.userId, type: "AGENDA_TOMORROW_SUMMARY", payload: { path: ["date"], equals: date } },
        select: { id: true },
      });
      if (already) continue;
      const arrivalMissing = sameBandWithoutArrival(profile.bookings);
      await this.notificationsService.notify(profile.userId, "AGENDA_TOMORROW_SUMMARY", { date, items, ...(arrivalMissing > 0 ? { arrivalMissing } : {}) });
    }
  }
}
