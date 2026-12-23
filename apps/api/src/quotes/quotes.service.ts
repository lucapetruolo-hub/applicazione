import { arrivalTimeProblem, careQuoteTimesProblem } from "./arrival-time";
import { SubscriptionsService } from "../subscriptions/subscriptions.service";
import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, type PrismaClient } from "@professionisti/database";
import {
  JOB_STAGES_MIN_DAYS,
  jobStagesAllowed,
  stagePercentsError,
  ownClientRequest,
  formatServicePriceRange,
  describePaymentOffer,
  CLAUSES_REQUIRED_FOR_QUOTES_MESSAGE,
  CLAUSES_VERSION,
  IDENTITY_REQUIRED_FOR_QUOTES_MESSAGE,
  MAX_JOB_DAYS,
  MAX_JOB_SPAN_DAYS,
  movedSkippedDays,
  addWorkDays,
  cleanSkippedDays,
  jobSpanDays,
  jobDayCount,
  paymentChoiceIsOnline,
  paymentOfferChanged,
  quoteChangeWhat,
  quotePaymentOffer,
  onlineDepositTooLowProblem,
  quotePriceTotals,
  scheduleChangeAlternative,
  scheduleChangeBetween,
  scheduleChangeObject,
  appointmentStillAhead,
  wallClockNow,
  multiDayDates,
  jobEndPlusOneDay,
  jobEndOn,
  isExtraDayProposal,
  formatAppointmentDate,
  type ProposeQuoteDateInput,
  type QuoteSelfInput,
  type RejectQuoteInput,
  notificationJobLabel,
  RECURRING_FREQUENCY_LABELS,
  recurringAllowedForCategory,
  type RecurringFrequency,
  bookingCancellationMoney,
  cancellationPhase,
  cancellationTerms,
  cancellationTermsText,
  depositKeptOnLateCancel,
  toJobPaymentSummary,
  BOARD_MAX_QUOTES,
  isLateCancellation,
  careMeetingMode,
  MOVING_CATEGORY,
  MOVING_NEEDS_REGISTER_MESSAGE,
  MOVING_NEEDS_VAT_MESSAGE,
  movingRequestAllowed,
  movingServiceBlocked,
  movingWork, needsEarlyStartRequest, EARLY_START_REQUIRED_MESSAGE } from "@professionisti/shared";
import { MOVING_WORKER_SELECT, movingWorkerOf } from "../guided-requests/moving-worker";
import { ACTIVE_QUOTE_STATUSES } from "../request-board/board-rules";
import { PRISMA } from "../prisma/prisma.module";
import { formatSlotForTimeline } from "../common/format-date.util";
import { slotCapacity } from "../common/availability.util";
import { NotificationsService } from "../notifications/notifications.service";
import { ProfessionalMetricsService } from "../professional-metrics/professional-metrics.service";
import { TimelineService } from "../timeline/timeline.service";
import { quoteResendWindow } from "./quote-resend";
import { onlinePaymentsEnabled } from "../job-payments/online-payments-enabled";
import { jobStagesEnabled } from "../job-payments/job-stages-enabled";
import { stripeVerified } from "../professional-fiscal/public-visibility";
import { clauseApprovalNeeded } from "../clause-approval/clause-approval-needed";
import { identityVerificationNeeded } from "../identity-verification/identity-provider-env";
import { countBookingsInSlot, countOverlapping, loadCommitments, lockProfessionalAgenda } from "../agenda/commitments";
import { hasOtherJob } from "../bookings/one-job-per-request";
import { JOB_LIMIT_REACHED_MESSAGE } from "../subscriptions/subscription-rules";
import { WhatsAppService } from "../whatsapp/whatsapp.service";

/** Preventivo su una richiesta che il cliente ha eliminato (docs/CHANGELOG.md §343). */
const WITHDRAWN_BY_CLIENT_MESSAGE = "Il cliente ha ritirato questa richiesta.";


/** Appuntamento "prima"/"dopo" nel payload delle notifiche, per le email (docs/CHANGELOG.md §228). */
function slotPayload(start: Date, end: Date | null | undefined): { start: string; end: string | null } {
  return { start: start.toISOString(), end: end ? end.toISOString() : null };
}

/** Altra data in sospeso su un appuntamento già fissato, con chi deve rispondere. */
type BookedDateChange = {
  quote: {
    id: string;
    guidedRequestId: string;
    professionalProfileId: string;
    status: string;
    clientProposedDate: Date;
    clientProposedEndDate: Date | null;
    clientProposedSkippedDays: string[];
    guidedRequest: { clientId: string; serviceMode: "HOME" | "ONLINE" | null };
  };
  booking: { id: string; status: string; scheduledAt: Date; scheduledEndAt: Date | null; skippedDays: string[]; serviceMode: "HOME" | "ONLINE" | null; quoteId: string | null; withdrawalUntil: Date | null; earlyStartRequestedAt: Date | null };
  answeredBy: "CLIENT" | "PROFESSIONAL";
  professionalUserId: string;
};

/** Nessuna proposta di data in sospeso, sul preventivo e sul lavoro. */
/** "Servono altri giorni": al massimo tanti giorni in una volta. */
export const MAX_EXTRA_DAYS = 5;

const NO_PROPOSAL = { clientProposedDate: null, clientProposedEndDate: null, clientProposedSkippedDays: [] as string[], clientProposedNote: null, professionalCounterNote: null, proposedDateAcceptedAt: null };
const NO_DATE_CHANGE = { rescheduleRequestedAt: null, rescheduleProposedBy: null, rescheduleReminderAt: null, rescheduleLastCallAt: null, rescheduleRounds: 0 } as const;

/**
 * I lavori di una serie (lavoro ricorrente) nati da questo preventivo: la
 * prima visita ha `quoteId`, le altre stanno sulla serie. Una proposta di
 * data alla volta per serie, perché la data proposta sta sul preventivo
 * (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md).
 */
const ofQuote = (quoteId: string) => ({ OR: [{ quoteId }, { recurringJob: { quoteId } }] });

