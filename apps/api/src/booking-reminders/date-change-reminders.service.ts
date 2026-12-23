import { Inject, Injectable } from "@nestjs/common";
import { CronExpression } from "@nestjs/schedule";
import type { PrismaClient } from "@professionisti/database";
import { isExtraDayProposal, wallClockNow, withdrawalRefundBy } from "@professionisti/shared";
import { PRISMA } from "../prisma/prisma.module";
import { NotificationsService } from "../notifications/notifications.service";
import { ScheduledJob } from "../common/scheduled-job";
import { TimelineService } from "../timeline/timeline.service";
import { proposedByProfessionalFirst } from "../quotes/booked-date-change";

/** Ore senza risposta prima del promemoria. */
export const DATE_CHANGE_REMINDER_HOURS = 12;
/** Ore prima dell'appuntamento per l'ultimo avviso a tutti e due. */
export const DATE_CHANGE_LAST_CALL_HOURS = 3;
/** Ore senza risposta alla richiesta di interrompere prima del promemoria al professionista. */
export const INTERRUPT_REMINDER_HOURS = 24;
/** "Aggiungi al lavoro": promemoria al cliente dopo 24 ore senza risposta (docs/changelog/2026-12-10-lavori-aggiungi-al-lavoro-migliorie.md). */
export const EXTRA_ITEM_REMINDER_HOURS = 24;
/** Ore dopo "Tappa finita" prima del promemoria al cliente (docs/changelog/2026-12-11-lavori-tappe-migliorie.md). */
export const STAGE_REMINDER_HOURS = 24;
/** Alle 20 si avvisa già per gli appuntamenti del mattino dopo fino alle 11. */
const EVENING_HOUR = 20;
const MORNING_LIMIT_HOUR = 11;
const HOUR_MS = 60 * 60 * 1000;

/** La data proposta sta sul preventivo: della prima visita o della serie (lavoro ricorrente). */
const PROPOSAL_FIELDS = { id: true, guidedRequestId: true, clientProposedDate: true, clientProposedEndDate: true } as const;
const WITH_PROPOSAL = {
  OR: [
    { quote: { status: "ACCEPTED" as const, clientProposedDate: { not: null } } },
    { recurringJob: { quote: { status: "ACCEPTED" as const, clientProposedDate: { not: null } } } },
  ],
};

/**
 * Fin dove arriva oggi l'ultimo avviso (ora italiana come UTC): le prossime 3
 * ore e, alle 20, anche il mattino dopo fino alle 11, perché di notte non si
 * scrive e alle 8 sarebbe tardi (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md).
 */
export function lastCallHorizon(wall: Date): Date {
  const soon = new Date(wall.getTime() + DATE_CHANGE_LAST_CALL_HOURS * HOUR_MS);
  if (wall.getUTCHours() < EVENING_HOUR) return soon;
  const morning = new Date(Date.UTC(wall.getUTCFullYear(), wall.getUTCMonth(), wall.getUTCDate() + 1, MORNING_LIMIT_HOUR));
  return morning > soon ? morning : soon;
}

/**
 * Altra data proposta per un appuntamento già fissato e ancora senza
 * risposta dopo 12 ore (Luca, 29/10/2026,
 * docs/changelog/2026-10-28-promemoria-whatsapp.md): un promemoria, uno
 * solo, a chi deve rispondere. Mai di notte (21-8).
 */
