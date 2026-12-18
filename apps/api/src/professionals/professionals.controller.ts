import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  Param,
  Optional,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UploadedFile,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { FileInterceptor } from "@nestjs/platform-express";
import { Throttle } from "@nestjs/throttler";
import {
  availabilityExceptionSchema,
  isProfessionalCategorySlug,
  bookAgendaSlotSchema,
  declineLeadSchema,
  professionalAvailabilitySchema,
  professionalProfileSelfSchema,
  updateEngagementRadiusSchema,
  setAwaySchema,
  type SetAwayInput,
  setCoverPresetSchema,
  type SetCoverPresetInput,
  COVER_WIDTH,
  COVER_HEIGHT,
  updateLeadNoteSchema,
  type AvailabilityExceptionInput,
  type BookAgendaSlotInput,
  type DeclineLeadInput,
  type ProfessionalAvailabilityInput,
  type ProfessionalProfileSelfInput,
  type UpdateEngagementRadiusInput,
  type UpdateLeadNoteInput,
  isBotUserAgent,
  OUT_OF_SERVICE_LABELS,
  cleanMissingTrade,
  type ProblemOutOfService,
  PROBLEM_DESCRIPTION_MAX,
  RESULT_FILTER_PARAMS,
  RESULTS_PAGE_SIZE,
  parseResultFilters,
  parseResultsPage,
  type ResultsBounds,
} from "@professionisti/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe";
import { OwnMediaUrlsPipe } from "../common/own-media-urls.pipe";
import { MulterExceptionFilter } from "../common/multer-exception.filter";
import { JwtAuthGuard, type AuthenticatedRequest } from "../auth/jwt-auth.guard";
import { VerifiedEmailGuard } from "../auth/verified-email.guard";
import { CloudinaryService, removeTemporaryFile } from "../cloudinary/cloudinary.service";
import { CategoriesService } from "../categories/categories.service";
import { SiteCountsService } from "../site-counts/site-counts.service";
import { ProfessionalsService } from "./professionals.service";
import { PersonalLinkService } from "./personal-link.service";
import { PlaceLookupService } from "../geocoding/place-lookup.service";
import { CarePortfolioCheckService } from "./care-portfolio-check.service";
import { CARE_PORTFOLIO_CHECK_INSTRUCTIONS, CARE_PORTFOLIO_PHOTO_ONLY, CoverImageCheckService, carePortfolioRejectedMessage, coverRejectedMessage } from "./cover-image-check";
import { photoMediaType } from "../problem-match/problem-match.service";
import { readFile } from "node:fs/promises";
import { MEDIA_UPLOAD_DIR, temporaryUploadPath } from "../common/media-upload";
import { ShortCache, SUMMARY_BROWSER_CACHE_CONTROL, SUMMARY_CACHE_MS } from "../common/short-cache";

/** Parametri di ricerca come arrivano nell'indirizzo (tutti facoltativi). */
type SearchQuery = Record<string, string | undefined>;

/** Parametri comuni a ricerca, pagina e puntini. */
function parseSearchQuery(query: SearchQuery) {
  const str = (value: unknown) => (typeof value === "string" ? value : undefined);
  const { remote, service, excludeDemo, merito, offre, problema, prestazione } = query;
  return {
    category: str(query.category),
    city: str(query.city),
    q: str(query.q),
    remote: remote === "1" || remote === "true",
    service: typeof service === "string" ? service.slice(0, 120) : undefined,
    excludeDemo: excludeDemo === "1" || excludeDemo === "true",
    // Dalla descrizione del problema (docs/CHANGELOG.md §392): niente boost,
    // e per un lavoro fuori dalle categorie chi lo dichiara.
    merit: merito === "1",
    offers: typeof offre === "string" && offre in OUT_OF_SERVICE_LABELS ? (offre as ProblemOutOfService) : undefined,
    // Un mestiere che il sito non ha (docs/changelog/2026-11-11-mestieri-che-mancano.md).
    offersTrade: typeof offre === "string" && !(offre in OUT_OF_SERVICE_LABELS) ? (cleanMissingTrade(offre) ?? undefined) : undefined,
    problem: typeof problema === "string" && problema.trim() ? problema.slice(0, PROBLEM_DESCRIPTION_MAX) : undefined,
    problemService: typeof prestazione === "string" && prestazione.trim() ? prestazione.slice(0, 120) : undefined,
  };
}