const OTHER_PROFESSIONAL_CHOSEN = "Il cliente ha già scelto un altro professionista per questa richiesta.";
@Injectable()
export class QuotesService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly notificationsService: NotificationsService,
    private readonly professionalMetricsService: ProfessionalMetricsService,
    private readonly timelineService: TimelineService,
    private readonly subscriptionsService: SubscriptionsService,
    private readonly whatsAppService: WhatsAppService,
  ) {}

  async createOrUpdate(userId: string, input: QuoteSelfInput) {
    const professionalProfile = await this.prisma.professionalProfile.findUnique({ where: { userId } });
    if (!professionalProfile) {
      throw new NotFoundException("Completa prima il tuo profilo professionista.");
    }

    // Il preventivo si può inviare solo se il professionista ha ricevuto il
    // lead per questa richiesta (fan-out in guided-requests) — evita che
    // chiunque possa rispondere a richieste non sue (CLAUDE.md §8).
    const lead = await this.prisma.lead.findUnique({
      where: {
        guidedRequestId_professionalProfileId: {
          guidedRequestId: input.requestId,
          professionalProfileId: professionalProfile.id,
        },
      },
      include: { guidedRequest: { include: { client: true, category: { select: { label: true, slug: true } } } } },
    });
    if (!lead) {
      // Il cliente può eliminare una richiesta senza preventivi (§343):
      // a chi la stava ancora guardando lo si dice chiaramente.
      const requestExists = await this.prisma.guidedRequest.count({ where: { id: input.requestId } });
      if (!requestExists) {
        throw new NotFoundException("Il cliente ha eliminato questa richiesta.");
      }
      throw new ForbiddenException("Non hai ricevuto questa richiesta.");
    }
    // Ritirata dal cliente con "Elimina richiesta" (§343): niente preventivi nuovi né modifiche.
    if (lead.guidedRequest.closedReason === "CANCELED_BY_CLIENT") {
      throw new ForbiddenException(WITHDRAWN_BY_CLIENT_MESSAGE);
    }
    // Richiesta esplicita dell'utente: se il cliente ha eliminato il
    // proprio account nel frattempo, non si può più inviare o modificare un
    // preventivo per questa richiesta — resta comunque visibile in
    // dashboard ("traccia completa"), solo bloccata per nuove operazioni.
    if (lead.guidedRequest.client.deletedAt) {
      throw new ForbiddenException("Il cliente ha eliminato il proprio account: non puoi più inviare o modificare un preventivo per questa richiesta.");
    }

    const existingQuote = await this.prisma.quote.findFirst({
      where: { guidedRequestId: input.requestId, professionalProfileId: professionalProfile.id },
      include: { items: { orderBy: { position: "asc" } } },
    });
    // Modificabile solo finché il cliente non ha ancora agito (richiesta
    // esplicita dell'utente: "Modifica preventivo" nella dashboard) — un
    // preventivo già accettato/rifiutato/ritirato/con una data proposta in
    // sospeso ha un ciclo di vita separato (rispettivamente: già prenotato,
    // QuotesService.rejectByClient/withdrawByProfessional,
    // proposeDate/confirmProposedDate/rejectProposedDate), riscriverlo qui
    // sotto lo confonderebbe con l'altra parte.
    //
    // Eccezione: un preventivo rifiutato dal cliente si può sostituire con
    // uno nuovo (docs/CHANGELOG.md §188) finché la richiesta è aperta e non
    // è scaduta — scadenza contata dall'invio della richiesta, mai dal
    // rifiuto (vedi quoteResendWindow).
    let isResend = false;
    if (existingQuote?.status === "REJECTED") {
      const booking = await this.prisma.booking.findUnique({ where: { quoteId: existingQuote.id }, select: { id: true } });
      const { canResend } = quoteResendWindow({
        quoteStatus: existingQuote.status,
        hasBooking: booking !== null,
        request: lead.guidedRequest,
        clientDeleted: false,
      });
      if (!canResend) {
        throw new ForbiddenException("La richiesta è chiusa o scaduta: non puoi più inviare un nuovo preventivo.");
      }
      isResend = true;
    } else if (existingQuote && existingQuote.status !== "SENT") {
      throw new ForbiddenException("Questo preventivo non è più modificabile da qui.");
    }

    // Il cliente ha già accettato il preventivo di un altro professionista:
    // la richiesta è chiusa per tutti gli altri, niente invii nuovi
    // (decisione di Luca del 17/12/2026, docs/changelog/2026-12-17-scadenze-richieste.md).
    if ((!existingQuote || isResend) && (await hasOtherJob(this.prisma, input.requestId))) {
      throw new ConflictException(OTHER_PROFESSIONAL_CHOSEN);
    }

    // Documento e selfie prima del primo preventivo (decisione dell'utente,
    // docs/CHANGELOG.md §253): così il cliente non riceve mai un preventivo
    // da chi non ha verificato l'identità. Un preventivo già inviato resta
    // modificabile.
    if ((!existingQuote || isResend) && identityVerificationNeeded(professionalProfile)) {
      throw new ForbiddenException(IDENTITY_REQUIRED_FOR_QUOTES_MESSAGE);
    }
    // Clausole pesanti dei Termini approvate a parte, con partita IVA o azienda
    // (docs/changelog/2026-12-23-clausole-da-approvare.md).
    if ((!existingQuote || isResend) && professionalProfile.clausesApprovedVersion !== CLAUSES_VERSION) {
      const fiscal = await this.prisma.professionalFiscalProfile.findUnique({ where: { professionalProfileId: professionalProfile.id }, select: { entityType: true } });
      if (clauseApprovalNeeded(professionalProfile, fiscal?.entityType)) throw new ForbiddenException(CLAUSES_REQUIRED_FOR_QUOTES_MESSAGE);
    }

    // Traslochi e sgomberi: da privato niente trasporti, sgomberi solo con l'Albo
    // (docs/changelog/2026-12-23-traslochi-senza-partita-iva.md). Vale anche per
    // le voci scritte a mano e se il tipo di attività è cambiato dopo la richiesta.
    if (lead.guidedRequest.category.slug === MOVING_CATEGORY) {
      const row = await this.prisma.professionalProfile.findUnique({ where: { id: professionalProfile.id }, select: MOVING_WORKER_SELECT });
      if (row) {
        const worker = movingWorkerOf(row);
        const blockedItem = input.items.find((item) => ["WASTE", "TRANSPORT"].includes(movingWork(item.name).kind) && movingServiceBlocked(item.name, worker) !== null);
        if (blockedItem || !movingRequestAllowed(lead.guidedRequest.description, worker)) {
          throw new ForbiddenException(worker.isPrivate ? MOVING_NEEDS_VAT_MESSAGE : MOVING_NEEDS_REGISTER_MESSAGE);
        }
      }
    }

    // Lavori del periodo esauriti (decisione dell'utente, docs/CHANGELOG.md
    // §362): niente preventivi nuovi finché non passa al livello superiore o
    // non ripartono i lavori. Un preventivo già mandato resta modificabile.
    // Un cliente arrivato dal suo link personale non conta nei lavori: a lui
    // si risponde sempre (docs/changelog/2026-11-08-canale-del-professionista.md).
    if ((!existingQuote || isResend) && professionalProfile.jobLimitReachedAt && !ownClientRequest(lead.guidedRequest, professionalProfile.id)) {
      throw new ForbiddenException(JOB_LIMIT_REACHED_MESSAGE);
    }

    // Richiesta presa da "Lavori cercati": al massimo 5 preventivi in tutto
    // (decisione di Luca, docs/changelog/2026-11-17-bacheca-rispondi.md). Un
    // preventivo già mandato resta modificabile.
    if ((!existingQuote || isResend) && lead.fromBoardAt) {
      const activeQuotes = await this.prisma.quote.count({
        where: { guidedRequestId: input.requestId, professionalProfileId: { not: professionalProfile.id }, status: { in: [...ACTIVE_QUOTE_STATUSES] } },
      });
      if (activeQuotes >= BOARD_MAX_QUOTES) {
        throw new ForbiddenException(`Il cliente ha già ricevuto ${BOARD_MAX_QUOTES} preventivi per questa richiesta: non se ne possono mandare altri.`);
      }
    }

    // Modi di pagamento offerti al cliente (docs/CHANGELOG.md §237). Senza
    // pagamenti online attivi deve restare almeno il pagamento diretto, o il
    // cliente non potrebbe accettare. L'acconto online lo offre solo chi ha
    // completato la verifica su Stripe (§241): per gli altri il valore di
    // serie è il solo pagamento diretto.
    const fiscal = await this.prisma.professionalFiscalProfile.findUnique({
      where: { professionalProfileId: professionalProfile.id },
      select: { stripePayoutsEnabled: true },
    });
    const canOfferOnline = !onlinePaymentsEnabled() || stripeVerified(fiscal);
    const offer = quotePaymentOffer({
      paymentOptions: input.paymentOptions ?? (canOfferOnline ? undefined : ["DIRECT"]),
      depositPercent: input.depositPercent,
    });
    if (!onlinePaymentsEnabled() && !offer.paymentOptions.includes("DIRECT")) {
      throw new BadRequestException("Il pagamento online non è ancora attivo: lascia anche il pagamento diretto.");
    }
    if (!canOfferOnline && offer.paymentOptions.some(paymentChoiceIsOnline)) {
      throw new BadRequestException("Per offrire l'acconto online completa prima la verifica su Stripe in Fisco e pagamenti, scheda Pagamenti online.");
    }

    // Acconto online troppo basso. Il tetto di 2.000 € non c'è più
    // (docs/changelog/2026-12-03-perdite-a-stripe-senza-tetto.md).
    if (onlinePaymentsEnabled() && offer.paymentOptions.some(paymentChoiceIsOnline)) {
      const { totalMinEurCents } = quotePriceTotals(input.items.map((item) => ({ priceMinEurCents: item.priceMinEurCents ?? null, priceMaxEurCents: item.priceMaxEurCents ?? null })));
      const problem = onlineDepositTooLowProblem({ paymentOptions: offer.paymentOptions, depositPercent: offer.depositPercent, totalMinEurCents });
      if (problem) throw new BadRequestException(problem);
    }

    if (input.rememberPaymentOffer) {
      await this.prisma.professionalProfile.update({
        where: { id: professionalProfile.id },
        data: { defaultPaymentOptions: offer.paymentOptions, defaultDepositPercent: offer.depositPercent },
      });
    }

    // Mai un appuntamento già cominciato (collaudo B-05, D-09, I agente): un
    // preventivo per "oggi 08:00–13:00" mandato alle 14:50 veniva accettato e pagato.
    // Una fascia già cominciata va ancora bene finché non è finita
    // (docs/changelog/2026-11-11-fascia-in-corso.md).
    if (!appointmentStillAhead(input.estimatedStartDate, input.estimatedEndDate)) {
      throw new BadRequestException("Questo orario è già passato: scegli un'altra data o un orario più tardi.");
    }

    // Fine dopo l'inizio, al massimo MAX_JOB_DAYS giorni (lavori su più giorni, docs/CHANGELOG.md §310).
    if (input.estimatedEndDate) {
      if (new Date(input.estimatedEndDate) <= new Date(input.estimatedStartDate)) {
        throw new BadRequestException("L'ora di fine deve essere dopo l'ora di inizio.");
      }
      if (jobDayCount(input.estimatedStartDate, input.estimatedEndDate, input.skippedDays) > MAX_JOB_DAYS) {
        throw new BadRequestException(`Un lavoro può durare al massimo ${MAX_JOB_DAYS} giorni.`);
      }
      if (jobSpanDays(input.estimatedStartDate, input.estimatedEndDate) > MAX_JOB_SPAN_DAYS) {
        throw new BadRequestException(`Dal primo all'ultimo giorno passano al massimo ${MAX_JOB_SPAN_DAYS} giorni.`);
      }
    }
    // Giorni saltati dentro il lavoro, mai il primo né l'ultimo
    // (docs/changelog/2026-12-09-lavori-piu-giorni-giorni-a-scelta.md).
    const skippedDays = cleanSkippedDays(input.estimatedStartDate, input.estimatedEndDate ?? null, input.skippedDays);
    if (skippedDays === null) throw new BadRequestException("I giorni da saltare devono stare tra il primo e l'ultimo giorno del lavoro.");

    // Ora indicativa di arrivo dentro la fascia (docs/changelog/2026-11-11-fasce-ampie.md).
    const arrivalTime = input.arrivalTime ?? null;
    const arrivalProblem = arrivalTimeProblem(input.estimatedStartDate, input.estimatedEndDate, arrivalTime);
    if (arrivalProblem) throw new BadRequestException(arrivalProblem);
    // Babysitter e Dogsitter: inizio e fine esatti, niente ora di arrivo
    // (proposta 8, docs/changelog/2026-12-17-babysitter-orari-esatti.md).
    const careProblem = careQuoteTimesProblem(lead.guidedRequest.category.slug, input.estimatedEndDate, arrivalTime);
    if (careProblem) throw new BadRequestException(careProblem);

    // Lavoro ricorrente solo per i mestieri a visite ripetute
    // (docs/changelog/2026-11-09-lavori-ricorrenti.md); assente = come prima.
    const repeatEvery = input.repeatEvery === undefined ? (existingQuote?.repeatEvery ?? null) : input.repeatEvery;
    if (repeatEvery && !recurringAllowedForCategory(lead.guidedRequest.category.slug)) {
      throw new BadRequestException("Il lavoro ricorrente si può proporre solo per pulizie, giardiniere e dogsitter.");
    }
    // Ogni visita si paga come la prima (decisione di Luca del 09/11): online
    // con la carta salvata o diretto. Acconto online con saldo diretto no:
    // ogni visita chiederebbe un nuovo acconto.
    if (repeatEvery && offer.paymentOptions.includes("MIXED")) {
      throw new BadRequestException("Per un lavoro ricorrente offri il pagamento diretto o tutto con la carta sul sito, senza \"acconto con la carta, il resto direttamente a te\".");
    }

    // Pagamento a tappe (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md):
    // solo con l'interruttore acceso, lavori da 5 giorni, tutto online offerto.
    const stagePercents = input.stagePercents ?? [];
    if (stagePercents.length > 0) {
      if (!jobStagesEnabled()) throw new BadRequestException("Il pagamento a tappe non è ancora attivo.");
      if (repeatEvery) throw new BadRequestException("Un lavoro ricorrente non si paga a tappe.");
      const workDays = input.estimatedEndDate ? jobDayCount(input.estimatedStartDate, input.estimatedEndDate, skippedDays) : 1;
      if (!jobStagesAllowed({ workDays, paymentOptions: offer.paymentOptions })) {
        throw new BadRequestException(`Le tappe si possono usare nei lavori da ${JOB_STAGES_MIN_DAYS} giorni in su con il pagamento tutto online.`);
      }
      const stageProblem = stagePercentsError(stagePercents, offer.depositPercent);
      if (stageProblem) throw new BadRequestException(stageProblem);
    }

    await this.timelineService.assertNoContactsInNotes(input.requestId, professionalProfile.id, [input.notes, ...input.items.map((item) => item.name)]);
    const data = {
      repeatEvery,
      stagePercents,
      paymentOptions: offer.paymentOptions,
      depositPercent: offer.paymentOptions.some(paymentChoiceIsOnline) ? offer.depositPercent : null,
      // Preavviso per annullare (di serie quello del profilo) e acconto
      // trattenuto, che ha senso solo con l'acconto online (docs/CHANGELOG.md §348).
      cancellationNoticeHours: input.cancellationNoticeHours ?? existingQuote?.cancellationNoticeHours ?? professionalProfile.cancellationNoticeHours,
      // Con l'incontro di conoscenza chiesto dal cliente (Babysitter e Dogsitter) l'acconto torna
      // sempre: se dopo l'incontro non va avanti annulla gratis
      // (docs/changelog/2026-12-17-mestieri-di-cura-incontro-emergenze.md).
      lateCancelKeepsDeposit:
        offer.paymentOptions.some(paymentChoiceIsOnline) && !careMeetingMode(lead.guidedRequest.meetingMode)
          ? (input.lateCancelKeepsDeposit ?? existingQuote?.lateCancelKeepsDeposit ?? false)
          : false,
      estimatedStartDate: new Date(input.estimatedStartDate),
      estimatedEndDate: input.estimatedEndDate ? new Date(input.estimatedEndDate) : null,
      skippedDays,
      arrivalTime,
      notes: input.notes,
      // Il nuovo preventivo torna "inviato" e perde la nota del rifiuto
      // precedente (resta nella cronologia); createdAt resta il primo invio.
      ...(isResend
        ? { status: "SENT" as const, rejectionNote: null, resentAt: new Date(), professionalCounterNote: null, previousStartDate: null, previousEndDate: null }
        : {}),
    };

    // Cosa cambia di "quando" rispetto al preventivo già inviato: data,
    // orario o entrambi (docs/CHANGELOG.md §180).
    const scheduleChange = existingQuote && !isResend
      ? scheduleChangeBetween(
          { start: existingQuote.estimatedStartDate, end: existingQuote.estimatedEndDate },
          { start: data.estimatedStartDate, end: data.estimatedEndDate },
        )
      : null;

    // Cosa cambia oltre a "quando": voci e note (docs/CHANGELOG.md §196),
    // per avvisare il cliente anche di un preventivo aggiornato senza cambio
    // di data.
    const itemsKey = (items: { name: string; priceMinEurCents?: number | null; priceMaxEurCents?: number | null }[]) =>
      items
        .map((item) => JSON.stringify([item.name.trim(), item.priceMinEurCents ?? null, item.priceMaxEurCents ?? null]))
        .sort()
        .join("|");
    // Cambiare la ripetizione cambia cosa costa: si avvisa come un cambio delle voci.
    const repeatChanged = !!existingQuote && !isResend && (existingQuote.repeatEvery ?? null) !== repeatEvery;
    const itemsChanged = !!existingQuote && (itemsKey(existingQuote.items) !== itemsKey(input.items) || repeatChanged);
    const notesChanged = !!existingQuote && (existingQuote.notes ?? "").trim() !== (input.notes ?? "").trim();
    // Anche un cambio dei soli modi di pagamento si avvisa al cliente.
    const paymentChanged = !!existingQuote && paymentOfferChanged(quotePaymentOffer(existingQuote), offer);
    // Totale prima e dopo: se cambia, il cliente vede il vecchio sbarrato
    // accanto al nuovo (docs/CHANGELOG.md §196).
    const totalsBefore = existingQuote ? quotePriceTotals(existingQuote.items) : null;
    const totalsAfter = quotePriceTotals(input.items.map((item) => ({ priceMinEurCents: item.priceMinEurCents ?? null, priceMaxEurCents: item.priceMaxEurCents ?? null })));
    const priceChanged =
      !!totalsBefore &&
      !isResend &&
      (totalsBefore.totalMinEurCents !== totalsAfter.totalMinEurCents || totalsBefore.totalMaxEurCents !== totalsAfter.totalMaxEurCents);
    // Cifre nuove nell'email del preventivo modificato (collaudo 08/11,
    // gruppo 7): voce per voce e totale, prima e dopo.
    const priceFigures =
      priceChanged && totalsBefore
        ? {
            priceBefore: formatServicePriceRange(totalsBefore.totalMinEurCents, totalsBefore.totalMaxEurCents),
            priceAfter: formatServicePriceRange(totalsAfter.totalMinEurCents, totalsAfter.totalMaxEurCents),
          }
        : {};
    const itemFigures = itemsChanged
      ? {
          items: input.items.map((item) => ({
            name: item.name.trim(),
            price: formatServicePriceRange(item.priceMinEurCents ?? null, item.priceMaxEurCents ?? null),
          })),
        }
      : {};
    const priceData = isResend
      ? { previousPriceMinEurCents: null, previousPriceMaxEurCents: null }
      : priceChanged && totalsBefore
        ? { previousPriceMinEurCents: totalsBefore.totalMinEurCents, previousPriceMaxEurCents: totalsBefore.totalMaxEurCents }
        : {};

    const quote = existingQuote
      ? await this.prisma.quote.update({
          where: { id: existingQuote.id },
          // Il cliente vede "prima → ora" come lo vede il professionista
          // (docs/CHANGELOG.md §186): si ricorda l'appuntamento sostituito.
          // Data cambiata: non è più quella del cliente accettata (E1-02).
          data: scheduleChange
            ? { ...data, ...priceData, previousStartDate: existingQuote.estimatedStartDate, previousEndDate: existingQuote.estimatedEndDate, proposedDateAcceptedAt: null }
            : { ...data, ...priceData, ...(isResend ? { proposedDateAcceptedAt: null } : {}) },
        })
      : await this.prisma.quote.create({
          data: {
            ...data,
            guidedRequestId: input.requestId,
            professionalProfileId: professionalProfile.id,
          },
        });

    // Voci sostituite per intero ad ogni invio/modifica del preventivo,
    // stesso pattern di ProfessionalService in ProfessionalsService, in
    // un'unica transazione (docs/CHANGELOG.md §287).
    await this.prisma.$transaction([
      this.prisma.quoteItem.deleteMany({ where: { quoteId: quote.id } }),
      this.prisma.quoteItem.createMany({
        data: input.items.map((item) => ({
          quoteId: quote.id,
          name: item.name,
          priceMinEurCents: item.priceMinEurCents ?? null,
          priceMaxEurCents: item.priceMaxEurCents ?? null,
        })),
      }),
    ]);

    // Solo al primo invio (non ad ogni modifica successiva): il cliente ha
    // già visto il preventivo la prima volta, una modifica non è "novità"
    // da badge — coerente con la stessa distinzione già fatta altrove nel
    // progetto (es. isNewUser per l'auth Google).
    if (isResend) {
      // Nuovo preventivo dopo il rifiuto (docs/CHANGELOG.md §188): per il
      // cliente è una novità come il primo invio, ma nessuna metrica di
      // "prima risposta" (il tempo di risposta resta quello del primo invio,
      // contato dall'arrivo della richiesta).
      await this.notificationsService.notify(lead.guidedRequest.clientId, "NEW_QUOTE", {
        guidedRequestId: lead.guidedRequestId,
        quoteId: quote.id,
        businessName: professionalProfile.businessName,
        category: lead.guidedRequest.category.label,
        jobLabel: notificationJobLabel(lead.guidedRequest.description),
        resent: true,
        // Totale nell'email (miglioria del collaudo 08/11).
        totalMinEurCents: totalsAfter.totalMinEurCents,
        totalMaxEurCents: totalsAfter.totalMaxEurCents,
      });
      await this.timelineService.log(
        lead.guidedRequestId,
        professionalProfile.id,
        "PROFESSIONAL",
        `Il professionista ha inviato un nuovo preventivo (${input.items.length} ${input.items.length === 1 ? "voce" : "voci"}), data prevista ${formatSlotForTimeline(data.estimatedStartDate, data.estimatedEndDate)}.`,
      );
    } else if (!existingQuote) {
      await this.notificationsService.notify(lead.guidedRequest.clientId, "NEW_QUOTE", {
        guidedRequestId: lead.guidedRequestId,
        quoteId: quote.id,
        businessName: professionalProfile.businessName,
        // Chi e quale lavoro nel testo della notifica (docs/CHANGELOG.md §349).
        category: lead.guidedRequest.category.label,
        jobLabel: notificationJobLabel(lead.guidedRequest.description),
        totalMinEurCents: totalsAfter.totalMinEurCents,
        totalMaxEurCents: totalsAfter.totalMaxEurCents,
      });
      // Metriche di affidabilità (CLAUDE.md §15, evento 2): prima risposta
      // del professionista a QUESTO lead — minuti da quando gli è arrivato
      // (Lead.createdAt), non dalla creazione della richiesta originale.
      const responseMinutes = (Date.now() - lead.createdAt.getTime()) / 60_000;
      await this.professionalMetricsService.recordFirstResponse(professionalProfile.id, responseMinutes);
      await this.timelineService.log(
        lead.guidedRequestId,
        professionalProfile.id,
        "PROFESSIONAL",
        `Il professionista ha inviato un preventivo (${input.items.length} ${input.items.length === 1 ? "voce" : "voci"}), data prevista ${formatSlotForTimeline(data.estimatedStartDate, data.estimatedEndDate)}.`,
      );
    } else if (scheduleChange) {
      // Richiesta esplicita dell'utente: se il professionista modifica un
      // preventivo già inviato cambiando la data/orario, il cliente deve
      // saperlo — a differenza delle altre modifiche (voci, note), che
      // restano silenziose perché non cambiano "quando" arriva il
      // professionista, il dato che il cliente ha già visto e su cui può
      // aver già preso decisioni.
      await this.notificationsService.notify(lead.guidedRequest.clientId, "QUOTE_DATE_CHANGED", {
        guidedRequestId: lead.guidedRequestId,
        quoteId: quote.id,
        businessName: professionalProfile.businessName,
        // Se cambiano anche le cifre, l'email le dice insieme alla data.
        ...priceFigures,
        // Il totale sempre, per vederlo prima di accettare (Luca sì il 20/12, docs/changelog/2026-12-20-migliorie-prova-alla-cieca.md).
        total: formatServicePriceRange(totalsAfter.totalMinEurCents, totalsAfter.totalMaxEurCents),
        // "(non cambia)" solo quando è sicuro: c'era un totale e non è un nuovo invio.
        ...(totalsBefore && !isResend && !priceChanged ? { totalUnchanged: true } : {}),
        ...itemFigures,
        change: scheduleChange,
        // Prima e dopo nell'email (docs/CHANGELOG.md §228).
        from: slotPayload(existingQuote!.estimatedStartDate, existingQuote!.estimatedEndDate),
        to: slotPayload(data.estimatedStartDate, data.estimatedEndDate),
      });
      await this.timelineService.log(
        lead.guidedRequestId,
        professionalProfile.id,
        "PROFESSIONAL",
        `Il professionista ha modificato ${scheduleChangeObject(scheduleChange)} del preventivo: ora è ${formatSlotForTimeline(data.estimatedStartDate, data.estimatedEndDate)}.`,
      );
    } else if (existingQuote) {
      // Modifica che non tocca la data (voci/note): prima era silenziosa,
      // ora il cliente viene avvisato se voci o note cambiano davvero
      // (docs/CHANGELOG.md §196, richiesta dell'utente); resta comunque un
      // evento della cronologia.
      const what = quoteChangeWhat({ itemsChanged, notesChanged, paymentChanged });
      if (what) {
        const notes = input.notes?.trim();
        await this.notificationsService.notify(lead.guidedRequest.clientId, "QUOTE_UPDATED", {
          guidedRequestId: lead.guidedRequestId,
          quoteId: quote.id,
          businessName: professionalProfile.businessName,
          itemsChanged,
          notesChanged,
          paymentChanged,
          ...(paymentChanged ? { paymentOffer: describePaymentOffer(offer) } : {}),
          ...(notesChanged && notes ? { note: notes } : {}),
          // Note di prima nell'email (docs/CHANGELOG.md §228).
          ...(notesChanged && existingQuote.notes?.trim() ? { previousNote: existingQuote.notes.trim() } : {}),
          ...priceFigures,
          ...itemFigures,
        });
      }
      const priceText =
        priceChanged && totalsBefore
          ? ` Totale: da ${formatServicePriceRange(totalsBefore.totalMinEurCents, totalsBefore.totalMaxEurCents)} a ${formatServicePriceRange(totalsAfter.totalMinEurCents, totalsAfter.totalMaxEurCents)}.`
          : "";
      const noteText = notesChanged && input.notes?.trim() ? ` Nota: "${input.notes.trim()}"` : "";
      const paymentText = paymentChanged ? ` Pagamento offerto: ${describePaymentOffer(offer)}.` : "";
      const repeatText = repeatChanged ? ` Ripetizione: ${repeatEvery ? RECURRING_FREQUENCY_LABELS[repeatEvery as RecurringFrequency].toLowerCase() : "una volta sola"}.` : "";
      // Lo stesso preventivo mandato di nuovo, identico (la riprova da sola dopo
      // una rete caduta, docs/changelog/2026-11-19-errore-di-rete-in-italiano.md):
      // niente riga "ha modificato il preventivo" nella cronologia.
      const identical =
        !what &&
        (existingQuote.arrivalTime ?? null) === (data.arrivalTime ?? null) &&
        existingQuote.cancellationNoticeHours === data.cancellationNoticeHours &&
        existingQuote.lateCancelKeepsDeposit === data.lateCancelKeepsDeposit;
      if (!identical) {
        await this.timelineService.log(
          lead.guidedRequestId,
          professionalProfile.id,
          "PROFESSIONAL",
          what
            ? `Il professionista ha aggiornato ${what} del preventivo, senza cambiare data e orario.${priceText}${paymentText}${repeatText}${noteText}`
            : "Il professionista ha modificato il preventivo.",
        );
      }
    }
    if (existingQuote) {
      // Metriche di affidabilità (CLAUDE.md §15, evento 7): modificare un
      // preventivo già inviato (voci/note/data) resta un'azione del
      // professionista ai fini di "ultima attività" — il primo invio è già
      // coperto sopra da recordFirstResponse.
      await this.professionalMetricsService.touchActivity(professionalProfile.id);
    }

    return { id: quote.id, status: quote.status };
  }

  /**
   * Il cliente propone una data diversa da quella indicata dal
   * professionista, scelta tra le fasce esatte libere della sua agenda
   * (mai una data libera scollegata — validata comunque qui). Non crea
   * ancora una prenotazione: resta MODIFICATION_REQUESTED finché il
   * professionista non conferma (evita che due clienti "vincano" la stessa
   * fascia solo proponendola — la capienza va rivalidata alla conferma,
   * stessa cautela di bookAgendaSlot/resolveGenericSlot).
   */
  async proposeDate(clientId: string, quoteId: string, input: ProposeQuoteDateInput) {
    const quote = await this.prisma.quote.findUnique({
      where: { id: quoteId },
      include: { guidedRequest: true, booking: true, professionalProfile: true },
    });
    if (!quote) {
      throw new NotFoundException("Preventivo non trovato.");
    }
    if (quote.guidedRequest.clientId !== clientId) {
      throw new ForbiddenException("Questo preventivo non è associato a una tua richiesta.");
    }
    await this.timelineService.assertNoContactsInNotes(quote.guidedRequestId, quote.professionalProfileId, [input.note]);
    // Appuntamento già fissato: "Non posso più" → "Proponi un'altra data"
    // passa di qui come ogni altra proposta, e il professionista risponde con
    // gli stessi pulsanti (Luca, 29/10/2026,
    // docs/changelog/2026-10-28-promemoria-whatsapp.md).
    // Con una proposta in sospeso su una visita si risponde su quella; si
    // può anche spostare una sola visita di un lavoro ricorrente
    // (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md).
    const booking =
      quote.booking && quote.status === "ACCEPTED"
        ? ((quote.clientProposedDate ? await this.pendingDateChangeBooking(quote.id) : null) ?? (await this.bookingToMove(quote.id, quote.booking, input.bookingId)))
        : null;
    if (booking) {
      if (booking.status !== "CONFIRMED" || booking.scheduledAt.getTime() <= wallClockNow().getTime()) {
        throw new ForbiddenException("Questo appuntamento non si può più spostare.");
      }
    } else if (quote.booking || quote.status === "ACCEPTED" || quote.status === "REJECTED" || quote.status === "WITHDRAWN") {
      // Anche un preventivo ritirato: una nota non deve rimetterlo in gioco.
      throw new ForbiddenException("Questo preventivo non è più modificabile.");
    }

    // Bug reale corretto (richiesta esplicita dell'utente): il
    // professionista può ora inserire una data/orario manuale nel primo
    // invio del preventivo, indipendente dalle fasce configurate in
    // agenda (CLAUDE.md §46) — se il cliente sceglie di "riproporre" quella
    // stessa identica data/ora (tipicamente solo per aggiungere una nota,
    // senza cambiare nulla — comportamento già previsto), `resolveFreeExactSlot`
    // la rifiuterebbe sempre con "non fa parte dell'agenda", perché non
    // corrisponde a nessuna AvailabilitySlot reale. In questo caso preciso
    // (stessa data/ora già sul preventivo) non serve rivalidare l'agenda:
    // non si sta prenotando una fascia nuova, solo confermando quella già
    // presente su questo stesso preventivo, mai ancora trasformata in una
    // Booking (quindi nessuna capacità da ricontrollare).
    const isSameAsCurrentProposal =
      !booking &&
      quote.estimatedStartDate.toISOString().slice(0, 10) === input.date &&
      quote.estimatedStartDate.toISOString().slice(11, 16) === input.startTime &&
      (quote.estimatedEndDate ? quote.estimatedEndDate.toISOString().slice(11, 16) === input.endTime : true);

    // Richiesta esplicita dell'utente ("Altro" nel menu a tendina data/ora):
    // il cliente può ora proporre un orario libero non presente
    // nell'agenda del professionista, esattamente come già può fare il
    // professionista con "Proponi un'altra data"/"Modifica"
    // (counterProposeDate, isManual) — stesso principio già in uso per la
    // data manuale del primo preventivo: finisce comunque sul calendario
    // come "In attesa" (pendingQuotesOnDate), la capienza va comunque
    // rivalidata solo alla conferma (confirmProposedDate già gestisce
    // correttamente l'assenza di una AvailabilitySlot corrispondente).
    let proposedDate: Date;
    let proposedEndDate: Date;
    if (isSameAsCurrentProposal) {
      proposedDate = quote.estimatedStartDate;
      proposedEndDate = quote.estimatedEndDate ?? quote.estimatedStartDate;
    } else if (input.isManual) {
      const date = new Date(`${input.date}T00:00:00.000Z`);
      if (Number.isNaN(date.getTime())) {
        throw new BadRequestException("Data non valida.");
      }
      const [hoursStr, minutesStr] = input.startTime.split(":");
      proposedDate = new Date(date);
      proposedDate.setUTCHours(Number(hoursStr), Number(minutesStr), 0, 0);
      const [endHoursStr, endMinutesStr] = input.endTime.split(":");
      proposedEndDate = new Date(date);
      proposedEndDate.setUTCHours(Number(endHoursStr), Number(endMinutesStr), 0, 0);
    } else {
      const resolved = await this.resolveFreeExactSlot(
        quote.professionalProfileId,
        input.date,
        input.startTime,
        input.endTime,
        quote.guidedRequest.serviceMode,
      );
      proposedDate = resolved.scheduledAt;
      proposedEndDate = resolved.scheduledEndAt;
    }
    // Un lavoro su più giorni resta della stessa durata con la nuova data di inizio (§310).
    if (!isSameAsCurrentProposal) proposedEndDate = keepJobDays(quote, proposedEndDate);
    // Mai una data già passata (docs/changelog/2026-11-11-fascia-in-corso.md):
    // prima il controllo c'era solo per gli appuntamenti già fissati e il
    // professionista scopriva il problema solo premendo "Accetta nuova data".
    if (!isSameAsCurrentProposal && !appointmentStillAhead(proposedDate, proposedEndDate)) {
      throw new BadRequestException("Scegli una data che deve ancora venire.");
    }

    // Cosa cambia rispetto all'appuntamento sul preventivo: data, orario o
    // entrambi (docs/CHANGELOG.md §180).
    const change = scheduleChangeBetween(
      booking ? { start: booking.scheduledAt, end: booking.scheduledEndAt } : { start: quote.estimatedStartDate, end: quote.estimatedEndDate },
      { start: proposedDate, end: proposedEndDate },
    );
    const note = input.note?.trim() || null;

    if (booking) {
      if (!change) throw new BadRequestException("È la data dell'appuntamento: scegline un'altra. Per dire qualcosa al professionista scrivigli in chat.");
      if (!appointmentStillAhead(proposedDate, proposedEndDate)) throw new BadRequestException("Scegli una data che deve ancora venire.");
      // Anticipato dentro i 14 giorni (docs/changelog/2026-12-23-ripensamento-14-giorni-accettazione.md).
      const earlyStart = !booking.earlyStartRequestedAt && needsEarlyStartRequest(proposedDate, booking.withdrawalUntil);
      if (earlyStart && !input.earlyStartRequested) throw new BadRequestException(EARLY_START_REQUIRED_MESSAGE);
      const now = new Date();
      // Il preventivo resta accettato e l'appuntamento com'era finché il
      // professionista non risponde; la proposta sta dove sta sempre.
      await this.prisma.$transaction([
        this.prisma.quote.update({
          where: { id: quote.id },
          data: { clientProposedDate: proposedDate, clientProposedEndDate: proposedEndDate, clientProposedNote: note, professionalCounterNote: null },
        }),
        this.prisma.booking.update({
          where: { id: booking.id },
          // Proporre un'altra data vuol dire che a quella di adesso non c'è.
          data: {
            rescheduleRequestedAt: now,
            ...(earlyStart ? { earlyStartRequestedAt: now } : {}),
            rescheduleProposedBy: "CLIENT",
            rescheduleReminderAt: null,
            rescheduleLastCallAt: null,
            // Risponde con un'altra data a una proposta: un giro in più.
            rescheduleRounds: booking.rescheduleRequestedAt ? { increment: 1 } : 1,
            clientConfirmedAt: null,
            ...(booking.clientCantComeAt ? {} : { clientCantComeAt: now }),
          },
        }),
        this.prisma.bookingReschedule.create({
          data: {
            bookingId: booking.id,
            professionalProfileId: quote.professionalProfileId,
            proposedBy: "CLIENT",
            late: isLateCancellation(booking.scheduledAt, booking.cancellationNoticeHours, now),
          },
        }),
      ]);
      await this.notificationsService.notify(quote.professionalProfile.userId, "QUOTE_DATE_PROPOSED", {
        guidedRequestId: quote.guidedRequestId,
        quoteId: quote.id,
        bookingId: booking.id,
        booked: true,
        change,
        ...(note ? { note } : {}),
        from: slotPayload(booking.scheduledAt, booking.scheduledEndAt),
        to: slotPayload(proposedDate, proposedEndDate),
      });
      await this.timelineService.log(
        quote.guidedRequestId,
        quote.professionalProfileId,
        "CLIENT",
        `Il cliente ha proposto di spostare l'appuntamento: ${formatSlotForTimeline(proposedDate, proposedEndDate)}.${note ? ` Nota: "${note}"` : ""}`,
      );
      return {
        id: quote.id,
        status: quote.status,
        clientProposedDate: proposedDate.toISOString(),
        clientProposedEndDate: proposedEndDate.toISOString(),
        clientProposedNote: note,
      };
    }

    // Stessa data e stesso orario: il cliente ha solo aggiunto una nota
    // (docs/CHANGELOG.md §196). Il preventivo resta "inviato", così il
    // cliente può ancora accettarlo senza aspettare il professionista; se
    // c'era una sua proposta di data in sospeso, tornare all'appuntamento
    // del preventivo la ritira.
    if (!change) {
      if (!note) {
        throw new BadRequestException("Non hai cambiato né la data né l'orario: scrivi una nota o scegli un altro appuntamento.");
      }
      const updated = await this.prisma.quote.update({
        where: { id: quote.id },
        data: { clientNote: note, status: "SENT", clientProposedDate: null, clientProposedEndDate: null, clientProposedNote: null, proposedDateAcceptedAt: null },
      });
      await this.notificationsService.notify(quote.professionalProfile.userId, "QUOTE_DATE_PROPOSED", {
        guidedRequestId: quote.guidedRequestId,
        quoteId: quote.id,
        noteOnly: true,
        note,
        // Nota di prima e appuntamento invariato nell'email (docs/CHANGELOG.md §228).
        ...(quote.clientNote?.trim() ? { previousNote: quote.clientNote.trim() } : {}),
        to: slotPayload(quote.estimatedStartDate, quote.estimatedEndDate),
      });
      await this.timelineService.log(
        quote.guidedRequestId,
        quote.professionalProfileId,
        "CLIENT",
        `Il cliente ha aggiunto una nota, senza cambiare data e orario (${formatSlotForTimeline(proposedDate, proposedEndDate)}). Nota: "${note}"`,
      );
      return {
        id: updated.id,
        status: updated.status,
        clientProposedDate: null,
        clientProposedEndDate: null,
        clientProposedNote: null,
      };
    }

    const updated = await this.prisma.quote.update({
      where: { id: quote.id },
      data: {
        clientProposedDate: proposedDate,
        clientProposedEndDate: proposedEndDate,
        clientProposedNote: note,
        status: "MODIFICATION_REQUESTED",
        // Una nuova trattativa riparte da capo: la nota della modifica
        // precedente del professionista non è più pertinente, né il
        // "prima → ora" della sua ultima modifica, né una nota del cliente
        // senza cambio di data (ora la nota viaggia con la proposta).
        professionalCounterNote: null,
        previousStartDate: null,
        previousEndDate: null,
        clientNote: null,
        proposedDateAcceptedAt: null,
      },
    });
    await this.notificationsService.notify(quote.professionalProfile.userId, "QUOTE_DATE_PROPOSED", {
      guidedRequestId: quote.guidedRequestId,
      quoteId: quote.id,
      change,
      ...(note ? { note } : {}),
      from: slotPayload(quote.estimatedStartDate, quote.estimatedEndDate),
      to: slotPayload(proposedDate, proposedEndDate),
    });
    await this.timelineService.log(
      quote.guidedRequestId,
      quote.professionalProfileId,
      "CLIENT",
      `Il cliente ha proposto ${scheduleChangeAlternative(change)}: ${formatSlotForTimeline(proposedDate, proposedEndDate)}.${note ? ` Nota: "${note}"` : ""}`,
    );
    return {
      id: updated.id,
      status: updated.status,
      clientProposedDate: updated.clientProposedDate?.toISOString() ?? null,
      clientProposedEndDate: updated.clientProposedEndDate?.toISOString() ?? null,
      clientProposedNote: updated.clientProposedNote,
    };
  }

  /**
   * Il professionista accetta la data proposta dal cliente prima
   * dell'accettazione del preventivo. Il preventivo torna "inviato" con
   * quella data e il cliente lo accetta come sempre, scegliendo il modo di
   * pagare (acconto online compreso) e la fattura (collaudo 08/11, E1-02):
   * prima qui nasceva direttamente il lavoro, senza pagamento registrato né
   * acconto, e la trattenuta non si applicava. La fascia si ricontrolla
   * all'accettazione del cliente, come per ogni preventivo.
   */
  async confirmProposedDate(professionalUserId: string, quoteId: string, earlyStartRequested = false): Promise<{ bookingId: string | null }> {
    // Appuntamento già fissato con un'altra data proposta: si sposta. Accetta
    // chi non l'ha proposta, cliente o professionista.
    const pending = await this.bookedDateChangeToAnswer(professionalUserId, quoteId);
    if (pending) return this.moveBookingToProposedDate(pending, earlyStartRequested);

    const professionalProfile = await this.prisma.professionalProfile.findUnique({ where: { userId: professionalUserId } });
    if (!professionalProfile) {
      throw new NotFoundException("Profilo professionista non trovato.");
    }

    const quote = await this.prisma.quote.findUnique({ where: { id: quoteId }, include: { guidedRequest: true, booking: true } });
    if (!quote || quote.professionalProfileId !== professionalProfile.id) {
      throw new ForbiddenException("Questo preventivo non è tuo.");
    }
    if (quote.status !== "MODIFICATION_REQUESTED" || !quote.clientProposedDate) {
      throw new ForbiddenException("Nessuna data proposta da confermare per questo preventivo.");
    }
    // Prima un lavoro poteva nascere da una richiesta già ritirata (§343).
    if (quote.guidedRequest.closedReason === "CANCELED_BY_CLIENT") {
      throw new ForbiddenException(WITHDRAWN_BY_CLIENT_MESSAGE);
    }
    if (quote.booking) {
      throw new ForbiddenException("Questo preventivo è già stato accettato.");
    }
    if (await hasOtherJob(this.prisma, quote.guidedRequestId)) throw new ConflictException(OTHER_PROFESSIONAL_CHOSEN);

    const scheduledAt = quote.clientProposedDate;
    // Fascia in corso e non ancora finita: si accetta ancora (docs/changelog/2026-11-11-fascia-in-corso.md).
    if (!appointmentStillAhead(scheduledAt, quote.clientProposedEndDate)) {
      throw new BadRequestException("La data proposta è già passata: proponine un'altra con \"Modifica\".");
    }
    // La fascia è ancora libera adesso: meglio dirlo al professionista subito
    // che al cliente quando accetta.
    const { dayStart, dayEnd } = utcDay(scheduledAt);
    const requestServiceMode = quote.guidedRequest.serviceMode;
    const maxBookings = await this.proposedSlotCapacity(professionalProfile.id, scheduledAt, requestServiceMode);
    const commitments =
      (await loadCommitments(this.prisma, [professionalProfile.id], dayStart, quote.clientProposedEndDate ?? dayEnd)).get(professionalProfile.id) ?? [];
    if (countOverlapping(commitments, scheduledAt, quote.clientProposedEndDate, requestServiceMode) >= maxBookings) {
      throw new ConflictException("Questa fascia non è più libera.");
    }

    const updated = await this.prisma.quote.updateMany({
      where: { id: quote.id, status: "MODIFICATION_REQUESTED", clientProposedDate: scheduledAt },
      data: {
        status: "SENT",
        estimatedStartDate: scheduledAt,
        estimatedEndDate: quote.clientProposedEndDate,
        // Giorni saltati spostati con le date (docs/changelog/2026-12-09-lavori-piu-giorni-giorni-a-scelta.md).
        skippedDays: movedSkippedDays(quote.estimatedStartDate, quote.skippedDays, scheduledAt, quote.clientProposedEndDate),
        // Nuova fascia: l'ora di arrivo scelta per la vecchia non vale più.
        arrivalTime: null,
        ...NO_PROPOSAL,
        previousStartDate: null,
        previousEndDate: null,
        clientNote: null,
        proposedDateAcceptedAt: new Date(),
      },
    });
    if (updated.count === 0) throw new ConflictException("La proposta è cambiata: ricarica la pagina.");

    await this.notificationsService.notify(quote.guidedRequest.clientId, "QUOTE_DATE_CONFIRMED", {
      guidedRequestId: quote.guidedRequestId,
      quoteId: quote.id,
      to: slotPayload(scheduledAt, quote.clientProposedEndDate),
    });
    await this.professionalMetricsService.touchActivity(professionalProfile.id);
    await this.timelineService.log(
      quote.guidedRequestId,
      professionalProfile.id,
      "PROFESSIONAL",
      `Il professionista ha accettato la data proposta (${formatSlotForTimeline(scheduledAt, quote.clientProposedEndDate)}): ora il cliente può accettare il preventivo.`,
    );
    return { bookingId: null };
  }

  /** Quanti lavori può avere la fascia della data proposta, nella modalità della richiesta. */
  private async proposedSlotCapacity(professionalProfileId: string, scheduledAt: Date, requestServiceMode: "HOME" | "ONLINE" | null): Promise<number> {
    const { dayStart } = utcDay(scheduledAt);
    const timeStr = scheduledAt.toISOString().slice(11, 16);
    const dayOfWeek = scheduledAt.getUTCDay();

    // Fascia sottostante (per conoscere la capienza reale, maxBookings):
    // il proposedDate è solo un timestamp esatto, non porta con sé
    // start/endTime — recuperata qui con lo stesso bounds-check già in uso
    // altrove (slotAppliesOnDate). Bug reale corretto insieme a
    // resolveFreeExactSlot sopra: senza, confermare una proposta su una
    // fascia a capienza (maxBookings > 1) sarebbe stato bloccato appena
    // fosse esistita UNA sola prenotazione precedente sulla stessa
    // fascia, anche con capienza ancora residua.
    const candidateSlots = await this.prisma.availabilitySlot.findMany({
      where: { professionalProfileId, OR: [{ date: dayStart }, { date: null, dayOfWeek }] },
    });
    const matchingSlot = candidateSlots.find((s) => timeStr >= s.startTime && timeStr < s.endTime);
    // Capienza indipendente per modalità (CLAUDE.md §"su agenda del
    // professionista disponibilità..."): la richiesta originale porta la
    // modalità scelta dal cliente (serviceMode, null solo per righe
    // precedenti a questa funzionalità — in quel caso si ricade sulla
    // capienza a domicilio, comportamento storico). A differenza del
    // fallback storico "?? 1" (per una data proposta senza una vera
    // AvailabilitySlot sottostante, es. legacy), qui una fascia TROVATA che
    // però non offre più la modalità richiesta (l'agenda del professionista
    // può essere cambiata tra la proposta e la conferma) va rifiutata
    // esplicitamente — mai dedurre una capienza di comodo per una modalità
    // che la fascia non offre, stessa cautela già applicata in
    // resolveFreeExactSlot.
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
    return (matchingSlot && slotCapacity(matchingSlot, requestServiceMode === "ONLINE" ? "ONLINE" : "HOME")) ?? 1;
  }

  /**
   * "Accetta nuova data" su un appuntamento già fissato (docs/changelog/2026-10-28-promemoria-whatsapp.md):
   * l'appuntamento si sposta con acconto e pagamento com'erano, e
   * promemoria e risposte del cliente ripartono da capo per la nuova data.
   */
  /**
   * Altra data in sospeso su un appuntamento già fissato, se tocca a chi
   * chiama rispondere (docs/changelog/2026-10-28-promemoria-whatsapp.md):
   * al professionista se l'ha proposta il cliente, al cliente se con
   * "Modifica" l'ha proposta il professionista. `null` se non c'è: vale il
   * percorso di sempre del preventivo.
   */
  /** Il lavoro della serie con una proposta di data in sospeso, se c'è. */
  private pendingDateChangeBooking(quoteId: string) {
    return this.prisma.booking.findFirst({ where: { ...ofQuote(quoteId), status: "CONFIRMED", rescheduleRequestedAt: { not: null } } });
  }

  /**
   * Quale lavoro si sposta: quello indicato (una sola visita di un lavoro
   * ricorrente) o il lavoro del preventivo.
   */
  private async bookingToMove<T extends { id: string }>(quoteId: string, ownBooking: T, bookingId: string | undefined) {
    if (!bookingId || bookingId === ownBooking.id) return ownBooking;
    const visit = await this.prisma.booking.findFirst({ where: { id: bookingId, recurringJob: { quoteId } } });
    if (!visit) throw new NotFoundException("Visita non trovata.");
    return visit;
  }

  private async bookedDateChangeToAnswer(userId: string, quoteId: string): Promise<BookedDateChange | null> {
    const quote = await this.prisma.quote.findUnique({
      where: { id: quoteId },
      include: { guidedRequest: true, booking: true, professionalProfile: { select: { userId: true } } },
    });
    if (!quote || quote.status !== "ACCEPTED" || !quote.clientProposedDate) return null;
    // Anche una sola visita di un lavoro ricorrente (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md).
    const booking = quote.booking?.rescheduleRequestedAt ? quote.booking : await this.pendingDateChangeBooking(quote.id);
    if (!booking || !booking.rescheduleRequestedAt) return null;
    const proposedBy = booking.rescheduleProposedBy === "PROFESSIONAL" ? "PROFESSIONAL" : "CLIENT";
    const answeredBy = proposedBy === "CLIENT" ? "PROFESSIONAL" : "CLIENT";
    const answererId = answeredBy === "PROFESSIONAL" ? quote.professionalProfile.userId : quote.guidedRequest.clientId;
    if (userId !== answererId) {
      if (userId === quote.professionalProfile.userId || userId === quote.guidedRequest.clientId) {
        throw new ForbiddenException("Hai proposto tu questa data: aspetta la risposta.");
      }
      throw new ForbiddenException("Questo preventivo non è tuo.");
    }
    return {
      quote: { ...quote, clientProposedDate: quote.clientProposedDate },
      booking,
      answeredBy,
      professionalUserId: quote.professionalProfile.userId,
    };
  }

  /** Cosa vale per annullare con la data nuova, per chi riceve l'email (docs/changelog/2026-11-13-annullare-spostamento.md). */
  private async movedBookingCancelNotice(bookingId: string, start: Date, end: Date | null, audience: "client" | "professional", now: Date): Promise<string | null> {
    const row = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      select: {
        cancellationNoticeHours: true,
        withdrawalUntil: true,
        acceptedTerms: true,
        finalAmountEurCents: true,
        jobPayment: true,
        quote: { select: { lateCancelKeepsDeposit: true, items: { select: { priceMinEurCents: true, priceMaxEurCents: true } } } },
      },
    });
    if (!row) return null;
    const money = bookingCancellationMoney(
      toJobPaymentSummary(row.jobPayment, row.finalAmountEurCents),
      depositKeptOnLateCancel(row.quote?.lateCancelKeepsDeposit, row.acceptedTerms),
      quotePriceTotals(row.quote?.items ?? []),
    );
    return cancellationTermsText(
      cancellationTerms({ phase: cancellationPhase(start, end, row.cancellationNoticeHours, now, row.withdrawalUntil), start, hours: row.cancellationNoticeHours, money, withdrawalUntil: row.withdrawalUntil, now, stage: "booked", audience }),
    );
  }

  /**
   * "Accetta nuova data" su un appuntamento già fissato (docs/changelog/2026-10-28-promemoria-whatsapp.md):
   * l'appuntamento si sposta con acconto e pagamento com'erano, e
   * promemoria e risposte del cliente ripartono da capo per la nuova data.
   */
  private async moveBookingToProposedDate({ quote, booking, answeredBy, professionalUserId }: BookedDateChange, earlyStartRequested = false) {
    const professionalProfileId = quote.professionalProfileId;
    const now = new Date();
    const scheduledAt = quote.clientProposedDate;
    const scheduledEndAt = quote.clientProposedEndDate;
    // "Serve un giorno in più" si accetta anche a lavoro iniziato: l'inizio resta quello
    // (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md).
    const extraDay = isExtraDayProposal({ start: booking.scheduledAt, end: booking.scheduledEndAt }, { start: scheduledAt, end: scheduledEndAt });
    // Giorni saltati: quelli della proposta per i giorni in più, altrimenti spostati
    // con le date (docs/changelog/2026-12-09-lavori-piu-giorni-giorni-a-scelta.md).
    const skippedDays = extraDay
      ? quote.clientProposedSkippedDays.length > 0
        ? quote.clientProposedSkippedDays
        : booking.skippedDays
      : movedSkippedDays(booking.scheduledAt, booking.skippedDays, scheduledAt, scheduledEndAt);
    if (booking.status !== "CONFIRMED" || (!extraDay && booking.scheduledAt.getTime() <= wallClockNow(now).getTime())) {
      throw new ForbiddenException("Questo appuntamento non si può più spostare.");
    }
    if (!appointmentStillAhead(scheduledAt, scheduledEndAt, now)) {
      throw new BadRequestException("La data proposta è già passata: proponine un'altra.");
    }
    // Anticipato dentro i 14 giorni: chi accetta è il cliente, serve la sua richiesta. Se la data
    // l'ha proposta lui, l'ha già spuntata proponendola (docs/changelog/2026-12-23-ripensamento-14-giorni-accettazione.md).
    const earlyStart = !extraDay && !booking.earlyStartRequestedAt && needsEarlyStartRequest(scheduledAt, booking.withdrawalUntil);
    if (answeredBy === "CLIENT" && earlyStart && !earlyStartRequested) throw new BadRequestException(EARLY_START_REQUIRED_MESSAGE);
    const mode = quote.guidedRequest.serviceMode;
    const maxBookings = await this.proposedSlotCapacity(professionalProfileId, scheduledAt, mode);
    const { dayStart, dayEnd } = utcDay(scheduledAt);
    try {
      await this.prisma.$transaction(
        async (tx) => {
          await lockProfessionalAgenda(tx, professionalProfileId);
          const commitments = (await loadCommitments(tx, [professionalProfileId], dayStart, scheduledEndAt ?? dayEnd)).get(professionalProfileId) ?? [];
          // L'appuntamento che si sposta non occupa la sua nuova fascia.
          const itself = countOverlapping([booking], scheduledAt, scheduledEndAt, mode);
          if (countOverlapping(commitments, scheduledAt, scheduledEndAt, mode) - itself >= maxBookings) {
            throw new ConflictException("Questa fascia non è più libera.");
          }
          const moved = await tx.booking.updateMany({
            where: { id: booking.id, status: "CONFIRMED", rescheduleRequestedAt: { not: null } },
            data: extraDay
              ? // Un giorno in più: stesso inizio, promemoria e risposte restano com'erano.
                { scheduledEndAt, skippedDays, ...NO_DATE_CHANGE }
              : {
                  scheduledAt,
                  scheduledEndAt,
                  skippedDays,
                  arrivalTime: null,
                  ...(answeredBy === "CLIENT" && earlyStart ? { earlyStartRequestedAt: now } : {}),
                  ...NO_DATE_CHANGE,
                  // Nuova data: promemoria e risposte da capo.
                  reminderSentAt: null,
                  clientDepositReminderAt: null,
                  clientConfirmedAt: null,
                  clientCantComeAt: null,
                  clientReplyChannel: null,
                },
          });
          if (moved.count === 0) throw new ConflictException("La proposta è cambiata: ricarica la pagina.");
          // Una visita di un lavoro ricorrente si sposta da sola: il preventivo tiene la data della prima.
          const ownBooking = booking.quoteId === quote.id;
          await tx.quote.update({
            where: { id: quote.id },
            data: ownBooking
              ? extraDay
                ? { estimatedEndDate: scheduledEndAt, skippedDays, ...NO_PROPOSAL }
                : { estimatedStartDate: scheduledAt, estimatedEndDate: scheduledEndAt, skippedDays, arrivalTime: null, ...NO_PROPOSAL }
              : NO_PROPOSAL,
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2034") {
        throw new ConflictException("Questa fascia non è più libera.");
      }
      throw err;
    }
    if (!extraDay) await this.whatsAppService.forgetBookingReminders(booking.id, now);
    const byClient = answeredBy === "CLIENT";
    // La nuova scadenza per annullare, nell'email a chi non ha accettato (docs/changelog/2026-11-13-annullare-spostamento.md).
    const cancelNotice = await this.movedBookingCancelNotice(booking.id, scheduledAt, scheduledEndAt, byClient ? "professional" : "client", now);
    await this.notificationsService.notify(byClient ? professionalUserId : quote.guidedRequest.clientId, byClient ? "QUOTE_DATE_CONFIRMED_BY_CLIENT" : "QUOTE_DATE_CONFIRMED", {
      guidedRequestId: quote.guidedRequestId,
      quoteId: quote.id,
      bookingId: booking.id,
      booked: true,
      ...(extraDay ? { extraDay: true } : cancelNotice ? { cancelNotice } : {}),
      from: slotPayload(booking.scheduledAt, booking.scheduledEndAt),
      to: slotPayload(scheduledAt, scheduledEndAt),
    });
    // Chi ha accettato vede già la data nuova sullo schermo: gli arriva solo
    // l'email con il calendario aggiornato, senza notifica nel sito
    // (docs/changelog/2026-12-09-lavori-piu-giorni-interrompere.md).
    this.notificationsService.emailOnly(byClient ? quote.guidedRequest.clientId : professionalUserId, "JOB_DATES_UPDATED", {
      guidedRequestId: quote.guidedRequestId,
      bookingId: booking.id,
      audience: byClient ? "CLIENT" : "PROFESSIONAL",
      ...(extraDay ? { extraDay: true } : {}),
      to: slotPayload(scheduledAt, scheduledEndAt),
    });
    await this.timelineService.log(
      quote.guidedRequestId,
      professionalProfileId,
      answeredBy,
      extraDay
        ? `Il cliente ha accettato il giorno in più: il lavoro ora è ${formatSlotForTimeline(scheduledAt, scheduledEndAt)}.`
        : `${byClient ? "Il cliente" : "Il professionista"} ha accettato la nuova data: l'appuntamento è spostato a ${formatSlotForTimeline(scheduledAt, scheduledEndAt)}.`,
    );
    return { bookingId: booking.id };
  }

  /** "Rifiuta la proposta" su un appuntamento già fissato: resta com'era, la proposta si toglie. */
  private async rejectBookedDateChange({ quote, booking, answeredBy, professionalUserId }: BookedDateChange) {
    await this.prisma.$transaction([
      this.prisma.quote.update({ where: { id: quote.id }, data: NO_PROPOSAL }),
      this.prisma.booking.update({ where: { id: booking.id }, data: NO_DATE_CHANGE }),
    ]);
    const byClient = answeredBy === "CLIENT";
    await this.notificationsService.notify(byClient ? professionalUserId : quote.guidedRequest.clientId, byClient ? "QUOTE_DATE_REJECTED_BY_CLIENT" : "QUOTE_DATE_REJECTED", {
      guidedRequestId: quote.guidedRequestId,
      quoteId: quote.id,
      bookingId: booking.id,
      booked: true,
      from: slotPayload(quote.clientProposedDate, quote.clientProposedEndDate),
      to: slotPayload(booking.scheduledAt, booking.scheduledEndAt),
    });
    await this.timelineService.log(
      quote.guidedRequestId,
      quote.professionalProfileId,
      answeredBy,
      `${byClient ? "Il cliente" : "Il professionista"} ha rifiutato la data proposta: l'appuntamento resta com'era.`,
    );
    return { id: quote.id, status: quote.status };
  }

  /**
   * "Modifica" del professionista sull'altra data proposta per un appuntamento
   * già fissato, oppure "Proponi un'altra data" senza una proposta del cliente
   * (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md): in tutti e
   * due i casi il cliente accetta o rifiuta, e fino ad allora resta la data di
   * adesso.
   */
  private async counterProposeBookedDate(
    professionalProfileId: string,
    quote: { id: string; guidedRequestId: string; estimatedStartDate: Date; estimatedEndDate: Date | null; clientProposedDate: Date | null; clientProposedEndDate: Date | null; guidedRequest: { clientId: string; serviceMode: "HOME" | "ONLINE" | null } },
    booking: { id: string; status: string; scheduledAt: Date; scheduledEndAt: Date | null; cancellationNoticeHours: number | null; rescheduleRequestedAt: Date | null },
    input: ProposeQuoteDateInput,
  ) {
    if (booking.status !== "CONFIRMED" || booking.scheduledAt.getTime() <= wallClockNow().getTime()) {
      throw new ForbiddenException("Questo appuntamento non si può più spostare.");
    }

    let start: Date;
    let end: Date;
    if (input.isManual) {
      start = new Date(`${input.date}T${input.startTime}:00.000Z`);
      end = new Date(`${input.date}T${input.endTime}:00.000Z`);
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) throw new BadRequestException("Data non valida.");
    } else {
      const resolved = await this.resolveFreeExactSlot(professionalProfileId, input.date, input.startTime, input.endTime, quote.guidedRequest.serviceMode);
      start = resolved.scheduledAt;
      end = resolved.scheduledEndAt;
    }
    end = keepJobDays({ estimatedStartDate: booking.scheduledAt, estimatedEndDate: booking.scheduledEndAt }, end);
    if (!appointmentStillAhead(start, end)) throw new BadRequestException("Scegli una data che deve ancora venire.");
    if (!scheduleChangeBetween({ start: booking.scheduledAt, end: booking.scheduledEndAt }, { start, end })) {
      throw new BadRequestException(
        quote.clientProposedDate ? "È la data dell'appuntamento: per tenerla rifiuta la proposta del cliente." : "È la data dell'appuntamento: scegline un'altra.",
      );
    }
    const note = input.note?.trim() || null;
    const change =
      scheduleChangeBetween(quote.clientProposedDate ? { start: quote.clientProposedDate, end: quote.clientProposedEndDate } : { start: booking.scheduledAt, end: booking.scheduledEndAt }, { start, end }) ??
      "both";
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.quote.update({
        where: { id: quote.id },
        data: { clientProposedDate: start, clientProposedEndDate: end, clientProposedNote: null, professionalCounterNote: note },
      }),
      this.prisma.booking.update({
        where: { id: booking.id },
        data: {
          rescheduleRequestedAt: now,
          rescheduleProposedBy: "PROFESSIONAL",
          rescheduleReminderAt: null,
          rescheduleLastCallAt: null,
          rescheduleRounds: booking.rescheduleRequestedAt ? { increment: 1 } : 1,
        },
      }),
      this.prisma.bookingReschedule.create({
        data: { bookingId: booking.id, professionalProfileId, proposedBy: "PROFESSIONAL", late: isLateCancellation(booking.scheduledAt, booking.cancellationNoticeHours, now) },
      }),
    ]);
    // L'acconto si nomina nell'email solo se c'è un acconto online (giro delle novità del 17/12/2026).
    const payment = await this.prisma.booking.findUnique({ where: { id: booking.id }, select: { jobPayment: { select: { paymentMethod: true, paidEurCents: true, refundedEurCents: true } } } });
    const onlineDeposit = payment?.jobPayment?.paymentMethod === "MANOVIA";
    // Quanto è l'acconto pagato (Luca sì il 20/12, docs/changelog/2026-12-20-lavoro-interrotto-pagamento.md).
    const depositPaidEurCents = onlineDeposit && payment?.jobPayment ? payment.jobPayment.paidEurCents - payment.jobPayment.refundedEurCents : 0;
    await this.notificationsService.notify(quote.guidedRequest.clientId, "QUOTE_DATE_CHANGED", {
      guidedRequestId: quote.guidedRequestId,
      quoteId: quote.id,
      bookingId: booking.id,
      booked: true,
      change,
      ...(quote.clientProposedDate ? {} : { fromProfessional: true }),
      ...(onlineDeposit ? { onlineDeposit: true } : {}),
      ...(depositPaidEurCents > 0 ? { depositPaidEurCents } : {}),
      noticeHours: booking.cancellationNoticeHours,
      ...(note ? { note } : {}),
      from: slotPayload(booking.scheduledAt, booking.scheduledEndAt),
      to: slotPayload(start, end),
    });
    await this.professionalMetricsService.touchActivity(professionalProfileId);
    await this.timelineService.log(
      quote.guidedRequestId,
      professionalProfileId,
      "PROFESSIONAL",
      `Il professionista propone di spostare l'appuntamento: ${formatSlotForTimeline(start, end)}.${note ? ` Nota: "${note}"` : ""}`,
    );
    return { id: quote.id, status: "ACCEPTED", estimatedStartDate: quote.estimatedStartDate.toISOString(), estimatedEndDate: quote.estimatedEndDate?.toISOString() ?? null };
  }

  /**
   * "Serve un giorno in più" dall'ultimo giorno del lavoro
   * (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md): stesso inizio,
   * la fine passa al giorno dopo con lo stesso orario. Passa per la stessa
   * strada di "Proponi un'altra data": il cliente accetta o rifiuta dalla
   * scheda del lavoro, e finché non risponde vale com'era.
   */
  async proposeExtraDay(professionalUserId: string, bookingId: string, extraDays = 1, now: Date = new Date()) {
    if (!Number.isInteger(extraDays) || extraDays < 1 || extraDays > MAX_EXTRA_DAYS) throw new BadRequestException(`Si possono aggiungere da 1 a ${MAX_EXTRA_DAYS} giorni alla volta.`);
    const professionalProfile = await this.prisma.professionalProfile.findUnique({ where: { userId: professionalUserId }, select: { id: true } });
    if (!professionalProfile) throw new NotFoundException("Profilo professionista non trovato.");
    const booking = await this.prisma.booking.findUnique({ where: { id: bookingId }, include: { quote: { include: { guidedRequest: true } } } });
    if (!booking || booking.professionalProfileId !== professionalProfile.id) throw new ForbiddenException("Questo lavoro non è tuo.");
    const quote = booking.quote;
    if (booking.status !== "CONFIRMED" || !quote || quote.status !== "ACCEPTED") throw new BadRequestException("Solo un lavoro fissato può avere un giorno in più.");
    if (booking.recurringJobId) throw new BadRequestException("Per un lavoro ricorrente sposta la visita con \"Proponi un'altra data\".");
    const dates = multiDayDates(booking.scheduledAt, booking.scheduledEndAt, booking.skippedDays);
    const today = wallClockNow(now).toISOString().slice(0, 10);
    // In un giorno qualsiasi del lavoro, non solo l'ultimo (docs/changelog/2026-12-09-lavori-piu-giorni-giorni-a-scelta.md).
    if (today < dates[0]! || today > dates[dates.length - 1]!) throw new BadRequestException("I giorni in più si chiedono durante il lavoro.");
    if (booking.rescheduleRequestedAt) throw new ConflictException("C'è già un'altra data in sospeso: aspetta la risposta del cliente.");
    if (dates.length + extraDays > MAX_JOB_DAYS) {
      throw new BadRequestException(`Un lavoro dura al massimo ${MAX_JOB_DAYS} giorni: per continuare manda un nuovo preventivo dalla richiesta.`);
    }
    // Stesso orario; sabato e domenica si saltano se finora non si è lavorato di sabato o di domenica.
    const longer = booking.scheduledEndAt ? addWorkDays(booking.scheduledAt, booking.scheduledEndAt, booking.skippedDays, extraDays) : null;
    const end = longer ? jobEndOn(booking.scheduledEndAt!, longer.lastDate) : jobEndPlusOneDay(booking.scheduledAt, booking.scheduledEndAt);
    const proposedSkipped = longer?.skipped ?? booking.skippedDays;
    const asked = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.booking.updateMany({
        where: { id: booking.id, status: "CONFIRMED", rescheduleRequestedAt: null },
        data: { rescheduleRequestedAt: now, rescheduleProposedBy: "PROFESSIONAL", rescheduleReminderAt: null, rescheduleLastCallAt: null, rescheduleRounds: 1 },
      });
      if (claimed.count === 0) return false;
      await tx.quote.update({
        where: { id: quote.id },
        data: { clientProposedDate: booking.scheduledAt, clientProposedEndDate: end, clientProposedSkippedDays: proposedSkipped, clientProposedNote: null, professionalCounterNote: null },
      });
      return true;
    });
    if (!asked) throw new ConflictException("Il lavoro è cambiato: ricarica la pagina.");
    await this.notificationsService.notify(quote.guidedRequest.clientId, "QUOTE_DATE_CHANGED", {
      guidedRequestId: quote.guidedRequestId,
      quoteId: quote.id,
      bookingId: booking.id,
      booked: true,
      extraDay: true,
      ...(extraDays > 1 ? { extraDays } : {}),
      change: "date",
      from: slotPayload(booking.scheduledAt, booking.scheduledEndAt),
      to: slotPayload(booking.scheduledAt, end),
    });
    await this.professionalMetricsService.touchActivity(professionalProfile.id);
    const lastDay = formatAppointmentDate(new Date(end.getTime() - 1), { weekday: "long", day: "numeric", month: "long" });
    await this.timelineService.log(
      quote.guidedRequestId,
      professionalProfile.id,
      "PROFESSIONAL",
      `Il professionista chiede ${extraDays === 1 ? "un giorno in più" : `${extraDays} giorni in più`}: il lavoro finirebbe ${lastDay}.`,
    );
    return { bookingId: booking.id, end: end.toISOString() };
  }

  /** Il professionista rifiuta la data proposta: il preventivo torna SENT con la data originale, il cliente può accettarla o proporne un'altra. */
  async rejectProposedDate(professionalUserId: string, quoteId: string) {
    const pending = await this.bookedDateChangeToAnswer(professionalUserId, quoteId);
    if (pending) return this.rejectBookedDateChange(pending);
    const professionalProfile = await this.prisma.professionalProfile.findUnique({ where: { userId: professionalUserId } });
    if (!professionalProfile) {
      throw new NotFoundException("Profilo professionista non trovato.");
    }
    const quote = await this.prisma.quote.findUnique({ where: { id: quoteId }, include: { guidedRequest: true } });
    if (!quote || quote.professionalProfileId !== professionalProfile.id) {
      throw new ForbiddenException("Questo preventivo non è tuo.");
    }
    if (quote.status !== "MODIFICATION_REQUESTED") {
      throw new ForbiddenException("Nessuna data proposta da rifiutare per questo preventivo.");
    }
    const updated = await this.prisma.quote.update({
      where: { id: quote.id },
      data: { status: "SENT", clientProposedDate: null, clientProposedNote: null },
    });
    await this.notificationsService.notify(quote.guidedRequest.clientId, "QUOTE_DATE_REJECTED", {
      guidedRequestId: quote.guidedRequestId,
      quoteId: quote.id,
      ...(quote.clientProposedDate ? { from: slotPayload(quote.clientProposedDate, quote.clientProposedEndDate) } : {}),
      to: slotPayload(quote.estimatedStartDate, quote.estimatedEndDate),
    });
    await this.timelineService.log(
      quote.guidedRequestId,
      professionalProfile.id,
      "PROFESSIONAL",
      "Il professionista ha rifiutato la data proposta: resta valida la data originale.",
    );
    return { id: updated.id, status: updated.status };
  }

  /**
   * Il professionista modifica direttamente l'orario proposto dal cliente
   * durante la trattativa (invece di limitarsi a confermarlo o rifiutarlo)
   * — richiesta esplicita dell'utente: "Modifica (in giallo), dove può
   * modificare sia la data che l'orario... con una casella di testo dove
   * si può scrivere qualcosa e inviare". Torna a SENT con la nuova data,
   * proprio come un nuovo invio — il cliente può accettarla, proporne
   * un'altra a sua volta o rifiutare l'intero preventivo. Stessa
   * validazione contro l'agenda reale già usata per la proposta del
   * cliente (resolveFreeExactSlot, mai fidarsi ciecamente dell'input).
   */
  async counterProposeDate(professionalUserId: string, quoteId: string, input: ProposeQuoteDateInput) {
    const professionalProfile = await this.prisma.professionalProfile.findUnique({ where: { userId: professionalUserId } });
    if (!professionalProfile) {
      throw new NotFoundException("Profilo professionista non trovato.");
    }
    const quote = await this.prisma.quote.findUnique({ where: { id: quoteId }, include: { guidedRequest: true, booking: true } });
    if (!quote || quote.professionalProfileId !== professionalProfile.id) {
      throw new ForbiddenException("Questo preventivo non è tuo.");
    }
    await this.timelineService.assertNoContactsInNotes(quote.guidedRequestId, quote.professionalProfileId, [input.note]);
    // Appuntamento già fissato: "Modifica" propone un'altra data al cliente,
    // che la accetta o la rifiuta come una qualsiasi proposta.
    const pending = quote.booking && quote.status === "ACCEPTED" && quote.clientProposedDate ? await this.pendingDateChangeBooking(quote.id) : null;
    if (quote.booking && pending) {
      if (pending.rescheduleProposedBy === "PROFESSIONAL") {
        throw new ForbiddenException("Hai proposto tu questa data: aspetta la risposta del cliente.");
      }
      return this.counterProposeBookedDate(professionalProfile.id, quote, pending, input);
    }
    // Anche senza una proposta del cliente: "Proponi un'altra data" sul lavoro
    // fissato, stesso percorso, anche per una sola visita di un lavoro
    // ricorrente (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md).
    if (quote.booking && quote.status === "ACCEPTED") {
      return this.counterProposeBookedDate(professionalProfile.id, quote, await this.bookingToMove(quote.id, quote.booking, input.bookingId), input);
    }
    if (quote.status !== "MODIFICATION_REQUESTED") {
      throw new ForbiddenException("Nessuna data proposta da modificare per questo preventivo.");
    }
    if (quote.booking) {
      throw new ForbiddenException("Questo preventivo è già stato accettato.");
    }

    // Richiesta esplicita dell'utente: il professionista può inserire un
    // orario libero non presente nella propria agenda (isManual) invece di
    // essere sempre vincolato a resolveFreeExactSlot — finirà comunque sul
    // calendario come "In attesa" tramite pendingQuotesOnDate, stesso
    // principio già seguito per la data manuale del primo preventivo
    // (QuotesService.createOrUpdate non valida mai contro l'agenda).
    let estimatedStartDate: Date;
    let estimatedEndDate: Date;
    if (input.isManual) {
      const date = new Date(`${input.date}T00:00:00.000Z`);
      if (Number.isNaN(date.getTime())) {
        throw new BadRequestException("Data non valida.");
      }
      const [hoursStr, minutesStr] = input.startTime.split(":");
      estimatedStartDate = new Date(date);
      estimatedStartDate.setUTCHours(Number(hoursStr), Number(minutesStr), 0, 0);
      const [endHoursStr, endMinutesStr] = input.endTime.split(":");
      estimatedEndDate = new Date(date);
      estimatedEndDate.setUTCHours(Number(endHoursStr), Number(endMinutesStr), 0, 0);
    } else {
      const resolved = await this.resolveFreeExactSlot(
        professionalProfile.id,
        input.date,
        input.startTime,
        input.endTime,
        quote.guidedRequest.serviceMode,
      );
      estimatedStartDate = resolved.scheduledAt;
      estimatedEndDate = resolved.scheduledEndAt;
    }
    estimatedEndDate = keepJobDays({ estimatedStartDate: quote.clientProposedDate ?? quote.estimatedStartDate, estimatedEndDate: quote.clientProposedDate ? quote.clientProposedEndDate : quote.estimatedEndDate }, estimatedEndDate);

    const updated = await this.prisma.quote.update({
      where: { id: quote.id },
      data: {
        estimatedStartDate,
        estimatedEndDate,
        skippedDays: movedSkippedDays(quote.estimatedStartDate, quote.skippedDays, estimatedStartDate, estimatedEndDate),
        // Per il cliente "prima" è la data che aveva proposto lui
        // (docs/CHANGELOG.md §186).
        previousStartDate: quote.clientProposedDate ?? quote.estimatedStartDate,
        previousEndDate: quote.clientProposedDate ? quote.clientProposedEndDate : quote.estimatedEndDate,
        status: "SENT",
        clientProposedDate: null,
        clientProposedEndDate: null,
        clientProposedNote: null,
        professionalCounterNote: input.note?.trim() || null,
        clientNote: null,
        proposedDateAcceptedAt: null,
      },
    });
    // Confronto con la proposta del cliente a cui il professionista risponde
    // (docs/CHANGELOG.md §180): è quella che il cliente ha in mente. Stessa
    // data e stesso orario: il professionista ha solo aggiunto una nota
    // (docs/CHANGELOG.md §196).
    const change = scheduleChangeBetween(
      { start: quote.clientProposedDate ?? quote.estimatedStartDate, end: quote.clientProposedEndDate ?? quote.estimatedEndDate },
      { start: estimatedStartDate, end: estimatedEndDate },
    );
    // Il totale sempre, per vederlo prima di accettare (Luca sì il 20/12, docs/changelog/2026-12-20-migliorie-prova-alla-cieca.md).
    const totals = quotePriceTotals(await this.prisma.quoteItem.findMany({ where: { quoteId: quote.id }, select: { priceMinEurCents: true, priceMaxEurCents: true } }));
    await this.notificationsService.notify(quote.guidedRequest.clientId, "QUOTE_DATE_CHANGED", {
      guidedRequestId: quote.guidedRequestId,
      quoteId: quote.id,
      total: formatServicePriceRange(totals.totalMinEurCents, totals.totalMaxEurCents),
      // Qui cambia solo la data: le voci restano quelle.
      totalUnchanged: true,
      ...(change ? { change } : { noteOnly: true, ...(quote.professionalCounterNote?.trim() ? { previousNote: quote.professionalCounterNote.trim() } : {}) }),
      ...(input.note?.trim() ? { note: input.note.trim() } : {}),
      from: slotPayload(quote.clientProposedDate ?? quote.estimatedStartDate, quote.clientProposedDate ? quote.clientProposedEndDate : quote.estimatedEndDate),
      to: slotPayload(estimatedStartDate, estimatedEndDate),
    });
    await this.professionalMetricsService.touchActivity(professionalProfile.id);
    const note = input.note?.trim() ? ` Nota: "${input.note.trim()}"` : "";
    await this.timelineService.log(
      quote.guidedRequestId,
      professionalProfile.id,
      "PROFESSIONAL",
      change
        ? `Il professionista ha proposto ${scheduleChangeAlternative(change)}: ${formatSlotForTimeline(estimatedStartDate, estimatedEndDate)}.${note}`
        : `Il professionista ha aggiunto una nota, senza cambiare data e orario (${formatSlotForTimeline(estimatedStartDate, estimatedEndDate)}).${note}`,
    );
    return {
      id: updated.id,
      status: updated.status,
      estimatedStartDate: updated.estimatedStartDate.toISOString(),
      estimatedEndDate: updated.estimatedEndDate?.toISOString() ?? null,
    };
  }

  /**
   * Il cliente rifiuta interamente un preventivo ricevuto (richiesta
   * esplicita dell'utente: "dai l'opzione per rifiutare oltre ad
   * accettarlo") — distinto dal rifiuto di una singola data proposta
   * (rejectProposedDate, che riguarda solo il sotto-flusso di modifica
   * data): qui il preventivo stesso non va più bene, non solo la data.
   */
  async rejectByClient(clientId: string, quoteId: string, input: RejectQuoteInput = {}) {
    const quote = await this.prisma.quote.findUnique({
      where: { id: quoteId },
      include: { guidedRequest: true, booking: true, professionalProfile: true },
    });
    if (!quote) {
      throw new NotFoundException("Preventivo non trovato.");
    }
    if (quote.guidedRequest.clientId !== clientId) {
      throw new ForbiddenException("Questo preventivo non è associato a una tua richiesta.");
    }
    await this.timelineService.assertNoContactsInNotes(quote.guidedRequestId, quote.professionalProfileId, [input.note]);
    if (quote.booking || quote.status === "ACCEPTED" || quote.status === "REJECTED" || quote.status === "WITHDRAWN") {
      throw new ForbiddenException("Questo preventivo non è più modificabile.");
    }
    const rejectionNote = input.note?.trim() || null;
    const updated = await this.prisma.quote.update({
      where: { id: quote.id },
      data: { status: "REJECTED", clientProposedDate: null, clientProposedNote: null, rejectionNote },
    });
    // Il professionista può inviare un nuovo preventivo fino alla scadenza
    // della richiesta, contata dal suo invio (docs/CHANGELOG.md §188).
    const { canResend, resendUntil } = quoteResendWindow({
      quoteStatus: "REJECTED",
      hasBooking: false,
      request: quote.guidedRequest,
      clientDeleted: false,
    });
    // Bug reale corretto durante la verifica: notify() richiede lo userId
    // del destinatario, non il professionalProfileId (chiave esterna
    // diversa) — passarlo per errore causava un 500 (violazione vincolo di
    // chiave esterna su Notification.userId) invece di notificare.
    await this.notificationsService.notify(quote.professionalProfile.userId, "QUOTE_REJECTED", {
      guidedRequestId: quote.guidedRequestId,
      quoteId: quote.id,
      note: rejectionNote,
      canResend,
      resendUntil: resendUntil?.toISOString() ?? null,
    });
    await this.timelineService.log(
      quote.guidedRequestId,
      quote.professionalProfileId,
      "CLIENT",
      rejectionNote ? `Il cliente ha rifiutato il preventivo. Nota: «${rejectionNote}»` : "Il cliente ha rifiutato il preventivo.",
    );
    return { id: updated.id, status: updated.status };
  }

  /**
   * Il professionista ritira un preventivo già inviato, prima che il
   * cliente lo accetti (richiesta esplicita dell'utente) — stato distinto
   * da REJECTED (quello significa "il cliente lo ha rifiutato") perché il
   * messaggio mostrato all'altra parte dev'essere diverso a seconda di chi
   * ha agito.
   */
  async withdrawByProfessional(professionalUserId: string, quoteId: string) {
    const professionalProfile = await this.prisma.professionalProfile.findUnique({ where: { userId: professionalUserId } });
    if (!professionalProfile) {
      throw new NotFoundException("Profilo professionista non trovato.");
    }
    const quote = await this.prisma.quote.findUnique({ where: { id: quoteId }, include: { guidedRequest: true, booking: true } });
    if (!quote || quote.professionalProfileId !== professionalProfile.id) {
      throw new ForbiddenException("Questo preventivo non è tuo.");
    }
    if (quote.booking || quote.status === "ACCEPTED" || quote.status === "REJECTED" || quote.status === "WITHDRAWN") {
      throw new ForbiddenException("Questo preventivo non è più modificabile.");
    }
    const updated = await this.prisma.quote.update({
      where: { id: quote.id },
      data: { status: "WITHDRAWN", clientProposedDate: null, clientProposedNote: null },
    });
    await this.notificationsService.notify(quote.guidedRequest.clientId, "QUOTE_WITHDRAWN", {
      guidedRequestId: quote.guidedRequestId,
      quoteId: quote.id,
    });
    await this.timelineService.log(quote.guidedRequestId, professionalProfile.id, "PROFESSIONAL", "Il professionista ha ritirato il preventivo.");
    return { id: updated.id, status: updated.status };
  }

  /**
   * Valida che date+startTime+endTime corrispondano a una fascia esatta
   * (maxBookings=1) realmente libera dell'agenda del professionista —
   * stessa cautela già applicata a bookAgendaSlot/resolveGenericSlot in
   * altri servizi, non fidarsi mai ciecamente di quanto inviato dal client.
   */
  private async resolveFreeExactSlot(
    professionalProfileId: string,
    dateStr: string,
    startTime: string,
    endTime: string,
    serviceMode: "HOME" | "ONLINE" | null,
  ): Promise<{ scheduledAt: Date; scheduledEndAt: Date }> {
    const date = new Date(`${dateStr}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime())) {
      throw new BadRequestException("Data non valida.");
    }
    const dayOfWeek = date.getUTCDay();

    const [slot, exception] = await Promise.all([
      // Corrisponde sia a una fascia legata a questa data esatta sia a una
      // fascia ricorrente (date=null, comportamento storico) per lo stesso
      // giorno della settimana — vedi slotAppliesOnDate (apps/api/src/common).
      // Nessun filtro su `maxBookings`: bug reale corretto (il cliente non
      // vedeva mai date da proporre se il professionista aveva impostato
      // l'agenda solo con fasce a capienza) — stessa scelta già fatta per
      // ProfessionalsService.getMyAvailableSlots, qui si sta scegliendo
      // quando iniziare un lavoro già concordato, non consumando la
      // capienza pensata per il fan-out delle richieste guidate.
      this.prisma.availabilitySlot.findFirst({
        where: { professionalProfileId, startTime, endTime, OR: [{ date }, { date: null, dayOfWeek }] },
      }),
      this.prisma.availabilityException.findUnique({ where: { professionalProfileId_date: { professionalProfileId, date } } }),
    ]);
    if (!slot) {
      throw new BadRequestException("Questa fascia oraria non fa parte dell'agenda del professionista.");
    }
    if (exception) {
      throw new ConflictException("Il professionista non è disponibile in questa data.");
    }

    const dayStart = new Date(date);
    const dayEnd = new Date(date);
    dayEnd.setUTCDate(dayEnd.getUTCDate() + 1);
    // La fascia deve offrire proprio la modalità della richiesta originale
    // (richiesta esplicita dell'utente: "differenzia sempre se si è
    // partiti con una consulenza online anche nelle successive modifiche
    // della data e ora") — null (richieste precedenti a questa
    // funzionalità) ricade sulla capienza a domicilio, comportamento
    // storico.
    const maxBookings = slotCapacity(slot, serviceMode === "ONLINE" ? "ONLINE" : "HOME");
    if (maxBookings === null) {
      throw new BadRequestException(
        serviceMode === "ONLINE"
          ? "Il professionista non offre consulenza online su questa fascia oraria."
          : "Il professionista non offre interventi a domicilio su questa fascia oraria.",
      );
    }

    const commitments = (await loadCommitments(this.prisma, [professionalProfileId], dayStart, dayEnd)).get(professionalProfileId) ?? [];
    const [hoursStr, minutesStr] = startTime.split(":");
    const scheduledAt = new Date(date);
    scheduledAt.setUTCHours(Number(hoursStr), Number(minutesStr), 0, 0);
    const [endHoursStr, endMinutesStr] = endTime.split(":");
    const scheduledEndAt = new Date(date);
    scheduledEndAt.setUTCHours(Number(endHoursStr), Number(endMinutesStr), 0, 0);
    // Conteggio invece di un semplice booleano: una fascia a capienza
    // (maxBookings > 1) può ospitare più prenotazioni sulla stessa
    // data+ora, non solo una — stesso principio di countBookingsInSlot già
    // in uso in ProfessionalsService per bookedCount. Filtrato per
    // modalità: le due capienze (domicilio/online) sono pool indipendenti.
    if (countBookingsInSlot(commitments, dateStr, startTime, endTime, serviceMode ?? undefined) >= maxBookings) {
      throw new ConflictException("Questa fascia è già stata prenotata.");
    }

    return { scheduledAt, scheduledEndAt };
  }
}

/**
 * Fine di un lavoro spostato a un'altra data: un lavoro su più giorni
 * mantiene lo stesso numero di giorni (docs/CHANGELOG.md §310). `firstDayEnd`
 * è la fine del primo giorno nella nuova data.
 */
function keepJobDays(quote: { estimatedStartDate: Date; estimatedEndDate: Date | null }, firstDayEnd: Date): Date {
  const days = jobDayCount(quote.estimatedStartDate, quote.estimatedEndDate);
  return days > 1 ? new Date(firstDayEnd.getTime() + (days - 1) * 24 * 60 * 60 * 1000) : firstDayEnd;
}

/** Inizio del giorno (UTC, cioè ora italiana) e inizio del giorno dopo. */
function utcDay(at: Date): { dayStart: Date; dayEnd: Date } {
  const dayStart = new Date(at);
  dayStart.setUTCHours(0, 0, 0, 0);
  const dayEnd = new Date(dayStart);
  dayEnd.setUTCDate(dayEnd.getUTCDate() + 1);
  return { dayStart, dayEnd };
}
