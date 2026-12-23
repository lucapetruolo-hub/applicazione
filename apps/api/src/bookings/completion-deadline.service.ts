import { Inject, Injectable, Logger } from "@nestjs/common";
import { CronExpression } from "@nestjs/schedule";
import type { PrismaClient } from "@professionisti/database";
import { BAD_WORK_REPORT_DAYS, wallClockNow, wallClockToday, withdrawalRefundBy } from "@professionisti/shared";
import { PRISMA } from "../prisma/prisma.module";
import { NotificationsService } from "../notifications/notifications.service";
import { TimelineService } from "../timeline/timeline.service";
import { ScheduledJob } from "../common/scheduled-job";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Il promemoria dei lavori non chiusi guarda solo i lavori finiti in questi ultimi giorni. */
const CLOSE_REMINDER_LOOKBACK_DAYS = 3;

// Solo una parte ha cliccato "Lavoro terminato" (docs/CHANGELOG.md §190,
// decisione dell'utente): promemoria all'altra parte e chiusura d'ufficio
// allo scadere dello stesso termine entro cui si può segnalare un lavoro
// fatto male, così nessuno perde il diritto al reclamo.
export const COMPLETION_AUTO_CLOSE_DAYS = BAD_WORK_REPORT_DAYS;
// Con 7 giorni (collaudo P-04): promemoria al 3° e al 6° giorno, l'ultimo il giorno prima.
export const COMPLETION_REMINDER_DAYS = [3, COMPLETION_AUTO_CLOSE_DAYS - 1];
/** Giorni dal ripensamento del cliente dopo i quali la Finanza viene avvisata: ne restano 4 sui 14 di legge. */
export const WITHDRAWAL_ALERT_FROM_DAY = 10;
/** Ore senza risposta a "Il lavoro è già finito?" prima del promemoria. */
export const EARLY_DONE_REMINDER_HOURS = 24;

/** Cosa fare oggi per un lavoro chiuso da una sola parte da `since`. */
export function completionDeadlineStep(since: Date, reminderCount: number, now: Date): "REMIND" | "CLOSE" | null {
  const elapsedDays = (now.getTime() - since.getTime()) / DAY_MS;
  if (elapsedDays >= COMPLETION_AUTO_CLOSE_DAYS) return "CLOSE";
  const due = COMPLETION_REMINDER_DAYS.filter((day) => elapsedDays >= day).length;
  return reminderCount < due ? "REMIND" : null;
}