/** Inquadratura della mappa, solo se completa e sensata. */
function parseBounds(query: SearchQuery): ResultsBounds | null {
  const [north, south, east, west] = [query.nord, query.sud, query.est, query.ovest].map((value) => Number(value));
  if (![north, south, east, west].every((value) => Number.isFinite(value))) return null;
  if (!(north! > south!) || !(east! > west!) || north! > 90 || south! < -90 || east! > 180 || west! < -180) return null;
  return { north: north!, south: south!, east: east!, west: west! };
}

const MAX_IMAGE_SIZE_BYTES = 8 * 1024 * 1024;
// Un video pesa naturalmente molto di più di una foto compressa: limite
// più permissivo solo per l'upload della galleria portfolio (richiesta
// esplicita dell'utente: "dai la possibilità di caricare anche i video").
const MAX_MEDIA_SIZE_BYTES = 50 * 1024 * 1024;

@Controller("professionals")
export class ProfessionalsController {
  constructor(
    private readonly professionalsService: ProfessionalsService,
    private readonly cloudinaryService: CloudinaryService,
    private readonly jwtService: JwtService,
    private readonly categoriesService: CategoriesService,
    private readonly siteCounts: SiteCountsService,
    private readonly personalLink: PersonalLinkService,
    private readonly coverCheck: CoverImageCheckService,
    private readonly placeLookup: PlaceLookupService,
    @Optional() private readonly carePortfolioCheck?: CarePortfolioCheckService,
  ) {}

  /**
   * Parametri della ricerca con il punto del quartiere scritto (`luogo`), se
   * già salvato e nel comune cercato: si misura da lì e non dal centro del
   * comune (docs/changelog/2026-12-09-ricerca-migliorie.md).
   */
  private async searchParams(query: SearchQuery) {
    const params = parseSearchQuery(query);
    const place = typeof query.luogo === "string" ? query.luogo : undefined;
    const point = place && params.city ? await this.placeLookup.savedPoint(place, params.city) : null;
    return point ? { ...params, point } : params;
  }

  // Numeri di riepilogo pubblici, un minuto di memoria breve (docs/changelog/2026-11-16-traffico-elevato.md):
  // prezzi medi, conteggi per mestiere, lingue. Mai la ricerca né i profili.
  private readonly summaryCache = {
    priceIndex: new ShortCache<Awaited<ReturnType<ProfessionalsService["getServicePriceIndex"]>>>(SUMMARY_CACHE_MS),
    prices: new ShortCache<Awaited<ReturnType<ProfessionalsService["getCategoryPriceStats"]>>>(SUMMARY_CACHE_MS),
    counts: new ShortCache<Awaited<ReturnType<ProfessionalsService["getCategoryProfessionalCounts"]>>>(SUMMARY_CACHE_MS),
    languages: new ShortCache<Awaited<ReturnType<ProfessionalsService["getLanguagePopularity"]>>>(SUMMARY_CACHE_MS),
  };

  @Get("search")
  async search(@Query() query: SearchQuery) {
    const { results, outsideArea } = await this.professionalsService.searchWithArea(await this.searchParams(query));
    if (query.track === "1") this.recordSearch(query, results.length === 0 || outsideArea, results.length);
    return results;
  }

