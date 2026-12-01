import { BadRequestException, Body, Controller, Get, Param, Patch, Post, Put, Query, Req, UploadedFile, UseFilters, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Throttle } from "@nestjs/throttler";
import { isProfessionalCategorySlug, reviewReplySchema, reviewSchema, reviewShowcaseSchema, reviewUpdateSchema, type ReviewInput, type ReviewReplyInput, type ReviewShowcaseInput, type ReviewUpdateInput } from "@professionisti/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe";
import { OwnMediaUrlsPipe } from "../common/own-media-urls.pipe";
import { MulterExceptionFilter } from "../common/multer-exception.filter";
import { JwtAuthGuard, type AuthenticatedRequest } from "../auth/jwt-auth.guard";
import { CloudinaryService } from "../cloudinary/cloudinary.service";
import { ReviewsService } from "./reviews.service";
import { MEDIA_UPLOAD_DIR } from "../common/media-upload";

// Un video pesa naturalmente molto di più di una foto compressa: limite
// più permissivo solo per questo endpoint (richiesta esplicita
// dell'utente: "dai la possibilità di caricare anche i video").
const MAX_MEDIA_SIZE_BYTES = 50 * 1024 * 1024;

@Controller("reviews")
export class ReviewsController {
  constructor(
    private readonly reviewsService: ReviewsService,
    private readonly cloudinaryService: CloudinaryService,
  ) {}

  // Pubblico (nessuna guardia): riprova sociale reale per la home, stesso
  // criterio di visibilità delle recensioni sulla pagina profilo pubblica.
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  // Con categoria e città: le ultime recensioni di quel mestiere in quella
  // città, per il testo della pagina città (collaudo N-04,
  // docs/changelog/2026-10-30-velocita-telefono.md).
  @Get("recent")
  getRecent(@Query("category") category?: string, @Query("city") city?: string) {
    const cityName = typeof city === "string" ? city.trim() : "";
    if (typeof category === "string" && isProfessionalCategorySlug(category) && cityName && cityName.length <= 80) {
      return this.reviewsService.getRecentPublic(3, { category, city: cityName });
    }
    return this.reviewsService.getRecentPublic();
  }

  @UseGuards(JwtAuthGuard)
  @Get("me")
  listMine(@Req() req: AuthenticatedRequest) {
    return this.reviewsService.listMine(req.user.userId);
  }

  /** Recensioni ricevute dal professionista, per rispondere (pagina "Recensioni" della sua area). */
  @UseGuards(JwtAuthGuard)
  @Get("received")
  listReceived(@Req() req: AuthenticatedRequest) {
    return this.reviewsService.listReceived(req.user.userId);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseGuards(JwtAuthGuard)
  @Post()
  create(@Req() req: AuthenticatedRequest, @Body(new ZodValidationPipe(reviewSchema), OwnMediaUrlsPipe) body: ReviewInput) {
    return this.reviewsService.create(req.user.userId, body);
  }

  /** Aggiornamento una volta sola dopo una segnalazione a lavoro chiuso senza accordo. */
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseGuards(JwtAuthGuard)
  @Patch(":id")
  update(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body(new ZodValidationPipe(reviewUpdateSchema), OwnMediaUrlsPipe) body: ReviewUpdateInput) {
    return this.reviewsService.update(req.user.userId, id, body);
  }

  /** Il cliente toglie o rimette le foto del lavoro da "Lavori fatti" (docs/changelog/2026-11-08-lavori-fatti.md). */
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseGuards(JwtAuthGuard)
  @Put(":id/showcase")
  setShowcase(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body(new ZodValidationPipe(reviewShowcaseSchema)) body: ReviewShowcaseInput) {
    return this.reviewsService.setShowcase(req.user.userId, id, body.showcase);
  }

  /** Risposta pubblica del professionista, scritta o modificata. */
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseGuards(JwtAuthGuard)
  @Put(":id/reply")
  reply(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body(new ZodValidationPipe(reviewReplySchema)) body: ReviewReplyInput) {
    return this.reviewsService.reply(req.user.userId, id, body.reply);
  }

  // Una chiamata per foto/video (fino a 5, vedi reviewSchema.photoUrls),
  // stesso pattern di GuidedRequestsController (`POST /guided-requests/photos`):
  // stato di caricamento/errore per singolo elemento in UI invece di un
  // unico upload multiplo che fallisce o riesce in blocco.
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
    const imageUrl = await this.cloudinaryService.uploadMedia(file, "reviews", req.user.userId);
    return { imageUrl };
  }
}