@Injectable()
export class CompletionDeadlineService {
  private readonly logger = new Logger(CompletionDeadlineService.name);

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly notificationsService: NotificationsService,
    private readonly timelineService: TimelineService,
  ) {}

  @ScheduledJob(CronExpression.EVERY_HOUR)
  async run(now: Date = new Date()): Promise<void> {
    await this.clientSilent(now);
    await this.professionalSilent(now);
    await this.nobodyClosed(now);
    await this.earlyAskSilent(now);
  }

  /**
   * Nessuno ha chiuso un lavoro dei giorni scorsi: un solo promemoria al
   * professionista, dalle 8 del mattino dopo (ora italiana), perché da
   * "Lavoro terminato" partono saldo, recensione e conteggio dei lavori
   * (docs/changelog/2026-11-18-oggi-ti-stanno-aspettando.md). Solo i lavori
   * finiti negli ultimi giorni, per non mandarne di vecchi tutti insieme.
   */
  async nobodyClosed(now: Date): Promise<void> {
    if (wallClockNow(now).getUTCHours() < 8) return;
    const today = wallClockToday(now);
    const oldest = new Date(today.getTime() - CLOSE_REMINDER_LOOKBACK_DAYS * DAY_MS);
    const bookings = await this.prisma.booking.findMany({
      where: {
        status: "CONFIRMED",
        closeReminderSentAt: null,
        clientConfirmedCompletedAt: null,
        refundRequested: false,
        issue: { is: null },
        // Un'altra data o un giorno in più in attesa di risposta: il lavoro non è finito
        // (docs/changelog/2026-12-09-lavori-piu-giorni-interrompere.md).
        rescheduleRequestedAt: null,
        OR: [{ scheduledEndAt: { gte: oldest, lt: today } }, { scheduledEndAt: null, scheduledAt: { gte: oldest, lt: today } }],
      },
      select: { id: true, quote: { select: { guidedRequestId: true } }, professionalProfile: { select: { userId: true } } },
    });
    for (const booking of bookings) {
      const { count } = await this.prisma.booking.updateMany({ where: { id: booking.id, closeReminderSentAt: null }, data: { closeReminderSentAt: now } });
      if (count === 0) continue;
      await this.notificationsService.notify(booking.professionalProfile.userId, "JOB_TO_CLOSE", { bookingId: booking.id, guidedRequestId: booking.quote?.guidedRequestId ?? null });
    }
  }

  /**
   * "Il lavoro è già finito?" senza risposta dopo 24 ore
   * (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md): un
   * promemoria al cliente, uno solo, mai di notte, e solo se il giorno fissato
   * non è ancora arrivato (da quel giorno valgono le regole di sempre).
   */
  private async earlyAskSilent(now: Date): Promise<void> {
    const wall = wallClockNow(now);
    const hour = wall.getUTCHours();
    if (hour < 8 || hour >= 21) return;
    const tomorrow = new Date(Date.UTC(wall.getUTCFullYear(), wall.getUTCMonth(), wall.getUTCDate() + 1));
    const bookings = await this.prisma.booking.findMany({
      where: {
        status: "CONFIRMED",
        earlyCompletionAskedAt: { not: null, lte: new Date(now.getTime() - EARLY_DONE_REMINDER_HOURS * 60 * 60 * 1000) },
        earlyCompletionReminderAt: null,
        clientConfirmedCompletedAt: null,
        scheduledAt: { gte: tomorrow },
      },
      select: { id: true, clientId: true, scheduledAt: true, quote: { select: { guidedRequestId: true } } },
    });
    for (const booking of bookings) {
      const { count } = await this.prisma.booking.updateMany({
        where: { id: booking.id, earlyCompletionReminderAt: null, clientConfirmedCompletedAt: null },
        data: { earlyCompletionReminderAt: now },
      });
      if (count === 0) continue;
      await this.notificationsService.notify(booking.clientId, "JOB_EARLY_DONE_ASKED", {
        bookingId: booking.id,
        guidedRequestId: booking.quote?.guidedRequestId ?? null,
        scheduledAt: booking.scheduledAt.toISOString(),
        reminder: true,
      });
    }
  }

  private deadlineOf(since: Date): string {
    return new Date(since.getTime() + COMPLETION_AUTO_CLOSE_DAYS * DAY_MS).toISOString();
  }

  /**
   * Il professionista ha chiuso, il cliente tace: promemoria, poi il lavoro
   * vale come confermato anche dal cliente. Il pagamento non cambia: online
   * l'accredito segue già i suoi 7 giorni, il pagamento diretto resta da
   * confermare. Con una segnalazione aperta decide la segnalazione.
   */
  private async clientSilent(now: Date): Promise<void> {
    const bookings = await this.prisma.booking.findMany({
      where: { status: "COMPLETED", professionalCompletedAt: { not: null }, clientConfirmedCompletedAt: null, completionAutoClosedAt: null, issue: { is: null } },
      select: { id: true, clientId: true, professionalProfileId: true, professionalCompletedAt: true, completionReminderCount: true, quote: { select: { guidedRequestId: true } } },
    });
    for (const booking of bookings) {
      const since = booking.professionalCompletedAt!;
      const step = completionDeadlineStep(since, booking.completionReminderCount, now);
      const guidedRequestId = booking.quote?.guidedRequestId ?? null;
      if (step === "REMIND") {
        await this.prisma.booking.update({ where: { id: booking.id }, data: { completionReminderCount: { increment: 1 } } });
        await this.notificationsService.notify(booking.clientId, "JOB_CONFIRM_REMINDER", { bookingId: booking.id, guidedRequestId, deadline: this.deadlineOf(since) });
      } else if (step === "CLOSE") {
        const { count } = await this.prisma.booking.updateMany({
          where: { id: booking.id, clientConfirmedCompletedAt: null, completionAutoClosedAt: null },
          data: { clientConfirmedCompletedAt: now, completionAutoClosedAt: now },
        });
        if (count === 0) continue;
        if (guidedRequestId) {
          await this.timelineService.log(
            guidedRequestId,
            booking.professionalProfileId,
            "SYSTEM",
            `Il cliente non ha confermato né segnalato problemi entro ${COMPLETION_AUTO_CLOSE_DAYS} giorni: il lavoro è considerato terminato.`,
          );
        }
        await this.notificationsService.notify(booking.clientId, "JOB_AUTO_CONFIRMED", { bookingId: booking.id, guidedRequestId });
        this.logger.log(`Lavoro ${booking.id} chiuso d'ufficio dal lato cliente.`);
      }
    }
  }

  /**
   * Il cliente ha chiuso, il professionista tace: promemoria, poi la
   * recensione del cliente non aspetta più. Il lavoro resta aperto perché
   * l'importo finale lo inserisce solo il professionista: se ci sono soldi
   * online bloccati lo diciamo al nostro team.
   */
  private async professionalSilent(now: Date): Promise<void> {
    const bookings = await this.prisma.booking.findMany({
      where: { status: "CONFIRMED", clientConfirmedCompletedAt: { not: null }, completionAutoClosedAt: null, issue: { is: null } },
      select: {
        id: true,
        professionalProfileId: true,
        clientConfirmedCompletedAt: true,
        completionReminderCount: true,
        quote: { select: { guidedRequestId: true } },
        professionalProfile: { select: { userId: true } },
        jobPayment: { select: { paymentMethod: true, paidEurCents: true, refundedEurCents: true } },
      },
    });
    for (const booking of bookings) {
      const since = booking.clientConfirmedCompletedAt!;
      const step = completionDeadlineStep(since, booking.completionReminderCount, now);
      const guidedRequestId = booking.quote?.guidedRequestId ?? null;
      const proUserId = booking.professionalProfile.userId;
      if (step === "REMIND") {
        await this.prisma.booking.update({ where: { id: booking.id }, data: { completionReminderCount: { increment: 1 } } });
        await this.notificationsService.notify(proUserId, "JOB_CLOSE_REMINDER", { bookingId: booking.id, guidedRequestId, deadline: this.deadlineOf(since) });
      } else if (step === "CLOSE") {
        const { count } = await this.prisma.booking.updateMany({
          where: { id: booking.id, status: "CONFIRMED", completionAutoClosedAt: null },
          data: { completionAutoClosedAt: now },
        });
        if (count === 0) continue;
        if (guidedRequestId) {
          await this.timelineService.log(
            guidedRequestId,
            booking.professionalProfileId,
            "SYSTEM",
            `Il professionista non ha segnato il lavoro come terminato entro ${COMPLETION_AUTO_CLOSE_DAYS} giorni dalla conferma del cliente.`,
          );
        }
        await this.notificationsService.notify(proUserId, "JOB_CLOSE_EXPIRED", { bookingId: booking.id, guidedRequestId });
        const jp = booking.jobPayment;
        if (jp?.paymentMethod === "MANOVIA" && jp.paidEurCents > jp.refundedEurCents) {
          await this.notifyFinanceAdmins(booking.id);
        }
        this.logger.log(`Lavoro ${booking.id}: termine scaduto senza chiusura del professionista.`);
      }
    }
  }

  /**
   * Ripensamento entro 14 giorni (docs/changelog/2026-12-23-ripensamento-14-giorni-recedi.md):
   * i soldi devono tornare entro 14 giorni (art. 56). Dal 10° la Finanza riceve
   * ogni mattina i casi fermi: il professionista non ha ancora scritto la parte
   * fatta, o un rimborso online non è partito.
   */
  @ScheduledJob("0 9 * * *")
  async remindUnsettledWithdrawals(now: Date = new Date()): Promise<number> {
    const late = await this.prisma.booking.findMany({
      where: {
        withdrawnAt: { lte: new Date(now.getTime() - WITHDRAWAL_ALERT_FROM_DAY * 24 * 60 * 60_000) },
        OR: [
          { status: "CONFIRMED" },
          { jobPayment: { OR: [{ refundWaitingEurCents: { gt: 0 } }, { refunds: { some: { status: { in: ["REQUESTED", "APPROVED"] } } } }] } },
        ],
      },
      orderBy: { withdrawnAt: "asc" },
      select: { id: true, status: true, withdrawnAt: true, professionalProfile: { select: { businessName: true } } },
    });
    for (const booking of late) {
      await this.notifyFinanceAdmins(booking.id, "ADMIN_JOB_WITHDRAWAL_LATE", {
        businessName: booking.professionalProfile.businessName,
        waitingForProfessional: booking.status === "CONFIRMED",
        refundBy: withdrawalRefundBy(booking.withdrawnAt!).toISOString(),
      });
    }
    return late.length;
  }

  private async notifyFinanceAdmins(bookingId: string, type = "ADMIN_JOB_NOT_CLOSED", details: Record<string, string | boolean> = {}): Promise<void> {
    const admins = await this.prisma.user.findMany({ where: { role: "ADMIN", deletedAt: null }, select: { id: true, adminRoles: true } });
    for (const admin of admins) {
      const roles = admin.adminRoles ?? [];
      if (roles.length === 0 || roles.includes("SUPER") || roles.includes("FINANCE")) {
        await this.notificationsService.notify(admin.id, type, { bookingId, ...details });
      }
    }
  }
}