  /**
   * Una pagina di risultati con i filtri del pannello calcolati qui
   * (docs/changelog/2026-11-16-pagine-da-20.md): `pagina`, i filtri di
   * RESULT_FILTER_PARAMS e, se la mappa è stata spostata, l'inquadratura
   * (`nord`, `sud`, `est`, `ovest`).
   */
  @Get("search-page")
  async searchPage(@Query() query: SearchQuery) {
    const bounds = parseBounds(query);
    const params = await this.searchParams(query);
    const page = await this.professionalsService.searchPage(params, {
      page: parseResultsPage(query[RESULT_FILTER_PARAMS.page]),
      pageSize: RESULTS_PAGE_SIZE,
      filters: parseResultFilters((name) => query[name]),
      ...(bounds ? { bounds } : {}),
    });
    if (query.track === "1") this.recordSearch(query, page.total === 0 || page.nearestOutsideKm !== null, page.total);
    // La mappa parte dal quartiere cercato, non dal centro del comune.
    return "point" in params && params.point ? { ...page, center: params.point } : page;
  }

  /** Tutti i trovati come puntini leggeri per la mappa, con gli stessi filtri della pagina. */
  @Get("pins")
  async pins(@Query() query: SearchQuery) {
    // Con l'inquadratura: solo i puntini dentro, anche oltre i 100 km dalla città (docs/changelog/2026-12-18-mappa-allargata.md).
    const bounds = parseBounds(query);
    return this.professionalsService.pins(await this.searchParams(query), parseResultFilters((name) => query[name]), new Date(), bounds ?? undefined);
  }

  /**
   * La pagina dei risultati chiede di contare la ricerca una volta sola
   * (`track=1`, docs/CHANGELOG.md §281): serve a mettere prima i lavori più
   * cercati e ai numeri dell'area admin (§370), con le ricerche senza
   * nessuno vicino. Un errore qui non deve mai rompere la ricerca.
   */
  private recordSearch(query: SearchQuery, empty: boolean, count: number): void {
    const { category, city, q } = query;
    const cityName = typeof city === "string" ? city : undefined;
    const record =
      typeof category === "string" && category
        ? this.categoriesService.recordSearch(category, cityName, empty)
        : this.categoriesService.recordFreeSearch(cityName, typeof q === "string" && q.trim() !== "", empty);
    void record.catch(() => undefined);
    // Una parola che non trova né un lavoro né un professionista (es.
    // "antennista", §372): dice quale lavoro manca sul sito.
    if (!category && typeof q === "string" && q.trim() && count === 0) {
      void this.siteCounts.recordUnknownJobSearch(q).catch(() => undefined);
    }
    // Prestazioni più cercate (§384): solo il nome preso dal nostro elenco.
    // Solo la parola scritta (`q`), mai `service`: le pillole "Lavori più
    // cercati" della home aprono `?servizio=` e non devono contarsi, o i
    // primi resterebbero primi solo perché stanno in alto
    // (docs/changelog/2026-11-07-lavori-piu-cercati-home.md).
    if (typeof q === "string" && q.trim()) {
      void this.siteCounts.recordServiceSearch(q, typeof category === "string" ? category : undefined).catch(() => undefined);
    }
  }

  // Pubblico (nessun guard, sola lettura di dati aggregati non sensibili):
  // alimenta il micro-tool "Quanto costa in media" in homepage. Prima di
  // ":id" nell'ordine delle rotte — altrimenti Nest la interpreterebbe come
  // un id di professionista.
  @Get("services/price-index")
  getServicePriceIndex() {
    return this.summaryCache.priceIndex.get("tutti", () => this.professionalsService.getServicePriceIndex());
  }

  // Pubblico allo stesso modo (nessun dato sensibile, solo lingua+conteggio
  // aggregato): alimenta l'elenco lingue selezionabile in /dashboard/profilo
  // (richiesta esplicita dell'utente, "in ordine delle più inserite già").
  // Pubblico, come il price-index: prezzi aggregati della pagina "Quanto
  // costa" (docs/CHANGELOG.md §296), mai sotto le soglie. Prima di ":id".
  @Get("prices/:category")
  getCategoryPriceStats(@Param("category") category: string, @Query("city") city?: string) {
    const place = city?.trim() || undefined;
    return this.summaryCache.prices.get(`${category}|${(place ?? "").toLowerCase()}`, () => this.professionalsService.getCategoryPriceStats(category, place));
  }

  // Pubblico, solo nomi di comuni: suggerimenti del campo "Città" (docs/CHANGELOG.md §383).
  @Get("city-hints")
  getCityHints(@Query("category") category?: string) {
    return this.professionalsService.getCityHints(typeof category === "string" && isProfessionalCategorySlug(category) ? category : undefined);
  }

