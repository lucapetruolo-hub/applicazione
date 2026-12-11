import { privateMediaRef } from "../cloudinary/private-media";
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  ServiceUnavailableException,
  UploadedFile,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import type { Response } from "express";
import { FileInterceptor } from "@nestjs/platform-express";
import { Throttle } from "@nestjs/throttler";
import {
  guidedRequestSchema,
  guidedRequestUpdateSchema,
  MEDIA_UPLOAD_MAX_BYTES,
  MEDIA_VIDEO_MAX_SECONDS,
  guidedRequestUserStateSchema,
  requestWithdrawSchema,
  requestBoardSettingSchema,
  type RequestBoardSettingInput,
  type RequestWithdrawInput,
  timelineUpdateSchema,
  type GuidedRequestInput,
  type GuidedRequestUpdateInput,
  type GuidedRequestUserStateInput,
  type TimelineUpdateInput,
} from "@professionisti/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe";
import { OwnMediaUrlsPipe } from "../common/own-media-urls.pipe";
import { MulterExceptionFilter } from "../common/multer-exception.filter";
import { JwtAuthGuard, type AuthenticatedRequest } from "../auth/jwt-auth.guard";
import { CloudinaryService, VIDEO_LIMIT_MESSAGE } from "../cloudinary/cloudinary.service";
import { TimelineService } from "../timeline/timeline.service";
import { GuidedRequestsService } from "./guided-requests.service";
import { GuidedRequestUserStateService } from "./guided-request-user-state.service";
import { MEDIA_UPLOAD_DIR } from "../common/media-upload";

// Un video pesa naturalmente molto di più di una foto compressa: limite
// più permissivo solo per questo endpoint (richiesta esplicita
// dell'utente: "dai la possibilità di caricare anche i video").
// Lo stesso numero lo controlla il sito prima di caricare (MEDIA_UPLOAD_MAX_BYTES).
const MAX_MEDIA_SIZE_BYTES = MEDIA_UPLOAD_MAX_BYTES;
// Documenti ammessi solo per l'allegato "File" della chat (richiesta
// esplicita dell'utente: "in modo che puo essere caricata anche la fattura
// o ricevuta") — elenco chiuso di formati realmente usati per fatture/
// ricevute, non un generico "qualunque file" (rischio di sicurezza non
// giustificato da questa richiesta).
const ALLOWED_TIMELINE_DOCUMENT_MIME_TYPES = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
];

@Controller("guided-requests")
export class GuidedRequestsController {
  constructor(
    private readonly guidedRequestsService: GuidedRequestsService,
    private readonly cloudinaryService: CloudinaryService,
    private readonly timelineService: TimelineService,
    private readonly userStateService: GuidedRequestUserStateService,
  ) {}

  /**
   * Pubblico: a quanti professionisti arriverebbe la richiesta, senza e con
   * "Urgente", per il riepilogo del modulo (docs/CHANGELOG.md §344). Solo
   * numeri, gli stessi che la ricerca mostra già come elenco.
   */
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Get("reach")
  reach(
    @Query("categoria") categoria?: string,
    @Query("citta") citta?: string,
    @Query("modalita") modalita?: string,
    @Query("professionista") professionista?: string,
    @Query("lat") lat?: string,
    @Query("lon") lon?: string,
  ) {
    const categorySlugs = (categoria ?? "").split(",").map((slug) => slug.trim()).filter(Boolean);
    // Punto dell'indirizzo scelto dai suggerimenti: serve solo a contare, non
    // si salva; lontano più di 30 km dal comune vale il centro del comune.
    const point = parseReachPoint(lat, lon);
    return this.guidedRequestsService.reach({ categorySlugs, city: citta, serviceMode: modalita, excludeProfileId: professionista, point });
  }

