import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { CronExpression } from "@nestjs/schedule";
import type { PrismaClient } from "@professionisti/database";
import {
  JOB_ISSUE_AUTO_DECISION_NOTE,
  JOB_ISSUE_SANCTION_DAYS,
  JOB_ISSUE_SANCTION_WINDOW_DAYS,
  jobIssueAdminReminder,
  jobIssueAutoDecision,
  jobIssueAutoEscalation,
  jobIssueClientNudge,
  jobIssueAssisted,
  jobIssueCanAppeal,
  jobIssueEvidenceDueAt,
  jobIssueInfoDueAt,
  jobIssueProReminder,
  jobIssueOutcomeText,
  jobIssueRefundPercent,
  jobIssueSanctionAfterAppeal,
  jobIssueSanctionFor,
  type JobIssueAutoDecision,
  type JobIssueSanction,
  careMeetingMode,
} from "@professionisti/shared";
import { PRISMA } from "../prisma/prisma.module";
import { NotificationsService } from "../notifications/notifications.service";
import { ProfessionalMetricsService } from "../professional-metrics/professional-metrics.service";
import { AuditLogService } from "../audit-log/audit-log.service";
import { TimelineService } from "../timeline/timeline.service";
import { GuidedRequestsService } from "../guided-requests/guided-requests.service";
import { OnlineMoneyService, disputeOpen } from "../job-payments/online-money.service";
import { ScheduledJob } from "../common/scheduled-job";

const DAY_MS = 24 * 60 * 60 * 1000;

const issueInclude = {
  booking: {
    select: {
      id: true,
      clientId: true,
      status: true,
      professionalProfileId: true,
      professionalProfile: { select: { userId: true, demotedUntil: true, requestsBlockedUntil: true } },
      quote: { select: { guidedRequestId: true } },
      jobPayment: { select: { id: true, paymentMethod: true, status: true, grossAmountEurCents: true } },
    },
  },
} as const;

/**
 * Controversie standard sul modello Amazon A-Z (docs/CHANGELOG.md §167):
 * esiti, misure progressive, rimborso per i lavori pagati sul sito,
 * scadenze automatiche, ricorso e rinvio della richiesta ad altri.
 * Regole pure in packages/shared/src/jobIssues.ts.
 */