  // Pubblico, solo numeri: professionisti visibili per categoria, per
  // ordinare la scelta dei lavori (docs/changelog/2026-11-02-categorie-telefono.md).
  @Get("category-counts")
  @Header("Cache-Control", SUMMARY_BROWSER_CACHE_CONTROL)
  getCategoryProfessionalCounts(@Query("city") city?: string) {
    const place = typeof city === "string" ? city.slice(0, 100) : undefined;
    return this.summaryCache.counts.get((place ?? "").trim().toLowerCase(), () => this.professionalsService.getCategoryProfessionalCounts(place));
  }

  // Pubblico: "Nuovi profili" della home, pochi e con i soli dati della
  // scheda (docs/changelog/2026-11-16-traffico-elevato.md). Prima di ":id".
  @Get("newest")
  getNewest(@Query("limit") limit?: string) {
    const parsed = Number.parseInt(limit ?? "", 10);
    return this.professionalsService.newest(Number.isFinite(parsed) ? parsed : 21);
  }

  // Pubblico: elenco leggero per la sitemap (id, nome, città, mestieri,
  // ultima modifica), gli stessi dati che si vedono già nelle pagine.
  @Get("directory")
  getDirectory() {
    return this.professionalsService.directory();
  }

  @Get("languages/popular")
  getLanguagePopularity() {
    return this.summaryCache.languages.get("tutti", () => this.professionalsService.getLanguagePopularity());
  }

  @UseGuards(JwtAuthGuard)
  @Get("me")
  getMyProfile(@Req() req: AuthenticatedRequest) {
    return this.professionalsService.getMyProfile(req.user.userId);
  }

  /** Anteprima del proprio profilo come lo vedono i clienti (docs/CHANGELOG.md §252). */
  @UseGuards(JwtAuthGuard)
  @Get("me/preview")
  getMyPreview(@Req() req: AuthenticatedRequest) {
    return this.professionalsService.getMyPreview(req.user.userId);
  }