@Injectable()
export class DateChangeRemindersService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly notificationsService: NotificationsService,
    private readonly timelineService: TimelineService,
  ) {}

  /**
   * Proposta ancora senza risposta a poche ore dall'appuntamento
   * (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md): un avviso
   * a tutti e due che vale l'orario di adesso, così nessuno si presenta per
   * niente. Passato l'orario la proposta scade da sola.
   */
  @ScheduledJob(CronExpression.EVERY_HOUR)
  async lastCallAndExpire(now: Date = new Date()): Promise<{ warned: number; expired: number }> {
    const expired = await this.expirePast(now);
    const wall = wallClockNow(now);
    const hour = wall.getUTCHours();
    if (hour < 8 || hour >= 21) return { warned: 0, expired };
    const bookings = await this.prisma.booking.findMany({
      where: {
        status: "CONFIRMED",
        scheduledAt: { gt: wall, lte: lastCallHorizon(wall) },
        rescheduleRequestedAt: { not: null },
        rescheduleLastCallAt: null,
        ...WITH_PROPOSAL,
      },
      select: {
        id: true,
        clientId: true,
        scheduledAt: true,
        scheduledEndAt: true,
        rescheduleProposedBy: true,
        rescheduleRequestedAt: true,
        clientCantComeAt: true,
        cancellationNoticeHours: true,
        jobPayment: { select: { paymentMethod: true, paidEurCents: true, refundedEurCents: true } },
        professionalProfile: { select: { userId: true } },
        quote: { select: PROPOSAL_FIELDS },
        recurringJob: { select: { quote: { select: PROPOSAL_FIELDS } } },
      },
    });
    let warned = 0;
    for (const booking of bookings) {
      const quote = booking.quote ?? booking.recurringJob?.quote;
      if (!quote?.clientProposedDate) continue;
      const claimed = await this.prisma.booking.updateMany({
        where: { id: booking.id, rescheduleLastCallAt: null, rescheduleRequestedAt: { not: null } },
        // Anche il promemoria delle 12 ore non serve più.
        data: { rescheduleLastCallAt: now, rescheduleReminderAt: now },
      });
      if (claimed.count === 0) continue;
      const proposedBy = booking.rescheduleProposedBy === "PROFESSIONAL" ? "PROFESSIONAL" : "CLIENT";
      const base = {
        guidedRequestId: quote.guidedRequestId,
        quoteId: quote.id,
        bookingId: booking.id,
        proposedBy,
        from: { start: booking.scheduledAt.toISOString(), end: booking.scheduledEndAt?.toISOString() ?? null },
        to: { start: quote.clientProposedDate.toISOString(), end: quote.clientProposedEndDate?.toISOString() ?? null },
      };
      await this.notificationsService.notify(booking.clientId, "BOOKING_DATE_CHANGE_UNANSWERED", {
        ...base,
        audience: "client",
        ...(proposedByProfessionalFirst(booking) ? { clientCancelsFree: true } : {}),
        ...(booking.jobPayment?.paymentMethod === "MANOVIA" ? { onlineDeposit: true, depositPaidEurCents: booking.jobPayment.paidEurCents - booking.jobPayment.refundedEurCents } : {}),
        noticeHours: booking.cancellationNoticeHours,
      });
      await this.notificationsService.notify(booking.professionalProfile.userId, "BOOKING_DATE_CHANGE_UNANSWERED", { ...base, audience: "professional" });
      warned++;
    }
    return { warned, expired };
  }

  /** Orario dell'appuntamento passato con la proposta ancora in sospeso: la proposta si toglie, vale com'era. */
  private async expirePast(now: Date): Promise<number> {
    const wall = wallClockNow(now);
    const bookings = await this.prisma.booking.findMany({
      where: { rescheduleRequestedAt: { not: null }, scheduledAt: { lte: wall } },
      select: {
        id: true,
        professionalProfileId: true,
        scheduledAt: true,
        scheduledEndAt: true,
        quote: { select: { id: true, guidedRequestId: true, clientProposedDate: true, clientProposedEndDate: true } },
        recurringJob: { select: { quote: { select: { id: true, guidedRequestId: true } } } },
      },
    });
    let expired = 0;
    for (const booking of bookings) {
      // "Serve un giorno in più" chiesto a lavoro iniziato: scade quando comincia il giorno in più
      // (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md).
      const proposal = booking.quote;
      if (proposal?.clientProposedDate && proposal.clientProposedEndDate && isExtraDayProposal({ start: booking.scheduledAt, end: booking.scheduledEndAt }, { start: proposal.clientProposedDate, end: proposal.clientProposedEndDate })) {
        const extraDayStart = new Date(`${new Date(proposal.clientProposedEndDate.getTime() - 1).toISOString().slice(0, 10)}T${booking.scheduledAt.toISOString().slice(11, 23)}Z`);
        if (wall < extraDayStart) continue;
      }
      const cleared = await this.prisma.booking.updateMany({
        where: { id: booking.id, rescheduleRequestedAt: { not: null }, scheduledAt: { lte: wall } },
        data: { rescheduleRequestedAt: null, rescheduleProposedBy: null, rescheduleReminderAt: null, rescheduleLastCallAt: null, rescheduleRounds: 0 },
      });
      if (cleared.count === 0) continue;
      const quote = booking.quote ?? booking.recurringJob?.quote;
      if (quote) {
        await this.prisma.quote.update({
          where: { id: quote.id },
          data: { clientProposedDate: null, clientProposedEndDate: null, clientProposedNote: null, professionalCounterNote: null, proposedDateAcceptedAt: null },
        });
        await this.timelineService.log(
          quote.guidedRequestId,
          booking.professionalProfileId,
          "SYSTEM",
          "L'altra data proposta non ha avuto risposta prima dell'appuntamento: la proposta è scaduta e vale l'orario di prima.",
        );
      }
      expired++;
    }
    return expired;
  }

  @ScheduledJob(CronExpression.EVERY_HOUR)
  async remindUnanswered(now: Date = new Date()): Promise<number> {
    const wall = wallClockNow(now);
    const hour = wall.getUTCHours();
    if (hour < 8 || hour >= 21) return 0;
    const bookings = await this.prisma.booking.findMany({
      where: {
        status: "CONFIRMED",
        scheduledAt: { gt: wall },
        rescheduleRequestedAt: {
          not: null,
          lte: new Date(
            now.getTime() - DATE_CHANGE_REMINDER_HOURS * 60 * 60 * 1000,
          ),
        },
        rescheduleReminderAt: null,
        ...WITH_PROPOSAL,
      },
      select: {
        id: true,
        clientId: true,
        scheduledAt: true,
        scheduledEndAt: true,
        rescheduleProposedBy: true,
        professionalProfileId: true,
        cancellationNoticeHours: true,
        jobPayment: { select: { paymentMethod: true, paidEurCents: true, refundedEurCents: true } },
        professionalProfile: { select: { userId: true } },
        quote: { select: PROPOSAL_FIELDS },
        recurringJob: { select: { quote: { select: PROPOSAL_FIELDS } } },
      },
    });
    let sent = 0;
    for (const booking of bookings) {
      const quote = booking.quote ?? booking.recurringJob?.quote;
      if (!quote?.clientProposedDate) continue;
      // Segnato prima di mandare: un solo promemoria per proposta.
      const claimed = await this.prisma.booking.updateMany({
        where: {
          id: booking.id,
          rescheduleReminderAt: null,
          rescheduleRequestedAt: { not: null },
        },
        data: { rescheduleReminderAt: now },
      });
      if (claimed.count === 0) continue;
      const byProfessional = booking.rescheduleProposedBy === "PROFESSIONAL";
      await this.notificationsService.notify(
        byProfessional ? booking.clientId : booking.professionalProfile.userId,
        byProfessional ? "QUOTE_DATE_CHANGED" : "QUOTE_DATE_PROPOSED",
        {
          guidedRequestId: quote.guidedRequestId,
          quoteId: quote.id,
          bookingId: booking.id,
          booked: true,
          reminder: true,
          ...(booking.jobPayment?.paymentMethod === "MANOVIA" ? { onlineDeposit: true, depositPaidEurCents: booking.jobPayment.paidEurCents - booking.jobPayment.refundedEurCents } : {}),
          noticeHours: booking.cancellationNoticeHours,
          from: {
            start: booking.scheduledAt.toISOString(),
            end: booking.scheduledEndAt?.toISOString() ?? null,
          },
          to: {
            start: quote.clientProposedDate.toISOString(),
            end: quote.clientProposedEndDate?.toISOString() ?? null,
          },
        },
      );
      sent++;
    }
    return sent;
  }

  /**
   * Il cliente ha chiesto di interrompere un lavoro su più giorni e il
   * professionista non ha risposto in 24 ore: un promemoria, uno solo, mai di
   * notte (docs/changelog/2026-12-09-lavori-piu-giorni-giorni-a-scelta.md).
   */
  @ScheduledJob(CronExpression.EVERY_HOUR)
  async remindInterruptUnanswered(now: Date = new Date()): Promise<number> {
    const hour = wallClockNow(now).getUTCHours();
    if (hour < 8 || hour >= 21) return 0;
    const bookings = await this.prisma.booking.findMany({
      where: {
        status: "CONFIRMED",
        interruptRequestedAt: { not: null, lte: new Date(now.getTime() - INTERRUPT_REMINDER_HOURS * HOUR_MS) },
        interruptReminderAt: null,
      },
      select: {
        id: true,
        interruptRequestNote: true,
        withdrawnAt: true,
        professionalProfile: { select: { userId: true } },
        quote: { select: { guidedRequestId: true } },
      },
    });
    let sent = 0;
    for (const booking of bookings) {
      const claimed = await this.prisma.booking.updateMany({
        where: { id: booking.id, status: "CONFIRMED", interruptReminderAt: null },
        data: { interruptReminderAt: now },
      });
      if (claimed.count === 0) continue;
      await this.notificationsService.notify(booking.professionalProfile.userId, "JOB_INTERRUPT_REQUESTED", {
        bookingId: booking.id,
        guidedRequestId: booking.quote?.guidedRequestId ?? null,
        reminder: true,
        ...(booking.interruptRequestNote ? { note: booking.interruptRequestNote } : {}),
        // Ci ha ripensato (docs/changelog/2026-12-23-ripensamento-14-giorni-recedi.md): non chiede il permesso, manca solo la cifra.
        ...(booking.withdrawnAt ? { withdrawal: true, withdrawnAt: booking.withdrawnAt.toISOString(), refundBy: withdrawalRefundBy(booking.withdrawnAt).toISOString() } : {}),
      });
      sent++;
    }
    return sent;
  }

  /**
   * "Aggiungi al lavoro" (docs/changelog/2026-12-10-lavori-aggiungi-al-lavoro-migliorie.md):
   * il cliente non ha risposto a una voce in 24 ore. Un promemoria per lavoro,
   * uno solo per voce, mai di notte; parte solo se "Tocca a te" la chiede ancora.
   */
  @ScheduledJob(CronExpression.EVERY_HOUR)
  async remindExtraItemsUnanswered(now: Date = new Date()): Promise<number> {
    const hour = wallClockNow(now).getUTCHours();
    if (hour < 8 || hour >= 21) return 0;
    const items = await this.prisma.bookingExtraItem.findMany({
      where: {
        status: "PROPOSED",
        reminderAt: null,
        proposedAt: { lte: new Date(now.getTime() - EXTRA_ITEM_REMINDER_HOURS * HOUR_MS) },
        booking: { status: "CONFIRMED" },
      },
      orderBy: { proposedAt: "asc" },
      select: { id: true, bookingId: true, name: true, priceEurCents: true, booking: { select: { clientId: true, quote: { select: { guidedRequestId: true } } } } },
    });
    // Più voci dello stesso lavoro: un avviso solo, con la prima.
    const byBooking = new Map<string, (typeof items)[number][]>();
    for (const item of items) byBooking.set(item.bookingId, [...(byBooking.get(item.bookingId) ?? []), item]);
    let sent = 0;
    for (const [bookingId, group] of byBooking) {
      const claimed = await this.prisma.bookingExtraItem.updateMany({ where: { id: { in: group.map((item) => item.id) }, status: "PROPOSED", reminderAt: null }, data: { reminderAt: now } });
      if (claimed.count === 0) continue;
      const first = group[0]!;
      await this.notificationsService.notify(first.booking.clientId, "JOB_EXTRA_PROPOSED", {
        bookingId,
        guidedRequestId: first.booking.quote?.guidedRequestId ?? null,
        itemId: first.id,
        name: first.name,
        priceEurCents: first.priceEurCents,
        reminder: true,
        ...(group.length > 1 ? { count: group.length } : {}),
      });
      sent++;
    }
    return sent;
  }

  /**
   * Pagamento a tappe (docs/changelog/2026-12-11-lavori-tappe-migliorie.md):
   * il cliente non ha risposto a "Tappa finita" in 24 ore. Un promemoria per
   * tappa finita, mai di notte; parte solo se "Tocca a te" la chiede ancora.
   */
  @ScheduledJob(CronExpression.EVERY_HOUR)
  async remindStagesUnanswered(now: Date = new Date()): Promise<number> {
    const hour = wallClockNow(now).getUTCHours();
    if (hour < 8 || hour >= 21) return 0;
    const stages = await this.prisma.jobPaymentStage.findMany({
      where: {
        status: "DONE",
        reminderAt: null,
        doneAt: { lte: new Date(now.getTime() - STAGE_REMINDER_HOURS * HOUR_MS) },
        jobPayment: { booking: { status: "CONFIRMED" } },
      },
      select: {
        id: true,
        number: true,
        amountEurCents: true,
        autoConfirmAt: true,
        jobPayment: { select: { bookingId: true, booking: { select: { clientId: true, quote: { select: { guidedRequestId: true } } } } } },
      },
    });
    let sent = 0;
    for (const stage of stages) {
      const claimed = await this.prisma.jobPaymentStage.updateMany({ where: { id: stage.id, status: "DONE", reminderAt: null }, data: { reminderAt: now } });
      if (claimed.count === 0) continue;
      await this.notificationsService.notify(stage.jobPayment.booking.clientId, "JOB_STAGE_DONE", {
        bookingId: stage.jobPayment.bookingId,
        guidedRequestId: stage.jobPayment.booking.quote?.guidedRequestId ?? null,
        stageId: stage.id,
        stageNumber: stage.number,
        amountEurCents: stage.amountEurCents,
        ...(stage.autoConfirmAt ? { autoConfirmAt: stage.autoConfirmAt.toISOString() } : {}),
        reminder: true,
      });
      sent++;
    }
    return sent;
  }
}