  // Autenticato, ma comunque limitato (Fase 6): ogni richiesta fa fan-out di
  // Lead a più professionisti, un account che ne crea decine al minuto è
  // spam per l'intera piattaforma, non solo per sé stesso.
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseGuards(JwtAuthGuard)
  @Post()
  create(@Req() req: AuthenticatedRequest, @Body(new ZodValidationPipe(guidedRequestSchema), OwnMediaUrlsPipe) body: GuidedRequestInput) {
    return this.guidedRequestsService.createForCategories(req.user.userId, body);
  }

  // Una chiamata per foto/video (fino a 5, vedi guidedRequestSchema.photoUrls
  // e la UI in GuidedRequestForm): stesso pattern di ProfessionalsController
  // (`POST /professionals/me/image`), così ogni elemento ha il proprio
  // stato di caricamento/errore in UI invece di un unico upload multiplo
  // che fallisce o riesce in blocco. Nome del campo/della risposta
  // ("image"/"imageUrl") invariato per compatibilità con `uploadFile` in
  // api-client (generico, non specifico alle immagini) e con tutti i
  // chiamanti esistenti — accetta anche video.
  @UseGuards(JwtAuthGuard)
  @UseFilters(MulterExceptionFilter)
  @Post("photos")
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
  async uploadPhoto(@Req() req: AuthenticatedRequest, @UploadedFile() file?: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException("Nessuna immagine o video caricato.");
    }
    // Stessa trasformazione Cloudinary (resize + compressione automatica)
    // già usata per l'immagine profilo per le foto, compressione "auto" per
    // i video: foto da cellulare possono pesare diversi MB, "ridimensionale
    // per occupare meno memoria" richiesta esplicita dell'utente.
    const imageUrl = await this.cloudinaryService.uploadMedia(file, "guided-requests", req.user.userId, { countVideo: true });
    return { imageUrl };
  }

  // Foto/video allegati a un aggiornamento della cronologia (richiesta
  // esplicita dell'utente) — a differenza di "photos" sopra (solo per la
  // richiesta guidata originale, lato cliente), questo endpoint è usato
  // da ENTRAMBE le parti: nessun controllo di titolarità qui (solo JWT),
  // la verifica "sei tu il cliente o il professionista di questo thread"
  // avviene dopo, al momento di POST :id/timeline con l'URL ottenuto qui.
  // A differenza di "photos"/"portfolio-photos" (solo immagine/video),
  // questo endpoint accetta anche un documento (PDF/Word/Excel) — l'unico
  // allegato di chat che deve poter portare "anche la fattura o ricevuta"
  // (richiesta esplicita dell'utente), non generalizzato agli altri upload
  // del prodotto.
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @UseGuards(JwtAuthGuard)
  @UseFilters(MulterExceptionFilter)
  @Post("timeline-photos")
  @UseInterceptors(
    FileInterceptor("image", {
      dest: MEDIA_UPLOAD_DIR,
      limits: { fileSize: MAX_MEDIA_SIZE_BYTES },
      fileFilter: (_req, file, callback) => {
        const isMedia = file.mimetype.startsWith("image/") || file.mimetype.startsWith("video/");
        const isDocument = ALLOWED_TIMELINE_DOCUMENT_MIME_TYPES.includes(file.mimetype);
        if (!isMedia && !isDocument) {
          callback(new BadRequestException("Il file caricato deve essere un'immagine, un video o un documento (PDF, Word, Excel)."), false);
          return;
        }
        callback(null, true);
      },
    }),
  )
  async uploadTimelinePhoto(@Req() req: AuthenticatedRequest, @UploadedFile() file?: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException("Nessun file caricato.");
    }
    const imageUrl = await this.cloudinaryService.uploadMedia(file, "timeline-updates", req.user.userId, { countVideo: true });
    return { imageUrl };
  }

  // Video direttamente dal browser a Cloudinary (docs/changelog/2026-11-18-video-che-carica-ancora.md):
  // qui solo il permesso firmato, il file non passa dall'API. `forChat` sceglie
  // la cartella della chat invece di quella delle richieste. 503 senza
  // Cloudinary: il sito ripiega su "photos"/"timeline-photos".
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @UseGuards(JwtAuthGuard)
  @Post("video-upload")
  async signVideoUpload(@Req() req: AuthenticatedRequest, @Body() body?: { forChat?: unknown }) {
    const folder = body?.forChat === true ? "timeline-updates" : "guided-requests";
    const ticket = this.cloudinaryService.signDirectVideoUpload(folder, MEDIA_VIDEO_MAX_SECONDS, req.user.userId);
    if (!ticket) throw new ServiceUnavailableException("Caricamento diretto dei video non configurato.");
    // Un permesso = un video: tetto al giorno per utente e per il sito
    // (docs/changelog/2026-11-19-revisione-termini-e-video.md). Il sito non
    // ripiega sull'API dopo un 429.
    if (!(await this.cloudinaryService.takeVideoUpload(req.user.userId))) {
      throw new HttpException(VIDEO_LIMIT_MESSAGE, HttpStatus.TOO_MANY_REQUESTS);
    }
    return ticket;
  }

  /**
   * Video caricato direttamente su Cloudinary: l'indirizzo è privato
   * (docs/changelog/2026-12-11-foto-private.md), quindi il sito chiede qui
   * quello firmato per l'anteprima. Il controllo che il video sia di chi
   * chiede e la firma li fa PrivateMediaInterceptor.
   */
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @UseGuards(JwtAuthGuard)
  @Post("video-upload/done")
  videoUploaded(@Body() body?: { url?: unknown }) {
    if (!privateMediaRef(body?.url)) throw new BadRequestException("Video non trovato: caricalo di nuovo.");
    return { url: body?.url as string };
  }

  // Proxy di download server-to-server per un documento allegato in chat
  // (bug reale segnalato dall'utente: "mi apre una pagina web, invece deve
  // farti scaricare direttamente il file" — vedi il commento esteso su
  // `CloudinaryService.fetchAttachmentForDownload`). Route letterale
  // (non ":id/..."), stesso principio già in uso per "photos"/
  // "timeline-photos"/"chat-threads" in questo stesso controller — nessun
  // conflitto con le rotte ":id/..." più sotto. Solo JWT (nessun controllo
  // di titolarità sul thread): il metodo del service valida comunque che
  // `url` sia un URL Cloudinary del nostro stesso cloud (percorso
  // raw/upload/) — mai un proxy aperto verso un URL arbitrario.
  @UseGuards(JwtAuthGuard)
  @Get("timeline-photos/download")
  async downloadTimelinePhoto(@Req() req: AuthenticatedRequest, @Query("url") url: string, @Res() res: Response) {
    if (!url) {
      throw new BadRequestException("url è obbligatorio.");
    }
    if (!(await this.timelineService.canDownloadAttachment(req.user.userId, url, req.user.adminVerifiedAt))) {
      throw new NotFoundException("Allegato non trovato.");
    }
    const { buffer, contentType, filename } = await this.cloudinaryService.fetchAttachmentForDownload(url);
    // `Content-Disposition` impostato qui, dal nostro stesso backend (non
    // delegato a Cloudinary): forza il download da un'origine ora
    // sempre uguale a quella dell'app, indipendentemente dal comportamento
    // della CDN esterna — la vera causa del bug "apre una pagina web".
    res.setHeader("Content-Type", contentType);
    res.setHeader("Content-Disposition", `attachment; filename="${filename.replace(/"/g, "")}"`);
    // Bug reale trovato durante la verifica (non solo ipotizzato): senza
    // questo header, il browser del cliente (chiamata cross-origine,
    // `apps/web` su un'origine diversa da `apps/api`) SCARICA comunque il
    // file correttamente ma `response.headers.get("content-disposition")`
    // lato JS ritorna sempre `null` — `Content-Disposition` non è tra gli
    // header "CORS-safelisted" esposti di default a `fetch()`, va reso
    // leggibile esplicitamente. Senza, il nome del file scaricato ricade
    // sul generico "allegato" invece di quello reale.
    res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");
    res.send(buffer);
  }

  // Indirizzo dell'ultima richiesta a domicilio, per precompilare la
  // richiesta nuova quando l'account non ne ha uno salvato
  // (docs/changelog/2026-11-08-collaudo-ux-cliente-pro.md).
  // Richieste in attesa del mestiere che il professionista sta scrivendo, vicino
  // alla sua città: solo mestiere e numero (docs/changelog/2026-11-17-richieste-in-attesa.md).
  @UseGuards(JwtAuthGuard)
  @Get("waiting-nearby")
  waitingNearby(@Query("citta") city?: string, @Query("testo") text?: string) {
    return this.guidedRequestsService.waitingNearby(String(city ?? "").slice(0, 100), String(text ?? "").slice(0, 3000));
  }

  @UseGuards(JwtAuthGuard)
  @Get("me/last-address")
  lastAddress(@Req() req: AuthenticatedRequest) {
    return this.guidedRequestsService.lastAddressForClient(req.user.userId);
  }

  @UseGuards(JwtAuthGuard)
  @Get("me")
  listMine(@Req() req: AuthenticatedRequest) {
    return this.guidedRequestsService.listForClient(req.user.userId);
  }

  /** Stato di tutte le richieste del cliente in una chiamata (docs/changelog/2026-12-09-le-mie-richieste-leggera.md). */
  @UseGuards(JwtAuthGuard)
  @Get("me/statuses")
  listMyStatuses(@Req() req: AuthenticatedRequest) {
    return this.guidedRequestsService.getStatusesForClient(req.user.userId);
  }

  // Inbox "Chat" (richiesta esplicita dell'utente) — elenco di tutti i
  // thread (richiesta guidata + professionista) a cui questo utente
  // partecipa, con solo l'ultimo messaggio come anteprima. Route letterale
  // (non ":id/..."), va dichiarata qui e non rischia comunque conflitti:
  // nessuna rotta ":id" bare in questo controller.
  @UseGuards(JwtAuthGuard)
  @Get("chat-threads")
  listChatThreads(@Req() req: AuthenticatedRequest) {
    return this.timelineService.listThreadsForUser(req.user.userId);
  }

  /** Chat in cui il cliente aspetta la risposta del professionista, per la pagina Oggi (docs/changelog/2026-11-18-oggi-ti-stanno-aspettando.md). */
  @UseGuards(JwtAuthGuard)
  @Get("chat-threads/awaiting-reply")
  listAwaitingReply(@Req() req: AuthenticatedRequest) {
    return this.timelineService.listAwaitingReplyForProfessional(req.user.userId);
  }

  /** Chat in cui il professionista aspetta la risposta del cliente, per "Tocca a te" in Le mie richieste (docs/changelog/2026-12-01-tocca-a-te-cliente.md). */
  @UseGuards(JwtAuthGuard)
  @Get("chat-threads/awaiting-my-reply")
  listAwaitingMyReply(@Req() req: AuthenticatedRequest) {
    return this.timelineService.listAwaitingReplyForClient(req.user.userId);
  }

  /** "Non serve risposta" del cliente su una di quelle chat. */
  @UseGuards(JwtAuthGuard)
  @Post(":id/chat/:professionalProfileId/no-reply-needed")
  @HttpCode(204)
  dismissAwaitingMyReply(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Param("professionalProfileId") professionalProfileId: string) {
    return this.timelineService.dismissAwaitingReplyForClient(req.user.userId, id, professionalProfileId);
  }

  /** "Non serve risposta" su una di quelle chat. */
  @UseGuards(JwtAuthGuard)
  @Post(":id/no-reply-needed")
  @HttpCode(204)
  dismissAwaitingReply(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.timelineService.dismissAwaitingReply(req.user.userId, id);
  }

  @UseGuards(JwtAuthGuard)
  @Patch(":id")
  update(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(guidedRequestUpdateSchema), OwnMediaUrlsPipe) body: GuidedRequestUpdateInput,
  ) {
    return this.guidedRequestsService.update(req.user.userId, id, body);
  }

  /** "Elimina richiesta" del cliente, con motivo facoltativo (vedi GuidedRequestsService.deleteByClient, docs/CHANGELOG.md §343). */
  @UseGuards(JwtAuthGuard)
  @Delete(":id")
  @HttpCode(204)
  remove(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(requestWithdrawSchema)) body: RequestWithdrawInput,
  ) {
    return this.guidedRequestsService.deleteByClient(req.user.userId, id, body.reason);
  }

  /** "Annulla" subito dopo l'eliminazione (§343). */
  @UseGuards(JwtAuthGuard)
  @Post(":id/restore")
  @HttpCode(204)
  restore(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.guidedRequestsService.restoreDeletedByClient(req.user.userId, id);
  }

  /** "Togli dai lavori cercati" o "Mostra in Lavori cercati" (docs/changelog/2026-11-18-bacheca-cliente.md): solo il cliente della richiesta. */
  @UseGuards(JwtAuthGuard)
  @Patch(":id/board")
  @HttpCode(204)
  setBoard(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body(new ZodValidationPipe(requestBoardSettingSchema)) body: RequestBoardSettingInput) {
    return this.guidedRequestsService.setBoardAllowed(req.user.userId, id, body.allowed);
  }

  /** Stato personale della scheda (archivia, silenzia, letta/da leggere, promemoria) — cliente o professionista. */
  @UseGuards(JwtAuthGuard)
  @Patch(":id/my-state")
  updateMyState(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(guidedRequestUserStateSchema)) body: GuidedRequestUserStateInput,
  ) {
    return this.userStateService.update(req.user.userId, id, body);
  }

  @UseGuards(JwtAuthGuard)
  @Get(":id/status")
  getStatus(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.guidedRequestsService.getStatus(req.user.userId, id);
  }

  // Cronologia completa cliente↔professionista per questa richiesta
  // (richiesta esplicita dell'utente) — un solo endpoint per entrambi i
  // lati: il service verifica che chi chiama sia il cliente proprietario
  // della richiesta o il professionista del thread indicato, mai un
  // terzo (es. un altro dei professionisti coinvolti nello stesso
  // fan-out). `professionalProfileId` obbligatorio in query: una
  // richiesta guidata può aver raggiunto più professionisti (CLAUDE.md
  // §14), serve sapere quale thread mostrare.
  @UseGuards(JwtAuthGuard)
  @Get(":id/timeline")
  getTimeline(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Query("professionalProfileId") professionalProfileId: string) {
    if (!professionalProfileId) {
      throw new BadRequestException("professionalProfileId è obbligatorio.");
    }
    return this.timelineService.listForUser(req.user.userId, id, professionalProfileId);
  }

  // Aggiornamento scritto a mano (richiesta esplicita dell'utente: "dai la
  // possibilità ad entrambi di inserire foto e video dell'aggiornamento
  // dei lavori") — stesso controllo di accesso di getTimeline sopra,
  // eseguito dentro TimelineService.addUpdate.
  // 20 messaggi al minuto bastano a chi scrive davvero, fermano chi riempie
  // la chat di un altro (controllo sicurezza, docs/CHANGELOG.md §292).
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @UseGuards(JwtAuthGuard)
  @Post(":id/timeline")
  addTimelineUpdate(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(timelineUpdateSchema), OwnMediaUrlsPipe) body: TimelineUpdateInput,
  ) {
    return this.timelineService.addUpdate(req.user.userId, id, body.professionalProfileId, body.message, body.mediaUrls);
  }
}

/** "lat"/"lon" del conteggio "Arriva a N": numeri dentro l'Italia larga, altrimenti niente. */
export function parseReachPoint(lat?: string, lon?: string): { matchLatitude: number; matchLongitude: number } | null {
  const latitude = Number(lat);
  const longitude = Number(lon);
  if (!lat || !lon || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (latitude < 35 || latitude > 48 || longitude < 6 || longitude > 19) return null;
  return { matchLatitude: latitude, matchLongitude: longitude };
}