  @UseGuards(JwtAuthGuard, VerifiedEmailGuard)
  @Put("me")
  upsertMyProfile(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe(professionalProfileSelfSchema), OwnMediaUrlsPipe) body: ProfessionalProfileSelfInput,
  ) {
    return this.professionalsService.upsertMyProfile(req.user.userId, body);
  }

  /** Raggio di ingaggio (standard 1-50 km, urgente 1-25 km): salvato a parte dal resto del profilo, vedi EngagementRadiusMap. */
  @UseGuards(JwtAuthGuard)
  @Patch("me/engagement-radius")
  updateEngagementRadius(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe(updateEngagementRadiusSchema)) body: UpdateEngagementRadiusInput,
  ) {
    return this.professionalsService.updateEngagementRadius(req.user.userId, body);
  }

  /** "Metti in pausa" fino a un giorno o "Riprendi ora" (collaudo C-16). */
  @UseGuards(JwtAuthGuard)
  @Put("me/away")
  setAway(@Req() req: AuthenticatedRequest, @Body(new ZodValidationPipe(setAwaySchema)) body: SetAwayInput) {
    return this.professionalsService.setAway(req.user.userId, body);
  }

  @UseGuards(JwtAuthGuard)
  @UseFilters(MulterExceptionFilter)
  @Post("me/image")
  @UseInterceptors(
    FileInterceptor("image", {
      limits: { fileSize: MAX_IMAGE_SIZE_BYTES },
      fileFilter: (_req, file, callback) => {
        if (!file.mimetype.startsWith("image/")) {
          callback(new BadRequestException("Il file caricato deve essere un'immagine."), false);
          return;
        }
        callback(null, true);
      },
    }),
  )
  async uploadMyImage(@Req() req: AuthenticatedRequest, @UploadedFile() file?: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException("Nessuna immagine caricata.");
    }
    const imageUrl = await this.cloudinaryService.uploadImage(file, "professionisti", req.user.userId);
    await this.professionalsService.updateMyImage(req.user.userId, imageUrl);
    return { imageUrl };
  }

  /**
   * Copertina del profilo pubblico (docs/changelog/2026-11-13-copertina-profilo.md):
   * arriva già ritagliata 2:1 dal browser. Prima di pubblicarla l'IA controlla
   * che non ci siano contatti (telefono, email, sito, social, QR code): i
   * contatti restano nascosti fino all'accettazione (CLAUDE.md §5 punto 9).
   * Limite stretto perché ogni controllo è una chiamata a pagamento.
   */
  @Throttle({ default: { limit: 10, ttl: 3_600_000 } })
  @UseGuards(JwtAuthGuard)
  @UseFilters(MulterExceptionFilter)
  @Post("me/cover")
  @UseInterceptors(FileInterceptor("image", { limits: { fileSize: MAX_IMAGE_SIZE_BYTES, files: 1 } }))
  async uploadMyCover(@Req() req: AuthenticatedRequest, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException("Nessuna immagine caricata.");
    const mediaType = photoMediaType(file.buffer);
    if (!mediaType) throw new BadRequestException("La copertina deve essere un'immagine JPEG, PNG o WebP.");
    await this.professionalsService.assertHasProfile(req.user.userId);
    const verdict = await this.coverCheck.check(file.buffer, mediaType);
    if (verdict !== "ok") throw new BadRequestException(coverRejectedMessage(verdict, await this.professionalsService.isCareProfessional(req.user.userId)));
    const coverImageUrl = await this.cloudinaryService.uploadImage(file, "professionisti-copertine", req.user.userId, { width: COVER_WIDTH, height: COVER_HEIGHT, crop: "fill" });
    await this.professionalsService.updateMyCover(req.user.userId, { coverImageUrl, coverPreset: null });
    return { coverImageUrl, coverPreset: null };
  }

  /** Copertina pronta per mestiere, oppure nessuna copertina (preset null). Toglie sempre la foto caricata. */
  @UseGuards(JwtAuthGuard)
  @Put("me/cover")
  async setMyCoverPreset(@Req() req: AuthenticatedRequest, @Body(new ZodValidationPipe(setCoverPresetSchema)) body: SetCoverPresetInput) {
    await this.professionalsService.assertHasProfile(req.user.userId);
    await this.professionalsService.updateMyCover(req.user.userId, { coverImageUrl: null, coverPreset: body.preset });
    return { coverImageUrl: null, coverPreset: body.preset };
  }

  // Una chiamata per foto/video (fino a 10, vedi professionalProfileSchema.portfolioUrls
  // e la UI in /dashboard/profilo): stesso pattern di "me/image" e di
  // GuidedRequestsController "photos" — ogni elemento ha il proprio stato di
  // caricamento/errore in UI, l'URL viene incluso nell'array solo al
  // salvataggio vero e proprio del profilo (PUT /professionals/me), non
  // persistito subito da questo endpoint. Accetta anche video (richiesta
  // esplicita dell'utente), limite di quantità invariato a 10 (già più
  // permissivo dei 5 delle altre gallerie, nessun motivo di ridurlo).
  @UseGuards(JwtAuthGuard)
  @UseFilters(MulterExceptionFilter)
  @Post("me/portfolio-photos")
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
  async uploadPortfolioPhoto(@Req() req: AuthenticatedRequest, @UploadedFile() file?: Express.Multer.File, @Query("cura") careParam?: string) {
    if (!file) {
      throw new BadRequestException("Nessuna immagine o video caricato.");
    }
    // Babysitter e Dogsitter: niente bambini nei Lavori fatti, e quindi
    // niente video, che l'IA non guarda (proposta 7, docs/changelog/2026-12-17-mestieri-di-cura-bacheca-foto.md).
    // Vale con i mestieri salvati o con quelli scelti adesso nel modulo (`?cura=1`).
    const care = careParam === "1" || (await this.professionalsService.isCareProfessional(req.user.userId));
    if (care) {
      // Solo dentro la cartella dei caricamenti temporanei (come cloudinary.service.ts).
      const tempPath = temporaryUploadPath(file.path);
      const image = tempPath ? await readFile(tempPath) : file.buffer;
      const mediaType = photoMediaType(image);
      const verdict = mediaType ? await this.coverCheck.check(image, mediaType, CARE_PORTFOLIO_CHECK_INSTRUCTIONS) : null;
      if (verdict !== "ok") {
        // Il file scartato non resta sul disco temporaneo.
        await removeTemporaryFile(file);
        throw new BadRequestException(verdict === null ? CARE_PORTFOLIO_PHOTO_ONLY : carePortfolioRejectedMessage(verdict));
      }
    }
    const imageUrl = await this.cloudinaryService.uploadMedia(file, "professionisti-portfolio", req.user.userId);
    // Già guardata: sul profilo pubblico si vede subito, senza un secondo controllo.
    if (care) await this.carePortfolioCheck?.markChecked(req.user.userId, imageUrl);
    return { imageUrl };
  }

  /** Numeri della Home "Oggi": risposta, recensioni, visite rispetto alla zona (docs/CHANGELOG.md §147). */
  @UseGuards(JwtAuthGuard)
  @Get("me/insights")
  getMyInsights(@Req() req: AuthenticatedRequest) {
    return this.professionalsService.getMyInsights(req.user.userId);
  }

  /** "Il tuo link": link personale, QR e quanti clienti sono arrivati da lì (docs/changelog/2026-11-08-canale-del-professionista.md). */
  @UseGuards(JwtAuthGuard)
  @Get("me/personal-link")
  getMyPersonalLink(@Req() req: AuthenticatedRequest) {
    return this.personalLink.getMine(req.user.userId);
  }

  /** Dal codice di `/p/<codice>` al profilo. Pubblico, limitato per non farsi provare tutti i codici. */
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get("link/:code")
  resolvePersonalLink(@Param("code") code: string) {
    return this.personalLink.resolve(code);
  }

  /** Chi ha mandato un invito "Porta un collega" o di un partner (docs/changelog/2026-11-09-passaparola.md). */
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get("invite/:code")
  resolveInvite(@Param("code") code: string) {
    return this.personalLink.resolveInvite(code);
  }

  /** `?recenti=1`: senza lo storico, che si carica a pezzi qui sotto (docs/changelog/2026-11-30-storico-a-pezzi.md). */
  @UseGuards(JwtAuthGuard)
  @Get("me/leads")
  getMyLeads(@Req() req: AuthenticatedRequest, @Query("recenti") recent?: string) {
    return this.professionalsService.getMyLeads(req.user.userId, { recent: recent === "1" });
  }

  /** Storico di Richieste e lavori, a pezzi dal più recente; `quanti=0` dà solo il numero. */
  @UseGuards(JwtAuthGuard)
  @Get("me/leads/storico")
  getMyLeadHistory(
    @Req() req: AuthenticatedRequest,
    @Query("prima") before?: string,
    @Query("quanti") take?: string,
    @Query("richiesta") guidedRequestId?: string,
  ) {
    const parsed = take === undefined ? undefined : Number.parseInt(take, 10);
    return this.professionalsService.getMyLeadHistory(req.user.userId, {
      before: before ?? null,
      take: parsed === undefined || Number.isNaN(parsed) ? undefined : parsed,
      guidedRequestId: guidedRequestId && /^[0-9a-f-]{36}$/i.test(guidedRequestId) ? guidedRequestId : null,
    });
  }

  /** Il professionista rifiuta una richiesta ricevuta, con una nota facoltativa per il cliente. */
  @UseGuards(JwtAuthGuard)
  @Patch("me/leads/:id/decline")
  declineLead(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body(new ZodValidationPipe(declineLeadSchema)) body: DeclineLeadInput) {
    return this.professionalsService.declineLead(req.user.userId, id, body);
  }

  /**
   * Il professionista elimina dalla propria lista una richiesta il cui
   * account cliente è stato eliminato (richiesta esplicita dell'utente) —
   * rifiutato con 403 su qualunque altro lead, vedi
   * ProfessionalsService.deleteLead.
   */
  @UseGuards(JwtAuthGuard)
  @Delete("me/leads/:id")
  deleteLead(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    return this.professionalsService.deleteLead(req.user.userId, id);
  }

  /** Nota privata del professionista su una richiesta ricevuta, mai vista dal cliente (`/dashboard/richieste`). */
  @UseGuards(JwtAuthGuard)
  @Patch("me/leads/:id/note")
  updateLeadNote(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateLeadNoteSchema)) body: UpdateLeadNoteInput,
  ) {
    return this.professionalsService.updateLeadNote(req.user.userId, id, body.note);
  }

  @UseGuards(JwtAuthGuard)
  @Get("me/bookings")
  getMyBookings(@Req() req: AuthenticatedRequest) {
    return this.professionalsService.getMyBookings(req.user.userId);
  }

  @UseGuards(JwtAuthGuard)
  @Get("me/available-slots")
  getMyAvailableSlots(@Req() req: AuthenticatedRequest) {
    return this.professionalsService.getMyAvailableSlots(req.user.userId);
  }

  @UseGuards(JwtAuthGuard)
  @Get("me/availability")
  getMyAvailability(@Req() req: AuthenticatedRequest) {
    return this.professionalsService.getMyAvailability(req.user.userId);
  }

  @UseGuards(JwtAuthGuard)
  @Put("me/availability")
  upsertMyAvailability(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe(professionalAvailabilitySchema)) body: ProfessionalAvailabilityInput,
  ) {
    return this.professionalsService.upsertMyAvailability(req.user.userId, body.slots);
  }

  @UseGuards(JwtAuthGuard)
  @Post("me/availability/exceptions")
  addAvailabilityException(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe(availabilityExceptionSchema)) body: AvailabilityExceptionInput,
  ) {
    return this.professionalsService.addAvailabilityException(req.user.userId, body.date);
  }

  @UseGuards(JwtAuthGuard)
  @Delete("me/availability/exceptions/:date")
  removeAvailabilityException(@Req() req: AuthenticatedRequest, @Param("date") date: string) {
    return this.professionalsService.removeAvailabilityException(req.user.userId, date);
  }

  @Get(":id")
  getById(@Param("id") id: string) {
    return this.professionalsService.getById(id);
  }

  /**
   * Una visita al profilo pubblico (docs/CHANGELOG.md §147). Pubblica: il
   * token, se c'è, serve solo a non contare il proprietario che guarda il
   * proprio profilo. Limitata per non farsi gonfiare i numeri.
   */
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post(":id/views")
  async recordView(
    @Param("id") id: string,
    @Body() body: unknown,
    @Headers("authorization") authorization?: string,
    @Headers("user-agent") userAgent?: string,
  ) {
    if (isBotUserAgent(userAgent)) return { ok: true };
    let viewerUserId: string | null = null;
    if (authorization?.startsWith("Bearer ")) {
      try {
        viewerUserId = this.jwtService.verify<{ sub: string }>(authorization.slice(7)).sub;
      } catch {
        viewerUserId = null;
      }
    }
    // Visita arrivata dal link personale /p/<codice> (docs/changelog/2026-11-09-passaparola.md).
    const fromLink = typeof body === "object" && body !== null && (body as { fromLink?: unknown }).fromLink === true;
    await this.professionalsService.recordProfileView(id, viewerUserId, fromLink);
    return { ok: true };
  }

  @Get(":id/agenda")
  getAgenda(@Param("id") id: string) {
    return this.professionalsService.getPublicAgenda(id);
  }

  // Fissa un appuntamento come l'accettazione di un preventivo: stessa email confermata.
  @UseGuards(JwtAuthGuard, VerifiedEmailGuard)
  @Post(":id/agenda/book")
  bookAgendaSlot(
    @Req() req: AuthenticatedRequest,
    @Param("id") id: string,
    @Body(new ZodValidationPipe(bookAgendaSlotSchema)) body: BookAgendaSlotInput,
  ) {
    return this.professionalsService.bookAgendaSlot(req.user.userId, id, body);
  }
}
