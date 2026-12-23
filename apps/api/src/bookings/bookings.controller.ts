import { BadRequestException, Controller, Body, Delete, Get, NotFoundException, Param, Patch, Post, Req, Res, UploadedFile, UseFilters, UseGuards, UseInterceptors } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import type { Response } from "express";
import { FileInterceptor } from "@nestjs/platform-express";
import { z } from "zod";
import {
  cancelBookingByProfessionalSchema,
  clientConfirmCompleteSchema,
  interruptRequestSchema, skipDayRequestSchema, skipDayAnswerSchema, type SkipDayRequestInput, type SkipDayAnswerInput,
  dayDoneSchema, type DayDoneInput,
  bookingExtraItemSchema, bookingExtraItemAnswerSchema, type BookingExtraItemInput, type BookingExtraItemAnswerInput,
  jobStageAnswerSchema, type JobStageAnswerInput,
  type InterruptRequestInput,
  completeBookingSchema,
  jobIssueChatOutcomeSchema,
  jobIssueRefundOfferSchema,
  type JobIssueRefundOfferInput,
  jobIssueResponseSchema,
  jobIssueClientInfoSchema,
  type JobIssueClientInfoInput,
  reportJobIssueSchema,
  reportProfessionalJobProblemSchema,
  acceptQuoteSchema,
  type AcceptQuoteInput,
  appealJobIssueSchema,
  type AppealJobIssueInput,
  updateBookingMeetingLinkSchema,
  updateBookingEmergencySchema,
  updateBookingArrivalTimeSchema,
  type UpdateBookingArrivalTimeInput,
  updateBookingNoteSchema,
  type CancelBookingByProfessionalInput,
  type ClientConfirmCompleteInput,
  type CompleteBookingInput,
  type JobIssueResponseInput,
  type ReportJobIssueInput,
  type ReportProfessionalJobProblemInput,
  type UpdateBookingMeetingLinkInput,
  type UpdateBookingEmergencyInput,
  type UpdateBookingNoteInput,
  reportSeriousIncidentSchema,
  type ReportSeriousIncidentInput,
} from "@professionisti/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe";
import { OwnMediaUrlsPipe } from "../common/own-media-urls.pipe";
import { VerifiedEmailGuard } from "../auth/verified-email.guard";
import { MulterExceptionFilter } from "../common/multer-exception.filter";
import { JwtAuthGuard, type AuthenticatedRequest } from "../auth/jwt-auth.guard";
import { CloudinaryService } from "../cloudinary/cloudinary.service";
import { BookingsService } from "./bookings.service";
import { RecurringJobsService } from "./recurring-jobs.service";
import { JobIssueOutcomeService } from "../job-issues/job-issue-outcome.service";
import { MEDIA_UPLOAD_DIR } from "../common/media-upload";

// Solo conferma e annullamento (collaudo 08/11, E1-03): il lavoro si chiude
// solo con "Lavoro terminato" (`complete`), che controlla data, importo,
// dichiarazione DAC7 e pagamento online.
const updateStatusSchema = z.object({ status: z.enum(["CONFIRMED", "CANCELED"]) });
const MAX_MEDIA_SIZE_BYTES = 50 * 1024 * 1024;

@Controller("bookings")
export class BookingsController {
  constructor(
    private readonly bookingsService: BookingsService,
    private readonly cloudinaryService: CloudinaryService,
    private readonly jobIssueOutcomeService: JobIssueOutcomeService,
    private readonly recurringJobsService: RecurringJobsService,
  ) {}

