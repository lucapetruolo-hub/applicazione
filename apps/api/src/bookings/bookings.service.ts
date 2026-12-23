import { SubscriptionsService } from "../subscriptions/subscriptions.service";
import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, Logger, NotFoundException, Optional, type OnModuleInit } from "@nestjs/common";
import { Prisma, type PrismaClient } from "@professionisti/database";
import type Stripe from "stripe";
import {
  publicOfficeAddress,
  careMeetingMode,
  emergencyInfoAsked,
  vetInfoAsked,
  type UpdateBookingEmergencyInput,
  balanceChargeWaitsForClient,
  JOB_ISSUE_LABEL,
  balanceAutoChargeAllowed,
  completionDeviation,
  completionDeviationText,
  finalItemsWithAdded,
  clientCanReview,
  BAD_WORK_REPORT_DAYS,
  jobIssueTypesAllowed,
  jobIssueLateAllowed,
  jobIssueRefundDeadline,
  clientCanUpdateReview,
  jobIssueAssisted,
  JOB_ISSUE_LATE_NOTE,
  toJobIssueSummary,
  jobPaidOnline,
  quotePriceTotals,
  formatBookingAddress,
  toJobPaymentSummary,
  type JobPaymentChoice,
  paymentChoiceIsOnline,
  quotePaymentOffer,
  quoteDepositEurCents,
  clientWithholds,
  withholdingPaymentOffer,
  ONLINE_MIN_CHARGE_EUR_CENTS,
  jobIssueCanEscalate,
  jobIssueEvidenceDueAt,
  type JobIssueResponseInput,
  type ReportJobIssueInput,
  PROFESSIONAL_JOB_PROBLEM_REASONS,
  formatEurCents,
  currentStage,
  STAGE_AUTO_CONFIRM_HOURS,
  completionDeclaration,
  appointmentStillAhead,
  wallClockNow,
  wallClockToday,
  jobDayOf,
  jobDaysText,
  jobEndOn,
  formatAppointmentTime,
  PROFESSIONAL_JOB_PROBLEM_REPORT_PREFIX,
  SERIOUS_INCIDENT_REPORT_DAYS,
  SERIOUS_INCIDENT_REPORT_PREFIX,
  SERIOUS_INCIDENT_REVIEW_HOURS,
  seriousIncidentHoldUntil,
  seriousIncidentLabel,
  seriousIncidentReportable,
  type ReportSeriousIncidentInput,
  type ReportProfessionalJobProblemInput,
  notificationJobLabel,
  CLIENT_ACCOUNT_CLOSED_NOTE,
  type CancelBookingByProfessionalInput, type ClientConfirmCompleteInput, type CompleteBookingInput, type InterruptRequestInput, type SkipDayRequestInput, type DayDoneInput, type BookingExtraItemInput, MAX_PENDING_EXTRA_ITEMS, quotedWithAcceptedExtras, addWorkDays, MAX_JOB_SPAN_DAYS, jobSpanDays, formatAppointmentDate,
  cancellationNoticeLabel,
  cancellationPhase,
  cancellationTerms,
  cancellationTermsText,
  isLateCancellation,
  quotePaymentSplit,
  DEFAULT_CANCELLATION_NOTICE_HOURS,
  type ClientInvoiceRequestInput,
  formatServicePriceRange,
  quotePriceTaxNote,
  professionalChargesVat,
  quotePaymentSplitLine,
  TRADER_STATUS_COPY,
  publicTraderStatusOf,
  professionalKindOf,
  arrivalWindowText,
  buildAcceptedTerms,
  cancellationTermsChangedMessage,
  CANCELLATION_TERMS_CHANGED_CODE,
  depositKeptOnLateCancel,
  type AcceptableCancellationPhase,
  type AcceptedTerms,
  acceptedPaymentForPro,
  chatContactKind,
  cancelNoteContactMessage, QUOTE_ACCEPTED_EVENT_START, courtesyAmountChanged, courtesyTotalEurCents, multiDayDates, onTheWaySentToday, clientBookingToDos, type ClientToDo, type ClientToDoRequest, jobIssuePhotoRequired, JOB_ISSUE_PHOTO_MISSING, isCareCategory, CARE_NO_ARRIVAL_ERROR,
  withdrawalUntilFor,
  canWithdraw,
  withdrawalRefundBy,
  needsEarlyStartRequest,
  EARLY_START_REQUIRED_MESSAGE,
  EXTRA_ITEM_EARLY_START_REQUIRED_MESSAGE,
  type QuoteSellerContacts,
  withdrawalEnd,
  offerCancellationMoney,
} from "@professionisti/shared";
import { PRISMA } from "../prisma/prisma.module";
import { serializeExtraItem, serializeJobStage } from "./extra-items";
import { BOOKING_CALENDAR_INCLUDE, bookingCalendar } from "../email/booking-calendar";
import { readBookingIcsToken } from "./booking-ics-token";
import { cancellationNoticeFor, hasOtherJob, isOtherJobViolation, lockGuidedRequest } from "./one-job-per-request";
import { NotificationsService } from "../notifications/notifications.service";
import { ProfessionalMetricsService } from "../professional-metrics/professional-metrics.service";
import { TimelineService } from "../timeline/timeline.service";
import { JobPaymentsService } from "../job-payments/job-payments.service";
import { onlinePaymentsEnabled } from "../job-payments/online-payments-enabled";
import { jobStagesEnabled } from "../job-payments/job-stages-enabled";
import { stripeVerified } from "../professional-fiscal/public-visibility";
import { JobIssueOutcomeService } from "../job-issues/job-issue-outcome.service";
import { PROFESSIONAL_BUSY_MESSAGE, capacityAt, countOverlapping, loadCommitments, lockProfessionalAgenda } from "../agenda/commitments";
import { AuthService } from "../auth/auth.service";
import { ClientInvoiceRequestsService } from "../client-invoice-requests/client-invoice-requests.service";
import { bookingDateChange, proposedByProfessionalFirst } from "../quotes/booked-date-change";
import { quoteExecutor } from "../guided-requests/guided-requests.service";
import { RecurringJobsService, recurringVisitInfo } from "./recurring-jobs.service";
import { formatSlotForTimeline } from "../common/format-date.util";
import { slotCapacity } from "../common/availability.util";
import { arrivalTimeProblem } from "../quotes/arrival-time";

/** Il cliente ha già un lavoro per questa richiesta (docs/CHANGELOG.md §346). */
const WITHDRAW_NOT_POSSIBLE = "Non puoi più recedere da questo lavoro: i 14 giorni sono passati o il lavoro è già finito.";
const WITHDRAWN_ALREADY = "Hai già receduto da questo lavoro: aspetta che il professionista scriva quanto vale la parte fatta.";
/** Dopo il ripensamento si paga solo la parte fatta (art. 57 c. 3): mai più del preventivo, mai voci nuove. */
const WITHDRAWN_ABOVE_QUOTE = "Il cliente ci ha ripensato: puoi chiedere solo la parte già fatta, mai più del preventivo e senza voci nuove.";
const CLIENT_CANCEL_TOO_LATE = "L'appuntamento è già cominciato e non si può più annullare. Se qualcosa non va, usa \"C'è un problema\".";
const OTHER_JOB_MESSAGE = "Hai già accettato un altro preventivo per questa richiesta. Per cambiare professionista annulla prima l'appuntamento.";

type AcceptableQuote = Awaited<ReturnType<BookingsService["loadAcceptableQuote"]>>;

/** Cosa leggeva il cliente premendo "Accetta" (docs/changelog/2026-11-13-annullare-pagina-aperta.md). */
type SeenCancellationTerms = { phase?: AcceptableCancellationPhase; at?: string; earlyStart?: boolean };

/** Lo stesso, tornato con l'acconto pagato: Stripe ripete i metadati della pagina di pagamento. */
function seenFromMetadata(metadata: Stripe.Metadata | null | undefined): SeenCancellationTerms {
  const phase = metadata?.seenCancellationPhase;
  const at = metadata?.seenTermsAt;
  return {
    phase: phase === "free" || phase === "late" || phase === "started" ? phase : undefined,
    at: at && !Number.isNaN(Date.parse(at)) ? at : undefined,
    earlyStart: metadata?.earlyStartRequested === "yes",
  };
}

/**
 * "Per annullare" nell'email "Appuntamento prenotato": le stesse frasi della
 * scheda, da una sola fonte (`cancellationTerms`, docs/changelog/2026-11-13-annullare-una-fonte.md),
 * per ogni momento (prima del preavviso, dentro, fascia iniziata) e ogni
 * pagamento. Parole decise da Luca l'11/11 (docs/changelog/2026-11-11-rosso-solo-errori.md).
 */
export function lateCancelDepositNotice(
  keepsDeposit: boolean,
  split: { nowEurCents: number; restMaxEurCents: number } | null,
  scheduledAt: Date,
  cancellationNoticeHours: number | null,
  now: Date = new Date(),
  scheduledEndAt: Date | null = null,
  withdrawalUntil: Date | null = null,
  terms: { priceMinEurCents: number; depositPercent: number } = { priceMinEurCents: 0, depositPercent: 0 },
): string | null {
  const paidOnline = !!split && split.nowEurCents > 0;
  return cancellationTermsText(
    cancellationTerms({
      phase: cancellationPhase(scheduledAt, scheduledEndAt, cancellationNoticeHours, now, withdrawalUntil),
      start: scheduledAt,
      hours: cancellationNoticeHours,
      money: offerCancellationMoney({ online: paidOnline, keepsDeposit, nowEurCents: split?.nowEurCents, full: split?.restMaxEurCents === 0, ...terms }),
      withdrawalUntil,
      now,
      stage: "booked",
      audience: "client",
    }),
  );
}

/** Fine del ripensamento di 14 giorni accettando questo preventivo adesso, o null se non c'è (docs/changelog/2026-12-23-ripensamento-14-giorni-soldi.md). */
function quoteWithdrawalUntil(quote: AcceptableQuote, now: Date): Date | null {
  return withdrawalUntilFor(
    {
      traderStatus: publicTraderStatusOf(quote.professionalProfile.fiscalProfile?.entityType, quote.professionalProfile.businessName),
      categorySlug: quote.guidedRequest.category.slug,
      description: quote.guidedRequest.description,
    },
    now,
  );
}

/** Nota per il cliente sui lavori annullati perché il professionista ha chiuso l'account (docs/CHANGELOG.md §348). */
export const ACCOUNT_CLOSED_NOTE = "Il professionista ha chiuso il suo account.";

/** L'appuntamento è in un giorno dopo oggi (ora italiana). */
function startsAfterToday(scheduledAt: Date, now: Date = new Date()): boolean {
  return scheduledAt.toISOString().slice(0, 10) > wallClockNow(now).toISOString().slice(0, 10);
}

/**
 * Lavoro su più giorni chiuso prima dell'ultimo giorno
 * (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md): i giorni dopo
 * oggi non servono più. `null` se oggi è l'ultimo giorno o il lavoro dura un giorno.
 */
export function laterJobDays(scheduledAt: Date, scheduledEndAt: Date | null, now: Date = new Date(), skippedDays?: readonly string[] | null): { today: string; days: string[] } | null {
  const today = wallClockNow(now).toISOString().slice(0, 10);
  const day = jobDayOf(scheduledAt, scheduledEndAt, today, skippedDays);
  return day && !day.isLast ? { today, days: day.daysAfter } : null;
}

export const INTERRUPT_ONLY_STARTED = "Si può interrompere solo un lavoro di più giorni già cominciato.";

export const CANCEL_WITH_OPEN_ISSUE =
  "Il cliente ha segnalato un problema su questo lavoro: rispondi nella chat della segnalazione. Finché è aperta il lavoro non si annulla.";

export const CANCEL_STARTED_MULTI_DAY =
  "Il lavoro è già cominciato da qualche giorno: premi \"Interrompi il lavoro\" e scrivi quanto vale il lavoro fatto finora.";

/** Giorno del lavoro su più giorni dopo il primo (ora italiana): non si annulla più, si interrompe. */
export function pastFirstJobDay(scheduledAt: Date, scheduledEndAt: Date | null, now: Date = new Date(), skippedDays?: readonly string[] | null): boolean {
  const day = jobDayOf(scheduledAt, scheduledEndAt, wallClockNow(now).toISOString().slice(0, 10), skippedDays);
  return day !== null && day.day > 1;
}

export const EARLY_COMPLETION_NEEDS_CLIENT =
  "Il lavoro è fissato per un altro giorno: prima chiedi al cliente di confermare che è finito, poi lo chiudi con l'importo.";

/**
 * Date di un lavoro chiuso prima del giorno fissato
 * (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md), in orario
 * "di parete" italiano come scheduledAt. `doneAt` è quando il professionista
 * ha detto che era finito (earlyCompletionAskedAt), non quando lo chiude.
 *
 * Il lavoro resta nelle sue ore di sempre, nel giorno in cui è stato fatto:
 * - già finito a quell'ora: stesse ore di quel giorno (07:30–16:30);
 * - cominciato all'ora solita e finito prima: dall'ora solita a `doneAt`;
 * - detto prima dell'ora solita (per esempio alle 6): fatto il giorno prima,
 *   nelle ore solite.
 * Prima finiva a `doneAt` e durava quanto prima: un lavoro di 9 ore chiuso
 * alle 10:13 diventava "01:13–10:13", di notte, sovrapposto agli altri lavori
 * del giorno in Agenda e nel Giro (giro delle novità del 17/12/2026).
 */
export function earlyCompletionDates(scheduledAt: Date, scheduledEndAt: Date | null, doneAt: Date = new Date()): { scheduledAt: Date; scheduledEndAt: Date | null } {
  const MINUTE = 60_000;
  const DAY = 24 * 60 * MINUTE;
  const end = new Date(Math.floor(wallClockNow(doneAt).getTime() / MINUTE) * MINUTE);
  // Ore di un giorno di lavoro: per un lavoro su più giorni quelle di ogni giorno.
  const total = scheduledEndAt ? Math.max(0, scheduledEndAt.getTime() - scheduledAt.getTime()) : 0;
  const daily = total > DAY ? total % DAY : total;
  const lengthMs = Math.min(daily, 12 * 60 * MINUTE);
  const startTime = scheduledAt.toISOString().slice(11, 16);
  const startOn = (day: Date) => new Date(`${day.toISOString().slice(0, 10)}T${startTime}:00.000Z`);
  const withEnd = (start: Date, finish: Date) => ({ scheduledAt: start, scheduledEndAt: scheduledEndAt ? finish : null });
  const today = startOn(end);
  if (today.getTime() + lengthMs <= end.getTime()) return withEnd(today, new Date(today.getTime() + lengthMs));
  if (today.getTime() <= end.getTime()) return withEnd(today, end);
  const yesterday = new Date(today.getTime() - DAY);
  return withEnd(yesterday, new Date(yesterday.getTime() + lengthMs));
}