@Injectable()
export class JobIssueOutcomeService {
  private readonly logger = new Logger(JobIssueOutcomeService.name);

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly notificationsService: NotificationsService,
    private readonly professionalMetricsService: ProfessionalMetricsService,
    private readonly auditLogService: AuditLogService,
    private readonly timelineService: TimelineService,
    private readonly guidedRequestsService: GuidedRequestsService,
    private readonly onlineMoneyService: OnlineMoneyService,
  ) {}

  /** Primo messaggio del professionista in chat dopo la segnalazione, per ogni segnalazione indicata. */
  async proChatReplies(
    issues: { id: string; createdAt: Date; professionalRespondedAt: Date | null; refundOfferedAt?: Date | null; guidedRequestId: string | null; professionalProfileId: string }[],
  ): Promise<Map<string, Date | null>> {
    const out = new Map<string, Date | null>();
    for (const issue of issues) {
      if (issue.professionalRespondedAt || !issue.guidedRequestId) {
        out.set(issue.id, issue.professionalRespondedAt);
        continue;
      }
      const first = await this.prisma.conversationEvent.findFirst({
        where: {
          guidedRequestId: issue.guidedRequestId,
          professionalProfileId: issue.professionalProfileId,
          actor: "PROFESSIONAL",
          // Solo un messaggio scritto da lui: gli eventi registrati dal sito
          // (preventivo, lavoro terminato...) non sono una risposta (collaudo F-20).
          automatic: false,
          createdAt: { gt: issue.createdAt },
        },
        orderBy: { createdAt: "asc" },
        select: { createdAt: true },
      });
      // Anche una proposta di rimborso è una risposta (collaudo F-03).
      const offered = issue.refundOfferedAt ?? null;
      out.set(issue.id, first && (!offered || first.createdAt < offered) ? first.createdAt : offered);
    }
    return out;
  }

  /**
   * Avviso a tutti gli admin: un caso è passato al nostro team, ha la
   * versione del professionista da decidere, o c'è un ricorso. Prima nessuno
   * lo sapeva, mentre i Termini promettono una decisione entro 2 giorni.
   */
  async notifyIssueAdmins(
    type: "ADMIN_JOB_ISSUE_TO_REVIEW" | "ADMIN_JOB_ISSUE_APPEAL",
    payload: { bookingId: string; issueType: string; stage?: "ESCALATED" | "VERSION" | "DUE_SOON" | "SANCTION"; dueAt?: string },
  ): Promise<void> {
    const admins = await this.prisma.user.findMany({ where: { role: "ADMIN", deletedAt: null }, select: { id: true } });
    for (const admin of admins) await this.notificationsService.notify(admin.id, type, payload);
  }

  /**
   * Decisione su una segnalazione in esame, da un admin o automatica
   * (`byUserId` null) se il professionista non risponde in tempo.
   */
  async decide(
    issueId: string,
    input: {
      decision: "UPHELD" | "REJECTED";
      note: string;
      byUserId: string | null;
      autoDecision?: JobIssueAutoDecision;
      /** Rimborso scelto dall'admin (§267); le decisioni automatiche rimborsano tutto. */
      refundPercent?: number;
      /** Scelta di chi decide; una decisione automatica non applica mai la conseguenza da sola. */
      applySanction?: boolean;
    },
  ): Promise<{ id: string; status: string; sanction: JobIssueSanction | null }> {
    const issue = await this.prisma.jobIssue.findUnique({ where: { id: issueId }, include: issueInclude });
    if (!issue) throw new NotFoundException("Segnalazione non trovata.");
    const refundPercent = input.decision === "UPHELD" ? jobIssueRefundPercent(issue.type, input.autoDecision ? 100 : input.refundPercent) : null;
    // Update condizionato: una decisione automatica e una dell'admin nello
    // stesso istante non si sovrappongono.
    const claimed = await this.prisma.jobIssue.updateMany({
      where: { id: issueId, status: "OPEN" },
      data: {
        status: input.decision,
        resolutionNote: input.note,
        resolvedAt: new Date(),
        resolvedByUserId: input.byUserId,
        autoDecision: input.autoDecision ?? null,
        refundPercent,
        // La conseguenza la conferma sempre una persona: chi decide lo fa subito,
        // una segnalazione accolta da sola resta in attesa in "Problemi segnalati".
        ...(input.decision === "UPHELD"
          ? input.byUserId
            ? { sanctionReviewedAt: new Date(), sanctionReviewedByUserId: input.byUserId }
            : { sanctionPendingAt: new Date() }
          : {}),
      },
    });
    if (claimed.count === 0) throw new BadRequestException("La segnalazione è già stata decisa.");

    const booking = issue.booking;
    let sanction: JobIssueSanction | null = null;
    if (input.decision === "UPHELD") {
      if (input.byUserId && input.applySanction === true) sanction = await this.applySanction(issue, input.byUserId);
      if (!input.byUserId) await this.notifyIssueAdmins("ADMIN_JOB_ISSUE_TO_REVIEW", { bookingId: booking.id, issueType: issue.type, stage: "SANCTION" });
      await this.requestRefundIfPaidOnline(issueId, booking, refundPercent ?? 100);
    } else {
      // Respinta: il saldo fermato dalla segnalazione riparte (docs/changelog/2026-12-10-tempi-segnalazioni-migliorie.md).
      await this.resumeHeldBalance(booking.id);
    }
    await this.auditLogService.record({
      entityType: "JobIssue",
      entityId: issueId,
      fieldName: "status",
      oldValue: "OPEN",
      newValue: { decision: input.decision, sanction, autoDecision: input.autoDecision ?? null, refundPercent },
      changedByUserId: input.byUserId,
      reason: input.note,
    });

    const online = booking.jobPayment?.paymentMethod === "MANOVIA";
    const payload = {
      bookingId: booking.id,
      guidedRequestId: booking.quote?.guidedRequestId ?? null,
      issueType: issue.type,
      decision: input.decision,
      note: input.note,
      paidOnline: online,
    };
    await this.notificationsService.notify(booking.clientId, "JOB_ISSUE_RESOLVED", {
      ...payload,
      audience: "CLIENT",
      refundPercent,
      text: jobIssueOutcomeText({ type: issue.type, decision: input.decision, note: input.note, audience: "client", paidOnline: online, refundPercent }),
    });
    await this.notificationsService.notify(booking.professionalProfile.userId, "JOB_ISSUE_RESOLVED", {
      ...payload,
      audience: "PROFESSIONAL",
      sanction,
      refundPercent,
      text: jobIssueOutcomeText({ type: issue.type, decision: input.decision, note: input.note, audience: "professional", paidOnline: online, refundPercent }),
    });
    return { id: issueId, status: input.decision, sanction };
  }

  /** Il saldo fermato dalla segnalazione riparte (respinta o risolta in chat). Non blocca mai la chiusura. */
  async resumeHeldBalance(bookingId: string): Promise<void> {
    await this.onlineMoneyService
      .resumeHeldBalanceAfterIssue(bookingId)
      .catch((err) => this.logger.warn(`Saldo non ripartito per ${bookingId}: ${(err as Error).message}`));
  }

  /**
   * Misure progressive (decisione dell'utente): conta le segnalazioni
   * accolte negli ultimi 30 giorni, questa inclusa. 1ª avvertimento, 2ª
   * profilo più in basso per 14 giorni, 3ª niente nuove richieste per 14
   * giorni. Parte solo quando una persona l'ha confermata
   * (docs/changelog/2026-12-23-misure-confermate-da-una-persona.md): può
   * applicarla o no, non sceglierne un'altra. Contano solo le segnalazioni
   * con la conseguenza confermata.
   */
  private async applySanction(
    issue: {
      id: string;
      type: string;
      booking: { id: string; status: string; professionalProfileId: string; professionalProfile: { userId: string }; quote: { guidedRequestId: string } | null };
    },
    byUserId: string,
  ): Promise<JobIssueSanction> {
    const { id: issueId, booking } = issue;
    const { professionalProfileId } = booking;
    // Mancata presentazione e lavoro fatto male abbassano entrambi
    // l'affidabilità nello smistamento (decisione dell'utente).
    await this.professionalMetricsService.recordNoShowConfirmed(professionalProfileId, booking.status === "COMPLETED");
    const since = new Date(Date.now() - JOB_ISSUE_SANCTION_WINDOW_DAYS * DAY_MS);
    const count =
      1 +
      (await this.prisma.jobIssue.count({
        where: { id: { not: issueId }, status: "UPHELD", sanction: { not: null }, resolvedAt: { gte: since }, booking: { professionalProfileId } },
      }));
    const sanction = jobIssueSanctionFor(count);
    const until = new Date(Date.now() + JOB_ISSUE_SANCTION_DAYS * DAY_MS);
    if (sanction === "DEMOTED") {
      await this.prisma.professionalProfile.update({ where: { id: professionalProfileId }, data: { demotedUntil: until } });
    } else if (sanction === "BLOCKED") {
      await this.prisma.professionalProfile.update({ where: { id: professionalProfileId }, data: { requestsBlockedUntil: until } });
    }
    await this.prisma.jobIssue.update({ where: { id: issueId }, data: { sanction } });
    await this.auditLogService.record({
      entityType: "ProfessionalProfile",
      entityId: professionalProfileId,
      fieldName: "jobIssueSanction",
      newValue: { sanction, upheldInLast30Days: count, until: sanction === "WARNING" ? null : until.toISOString() },
      changedByUserId: byUserId,
      reason: `Segnalazione accolta ${issueId}`,
    });
    // Con il lavoro nel payload l'avviso porta proprio a quel lavoro, dove
    // c'è il ricorso (docs/changelog/2026-12-01-avviso-misure-e-ricorso.md).
    await this.notificationsService.notify(booking.professionalProfile.userId, "JOB_ISSUE_SANCTION", {
      bookingId: booking.id,
      guidedRequestId: booking.quote?.guidedRequestId ?? null,
      issueType: issue.type,
      sanction,
      count,
      until: sanction === "WARNING" ? null : until.toISOString(),
    });
    return sanction;
  }

  /**
   * Segnalazione accolta da sola perché il professionista non ha risposto: una
   * persona guarda il caso e decide se applicare la conseguenza prevista.
   * Finché non lo fa, profilo e richieste restano come prima.
   */
  async reviewSanction(adminUserId: string, issueId: string, input: { apply: boolean; note: string }): Promise<{ id: string; sanction: JobIssueSanction | null }> {
    const issue = await this.prisma.jobIssue.findUnique({ where: { id: issueId }, include: issueInclude });
    if (!issue) throw new NotFoundException("Segnalazione non trovata.");
    // Update condizionato: due admin nello stesso istante non la applicano due volte.
    const claimed = await this.prisma.jobIssue.updateMany({
      where: { id: issueId, status: "UPHELD", sanctionPendingAt: { not: null }, sanctionReviewedAt: null },
      data: { sanctionPendingAt: null, sanctionReviewedAt: new Date(), sanctionReviewedByUserId: adminUserId },
    });
    if (claimed.count === 0) throw new BadRequestException("Su questa segnalazione non c'è una conseguenza da confermare.");
    const sanction = input.apply ? await this.applySanction(issue, adminUserId) : null;
    await this.auditLogService.record({
      entityType: "JobIssue",
      entityId: issueId,
      fieldName: "sanctionReview",
      newValue: { applied: input.apply, sanction },
      changedByUserId: adminUserId,
      reason: input.note,
    });
    return { id: issueId, sanction };
  }

  /**
   * Garanzia del pagamento online (decisione dell'utente, §167-§168): se il
   * lavoro è pagato sul sito con Stripe e la segnalazione è accolta, il
   * cliente riceve subito il rimborso del 100, 50 o 20% di quanto pagato
   * (§267). È colpa del professionista: la cifra e i costi del pagamento che
   * Stripe non restituisce sono a suo carico (se i soldi erano già passati a
   * lui, quello che non si riprende dal suo conto si trattiene dai suoi
   * pagamenti successivi). Con un rimborso parziale il resto gli viene
   * sbloccato. Se Stripe non risponde, la richiesta resta alla Finanza in
   * "Rimborsi e contestazioni". Con il pagamento diretto nessun rimborso.
   */
  private async requestRefundIfPaidOnline(
    issueId: string,
    booking: { clientId: string; jobPayment: { id: string; paymentMethod: string; status: string; grossAmountEurCents: number } | null },
    percent: number,
  ): Promise<void> {
    const payment = booking.jobPayment;
    if (!payment || payment.paymentMethod !== "MANOVIA") return;
    const jp = await this.prisma.jobPayment.findUniqueOrThrow({ where: { id: payment.id } });
    // Contestazione in banca aperta: decide la banca (docs/changelog/2026-12-10-tempi-segnalazioni-migliorie.md).
    if (disputeOpen(jp)) {
      await this.auditLogService.record({
        entityType: "JobPayment",
        entityId: jp.id,
        fieldName: "refund",
        newValue: { jobIssueId: issueId, refundPercent: percent, skipped: "BANK_DISPUTE_OPEN" },
        reason: "Segnalazione accolta con una contestazione in banca aperta: nessun rimborso dal sito, decide la banca.",
      });
      return;
    }
    const available = jp.paidEurCents - jp.refundedEurCents;
    const amount = percent >= 100 ? available : Math.round((available * percent) / 100);
    if (amount <= 0) return;
    const reason = `Segnalazione accolta (${issueId}): rimborso garantito del ${percent}% del pagamento online.`;
    try {
      await this.onlineMoneyService.refundOnline(payment.id, percent >= 100 ? "ALL" : amount, reason, null, { professionalFault: true });
      if (percent < 100) await this.onlineMoneyService.releaseIfDue(payment.id).catch(() => false);
      return;
    } catch (err) {
      this.logger.warn(`Rimborso automatico non riuscito per ${issueId}: ${(err as Error).message}`);
    }
    const existing = await this.prisma.refund.findFirst({ where: { jobPaymentId: payment.id, status: { in: ["REQUESTED", "APPROVED"] } } });
    if (existing) return;
    const refund = await this.prisma.refund.create({
      data: {
        jobPaymentId: payment.id,
        amountEurCents: amount,
        reason,
        requestedById: booking.clientId,
      },
    });
    await this.auditLogService.record({
      entityType: "Refund",
      entityId: refund.id,
      newValue: { amountEurCents: amount, jobPaymentId: payment.id, jobIssueId: issueId, refundPercent: percent },
      reason: "Rimborso automatico non riuscito: richiesta passata alla Finanza.",
    });
  }

  /**
   * L'admin chiede altre informazioni al professionista o al cliente: 72 ore
   * per rispondere (al cliente da docs/changelog/2026-12-02-tempi-segnalazioni.md).
   * Il professionista che non risponde perde la segnalazione; il cliente che
   * non risponde no: si decide con quello che c'è.
   */
  async requestInfo(adminUserId: string, issueId: string, text: string, to: "PROFESSIONAL" | "CLIENT" = "PROFESSIONAL"): Promise<{ id: string }> {
    const issue = await this.prisma.jobIssue.findUnique({ where: { id: issueId }, include: issueInclude });
    if (!issue) throw new NotFoundException("Segnalazione non trovata.");
    if (issue.status !== "OPEN") throw new BadRequestException("La segnalazione non è in esame.");
    const now = new Date();
    await this.prisma.jobIssue.update({
      where: { id: issueId },
      data:
        to === "CLIENT"
          ? { clientInfoRequestText: text, clientInfoRequestedAt: now, clientInfoResponse: null, clientInfoPhotoUrls: [], clientInfoRespondedAt: null }
          : { infoRequestText: text, infoRequestedAt: now, infoResponse: null, infoRespondedAt: null },
    });
    await this.auditLogService.record({
      entityType: "JobIssue",
      entityId: issueId,
      fieldName: to === "CLIENT" ? "clientInfoRequest" : "infoRequest",
      newValue: text,
      changedByUserId: adminUserId,
    });
    await this.notificationsService.notify(to === "CLIENT" ? issue.booking.clientId : issue.booking.professionalProfile.userId, "JOB_ISSUE_INFO_REQUESTED", {
      bookingId: issue.booking.id,
      guidedRequestId: issue.booking.quote?.guidedRequestId ?? null,
      audience: to,
      dueAt: jobIssueInfoDueAt(now).toISOString(),
    });
    return { id: issueId };
  }

  /** Il professionista risponde alla richiesta di informazioni. */
  async answerInfo(professionalUserId: string, bookingId: string, response: string): Promise<{ bookingId: string }> {
    const issue = await this.prisma.jobIssue.findUnique({ where: { bookingId }, include: issueInclude });
    if (!issue || issue.booking.professionalProfile.userId !== professionalUserId) throw new ForbiddenException("Questo lavoro non è tuo.");
    if (issue.status !== "OPEN" || !issue.infoRequestedAt) throw new BadRequestException("Non ci sono informazioni da inviare.");
    await this.prisma.jobIssue.update({ where: { id: issue.id }, data: { infoResponse: response, infoRespondedAt: new Date() } });
    return { bookingId };
  }

  /** Il cliente risponde alla richiesta di informazioni del nostro team. */
  async answerClientInfo(clientUserId: string, bookingId: string, response: string, photoUrls: string[] = []): Promise<{ bookingId: string }> {
    const issue = await this.prisma.jobIssue.findUnique({ where: { bookingId }, include: issueInclude });
    if (!issue || issue.booking.clientId !== clientUserId) throw new ForbiddenException("Questo lavoro non è tuo.");
    if (issue.status !== "OPEN" || !issue.clientInfoRequestedAt) throw new BadRequestException("Non ci sono informazioni da inviare.");
    await this.prisma.jobIssue.update({ where: { id: issue.id }, data: { clientInfoResponse: response, clientInfoPhotoUrls: photoUrls, clientInfoRespondedAt: new Date() } });
    return { bookingId };
  }

  /** Ricorso del professionista entro 30 giorni da una decisione accolta. */
  async appeal(professionalUserId: string, bookingId: string, text: string): Promise<{ bookingId: string }> {
    const issue = await this.prisma.jobIssue.findUnique({ where: { bookingId }, include: issueInclude });
    if (!issue || issue.booking.professionalProfile.userId !== professionalUserId) throw new ForbiddenException("Questo lavoro non è tuo.");
    if (!jobIssueCanAppeal(issue, new Date())) {
      throw new BadRequestException("Il ricorso si può presentare una volta sola, entro 30 giorni da una decisione accolta.");
    }
    await this.prisma.jobIssue.update({ where: { id: issue.id }, data: { appealText: text, appealedAt: new Date() } });
    await this.auditLogService.record({ entityType: "JobIssue", entityId: issue.id, fieldName: "appeal", newValue: text, changedByUserId: professionalUserId });
    await this.notifyIssueAdmins("ADMIN_JOB_ISSUE_APPEAL", { bookingId, issueType: issue.type });
    return { bookingId };
  }

  /**
   * Decisione sul ricorso, da un admin diverso da chi ha deciso la
   * segnalazione quando ce n'è più di uno. Accolto: la segnalazione diventa respinta, l'affidabilità
   * torna com'era e la misura presa per questa segnalazione viene tolta.
   */
  async decideAppeal(adminUserId: string, issueId: string, input: { decision: "ACCEPTED" | "REJECTED"; note: string }) {
    const issue = await this.prisma.jobIssue.findUnique({ where: { id: issueId }, include: issueInclude });
    if (!issue) throw new NotFoundException("Segnalazione non trovata.");
    if (!issue.appealedAt || issue.appealDecision) throw new BadRequestException("Nessun ricorso da decidere su questa segnalazione.");
    // Un admin diverso da chi ha deciso; se c'è un solo admin, decide lui
    // (prima il ricorso restava fermo per sempre).
    if (issue.resolvedByUserId && issue.resolvedByUserId === adminUserId) {
      const otherAdmins = await this.prisma.user.count({ where: { role: "ADMIN", deletedAt: null, id: { not: adminUserId } } });
      if (otherAdmins > 0) throw new ForbiddenException("Il ricorso deve essere esaminato da un admin diverso da chi ha deciso la segnalazione.");
    }
    const accepted = input.decision === "ACCEPTED";
    let sanctionNow: { sanction: JobIssueSanction | null; until: Date | null } | null = null;
    await this.prisma.jobIssue.update({
      where: { id: issueId },
      data: {
        appealDecision: input.decision,
        appealNote: input.note,
        appealResolvedAt: new Date(),
        appealResolvedByUserId: adminUserId,
        ...(accepted ? { status: "REJECTED", sanctionPendingAt: null } : {}),
      },
    });
    const booking = issue.booking;
    if (accepted) {
      // L'affidabilità era scesa solo con la conseguenza confermata.
      if (issue.sanction) await this.professionalMetricsService.revertNoShowConfirmed(booking.professionalProfileId);
      sanctionNow = await this.recountSanction(booking.professionalProfileId);
      // Un rimborso non ancora eseguito non parte più; uno già eseguito resta.
      if (booking.jobPayment) {
        await this.prisma.refund.updateMany({ where: { jobPaymentId: booking.jobPayment.id, status: "REQUESTED" }, data: { status: "REJECTED" } });
      }
    }
    await this.auditLogService.record({
      entityType: "JobIssue",
      entityId: issueId,
      fieldName: "appealDecision",
      newValue: input.decision,
      changedByUserId: adminUserId,
      reason: input.note,
    });
    const payload = { bookingId: booking.id, guidedRequestId: booking.quote?.guidedRequestId ?? null, decision: input.decision, note: input.note };
    await this.notificationsService.notify(booking.professionalProfile.userId, "JOB_ISSUE_APPEAL_DECIDED", {
      ...payload,
      audience: "PROFESSIONAL",
      // Cosa resta sul profilo dopo il riconteggio (null = niente).
      ...(sanctionNow && sanctionNow.until ? { sanctionNow: sanctionNow.sanction, sanctionNowUntil: sanctionNow.until.toISOString() } : {}),
    });
    if (accepted) {
      await this.notificationsService.notify(booking.clientId, "JOB_ISSUE_APPEAL_DECIDED", { ...payload, audience: "CLIENT" });
    }
    return { id: issueId, appealDecision: input.decision };
  }

  /**
   * Dopo un ricorso accolto la misura in corso si riconta senza la
   * segnalazione annullata (docs/changelog/2026-12-01-avviso-misure-e-ricorso.md):
   * prima si toglieva solo la misura nata da quella segnalazione, e chi era
   * bloccato per la terza restava bloccato anche se ne era stata annullata
   * una precedente. La scadenza non si allunga mai.
   */
  private async recountSanction(professionalProfileId: string): Promise<{ sanction: JobIssueSanction | null; until: Date | null }> {
    const now = new Date();
    const upheld = await this.prisma.jobIssue.findMany({
      where: { status: "UPHELD", sanction: { not: null }, resolvedAt: { gte: new Date(now.getTime() - (JOB_ISSUE_SANCTION_WINDOW_DAYS + JOB_ISSUE_SANCTION_DAYS) * DAY_MS) }, booking: { professionalProfileId } },
      select: { resolvedAt: true, sanctionReviewedAt: true },
    });
    const result = jobIssueSanctionAfterAppeal(
      upheld.flatMap((i) => (i.resolvedAt ? [i.sanctionReviewedAt ?? i.resolvedAt] : [])),
      now,
    );
    const data =
      result.sanction === "BLOCKED"
        ? { requestsBlockedUntil: result.until }
        : result.sanction === "DEMOTED"
          ? { demotedUntil: result.until, requestsBlockedUntil: null }
          : { demotedUntil: null, requestsBlockedUntil: null };
    await this.prisma.professionalProfile.update({ where: { id: professionalProfileId }, data });
    await this.auditLogService.record({
      entityType: "ProfessionalProfile",
      entityId: professionalProfileId,
      fieldName: "jobIssueSanction",
      newValue: { recountedAfterAppeal: true, sanction: result.sanction, until: result.until?.toISOString() ?? null },
      reason: "Ricorso accolto: misura ricontata",
    });
    return result;
  }

  /**
   * Pulsante del cliente dopo una mancata presentazione accolta (decisione
   * dell'utente): una nuova richiesta uguale all'originale, smistata ad altri
   * professionisti, escluso quello che non si è presentato.
   */
  async redispatch(clientId: string, bookingId: string): Promise<{ guidedRequestId: string }> {
    const issue = await this.prisma.jobIssue.findUnique({
      where: { bookingId },
      include: {
        booking: {
          select: {
            clientId: true,
            professionalProfileId: true,
            quote: { select: { guidedRequest: { include: { category: { select: { slug: true } } } } } },
          },
        },
      },
    });
    if (!issue || issue.booking.clientId !== clientId) throw new ForbiddenException("Questo lavoro non è tuo.");
    if (issue.type !== "NO_SHOW" || issue.status !== "UPHELD") {
      throw new BadRequestException("Puoi inviare la richiesta ad altri solo dopo una mancata presentazione accolta.");
    }
    if (issue.redispatchedGuidedRequestId) throw new ConflictException("Hai già inviato questa richiesta ad altri professionisti.");
    const original = issue.booking.quote?.guidedRequest;
    if (!original) throw new BadRequestException("Questo lavoro non è partito da una richiesta: cercane un altro dalla ricerca.");

    const created = await this.guidedRequestsService.create(
      clientId,
      {
        categorySlug: original.category.slug as never,
        description: original.description,
        photoUrls: original.photoUrls,
        city: original.city || undefined,
        address: original.address ?? undefined,
        recipientName: original.recipientName ?? undefined,
        recipientSurname: original.recipientSurname ?? undefined,
        recipientPhone: original.recipientPhone ?? undefined,
        houseNumber: original.houseNumber ?? undefined,
        addressExtra: original.addressExtra ?? undefined,
        postalCode: original.postalCode ?? undefined,
        province: original.province ?? undefined,
        isUrgent: original.isUrgent,
        timing: original.timing ?? undefined,
        serviceMode: original.serviceMode ?? "HOME",
        forwardIfNoReply: false,
        // Stessa scelta del cliente sulla richiesta di partenza.
        boardAllowed: !original.boardOptOut,
        // Babysitter e Dogsitter: stesso incontro e stessa dichiarazione della richiesta di partenza.
        meetingMode: careMeetingMode(original.meetingMode) ?? undefined,
        petDeclaration: original.petDeclarationAt ? true : undefined,
      },
      { excludeProfileId: issue.booking.professionalProfileId },
    );
    const guidedRequestId = created.guidedRequestId;
    await this.prisma.jobIssue.update({ where: { id: issue.id }, data: { redispatchedGuidedRequestId: guidedRequestId } });
    return { guidedRequestId };
  }

  /**
   * Scadenze automatiche, ogni ora: in chat senza risposta del professionista
   * entro 48 ore la segnalazione passa al nostro team; in esame senza la
   * versione del professionista entro 72 ore (o senza le informazioni
   * richieste entro 72 ore) è accolta automaticamente. Poi i promemoria al
   * professionista prima di queste scadenze.
   */
  @ScheduledJob(CronExpression.EVERY_HOUR)
  async runDeadlines(now: Date = new Date()): Promise<{ escalated: number; decided: number; reminded: number }> {
    let escalated = 0;
    let decided = 0;
    const chats = await this.prisma.jobIssue.findMany({ where: { status: "CHAT" }, include: issueInclude });
    const replies = await this.proChatReplies(
      chats.map((i) => ({
        id: i.id,
        createdAt: i.createdAt,
        professionalRespondedAt: i.professionalRespondedAt,
        refundOfferedAt: i.refundOfferedAt,
        guidedRequestId: i.booking.quote?.guidedRequestId ?? null,
        professionalProfileId: i.booking.professionalProfileId,
      })),
    );
    for (const issue of chats) {
      // Pagamento diretto (§168) o segnalazione dopo il termine: resta tra cliente e professionista, mai al nostro team.
      const assisted = jobIssueAssisted(issue.booking.jobPayment?.paymentMethod, issue.late);
      const reason = jobIssueAutoEscalation({ status: issue.status, createdAt: issue.createdAt, proRepliedAt: replies.get(issue.id) ?? null, assisted }, now);
      if (!reason) continue;
      const moved = await this.prisma.jobIssue.updateMany({
        where: { id: issue.id, status: "CHAT" },
        data: { status: "OPEN", escalatedAt: now, escalationReason: reason },
      });
      if (moved.count === 0) continue;
      escalated += 1;
      const payload = {
        bookingId: issue.booking.id,
        guidedRequestId: issue.booking.quote?.guidedRequestId ?? null,
        issueType: issue.type,
        evidenceDueAt: jobIssueEvidenceDueAt(now).toISOString(),
      };
      await this.notificationsService.notify(issue.booking.professionalProfile.userId, "JOB_ISSUE_AUTO_ESCALATED", { ...payload, audience: "PROFESSIONAL" });
      await this.notificationsService.notify(issue.booking.clientId, "JOB_ISSUE_TEAM_REVIEW", { ...payload, audience: "CLIENT" });
      await this.notifyIssueAdmins("ADMIN_JOB_ISSUE_TO_REVIEW", { bookingId: issue.booking.id, issueType: issue.type, stage: "ESCALATED" });
      if (issue.booking.quote) {
        await this.timelineService.log(
          issue.booking.quote.guidedRequestId,
          issue.booking.professionalProfileId,
          "SYSTEM",
          "Il professionista non ha risposto in chat entro 48 ore: la segnalazione passa al nostro team. Il professionista ha 72 ore per inviare la sua versione.",
        );
      }
    }

    const open = await this.prisma.jobIssue.findMany({
      where: { status: "OPEN" },
      select: {
        id: true,
        status: true,
        createdAt: true,
        escalatedAt: true,
        professionalRespondedAt: true,
        infoRequestedAt: true,
        infoRespondedAt: true,
        clientInfoRequestedAt: true,
        clientInfoRespondedAt: true,
      },
    });
    for (const issue of open) {
      const auto = jobIssueAutoDecision({ ...issue, escalatedAt: issue.escalatedAt ?? issue.createdAt }, now);
      if (!auto) continue;
      try {
        await this.decide(issue.id, { decision: "UPHELD", note: JOB_ISSUE_AUTO_DECISION_NOTE[auto], byUserId: null, autoDecision: auto });
        decided += 1;
      } catch (err) {
        this.logger.warn(`Decisione automatica non applicata su ${issue.id}: ${(err as Error).message}`);
      }
    }
    const reminded = (await this.sendProReminders(now)) + (await this.sendClientNudges(now)) + (await this.sendAdminDueReminders(now));
    return { escalated, decided, reminded };
  }

  /**
   * Promemoria al professionista 24 e 4 ore prima di una scadenza che gli fa
   * perdere la segnalazione (docs/changelog/2026-12-02-tempi-segnalazioni.md):
   * risposta in chat, sua versione, informazioni chieste. Per notifica ed
   * email, mai WhatsApp. `proReminderKey` fa partire ognuno una volta sola,
   * anche con due copie dell'API.
   */
  async sendProReminders(now: Date = new Date()): Promise<number> {
    const issues = await this.prisma.jobIssue.findMany({ where: { status: { in: ["CHAT", "OPEN"] } }, include: issueInclude });
    const chats = issues.filter((i) => i.status === "CHAT");
    const replies = await this.proChatReplies(
      chats.map((i) => ({
        id: i.id,
        createdAt: i.createdAt,
        professionalRespondedAt: i.professionalRespondedAt,
        refundOfferedAt: i.refundOfferedAt,
        guidedRequestId: i.booking.quote?.guidedRequestId ?? null,
        professionalProfileId: i.booking.professionalProfileId,
      })),
    );
    let sent = 0;
    for (const issue of issues) {
      const reminder = jobIssueProReminder(
        {
          ...issue,
          escalatedAt: issue.escalatedAt ?? (issue.status === "OPEN" ? issue.createdAt : null),
          proRepliedAt: issue.status === "CHAT" ? (replies.get(issue.id) ?? null) : issue.professionalRespondedAt,
          assisted: jobIssueAssisted(issue.booking.jobPayment?.paymentMethod, issue.late),
        },
        now,
      );
      if (!reminder) continue;
      const claimed = await this.prisma.jobIssue.updateMany({
        where: { id: issue.id, status: issue.status, OR: [{ proReminderKey: null }, { proReminderKey: { not: reminder.key } }] },
        data: { proReminderKey: reminder.key },
      });
      if (claimed.count === 0) continue;
      sent += 1;
      await this.notificationsService.notify(issue.booking.professionalProfile.userId, "JOB_ISSUE_DEADLINE_REMINDER", {
        bookingId: issue.booking.id,
        guidedRequestId: issue.booking.quote?.guidedRequestId ?? null,
        issueType: issue.type,
        reminderKind: reminder.kind,
        dueAt: reminder.dueAt.toISOString(),
        audience: "PROFESSIONAL",
      });
    }
    return sent;
  }

  /**
   * "Il professionista ti ha risposto: avete risolto?" al cliente, 3 e 7
   * giorni dopo la prima risposta del professionista in chat
   * (docs/changelog/2026-12-10-tempi-segnalazioni-migliorie.md). La chat non
   * scade: è solo un promemoria. Per notifica ed email, mai WhatsApp.
   */
  async sendClientNudges(now: Date = new Date()): Promise<number> {
    const chats = await this.prisma.jobIssue.findMany({ where: { status: "CHAT" }, include: issueInclude });
    const replies = await this.proChatReplies(
      chats.map((i) => ({
        id: i.id,
        createdAt: i.createdAt,
        professionalRespondedAt: i.professionalRespondedAt,
        refundOfferedAt: i.refundOfferedAt,
        guidedRequestId: i.booking.quote?.guidedRequestId ?? null,
        professionalProfileId: i.booking.professionalProfileId,
      })),
    );
    let sent = 0;
    for (const issue of chats) {
      const nudge = jobIssueClientNudge({ status: issue.status, proRepliedAt: replies.get(issue.id) ?? null, clientReminderKey: issue.clientReminderKey }, now);
      if (!nudge) continue;
      const claimed = await this.prisma.jobIssue.updateMany({
        where: { id: issue.id, status: "CHAT", clientReminderKey: issue.clientReminderKey },
        data: { clientReminderKey: nudge.key },
      });
      if (claimed.count === 0) continue;
      sent += 1;
      await this.notificationsService.notify(issue.booking.clientId, "JOB_ISSUE_CLIENT_NUDGE", {
        bookingId: issue.booking.id,
        guidedRequestId: issue.booking.quote?.guidedRequestId ?? null,
        issueType: issue.type,
        days: nudge.days,
        assisted: jobIssueAssisted(issue.booking.jobPayment?.paymentMethod, issue.late),
        audience: "CLIENT",
      });
    }
    return sent;
  }

  /**
   * Avviso agli admin 12 ore prima che scada il tempo per decidere una
   * segnalazione (2 giorni lavorativi) o un ricorso (5 giorni lavorativi),
   * mai di notte (docs/changelog/2026-12-10-tempi-segnalazioni-migliorie.md).
   */
  async sendAdminDueReminders(now: Date = new Date()): Promise<number> {
    const issues = await this.prisma.jobIssue.findMany({
      where: { OR: [{ status: "OPEN" }, { appealedAt: { not: null }, appealDecision: null }] },
      select: {
        id: true,
        type: true,
        bookingId: true,
        status: true,
        createdAt: true,
        escalatedAt: true,
        professionalRespondedAt: true,
        infoRequestedAt: true,
        infoRespondedAt: true,
        clientInfoRequestedAt: true,
        clientInfoRespondedAt: true,
        appealedAt: true,
        appealDecision: true,
        adminReminderKey: true,
      },
    });
    let sent = 0;
    for (const issue of issues) {
      const reminder = jobIssueAdminReminder({ ...issue, escalatedAt: issue.escalatedAt ?? (issue.status === "OPEN" ? issue.createdAt : null) }, now);
      if (!reminder) continue;
      const claimed = await this.prisma.jobIssue.updateMany({
        where: { id: issue.id, adminReminderKey: issue.adminReminderKey },
        data: { adminReminderKey: reminder.key },
      });
      if (claimed.count === 0) continue;
      sent += 1;
      await this.notifyIssueAdmins(reminder.kind === "APPEAL" ? "ADMIN_JOB_ISSUE_APPEAL" : "ADMIN_JOB_ISSUE_TO_REVIEW", {
        bookingId: issue.bookingId,
        issueType: issue.type,
        stage: "DUE_SOON",
        dueAt: reminder.dueAt.toISOString(),
      });
    }
    return sent;
  }
}