  /**
   * Foto/video del lavoro terminato, caricate sia dal professionista
   * (`CompleteJobModal`) sia dal cliente (`ClientCompleteModal`) — richiesta
   * esplicita dell'utente. Stesso pattern di `ReviewsController.uploadPhoto`,
   * cartella Cloudinary dedicata invece di riusare quella delle recensioni
   * (sono due gallerie concettualmente diverse: il lavoro svolto vs. il
   * giudizio su come è andata).
   */
  @UseGuards(JwtAuthGuard)
  @UseFilters(MulterExceptionFilter)
  @Post("completion-photos")
  @UseInterceptors(
    FileInterceptor("image", {
      dest: MEDIA_UPLOAD_DIR,
      limits: { fileSize: MAX_MEDIA_SIZE_BYTES },
      fileFilter: (_req, file, callback) => {
        if (!file.mimetype.startsWith("image/") && !file.mimetype.startsWith("video/")) {
          callback(new BadRequestException("Il file caricato deve essere un'immagine o un video."), false);
          return;
        }
        callback(null, true);
      },
    }),
  )
  async uploadCompletionPhoto(@Req() req: AuthenticatedRequest, @UploadedFile() file?: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException("Nessuna immagine o video caricato.");
    }
    const imageUrl = await this.cloudinaryService.uploadMedia(file, "booking-completions", req.user.userId);
    return { imageUrl };
  }

  // Email confermata prima di fissare l'appuntamento (docs/changelog/2026-11-05-verifica-email-cliente.md):
  // vale anche per l'acconto online, che parte da qui.
  @UseGuards(JwtAuthGuard, VerifiedEmailGuard)
  @Post("from-quote/:quoteId")
  createFromQuote(@Req() req: AuthenticatedRequest, @Param("quoteId") quoteId: string, @Body(new ZodValidationPipe(acceptQuoteSchema)) body: AcceptQuoteInput) {
    return this.bookingsService.createFromQuote(req.user.userId, quoteId, body.paymentMethod, body.invoiceRequest, { phase: body.seenCancellationPhase, at: body.seenTermsAt, earlyStart: body.earlyStartRequested });
  }

  /** Contatti di chi esegue il lavoro, letti aprendo "Accetta il preventivo" (docs/changelog/2026-12-23-ripensamento-14-giorni-accettazione.md). */
  @UseGuards(JwtAuthGuard)
  @Get("from-quote/:quoteId/seller")
  sellerContacts(@Req() req: AuthenticatedRequest, @Param("quoteId") quoteId: string) {
    return this.bookingsService.sellerContacts(req.user.userId, quoteId);
  }

  /** Ritorno dalla pagina dell'acconto: se Stripe dice pagato, il lavoro nasce subito (collaudo 08/11, E3-06). */
  @UseGuards(JwtAuthGuard)
  @Post("from-quote/:quoteId/verify-deposit")
  verifyQuoteDeposit(@Req() req: AuthenticatedRequest, @Param("quoteId") quoteId: string) {
    return this.bookingsService.verifyQuoteDeposit(req.user.userId, quoteId);
  }

  @UseGuards(JwtAuthGuard)
  @Patch(":id/status")
  updateStatus(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateStatusSchema)) body: { status: "CONFIRMED" | "CANCELED" },
  ) {
    return this.bookingsService.updateStatus(req.user.userId, id, body.status);
  }

  @UseGuards(JwtAuthGuard)
  @Patch(":id/cancel")
  cancelMine(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.bookingsService.cancelForClient(req.user.userId, id);
  }

  /** "Recedi dal contratto qui": il cliente ci ripensa entro 14 giorni (docs/changelog/2026-12-23-ripensamento-14-giorni-recedi.md). */
  @UseGuards(JwtAuthGuard)
  @Post(":id/withdraw")
  withdraw(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.bookingsService.withdrawForClient(req.user.userId, id);
  }

  /**
   * "Interrompi" un lavoro ricorrente, da cliente o professionista: niente
   * più visite (docs/changelog/2026-11-09-lavori-ricorrenti.md). "Salta
   * questa volta" è il normale annullamento della visita.
   */
  @UseGuards(JwtAuthGuard)
  @Post("recurring/:id/stop")
  stopRecurring(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.recurringJobsService.stop(req.user.userId, id);
  }

  /** Chi ha annullato chiede di riaprire la prenotazione; l'altra parte risponde (collaudo F-08). */
  @UseGuards(JwtAuthGuard)
  @Patch(":id/reopen")
  reopen(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.bookingsService.reopenBooking(req.user.userId, id);
  }

  @UseGuards(JwtAuthGuard)
  @Post(":id/reopen/accept")
  acceptReopen(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.bookingsService.answerReopen(req.user.userId, id, true);
  }

  @UseGuards(JwtAuthGuard)
  @Post(":id/reopen/decline")
  declineReopen(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.bookingsService.answerReopen(req.user.userId, id, false);
  }

  /** Il professionista segnala un "Lavoro accettato" come terminato, con l'importo preciso (voci del preventivo + eventuali extra). */
  @UseGuards(JwtAuthGuard)
  @Patch(":id/complete")
  complete(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body(new ZodValidationPipe(completeBookingSchema), OwnMediaUrlsPipe) body: CompleteBookingInput) {
    return this.bookingsService.completeWithFinalAmount(req.user.userId, id, body);
  }

  /** "Lavoro terminato" prima del giorno fissato: si chiede al cliente di confermare (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md). */
  @UseGuards(JwtAuthGuard)
  @Patch(":id/ask-early-completion")
  askEarlyCompletion(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.bookingsService.askEarlyCompletion(req.user.userId, id);
  }

  /**
   * Il cliente conferma dal proprio lato che il lavoro è davvero terminato
   * (richiesta esplicita dell'utente: "servono i completed da entrambi"),
   * con foto facoltative — sblocca la possibilità di scrivere la propria
   * recensione.
   */
  @UseGuards(JwtAuthGuard)
  @Patch(":id/client-confirm-complete")
  clientConfirmComplete(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(clientConfirmCompleteSchema), OwnMediaUrlsPipe) body: ClientConfirmCompleteInput,
  ) {
    return this.bookingsService.clientConfirmComplete(req.user.userId, id, body);
  }

  /** Il professionista annulla un intervento già confermato, con una nota facoltativa per il cliente. */
  @UseGuards(JwtAuthGuard)
  @Patch(":id/cancel-by-professional")
  cancelByProfessional(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(cancelBookingByProfessionalSchema)) body: CancelBookingByProfessionalInput,
  ) {
    return this.bookingsService.cancelByProfessional(req.user.userId, id, body);
  }

  /** Nota privata del professionista su una prenotazione (mai vista dal cliente), richiesta esplicita dell'utente. */
  @UseGuards(JwtAuthGuard)
  @Patch(":id/note")
  updateNote(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateBookingNoteSchema)) body: UpdateBookingNoteInput,
  ) {
    return this.bookingsService.updateProfessionalNote(req.user.userId, id, body.note);
  }

  /** Dogsitter: contatto di emergenza e veterinario, li scrive il cliente (docs/changelog/2026-12-17-mestieri-di-cura-incontro-emergenze.md). */
  @UseGuards(JwtAuthGuard)
  @Patch(":id/emergency")
  updateEmergency(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateBookingEmergencySchema)) body: UpdateBookingEmergencyInput,
  ) {
    return this.bookingsService.updateEmergency(req.user.userId, id, body);
  }

  /** Link per una consulenza video (Meet, Zoom, ecc.) — richiesta esplicita dell'utente, visibile al cliente. */
  @UseGuards(JwtAuthGuard)
  @Patch(":id/meeting-link")
  updateMeetingLink(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateBookingMeetingLinkSchema)) body: UpdateBookingMeetingLinkInput,
  ) {
    return this.bookingsService.updateMeetingLink(req.user.userId, id, body.meetingLink);
  }

  /** "No, solo per oggi" in un lavoro su più giorni: il cliente sa che si continua domani (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md). */
  @UseGuards(JwtAuthGuard)
  @Post(":id/day-done")
  markDayDone(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body(new ZodValidationPipe(dayDoneSchema), OwnMediaUrlsPipe) body: DayDoneInput) {
    return this.bookingsService.markDayDone(req.user.userId, id, body);
  }

  /** Il cliente chiede di interrompere un lavoro su più giorni (docs/changelog/2026-12-09-lavori-piu-giorni-interrompere.md). */
  @UseGuards(JwtAuthGuard)
  @Post(":id/interrupt-request")
  requestInterrupt(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body(new ZodValidationPipe(interruptRequestSchema)) body: InterruptRequestInput) {
    return this.bookingsService.requestInterrupt(req.user.userId, id, body);
  }

  /** "Domani non ci sono": il cliente chiede di saltare un giorno (docs/changelog/2026-12-09-lavori-piu-giorni-promemoria-ogni-giorno.md). */
  @UseGuards(JwtAuthGuard)
  @Post(":id/skip-day-request")
  requestSkipDay(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body(new ZodValidationPipe(skipDayRequestSchema)) body: SkipDayRequestInput) {
    return this.bookingsService.requestSkipDay(req.user.userId, id, body);
  }

  /** Il professionista sposta in fondo il giorno chiesto dal cliente, o gli serve. */
  @UseGuards(JwtAuthGuard)
  @Post(":id/skip-day-answer")
  answerSkipDay(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body(new ZodValidationPipe(skipDayAnswerSchema)) body: SkipDayAnswerInput) {
    return this.bookingsService.answerSkipDay(req.user.userId, id, body.accept);
  }

  /** "Aggiungi al lavoro": il professionista propone una voce con il prezzo (docs/changelog/2026-12-10-lavori-aggiungi-al-lavoro.md). */
  @UseGuards(JwtAuthGuard)
  @Post(":id/extra-items")
  proposeExtraItem(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body(new ZodValidationPipe(bookingExtraItemSchema), OwnMediaUrlsPipe) body: BookingExtraItemInput) {
    return this.bookingsService.proposeExtraItem(req.user.userId, id, body);
  }

  /** Il professionista ritira una voce a cui il cliente non ha ancora risposto. */
  @UseGuards(JwtAuthGuard)
  @Post(":id/extra-items/:itemId/withdraw")
  withdrawExtraItem(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Param("itemId") itemId: string) {
    return this.bookingsService.withdrawExtraItem(req.user.userId, id, itemId);
  }

  /** Il cliente accetta o rifiuta la voce con un tocco. */
  @UseGuards(JwtAuthGuard)
  @Post(":id/extra-items/:itemId/answer")
  answerExtraItem(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Param("itemId") itemId: string,
    @Body(new ZodValidationPipe(bookingExtraItemAnswerSchema)) body: BookingExtraItemAnswerInput,
  ) {
    return this.bookingsService.answerExtraItem(req.user.userId, id, itemId, body.accept, undefined, body.earlyStartRequested === true);
  }

  /** "Tappa finita" del professionista (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md). */
  @UseGuards(JwtAuthGuard)
  @Post(":id/stages/:stageId/done")
  markStageDone(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Param("stageId") stageId: string) {
    return this.bookingsService.markStageDone(req.user.userId, id, stageId);
  }

  /** Il cliente conferma la tappa (parte l'addebito) o dice cosa manca. */
  @UseGuards(JwtAuthGuard)
  @Post(":id/stages/:stageId/answer")
  answerStage(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Param("stageId") stageId: string,
    @Body(new ZodValidationPipe(jobStageAnswerSchema)) body: JobStageAnswerInput,
  ) {
    return this.bookingsService.answerStage(req.user.userId, id, stageId, body);
  }

  /** "Sto arrivando" (docs/CHANGELOG.md §288): avvisa il cliente, una volta sola. */
  @UseGuards(JwtAuthGuard)
  @Post(":id/on-the-way")
  notifyOnTheWay(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.bookingsService.notifyOnTheWay(req.user.userId, id);
  }

  /** Ora indicativa di arrivo dentro una fascia lunga, scritta da "Oggi" (docs/changelog/2026-11-11-fasce-ampie.md). */
  @UseGuards(JwtAuthGuard)
  @Patch(":id/arrival-time")
  updateArrivalTime(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateBookingArrivalTimeSchema)) body: UpdateBookingArrivalTimeInput,
  ) {
    return this.bookingsService.updateArrivalTime(req.user.userId, id, body.arrivalTime);
  }

  /** "Aggiungi al calendario" dalla scheda del cliente (docs/CHANGELOG.md §346): stesso evento delle email. */
  @UseGuards(JwtAuthGuard)
  @Get(":id/calendar")
  calendar(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.bookingsService.calendarForClient(req.user.userId, id);
  }

  /**
   * Il file .ics di "Aggiungi al calendario" da un link firmato, senza
   * accesso: Safari su iPhone apre "Aggiungi al calendario" solo da un
   * indirizzo vero con `text/calendar` (docs/changelog/2026-11-10-calendario-iphone.md).
   */
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get("ics/:file")
  async calendarIcs(@Param("file") file: string, @Res({ passthrough: true }) res: Response) {
    const ics = await this.bookingsService.calendarIcsFromLink(file.replace(/\.ics$/, ""));
    if (!ics) throw new NotFoundException("Link scaduto: torna alla scheda del lavoro e tocca di nuovo il pulsante.");
    res.setHeader("Content-Type", "text/calendar; charset=utf-8");
    res.setHeader("Content-Disposition", 'inline; filename="appuntamento.ics"');
    res.setHeader("Cache-Control", "private, no-store");
    return ics;
  }

  @UseGuards(JwtAuthGuard)
  @Get("me")
  listMine(@Req() req: AuthenticatedRequest) {
    return this.bookingsService.listForClient(req.user.userId);
  }

  /** Il cliente segnala un problema sul lavoro: mancata presentazione o lavoro non andato bene (docs/CHANGELOG.md §164). */
  @UseGuards(JwtAuthGuard)
  @Post(":id/issue")
  reportIssue(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body(new ZodValidationPipe(reportJobIssueSchema), OwnMediaUrlsPipe) body: ReportJobIssueInput) {
    return this.bookingsService.reportIssue(req.user.userId, id, body);
  }

  /** Il professionista segnala un problema sull'intervento (cliente assente, mancato pagamento, ecc., §197). */
  @UseGuards(JwtAuthGuard)
  @Post(":id/professional-problem")
  reportProfessionalProblem(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(reportProfessionalJobProblemSchema), OwnMediaUrlsPipe) body: ReportProfessionalJobProblemInput,
  ) {
    return this.bookingsService.reportProblemByProfessional(req.user.userId, id, body);
  }

  /**
   * "Segnala un fatto grave", dal cliente o dal professionista del lavoro
   * (docs/changelog/2026-12-17-segnala-un-fatto-grave.md).
   */
  @UseGuards(JwtAuthGuard)
  // Come "Segnala" dei contenuti; i doppioni li ferma già il servizio (una aperta per lavoro).
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post(":id/serious-incident")
  reportSeriousIncident(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body(new ZodValidationPipe(reportSeriousIncidentSchema)) body: ReportSeriousIncidentInput) {
    return this.bookingsService.reportSeriousIncident(req.user.userId, id, body);
  }

  /** Il cliente chiude la fase in chat: "abbiamo risolto" o "fai decidere al vostro team" (§165). */
  @UseGuards(JwtAuthGuard)
  @Patch(":id/issue/chat-outcome")
  closeIssueChat(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body(new ZodValidationPipe(jobIssueChatOutcomeSchema)) body: { outcome: "RESOLVED" | "ESCALATE" }) {
    return this.bookingsService.closeIssueChat(req.user.userId, id, body.outcome);
  }

  /** Il professionista propone in chat un rimborso al cliente (collaudo F-03). */
  @UseGuards(JwtAuthGuard)
  @Post(":id/issue/refund-offer")
  offerIssueRefund(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body(new ZodValidationPipe(jobIssueRefundOfferSchema)) body: JobIssueRefundOfferInput) {
    return this.bookingsService.offerIssueRefund(req.user.userId, id, body.amountEurCents);
  }

  /** Il cliente accetta il rimborso proposto: parte subito e la segnalazione si chiude. */
  @UseGuards(JwtAuthGuard)
  @Post(":id/issue/accept-refund")
  acceptIssueRefund(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.bookingsService.acceptIssueRefund(req.user.userId, id);
  }

  /** Il professionista risponde alla segnalazione con la sua versione. */
  @UseGuards(JwtAuthGuard)
  @Patch(":id/issue/response")
  respondToIssue(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body(new ZodValidationPipe(jobIssueResponseSchema)) body: JobIssueResponseInput) {
    return this.bookingsService.respondToIssue(req.user.userId, id, body);
  }

  /** Il professionista risponde alla richiesta di informazioni del nostro team (72 ore, §167). */
  @UseGuards(JwtAuthGuard)
  @Patch(":id/issue/info")
  answerIssueInfo(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body(new ZodValidationPipe(jobIssueResponseSchema)) body: JobIssueResponseInput) {
    return this.jobIssueOutcomeService.answerInfo(req.user.userId, id, body.response.trim());
  }

  /** Il cliente risponde alla richiesta di informazioni del nostro team (docs/changelog/2026-12-02-tempi-segnalazioni.md). */
  @UseGuards(JwtAuthGuard)
  @Patch(":id/issue/client-info")
  answerIssueClientInfo(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(jobIssueClientInfoSchema), OwnMediaUrlsPipe) body: JobIssueClientInfoInput,
  ) {
    return this.jobIssueOutcomeService.answerClientInfo(req.user.userId, id, body.response.trim(), body.photoUrls);
  }

  /** Ricorso del professionista entro 30 giorni da una decisione accolta (§167). */
  @UseGuards(JwtAuthGuard)
  @Post(":id/issue/appeal")
  appealIssue(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body(new ZodValidationPipe(appealJobIssueSchema)) body: AppealJobIssueInput) {
    return this.jobIssueOutcomeService.appeal(req.user.userId, id, body.text.trim());
  }

  /** Mancata presentazione accolta: il cliente invia la stessa richiesta ad altri professionisti (§167). */
  @UseGuards(JwtAuthGuard)
  @Post(":id/issue/redispatch")
  redispatchIssue(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.jobIssueOutcomeService.redispatch(req.user.userId, id);
  }

  /** Vecchio percorso: il cliente segnala che il professionista non si è presentato (ora una segnalazione come le altre). */
  @UseGuards(JwtAuthGuard)
  @Patch(":id/report-no-show")
  reportNoShow(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.bookingsService.reportProfessionalNoShow(req.user.userId, id);
  }

  /**
   * Il cliente elimina dalla propria lista una prenotazione il cui
   * professionista ha eliminato l'account — richiesta esplicita dell'utente,
   * simmetrica a ProfessionalsService.deleteLead.
   */
  @UseGuards(JwtAuthGuard)
  @Delete(":id")
  deleteMine(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.bookingsService.deleteForClient(req.user.userId, id);
  }
}