@Injectable()
export class BookingsService implements OnModuleInit {
  private readonly logger = new Logger(BookingsService.name);

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly notificationsService: NotificationsService,
    private readonly professionalMetricsService: ProfessionalMetricsService,
    private readonly timelineService: TimelineService,
    private readonly jobPaymentsService: JobPaymentsService,
    private readonly subscriptionsService: SubscriptionsService,
    private readonly jobIssueOutcomeService: JobIssueOutcomeService,
    // Facoltativo solo per i test che costruiscono il servizio a mano.
    @Optional() private readonly authService?: AuthService,
    @Optional() private readonly clientInvoiceRequestsService?: ClientInvoiceRequestsService,
    @Optional() private readonly recurringJobsService?: RecurringJobsService,
  ) {}

  onModuleInit(): void {
    this.authService?.onProfessionalAccountClosed(async (professionalProfileId, userId) => {
      await this.cancelFutureJobsOfClosedAccount(professionalProfileId, userId);
    });
    this.authService?.onClientAccountClosed(async (clientId) => {
      await this.cancelFutureJobsOfClosedClient(clientId);
      await this.closeIssueChatsOfClosedClient(clientId);
    });
    // I promemoria al cliente partono solo se "Tocca a te" chiede ancora la stessa cosa
    // (docs/changelog/2026-12-02-email-e-tocca-a-te.md).
    this.notificationsService.useClientToDos((clientId, bookingId, now) => this.clientToDosOfBooking(clientId, bookingId, now));
  }

  /** Le voci di "Tocca a te" di un lavoro, con lo stesso calcolo e gli stessi dati della pagina. */
  async clientToDosOfBooking(clientId: string, bookingId: string, now: Date = new Date()): Promise<ClientToDo[]> {
    const rows = await this.listForClient(clientId, bookingId);
    const booking = rows.find((row) => row.id === bookingId);
    if (!booking) return [];
    const request: ClientToDoRequest = { id: booking.guidedRequestId ?? booking.id, categoryLabel: booking.categoryLabel ?? "", status: "MATCHED", myState: { archivedAt: null }, quotes: [] };
    return clientBookingToDos(request, booking, now);
  }

  /**
   * Il cliente chiude l'account (collaudo B-01): come per il professionista
   * (§348) gli appuntamenti non ancora cominciati si annullano, con le
   * stesse regole di "Annulla appuntamento" (preavviso e acconto), e il
   * professionista riceve l'avviso. Prima il lavoro restava confermato, con
   * l'indirizzo, e il professionista rischiava di andarci.
   */
  async cancelFutureJobsOfClosedClient(clientId: string): Promise<number> {
    // Lavori ricorrenti: niente più visite (le prossime si tolgono senza un avviso ciascuna).
    await this.recurringJobsService?.stopAllFor({ clientId });
    const jobs = await this.prisma.booking.findMany({
      where: { clientId, status: { in: ["PENDING", "CONFIRMED"] }, scheduledAt: { gt: wallClockNow() } },
      select: { id: true },
    });
    for (const job of jobs) {
      await this.cancelForClient(clientId, job.id, { accountClosed: true }).catch((err: unknown) =>
        this.logger.error(`Lavoro ${job.id} del cliente che ha chiuso l'account non annullato: ${(err as Error).message}`),
      );
    }
    return jobs.length;
  }

  /**
   * Il cliente chiude l'account con una segnalazione ancora in chat
   * (docs/changelog/2026-12-10-tempi-segnalazioni-migliorie.md): prima la chat
   * restava aperta per sempre, perché nessuno poteva più premere "Abbiamo
   * risolto" o "Non abbiamo risolto". Pagata sul sito passa subito al nostro
   * team (il professionista ha le solite ore per la sua versione); con il
   * pagamento diretto si chiude tra le parti, come "Non abbiamo risolto".
   */
  async closeIssueChatsOfClosedClient(clientId: string): Promise<number> {
    const issues = await this.prisma.jobIssue.findMany({
      where: { status: "CHAT", booking: { clientId } },
      include: {
        booking: {
          select: { id: true, professionalProfileId: true, professionalProfile: { select: { userId: true } }, quote: { select: { guidedRequestId: true } }, jobPayment: { select: { paymentMethod: true } } },
        },
      },
    });
    const now = new Date();
    for (const issue of issues) {
      const booking = issue.booking;
      const assisted = jobIssueAssisted(booking.jobPayment?.paymentMethod, issue.late);
      const moved = await this.prisma.jobIssue.updateMany({
        where: { id: issue.id, status: "CHAT" },
        data: assisted ? { status: "OPEN", escalatedAt: now, escalationReason: "CLIENT_ACCOUNT_CLOSED" } : { status: "UNRESOLVED", resolvedAt: now },
      });
      if (moved.count === 0) continue;
      if (assisted) {
        await this.notificationsService.notify(booking.professionalProfile.userId, "JOB_ISSUE_ESCALATED", {
          bookingId: booking.id,
          issueType: issue.type,
          guidedRequestId: booking.quote?.guidedRequestId,
          audience: "PROFESSIONAL",
          evidenceDueAt: jobIssueEvidenceDueAt(now).toISOString(),
          accountClosed: true,
        });
        await this.jobIssueOutcomeService.notifyIssueAdmins("ADMIN_JOB_ISSUE_TO_REVIEW", { bookingId: booking.id, issueType: issue.type, stage: "ESCALATED" });
      }
      if (booking.quote) {
        await this.timelineService.log(
          booking.quote.guidedRequestId,
          booking.professionalProfileId,
          "SYSTEM",
          assisted
            ? "Il cliente ha chiuso l'account: la segnalazione passa al nostro team. Il professionista ha 72 ore per inviare la sua versione."
            : "Il cliente ha chiuso l'account: la segnalazione si chiude.",
        );
      }
    }
    return issues.length;
  }

  /**
   * Il professionista chiude l'account (docs/CHANGELOG.md §348): i lavori non
   * ancora cominciati si annullano subito, l'acconto torna al cliente e il
   * cliente riceve l'avviso. Prima restavano confermati e il cliente vedeva
   * solo "Questo appuntamento non si farà".
   */
  async cancelFutureJobsOfClosedAccount(professionalProfileId: string, professionalUserId: string): Promise<number> {
    await this.recurringJobsService?.stopAllFor({ professionalProfileId });
    const jobs = await this.prisma.booking.findMany({
      where: { professionalProfileId, status: { in: ["PENDING", "CONFIRMED"] }, scheduledAt: { gt: wallClockNow() } },
      include: { quote: { select: { guidedRequestId: true } } },
    });
    for (const job of jobs) {
      await this.prisma.booking.update({
        where: { id: job.id },
        data: { status: "CANCELED", canceledBy: "PROFESSIONAL", canceledAt: new Date(), cancellationNote: ACCOUNT_CLOSED_NOTE },
      });
      const onlineRefundEurCents = (await this.jobPaymentsService.refundOnCancel(job.id, professionalUserId)) || 0;
      await this.notificationsService.notify(job.clientId, "BOOKING_CANCELED_BY_PROFESSIONAL", {
        bookingId: job.id,
        cancellationNote: ACCOUNT_CLOSED_NOTE,
        accountClosed: true,
        ...(onlineRefundEurCents > 0 ? { onlineRefundEurCents } : {}),
        guidedRequestId: job.quote?.guidedRequestId,
      });
      if (job.quote) {
        await this.timelineService.log(job.quote.guidedRequestId, professionalProfileId, "PROFESSIONAL", "Il professionista ha chiuso l'account: l'appuntamento è annullato.");
      }
    }
    return jobs.length;
  }

  /**
   * Il cliente accetta un preventivo: crea la prenotazione, chiude la
   * richiesta e copia sulla prenotazione l'indirizzo di lavoro strutturato
   * già raccolto sulla GuidedRequest fin dall'invio della richiesta
   * (richiesta esplicita dell'utente: "voglio che li inserisca subito
   * appena [invia] un preventivo... ma verranno visualizzati al
   * professionista... solo quando si è conclusa la trattativa" — prima
   * questi campi arrivavano da un input separato raccolto solo qui, in una
   * schermata dedicata all'accettazione).
   */
  async createFromQuote(
    clientId: string,
    quoteId: string,
    paymentMethod: JobPaymentChoice = "DIRECT",
    invoiceRequest?: ClientInvoiceRequestInput,
    seen: SeenCancellationTerms = {},
  ): Promise<{ bookingId: string | null; paymentMethod: JobPaymentChoice; checkoutUrl: string | null }> {
    const quote = await this.loadAcceptableQuote(clientId, quoteId, paymentMethod, invoiceRequest ?? null);
    // Data del preventivo già passata (docs/changelog/2026-11-11-fascia-in-corso.md):
    // prima nasceva un appuntamento nel passato. Una fascia in corso va ancora
    // bene finché non è finita, come in tutto il sito. Solo
    // qui, quando il cliente preme "Accetta": ad acconto già pagato il lavoro
    // nasce comunque.
    if (!appointmentStillAhead(quote.estimatedStartDate, quote.estimatedEndDate)) {
      throw new BadRequestException("La data di questo preventivo è già passata: proponi al professionista un'altra data.");
    }
    if (paymentChoiceIsOnline(paymentMethod) && !onlinePaymentsEnabled()) {
      throw new BadRequestException("Il pagamento online non è ancora disponibile: scegli il pagamento diretto al professionista.");
    }
    // Controllo sul server di cosa ha letto il cliente
    // (docs/changelog/2026-11-13-annullare-pagina-aperta.md): se tra la
    // lettura e "Accetta" il preavviso è iniziato (o l'appuntamento), si
    // chiede di rileggere invece di far nascere un lavoro con regole diverse.
    if (seen.phase) {
      const hours = quote.cancellationNoticeHours ?? (await cancellationNoticeFor(this.prisma, quote.professionalProfileId));
      const now = new Date();
      const changed = cancellationTermsChangedMessage(seen.phase, cancellationPhase(quote.estimatedStartDate, quote.estimatedEndDate, hours, now, quoteWithdrawalUntil(quote, now)));
      if (changed) throw new ConflictException({ statusCode: 409, message: changed, code: CANCELLATION_TERMS_CHANGED_CODE });
    }
    // Lavoro dentro i 14 giorni: serve la richiesta espressa del cliente
    // (docs/changelog/2026-12-23-ripensamento-14-giorni-accettazione.md).
    if (!seen.earlyStart && needsEarlyStartRequest(quote.estimatedStartDate, quoteWithdrawalUntil(quote, new Date()))) {
      throw new BadRequestException(EARLY_START_REQUIRED_MESSAGE);
    }
    // Fattura chiesta al professionista (docs/CHANGELOG.md §378): salvata ora,
    // anche prima dell'acconto online, e letta quando nasce il lavoro.
    await this.clientInvoiceRequestsService?.saveAtAcceptance(clientId, quote.id, invoiceRequest);
    // Con l'acconto online il lavoro si conferma solo a pagamento riuscito
    // (decisione dell'utente, docs/CHANGELOG.md §240): fino ad allora il
    // preventivo resta in attesa e i contatti del cliente restano nascosti
    // (CLAUDE.md §5 punto 9). La prenotazione la crea `confirmQuoteDeposit`.
    if (paymentChoiceIsOnline(paymentMethod)) {
      // Solo un professionista verificato su Stripe può ricevere l'acconto (§241).
      const fiscal = await this.prisma.professionalFiscalProfile.findUnique({
        where: { professionalProfileId: quote.professionalProfileId },
        select: { stripePayoutsEnabled: true },
      });
      if (!stripeVerified(fiscal)) {
        throw new BadRequestException("Questo professionista non può ancora ricevere pagamenti online: scegli il pagamento diretto.");
      }
      // Acconto sotto il minimo di Stripe (collaudo I-01): il pagamento non partirebbe davvero.
      if (this.quoteDepositEurCents(quote) < ONLINE_MIN_CHARGE_EUR_CENTS) {
        throw new BadRequestException("L'acconto di questo preventivo è troppo basso per pagarlo con la carta: scegli il pagamento diretto.");
      }
      // Prima di far pagare l'acconto: niente pagamento per un'ora già occupata (§310).
      await this.assertProfessionalFree(this.prisma, quote);
      const { url } = await this.jobPaymentsService.createQuoteDepositCheckout({
        clientUserId: clientId,
        quoteId: quote.id,
        guidedRequestId: quote.guidedRequestId,
        paymentMethod,
        amountEurCents: this.quoteDepositEurCents(quote),
        businessName: quote.professionalProfile.businessName,
        professionalProfileId: quote.professionalProfileId,
        recurring: !!quote.repeatEvery,
        withStages: paymentMethod === "ONLINE" && jobStagesEnabled() && (quote.stagePercents ?? []).length > 0,
        // Cosa ha letto il cliente, per salvarlo sul lavoro a pagamento riuscito.
        seenCancellationPhase: seen.phase,
        seenTermsAt: seen.at,
        earlyStartRequested: seen.earlyStart,
      });
      if (!url) throw new BadRequestException("Il pagamento online non è partito: riprova tra poco.");
      return { bookingId: null, paymentMethod, checkoutUrl: url };
    }
    const bookingId = await this.confirmAcceptedQuote(quote, clientId, paymentMethod, seen);
    return { bookingId, paymentMethod, checkoutUrl: null };
  }

  /**
   * Nome, partita IVA, sede, telefono ed email di chi esegue il lavoro, chiesti
   * dalla legge prima di accettare (art. 49 c. 1 lett. b-c): solo per il cliente
   * di quel preventivo, solo se si può ancora accettare e solo quando apre la
   * finestra "Accetta il preventivo" (Luca, 23/12/2026, scelta 2;
   * docs/changelog/2026-12-23-ripensamento-14-giorni-accettazione.md). `null` per chi lavora da privato.
   */
  async sellerContacts(clientId: string, quoteId: string): Promise<{ seller: QuoteSellerContacts | null }> {
    const quote = await this.prisma.quote.findUnique({
      where: { id: quoteId },
      select: { status: true, professionalProfileId: true, booking: { select: { id: true } }, guidedRequest: { select: { clientId: true, closedReason: true } } },
    });
    if (!quote || quote.guidedRequest.clientId !== clientId) throw new NotFoundException("Preventivo non trovato.");
    if (quote.booking || !["SENT", "MODIFICATION_REQUESTED"].includes(quote.status) || quote.guidedRequest.closedReason) {
      throw new ForbiddenException("Questo preventivo non è più disponibile.");
    }
    return { seller: await this.loadSellerContacts(quote.professionalProfileId) };
  }

  private async loadSellerContacts(professionalProfileId: string): Promise<QuoteSellerContacts | null> {
    const profile = await this.prisma.professionalProfile.findUnique({
      where: { id: professionalProfileId },
      select: {
        businessName: true,
        address: true,
        publicOffice: true,
        user: { select: { email: true, phone: true } },
        fiscalProfile: {
          select: {
            entityType: true, businessName: true, fiscalFirstName: true, fiscalLastName: true, vatNumber: true, chargesVat: true,
            registeredStreet: true, registeredHouseNumber: true, registeredPostalCode: true, registeredCity: true, registeredProvince: true,
          },
        },
      },
    });
    const fiscal = profile?.fiscalProfile;
    if (!profile || publicTraderStatusOf(fiscal?.entityType, profile.businessName) !== "TRADER") return null;
    const executor = quoteExecutor(fiscal ?? null);
    const street = [fiscal?.registeredStreet, fiscal?.registeredHouseNumber].filter(Boolean).join(" ");
    const town = [fiscal?.registeredPostalCode, fiscal?.registeredCity, fiscal?.registeredProvince ? `(${fiscal.registeredProvince})` : null].filter(Boolean).join(" ");
    // Una ditta individuale qui ha scritto la sua residenza (DAC7), non la sede:
    // l'indirizzo di casa non si mostra. Si vede la sede aperta al pubblico, se c'è, o la città.
    const isCompany = fiscal?.entityType === "BUSINESS";
    const office = publicOfficeAddress(profile);
    const address = isCompany ? [street, town].filter(Boolean).join(", ") || null : (office ?? executor?.seat ?? null);
    return {
      name: executor?.name ?? profile.businessName,
      vatNumber: executor?.vatNumber ?? fiscal?.vatNumber ?? null,
      address,
      phone: profile.user.phone,
      email: profile.user.email,
    };
  }

  private quoteDepositEurCents(quote: AcceptableQuote): number {
    return quoteDepositEurCents(quotePriceTotals(quote.items), quotePaymentOffer(quote).depositPercent);
  }

  /** Il preventivo esiste, è del cliente, si può ancora accettare e offre il modo di pagamento scelto. */
  private async loadAcceptableQuote(
    clientId: string,
    quoteId: string,
    paymentMethod: JobPaymentChoice,
    /** Fattura chiesta in questo momento (accettando): conta questa, non quella salvata. */
    invoiceRequestNow?: ClientInvoiceRequestInput | null,
  ) {
    const loaded = await this.prisma.quote.findUnique({
      where: { id: quoteId },
      include: {
        guidedRequest: { include: { client: { select: { name: true, surname: true, phone: true } }, category: { select: { label: true, slug: true } } } },
        booking: true,
        professionalProfile: { include: { fiscalProfile: { select: { entityType: true } } } },
        items: { orderBy: { position: "asc" } },
        invoiceRequest: { select: { kind: true, withholdingAgent: true } },
      },
    });
    // Cliente azienda che trattiene la ritenuta (docs/changelog/2026-11-26-ritenuta-cliente-azienda.md):
    // online al massimo l'80% e saldo di persona. Il preventivo resta quello del
    // professionista; cambia solo l'offerta letta da qui in poi (acconto, lavoro, testi).
    const request = invoiceRequestNow !== undefined ? invoiceRequestNow : loaded?.invoiceRequest;
    const quote =
      loaded && clientWithholds(loaded.professionalProfile.fiscalProfile?.entityType === "PRIVATE_INDIVIDUAL", request)
        ? { ...loaded, ...withholdingPaymentOffer(quotePaymentOffer(loaded)) }
        : loaded;
    if (!quote) {
      throw new NotFoundException("Preventivo non trovato.");
    }
    if (quote.guidedRequest.clientId !== clientId) {
      throw new ForbiddenException("Questo preventivo non è associato a una tua richiesta.");
    }
    if (quote.booking) {
      throw new ForbiddenException("Questo preventivo è già stato accettato.");
    }
    // Bug reale scoperto in verifica: mancava un controllo sullo stato del
    // preventivo — un preventivo REJECTED (rifiutato dallo stesso cliente)
    // o WITHDRAWN (ritirato dal professionista) restava comunque
    // accettabile, perché l'unica guardia era "non ha già una booking".
    if (quote.status === "REJECTED" || quote.status === "WITHDRAWN") {
      throw new ForbiddenException("Questo preventivo non è più disponibile.");
    }
    // Richiesta eliminata dal cliente (§343): i suoi preventivi non si accettano più.
    if (quote.guidedRequest.closedReason === "CANCELED_BY_CLIENT") {
      throw new ForbiddenException("Hai eliminato questa richiesta: il preventivo non è più disponibile.");
    }
    // Un solo lavoro per richiesta (docs/CHANGELOG.md §346): accettato un
    // preventivo, gli altri della stessa richiesta non si accettano più. Prima
    // il controllo c'era solo per l'acconto online e con il pagamento diretto
    // nasceva un secondo lavoro.
    await this.assertNoOtherJob(this.prisma, quote.guidedRequestId);
    // Il cliente sceglie solo tra i modi offerti dal professionista nel preventivo (docs/CHANGELOG.md §237).
    const offer = quotePaymentOffer(quote);
    if (!offer.paymentOptions.includes(paymentMethod)) {
      throw new BadRequestException("Il professionista non ha offerto questo modo di pagamento: scegline uno tra quelli del preventivo.");
    }

    return quote;
  }

  /** La richiesta non ha già un lavoro non annullato (un preventivo accettato), escluso `exceptBookingId`. */
  private async assertNoOtherJob(db: PrismaClient | Prisma.TransactionClient, guidedRequestId: string, exceptBookingId?: string): Promise<void> {
    if (await hasOtherJob(db, guidedRequestId, exceptBookingId)) throw new ConflictException(OTHER_JOB_MESSAGE);
  }

  /**
   * Webhook Stripe dell'acconto pagato accettando il preventivo (§240):
   * crea il lavoro e registra l'acconto. Se nel frattempo il preventivo è
   * cambiato, è stato ritirato o il cliente ha già scelto un altro
   * professionista, l'acconto torna tutto al cliente. Idempotente sul
   * payment intent: Stripe può mandare lo stesso evento più volte.
   */
  async confirmQuoteDeposit(session: Stripe.Checkout.Session): Promise<void> {
    const { quoteId, clientUserId } = session.metadata ?? {};
    const paymentMethod = session.metadata?.paymentMethod as JobPaymentChoice | undefined;
    const paymentIntentId = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
    if (!quoteId || !clientUserId || !paymentMethod || !paymentIntentId) return;

    const existing = await this.prisma.booking.findUnique({ where: { quoteId }, include: { jobPayment: true } });
    if (existing?.jobPayment?.stripePaymentIntentId === paymentIntentId) return;
    // Lavoro creato da un tentativo precedente interrotto prima di registrare
    // l'acconto, oppure acconto pagato una seconda volta da un'altra scheda
    // (collaudo I-02): la registrazione tiene solo il primo pagamento e
    // rimborsa subito il secondo, dicendolo al cliente.
    if (existing?.jobPayment && existing.clientId === clientUserId && (existing.jobPayment.onlineStage === "AWAITING_DEPOSIT" || existing.jobPayment.stripePaymentIntentId)) {
      await this.jobPaymentsService.recordQuoteDeposit(existing.jobPayment.id, session);
      return;
    }

    // Preventivo che questo database non ha mai avuto: il pagamento è di un
    // altro ambiente collegato allo stesso Stripe (la prova automatica in CI,
    // docs/changelog/2026-11-05-pagamenti-di-prova.md). Rimborsarlo da qui
    // toglierebbe i soldi a un lavoro vero di quell'ambiente: lo vede la Finanza.
    if (!(await this.prisma.quote.findUnique({ where: { id: quoteId }, select: { id: true } }))) {
      await this.jobPaymentsService.notifyFinanceAdmins("ADMIN_STRIPE_UNKNOWN_PAYMENT", {
        paymentIntentId,
        amountEurCents: session.amount_total ?? 0,
        stripeAccount: session.metadata?.stripeAccount ?? null,
      });
      return;
    }

    let quote: AcceptableQuote | null = null;
    let refundReason: string | null = null;
    try {
      quote = await this.loadAcceptableQuote(clientUserId, quoteId, paymentMethod);
    } catch (err) {
      refundReason = err instanceof Error ? err.message : "Preventivo non più disponibile.";
    }
    if (quote) {
      const otherJob = await this.prisma.booking.findFirst({ where: { quote: { guidedRequestId: quote.guidedRequestId }, status: { not: "CANCELED" } }, select: { id: true } });
      if (otherJob) refundReason = "Il cliente ha già accettato un altro preventivo per questa richiesta.";
      else if ((session.amount_total ?? 0) !== this.quoteDepositEurCents(quote)) refundReason = "Il preventivo è cambiato durante il pagamento.";
    }
    let bookingId: string | null = null;
    if (quote && !refundReason) {
      try {
        bookingId = await this.confirmAcceptedQuote(quote, clientUserId, paymentMethod, seenFromMetadata(session.metadata));
      } catch (err) {
        // Nel frattempo il professionista ha preso un altro lavoro a quell'ora
        // (§310). Se invece il lavoro c'è già (stesso evento arrivato due volte
        // o acconto pagato anche da un'altra scheda), si registra lì: un
        // secondo pagamento torna subito al cliente. Senza ancora il pagamento
        // del lavoro Stripe riprova e il controllo in cima lo riconosce.
        if (!(err instanceof ConflictException)) throw err;
        const job = await this.prisma.booking.findUnique({ where: { quoteId }, select: { clientId: true, jobPayment: { select: { id: true } } } });
        if (job?.jobPayment && job.clientId === clientUserId) {
          await this.jobPaymentsService.recordQuoteDeposit(job.jobPayment.id, session);
          return;
        }
        if (job) throw err;
        refundReason = err.message;
      }
    }
    if (!quote || refundReason || !bookingId) {
      // Webhook e ritorno dal pagamento arrivano quasi insieme (collaudo
      // 08/11, E3-06): se intanto lo stesso pagamento ha fatto nascere il
      // lavoro online di questo cliente, si registra lì e non si rimborsa
      // mai. Lavoro appena creato e pagamento non ancora pronto: si riprova.
      const job = await this.prisma.booking.findUnique({
        where: { quoteId },
        select: { clientId: true, status: true, jobPayment: { select: { id: true, paymentMethod: true } } },
      });
      if (job && job.clientId === clientUserId && job.status !== "CANCELED") {
        if (!job.jobPayment) throw new ConflictException("Il lavoro si sta creando: riprova tra poco.");
        if (job.jobPayment.paymentMethod === "MANOVIA") {
          await this.jobPaymentsService.recordQuoteDeposit(job.jobPayment.id, session);
          return;
        }
      }
      const info = await this.prisma.quote.findUnique({ where: { id: quoteId }, select: { guidedRequestId: true, professionalProfileId: true } });
      const { pending } = await this.jobPaymentsService.refundQuoteDeposit(paymentIntentId, refundReason ?? "Preventivo non più disponibile.", session.metadata?.stripeAccount ?? null, {
        clientUserId,
        guidedRequestId: info?.guidedRequestId ?? null,
      });
      // Rimborso in attesa di fondi sul conto del professionista (§269): il cliente lo sa e viene avvisato all'arrivo.
      await this.notificationsService.notify(clientUserId, "QUOTE_DEPOSIT_REFUNDED", {
        guidedRequestId: info?.guidedRequestId ?? null,
        quoteId,
        amountEurCents: session.amount_total ?? 0,
        ...(pending ? { refundPending: true } : {}),
      });
      if (info) {
        await this.timelineService.log(info.guidedRequestId, info.professionalProfileId, "CLIENT", "L'acconto pagato è stato rimborsato: il preventivo non si poteva più confermare.");
      }
      return;
    }

    const jobPayment = await this.prisma.jobPayment.findUniqueOrThrow({ where: { bookingId } });
    await this.jobPaymentsService.recordQuoteDeposit(jobPayment.id, session);
  }

  /**
   * Il cliente torna dalla pagina di pagamento dell'acconto (collaudo 08/11,
   * E3-06): si chiede a Stripe se è pagato e, se sì, il lavoro nasce subito,
   * come col webhook (stessa `confirmQuoteDeposit`, che non fa nulla due
   * volte). Prima il lavoro dipendeva solo dal webhook del conto del
   * professionista: se non arrivava il cliente aveva pagato senza lavoro.
   */
  async verifyQuoteDeposit(clientId: string, quoteId: string): Promise<{ bookingId: string | null }> {
    const quote = await this.prisma.quote.findUnique({
      where: { id: quoteId },
      select: { guidedRequest: { select: { clientId: true } }, booking: { select: { id: true, clientId: true } } },
    });
    if (!quote || quote.guidedRequest.clientId !== clientId) throw new ForbiddenException("Questo preventivo non è associato a una tua richiesta.");
    if (quote.booking?.clientId === clientId) return { bookingId: quote.booking.id };
    const session = await this.jobPaymentsService.paidQuoteDepositSession(quoteId);
    if (!session || session.metadata?.clientUserId !== clientId) return { bookingId: null };
    try {
      await this.confirmQuoteDeposit(session);
    } catch (err) {
      // Lo sta già facendo il webhook: il sito ricarica tra poco.
      if (!(err instanceof ConflictException)) throw err;
    }
    const booking = await this.prisma.booking.findUnique({ where: { quoteId }, select: { id: true, clientId: true } });
    return { bookingId: booking?.clientId === clientId ? booking.id : null };
  }

  /**
   * Rete di sicurezza ogni ora (E3-06): acconti pagati negli ultimi 3 giorni
   * il cui lavoro non è nato, perché il webhook non è arrivato e il cliente
   * non è tornato sul sito. Le pagine scadono dopo un'ora, quindi bastano i
   * preventivi toccati di recente.
   */
  async confirmMissedQuoteDeposits(now: Date = new Date()): Promise<number> {
    const quotes = await this.prisma.quote.findMany({
      where: { depositCheckoutSessionId: { not: null }, booking: { is: null }, updatedAt: { gte: new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000) } },
      select: { id: true },
      take: 200,
    });
    let confirmed = 0;
    for (const { id } of quotes) {
      try {
        const session = await this.jobPaymentsService.paidQuoteDepositSession(id);
        // Pagamenti di questi minuti: il webhook è in arrivo.
        if (!session || session.created * 1000 > now.getTime() - 10 * 60 * 1000) continue;
        await this.confirmQuoteDeposit(session);
        if (await this.prisma.booking.findUnique({ where: { quoteId: id }, select: { id: true } })) confirmed++;
      } catch (err) {
        this.logger.warn(`Acconto del preventivo ${id} non confermato: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    return confirmed;
  }

  /**
   * Il professionista è ancora libero all'ora del preventivo: nessun lavoro
   * o lavoro esterno sovrapposto oltre la capienza della fascia (§310).
   */
  private async assertProfessionalFree(db: PrismaClient | Prisma.TransactionClient, quote: AcceptableQuote): Promise<void> {
    await this.assertSlotFree(db, quote.professionalProfileId, quote.estimatedStartDate, quote.estimatedEndDate, quote.guidedRequest.serviceMode);
  }

  private async assertSlotFree(
    db: PrismaClient | Prisma.TransactionClient,
    professionalProfileId: string,
    start: Date,
    end: Date | null,
    mode: Parameters<typeof countOverlapping>[3],
  ): Promise<void> {
    const dayStart = new Date(start);
    dayStart.setUTCHours(0, 0, 0, 0);
    const until = end && end > start ? end : new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
    const commitments = (await loadCommitments(db, [professionalProfileId], dayStart, until)).get(professionalProfileId) ?? [];
    if (countOverlapping(commitments, start, end, mode) >= (await capacityAt(db, professionalProfileId, start, mode))) {
      throw new ConflictException(PROFESSIONAL_BUSY_MESSAGE);
    }
  }

  /**
   * Riepilogo del contratto per l'email "Appuntamento prenotato" (E4-04):
   * prezzo con la nota IVA, quanto si paga ora e dopo e come, chi esegue il
   * lavoro (P.IVA e sede) e il preavviso per annullare. Stessi testi della
   * scheda (`QuoteAcceptSummary`) e del PDF del preventivo.
   */
  private async bookingContractSummary(
    quote: AcceptableQuote,
    paymentMethod: JobPaymentChoice,
    depositPercent: number,
    cancellationNoticeHours: number | null,
    scheduledAt: Date,
    acceptedTerms: unknown = null,
    withdrawalUntil: Date | null = null,
  ): Promise<{ price: string | null; priceNote: string; payment: string; executor: string | null; notice: string; depositNotice: string | null; seller: QuoteSellerContacts | null; withdrawalUntil: string | null; earlyStartRequest: string | null; paidOnline: boolean }> {
    const fiscal = await this.prisma.professionalFiscalProfile.findUnique({
      where: { professionalProfileId: quote.professionalProfileId },
      select: { entityType: true, businessName: true, fiscalFirstName: true, fiscalLastName: true, vatNumber: true, registeredCity: true, registeredProvince: true, chargesVat: true },
    });
    // Conferma del contratto con dentro il testo del recesso, non un rimando (art. 51 c. 7;
    // docs/changelog/2026-12-23-ripensamento-14-giorni-accettazione.md).
    const seller = await this.loadSellerContacts(quote.professionalProfileId);
    const earlyStartRequest = (acceptedTerms as AcceptedTerms | null)?.earlyStartRequest ?? null;
    const totals = quotePriceTotals(quote.items);
    const hasPrice = totals.totalMinEurCents > 0 || totals.totalMaxEurCents > 0;
    const executor = quoteExecutor(fiscal);
    const executorText = executor
      ? [executor.name, executor.vatNumber ? `P.IVA ${executor.vatNumber}` : null, executor.seat ? `sede a ${executor.seat}` : null].filter(Boolean).join(" · ")
      : professionalKindOf(fiscal?.entityType) === "PRIVATE"
        ? TRADER_STATUS_COPY.PRIVATE.note
        : null;
    return {
      price: hasPrice ? formatServicePriceRange(totals.totalMinEurCents, totals.totalMaxEurCents) : null,
      priceNote: quotePriceTaxNote(professionalChargesVat(fiscal?.entityType, fiscal?.chargesVat)),
      payment: quotePaymentSplitLine(paymentMethod, totals, depositPercent, true),
      executor: executorText,
      seller,
      withdrawalUntil: withdrawalUntil?.toISOString() ?? null,
      earlyStartRequest,
      paidOnline: paymentMethod !== "DIRECT",
      notice: cancellationNoticeLabel(cancellationNoticeHours),
      depositNotice: lateCancelDepositNotice(depositKeptOnLateCancel(quote.lateCancelKeepsDeposit, acceptedTerms), quotePaymentSplit(paymentMethod, totals, depositPercent), scheduledAt, cancellationNoticeHours, new Date(), quote.estimatedEndDate, withdrawalUntil, { priceMinEurCents: totals.totalMinEurCents, depositPercent }),
    };
  }

  /** Crea la prenotazione dal preventivo accettato: da qui il professionista vede i contatti del cliente (CLAUDE.md §5 punto 9). */
  private async confirmAcceptedQuote(quote: AcceptableQuote, clientId: string, paymentMethod: JobPaymentChoice, seen: SeenCancellationTerms = {}): Promise<string> {
    const offer = quotePaymentOffer(quote);
    const { guidedRequest } = quote;
    // Una accettazione alla volta per professionista: la seconda vede il
    // lavoro della prima (docs/CHANGELOG.md §310). Prima due clienti che
    // accettavano insieme due preventivi alla stessa ora creavano due lavori
    // sovrapposti (D1), e lo stesso preventivo accettato due volte dava un
    // errore interno invece di "già accettato" (D4).
    const booking = await this.prisma.$transaction(async (tx) => {
      await lockProfessionalAgenda(tx, quote.professionalProfileId);
      if (await tx.booking.findUnique({ where: { quoteId: quote.id }, select: { id: true } })) {
        throw new ConflictException("Questo preventivo è già stato accettato.");
      }
      // Due preventivi della stessa richiesta accettati insieme (§346): il secondo vede il primo.
      await lockGuidedRequest(tx, quote.guidedRequestId);
      await this.assertNoOtherJob(tx, quote.guidedRequestId);
      await this.assertProfessionalFree(tx, quote);
      const cancellationNoticeHours = quote.cancellationNoticeHours ?? (await cancellationNoticeFor(tx, quote.professionalProfileId));
      // Testo letto dal cliente, salvato sul lavoro (docs/changelog/2026-11-13-annullare-pagina-aperta.md).
      const acceptedAt = new Date();
      const withdrawalUntil = quoteWithdrawalUntil(quote, acceptedAt);
      const acceptedTerms: AcceptedTerms = buildAcceptedTerms({
        now: acceptedAt,
        withdrawalUntil,
        earlyStartRequested: seen.earlyStart,
        start: quote.estimatedStartDate,
        end: quote.estimatedEndDate,
        hours: cancellationNoticeHours ?? DEFAULT_CANCELLATION_NOTICE_HOURS,
        lateCancelKeepsDeposit: quote.lateCancelKeepsDeposit,
        paymentMethod,
        totals: quotePriceTotals(quote.items),
        depositPercent: offer.depositPercent,
        onlyPaymentOption: true,
        phaseSeen: seen.phase ?? null,
        seenAt: seen.at ?? null,
        items: quote.items,
        // Come il profilo e la scheda: "Privato" solo se il nome non sembra un'azienda (publicTraderStatusOf).
        privateSeller: publicTraderStatusOf(quote.professionalProfile.fiscalProfile?.entityType, quote.professionalProfile.businessName) === "PRIVATE",
      });
      return tx.booking.create({
      data: {
        acceptedTerms,
        quoteId: quote.id,
        clientId,
        professionalProfileId: quote.professionalProfileId,
        scheduledAt: quote.estimatedStartDate,
        cancellationNoticeHours,
        withdrawalUntil,
        earlyStartRequestedAt: withdrawalUntil && seen.earlyStart ? acceptedAt : null,
        scheduledEndAt: quote.estimatedEndDate,
        skippedDays: quote.skippedDays,
        arrivalTime: quote.arrivalTime,
        serviceMode: guidedRequest.serviceMode,
        status: "CONFIRMED",
        recipientName: guidedRequest.recipientName,
        recipientSurname: guidedRequest.recipientSurname,
        recipientPhone: guidedRequest.recipientPhone,
        street: guidedRequest.address,
        houseNumber: guidedRequest.houseNumber,
        addressExtra: guidedRequest.addressExtra,
        postalCode: guidedRequest.postalCode,
        city: guidedRequest.city,
        province: guidedRequest.province,
      },
      });
    }).catch((err: unknown) => {
      // Il vincolo del database ha fermato un secondo lavoro sfuggito al controllo.
      if (isOtherJobViolation(err)) throw new ConflictException(OTHER_JOB_MESSAGE);
      throw err;
    });

    // Metodo di pagamento scelto dal cliente (§168, §237): acconto online
    // con la percentuale del professionista sul prezzo minimo, saldo
    // online o diretto; oppure tutto diretto al professionista.
    await this.jobPaymentsService.createAtAcceptance({
      bookingId: booking.id,
      choice: paymentMethod,
      depositPercent: offer.depositPercent,
      quoteMaxEurCents: quotePriceTotals(quote.items).totalMaxEurCents,
      quoteMinEurCents: quotePriceTotals(quote.items).totalMinEurCents,
      clientUserId: clientId,
      // Tappe del preventivo (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md): solo con "tutto online".
      stagePercents: paymentMethod === "ONLINE" && jobStagesEnabled() ? (quote.stagePercents ?? []) : [],
    });
    // Lavoro ricorrente (docs/changelog/2026-11-09-lavori-ricorrenti.md): nasce la serie e le prossime visite entrano in agenda.
    await this.recurringJobsService?.startFromAcceptedQuote({ quoteId: quote.id, bookingId: booking.id, paymentChoice: paymentMethod });

    await this.prisma.quote.update({ where: { id: quote.id }, data: { status: "ACCEPTED" } });
    await this.prisma.guidedRequest.update({ where: { id: quote.guidedRequestId }, data: { status: "CLOSED", closedReason: "COMPLETED" } });

    // Il professionista deve sapere che il proprio preventivo è stato
    // accettato — mancava del tutto (richiesta esplicita dell'utente, "wow
    // hanno accettato un tuo preventivo" come esempio di popup atteso).
    // Dati del cliente già nell'email al professionista (richiesta esplicita
    // dell'utente, docs/CHANGELOG.md §228): si sbloccano proprio ora, con la
    // prenotazione creata (CLAUDE.md §5 punto 9). Stessi campi della scheda.
    const client = guidedRequest.client;
    // Nome dell'account in testa, come nei "Dettagli cliente"; il nome scritto
    // nella richiesta (chi riceve il professionista) a parte, se diverso
    // (richiesta di Luca, docs/changelog/2026-11-19-pagamento-scelto-al-professionista.md).
    const accountName = [client?.name, client?.surname].filter(Boolean).join(" ").trim();
    const recipientName = [booking.recipientName, booking.recipientSurname].filter(Boolean).join(" ").trim();
    const clientFullName = accountName || recipientName || null;
    const sameName = (a: string, b: string) => a.toLocaleLowerCase("it-IT").replace(/\s+/g, " ") === b.toLocaleLowerCase("it-IT").replace(/\s+/g, " ");
    const otherRecipientName = accountName && recipientName && !sameName(accountName, recipientName) ? recipientName : null;
    const clientAddress = formatBookingAddress(booking) ?? (guidedRequest.address ? `${guidedRequest.address}${guidedRequest.city ? `, ${guidedRequest.city}` : ""}` : null);
    // Fattura chiesta accettando (docs/CHANGELOG.md §378): detta subito, coi dati da copiare.
    const invoice = (await this.clientInvoiceRequestsService?.forAcceptedNotice(quote.id)) ?? {};
    const payment = acceptedPaymentForPro(paymentMethod, quotePriceTotals(quote.items), offer.depositPercent);
    await this.notificationsService.notify(quote.professionalProfile.userId, "QUOTE_ACCEPTED", {
      ...invoice,
      bookingId: booking.id,
      guidedRequestId: quote.guidedRequestId,
      clientName: clientFullName,
      recipientName: otherRecipientName,
      // Quale lavoro, nel testo della notifica (docs/CHANGELOG.md §349).
      category: guidedRequest.category.label,
      jobLabel: notificationJobLabel(guidedRequest.description),
      // A domicilio o online (docs/changelog/2026-11-24-domicilio-online-nelle-notifiche.md).
      serviceMode: guidedRequest.serviceMode ?? null,
      clientPhone: booking.recipientPhone ?? client?.phone ?? null,
      clientAddress,
      scheduledEndAt: booking.scheduledEndAt?.toISOString() ?? null,
      // Come paga il cliente, nel popup e nell'email: solo il tipo e le cifre, mai la carta
      // (docs/changelog/2026-11-19-pagamento-scelto-al-professionista.md).
      paymentMethod,
      paymentShort: payment.short,
      paymentLine: payment.long,
    });
    // Gli altri professionisti con un preventivo ancora aperto lo sanno
    // subito, solo sul sito (collaudo F-11): prima lo scoprivano aprendo la lista.
    const others = await this.prisma.quote.findMany({
      where: { guidedRequestId: quote.guidedRequestId, id: { not: quote.id }, status: { in: ["SENT", "MODIFICATION_REQUESTED"] } },
      select: { professionalProfile: { select: { userId: true } } },
    });
    for (const other of others) {
      await this.notificationsService.notify(other.professionalProfile.userId, "QUOTE_NOT_CHOSEN", {
        guidedRequestId: quote.guidedRequestId,
        category: guidedRequest.category.label,
        jobLabel: notificationJobLabel(guidedRequest.description),
      });
    }
    // Conferma al cliente con il calendario (§346), solo email: sul sito ha appena visto "Appuntamento prenotato".
    // Con le stesse righe del riquadro "Prima di accettare": è la conferma del
    // contratto su supporto durevole (Codice del consumo art. 51 c. 7,
    // controllo pre-lancio 08/11, E4-04).
    const contract = await this.bookingContractSummary(quote, paymentMethod, offer.depositPercent, booking.cancellationNoticeHours, booking.scheduledAt, booking.acceptedTerms, booking.withdrawalUntil);
    this.notificationsService.emailOnly(clientId, "BOOKING_CONFIRMED", { bookingId: booking.id, guidedRequestId: quote.guidedRequestId, ...contract });

    // Metriche di affidabilità (CLAUDE.md §15, evento 3): il preventivo è
    // diventato una prenotazione reale ("accettato" in questo dominio).
    await this.professionalMetricsService.recordJobAccepted(quote.professionalProfileId);
    // Conteggio lavori del mese e avviso vicino al limite (docs/CHANGELOG.md §161).
    await this.subscriptionsService.afterJobAccepted(quote.professionalProfileId);

    await this.timelineService.log(
      quote.guidedRequestId,
      quote.professionalProfileId,
      "CLIENT",
      paymentMethod === "ONLINE"
        ? `${QUOTE_ACCEPTED_EVENT_START} e pagato l'acconto online: lavoro fissato, saldo online a lavoro finito.`
        : paymentMethod === "MIXED"
          ? `${QUOTE_ACCEPTED_EVENT_START} e pagato l'acconto online: lavoro fissato, saldo diretto al professionista.`
          : `${QUOTE_ACCEPTED_EVENT_START}: lavoro fissato, pagamento diretto al professionista.`,
    );

    return booking.id;
  }

  /**
   * Il professionista conferma, completa o annulla una prenotazione.
   * CONFIRMED serve soprattutto alle prenotazioni dirette dall'agenda
   * pubblica (bookAgendaSlot le crea come PENDING, vedi
   * ProfessionalsService): prima di questo cambio non esisteva alcuna azione
   * per farle avanzare, restavano PENDING per sempre — bug reale, la
   * dashboard mostrava il bottone "Segna come completato" solo per lo stato
   * CONFIRMED.
   */
  async updateStatus(professionalUserId: string, bookingId: string, status: "CONFIRMED" | "CANCELED") {
    // Anche qui, non solo nel controllo dell'indirizzo (collaudo 08/11, E1-03):
    // chiudere il lavoro passa solo da completeWithFinalAmount.
    if (status !== "CONFIRMED" && status !== "CANCELED") {
      throw new BadRequestException("Per chiudere il lavoro usa \"Lavoro terminato\".");
    }
    const professionalProfile = await this.prisma.professionalProfile.findUnique({ where: { userId: professionalUserId } });
    if (!professionalProfile) {
      throw new NotFoundException("Profilo professionista non trovato.");
    }

    const booking = await this.prisma.booking.findUnique({ where: { id: bookingId }, include: { quote: true } });
    if (!booking || booking.professionalProfileId !== professionalProfile.id) {
      throw new ForbiddenException("Questo lavoro non è tuo.");
    }
    if (booking.status === "COMPLETED" || booking.status === "CANCELED") {
      throw new ForbiddenException("Questo lavoro è già chiuso.");
    }
    if (status === "CANCELED") await this.assertNoOpenIssue(bookingId);

    await this.prisma.booking.update({
      where: { id: bookingId },
      // canceledBy: questo metodo è chiamato solo dal professionista (guardia
      // sopra su professionalProfile) — CANCELED da qui è sempre PROFESSIONAL,
      // stesso valore già usato da cancelByProfessional.
      data: {
        status,
        ...(status === "CANCELED" ? { canceledBy: "PROFESSIONAL" as const, canceledAt: new Date() } : {}),
      },
    });
    if (status === "CANCELED") {
      const onlineRefundEurCents = (await this.jobPaymentsService.refundOnCancel(bookingId, professionalUserId)) || 0;
      // Annullata dall'agenda: il cliente va avvisato come da
      // cancelByProfessional, e l'evento tolto dal suo calendario (docs/CHANGELOG.md §235).
      await this.notificationsService.notify(booking.clientId, "BOOKING_CANCELED_BY_PROFESSIONAL", {
        bookingId,
        cancellationNote: null,
        ...(onlineRefundEurCents > 0 ? { onlineRefundEurCents } : {}),
        guidedRequestId: booking.quote?.guidedRequestId,
        // Per il pulsante "Scrivi in chat" dell'email (Luca, 21/12/2026, docs/changelog/2026-12-21-scritte-pagamenti-sesto-giro.md).
        chatProfessionalProfileId: booking.professionalProfileId,
      });
    }

    // CONFIRMED e CANCELED non contano come appuntamento onorato o mancato
    // (CLAUDE.md §15): solo "attività" del professionista.
    await this.professionalMetricsService.touchActivity(professionalProfile.id);

    if (booking.quote) {
      const statusMessage: Record<typeof status, string> = {
        CONFIRMED: "Il professionista ha confermato il lavoro.",
        CANCELED: "Il professionista ha annullato il lavoro.",
      };
      await this.timelineService.log(booking.quote.guidedRequestId, professionalProfile.id, "PROFESSIONAL", statusMessage[status]);
    }

    return { bookingId, status };
  }

  /**
   * Nota privata del professionista su una prenotazione (richiesta esplicita
   * dell'utente: "eventuali note da ricordare") — mai vista dal cliente,
   * modificabile indipendentemente dallo stato della prenotazione (anche
   * conclusa: può ancora servire per ricordare qualcosa dopo il lavoro).
   * Stringa vuota salvata come `null`.
   *
   * Unificata con `ProfessionalsService.updateLeadNote` (richiesta esplicita
   * dell'utente: "le note personali del professionista devono essere le
   * stesse sia quando si apre il riquadro dall'agenda sia quelle inserite
   * tramite richieste ricevute") — prima erano due campi indipendenti
   * (`Booking.professionalNote` qui, `Lead.professionalNote` per il
   * pannello "richieste ricevute"), con lo stesso testo che poteva
   * divergere a seconda di dove lo si modificava. `Lead.professionalNote`
   * resta la fonte di verità (il Lead esiste da prima, fin dalla ricezione
   * della richiesta, il Booking arriva solo dopo): quando la prenotazione
   * ha una GuidedRequest collegata (Booking.quoteId → Quote.guidedRequestId,
   * ogni Quote presuppone un Lead già ricevuto — QuotesService.createOrUpdate
   * lo verifica), si scrive lì. `Booking.professionalNote` (colonna) resta
   * solo per le prenotazioni dirette da agenda pubblica (bookAgendaSlot,
   * dormiente da CLAUDE.md §20), che non hanno mai una GuidedRequest/Lead.
   */
  async updateProfessionalNote(professionalUserId: string, bookingId: string, note: string) {
    const professionalProfile = await this.prisma.professionalProfile.findUnique({ where: { userId: professionalUserId } });
    if (!professionalProfile) {
      throw new NotFoundException("Profilo professionista non trovato.");
    }

    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: { quote: { select: { guidedRequestId: true } } },
    });
    if (!booking || booking.professionalProfileId !== professionalProfile.id) {
      throw new ForbiddenException("Questo lavoro non è tuo.");
    }

    const trimmed = note.trim();
    const guidedRequestId = booking.quote?.guidedRequestId;
    let wroteToLead = false;
    if (guidedRequestId) {
      const result = await this.prisma.lead.updateMany({
        where: { guidedRequestId, professionalProfileId: professionalProfile.id },
        data: { professionalNote: trimmed || null },
      });
      wroteToLead = result.count > 0;
    }
    if (!wroteToLead) {
      // Nessun Lead corrispondente (prenotazione diretta da agenda pubblica,
      // o caso limite senza Lead) — fallback sulla colonna della Booking.
      await this.prisma.booking.update({ where: { id: bookingId }, data: { professionalNote: trimmed || null } });
    }
    // Metriche di affidabilità (CLAUDE.md §15, evento 7): azione del professionista.
    await this.professionalMetricsService.touchActivity(professionalProfile.id);
    return { bookingId, professionalNote: trimmed || null };
  }

  /**
   * "No, solo per oggi" in un giorno a metà di un lavoro su più giorni
   * (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md): il lavoro
   * resta com'è e il cliente sa a che ora si continua domani. Un avviso solo
   * al giorno: un secondo tocco non ne manda un altro.
   */
  async markDayDone(professionalUserId: string, bookingId: string, input: DayDoneInput = { photoUrls: [] }, now: Date = new Date()) {
    const professionalProfile = await this.prisma.professionalProfile.findUnique({ where: { userId: professionalUserId }, select: { id: true } });
    if (!professionalProfile) throw new NotFoundException("Profilo professionista non trovato.");
    const booking = await this.prisma.booking.findUnique({ where: { id: bookingId }, include: { quote: { select: { guidedRequestId: true } } } });
    if (!booking || booking.professionalProfileId !== professionalProfile.id) throw new ForbiddenException("Questo lavoro non è tuo.");
    if (booking.status !== "CONFIRMED") throw new BadRequestException("Solo un lavoro fissato può continuare domani.");
    const later = laterJobDays(booking.scheduledAt, booking.scheduledEndAt, now, booking.skippedDays);
    if (!later) throw new BadRequestException("Oggi non è un giorno a metà del lavoro: premi \"Lavoro terminato\" e scrivi l'importo.");
    const nextDay = later.days[0]!;
    const nextTime = formatAppointmentTime(booking.scheduledAt);
    // Diario del giorno (docs/changelog/2026-12-10-lavori-diario-del-giorno.md): una riga
    // e fino a 3 foto, facoltative; premendo di nuovo lo stesso giorno si aggiornano.
    const note = input.note?.trim() || null;
    const photoUrls = input.photoUrls ?? [];
    const hasLog = Boolean(note) || photoUrls.length > 0;
    if (hasLog) {
      await this.prisma.bookingDayLog.upsert({
        where: { bookingId_date: { bookingId, date: later.today } },
        create: { bookingId, date: later.today, note, photoUrls },
        update: { note, photoUrls },
      });
    }
    const sentToday = booking.dayDoneAt && wallClockNow(booking.dayDoneAt).toISOString().slice(0, 10) === later.today;
    if (sentToday) return { bookingId, dayDoneAt: booking.dayDoneAt!.toISOString(), nextDay, nextTime };
    const claimed = await this.prisma.booking.updateMany({
      where: { id: bookingId, status: "CONFIRMED", dayDoneAt: booking.dayDoneAt },
      data: { dayDoneAt: now },
    });
    if (claimed.count === 0) return { bookingId, dayDoneAt: now.toISOString(), nextDay, nextTime };
    await this.notificationsService.notify(booking.clientId, "JOB_DAY_DONE", {
      bookingId,
      guidedRequestId: booking.quote?.guidedRequestId ?? null,
      nextDay,
      nextTime,
      serviceMode: booking.serviceMode,
      ...(note ? { note } : {}),
      ...(photoUrls.length > 0 ? { photoCount: photoUrls.length } : {}),
    });
    if (booking.quote) {
      await this.timelineService.log(
        booking.quote.guidedRequestId,
        professionalProfile.id,
        "PROFESSIONAL",
        `Il professionista ha finito per oggi: si continua domani alle ${nextTime}.${note ? ` Oggi: "${note}"` : ""}${photoUrls.length > 0 ? ` (${photoUrls.length === 1 ? "1 foto" : `${photoUrls.length} foto`} nel diario)` : ""}`,
      );
    }
    await this.professionalMetricsService.touchActivity(professionalProfile.id);
    return { bookingId, dayDoneAt: now.toISOString(), nextDay, nextTime };
  }

  /**
   * Il cliente chiede di interrompere un lavoro su più giorni già cominciato
   * (docs/changelog/2026-12-09-lavori-piu-giorni-interrompere.md): non chiude
   * nulla da solo, avvisa il professionista, che chiude con "Interrompi il
   * lavoro" scrivendo quanto vale il lavoro fatto. Una richiesta sola.
   */
  async requestInterrupt(clientId: string, bookingId: string, input: InterruptRequestInput, now: Date = new Date()) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: { quote: { select: { guidedRequestId: true } }, professionalProfile: { select: { userId: true } } },
    });
    if (!booking || booking.clientId !== clientId) throw new ForbiddenException("Questo lavoro non è tuo.");
    if (booking.status !== "CONFIRMED") throw new BadRequestException("Questo lavoro non è in corso.");
    const day = jobDayOf(booking.scheduledAt, booking.scheduledEndAt, wallClockNow(now).toISOString().slice(0, 10), booking.skippedDays);
    if (!day || day.isLast) throw new BadRequestException("Si può chiedere di interrompere solo un lavoro di più giorni in corso, prima dell'ultimo giorno.");
    if (booking.interruptRequestedAt) return { bookingId, interruptRequestedAt: booking.interruptRequestedAt.toISOString() };
    const note = input.note?.trim() || null;
    const claimed = await this.prisma.booking.updateMany({
      where: { id: bookingId, status: "CONFIRMED", interruptRequestedAt: null },
      data: { interruptRequestedAt: now, interruptRequestNote: note },
    });
    if (claimed.count === 0) return { bookingId, interruptRequestedAt: now.toISOString() };
    await this.notificationsService.notify(booking.professionalProfile.userId, "JOB_INTERRUPT_REQUESTED", {
      bookingId,
      guidedRequestId: booking.quote?.guidedRequestId ?? null,
      ...(note ? { note } : {}),
    });
    if (booking.quote) {
      await this.timelineService.log(
        booking.quote.guidedRequestId,
        booking.professionalProfileId,
        "CLIENT",
        `Il cliente ha chiesto di interrompere il lavoro.${note ? ` Nota: "${note}"` : ""}`,
      );
    }
    return { bookingId, interruptRequestedAt: now.toISOString() };
  }

  /**
   * "Domani non ci sono" (docs/changelog/2026-12-09-lavori-piu-giorni-promemoria-ogni-giorno.md):
   * il cliente chiede di saltare un giorno di un lavoro su più giorni già
   * cominciato. Non cambia nulla da solo: avvisa il professionista, che sposta
   * quel giorno in fondo o dice che gli serve. Una richiesta alla volta.
   */
  async requestSkipDay(clientId: string, bookingId: string, input: SkipDayRequestInput, now: Date = new Date()) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: { quote: { select: { guidedRequestId: true } }, professionalProfile: { select: { userId: true } } },
    });
    if (!booking || booking.clientId !== clientId) throw new ForbiddenException("Questo lavoro non è tuo.");
    if (booking.status !== "CONFIRMED") throw new BadRequestException("Questo lavoro non è in corso.");
    const dates = multiDayDates(booking.scheduledAt, booking.scheduledEndAt, booking.skippedDays);
    const today = wallClockNow(now).toISOString().slice(0, 10);
    if (dates.length < 2 || today < dates[0]!) throw new BadRequestException("Si può saltare un giorno solo in un lavoro di più giorni già cominciato: prima, proponi un'altra data.");
    if (!dates.includes(input.date) || input.date <= today) throw new BadRequestException("Scegli uno dei prossimi giorni del lavoro.");
    if (booking.skipDayRequestedFor) throw new ConflictException("Hai già chiesto di saltare un giorno: aspetta la risposta del professionista.");
    if (booking.rescheduleRequestedAt) throw new ConflictException("C'è già un cambio di date in sospeso: rispondi a quello prima.");
    const note = input.note?.trim() || null;
    const claimed = await this.prisma.booking.updateMany({
      where: { id: bookingId, status: "CONFIRMED", skipDayRequestedFor: null },
      data: { skipDayRequestedFor: input.date, skipDayRequestNote: note, skipDayRequestedAt: now, skipDayReminderAt: null },
    });
    if (claimed.count === 0) throw new ConflictException("Il lavoro è cambiato: ricarica la pagina.");
    await this.notificationsService.notify(booking.professionalProfile.userId, "JOB_DAY_SKIP_REQUESTED", {
      bookingId,
      guidedRequestId: booking.quote?.guidedRequestId ?? null,
      date: input.date,
      ...(note ? { note } : {}),
    });
    if (booking.quote) {
      await this.timelineService.log(
        booking.quote.guidedRequestId,
        booking.professionalProfileId,
        "CLIENT",
        `Il cliente non c'è ${formatAppointmentDate(`${input.date}T12:00:00.000Z`, { weekday: "long", day: "numeric", month: "long" })} e chiede di spostare quel giorno in fondo.${note ? ` Nota: "${note}"` : ""}`,
      );
    }
    return { bookingId, skipDayRequestedFor: input.date };
  }

  /**
   * Risposta del professionista a "Domani non ci sono": con "Va bene" quel
   * giorno si salta e se ne aggiunge uno in fondo, stesso orario (sabato e
   * domenica si saltano se finora non si è lavorato nel fine settimana); con
   * "Mi serve quel giorno" resta tutto com'è e il cliente lo sa.
   */
  async answerSkipDay(professionalUserId: string, bookingId: string, accept: boolean, now: Date = new Date()) {
    const professionalProfile = await this.prisma.professionalProfile.findUnique({ where: { userId: professionalUserId }, select: { id: true } });
    if (!professionalProfile) throw new NotFoundException("Profilo professionista non trovato.");
    const booking = await this.prisma.booking.findUnique({ where: { id: bookingId }, include: { quote: { select: { id: true, guidedRequestId: true } } } });
    if (!booking || booking.professionalProfileId !== professionalProfile.id) throw new ForbiddenException("Questo lavoro non è tuo.");
    const date = booking.skipDayRequestedFor;
    if (!date) throw new BadRequestException("Il cliente non ha chiesto di saltare un giorno.");
    const dates = multiDayDates(booking.scheduledAt, booking.scheduledEndAt, booking.skippedDays);
    const today = wallClockNow(now).toISOString().slice(0, 10);
    // Il giorno è già passato o il lavoro è chiuso: la richiesta non vale più.
    const stillValid = booking.status === "CONFIRMED" && !!booking.scheduledEndAt && dates.includes(date) && date > today;
    let scheduledEndAt = booking.scheduledEndAt;
    let skippedDays = booking.skippedDays;
    if (accept && stillValid) {
      const longer = addWorkDays(booking.scheduledAt, booking.scheduledEndAt!, [...booking.skippedDays, date], 1);
      if (jobSpanDays(booking.scheduledAt, jobEndOn(booking.scheduledEndAt!, longer.lastDate)) > MAX_JOB_SPAN_DAYS) {
        throw new BadRequestException(`Un lavoro sta al massimo in ${MAX_JOB_SPAN_DAYS} giorni di calendario: parlatene in chat.`);
      }
      scheduledEndAt = jobEndOn(booking.scheduledEndAt!, longer.lastDate);
      skippedDays = longer.skipped;
    }
    const claimed = await this.prisma.booking.updateMany({
      where: { id: bookingId, skipDayRequestedFor: date },
      data: { skipDayRequestedFor: null, skipDayRequestNote: null, skipDayRequestedAt: null, skipDayReminderAt: null, ...(accept && stillValid ? { scheduledEndAt, skippedDays } : {}) },
    });
    if (claimed.count === 0) throw new ConflictException("Il lavoro è cambiato: ricarica la pagina.");
    if (accept && stillValid && booking.quote) {
      await this.prisma.quote.update({ where: { id: booking.quote.id }, data: { estimatedEndDate: scheduledEndAt, skippedDays } });
    }
    if (!stillValid) return { bookingId, scheduledEndAt: booking.scheduledEndAt?.toISOString() ?? null };
    const guidedRequestId = booking.quote?.guidedRequestId ?? null;
    const slotTo = { start: booking.scheduledAt.toISOString(), end: scheduledEndAt?.toISOString() ?? null };
    await this.notificationsService.notify(booking.clientId, "JOB_DAY_SKIP_ANSWERED", {
      bookingId,
      guidedRequestId,
      date,
      accepted: accept,
      ...(accept ? { from: { start: booking.scheduledAt.toISOString(), end: booking.scheduledEndAt?.toISOString() ?? null }, to: slotTo } : {}),
    });
    if (accept) {
      // Il professionista vede già le date nuove: gli arriva solo l'email con il calendario.
      this.notificationsService.emailOnly(professionalUserId, "JOB_DATES_UPDATED", { guidedRequestId, bookingId, audience: "PROFESSIONAL", skipDay: true, to: slotTo });
    }
    if (booking.quote) {
      const day = formatAppointmentDate(`${date}T12:00:00.000Z`, { weekday: "long", day: "numeric", month: "long" });
      await this.timelineService.log(
        booking.quote.guidedRequestId,
        professionalProfile.id,
        "PROFESSIONAL",
        accept
          ? `Il professionista ha spostato in fondo ${day}: il lavoro ora è ${formatSlotForTimeline(booking.scheduledAt, scheduledEndAt, skippedDays)}.`
          : `Al professionista serve ${day}: il lavoro resta com'è. Se serve, parlatene in chat.`,
      );
    }
    await this.professionalMetricsService.touchActivity(professionalProfile.id);
    return { bookingId, scheduledEndAt: scheduledEndAt?.toISOString() ?? null };
  }

  /**
   * "Aggiungi al lavoro" (docs/changelog/2026-12-10-lavori-aggiungi-al-lavoro.md,
   * artt. 1659-1661 c.c.): dal primo giorno del lavoro il professionista
   * propone una voce con il prezzo, il cliente la accetta o la rifiuta. Non
   * cambia nulla da sola: le voci accettate entrano già scritte nella cifra
   * finale, senza motivo da spiegare.
   */
  async proposeExtraItem(professionalUserId: string, bookingId: string, input: BookingExtraItemInput, now: Date = new Date()) {
    const professionalProfile = await this.prisma.professionalProfile.findUnique({ where: { userId: professionalUserId }, select: { id: true } });
    if (!professionalProfile) throw new NotFoundException("Profilo professionista non trovato.");
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: { quote: { select: { guidedRequestId: true } }, extraItems: { where: { status: "PROPOSED" }, select: { id: true } } },
    });
    if (!booking || booking.professionalProfileId !== professionalProfile.id) throw new ForbiddenException("Questo lavoro non è tuo.");
    if (booking.status !== "CONFIRMED") throw new BadRequestException("Si può aggiungere una voce solo a un lavoro in corso.");
    if (startsAfterToday(booking.scheduledAt, now)) throw new BadRequestException("Si aggiunge una voce dal giorno del lavoro: prima, parlatene in chat.");
    if (booking.extraItems.length >= MAX_PENDING_EXTRA_ITEMS) {
      throw new ConflictException(`Il cliente ha già ${MAX_PENDING_EXTRA_ITEMS} voci da guardare: aspetta che risponda.`);
    }
    const item = await this.prisma.bookingExtraItem.create({
      data: { bookingId, name: input.name, priceEurCents: input.priceEurCents, photoUrls: input.photoUrls ?? [], proposedAt: now },
    });
    await this.notificationsService.notify(booking.clientId, "JOB_EXTRA_PROPOSED", {
      bookingId,
      guidedRequestId: booking.quote?.guidedRequestId ?? null,
      itemId: item.id,
      name: item.name,
      priceEurCents: item.priceEurCents,
    });
    if (booking.quote) {
      await this.timelineService.log(
        booking.quote.guidedRequestId,
        professionalProfile.id,
        "PROFESSIONAL",
        `Il professionista propone di aggiungere al lavoro "${item.name}" per ${formatEurCents(item.priceEurCents)}.`,
      );
    }
    await this.professionalMetricsService.touchActivity(professionalProfile.id);
    return serializeExtraItem(item);
  }

  /**
   * "Tappa finita" del professionista (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md):
   * la tappa in corso passa al cliente, che ha 48 ore per dire "Va bene" o
   * "Non ancora"; poi si addebita sulla carta dell'acconto.
   */
  async markStageDone(professionalUserId: string, bookingId: string, stageId: string, now: Date = new Date()) {
    const professionalProfile = await this.prisma.professionalProfile.findUnique({ where: { userId: professionalUserId }, select: { id: true } });
    if (!professionalProfile) throw new NotFoundException("Profilo professionista non trovato.");
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: { quote: { select: { guidedRequestId: true } }, issue: { select: { status: true } }, jobPayment: { include: { stages: { orderBy: { number: "asc" } } } } },
    });
    if (!booking || booking.professionalProfileId !== professionalProfile.id) throw new ForbiddenException("Questo lavoro non è tuo.");
    if (booking.status !== "CONFIRMED" || booking.professionalCompletedAt) throw new BadRequestException("Il lavoro è già chiuso.");
    if (startsAfterToday(booking.scheduledAt, now)) throw new BadRequestException("Una tappa si chiude dal primo giorno del lavoro.");
    if (booking.issue && (booking.issue.status === "CHAT" || booking.issue.status === "OPEN")) throw new BadRequestException("C'è un problema segnalato aperto: prima risolvetelo.");
    const stages = booking.jobPayment?.stages ?? [];
    const stage = stages.find((s) => s.id === stageId);
    if (!stage) throw new NotFoundException("Tappa non trovata.");
    if (currentStage(stages)?.id !== stage.id || stage.status !== "PENDING") throw new ConflictException("Questa tappa è cambiata: ricarica la pagina.");
    const autoConfirmAt = new Date(now.getTime() + STAGE_AUTO_CONFIRM_HOURS * 60 * 60 * 1000);
    const claimed = await this.prisma.jobPaymentStage.updateMany({
      where: { id: stage.id, status: "PENDING" },
      data: { status: "DONE", doneAt: now, autoConfirmAt, rejectedAt: null, rejectNote: null, reminderAt: null },
    });
    if (claimed.count === 0) throw new ConflictException("Questa tappa è cambiata: ricarica la pagina.");
    const guidedRequestId = booking.quote?.guidedRequestId ?? null;
    await this.notificationsService.notify(booking.clientId, "JOB_STAGE_DONE", {
      bookingId,
      guidedRequestId,
      stageId: stage.id,
      stageNumber: stage.number,
      amountEurCents: stage.amountEurCents,
      autoConfirmAt: autoConfirmAt.toISOString(),
    });
    if (guidedRequestId) {
      await this.timelineService.log(
        guidedRequestId,
        professionalProfile.id,
        "PROFESSIONAL",
        `Il professionista ha finito la tappa ${stage.number}: ${formatEurCents(stage.amountEurCents)} da confermare entro 48 ore.`,
      );
    }
    await this.professionalMetricsService.touchActivity(professionalProfile.id);
    return serializeJobStage({ ...stage, status: "DONE", doneAt: now, autoConfirmAt, rejectNote: null });
  }

  /** Il cliente risponde a "Tappa finita": "Va bene" addebita subito, "Non ancora" la rimanda al professionista col motivo. */
  async answerStage(clientId: string, bookingId: string, stageId: string, input: { accept: boolean; note?: string }, now: Date = new Date()) {
    const stage = await this.prisma.jobPaymentStage.findUnique({
      where: { id: stageId },
      include: {
        jobPayment: {
          include: {
            booking: { select: { id: true, clientId: true, status: true, professionalProfileId: true, professionalProfile: { select: { userId: true } }, quote: { select: { guidedRequestId: true } } } },
          },
        },
      },
    });
    const booking = stage?.jobPayment.booking;
    if (!stage || !booking || booking.id !== bookingId || booking.clientId !== clientId) throw new ForbiddenException("Questo lavoro non è tuo.");
    if (booking.status !== "CONFIRMED") throw new BadRequestException("Il lavoro è già chiuso.");
    const guidedRequestId = booking.quote?.guidedRequestId ?? null;
    if (input.accept) {
      const claimed = await this.prisma.jobPaymentStage.updateMany({ where: { id: stage.id, status: "DONE" }, data: { confirmedAt: now } });
      if (claimed.count === 0) throw new ConflictException("Questa tappa è cambiata: ricarica la pagina.");
      const paid = await this.jobPaymentsService.chargeStage(stage.id);
      if (guidedRequestId) {
        await this.timelineService.log(guidedRequestId, booking.professionalProfileId, "CLIENT", `Il cliente ha confermato la tappa ${stage.number}.`);
      }
      const fresh = await this.prisma.jobPaymentStage.findUniqueOrThrow({ where: { id: stage.id } });
      return { ...serializeJobStage(fresh), paid };
    }
    const note = (input.note ?? "").trim();
    const claimed = await this.prisma.jobPaymentStage.updateMany({
      where: { id: stage.id, status: "DONE" },
      data: { status: "PENDING", doneAt: null, autoConfirmAt: null, rejectedAt: now, rejectNote: note },
    });
    if (claimed.count === 0) throw new ConflictException("Questa tappa è cambiata: ricarica la pagina.");
    await this.notificationsService.notify(booking.professionalProfile.userId, "JOB_STAGE_REJECTED", {
      bookingId,
      guidedRequestId,
      stageId: stage.id,
      stageNumber: stage.number,
      note,
    });
    if (guidedRequestId) {
      await this.timelineService.log(guidedRequestId, booking.professionalProfileId, "CLIENT", `Il cliente dice che la tappa ${stage.number} non è ancora finita: "${note}".`);
    }
    const fresh = await this.prisma.jobPaymentStage.findUniqueOrThrow({ where: { id: stage.id } });
    return { ...serializeJobStage(fresh), paid: false };
  }

  /** Il professionista ritira una voce che il cliente non ha ancora guardato. */
  async withdrawExtraItem(professionalUserId: string, bookingId: string, itemId: string, now: Date = new Date()) {
    const professionalProfile = await this.prisma.professionalProfile.findUnique({ where: { userId: professionalUserId }, select: { id: true } });
    if (!professionalProfile) throw new NotFoundException("Profilo professionista non trovato.");
    const item = await this.prisma.bookingExtraItem.findUnique({ where: { id: itemId }, include: { booking: { select: { professionalProfileId: true } } } });
    if (!item || item.bookingId !== bookingId || item.booking.professionalProfileId !== professionalProfile.id) throw new ForbiddenException("Questo lavoro non è tuo.");
    const claimed = await this.prisma.bookingExtraItem.updateMany({ where: { id: itemId, status: "PROPOSED" }, data: { status: "WITHDRAWN", answeredAt: now } });
    if (claimed.count === 0) throw new ConflictException("Il cliente ha già risposto: ricarica la pagina.");
    return { ...serializeExtraItem(item), status: "WITHDRAWN" as const, answeredAt: now.toISOString() };
  }

  /** Il cliente accetta o rifiuta una voce aggiunta al lavoro, con un tocco. */
  async answerExtraItem(clientId: string, bookingId: string, itemId: string, accept: boolean, now: Date = new Date(), earlyStartRequested = false) {
    const item = await this.prisma.bookingExtraItem.findUnique({
      where: { id: itemId },
      include: { booking: { select: { clientId: true, status: true, withdrawalUntil: true, professionalProfileId: true, professionalProfile: { select: { userId: true } }, quote: { select: { guidedRequestId: true } } } } },
    });
    if (!item || item.bookingId !== bookingId || item.booking.clientId !== clientId) throw new ForbiddenException("Questo lavoro non è tuo.");
    if (item.booking.status !== "CONFIRMED") throw new BadRequestException("Il lavoro è già chiuso: se serve, scrivi al professionista in chat.");
    // La voce è un accordo nuovo con i suoi 14 giorni: si fa subito solo se il cliente lo chiede
    // (docs/changelog/2026-12-23-ripensamento-14-giorni-accettazione.md).
    const withdrawalApplies = !!item.booking.withdrawalUntil;
    if (accept && withdrawalApplies && !earlyStartRequested) throw new BadRequestException(EXTRA_ITEM_EARLY_START_REQUIRED_MESSAGE);
    const status = accept ? "ACCEPTED" : "REJECTED";
    const claimed = await this.prisma.bookingExtraItem.updateMany({ where: { id: itemId, status: "PROPOSED" }, data: { status, answeredAt: now, ...(accept && withdrawalApplies ? { earlyStartRequestedAt: now } : {}) } });
    if (claimed.count === 0) throw new ConflictException("Questa voce è cambiata: ricarica la pagina.");
    const guidedRequestId = item.booking.quote?.guidedRequestId ?? null;
    await this.notificationsService.notify(item.booking.professionalProfile.userId, "JOB_EXTRA_ANSWERED", {
      bookingId,
      guidedRequestId,
      itemId,
      name: item.name,
      priceEurCents: item.priceEurCents,
      accepted: accept,
    });
    if (guidedRequestId) {
      await this.timelineService.log(
        guidedRequestId,
        item.booking.professionalProfileId,
        "CLIENT",
        accept
          ? `Il cliente ha accettato di aggiungere "${item.name}" per ${formatEurCents(item.priceEurCents)}.`
          : `Il cliente non vuole aggiungere "${item.name}": il lavoro resta com'era.`,
      );
    }
    return { ...serializeExtraItem(item), status, answeredAt: now.toISOString() };
  }

  /**
   * "Sto arrivando" dall'agenda (docs/CHANGELOG.md §288): avvisa il cliente
   * che il professionista è in viaggio. Solo per un lavoro confermato di
   * oggi, una volta sola: un secondo tocco non manda un altro avviso.
   */
  async notifyOnTheWay(professionalUserId: string, bookingId: string, now: Date = new Date()) {
    const professionalProfile = await this.prisma.professionalProfile.findUnique({ where: { userId: professionalUserId } });
    if (!professionalProfile) {
      throw new NotFoundException("Profilo professionista non trovato.");
    }
    const booking = await this.prisma.booking.findUnique({ where: { id: bookingId }, include: { quote: { select: { guidedRequestId: true } } } });
    if (!booking || booking.professionalProfileId !== professionalProfile.id) {
      throw new ForbiddenException("Questo lavoro non è tuo.");
    }
    if (booking.status !== "CONFIRMED") {
      throw new BadRequestException("Puoi avvisare il cliente solo per un lavoro fissato.");
    }
    // In un lavoro su più giorni vale ogni giorno del lavoro, un avviso al giorno
    // (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md).
    const today = wallClockToday(now).toISOString().slice(0, 10);
    if (!multiDayDates(booking.scheduledAt, booking.scheduledEndAt, booking.skippedDays).includes(today)) {
      throw new BadRequestException("Puoi avvisare il cliente solo il giorno dell'appuntamento.");
    }
    if (onTheWaySentToday(booking.onTheWayAt, now)) {
      return { bookingId, onTheWayAt: booking.onTheWayAt!.toISOString() };
    }

    // Si prende il posto solo se nessuno l'ha cambiato nel frattempo: due tocchi
    // veloci mandano un solo avviso.
    const claimed = await this.prisma.booking.updateMany({ where: { id: bookingId, onTheWayAt: booking.onTheWayAt }, data: { onTheWayAt: now } });
    if (claimed.count === 0) {
      const current = await this.prisma.booking.findUnique({ where: { id: bookingId }, select: { onTheWayAt: true } });
      return { bookingId, onTheWayAt: (current?.onTheWayAt ?? now).toISOString() };
    }
    await this.notificationsService.notify(booking.clientId, "PROFESSIONAL_ON_THE_WAY", {
      bookingId,
      guidedRequestId: booking.quote?.guidedRequestId,
    });
    if (booking.quote) {
      await this.timelineService.log(booking.quote.guidedRequestId, professionalProfile.id, "PROFESSIONAL", "Il professionista sta arrivando.");
    }
    await this.professionalMetricsService.touchActivity(professionalProfile.id);
    return { bookingId, onTheWayAt: now.toISOString() };
  }

  /**
   * Link per una consulenza video (Meet, Zoom, ecc.) su una prenotazione —
   * richiesta esplicita dell'utente per la consulenza online (CLAUDE.md
   * §1). Stesso pattern di updateProfessionalNote (stringa vuota = rimosso,
   * validazione URL già applicata lato Zod prima di arrivare qui), ma
   * visibile al cliente (a differenza della nota privata).
   */
  /**
   * Ora indicativa di arrivo scritta dopo l'accettazione, dal riquadro di
   * "Oggi" per i lavori di domani nella stessa fascia lunga
   * (docs/changelog/2026-11-11-fasce-ampie.md). Dentro la fascia, solo per un
   * lavoro ancora da fare; il cliente riceve "Arrivo tra le … e le …".
   */
  async updateArrivalTime(professionalUserId: string, bookingId: string, arrivalTime: string | null) {
    const professionalProfile = await this.prisma.professionalProfile.findUnique({ where: { userId: professionalUserId } });
    if (!professionalProfile) {
      throw new NotFoundException("Profilo professionista non trovato.");
    }
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: { quote: { select: { guidedRequestId: true, guidedRequest: { select: { category: { select: { slug: true } } } } } } },
    });
    if (!booking || booking.professionalProfileId !== professionalProfile.id) {
      throw new ForbiddenException("Questo lavoro non è tuo.");
    }
    if (booking.status !== "CONFIRMED" && booking.status !== "PENDING") {
      throw new BadRequestException("Puoi indicare l'ora di arrivo solo per un lavoro ancora da fare.");
    }
    // Babysitter e Dogsitter hanno già l'orario esatto (docs/changelog/2026-12-17-babysitter-orari-esatti.md).
    if (arrivalTime && isCareCategory(booking.quote?.guidedRequest?.category?.slug)) throw new BadRequestException(CARE_NO_ARRIVAL_ERROR);
    const problem = arrivalTimeProblem(booking.scheduledAt.toISOString(), booking.scheduledEndAt?.toISOString(), arrivalTime);
    if (problem) throw new BadRequestException(problem);
    if (booking.arrivalTime === arrivalTime) return { bookingId, arrivalTime };
    await this.prisma.booking.update({ where: { id: bookingId }, data: { arrivalTime } });
    if (arrivalTime) {
      await this.notificationsService.notify(booking.clientId, "BOOKING_ARRIVAL_TIME", {
        bookingId,
        guidedRequestId: booking.quote?.guidedRequestId,
        arrivalWindow: arrivalWindowText(arrivalTime, booking.scheduledAt.toISOString(), booking.scheduledEndAt?.toISOString()),
        // Online "ti contatta" invece di "arriva" (docs/changelog/2026-11-25-orari-di-arrivo-validi.md).
        serviceMode: booking.serviceMode ?? null,
      });
      if (booking.quote) {
        await this.timelineService.log(booking.quote.guidedRequestId, professionalProfile.id, "PROFESSIONAL", `${booking.serviceMode === "ONLINE" ? "Ora del contatto indicata" : "Ora di arrivo indicata"}: ${arrivalWindowText(arrivalTime, booking.scheduledAt.toISOString(), booking.scheduledEndAt?.toISOString())}.`);
      }
    }
    await this.professionalMetricsService.touchActivity(professionalProfile.id);
    return { bookingId, arrivalTime };
  }

  /**
   * Babysitter e Dogsitter: il cliente scrive chi chiamare in emergenza; nel
   * Dogsitter anche il veterinario e il permesso di portarci l'animale
   * (proposta 17, docs/changelog/2026-12-17-mestieri-di-cura-incontro-emergenze.md;
   * la babysitter dal 20/12/2026, docs/changelog/2026-12-20-emergenze-babysitter.md). Solo sul
   * suo lavoro non annullato e non terminato; il professionista li vede con gli
   * altri contatti.
   */
  async updateEmergency(clientId: string, bookingId: string, input: UpdateBookingEmergencyInput) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      select: { clientId: true, status: true, vetConsentAt: true, quote: { select: { guidedRequest: { select: { category: { select: { slug: true } } } } } } },
    });
    if (!booking || booking.clientId !== clientId) throw new ForbiddenException("Questo lavoro non è tuo.");
    const slug = booking.quote?.guidedRequest.category.slug;
    if (!emergencyInfoAsked(slug)) throw new BadRequestException("Il contatto di emergenza si scrive solo nei lavori di babysitter e dogsitter.");
    // Veterinario e permesso valgono solo per un animale: per la babysitter non si salvano mai.
    const withVet = vetInfoAsked(slug);
    const vetConsent = withVet && input.vetConsent;
    if (booking.status !== "PENDING" && booking.status !== "CONFIRMED") throw new BadRequestException("Questo lavoro è chiuso o annullato.");
    const emergency = {
      contactName: input.emergencyContactName.trim() || null,
      contactPhone: input.emergencyContactPhone || null,
      vetName: withVet ? input.vetName.trim() || null : null,
      vetPhone: withVet ? input.vetPhone || null : null,
    };
    await this.prisma.booking.update({
      where: { id: bookingId },
      data: {
        emergencyContactName: emergency.contactName,
        emergencyContactPhone: emergency.contactPhone,
        vetName: emergency.vetName,
        vetPhone: emergency.vetPhone,
        vetConsentAt: vetConsent ? (booking.vetConsentAt ?? new Date()) : null,
      },
    });
    return { bookingId, emergency: { ...emergency, vetConsent } };
  }

  async updateMeetingLink(professionalUserId: string, bookingId: string, meetingLink: string) {
    const professionalProfile = await this.prisma.professionalProfile.findUnique({ where: { userId: professionalUserId } });
    if (!professionalProfile) {
      throw new NotFoundException("Profilo professionista non trovato.");
    }

    const booking = await this.prisma.booking.findUnique({ where: { id: bookingId } });
    if (!booking || booking.professionalProfileId !== professionalProfile.id) {
      throw new ForbiddenException("Questo lavoro non è tuo.");
    }

    const trimmed = meetingLink.trim();
    await this.prisma.booking.update({ where: { id: bookingId }, data: { meetingLink: trimmed || null } });
    await this.professionalMetricsService.touchActivity(professionalProfile.id);
    return { bookingId, meetingLink: trimmed || null };
  }

  /**
   * Il professionista segnala un "Lavoro accettato" come terminato,
   * inserendo l'importo preciso — richiesta esplicita dell'utente: una
   * finestra dedicata (non un semplice cambio di stato) dove seguire le
   * voci del preventivo originale (QuoteItem, un range) ma con un prezzo
   * esatto, più eventuali voci aggiuntive non preventivate. Le QuoteItem
   * originali non vengono mai toccate: restano l'offerta di riferimento,
   * l'importo finale è un dato separato (BookingFinalItem).
   */
  async completeWithFinalAmount(professionalUserId: string, bookingId: string, input: CompleteBookingInput) {
    const professionalProfile = await this.prisma.professionalProfile.findUnique({ where: { userId: professionalUserId } });
    if (!professionalProfile) {
      throw new NotFoundException("Profilo professionista non trovato.");
    }

    const job = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        quote: { include: { items: { orderBy: { position: "asc" } } } },
        recurringJob: { select: { quote: { include: { items: { orderBy: { position: "asc" } } } } } },
        extraItems: { select: { name: true, priceEurCents: true, status: true } },
      },
    });
    if (!job || job.professionalProfileId !== professionalProfile.id) {
      throw new ForbiddenException("Questo lavoro non è tuo.");
    }
    // Visita di un lavoro ricorrente: voci e prezzo sono quelli del preventivo accettato per la serie.
    const booking = { ...job, quote: job.quote ?? job.recurringJob?.quote ?? null };
    if (booking.status !== "CONFIRMED") {
      throw new BadRequestException("Solo un lavoro fissato può essere segnato come terminato.");
    }
    // Mai prima del giorno dell'appuntamento senza la conferma del cliente
    // (§311, collaudo F-01): il saldo si addebiterebbe prima del lavoro. Con
    // la conferma sì, e la data del lavoro diventa quella vera
    // (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md).
    const early = startsAfterToday(booking.scheduledAt);
    if (early && !booking.clientConfirmedCompletedAt && !booking.withdrawnAt) {
      throw new BadRequestException(EARLY_COMPLETION_NEEDS_CLIENT);
    }
    // Finito prima dell'ultimo giorno di un lavoro su più giorni: i giorni
    // dopo si liberano e il cliente lo sa (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md).
    const later = early ? null : laterJobDays(booking.scheduledAt, booking.scheduledEndAt, undefined, booking.skippedDays);
    // "Interrompi il lavoro" (docs/changelog/2026-12-09-lavori-piu-giorni-interrompere.md):
    // solo un lavoro su più giorni già cominciato, sempre con il motivo.
    // Dopo il ripensamento del cliente si chiude sempre così, anche un lavoro di
    // un giorno solo (docs/changelog/2026-12-23-ripensamento-14-giorni-recedi.md).
    const withdrawn = !!booking.withdrawnAt;
    const interrupted = input.interrupted === true || withdrawn;
    if (interrupted && !withdrawn && (early || !jobDayOf(booking.scheduledAt, booking.scheduledEndAt, wallClockToday().toISOString().slice(0, 10), booking.skippedDays))) {
      throw new BadRequestException(INTERRUPT_ONLY_STARTED);
    }

    // Dichiarazione sull'importo (DAC7, docs/CHANGELOG.md §246): il testo
    // dipende dal tipo fiscale; se nel frattempo è cambiato il professionista
    // deve rileggerlo, mai salvare una versione che non ha visto.
    const fiscal = await this.prisma.professionalFiscalProfile.findUnique({ where: { professionalProfileId: professionalProfile.id }, select: { entityType: true } });
    const declaration = completionDeclaration(fiscal?.entityType);
    if (input.declarationVersion !== declaration.version) {
      throw new BadRequestException("La pagina non è aggiornata: chiudi e riapri \"Lavoro terminato\".");
    }

    const finalAmountEurCents = input.items.reduce((sum, item) => sum + item.priceEurCents, 0);
    // Voci aggiunte o totale fuori dal preventivo vanno motivate
    // (docs/CHANGELOG.md §163): stessa regola del modulo, mai fidarsi del client.
    const extraItems = job.extraItems ?? [];
    // Le voci accettate dal cliente con "Aggiungi al lavoro" valgono come preventivate
    // (docs/changelog/2026-12-10-lavori-aggiungi-al-lavoro.md).
    const deviation = completionDeviation(quotedWithAcceptedExtras(booking.quote?.items ?? [], extraItems), input.items);
    const changeReason = input.changeReason?.trim() || null;
    if (interrupted && !changeReason) {
      throw new BadRequestException(withdrawn ? "Scrivi cosa hai fatto finora: lo legge il cliente." : "Scrivi perché il lavoro si ferma: lo legge il cliente.");
    }
    if (withdrawn && deviation && (deviation.direction === "ABOVE" || deviation.addedItemNames.length > 0)) {
      throw new BadRequestException(WITHDRAWN_ABOVE_QUOTE);
    }
    if (deviation?.needsReason && !changeReason) {
      throw new BadRequestException(`${completionDeviationText(deviation)}: spiega il motivo prima di confermare.`);
    }
    const reasonKept = interrupted || deviation?.needsReason ? changeReason : null;

    await this.prisma.$transaction([
      // Voci aggiunte a cui il cliente non ha risposto: con il lavoro chiuso non valgono più.
      ...(extraItems.some((item) => item.status === "PROPOSED")
        ? [this.prisma.bookingExtraItem.updateMany({ where: { bookingId, status: "PROPOSED" }, data: { status: "WITHDRAWN", answeredAt: new Date() } })]
        : []),
      this.prisma.bookingFinalItem.deleteMany({ where: { bookingId } }),
      this.prisma.bookingFinalItem.createMany({
        data: input.items.map((item) => ({ bookingId, name: item.name, priceEurCents: item.priceEurCents })),
      }),
      this.prisma.booking.update({
        where: { id: bookingId },
        data: {
          status: "COMPLETED",
          finalAmountEurCents,
          professionalCompletionPhotoUrls: input.photoUrls,
          professionalCompletionNote: input.note?.trim() || null,
          professionalCompletedAt: new Date(),
          completionChangeReason: reasonKept,
          ...(interrupted ? { interruptedAt: new Date() } : {}),
          completionDeclarationAcceptedAt: new Date(),
          completionDeclarationVersion: declaration.version,
          // Fatto prima del giorno fissato: in agenda, fatture e conteggi vale oggi.
          ...(early ? earlyCompletionDates(booking.scheduledAt, booking.scheduledEndAt, booking.earlyCompletionAskedAt ?? new Date()) : {}),
          ...(later && booking.scheduledEndAt ? { scheduledEndAt: jobEndOn(booking.scheduledEndAt, later.today) } : {}),
          // Un'altra data ancora in sospeso (anche "Serve un giorno in più") non serve più.
          ...(booking.rescheduleRequestedAt ? { rescheduleRequestedAt: null, rescheduleProposedBy: null, rescheduleReminderAt: null, rescheduleLastCallAt: null, rescheduleRounds: 0 } : {}),
        },
      }),
      ...(booking.rescheduleRequestedAt && job.quote
        ? [this.prisma.quote.update({ where: { id: job.quote.id }, data: { clientProposedDate: null, clientProposedEndDate: null, clientProposedNote: null, professionalCounterNote: null } })]
        : []),
    ]);

    // Importo diverso dal preventivo: il motivo arriva al cliente nella
    // notifica, nell'email e in chat (richiesta esplicita dell'utente, docs/CHANGELOG.md §228).
    const clientReason = reasonKept;
    // Pagato online: nell'email la stessa data per il rimborso di "Com'è andata?" in Tocca a te
    // (docs/changelog/2026-12-02-email-e-tocca-a-te.md, sì di Luca del 9/12). Col pagamento diretto il sito non rimborsa.
    let refundDeadline: string | null = null;
    const onlinePayment = await this.prisma.jobPayment.findUnique({ where: { bookingId }, select: { paymentMethod: true } });
    if (onlinePayment?.paymentMethod === "MANOVIA") {
      const closed = await this.prisma.booking.findUnique({
        where: { id: bookingId },
        select: { status: true, scheduledAt: true, scheduledEndAt: true, professionalCompletedAt: true, clientConfirmedCompletedAt: true, issue: { select: { id: true } } },
      });
      refundDeadline = closed ? (jobIssueRefundDeadline({ ...closed, hasIssue: closed.issue !== null })?.toISOString() ?? null) : null;
    }
    // "Com'è andata?" con i due pulsanti nell'email solo se nel riquadro "Tocca a te" c'è davvero
    // quella voce (stesso calcolo, docs/changelog/2026-12-10-email-terminato-pulsanti.md, sì di Luca del 10/12).
    const confirmToDo = interrupted
      ? undefined
      : await this.clientToDosOfBooking(booking.clientId, bookingId)
          .then((todos) => todos.find((todo) => todo.kind === "CONFIRM_DONE"))
          .catch(() => undefined);
    await this.notificationsService.notify(booking.clientId, "JOB_COMPLETED", {
      ...(refundDeadline ? { refundDeadline } : {}),
      ...(confirmToDo ? { confirmAsked: true, ...(confirmToDo.problemLabel ? { problemAllowed: true } : {}) } : {}),
      bookingId,
      finalAmountEurCents,
      guidedRequestId: booking.quote?.guidedRequestId,
      ...(clientReason ? { changeReason: clientReason } : {}),
      ...(later ? { freedDays: jobDaysText(later.days) } : {}),
      ...(interrupted ? { interrupted: true } : {}),
      ...(withdrawn ? { withdrawal: true } : {}),
    });

    if (booking.quote && early) {
      await this.timelineService.log(
        booking.quote.guidedRequestId,
        professionalProfile.id,
        "PROFESSIONAL",
        `Il lavoro era fissato per ${formatSlotForTimeline(booking.scheduledAt, booking.scheduledEndAt)} ed è stato fatto prima: vale la data di oggi.`,
      );
    }
    if (booking.quote && later) {
      await this.timelineService.log(
        booking.quote.guidedRequestId,
        professionalProfile.id,
        "PROFESSIONAL",
        interrupted
          ? `Il professionista ha interrotto il lavoro: ${jobDaysText(later.days)} non servono più. Motivo: "${changeReason}"`
          : `Il lavoro è finito prima del previsto: ${jobDaysText(later.days)} non servono più.`,
      );
    }
    if (booking.quote) {
      const totalEuro = formatEurCents(finalAmountEurCents);
      await this.timelineService.log(
        booking.quote.guidedRequestId,
        professionalProfile.id,
        "PROFESSIONAL",
        `Il professionista ha segnalato il lavoro come terminato. Importo finale: ${totalEuro}.${clientReason ? ` Diverso dal preventivo perché: "${clientReason}"` : ""}`,
      );
    }

    // Metriche di affidabilità (CLAUDE.md §15, eventi 4+6): lavoro
    // completato con importo esatto conta sia come lavoro concluso sia
    // come appuntamento onorato.
    await this.professionalMetricsService.recordJobCompleted(professionalProfile.id);
    await this.professionalMetricsService.recordAppointmentOutcome(professionalProfile.id, true);

    // Pagamento del lavoro (CLAUDE.md §88) — creato solo ora, il primo
    // momento in cui l'importo lordo reale è noto (un preventivo ha solo un
    // range stimato). Default DIRECT/in attesa di conferma del cliente,
    // mai bloccante: nessun professionista deve dipendere da Stripe Connect
    // configurato per poter chiudere un lavoro.
    const online = await this.jobPaymentsService.createOnCompletion({
      bookingId,
      grossAmountEurCents: finalAmountEurCents,
      reportedByUserId: professionalUserId,
      alreadyConfirmedByClient: booking.clientConfirmedCompletedAt !== null,
      // Saldo sulla carta dell'acconto solo dentro il preventivo accettato: niente voci nuove né totale sopra il massimo (§267).
      autoChargeBalance: balanceAutoChargeAllowed(deviation),
      // Sopra il minimo del preventivo: 48 ore al cliente prima della carta (decisione di Luca del 13/11).
      // Anche se il cliente aveva già confermato "Lavoro terminato": il prezzo lo vede ora.
      // Interrotto a metà: il cliente ha sempre 48 ore per dire se l'importo va bene.
      waitForClient: interrupted || (!!deviation && balanceChargeWaitsForClient(deviation.totalEurCents, deviation.quoteMinEurCents)),
    });
    // Pagamento online (§168): il cliente paga il saldo sull'importo finale.
    if (online && online.balanceDueEurCents > 0) {
      await this.notificationsService.notify(booking.clientId, "JOB_BALANCE_DUE", {
        bookingId,
        guidedRequestId: booking.quote?.guidedRequestId,
        amountEurCents: online.balanceDueEurCents,
        audience: "CLIENT",
        ...(online.autoChargeAt
          ? { autoChargeAt: online.autoChargeAt.toISOString(), finalAmountEurCents, ...(booking.clientConfirmedCompletedAt ? { clientConfirmed: true } : {}) }
          : {
              // Il conto nell'email "Paga il saldo": preventivo accettato, prezzo finale, già pagato
              // (Luca, 20/12/2026, docs/changelog/2026-12-20-scritte-pagamenti-quinto-giro.md).
              finalAmountEurCents,
              ...(typeof online.paidEurCents === "number" ? { paidEurCents: online.paidEurCents } : {}),
              // Fino a quando si può segnalare prima che il già pagato passi al professionista (Luca, 22/12/2026).
              ...(online.releaseDueAt ? { releaseDueAt: online.releaseDueAt.toISOString() } : {}),
              ...(deviation && deviation.quoteMaxEurCents !== null ? { quoteMinEurCents: deviation.quoteMinEurCents, quoteMaxEurCents: deviation.quoteMaxEurCents } : {}),
              // Perché il saldo non parte da solo dalla carta: l'email "Paga il saldo" lo dice (Luca, 20/12/2026).
              ...(deviation?.direction === "ABOVE" ? { aboveQuote: true } : deviation && deviation.addedItemNames.length > 0 ? { newItems: true } : {}),
            }),
      });
    }

    return { bookingId, status: "COMPLETED" as const, finalAmountEurCents };
  }

  /**
   * "Lavoro terminato" del professionista prima del giorno fissato
   * (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md): il lavoro
   * non si chiude, si chiede al cliente di confermare che è già stato fatto.
   * Appena conferma, il professionista chiude con l'importo come sempre.
   */
  async askEarlyCompletion(professionalUserId: string, bookingId: string) {
    const professionalProfile = await this.prisma.professionalProfile.findUnique({ where: { userId: professionalUserId }, select: { id: true } });
    if (!professionalProfile) throw new NotFoundException("Profilo professionista non trovato.");
    const booking = await this.prisma.booking.findUnique({ where: { id: bookingId }, include: { quote: { select: { guidedRequestId: true } } } });
    if (!booking || booking.professionalProfileId !== professionalProfile.id) throw new ForbiddenException("Questo lavoro non è tuo.");
    if (booking.status !== "CONFIRMED") throw new BadRequestException("Solo un lavoro fissato può essere segnato come terminato.");
    if (!startsAfterToday(booking.scheduledAt)) throw new BadRequestException("È il giorno del lavoro: premi \"Lavoro terminato\" e scrivi l'importo.");
    if (booking.recurringJobId) throw new BadRequestException("Per un lavoro ricorrente segna terminata la visita nel suo giorno.");
    if (booking.clientConfirmedCompletedAt) throw new BadRequestException("Il cliente ha già confermato: premi \"Lavoro terminato\" e scrivi l'importo.");
    if (booking.earlyCompletionAskedAt) throw new BadRequestException("Hai già chiesto al cliente di confermare: aspetta la sua risposta.");
    const asked = await this.prisma.booking.updateMany({
      where: { id: bookingId, status: "CONFIRMED", earlyCompletionAskedAt: null, clientConfirmedCompletedAt: null },
      data: { earlyCompletionAskedAt: new Date() },
    });
    if (asked.count === 0) throw new ConflictException("Il lavoro è cambiato: ricarica la pagina.");
    await this.notificationsService.notify(booking.clientId, "JOB_EARLY_DONE_ASKED", {
      bookingId,
      guidedRequestId: booking.quote?.guidedRequestId ?? null,
      scheduledAt: booking.scheduledAt.toISOString(),
    });
    if (booking.quote) {
      await this.timelineService.log(
        booking.quote.guidedRequestId,
        professionalProfile.id,
        "PROFESSIONAL",
        `Il professionista dice che il lavoro è già finito, prima della data fissata (${formatSlotForTimeline(booking.scheduledAt, booking.scheduledEndAt)}): chiede al cliente di confermarlo.`,
      );
    }
    await this.professionalMetricsService.touchActivity(professionalProfile.id);
    return { bookingId };
  }

  /**
   * Il cliente conferma dal proprio lato che il lavoro è davvero terminato
   * (richiesta esplicita dell'utente: "servono i completed da entrambi") —
   * in origine possibile solo dopo che il professionista aveva già
   * completato il proprio lato, richiesta esplicita successiva
   * dell'utente ("il cliente deve poter cliccare su lavoro terminato a
   * prescindere se il professionista l'abbia già cliccato o no") ha
   * rimosso quella dipendenza d'ordine: il cliente può confermare su
   * qualunque prenotazione ancora attiva (`CONFIRMED`) o già completata
   * dal professionista (`COMPLETED`), una sola volta. La recensione resta
   * comunque bloccata finché `status` non è davvero `COMPLETED`
   * (`ReviewsService.create`, controllo indipendente da questo campo — non
   * toccato: "recensione solo da prenotazione confermata/completata",
   * CLAUDE.md §8, regola di business separata da "chi ha cliccato prima").
   */
  async clientConfirmComplete(clientId: string, bookingId: string, input: ClientConfirmCompleteInput) {
    const booking = await this.prisma.booking.findUnique({ where: { id: bookingId }, include: { quote: true } });
    if (!booking || booking.clientId !== clientId) {
      throw new ForbiddenException("Questo lavoro non è tuo.");
    }
    if (booking.status !== "CONFIRMED" && booking.status !== "COMPLETED") {
      throw new BadRequestException("Puoi segnare come terminato solo un lavoro fissato.");
    }
    if (booking.clientConfirmedCompletedAt) {
      throw new ForbiddenException("Hai già confermato il completamento di questo lavoro.");
    }
    // Ci ha ripensato a lavoro iniziato: prima la cifra del professionista, poi la conferma.
    if (booking.status === "CONFIRMED" && booking.withdrawnAt) throw new BadRequestException(WITHDRAWN_ALREADY);
    // Prima del giorno fissato solo se il professionista ha chiesto la conferma
    // (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md): la conferma
    // del cliente apre la recensione, e senza questo controllo bastava
    // chiamare l'API per recensire un lavoro non ancora fatto (Security Review
    // del 30/11, docs/changelog/2026-12-01-correzioni-security-review.md).
    if (booking.status === "CONFIRMED" && startsAfterToday(booking.scheduledAt) && !booking.earlyCompletionAskedAt) {
      throw new BadRequestException("Il lavoro è fissato per un altro giorno: potrai confermarlo dopo l'appuntamento.");
    }
    // Lavoro su più giorni: solo dall'ultimo giorno, finché il professionista
    // non l'ha chiuso, perché con il pagamento diretto la conferma vale come
    // "ho pagato" (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md).
    if (booking.status === "CONFIRMED" && laterJobDays(booking.scheduledAt, booking.scheduledEndAt, undefined, booking.skippedDays)) {
      throw new BadRequestException("Il lavoro dura ancora qualche giorno: potrai confermarlo l'ultimo giorno.");
    }

    await this.prisma.booking.update({
      where: { id: bookingId },
      data: { clientConfirmedCompletedAt: new Date(), clientCompletionPhotoUrls: input.photoUrls, clientCompletionNote: input.note?.trim() || null },
    });

    if (booking.quote) {
      await this.timelineService.log(
        booking.quote.guidedRequestId,
        booking.professionalProfileId,
        "CLIENT",
        "Il cliente ha confermato che il lavoro è terminato.",
      );
    }
    // Il professionista lo sa subito, non solo dal promemoria dei giorni
    // dopo (collaudo A-17): tocca a lui chiudere con l'importo finale.
    if (booking.status === "CONFIRMED") {
      const professional = await this.prisma.professionalProfile.findUnique({ where: { id: booking.professionalProfileId }, select: { userId: true } });
      if (professional) {
        await this.notificationsService.notify(professional.userId, "JOB_CLOSE_REMINDER", {
          bookingId,
          guidedRequestId: booking.quote?.guidedRequestId ?? null,
          immediate: true,
        });
      }
    }

    // Conferma anche il pagamento DIRECT (CLAUDE.md §88) — la stessa
    // conferma "lavoro terminato" vale come conferma di aver pagato
    // direttamente il professionista, coerente col flusso già esistente
    // (nessun passaggio separato richiesto al cliente). No-op se il
    // pagamento è già passato a MANOVIA o non esiste ancora.
    await this.jobPaymentsService.confirmDirect(bookingId, clientId);

    return { bookingId };
  }

  /**
   * Il professionista annulla un intervento già confermato, con una nota
   * facoltativa per il cliente (richiesta esplicita dell'utente) — distinto
   * da cancelForClient (nessuna nota lì, il cliente non deve spiegazioni al
   * professionista) e dal generico updateStatus (usato dal calendario, senza
   * nota).
   */
  /**
   * Con una segnalazione aperta (in chat o col nostro team) il professionista
   * non annulla il lavoro: annullarlo rimborserebbe l'acconto e chiuderebbe la
   * strada alla decisione (docs/changelog/2026-12-10-tempi-segnalazioni-migliorie.md).
   */
  private async assertNoOpenIssue(bookingId: string): Promise<void> {
    const issue = await this.prisma.jobIssue.findUnique({ where: { bookingId }, select: { status: true } });
    if (issue && (issue.status === "CHAT" || issue.status === "OPEN")) {
      throw new BadRequestException(CANCEL_WITH_OPEN_ISSUE);
    }
  }

  async cancelByProfessional(professionalUserId: string, bookingId: string, input: CancelBookingByProfessionalInput) {
    const professionalProfile = await this.prisma.professionalProfile.findUnique({ where: { userId: professionalUserId } });
    if (!professionalProfile) {
      throw new NotFoundException("Profilo professionista non trovato.");
    }

    const job = await this.prisma.booking.findUnique({ where: { id: bookingId }, include: { quote: true, recurringJob: { select: { quote: true, stoppedAt: true } } } });
    if (!job || job.professionalProfileId !== professionalProfile.id) {
      throw new ForbiddenException("Questo lavoro non è tuo.");
    }
    const booking = { ...job, quote: job.quote ?? job.recurringJob?.quote ?? null };
    if (booking.status === "COMPLETED" || booking.status === "CANCELED") {
      throw new ForbiddenException("Questo lavoro è già chiuso.");
    }

    // Dal secondo giorno di un lavoro su più giorni non si annulla più (con
    // l'acconto tutto rimborsato): si interrompe scrivendo il lavoro fatto
    // (docs/changelog/2026-12-09-lavori-piu-giorni-interrompere.md).
    if (booking.status === "CONFIRMED" && pastFirstJobDay(booking.scheduledAt, booking.scheduledEndAt, undefined, booking.skippedDays)) {
      throw new BadRequestException(CANCEL_STARTED_MULTI_DAY);
    }
    await this.assertNoOpenIssue(bookingId);
    const cancellationNote = input.note?.trim() || null;
    // Visita di un lavoro ricorrente: "Salta questa volta", la serie continua
    // (docs/changelog/2026-11-09-lavori-ricorrenti.md).
    const recurringSkip = job.recurringJobId !== null && !job.recurringJob?.stoppedAt;
    // Un lavoro annullato non passa più i contatti, neanche nella nota
    // dell'annullamento (Security Review del 30/11,
    // docs/changelog/2026-12-01-correzioni-security-review.md). Una visita
    // saltata lascia attiva la serie: lì i contatti valgono ancora.
    const noteContact = !recurringSkip && cancellationNote ? chatContactKind(cancellationNote) : null;
    if (noteContact) throw new BadRequestException(cancelNoteContactMessage(noteContact));
    await this.prisma.booking.update({
      where: { id: bookingId },
      data: { status: "CANCELED", cancellationNote, canceledBy: "PROFESSIONAL", canceledAt: new Date(), ...(recurringSkip ? { skippedAt: new Date() } : {}) },
    });
    // Lavoro pagato online (§168): l'acconto torna al cliente.
    const onlineRefundEurCents = (await this.jobPaymentsService.refundOnCancel(bookingId, professionalUserId)) || 0;

    await this.notificationsService.notify(booking.clientId, "BOOKING_CANCELED_BY_PROFESSIONAL", {
      bookingId,
      cancellationNote,
      // L'email dice che l'acconto pagato online torna, con la cifra (Luca, 20/12/2026).
      ...(onlineRefundEurCents > 0 ? { onlineRefundEurCents } : {}),
      guidedRequestId: booking.quote?.guidedRequestId,
      // Per il pulsante "Scrivi in chat" dell'email (Luca, 21/12/2026).
      chatProfessionalProfileId: professionalProfile.id,
      ...(recurringSkip ? { recurringSkip: true, scheduledAt: booking.scheduledAt.toISOString() } : {}),
    });

    // Metriche di affidabilità (CLAUDE.md §15, evento 7): azione del
    // professionista — CANCELED non conta come appuntamento onorato/mancato
    // (evento 6, deciso esplicitamente), ma resta comunque "attività".
    await this.professionalMetricsService.touchActivity(professionalProfile.id);

    if (booking.quote) {
      await this.timelineService.log(
        booking.quote.guidedRequestId,
        professionalProfile.id,
        "PROFESSIONAL",
        `${recurringSkip ? `Il professionista ha saltato la visita del ${formatSlotForTimeline(booking.scheduledAt, booking.scheduledEndAt)}: le altre restano.` : "Il professionista ha annullato il lavoro."}${cancellationNote ? ` Nota: "${cancellationNote}"` : ""}`,
      );
    }

    return { bookingId, status: "CANCELED" as const };
  }

  /**
   * Il cliente annulla una propria prenotazione ancora attiva (PENDING o
   * CONFIRMED). Prima di questo endpoint un cliente che prenotava
   * direttamente una fascia dall'agenda pubblica (bookAgendaSlot) non aveva
   * alcun modo di disdire — solo il professionista poteva farlo.
   */
  async cancelForClient(clientId: string, bookingId: string, opts: { accountClosed?: boolean; withdraw?: boolean } = {}) {
    const job = await this.prisma.booking.findUnique({ where: { id: bookingId }, include: { quote: { include: { items: { select: { priceMinEurCents: true, priceMaxEurCents: true } } } }, recurringJob: { select: { quote: true, stoppedAt: true } } } });
    if (!job || job.clientId !== clientId) {
      throw new ForbiddenException("Questo lavoro non è tuo.");
    }
    // Visita di un lavoro ricorrente dopo la prima: niente preventivo suo, vale quello della serie.
    const booking = { ...job, quote: job.quote ?? job.recurringJob?.quote ?? null };
    const recurringSkip = job.recurringJobId !== null && !job.recurringJob?.stoppedAt && !opts.accountClosed && !opts.withdraw;
    // Annullare nei 14 giorni è il ripensamento di legge, qualunque pulsante si prema
    // (docs/changelog/2026-12-23-ripensamento-14-giorni-recedi.md). Saltare una visita no: il lavoro continua.
    const now = new Date();
    const withdrawal = !opts.accountClosed && !recurringSkip && canWithdraw(booking, now);
    if (booking.status !== "PENDING" && booking.status !== "CONFIRMED") {
      throw new ForbiddenException("Questo lavoro non si può più annullare.");
    }
    // Cominciato l'appuntamento non si annulla più (§346): prima si poteva
    // anche a lavoro fatto, e con l'acconto online tornavano i soldi.
    if (booking.scheduledAt.getTime() <= wallClockNow().getTime()) {
      throw new ForbiddenException(CLIENT_CANCEL_TOO_LATE);
    }

    // Nei 14 giorni del ripensamento annullare è un diritto: non conta come
    // annullamento all'ultimo e l'acconto torna sempre (Luca, 23/12/2026,
    // docs/changelog/2026-12-23-ripensamento-14-giorni-soldi.md).
    // Dentro il preavviso scelto dal professionista (§347) si può ancora
    // annullare, ma resta segnato: lo vede il professionista. L'acconto
    // online resta a lui solo se l'aveva scritto nel preventivo (§348).
    // Spostamento chiesto dal professionista e ancora senza risposta: annullare
    // non costa nulla al cliente (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md).
    const late = isLateCancellation(booking.scheduledAt, booking.cancellationNoticeHours, new Date(), booking.withdrawalUntil) && !proposedByProfessionalFirst(booking);
    await this.prisma.booking.update({
      where: { id: bookingId },
      data: {
        status: "CANCELED",
        canceledBy: "CLIENT",
        canceledAt: now,
        canceledLate: late,
        ...(withdrawal ? { withdrawnAt: now } : {}),
        ...(recurringSkip ? { skippedAt: new Date() } : {}),
        // Account chiuso: niente più indirizzo né telefono per il professionista (collaudo B-01).
        ...(opts.accountClosed
          ? { cancellationNote: CLIENT_ACCOUNT_CLOSED_NOTE, street: null, houseNumber: null, addressExtra: null, recipientPhone: null, emergencyContactName: null, emergencyContactPhone: null, vetName: null, vetPhone: null, vetConsentAt: null }
          : {}),
      },
    });
    // Tranne se il cliente non ha mai avuto il tempo di annullare gratis (docs/changelog/2026-11-13-annullare-pagina-aperta.md).
    const keptEurCents = late && depositKeptOnLateCancel(job.quote?.lateCancelKeepsDeposit, job.acceptedTerms) ? await this.jobPaymentsService.keepDepositOnLateCancel(bookingId, quotePriceTotals(job.quote?.items ?? []).totalMinEurCents, clientId) : 0;
    // Lavoro pagato online (§168): altrimenti l'acconto torna al cliente.
    const refundEurCents = keptEurCents === 0 ? (await this.jobPaymentsService.refundOnCancel(bookingId, clientId)) || 0 : 0;
    if (withdrawal) {
      await this.sendWithdrawalReceipt(clientId, bookingId, booking.quote?.guidedRequestId ?? null, now, { started: false, refundEurCents });
    }
    // Prima il professionista non veniva avvisato; l'email toglie anche
    // l'evento dal calendario (docs/CHANGELOG.md §235).
    const professional = await this.prisma.professionalProfile.findUnique({ where: { id: booking.professionalProfileId }, select: { userId: true } });
    if (professional) {
      await this.notificationsService.notify(professional.userId, "BOOKING_CANCELED_BY_CLIENT", {
        bookingId,
        guidedRequestId: booking.quote?.guidedRequestId,
        ...(late ? { lateNotice: cancellationNoticeLabel(booking.cancellationNoticeHours) } : {}),
        ...(keptEurCents > 0 ? { keptDepositEurCents: keptEurCents } : {}),
        ...(opts.accountClosed ? { clientAccountClosed: true } : {}),
        ...(withdrawal ? { withdrawal: true, withdrawnAt: now.toISOString(), refundBy: withdrawalRefundBy(now).toISOString() } : {}),
        ...(recurringSkip ? { recurringSkip: true, scheduledAt: booking.scheduledAt.toISOString() } : {}),
      });
    }
    if (booking.quote && opts.accountClosed) {
      await this.timelineService.log(booking.quote.guidedRequestId, booking.professionalProfileId, "CLIENT", "Il cliente ha chiuso l'account: l'appuntamento è annullato.");
    } else if (booking.quote) {
      const note = late
        ? ` con meno di ${cancellationNoticeLabel(booking.cancellationNoticeHours)} di preavviso${keptEurCents > 0 ? `: ${formatEurCents(keptEurCents)} di quanto pagato online restano al professionista` : ""}`
        : "";
      await this.timelineService.log(
        booking.quote.guidedRequestId,
        booking.professionalProfileId,
        "CLIENT",
        recurringSkip ? `Il cliente ha saltato la visita del ${formatSlotForTimeline(booking.scheduledAt, booking.scheduledEndAt)}${note}: le altre restano.` : withdrawal ? "Il cliente ci ha ripensato entro i 14 giorni (recesso): il lavoro è annullato." : `Il cliente ha annullato il lavoro${note}.`,
      );
    }
    return { bookingId, status: "CANCELED" as const, keptDepositEurCents: keptEurCents };
  }

  /**
   * "Recedi dal contratto qui" (art. 54-bis,
   * docs/changelog/2026-12-23-ripensamento-14-giorni-recedi.md). Prima
   * dell'inizio è un annullamento con tutto rimborsato. A lavoro iniziato vale
   * subito, ma il lavoro resta aperto: il professionista scrive quanto vale la
   * parte fatta e il resto torna al cliente. Un lavoro ricorrente si ferma tutto.
   */
  async withdrawForClient(clientId: string, bookingId: string, now: Date = new Date()): Promise<{ bookingId: string; status: string; withdrawnAt: string }> {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        quote: { select: { guidedRequestId: true } },
        recurringJob: { select: { id: true, stoppedAt: true, quote: { select: { guidedRequestId: true } } } },
        professionalProfile: { select: { userId: true } },
      },
    });
    if (!booking || booking.clientId !== clientId) throw new ForbiddenException("Questo lavoro non è tuo.");
    // Doppio tocco: la prima volta è già valsa.
    if (booking.withdrawnAt) return { bookingId, status: booking.status, withdrawnAt: booking.withdrawnAt.toISOString() };
    if (!canWithdraw(booking, now)) throw new BadRequestException(WITHDRAW_NOT_POSSIBLE);

    if (booking.recurringJob && !booking.recurringJob.stoppedAt) await this.recurringJobsService?.stopSeries(booking.recurringJob.id, "CLIENT", bookingId);
    // "Il lavoro è già finito?" chiesto prima della data: qualcosa è già stato fatto, si paga quella parte.
    if (booking.scheduledAt.getTime() > wallClockNow(now).getTime() && !booking.earlyCompletionAskedAt) {
      const canceled = await this.cancelForClient(clientId, bookingId, { withdraw: true });
      return { bookingId, status: canceled.status, withdrawnAt: now.toISOString() };
    }

    const claimed = await this.prisma.booking.updateMany({
      where: { id: bookingId, status: { in: ["CONFIRMED", "PENDING"] }, withdrawnAt: null, clientConfirmedCompletedAt: null },
      data: { withdrawnAt: now, interruptRequestedAt: booking.interruptRequestedAt ?? now, interruptReminderAt: null },
    });
    if (claimed.count === 0) throw new BadRequestException(WITHDRAW_NOT_POSSIBLE);
    const guidedRequestId = booking.quote?.guidedRequestId ?? booking.recurringJob?.quote.guidedRequestId ?? null;
    await this.notificationsService.notify(booking.professionalProfile.userId, "JOB_INTERRUPT_REQUESTED", {
      bookingId,
      guidedRequestId,
      withdrawal: true,
      withdrawnAt: now.toISOString(),
      refundBy: withdrawalRefundBy(now).toISOString(),
    });
    await this.sendWithdrawalReceipt(clientId, bookingId, guidedRequestId, now, { started: true, refundEurCents: 0 });
    if (guidedRequestId) {
      await this.timelineService.log(
        guidedRequestId,
        booking.professionalProfileId,
        "CLIENT",
        "Il cliente ci ha ripensato entro i 14 giorni (recesso): il lavoro si ferma e paga solo la parte già fatta.",
      );
    }
    return { bookingId, status: "CONFIRMED", withdrawnAt: now.toISOString() };
  }

  /** Ricevuta del recesso con contenuto, data e ora (art. 54-bis c. 6): email che non si spegne. */
  private async sendWithdrawalReceipt(clientId: string, bookingId: string, guidedRequestId: string | null, at: Date, info: { started: boolean; refundEurCents: number }): Promise<void> {
    const payment = await this.prisma.jobPayment.findUnique({ where: { bookingId }, select: { paymentMethod: true, paidEurCents: true } });
    await this.notificationsService.notify(clientId, "JOB_WITHDRAWAL_RECEIVED", {
      bookingId,
      guidedRequestId,
      audience: "CLIENT",
      sentAt: at.toISOString(),
      refundBy: withdrawalRefundBy(at).toISOString(),
      started: info.started,
      paidOnline: payment?.paymentMethod === "MANOVIA" && payment.paidEurCents > 0,
      refundEurCents: info.refundEurCents,
    });
  }

  /** Evento del calendario per il cliente: link di Google Calendar e file .ics, con lo stesso UID delle email. */
  async calendarForClient(clientUserId: string, bookingId: string): Promise<{ googleUrl: string | null; icsUrl: string | null }> {
    const booking = await this.prisma.booking.findUnique({ where: { id: bookingId }, include: BOOKING_CALENDAR_INCLUDE });
    if (!booking) throw new NotFoundException("Lavoro non trovato.");
    if (booking.clientId !== clientUserId) throw new ForbiddenException("Questo lavoro non è tuo.");
    if (booking.status === "CANCELED") throw new BadRequestException("Questo lavoro è stato annullato.");
    const calendar = bookingCalendar(booking, "client");
    // Link vero al file per iPhone (docs/changelog/2026-11-10-calendario-iphone.md).
    return { googleUrl: calendar.calendarUrl, icsUrl: calendar.icsUrl };
  }

  /** File .ics aperto dal link firmato, senza accesso: riletto ogni volta, così un appuntamento spostato o annullato non torna com'era. */
  async calendarIcsFromLink(token: string): Promise<string | null> {
    const link = readBookingIcsToken(token);
    if (!link) return null;
    const booking = await this.prisma.booking.findUnique({ where: { id: link.bookingId }, include: BOOKING_CALENDAR_INCLUDE });
    if (!booking || booking.status === "CANCELED") return null;
    return bookingCalendar(booking, link.role).attachment.content;
  }

  /**
   * Riapertura di un appuntamento annullato (collaudo F-08, miglioria
   * approvata da Luca il 30/10/2026): chi l'ha annullato chiede di
   * riaprirlo e l'altro accetta o rifiuta. Prima tornava valido subito,
   * anche se l'altro aveva già preso altri impegni.
   */
  async reopenBooking(userId: string, bookingId: string) {
    const { booking, requester } = await this.loadReopenable(userId, bookingId, "request");
    if (booking.reopenRequestedAt) throw new BadRequestException("Hai già chiesto di riaprirlo: aspetta la risposta.");
    await this.assertCanReopen(booking);
    await this.prisma.booking.update({ where: { id: bookingId }, data: { reopenRequestedAt: new Date(), reopenRequestedBy: requester } });
    const byClient = requester === "CLIENT";
    await this.notificationsService.notify(byClient ? booking.professionalProfile.userId : booking.clientId, "BOOKING_REOPEN_REQUESTED", {
      bookingId,
      guidedRequestId: booking.quote?.guidedRequestId,
      audience: byClient ? "PROFESSIONAL" : "CLIENT",
      scheduledAt: booking.scheduledAt.toISOString(),
    });
    if (booking.quote) {
      await this.timelineService.log(booking.quote.guidedRequestId, booking.professionalProfileId, requester, `${byClient ? "Il cliente" : "Il professionista"} ha chiesto di riaprire il lavoro annullato.`);
    }
    return { bookingId, status: "REOPEN_REQUESTED" as const };
  }

  /** Risposta di chi non ha annullato alla richiesta di riaprire. */
  async answerReopen(userId: string, bookingId: string, accept: boolean) {
    const { booking, requester } = await this.loadReopenable(userId, bookingId, "answer");
    const byClient = requester === "CLIENT";
    const requesterUserId = byClient ? booking.clientId : booking.professionalProfile.userId;
    const answerer = byClient ? "PROFESSIONAL" : "CLIENT";
    if (!accept) {
      const cleared = await this.prisma.booking.updateMany({ where: { id: bookingId, reopenRequestedAt: { not: null } }, data: { reopenRequestedAt: null, reopenRequestedBy: null } });
      if (cleared.count === 0) throw new BadRequestException("Questa richiesta ha già una risposta.");
      await this.notificationsService.notify(requesterUserId, "BOOKING_REOPEN_DECLINED", {
        bookingId,
        guidedRequestId: booking.quote?.guidedRequestId,
        audience: requester,
      });
      if (booking.quote) {
        await this.timelineService.log(booking.quote.guidedRequestId, booking.professionalProfileId, answerer, `${byClient ? "Il professionista" : "Il cliente"} non ha accettato di riaprire il lavoro.`);
      }
      return { bookingId, status: "CANCELED" as const };
    }

    const { scheduledAt, dayStart, dayEnd, requestServiceMode, maxBookings } = await this.assertCanReopen(booking);
    try {
      await this.prisma.$transaction(
        async (tx) => {
          const existingBookings = await tx.booking.findMany({
            where: {
              professionalProfileId: booking.professionalProfileId,
              status: { in: ["PENDING", "CONFIRMED", "COMPLETED"] },
              scheduledAt: { gte: dayStart, lt: dayEnd },
            },
            select: { scheduledAt: true, serviceMode: true },
          });
          const bookedCount = existingBookings.filter(
            (b) => b.scheduledAt.getTime() === scheduledAt.getTime() && (requestServiceMode ? b.serviceMode === requestServiceMode : true),
          ).length;
          if (bookedCount >= maxBookings) {
            throw new ConflictException("Questa fascia non è più libera.");
          }
          // Anche i lavori su più giorni e quelli segnati a mano in Agenda (§310, collaudo F-08).
          await this.assertSlotFree(tx, booking.professionalProfileId, booking.scheduledAt, booking.scheduledEndAt, booking.serviceMode);
          await tx.booking.update({
            where: { id: bookingId },
            data: { status: "CONFIRMED", canceledBy: null, canceledAt: null, cancellationNote: null, canceledLate: false, withdrawnAt: null, reopenRequestedAt: null, reopenRequestedBy: null,
              // Riaperto di comune accordo è un impegno nuovo: i 14 giorni ripartono.
              ...(booking.withdrawalUntil ? { withdrawalUntil: withdrawalEnd() } : {}) },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2034") {
        throw new ConflictException("Questa fascia non è più libera.");
      }
      if (isOtherJobViolation(err)) throw new ConflictException(OTHER_JOB_MESSAGE);
      throw err;
    }

    // Acconto trattenuto per l'annullamento tardivo (§348): torna acconto.
    await this.jobPaymentsService.undoKeptDeposit(bookingId, userId);
    // Lavoro online con acconto già rimborsato all'annullamento: si riparte dall'acconto.
    const depositAgain = await this.prisma.jobPayment.updateMany({
      where: { bookingId, paymentMethod: "MANOVIA", onlineStage: "REFUNDED" },
      data: { onlineStage: "AWAITING_DEPOSIT", status: "PENDING", releasedAt: null },
    });
    // L'acconto torna da pagare: lo dicono le email e la campanella, non solo "Tocca a te"
    // (docs/changelog/2026-12-10-tralasciate-email.md, sì di Luca del 10/12).
    const depositDue = depositAgain.count > 0
      ? ((await this.prisma.jobPayment.findUnique({ where: { bookingId }, select: { depositEurCents: true } }))?.depositEurCents ?? null)
      : null;

    await this.notificationsService.notify(requesterUserId, byClient ? "BOOKING_REOPENED_BY_PROFESSIONAL" : "BOOKING_REOPENED_BY_CLIENT", {
      bookingId,
      guidedRequestId: booking.quote?.guidedRequestId,
      ...(depositDue ? { depositDueEurCents: depositDue } : {}),
    });
    if (!byClient) {
      await this.professionalMetricsService.touchActivity(booking.professionalProfileId);
    }
    if (booking.quote) {
      await this.timelineService.log(booking.quote.guidedRequestId, booking.professionalProfileId, answerer, `${byClient ? "Il professionista" : "Il cliente"} ha accettato: l'appuntamento è di nuovo valido.`);
    }


    return { bookingId, status: "CONFIRMED" as const };
  }

  /**
   * Appuntamento annullato e chi agisce: `request` per chi l'ha annullato
   * (regola simmetrica, §197), `answer` per l'altro, con una richiesta aperta.
   */
  private async loadReopenable(userId: string, bookingId: string, action: "request" | "answer") {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: { quote: true, professionalProfile: true },
    });
    if (!booking) {
      throw new NotFoundException("Lavoro non trovato.");
    }
    const isClient = booking.clientId === userId;
    const isProfessional = booking.professionalProfile.userId === userId;
    if (!isClient && !isProfessional) {
      throw new ForbiddenException("Questo lavoro non è tuo.");
    }
    if (booking.status !== "CANCELED") {
      throw new ForbiddenException("Questo lavoro non è annullato.");
    }
    if (action === "answer") {
      const by = booking.reopenRequestedBy;
      const requester: "CLIENT" | "PROFESSIONAL" | null = by === "CLIENT" ? "CLIENT" : by === "PROFESSIONAL" ? "PROFESSIONAL" : null;
      if (!booking.reopenRequestedAt || !requester) throw new BadRequestException("Nessuna richiesta di riaprire questo appuntamento.");
      if ((requester === "CLIENT") === isClient) throw new ForbiddenException("Risponde l'altra parte.");
      return { booking, requester };
    }
    // Regola simmetrica (richiesta esplicita dell'utente, §197): ognuno chiede
    // di riaprire solo ciò che ha annullato lui. Le righe senza autore
    // (precedenti a canceledBy) non si riaprono da nessun lato. Il cliente può
    // sempre inviare una richiesta nuova.
    if (isClient && booking.canceledBy !== "CLIENT") {
      throw new ForbiddenException("Il professionista ha annullato questo lavoro: non puoi riaprirlo. Puoi inviare una nuova richiesta.");
    }
    if (!isClient && booking.canceledBy !== "PROFESSIONAL") {
      throw new ForbiddenException("Il cliente ha annullato questo lavoro: solo lui può riaprirlo.");
    }
    return { booking, requester: isClient ? ("CLIENT" as const) : ("PROFESSIONAL" as const) };
  }

  /** Controlli prima di chiedere e prima di riaprire davvero: la situazione può cambiare nel frattempo. */
  private async assertCanReopen(booking: Prisma.BookingGetPayload<{ include: { quote: true; professionalProfile: true } }>) {
    const bookingId = booking.id;
    // Nel frattempo il cliente ha accettato un altro preventivo della stessa richiesta (§346).
    if (booking.quote) await this.assertNoOtherJob(this.prisma, booking.quote.guidedRequestId, booking.id);
    // Acconto trattenuto e già passato al professionista (§348): il lavoro non torna indietro.
    const keptAndReleased = await this.prisma.jobPayment.findFirst({ where: { bookingId, depositKeptAt: { not: null }, releasedAt: { not: null } }, select: { id: true } });
    if (keptAndReleased) {
      throw new ForbiddenException("L'acconto è già passato al professionista: per un nuovo appuntamento invia una nuova richiesta.");
    }

    // Un appuntamento già passato non si riapre (collaudo F-08).
    if (booking.scheduledAt.getTime() <= wallClockNow().getTime()) {
      throw new ForbiddenException("L'ora di questo appuntamento è già passata: per un nuovo appuntamento invia una nuova richiesta.");
    }

    const scheduledAt = booking.scheduledAt;
    const dayStart = new Date(scheduledAt);
    dayStart.setUTCHours(0, 0, 0, 0);
    const dayEnd = new Date(dayStart);
    dayEnd.setUTCDate(dayEnd.getUTCDate() + 1);
    const timeStr = scheduledAt.toISOString().slice(11, 16);
    const dayOfWeek = scheduledAt.getUTCDay();

    const candidateSlots = await this.prisma.availabilitySlot.findMany({
      where: { professionalProfileId: booking.professionalProfileId, OR: [{ date: dayStart }, { date: null, dayOfWeek }] },
    });
    const matchingSlot = candidateSlots.find((s) => timeStr >= s.startTime && timeStr < s.endTime);
    const requestServiceMode = booking.serviceMode;
    if (matchingSlot) {
      const modeCapacity = slotCapacity(matchingSlot, requestServiceMode === "ONLINE" ? "ONLINE" : "HOME");
      if (modeCapacity === null) {
        throw new ConflictException(
          requestServiceMode === "ONLINE"
            ? "Il professionista non offre più consulenza online su questa fascia oraria."
            : "Il professionista non offre più interventi a domicilio su questa fascia oraria.",
        );
      }
    }
    const maxBookings = (matchingSlot && slotCapacity(matchingSlot, requestServiceMode === "ONLINE" ? "ONLINE" : "HOME")) ?? 1;
    return { scheduledAt, dayStart, dayEnd, requestServiceMode, maxBookings };
  }

  /**
   * Vecchio percorso "Non presentato": ora è una segnalazione come le altre
   * (docs/CHANGELOG.md §164), con la stessa finestra di 7 giorni. Non segna
   * più "rimborso richiesto" (§167): un rimborso parte solo da una
   * segnalazione accolta su un lavoro pagato sul sito.
   */
  async reportProfessionalNoShow(clientId: string, bookingId: string) {
    const issue = await this.reportIssue(clientId, bookingId, {
      type: "NO_SHOW",
      description: "Il professionista non si è presentato all'appuntamento.",
      photoUrls: [],
    });
    return { bookingId, issueId: issue.id, status: issue.status };
  }

  /**
   * Il cliente segnala un problema sul lavoro (docs/CHANGELOG.md §164):
   * mancata presentazione (entro 7 giorni dalla fine dell'appuntamento) o
   * lavoro non andato bene (entro 7 giorni, finché il cliente non conferma). Finestre ricalcolate qui, mai
   * fidarsi del client. Una sola segnalazione per lavoro; la decide un admin.
   */
  /**
   * Il professionista segnala un problema sull'intervento (richiesta esplicita
   * dell'utente, docs/CHANGELOG.md §197): cliente assente, mancato pagamento,
   * lavoro diverso dal descritto, comportamento scorretto. Va nelle
   * segnalazioni del nostro team come segnalazione della richiesta (stesso
   * pannello e stesse misure di "Segnala richiesta") e nella chat col cliente,
   * che riceve l'avviso. Non tocca pagamenti né stato della prenotazione.
   */
  async reportProblemByProfessional(userId: string, bookingId: string, input: ReportProfessionalJobProblemInput) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      select: {
        status: true,
        clientId: true,
        professionalProfileId: true,
        professionalProfile: { select: { userId: true } },
        quote: { select: { guidedRequestId: true } },
      },
    });
    if (!booking) {
      throw new NotFoundException("Lavoro non trovato.");
    }
    if (booking.professionalProfile.userId !== userId) {
      throw new ForbiddenException("Questo lavoro non è tuo.");
    }
    if (!booking.quote) {
      throw new BadRequestException("Puoi segnalare un problema solo su un lavoro nato da una richiesta.");
    }
    if (booking.status === "PENDING") {
      throw new BadRequestException("Puoi segnalare un problema solo su un lavoro fissato.");
    }
    const guidedRequestId = booking.quote.guidedRequestId;
    const reasonLabel = PROFESSIONAL_JOB_PROBLEM_REASONS.find((r) => r.value === input.reason)?.label ?? input.reason;
    const reason = `${PROFESSIONAL_JOB_PROBLEM_REPORT_PREFIX}${reasonLabel}`;

    // Stessa finestra anti-doppioni di ContentReportsService.create.
    const recentDuplicate = await this.prisma.contentReport.findFirst({
      where: { reporterId: userId, targetType: "GUIDED_REQUEST", targetId: guidedRequestId, createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
      select: { id: true },
    });
    if (recentDuplicate) {
      throw new ConflictException("Hai già inviato una segnalazione su questo lavoro nelle ultime 24 ore.");
    }

    const description = input.description.trim();
    const photoUrls = input.photoUrls ?? [];
    const created = await this.prisma.contentReport.create({
      data: { reporterId: userId, targetType: "GUIDED_REQUEST", targetId: guidedRequestId, reason, details: description, photoUrls },
      select: { id: true },
    });
    await this.timelineService.log(
      guidedRequestId,
      booking.professionalProfileId,
      "PROFESSIONAL",
      `Il professionista ha segnalato un problema sul lavoro: ${reasonLabel.toLowerCase()}. «${description}» Scrivetevi qui in chat per chiarire; la segnalazione arriva anche al nostro team.`,
      photoUrls,
    );
    await this.notificationsService.notify(booking.clientId, "TIMELINE_MESSAGE_FROM_PROFESSIONAL", {
      guidedRequestId,
      professionalProfileId: booking.professionalProfileId,
    });
    this.notificationsService.emailAdminsNewReport({ targetType: "GUIDED_REQUEST", reason });
    return created;
  }

  /**
   * "Segnala un fatto grave" (proposta 6, docs/changelog/2026-12-17-segnala-un-fatto-grave.md):
   * dal cliente o dal professionista di un lavoro fissato, al più tardi 30 giorni dopo.
   * Va nelle segnalazioni del nostro team come quelle già esistenti (profilo se segnala il
   * cliente, richiesta se segnala il professionista), con avviso urgente agli admin. Se
   * segnala il cliente le richieste nuove del professionista si fermano fino alla decisione
   * (al massimo `SERIOUS_INCIDENT_HOLD_DAYS`) e lui lo sa subito per email. Niente
   * messaggio in chat: chi è segnalato per un fatto grave non deve leggerlo lì.
   */
  async reportSeriousIncident(userId: string, bookingId: string, input: ReportSeriousIncidentInput) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      select: {
        status: true,
        clientId: true,
        scheduledAt: true,
        professionalProfileId: true,
        professionalProfile: { select: { userId: true, requestsBlockedUntil: true } },
        quote: { select: { guidedRequestId: true } },
      },
    });
    const byClient = booking?.clientId === userId;
    const byProfessional = booking?.professionalProfile.userId === userId;
    if (!booking || (!byClient && !byProfessional)) {
      throw new ForbiddenException("Questo lavoro non è tuo.");
    }
    const now = new Date();
    if (!seriousIncidentReportable(booking, now)) {
      throw new BadRequestException(
        booking.status === "PENDING" || booking.scheduledAt > now
          ? "Puoi segnalare un fatto grave da quando il lavoro comincia."
          : `Si segnala entro ${SERIOUS_INCIDENT_REPORT_DAYS} giorni dal lavoro. Per un fatto più vecchio scrivici dalla pagina Contatti.`,
      );
    }
    const targetType = byClient ? "PROFESSIONAL_PROFILE" : "GUIDED_REQUEST";
    const targetId = byClient ? booking.professionalProfileId : booking.quote?.guidedRequestId;
    if (!targetId) {
      throw new BadRequestException("Puoi segnalare un fatto grave solo su un lavoro nato da una richiesta.");
    }
    const kindLabel = seriousIncidentLabel(input.kind);
    const jobDay = formatAppointmentDate(booking.scheduledAt, { day: "numeric", month: "long" });
    const duplicate = await this.prisma.contentReport.findFirst({
      where: { reporterId: userId, targetType, targetId, status: "OPEN", reason: { startsWith: SERIOUS_INCIDENT_REPORT_PREFIX } },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictException("Hai già segnalato un fatto grave su questo lavoro: lo stiamo esaminando.");
    }
    // Ferma le richieste solo se la fine nuova è più lontana di quella già in corso.
    const holdUntil = byClient ? seriousIncidentHoldUntil(now) : null;
    const extendsHold = holdUntil !== null && (booking.professionalProfile.requestsBlockedUntil?.getTime() ?? 0) < holdUntil.getTime();
    const created = await this.prisma.$transaction(async (tx) => {
      const report = await tx.contentReport.create({
        data: {
          reporterId: userId,
          targetType,
          targetId,
          reason: `${SERIOUS_INCIDENT_REPORT_PREFIX}${kindLabel}`,
          details: `${input.description.trim()}\n\nLavoro del ${jobDay} (prenotazione ${bookingId}).`,
          claimsIllegal: true,
          goodFaithAt: now,
          requestsHeldUntil: extendsHold ? holdUntil : null,
        },
        select: { id: true },
      });
      if (extendsHold) {
        await tx.professionalProfile.update({ where: { id: booking.professionalProfileId }, data: { requestsBlockedUntil: holdUntil } });
      }
      return report;
    });
    await this.notificationsService.notify(userId, "CONTENT_REPORT_RECEIVED", { contentReportId: created.id, targetType });
    this.notificationsService.emailAdminsNewReport({ targetType, reason: `${SERIOUS_INCIDENT_REPORT_PREFIX}${kindLabel} (da esaminare entro ${SERIOUS_INCIDENT_REVIEW_HOURS} ore)` });
    if (byClient) {
      await this.notificationsService.emailSeriousIncidentHold(booking.professionalProfile.userId, { kindLabel, jobDay });
    }
    return { id: created.id, requestsHeld: byClient };
  }

  async reportIssue(clientId: string, bookingId: string, input: ReportJobIssueInput) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        professionalProfile: { select: { userId: true, category: { select: { slug: true } } } },
        quote: { select: { guidedRequestId: true, guidedRequest: { select: { category: { select: { slug: true } } } } } },
        issue: { select: { id: true } },
        jobPayment: { select: { paymentMethod: true, balanceAutoChargeAt: true } },
      },
    });
    if (!booking || booking.clientId !== clientId) {
      throw new ForbiddenException("Questo lavoro non è tuo.");
    }
    if (booking.issue) {
      throw new ConflictException("Hai già segnalato un problema su questo lavoro.");
    }
    // Foto obbligatoria per un lavoro non andato bene, tranne Babysitter e Dogsitter
    // (docs/changelog/2026-12-17-mestieri-di-cura-bacheca-foto.md).
    const jobCategory = booking.quote?.guidedRequest?.category.slug ?? booking.professionalProfile.category.slug;
    if (jobIssuePhotoRequired(input.type, jobCategory) && input.photoUrls.length === 0) {
      throw new BadRequestException(JOB_ISSUE_PHOTO_MISSING);
    }
    // Orari degli appuntamenti in ora italiana scritta come UTC: si confrontano con
    // wallClockNow(), non con new Date(), altrimenti la segnalazione si apriva un'ora
    // dopo l'inizio (due d'estate) (docs/changelog/2026-11-05-pagamenti-di-prova.md).
    const issueNow = wallClockNow();
    const balanceAwaitingClient = !!booking.jobPayment?.balanceAutoChargeAt;
    const allowed = jobIssueTypesAllowed({ ...booking, hasIssue: false, balanceAwaitingClient }, issueNow);
    // Passato il termine resta la segnalazione senza rimborso (decisione di Luca del 30/10/2026).
    const late = !allowed.includes(input.type) && input.type === "BAD_WORK" && jobIssueLateAllowed({ ...booking, hasIssue: false }, issueNow);
    if (!allowed.includes(input.type) && !late) {
      throw new BadRequestException(
        input.type === "NO_SHOW"
          ? "La mancata presentazione si può segnalare dalla fine dell'appuntamento, entro 7 giorni, se non hai già confermato il lavoro."
          : `Un lavoro non andato bene si può segnalare dall'inizio dell'appuntamento, entro ${BAD_WORK_REPORT_DAYS} giorni dalla sua conclusione, finché non hai confermato che è terminato.`,
      );
    }

    // Prima fase in chat (§165): cliente e professionista provano a
    // risolvere da soli. Senza una richiesta collegata non c'è chat
    // (prenotazione diretta dall'agenda): si passa subito al nostro team.
    // Pagamento diretto (§168) o dopo il termine: resta sempre tra le parti, niente team.
    const assisted = jobIssueAssisted(booking.jobPayment?.paymentMethod, late);
    const inChat = booking.quote !== null || !assisted;
    const issue = await this.prisma.jobIssue.create({
      data: {
        bookingId,
        type: input.type,
        description: input.description.trim(),
        photoUrls: input.photoUrls,
        status: inChat ? "CHAT" : "OPEN",
        late,
        // Senza chat va subito al nostro team: da qui le 72 ore per la
        // versione del professionista (§167).
        ...(inChat ? {} : { escalatedAt: new Date(), escalationReason: "CLIENT" }),
      },
    });
    if (!inChat) await this.jobIssueOutcomeService.notifyIssueAdmins("ADMIN_JOB_ISSUE_TO_REVIEW", { bookingId, issueType: input.type, stage: "ESCALATED" });
    // "Non sono d'accordo" sul prezzo finale: il saldo in attesa non parte più da solo.
    await this.prisma.jobPayment.updateMany({ where: { bookingId, balanceAutoChargeAt: { not: null } }, data: { balanceAutoChargeAt: null } });

    await this.notificationsService.notify(booking.professionalProfile.userId, "JOB_ISSUE_REPORTED", {
      bookingId,
      issueType: input.type,
      inChat,
      assisted,
      late,
      guidedRequestId: booking.quote?.guidedRequestId,
      professionalProfileId: booking.professionalProfileId,
    });
    if (booking.quote) {
      await this.timelineService.log(
        booking.quote.guidedRequestId,
        booking.professionalProfileId,
        "CLIENT",
        late
          ? `Il cliente ha segnalato un problema: ${JOB_ISSUE_LABEL[input.type].toLowerCase()}. «${input.description.trim()}» ${JOB_ISSUE_LATE_NOTE} Scrivetevi qui in chat per trovare insieme una soluzione.`
          : assisted
          ? `Il cliente ha segnalato un problema: ${JOB_ISSUE_LABEL[input.type].toLowerCase()}. «${input.description.trim()}» Il professionista ha 48 ore per rispondere qui in chat e provare a trovare una soluzione; se non risponde la segnalazione passa da sola al nostro team, se non trovate un accordo il cliente può chiedere al nostro team di decidere.`
          : `Il cliente ha segnalato un problema: ${JOB_ISSUE_LABEL[input.type].toLowerCase()}. «${input.description.trim()}» Il lavoro è pagato direttamente al professionista: scrivetevi qui in chat per trovare insieme una soluzione. Il cliente potrà poi lasciare la recensione.`,
        // Le foto della segnalazione anche in chat, come per la segnalazione del
        // professionista (§197): prima si vedevano solo nella scheda del lavoro
        // (docs/changelog/2026-12-02-tempi-segnalazioni.md).
        input.photoUrls,
      );
    }
    return { id: issue.id, status: issue.status };
  }

  /**
   * Fine della prima fase in chat (§165), decisa dal cliente: "abbiamo
   * risolto" chiude la segnalazione; "non abbiamo risolto" la passa al
   * nostro team, che decide come prima.
   */
  async closeIssueChat(clientId: string, bookingId: string, outcome: "RESOLVED" | "ESCALATE") {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        issue: true,
        professionalProfile: { select: { userId: true } },
        quote: { select: { guidedRequestId: true } },
        jobPayment: { select: { paymentMethod: true } },
      },
    });
    if (!booking || booking.clientId !== clientId) throw new ForbiddenException("Questo lavoro non è tuo.");
    if (!booking.issue) throw new NotFoundException("Nessuna segnalazione su questo lavoro.");
    if (booking.issue.status !== "CHAT") throw new BadRequestException("La segnalazione non è più in chat.");
    const now = new Date();

    // Pagamento diretto (§168) o dopo il termine: "Non abbiamo risolto"
    // chiude la segnalazione tra le parti, senza il nostro team; il cliente può recensire.
    if (!jobIssueAssisted(booking.jobPayment?.paymentMethod, booking.issue.late)) {
      const status = outcome === "RESOLVED" ? "RESOLVED" : "UNRESOLVED";
      await this.prisma.jobIssue.update({ where: { id: booking.issue.id }, data: { status, resolvedAt: now } });
      await this.notificationsService.notify(booking.professionalProfile.userId, outcome === "RESOLVED" ? "JOB_ISSUE_SETTLED" : "JOB_ISSUE_UNRESOLVED", {
        bookingId,
        issueType: booking.issue.type,
        guidedRequestId: booking.quote?.guidedRequestId,
        audience: "PROFESSIONAL",
        late: booking.issue.late,
      });
      if (booking.quote) {
        await this.timelineService.log(
          booking.quote.guidedRequestId,
          booking.professionalProfileId,
          "CLIENT",
          outcome === "RESOLVED"
            ? "Il cliente ha indicato che il problema è stato risolto con il professionista."
            : "Il cliente ha indicato che non avete trovato un accordo.",
        );
      }
      return { bookingId, status };
    }

    if (outcome === "ESCALATE") {
      // Come il contatto diretto di Amazon (§167): il professionista ha 48
      // ore per rispondere; prima il cliente può passarla al team solo se ha
      // già risposto senza risolvere.
      const replies = await this.jobIssueOutcomeService.proChatReplies([
        {
          id: booking.issue.id,
          createdAt: booking.issue.createdAt,
          professionalRespondedAt: booking.issue.professionalRespondedAt,
          refundOfferedAt: booking.issue.refundOfferedAt,
          guidedRequestId: booking.quote?.guidedRequestId ?? null,
          professionalProfileId: booking.professionalProfileId,
        },
      ]);
      const chat = { status: booking.issue.status, createdAt: booking.issue.createdAt, proRepliedAt: replies.get(booking.issue.id) ?? null };
      if (!jobIssueCanEscalate(chat, now)) {
        throw new BadRequestException(
          "Il professionista ha 48 ore per risponderti in chat: se non risponde la segnalazione passa da sola al nostro team.",
        );
      }
    }

    const status = outcome === "RESOLVED" ? "RESOLVED" : "OPEN";
    await this.prisma.jobIssue.update({
      where: { id: booking.issue.id },
      data: { status, ...(outcome === "RESOLVED" ? { resolvedAt: now } : { escalatedAt: now, escalationReason: "CLIENT" }) },
    });
    if (outcome === "RESOLVED") await this.jobIssueOutcomeService.resumeHeldBalance(bookingId);
    await this.notificationsService.notify(booking.professionalProfile.userId, outcome === "RESOLVED" ? "JOB_ISSUE_SETTLED" : "JOB_ISSUE_ESCALATED", {
      bookingId,
      issueType: booking.issue.type,
      guidedRequestId: booking.quote?.guidedRequestId,
      audience: "PROFESSIONAL",
      ...(outcome === "ESCALATE" ? { evidenceDueAt: jobIssueEvidenceDueAt(now).toISOString() } : {}),
    });
    if (outcome === "ESCALATE") await this.jobIssueOutcomeService.notifyIssueAdmins("ADMIN_JOB_ISSUE_TO_REVIEW", { bookingId, issueType: booking.issue.type, stage: "ESCALATED" });
    if (booking.quote) {
      await this.timelineService.log(
        booking.quote.guidedRequestId,
        booking.professionalProfileId,
        "CLIENT",
        outcome === "RESOLVED"
          ? "Il cliente ha indicato che il problema è stato risolto con il professionista."
          : "Il cliente ha chiesto al nostro team di decidere sulla segnalazione. Il professionista ha 72 ore per inviare la sua versione.",
      );
    }
    return { bookingId, status };
  }

  /**
   * Il professionista propone in chat un rimborso al cliente su un lavoro
   * pagato online (collaudo F-03): prima l'accordo restava a parole e non
   * diventava mai vero sul sito. Una nuova proposta sostituisce la vecchia.
   */
  async offerIssueRefund(professionalUserId: string, bookingId: string, amountEurCents: number) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: { professionalProfile: { select: { userId: true } }, issue: true, quote: { select: { guidedRequestId: true } }, jobPayment: true },
    });
    if (!booking || booking.professionalProfile.userId !== professionalUserId) throw new ForbiddenException("Questo lavoro non è tuo.");
    if (!booking.issue) throw new NotFoundException("Nessuna segnalazione su questo lavoro.");
    if (booking.issue.status !== "CHAT") throw new BadRequestException("La segnalazione non è più in chat: ora decide il nostro team.");
    const jp = booking.jobPayment;
    if (!jp || jp.paymentMethod !== "MANOVIA" || jp.releasedAt) {
      throw new BadRequestException("Il rimborso dal sito si propone solo su un lavoro pagato online e con i soldi ancora fermi.");
    }
    const available = jp.paidEurCents - jp.refundedEurCents;
    if (amountEurCents > available) {
      throw new BadRequestException(`Puoi proporre al massimo ${formatEurCents(available)}, quanto il cliente ha pagato online.`);
    }
    await this.prisma.jobIssue.update({ where: { id: booking.issue.id }, data: { refundOfferEurCents: amountEurCents, refundOfferedAt: new Date() } });
    await this.notificationsService.notify(booking.clientId, "JOB_ISSUE_REFUND_OFFERED", {
      bookingId,
      guidedRequestId: booking.quote?.guidedRequestId,
      amountEurCents,
      audience: "CLIENT",
    });
    if (booking.quote) {
      await this.timelineService.log(
        booking.quote.guidedRequestId,
        booking.professionalProfileId,
        "PROFESSIONAL",
        `Il professionista propone un rimborso di ${formatEurCents(amountEurCents)}. Se il cliente lo accetta parte subito e la segnalazione si chiude.`,
      );
    }
    return { bookingId, refundOfferEurCents: amountEurCents };
  }

  /** Il cliente accetta il rimborso proposto: parte subito e la segnalazione si chiude (collaudo F-03). */
  async acceptIssueRefund(clientId: string, bookingId: string) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: { professionalProfile: { select: { userId: true } }, issue: true, quote: { select: { guidedRequestId: true } }, jobPayment: { select: { id: true } } },
    });
    if (!booking || booking.clientId !== clientId) throw new ForbiddenException("Questo lavoro non è tuo.");
    const issue = booking.issue;
    const amount = issue?.refundOfferEurCents ?? 0;
    if (!issue || issue.status !== "CHAT" || amount <= 0 || !booking.jobPayment) throw new BadRequestException("Non c'è nessun rimborso da accettare.");
    // Una sola accettazione anche con due tocchi insieme.
    const claimed = await this.prisma.jobIssue.updateMany({
      where: { id: issue.id, status: "CHAT", refundOfferEurCents: amount },
      data: { status: "RESOLVED", resolvedAt: new Date(), agreedRefundEurCents: amount, refundOfferEurCents: null },
    });
    if (claimed.count === 0) throw new BadRequestException("La proposta è cambiata: ricarica la pagina.");
    try {
      await this.jobPaymentsService.refundAgreed(booking.jobPayment.id, amount, clientId);
    } catch (err) {
      // Stripe non risponde: la segnalazione torna in chat con la stessa proposta.
      await this.prisma.jobIssue.update({ where: { id: issue.id }, data: { status: "CHAT", resolvedAt: null, agreedRefundEurCents: null, refundOfferEurCents: amount } });
      this.logger.warn(`Rimborso concordato non partito per ${bookingId}: ${(err as Error).message}`);
      throw new BadRequestException("Il rimborso non è partito: riprova tra qualche minuto.");
    }
    await this.notificationsService.notify(booking.professionalProfile.userId, "JOB_ISSUE_SETTLED", {
      bookingId,
      issueType: issue.type,
      guidedRequestId: booking.quote?.guidedRequestId,
      agreedRefundEurCents: amount,
      audience: "PROFESSIONAL",
    });
    if (booking.quote) {
      await this.timelineService.log(
        booking.quote.guidedRequestId,
        booking.professionalProfileId,
        "CLIENT",
        `Il cliente ha accettato il rimborso di ${formatEurCents(amount)}: la segnalazione è chiusa.`,
      );
    }
    return { bookingId, status: "RESOLVED" as const, agreedRefundEurCents: amount };
  }

  /** Il professionista risponde alla segnalazione con la sua versione, finché è in esame. */
  async respondToIssue(professionalUserId: string, bookingId: string, input: JobIssueResponseInput) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: { professionalProfile: { select: { userId: true } }, issue: true, quote: { select: { guidedRequestId: true } } },
    });
    if (!booking || booking.professionalProfile.userId !== professionalUserId) {
      throw new ForbiddenException("Questo lavoro non è tuo.");
    }
    if (!booking.issue) throw new NotFoundException("Nessuna segnalazione su questo lavoro.");
    if (booking.issue.status !== "OPEN" && booking.issue.status !== "CHAT") throw new BadRequestException("La segnalazione è già chiusa.");

    await this.prisma.jobIssue.update({
      where: { id: booking.issue.id },
      data: { professionalResponse: input.response.trim(), professionalRespondedAt: new Date() },
    });
    // In esame: ora c'è da decidere (§167).
    if (booking.issue.status === "OPEN") await this.jobIssueOutcomeService.notifyIssueAdmins("ADMIN_JOB_ISSUE_TO_REVIEW", { bookingId, issueType: booking.issue.type, stage: "VERSION" });
    if (booking.quote) {
      await this.timelineService.log(booking.quote.guidedRequestId, booking.professionalProfileId, "PROFESSIONAL", "Il professionista ha risposto alla segnalazione.");
    }
    return { bookingId };
  }

  /**
   * Il cliente elimina dalla propria lista "Lavori accettati" una
   * prenotazione il cui professionista ha eliminato l'account — richiesta
   * esplicita dell'utente, simmetrica a ProfessionalsService.deleteLead
   * (professionista che elimina una richiesta di un cliente eliminato).
   * Consentito solo se il professionista è soft-deleted (`deletedAt`), a
   * prescindere dallo stato della prenotazione — altrimenti resterebbe un
   * modo generico di far sparire prenotazioni scomode. Elimina la Booking
   * per intero (cascata su BookingFinalItem e sull'eventuale Review: quella
   * recensione viveva comunque su un profilo non più pubblico).
   */
  async deleteForClient(clientId: string, bookingId: string): Promise<void> {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: { professionalProfile: true },
    });
    if (!booking || booking.clientId !== clientId) {
      throw new ForbiddenException("Questo lavoro non è tuo.");
    }
    if (booking.professionalProfile.deletedAt === null) {
      throw new ForbiddenException("Puoi eliminare un lavoro solo se l'account del professionista è stato eliminato.");
    }

    await this.prisma.booking.delete({ where: { id: bookingId } });
  }

  /** Prenotazioni del cliente autenticato, per proporre la recensione a lavoro completato. */
  /**
   * Lavori del cliente per Le mie richieste. Con `onlyBookingId` solo quel
   * lavoro (e le altre visite della sua serie, che decidono se si può ancora
   * recensire): lo usano i promemoria per sapere se "Tocca a te" li chiede.
   */
  async listForClient(clientId: string, onlyBookingId?: string) {
    const rows = await this.prisma.booking.findMany({
      where: onlyBookingId ? { clientId, OR: [{ id: onlyBookingId }, { recurringJob: { bookings: { some: { id: onlyBookingId } } } }] } : { clientId },
      include: {
        professionalProfile: { include: { user: true } },
        review: true,
        finalItems: { orderBy: { position: "asc" } },
        extraItems: { orderBy: { proposedAt: "asc" } },
        dayLogs: { orderBy: { date: "asc" }, select: { date: true, note: true, photoUrls: true } },
        issue: true,
        // Tappe del pagamento (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md).
        jobPayment: { include: { stages: { orderBy: { number: "asc" } } } },
        // Pallino "documento nuovo" nella colonna Documenti (docs/changelog/2026-12-01-colonna-documenti.md).
        courtesyDocument: { select: { kind: true, pdfDownloadedAt: true, pdfTotalEurCents: true, clientDownloadedAt: true } },
        // Richiesta esplicita dell'utente: "Lavori accettati" deve mostrare
        // anche i dati della richiesta guidata originale (titolo/categoria,
        // descrizione, foto) e del preventivo accettato (voci/note) — non
        // solo i dati del professionista. Assente per le prenotazioni
        // dirette da agenda pubblica (bookAgendaSlot), che non hanno una
        // Quote/GuidedRequest collegata.
        quote: { include: { items: { orderBy: { position: "asc" } }, guidedRequest: { include: { category: true } } } },
        // Visite di un lavoro ricorrente dopo la prima: preventivo e richiesta della serie
        // (docs/changelog/2026-11-09-lavori-ricorrenti.md).
        recurringJob: { include: { quote: { include: { items: { orderBy: { position: "asc" } }, guidedRequest: { include: { category: true } } } } } },
      },
      orderBy: { scheduledAt: "desc" },
    });
    const bookings = rows.map((row) => ({ ...row, ownQuote: row.quote, quote: row.quote ?? row.recurringJob?.quote ?? null }));
    // Lavoro ricorrente: una recensione per tutta la serie (docs/changelog/2026-11-09-lavori-ricorrenti.md).
    const reviewedSeries = new Set(bookings.filter((b) => b.recurringJobId && b.review).map((b) => b.recurringJobId));

    const now = new Date();
    const chatReplies = await this.jobIssueOutcomeService.proChatReplies(
      bookings
        .filter((b) => b.issue?.status === "CHAT")
        .map((b) => ({
          id: b.issue!.id,
          createdAt: b.issue!.createdAt,
          professionalRespondedAt: b.issue!.professionalRespondedAt,
          refundOfferedAt: b.issue!.refundOfferedAt,
          guidedRequestId: b.quote?.guidedRequestId ?? null,
          professionalProfileId: b.professionalProfileId,
        })),
    );
    return bookings.map((booking) => ({
      id: booking.id,
      scheduledAt: booking.scheduledAt.toISOString(),
      // Segnalazione di un problema (docs/CHANGELOG.md §164): quella già
      // inviata, quali si possono inviare adesso, e se si può recensire.
      issue: toJobIssueSummary(booking.issue, {
        proRepliedAt: booking.issue ? chatReplies.get(booking.issue.id) : null,
        paidOnline: jobPaidOnline(booking.jobPayment),
        assisted: jobIssueAssisted(booking.jobPayment?.paymentMethod, booking.issue?.late),
      }),
      // Pagamento del lavoro (§168): metodo scelto, acconto, saldo, rimborsi.
      payment: toJobPaymentSummary(booking.jobPayment, booking.finalAmountEurCents),
      issueTypesAllowed: jobIssueLateAllowed({ ...booking, hasIssue: booking.issue !== null, balanceAwaitingClient: !!booking.jobPayment?.balanceAutoChargeAt }, wallClockNow(now))
        ? ["BAD_WORK" as const]
        : jobIssueTypesAllowed({ ...booking, hasIssue: booking.issue !== null, balanceAwaitingClient: !!booking.jobPayment?.balanceAutoChargeAt }, wallClockNow(now)),
      // Dopo il termine si segnala ancora un lavoro non andato bene, senza rimborso.
      // Solo con il pagamento online: con quello diretto il sito non rimborsa (§168).
      issueRefundDeadline: jobIssueAssisted(booking.jobPayment?.paymentMethod, false) ? (jobIssueRefundDeadline({ ...booking, hasIssue: booking.issue !== null })?.toISOString() ?? null) : null,
      // Ultimo giorno per "C'è un problema" con qualunque pagamento (stesso termine di BAD_WORK): la finestra
      // "Il lavoro è finito e va bene?" lo scrive come data (docs/changelog/2026-12-22-conferma-lavoro-come-vinted.md).
      issueDeadline: jobIssueRefundDeadline({ ...booking, hasIssue: booking.issue !== null })?.toISOString() ?? null,
      issueLate: jobIssueLateAllowed({ ...booking, hasIssue: booking.issue !== null, balanceAwaitingClient: !!booking.jobPayment?.balanceAutoChargeAt }, wallClockNow(now)),
      canReview:
        !(booking.recurringJobId && reviewedSeries.has(booking.recurringJobId) && !booking.review) &&
        clientCanReview({
          status: booking.status,
          clientConfirmedCompletedAt: booking.clientConfirmedCompletedAt,
          hasReview: booking.review !== null,
          issueStatus: booking.issue?.status ?? null,
        }),
      // Fine della fascia (richiesta esplicita dell'utente: mostrare tutta
      // la fascia oraria, non solo l'inizio) — null per prenotazioni senza
      // una fascia con fine nota (data indicata a mano, o create prima di
      // questa funzionalità).
      scheduledEndAt: booking.scheduledEndAt?.toISOString() ?? null,
      skippedDays: booking.skippedDays,
      arrivalTime: booking.arrivalTime,
      createdAt: booking.createdAt.toISOString(),
      updatedAt: booking.updatedAt.toISOString(),
      status: booking.status,
      businessName: booking.professionalProfile.businessName,
      // Foto profilo accanto al nome nella scheda della richiesta (richiesta
      // esplicita dell'utente). Mai per un profilo eliminato.
      professionalImageUrl: booking.professionalProfile.deletedAt ? null : booking.professionalProfile.imageUrl,
      professionalProfileId: booking.professionalProfileId,
      // Richiesta guidata di origine, per il bottone "Vai alla cronologia
      // della richiesta" (richiesta esplicita dell'utente) — null per le
      // prenotazioni dirette da agenda pubblica.
      guidedRequestId: booking.quote?.guidedRequestId ?? null,
      hasReview: booking.review !== null,
      // Recensione aggiornabile una volta dopo una segnalazione a lavoro chiuso senza accordo.
      canUpdateReview: clientCanUpdateReview({
        hasReview: booking.review !== null,
        reviewUpdatedAt: booking.review?.updatedAfterIssueAt ?? null,
        issue: booking.issue,
        correctionRequestedAt: booking.review?.correctionRequestedAt ?? null,
      }),
      // Un admin ha chiesto di correggere la recensione: cambia la frase sopra "Aggiorna la recensione".
      reviewCorrectionRequested: Boolean(booking.review?.correctionRequestedAt),
      myReview: booking.review
        ? { id: booking.review.id, rating: booking.review.rating, comment: booking.review.comment, photoUrls: booking.review.photoUrls, showcase: booking.review.showcaseConsentAt !== null }
        : null,
      // Titolo/categoria, descrizione e foto della richiesta guidata
      // originale — richiesta esplicita dell'utente ("i dati del
      // preventivo da lui inviato all'inizio come la descrizione
      // dell'evento con il titolo, le foto"). `null`/`[]` per le
      // prenotazioni dirette da agenda pubblica, senza GuidedRequest.
      categorySlug: booking.quote?.guidedRequest.category.slug ?? null,
      categoryLabel: booking.quote?.guidedRequest.category.label ?? null,
      description: booking.quote?.guidedRequest.description ?? null,
      photoUrls: booking.quote?.guidedRequest.photoUrls ?? [],
      // Voci e note del preventivo accettato (il range concordato prima
      // dell'importo finale esatto, quest'ultimo in finalItems sopra).
      quoteItems: (booking.quote?.items ?? []).map((item) => ({
        id: item.id,
        name: item.name,
        priceMinEurCents: item.priceMinEurCents,
        priceMaxEurCents: item.priceMaxEurCents,
      })),
      quoteNotes: booking.quote?.notes ?? null,
      // Importo finale esatto (voci del preventivo + eventuali extra),
      // valorizzato solo dopo che il professionista ha segnalato il lavoro
      // come terminato — richiesta esplicita dell'utente.
      finalAmountEurCents: booking.finalAmountEurCents,
      // `added`: voce che non era nel preventivo né aggiunta col sì del cliente durante il lavoro,
      // detto accanto alla voce (sesta prova alla cieca, Luca sì il 22/12,
      // docs/changelog/2026-12-22-motivo-voce-aggiunta-importo.md).
      finalItems: finalItemsWithAdded(booking.quote?.items ?? [], booking.extraItems, booking.finalItems).map((item) => ({ id: item.id, name: item.name, priceEurCents: item.priceEurCents, added: item.added, acceptedDuringJob: item.acceptedDuringJob })),
      // "Aggiungi al lavoro" (docs/changelog/2026-12-10-lavori-aggiungi-al-lavoro.md): le voci ritirate non si mostrano.
      extraItems: booking.extraItems.filter((item) => item.status !== "WITHDRAWN").map(serializeExtraItem),
      // Diario del giorno (docs/changelog/2026-12-10-lavori-diario-del-giorno.md).
      dayLogs: booking.dayLogs,
      jobStages: (booking.jobPayment?.stages ?? []).map(serializeJobStage),
      // Motivo dell'importo diverso dal preventivo: lo legge anche il cliente (richiesta esplicita dell'utente).
      completionChangeReason: booking.completionChangeReason,
      // Nota lasciata dal professionista se ha annullato l'intervento (facoltativa).
      cancellationNote: booking.cancellationNote,
      // Chi ha annullato — richiesta esplicita dell'utente, mostrato accanto
      // all'etichetta "Annullata".
      canceledBy: booking.canceledBy,
      // Quando (docs/changelog/2026-11-24-chi-ha-annullato-e-quando.md), null per i lavori annullati prima.
      canceledAt: booking.canceledAt?.toISOString() ?? null,
      // Richiesta di riaprire un appuntamento annullato, in attesa della risposta (collaudo F-08).
      reopenRequestedBy: booking.status === "CANCELED" && booking.reopenRequestedAt ? (booking.reopenRequestedBy === "PROFESSIONAL" ? ("PROFESSIONAL" as const) : ("CLIENT" as const)) : null,
      // Dati di contatto del professionista, per il popup "Non presentato"
      // (contatta oppure chiedi il rimborso) — richiesta esplicita
      // dell'utente, visibili solo qui, non prima nel ciclo di vita.
      // Mai l'email anonimizzata sintetica quando l'account è stato
      // eliminato — stesso motivo di clientEmail in getMyLeads/getMyBookings.
      professionalPhone: booking.professionalProfile.user.phone,
      professionalEmail: booking.professionalProfile.deletedAt ? null : booking.professionalProfile.user.email,
      professionalAddress: booking.professionalProfile.address,
      refundRequested: booking.refundRequested,
      // Link della consulenza video (Meet/Zoom/ecc.), impostato dal
      // professionista — richiesta esplicita dell'utente.
      meetingLink: booking.meetingLink,
      // Babysitter e Dogsitter (docs/changelog/2026-12-17-mestieri-di-cura-incontro-emergenze.md):
      // incontro di conoscenza della richiesta, contatto di emergenza e veterinario scritti dal cliente.
      meetingMode: careMeetingMode(booking.quote?.guidedRequest.meetingMode),
      emergency: {
        contactName: booking.emergencyContactName,
        contactPhone: booking.emergencyContactPhone,
        vetName: booking.vetName,
        vetPhone: booking.vetPhone,
        vetConsent: booking.vetConsentAt !== null,
      },
      // A domicilio o online: "Arrivo" o "Ti contatta" davanti all'ora (docs/changelog/2026-11-25-orari-di-arrivo-validi.md).
      serviceMode: booking.serviceMode ?? null,
      // Il professionista ha eliminato l'account (soft-delete, simmetrico a
      // clientAccountDeleted lato professionista) — richiesta esplicita
      // dell'utente: "Lavori accettati" deve segnalarlo e offrire
      // l'eliminazione della prenotazione dalla propria lista.
      professionalAccountDeleted: booking.professionalProfile.deletedAt !== null,
      // La copia del documento è pronta e il cliente non l'ha ancora scaricata, o il professionista l'ha
      // riscaricata dopo: pallino sulla colonna Documenti (docs/changelog/2026-12-01-colonna-documenti.md).
      newDocument: newClientDocument(booking.status, booking.courtesyDocument, booking.jobPayment),
      clientConfirmedCompletedAt: booking.clientConfirmedCompletedAt?.toISOString() ?? null,
      earlyCompletionAskedAt: booking.earlyCompletionAskedAt?.toISOString() ?? null,
      // "Sto arrivando" del professionista, mostrato in cima alla scheda (docs/CHANGELOG.md §346).
      onTheWayAt: booking.onTheWayAt?.toISOString() ?? null,
      // Lavoro su più giorni: richiesta di interrompere e lavoro interrotto (docs/changelog/2026-12-09-lavori-piu-giorni-interrompere.md).
      interruptRequestedAt: booking.interruptRequestedAt?.toISOString() ?? null,
      skipDayRequestedFor: booking.skipDayRequestedFor,
      interruptedAt: booking.interruptedAt?.toISOString() ?? null,
      // Preavviso per annullare valido per questo lavoro (docs/CHANGELOG.md §347): 24 ore per i lavori di prima.
      cancellationNoticeHours: booking.cancellationNoticeHours ?? DEFAULT_CANCELLATION_NOTICE_HOURS,
      // Solo la prima visita di un lavoro ricorrente ha un acconto e una data da cambiare sul preventivo.
      // Tolto se il cliente non ha mai avuto il tempo di annullare gratis (docs/changelog/2026-11-13-annullare-pagina-aperta.md).
      withdrawalUntil: booking.withdrawalUntil?.toISOString() ?? null,
      earlyStartRequested: !!booking.earlyStartRequestedAt,
      withdrawnAt: booking.withdrawnAt?.toISOString() ?? null,
      lateCancelKeepsDeposit: depositKeptOnLateCancel(booking.ownQuote?.lateCancelKeepsDeposit, booking.acceptedTerms),
      // Altra data proposta sul preventivo accettato, in attesa del professionista.
      dateChange: bookingDateChange(booking, booking.ownQuote ?? (booking.recurringJobId ? booking.quote : null)),
      professionalCompletionPhotoUrls: booking.professionalCompletionPhotoUrls,
      clientCompletionPhotoUrls: booking.clientCompletionPhotoUrls,
      recurring: recurringVisitInfo(booking),
    }));
  }
}

/** Stesse condizioni della copia nei documenti del cliente (`CourtesyCopyService.forClient`), in più non ancora scaricata da lui. */
function newClientDocument(
  status: string,
  doc: { kind: string; pdfDownloadedAt: Date | null; pdfTotalEurCents: number | null; clientDownloadedAt: Date | null } | null,
  jobPayment: Parameters<typeof courtesyTotalEurCents>[0],
): boolean {
  if (status !== "COMPLETED" || doc?.kind !== "RECEIPT" || !doc.pdfDownloadedAt) return false;
  if (courtesyAmountChanged(doc.pdfTotalEurCents, courtesyTotalEurCents(jobPayment))) return false;
  return !doc.clientDownloadedAt || doc.clientDownloadedAt < doc.pdfDownloadedAt;
}
