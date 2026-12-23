import { SubscriptionsService } from "../subscriptions/subscriptions.service";
import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, Logger, NotFoundException, Optional } from "@nestjs/common";
import { ReviewPhotoCheckService } from "../reviews/review-photo-check";
import { CarePortfolioCheckService, pendingPortfolioUrls, publicPortfolio } from "./care-portfolio-check.service";
import { Prisma, type PrismaClient } from "@professionisti/database";
import {
  quotePaymentOffer,
  notificationChannelEnabled,
  resolveNotificationPreferences,
  wallClockNow,
  looksLikeCompanyName,
  profileTextContactMessage,
  publicProfessionalKindOf,
  noWithdrawalReason,
  publicTraderStatusOf,
  completedJobsByTrade,
  findComuneByName,
  type Comune,
  italianComuni,
  PROFILE_DECLARATION_VERSION,
  PUBLIC_AGENDA_DAYS,
  searchAgendaCompleteUntil,
  trimSearchAgenda,
  FILTER_AGENDA_DAYS,
  SEARCH_AGENDA_COMPLETE_DAYS,
  matchesAvailabilityFilters,
  matchesProfileFilters,
  resultsFacts,
  emptyResultsPage,
  type ResultsFacts,
  type ProfessionalPin,
  type ProfessionalSearchPage,
  type ResultFilters,
  type ResultsBounds,
  SEARCH_FALLBACK_MAX_KM,
  SEARCH_RADIUS_KM,
  type AvailabilitySlotInput,
  weekTemplateDatesKept,
  agendaWeekTemplateSchema,
  type BookAgendaSlotInput,
  type DeclineLeadInput,
  type ServicePriceIndexEntry,
  type MyAvailability,
  type MyProfessionalProfile,
  type MyProfilePreview,
  type ProfessionalAgenda,
  type ProfessionalAgendaDay,
  type ProfessionalAvailabilityPreviewDay,
  type ProfessionalAvailableSlot,
  type ProfessionalBooking,
  depositKeptOnLateCancel,
  type ProfessionalDetail,
  type ProfessionalInsights,
  type ProfessionalLead,
  type ProfessionalLeadHistoryPage,
  ownClientRequest,
  leadAudience,
  type ProfessionalSearchResult,
  type ProfessionalNewestResult,
  type ProfessionalDirectoryEntry,
  type ProfessionalServiceItem,
  type ServicePriceUnit,
  type ProfessionalCategorySlug,
  type ProfessionalProfileSelfInput,
  type UpdateEngagementRadiusInput,
  type SetAwayInput,
  MAX_AWAY_DAYS,
  toJobIssueSummary,
  jobIssueAssisted,
  toJobPaymentSummary,
  professionalRestrictions,
  jobPaidOnline,
  PROFESSIONAL_JOB_PROBLEM_REPORT_PREFIX,
  wallClockToday,
  slotStillOffered,
  isProfessionalCategorySlug,
  serviceCategoryOf,
  validSubTags,
  validInstallerQualifications,
  isCareCategory,
  qualificationsAllowedFor,
  clientPhoneConfirmed,
  validFgasNumber,
  validWasteRegisterNumber,
  allowedMovingServices,
  isMovingService,
  MOVING_CATEGORY,
  type CategoryPriceStats,
  DEFAULT_CANCELLATION_NOTICE_HOURS,
  OUT_OF_SERVICE_KEYWORDS,
  missingTradeKeywords,
  nameSearchWords,
  type ProblemOutOfService,
  serviceMatchingProblem,
  isRecurringFrequency,
  CHAT_REPLY_MIN_SAMPLES,
  chatReplyMinutes,
  median,
  type ChatTurnEvent,
  publicPosition,
  publicOfficeAddress,
  lastUpdateOf,
  requestOpenUntil,
  reviewScore,
  REVIEW_SCORE_PRIOR_COUNT,
  REVIEW_SCORE_PRIOR_STARS,
  careMeetingMode,
  sameBusinessName,
} from "@professionisti/shared";
import { COUNTED_USER, countingFrom, daySinceLaunch, sinceLaunch } from "../site-counts/counted";
import { recurringVisitInfo } from "../bookings/recurring-jobs.service";
import { searchableProfileConditions, searchableProfileWhere } from "./searchable-profiles";
import { calculateDistanceKm } from "../common/geo.util";
import { requestMatchPoint, workAreaMatch } from "../common/work-area";
import { farRequestsHint, type ClosedLeadDistance, type FarRequestsHint } from "./far-requests-hint";
import { ENTITY_TYPE_HISTORY_SELECT, jobDoneAt, workedAsPrivateAt } from "../professional-fiscal/entity-history";
import { PRISMA } from "../prisma/prisma.module";
import { invoiceRequestView } from "../client-invoice-requests/client-invoice-requests.service";
import { COURTESY_DOCUMENT_FIELDS, courtesyDocumentSummary } from "../accounting/courtesy-documents";
import { lastConversationEvents } from "../timeline/last-update";
import { clauseApprovalNeeded } from "../clause-approval/clause-approval-needed";
import { identityVerificationNeeded, identityVerificationRequired } from "../identity-verification/identity-provider-env";
import { onlinePaymentsEnabled } from "../job-payments/online-payments-enabled";
import { PUBLIC_VISIBILITY_SELECT, publicVisibilityMissing, publicVisibilityWhere, publicVerified, stripeVerified } from "../professional-fiscal/public-visibility";
import { quoteResendWindow } from "../quotes/quote-resend";
import { NOT_ACCEPTING_REQUESTS, NOT_BOOKABLE_ONLINE } from "../subscriptions/subscription-rules";
import { GeocodingService } from "../geocoding/geocoding.service";
import { CityAreaService, cleanCityAreaName } from "../geocoding/city-area.service";
import { coveredComuni, searchAreaBox, selectSearchArea } from "./search-area";
import { acceptedQuoteStats, declaredServiceStats, quoteMidpointEurCents } from "./category-prices";
import { buildServicePriceIndex } from "./service-price-index";
import { type ServiceCanonicalizer, serviceGroupKey } from "./service-group-key";
import { ServiceNamesService } from "../problem-match/service-names.service";
import { slotAppliesOnDate, slotCapacity } from "../common/availability.util";
import { AgendaService } from "../agenda/agenda.service";
import { countBookingsInSlot, loadCommitments, lockProfessionalAgenda, type Commitment } from "../agenda/commitments";
import { countCompletedThisMonth } from "../common/completed-jobs.util";
import { profileCategories } from "../common/profile-categories.util";
import { emptyReviewStats, loadReviewStats } from "./review-stats";

/**
 * Schede al massimo in una risposta della ricerca, le prime nell'ordine
 * (boost, stelle, recensioni, distanza). Con un comune il raggio basta quasi
 * sempre a restare sotto; serve per "tutta Italia" quando i professionisti
 * saranno migliaia (docs/changelog/2026-11-16-traffico-elevato.md).
 */
export const SEARCH_MAX_RESULTS = 100;
/** Massimo di "Nuovi profili" chiesti in una volta. */
const NEWEST_MAX = 30;

/**
 * Lo stesso conto di reviewScore (packages/shared/src/reviewScore.ts) nel
 * database, con le stesse operazioni nello stesso ordine: le pagine ordinate
 * qui e quelle ordinate nel codice danno lo stesso elenco.
 */
const REVIEW_SCORE_SQL = Prisma.sql`((${REVIEW_SCORE_PRIOR_COUNT}::float8 * ${REVIEW_SCORE_PRIOR_STARS}::float8 + COALESCE(p."reviewRating", 0) * p."reviewCount") / (${REVIEW_SCORE_PRIOR_COUNT}::float8 + p."reviewCount"))`;
import { computeIsNewProfile } from "../common/new-profile.util";
import { lastVisibleChange } from "./last-visible-change";
import { NotificationsService } from "../notifications/notifications.service";
import { GuidedRequestsService } from "../guided-requests/guided-requests.service";
import { toMyState } from "../guided-requests/guided-request-user-state.service";
import { ProfessionalMetricsService } from "../professional-metrics/professional-metrics.service";
import { TimelineService } from "../timeline/timeline.service";
import { ProfessionalVerificationService } from "../professional-verification/professional-verification.service";
import { clientNameForProfessional, publicClientName } from "../common/client-name.util";
import { cancellationNoticeFor } from "../bookings/one-job-per-request";
import { bookingDateChange } from "../quotes/booked-date-change";
import { serializeExtraItem, serializeJobStage } from "../bookings/extra-items";

/** Coordinate dentro l'inquadratura della mappa (0,0 = comune non ancora trovato, mai sulla mappa). */
function withinBounds(pro: { latitude: number; longitude: number }, bounds: ResultsBounds): boolean {
  if (pro.latitude === 0 && pro.longitude === 0) return false;
  return pro.latitude <= bounds.north && pro.latitude >= bounds.south && pro.longitude <= bounds.east && pro.longitude >= bounds.west;
}

/**
 * Quello che serve a ordinare, filtrare, riassumere e disegnare i puntini:
 * si legge per tutti i trovati. La scheda intera (descrizione, prezzi,
 * indirizzo) si legge solo per quelli mostrati (searchDetails,
 * docs/changelog/2026-11-16-ricerca-leggera.md).
 */
const SEARCH_ROW_SELECT = {
  id: true,
  businessName: true,
  city: true,
  latitude: true,
  longitude: true,
  publicOffice: true,
  imageUrl: true,
  verified: true,
  isDemo: true,
  identityExpiredAt: true,
  demotedUntil: true,
  requestsBlockedUntil: true,
  remoteAvailable: true,
  spokenLanguages: true,
  hasLiabilityInsurance: true,
  subTags: true,
  categoryOrder: true,
  reviewCount: true,
  reviewRating: true,
  category: { select: { slug: true, label: true } },
  extraCategories: { select: { slug: true, label: true } },
  visibilityBoosts: { where: { status: "ACTIVE" }, select: { id: true } },
  services: { select: { id: true, name: true, categorySlug: true } },
  fiscalProfile: { select: { stripePayoutsEnabled: true } },
} satisfies Prisma.ProfessionalProfileSelect;

/** Scheda intera, letta solo per le schede mostrate. */
const SEARCH_DETAIL_INCLUDE = {
  category: true,
  extraCategories: true,
  visibilityBoosts: { where: { status: "ACTIVE" } },
  services: true,
  fiscalProfile: { select: { stripePayoutsEnabled: true, entityType: true } },
} satisfies Prisma.ProfessionalProfileInclude;

/** Un trovato nella ricerca, in forma leggera (SEARCH_ROW_SELECT). */
export type SearchRow = Pick<
  ProfessionalSearchResult,
  | "id"
  | "businessName"
  | "categorySlug"
  | "categoryLabel"
  | "categories"
  | "city"
  | "latitude"
  | "longitude"
  | "imageUrl"
  | "verified"
  | "stripeVerified"
  | "rating"
  | "reviewCount"
  | "boosted"
  | "remoteAvailable"
  | "subTags"
  | "spokenLanguages"
  | "hasLiabilityInsurance"
  | "availabilityFrom"
  | "matchedServiceId"
  | "distanceKm"
> & { services: { id: string; name: string }[] };

type SearchRowProfile = Prisma.ProfessionalProfileGetPayload<{ select: typeof SEARCH_ROW_SELECT }>;

/** Una riga leggera dai campi di SEARCH_ROW_SELECT. Stelle e recensioni salvate nel profilo (docs/changelog/2026-11-16-stelle-nel-profilo.md). */
function toSearchRow(
  profile: SearchRowProfile,
  context: {
    category: string | undefined;
    today: string;
    distanceById: Map<string, number> | null;
    serviceKey?: string;
    canonicalize?: ServiceCanonicalizer | null;
    problem?: string;
    problemServiceKey?: string;
  },
): SearchRow {
  const { category, serviceKey, canonicalize, problem, problemServiceKey, distanceById } = context;
  const categories = profileCategories(profile);
  // Cercando "idraulico" la card mostra Idraulico anche se è una
  // categoria aggiuntiva del professionista.
  const shownCategory = categories.find((item) => item.slug === category) ?? categories[0]!;
  const services = servicesFirstFor(profile.services, category, categories.map((item) => item.slug)).map(({ id, name }) => ({ id, name }));
  return {
    id: profile.id,
    businessName: profile.businessName,
    categorySlug: shownCategory.slug,
    categoryLabel: shownCategory.label,
    categories,
    city: profile.city,
    ...publicPosition(profile),
    imageUrl: profile.imageUrl,
    verified: publicVerified(profile),
    stripeVerified: stripeVerified(profile.fiscalProfile),
    // Recensioni dei clienti pubbliche subito (docs/CHANGELOG.md §215).
    rating: profile.reviewCount > 0 ? profile.reviewRating : null,
    reviewCount: profile.reviewCount,
    boosted: profile.visibilityBoosts.length > 0,
    remoteAvailable: profile.remoteAvailable,
    subTags: profile.subTags,
    spokenLanguages: profile.spokenLanguages,
    hasLiabilityInsurance: profile.hasLiabilityInsurance,
    availabilityFrom: context.today,
    services,
    ...(serviceKey && canonicalize
      ? matchedServiceField(services, serviceKey, canonicalize)
      : problem
        ? problemServiceField(services, problem, problemServiceKey && canonicalize ? { key: problemServiceKey, canonicalize } : null)
        : {}),
    ...(distanceById?.has(profile.id) ? { distanceKm: roundedKm(distanceById.get(profile.id)!) } : {}),
  };
}

/** Distanza mostrata e usata nell'ordine: un decimale. */
function roundedKm(km: number): number {
  return Math.round(km * 10) / 10;
}

/**
 * Il comune cercato, con il punto del quartiere al posto del centro quando
 * c'è (docs/changelog/2026-12-09-ricerca-migliorie.md).
 */
function searchOrigin(params: { city?: string; point?: { lat: number; lon: number } }): Comune | undefined {
  const comune = params.city ? findComuneByName(params.city) : undefined;
  return comune && params.point ? { ...comune, lat: params.point.lat, lon: params.point.lon } : comune;
}

export type ProfessionalSearchParams = {
  category?: string;
  city?: string;
  /**
   * Punto del quartiere scritto nel campo città, già salvato e dentro il
   * comune (`PlaceLookupService.savedPoint`): lista e puntini misurano da qui
   * invece che dal centro del comune (docs/changelog/2026-12-09-ricerca-migliorie.md).
   */
  point?: { lat: number; lon: number };
  q?: string;
  remote?: boolean;
  /**
   * Nome di una prestazione (voce di "Quanto costa in media", docs/CHANGELOG.md
   * §398): solo i professionisti che l'hanno inserita, stesso raggruppamento
   * del price-index (maiuscole e spazi ai lati non contano).
   */
  service?: string;
  /** Esclude i profili demo del seed (isDemo) — usato dalla homepage per non mostrare vetrine finte come reali. */
  excludeDemo?: boolean;
  /**
   * Dalla descrizione del problema (docs/CHANGELOG.md §392): ordine per voto,
   * recensioni e distanza, senza il boost a pagamento (decisione di Luca).
   */
  merit?: boolean;
  /** Lavoro fuori dalle categorie: chi lo dichiara nelle prestazioni, nei patentini o nella descrizione. */
  offers?: ProblemOutOfService;
  /**
   * Mestiere che il sito non ha, proposto dall'IA: chi lo dichiara, come per
   * `offers` (docs/changelog/2026-11-11-mestieri-che-mancano.md).
   */
  offersTrade?: string;
  /**
   * Descrizione del problema (docs/changelog/2026-11-03-preventivo-descrizione-per-prima.md):
   * prima chi ha tra le prestazioni proprio quel lavoro, in evidenza nella scheda.
   */
  problem?: string;
  /**
   * Prestazione del catalogo scelta dall'intelligenza artificiale per quel
   * problema (docs/changelog/2026-11-06-ia-conosce-i-servizi.md): vale come
   * le parole uguali, contando le unioni fatte in Admin.
   */
  problemService?: string;
};

// Giorni della griglia mostrata in card: colonne giorno consecutive (un
// giorno vuoto resta in griglia con "-", riferimento miodottore.it), tutti
// i PUBLIC_AGENDA_DAYS giorni restituiti in un colpo solo: la UI pagina in
// finestre da 4 colonne con le frecce sui dati già scaricati, e cerca lì
// stessa il primo orario libero per "Mostra orari disponibili" (richiesta
// esplicita dell'utente: frecce per almeno due mesi, docs/CHANGELOG.md §206).

/** Le prestazioni del mestiere cercato prima delle altre, senza cambiare l'ordine dentro i due gruppi. */
export function servicesFirstFor<T extends { name: string; categorySlug?: string | null }>(
  services: T[],
  searchedCategory: string | undefined,
  categorySlugs: ProfessionalCategorySlug[],
): T[] {
  if (!searchedCategory || categorySlugs.length < 2) return services;
  const ofSearched = (service: T) => serviceCategoryOf(service, categorySlugs) === searchedCategory;
  return [...services.filter(ofSearched), ...services.filter((service) => !ofSearched(service))];
}

function mapServices(
  services: { id: string; name: string; priceMinEurCents: number | null; priceMaxEurCents: number | null; priceUnit: ServicePriceUnit; categorySlug?: string | null }[],
): ProfessionalServiceItem[] {
  return services.map((service) => ({
    id: service.id,
    name: service.name,
    priceMinEurCents: service.priceMinEurCents,
    priceMaxEurCents: service.priceMaxEurCents,
    priceUnit: service.priceUnit,
    categorySlug: service.categorySlug ?? null,
  }));
}

/** La prestazione che corrisponde alla voce cercata, da evidenziare nella scheda (§398). */
function matchedServiceField(
  services: { id: string; name: string }[],
  serviceKey: string,
  canonicalize: ServiceCanonicalizer,
): { matchedServiceId?: string } {
  const match = services.find((item) => serviceGroupKey(item.name, canonicalize) === serviceKey);
  return match ? { matchedServiceId: match.id } : {};
}

/**
 * La prestazione che corrisponde alla descrizione del problema, se c'è: prima
 * quella scelta dall'intelligenza artificiale dal catalogo, poi le parole uguali.
 */
export function problemServiceField(
  services: { id: string; name: string }[],
  problem: string,
  chosen: { key: string; canonicalize: ServiceCanonicalizer } | null,
): { matchedServiceId?: string } {
  const fromAi = chosen ? matchedServiceField(services, chosen.key, chosen.canonicalize) : {};
  if (fromAi.matchedServiceId) return fromAi;
  const match = serviceMatchingProblem(services, problem);
  return match ? { matchedServiceId: match.id } : {};
}

/** Dati letti per la pagina pubblica del professionista e per la sua anteprima in dashboard. */
/** Campo "Città" (§383): periodo delle più cercate, quante, quanto si tengono in memoria. */
const CITY_HINTS_WINDOW_DAYS = 90;
/** Fin dove guarda indietro "Restringi la zona" in Oggi (farRequestsHint). */
const FAR_REQUESTS_WINDOW_DAYS = 60;
const CITY_HINTS_POPULAR = 6;
const CITY_HINTS_CACHE_MS = 5 * 60 * 1000;

const PROFESSIONAL_DETAIL_INCLUDE = {
  category: true,
  fiscalProfile: { select: { stripePayoutsEnabled: true, fiscalDataCompleteAt: true, entityType: true } },
  extraCategories: true,
  // Nome di chi recensisce e servizio del lavoro, per l'intestazione delle
  // recensioni sul profilo (docs/CHANGELOG.md §349).
  bookings: {
    include: {
      review: true,
      client: { select: { name: true, surname: true } },
      quote: { select: { items: { select: { name: true }, orderBy: { position: "asc" }, take: 1 }, guidedRequest: { select: { city: true, category: { select: { label: true, slug: true } } } } } },
    },
  },
  visibilityBoosts: { where: { status: "ACTIVE" } },
  services: true,
  metrics: true,
  // Account di prova: profilo fuori da Google (collaudo 08/11 E8-04).
  user: { select: { testAccountAt: true } },
} satisfies Prisma.ProfessionalProfileInclude;

/** Quanti "Lavori fatti" mostrare sul profilo: gli ultimi, gli altri restano nelle recensioni. */
const FINISHED_JOBS_SHOWN = 12;

/** Risposte misurate prima di mostrare "Risponde subito" o "Risponde entro…" sul profilo. */
const MIN_RESPONSES_FOR_PUBLIC_TIME = 3;

@Injectable()
export class ProfessionalsService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly geocodingService: GeocodingService,
    private readonly notificationsService: NotificationsService,
    private readonly guidedRequestsService: GuidedRequestsService,
    private readonly professionalMetricsService: ProfessionalMetricsService,
    private readonly timelineService: TimelineService,
    private readonly subscriptionsService: SubscriptionsService,
    private readonly professionalVerificationService: ProfessionalVerificationService,
    private readonly agendaService: AgendaService,
    private readonly serviceNamesService: ServiceNamesService,
    // Foto delle recensioni sul profilo di Babysitter e Dogsitter: solo quelle controllate
    // (docs/changelog/2026-12-17-mestieri-di-cura-bacheca-foto.md). Facoltativo per le prove.
    @Optional() private readonly reviewPhotoCheck?: ReviewPhotoCheckService,
    // Lavori fatti di Babysitter e Dogsitter: in pubblico solo le foto già guardate
    // (docs/changelog/2026-12-17-mestieri-di-cura-migliorie.md). Facoltativo per le prove.
    @Optional() private readonly carePortfolioCheck?: CarePortfolioCheckService,
    // Quartiere sulle schede (docs/changelog/2026-12-20-quartiere-sulle-schede.md). Facoltativo per le prove.
    @Optional() private readonly cityAreaService?: CityAreaService,
  ) {}

  private readonly logger = new Logger(ProfessionalsService.name);

  /**
   * Suggerimenti del campo "Città" (docs/CHANGELOG.md §383): `covered` sono
   * i comuni con almeno un professionista visibile del lavoro scelto entro
   * il raggio della ricerca (prima quelli con più professionisti vicini,
   * senza mai dire quanti), `popular` le città più cercate per quel lavoro
   * negli ultimi 90 giorni, completate con le prime di `covered`. Solo nomi
   * di comuni: nessuna posizione dei professionisti esce dal server.
   */
  async getCityHints(category?: string): Promise<{ popular: string[]; covered: string[] }> {
    const key = category ?? "";
    const cached = this.cityHintsCache.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.value;

    const candidates = await this.prisma.professionalProfile.findMany({
      where: this.publicSearchWhere(category, true),
      select: { latitude: true, longitude: true, engagementRadiusKm: true },
    });
    // I comuni dove lavora almeno uno, con la sua zona di lavoro.
    const covered = coveredComuni(
      italianComuni(),
      candidates.map((p) => ({ latitude: p.latitude, longitude: p.longitude, radiusKm: p.engagementRadiusKm })),
    ).map((comune) => comune.name);

    const since = new Date(Date.now() - CITY_HINTS_WINDOW_DAYS * 24 * 60 * 60 * 1000);
    const categoryRow = category ? await this.prisma.category.findUnique({ where: { slug: category }, select: { id: true } }) : null;
    const [searches, freeSearches, requests] = await Promise.all([
      this.prisma.categorySearchDay.groupBy({
        by: ["city"],
        where: { day: { gte: since }, ...(categoryRow ? { categoryId: categoryRow.id } : {}) },
        _sum: { count: true },
      }),
      category
        ? Promise.resolve([])
        : this.prisma.freeSearchDay.groupBy({ by: ["city"], where: { day: { gte: since } }, _sum: { count: true } }),
      this.prisma.guidedRequest.groupBy({
        by: ["city"],
        where: { createdAt: { gte: since }, ...(categoryRow ? { categoryId: categoryRow.id } : {}) },
        _count: { _all: true },
      }),
    ]);
    const scoreByCity = new Map<string, number>();
    const add = (city: string, score: number) => {
      const comune = findComuneByName(city);
      if (comune && score > 0) scoreByCity.set(comune.name, (scoreByCity.get(comune.name) ?? 0) + score);
    };
    for (const row of searches) add(row.city, row._sum.count ?? 0);
    for (const row of freeSearches) add(row.city, row._sum.count ?? 0);
    // Una richiesta pesa come tre ricerche, come per i lavori più cercati (§280).
    for (const row of requests) add(row.city, row._count._all * 3);
    const popular = [...scoreByCity.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "it")).map(([city]) => city);
    for (const city of covered) {
      if (popular.length >= CITY_HINTS_POPULAR) break;
      if (!popular.includes(city)) popular.push(city);
    }

    const value = { popular: popular.slice(0, CITY_HINTS_POPULAR), covered };
    this.cityHintsCache.set(key, { value, expiresAt: Date.now() + CITY_HINTS_CACHE_MS });
    return value;
  }

  private readonly cityHintsCache = new Map<string, { value: { popular: string[]; covered: string[] }; expiresAt: number }>();

  /** Chi compare nella ricerca pubblica (filtri di CLAUDE.md §5.11), per lavoro e voce di "Quanto costa". */
  private publicSearchWhere(
    category: string | undefined,
    excludeDemo: boolean | undefined,
    serviceProfileIds: string[] | null = null,
  ): Prisma.ProfessionalProfileWhereInput {
    return {
      ...searchableProfileWhere(),
      // Categoria principale o una delle aggiuntive (docs/CHANGELOG.md §217).
      AND: [
        ...searchableProfileConditions(),
        ...(category ? [{ OR: [{ category: { slug: category } }, { extraCategories: { some: { slug: category } } }] }] : []),
        // Visibile solo con i dati fiscali compilati (docs/CHANGELOG.md §241).
        publicVisibilityWhere(),
        ...(serviceProfileIds ? [{ id: { in: serviceProfileIds } }] : []),
      ],
      ...(excludeDemo ? { isDemo: false } : {}),
      // Dal lancio gli account di prova non compaiono nella ricerca, in home
      // e nell'ordine delle categorie; il loro profilo resta aperto dal link
      // (docs/changelog/2026-11-02-categorie-telefono.md). Prima del lancio
      // si vedono, per poter provare le pagine.
      ...(countingFrom() ? { user: COUNTED_USER } : {}),
    };
  }

  async search(params: ProfessionalSearchParams): Promise<ProfessionalSearchResult[]> {
    return (await this.searchWithArea(params)).results;
  }

  /**
   * Come `search`, con `outsideArea`: nessuno dei trovati lavora fino al luogo
   * cercato (zona di lavoro, docs/changelog/2026-12-09-ricerca-migliorie.md),
   * per contare la ricerca tra quelle senza nessuno vicino.
   */
  async searchWithArea(params: ProfessionalSearchParams): Promise<{ results: ProfessionalSearchResult[]; outsideArea: boolean }> {
    // Al massimo SEARCH_MAX_RESULTS schede, i primi nell'ordine, e l'agenda
    // dei prossimi giorni solo per loro: è la parte più pesante della
    // risposta (docs/changelog/2026-11-16-traffico-elevato.md).
    const { rows, outsideArea } = await this.rankedSearchWithArea(params);
    const shown = await this.searchDetails(rows.slice(0, SEARCH_MAX_RESULTS), params.category);
    await this.fillSearchAgenda(shown);
    return { results: shown, outsideArea };
  }

  /**
   * Una pagina di risultati con filtri e ordine calcolati qui
   * (docs/changelog/2026-11-16-pagine-da-20.md, scelta di Luca). Con
   * l'inquadratura della mappa la pagina mostra chi ci sta dentro: prima chi
   * è nella ricerca per luogo, nel suo ordine, poi gli altri visibili nell'ordine
   * della stessa ricerca senza luogo, come faceva il sito.
   */
  async searchPage(
    params: ProfessionalSearchParams,
    options: { page: number; pageSize: number; filters: ResultFilters; bounds?: ResultsBounds; now?: Date },
  ): Promise<ProfessionalSearchPage> {
    const now = options.now ?? new Date();
    // Ricerca per mestiere e luogo con i filtri del profilo (la più frequente,
    // le pagine città): ordine, pagina e riassunto li fa il database
    // (docs/changelog/2026-11-16-stelle-nel-profilo.md). Prestazione o problema
    // cercati (la prestazione in evidenza si trova nel codice), zona della mappa
    // e filtri sull'agenda passano dalla ricerca nel codice.
    if (this.sortsInDatabase(params, options)) return this.searchPageInDatabase(params, options, now);
    const { rows: main, outsideArea } = await this.rankedSearchWithArea(params);
    let candidates = main;
    if (options.bounds) {
      // Con una città, la zona della mappa guarda entro SEARCH_FALLBACK_MAX_KM
      // e, se la mappa è stata allargata, anche più in là dentro l'inquadratura,
      // come i puntini (scelta di Luca del 18/12,
      // docs/changelog/2026-12-18-mappa-allargata.md); ogni scheda ha la sua
      // distanza dalla città (docs/changelog/2026-12-01-mappa-cerca-in-quest-area.md).
      const pool = params.city
        ? ((await this.aroundSearchedCity(params, options.bounds)) ?? (await this.rankedSearch({ ...params, city: undefined })))
        : main;
      const fromMain = new Map(main.map((pro, index) => [pro.id, { pro, index }]));
      const inBounds = (pro: SearchRow) => withinBounds(pro, options.bounds!);
      const seen = new Set<string>();
      candidates = [];
      for (const pro of main) {
        if (!inBounds(pro)) continue;
        candidates.push(pro);
        seen.add(pro.id);
      }
      for (const pro of pool) if (!seen.has(pro.id) && !fromMain.has(pro.id) && inBounds(pro)) candidates.push(pro);
    }
    const filtered = await this.applyResultFilters(candidates, options.filters, now);
    const pageSize = Math.min(Math.max(1, options.pageSize), 50);
    const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
    const page = Math.min(Math.max(1, options.page), pageCount);
    const results = await this.searchDetails(filtered.slice((page - 1) * pageSize, page * pageSize), params.category);
    await this.fillSearchAgenda(results);
    const languages = [...new Set(main.flatMap((pro) => pro.spokenLanguages))].sort((a, b) => a.localeCompare(b, "it"));
    // Nessuno lavora nel comune cercato: l'API ha allargato fino al più vicino (selectSearchArea).
    const distances = main.map((pro) => pro.distanceKm).filter((d): d is number => d !== undefined);
    const nearestOutsideKm = outsideArea && distances.length > 0 ? Math.round(Math.min(...distances)) : null;
    const factsOf = options.filters.subTag ? main.filter((pro) => pro.subTags.includes(options.filters.subTag!)) : main;
    const facts = { ...resultsFacts(factsOf), services: await this.firstServiceNames(factsOf, params.category) };
    return { results, total: filtered.length, page, pageSize, pageCount, languages, nearestOutsideKm, facts };
  }

  /**
   * Tutti i trovati come puntini leggeri per la mappa (scelta di Luca: sulla
   * mappa si vedono tutti, non solo la pagina). Stessi filtri della pagina.
   * Con un comune, tutti quelli entro SEARCH_FALLBACK_MAX_KM (aroundSearchedCity),
   * anche fuori dal raggio della lista.
   */
  async pins(params: ProfessionalSearchParams, filters: ResultFilters, now = new Date(), bounds?: ResultsBounds): Promise<ProfessionalPin[]> {
    // Con un comune: tutti entro SEARCH_FALLBACK_MAX_KM, non tutta Italia
    // (docs/changelog/2026-12-01-mappa-cerca-in-quest-area.md). Con
    // l'inquadratura (mappa allargata oltre i 100 km, scelta di Luca del 18/12,
    // docs/changelog/2026-12-18-mappa-allargata.md) solo quelli dentro, a
    // qualunque distanza.
    const around = await this.aroundSearchedCity(params, bounds);
    const all = around ?? (await this.rankedSearch(params));
    const rows = bounds ? all.filter((pro) => withinBounds(pro, bounds)) : all;
    // Chi è nell'elenco della ricerca per luogo (zona di lavoro, il più
    // vicino): gli altri puntini sono grigi finché non si cerca la loro zona
    // (docs/changelog/2026-12-17-mappa-ed-elenco-allineati.md). Basta la
    // scelta dei trovati di searchScope, senza leggere di nuovo i profili.
    const listIds = around ? ((await this.searchScope(params))?.distanceById ?? null) : null;
    const found = await this.applyResultFilters(rows, filters, now);
    return found
      .filter((pro) => pro.latitude !== 0 || pro.longitude !== 0)
      .map((pro) => {
        const matchedServiceName = pro.matchedServiceId ? pro.services.find((service) => service.id === pro.matchedServiceId)?.name : undefined;
        return {
          id: pro.id,
          businessName: pro.businessName,
          categorySlug: pro.categorySlug,
          categoryLabel: pro.categoryLabel,
          categories: pro.categories,
          city: pro.city,
          // Già la posizione pubblica (toSearchRow).
          latitude: pro.latitude,
          longitude: pro.longitude,
          imageUrl: pro.imageUrl,
          rating: pro.rating,
          reviewCount: pro.reviewCount,
          verified: pro.verified,
          ...(pro.distanceKm !== undefined ? { distanceKm: pro.distanceKm } : {}),
          ...(matchedServiceName ? { matchedServiceName } : {}),
          ...(listIds && !listIds.has(pro.id) ? { outsideList: true as const } : {}),
        };
      });
  }

  /**
   * Chi è entro SEARCH_FALLBACK_MAX_KM dal comune cercato (la distanza più
   * lunga a cui la ricerca per luogo si allarga), con la distanza dalla
   * posizione pubblica: i puntini della mappa e la zona della mappa. Prima
   * erano tutta Italia e cercando a Roma usciva anche Milano
   * (docs/changelog/2026-12-01-mappa-cerca-in-quest-area.md). null = la città
   * non è un comune riconosciuto.
   */
  private async aroundSearchedCity(params: ProfessionalSearchParams, bounds?: ResultsBounds): Promise<SearchRow[] | null> {
    const comune = searchOrigin(params);
    if (!comune) return null;
    const all = await this.rankedSearch({ ...params, city: undefined });
    return all.flatMap((pro) => {
      if (pro.latitude === 0 && pro.longitude === 0) return [];
      const km = calculateDistanceKm(comune.lat, comune.lon, pro.latitude, pro.longitude);
      // Oltre i 100 km solo chi sta nella mappa allargata dal cliente.
      return km <= SEARCH_FALLBACK_MAX_KM || (bounds && withinBounds(pro, bounds)) ? [{ ...pro, distanceKm: roundedKm(km) }] : [];
    });
  }

  /** Filtri del pannello: quelli sull'agenda guardano solo i prossimi giorni, calcolati per tutti insieme. */
  private async applyResultFilters<T extends SearchRow>(list: T[], filters: ResultFilters, now: Date): Promise<T[]> {
    const byProfile = list.filter((pro) => matchesProfileFilters(pro, filters));
    if (!filters.urgent && !filters.availability) return byProfile;
    const previews = await this.buildAvailabilityPreviews(
      byProfile.map((pro) => pro.id),
      { days: FILTER_AGENDA_DAYS },
    );
    return byProfile.filter((pro) => matchesAvailabilityFilters(previews.get(pro.id)?.days ?? [], pro.availabilityFrom, filters, now.getTime()));
  }

  /** Agenda leggera nelle schede (packages/shared/src/searchAgenda.ts). */
  private async fillSearchAgenda(shown: ProfessionalSearchResult[]): Promise<void> {
    const previewsByProfileId = await this.buildAvailabilityPreviews(
      shown.map((result) => result.id),
      { completeDays: SEARCH_AGENDA_COMPLETE_DAYS },
    );
    for (const result of shown) {
      result.availabilityPreview = trimSearchAgenda(previewsByProfileId.get(result.id)?.days ?? [], result.availabilityFrom);
      result.availabilityCompleteUntil = searchAgendaCompleteUntil(result.availabilityFrom);
    }
  }

  /**
   * Chi cercare: condizioni del database, distanze dal comune cercato e
   * chiavi della prestazione o del problema. Comune alla ricerca nel codice
   * (rankedSearch) e a quella ordinata dal database (searchPageInDatabase).
   * null = nessuno da cercare.
   */
  private async searchScope({ category, city, q, remote, service, excludeDemo, offers, offersTrade, problem, problemService, point }: ProfessionalSearchParams) {
    // Sinonimi compresi (docs/changelog/2026-10-28-quanto-costa-sinonimi.md): "perdite" trova chi ha scritto "Riparazione perdita d'acqua".
    const canonicalize = service || (problem && problemService) ? await this.serviceNamesService.canonicalizer() : null;
    const problemServiceKey = problem && problemService && canonicalize ? serviceGroupKey(problemService, canonicalize) : "";
    const serviceKey = service && canonicalize ? serviceGroupKey(service, canonicalize) : "";
    const serviceProfileIds = serviceKey && canonicalize ? await this.profileIdsWithService(serviceKey, canonicalize) : null;
    const publicWhere = this.publicSearchWhere(category, excludeDemo, serviceProfileIds);
    const offerKeywords = offers ? OUT_OF_SERVICE_KEYWORDS[offers] : offersTrade ? missingTradeKeywords(offersTrade) : [];
    // Un mestiere senza una parola da cercare non deve diventare "tutti i professionisti".
    if (!offers && offersTrade && offerKeywords.length === 0) return null;
    const filtersWhere: Prisma.ProfessionalProfileWhereInput = {
      ...publicWhere,
      // Nell'AND: l'OR in cima è già usato da publicSearchWhere.
      ...(offerKeywords.length > 0
        ? {
            AND: [
              ...(Array.isArray(publicWhere.AND) ? publicWhere.AND : []),
              {
                OR: offerKeywords.flatMap((word) => [
                  { services: { some: { name: { contains: word, mode: "insensitive" as const } } } },
                  { certifications: { contains: word, mode: "insensitive" as const } },
                  { bio: { contains: word, mode: "insensitive" as const } },
                ]),
              },
            ],
          }
        : {}),
      ...(remote ? { remoteAvailable: true } : {}),
    };
    // Nome dell'attività senza badare alla desinenza: "termoidraulico" trova
    // "Termoidraulica Rossi" (docs/changelog/2026-11-04-nomi-dei-mestieri.md).
    const nameWords = q ? nameSearchWords(q) : [];
    const unfiltered = !category && !city && nameWords.length === 0 && !service && !problem && offerKeywords.length === 0 && !remote;
    const baseWhere: Prisma.ProfessionalProfileWhereInput =
      nameWords.length > 0
        ? { AND: [filtersWhere, ...nameWords.map((word) => ({ businessName: { contains: word, mode: "insensitive" as const } }))] }
        : filtersWhere;

    // Ricerca per luogo (richiesta esplicita dell'utente): con un comune
    // riconosciuto si cercano i professionisti entro SEARCH_RADIUS_KM dal suo
    // centro e, se non ce n'è nessuno, il più vicino (selectSearchArea). Una
    // prima query leggera solo sulle coordinate, poi il dettaglio completo
    // solo per i profili scelti. Un nome che non è un comune ISTAT resta un
    // confronto esatto sulla città, come prima.
    const comune = searchOrigin({ city, point });
    let distanceById: Map<string, number> | null = null;
    // Nessuno lavora nel comune cercato: i risultati sono i più vicini.
    let outsideArea = false;
    let where: Prisma.ProfessionalProfileWhereInput = baseWhere;
    if (comune) {
      const box = searchAreaBox(comune, SEARCH_FALLBACK_MAX_KM);
      const candidates = await this.prisma.professionalProfile.findMany({
        where: { AND: [baseWhere, { latitude: { gte: box.south, lte: box.north }, longitude: { gte: box.west, lte: box.east } }] },
        select: { id: true, latitude: true, longitude: true, publicOffice: true, engagementRadiusKm: true },
      });
      // Distanze dalla posizione pubblica, non da quella esatta: la distanza si
      // vede nei risultati e al decimale permetteva di ritrovare la casa del
      // professionista (Security Review del 30/11, publicPosition). "Lavora
      // qui" invece con la zona di lavoro e la posizione esatta, la stessa
      // regola dello smistamento delle richieste (workAreaMatch).
      const publicCandidates = candidates.map((candidate) => ({
        id: candidate.id,
        ...publicPosition(candidate),
        covers: workAreaMatch(candidate, comune)?.covers ?? false,
      }));
      outsideArea = !publicCandidates.some((candidate) => candidate.covers);
      // Un mestiere che quasi nessuno fa: fuori zona tutti quelli entro
      // SEARCH_FALLBACK_MAX_KM, dal più vicino (docs/changelog/2026-11-17-mestiere-piu-vicino.md).
      distanceById = selectSearchArea(comune, publicCandidates, SEARCH_RADIUS_KM, SEARCH_FALLBACK_MAX_KM, offerKeywords.length > 0 ? "all" : "nearest");
      where = { ...baseWhere, id: { in: [...distanceById.keys()] } };
    } else if (city) {
      where = { ...baseWhere, city: { equals: city, mode: "insensitive" } };
    }

    return { where, distanceById, outsideArea, unfiltered, serviceKey, canonicalize, problemServiceKey };
  }

  /** Quando la pagina la può ordinare il database (searchPageInDatabase). */
  private sortsInDatabase(params: ProfessionalSearchParams, options: { filters: ResultFilters; bounds?: ResultsBounds }): boolean {
    return !params.problem && !params.service && !params.offers && !params.offersTrade && !options.bounds && !options.filters.urgent && !options.filters.availability;
  }

  /**
   * Una pagina ordinata e divisa dal database, con stelle e recensioni salvate
   * nel profilo (docs/changelog/2026-11-16-stelle-nel-profilo.md): si leggono
   * solo gli id dei trovati, poi il database ordina, conta, riassume e
   * restituisce i 20 della pagina. Stesso ordine di rankedSearch (le prove
   * confrontano le due ricerche).
   */
  private async searchPageInDatabase(
    params: ProfessionalSearchParams,
    options: { page: number; pageSize: number; filters: ResultFilters },
    now: Date,
  ): Promise<ProfessionalSearchPage> {
    const scope = await this.searchScope(params);
    const ids = !scope
      ? []
      : scope.distanceById
        ? [...scope.distanceById.keys()]
        : (
            await this.prisma.professionalProfile.findMany({
              where: scope.where,
              select: { id: true },
              ...(scope.unfiltered ? { orderBy: { createdAt: "desc" as const }, take: SEARCH_MAX_RESULTS } : {}),
            })
          ).map((row) => row.id);
    const pageSize = Math.min(Math.max(1, options.pageSize), 50);
    if (ids.length === 0) return { ...emptyResultsPage(), pageSize };
    const distanceById = scope?.distanceById ?? null;
    const distances = ids.map((id) => (distanceById?.has(id) ? roundedKm(distanceById.get(id)!) : 0));
    const { filters } = options;

    const found = Prisma.sql`
      FROM "professional_profiles" p
      JOIN unnest(${ids}::text[], ${distances}::float8[]) AS c("id", "dist") ON c."id" = p."id"
      LEFT JOIN "professional_fiscal_profiles" f ON f."professionalProfileId" = p."id"`;
    const bySubTag = filters.subTag ? Prisma.sql`${filters.subTag} = ANY(p."subTags")` : Prisma.sql`TRUE`;
    // Stessi filtri di matchesProfileFilters (packages/shared/src/resultsPage.ts).
    const byPanel = Prisma.sql`${bySubTag}
      ${filters.online ? Prisma.sql`AND p."remoteAvailable"` : Prisma.empty}
      ${filters.language ? Prisma.sql`AND ${filters.language} = ANY(p."spokenLanguages")` : Prisma.empty}
      ${filters.insured ? Prisma.sql`AND p."hasLiabilityInsurance"` : Prisma.empty}
      ${filters.onlinePayment ? Prisma.sql`AND ${onlinePaymentsEnabled()} AND COALESCE(f."stripePayoutsEnabled", FALSE)` : Prisma.empty}`;
    // Stesso ordine di rankedSearch: abbassati in fondo, poi chi deve ancora
    // verificare l'identità, boost (non con merito=1), punteggio delle
    // recensioni (reviewScore, stesso conto), numero di recensioni,
    // distanza, id (byte per byte, come il confronto tra stringhe del codice).
    const order = Prisma.sql`ORDER BY
      (p."demotedUntil" IS NOT NULL AND p."demotedUntil" > ${now}) ASC,
      (${identityVerificationRequired()} AND NOT p."isDemo" AND NOT p."verified" AND p."identityExpiredAt" IS NULL) ASC,
      ${params.merit ? Prisma.empty : Prisma.sql`EXISTS (SELECT 1 FROM "visibility_boosts" v WHERE v."professionalProfileId" = p."id" AND v."status" = 'ACTIVE') DESC,`}
      ${REVIEW_SCORE_SQL} DESC, p."reviewCount" DESC, c."dist" ASC, p."id" COLLATE "C" ASC`;

    const pageOf = (page: number) =>
      this.prisma.$queryRaw<{ id: string }[]>(Prisma.sql`SELECT p."id" ${found} WHERE ${byPanel} ${order} LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`);
    const requestedPage = Math.max(1, options.page);
    // Tutto insieme: la pagina chiesta si legge subito, senza aspettare il totale.
    const [[totals], tagRows, cityRows, languageRows, requestedIds, factsIds] = await Promise.all([
      this.prisma.$queryRaw<{ total: number; count: number; verified: number; reviewCount: number; ratingSum: number }[]>(Prisma.sql`
        SELECT COUNT(*) FILTER (WHERE ${byPanel})::int AS "total",
          COUNT(*) FILTER (WHERE ${bySubTag})::int AS "count",
          COUNT(*) FILTER (WHERE ${bySubTag} AND p."verified" AND NOT p."isDemo")::int AS "verified",
          COALESCE(SUM(p."reviewCount") FILTER (WHERE ${bySubTag}), 0)::int AS "reviewCount",
          COALESCE(SUM(COALESCE(p."reviewRating", 0) * p."reviewCount") FILTER (WHERE ${bySubTag}), 0)::float8 AS "ratingSum"
        ${found}`),
      this.prisma.$queryRaw<{ tag: string; count: number }[]>(Prisma.sql`
        SELECT t AS "tag", COUNT(*)::int AS "count" ${found} CROSS JOIN LATERAL unnest(p."subTags") AS t WHERE ${bySubTag} GROUP BY t`),
      // A parità di nome scritto in modi diversi (maiuscole) si mostra il primo in ordine alfabetico.
      this.prisma.$queryRaw<{ city: string; count: number }[]>(Prisma.sql`
        SELECT MIN(btrim(p."city")) AS "city", COUNT(*)::int AS "count" ${found}
        WHERE ${bySubTag} AND btrim(p."city") <> '' GROUP BY lower(btrim(p."city"))`),
      // Le lingue del pannello: di tutti i trovati, senza i filtri.
      this.prisma.$queryRaw<{ language: string }[]>(Prisma.sql`SELECT DISTINCT unnest(p."spokenLanguages") AS "language" ${found}`),
      pageOf(requestedPage),
      // Per le tre prestazioni di "in breve": i primi nell'ordine (firstServiceNames).
      this.prisma.$queryRaw<{ id: string }[]>(Prisma.sql`SELECT p."id" ${found} WHERE ${bySubTag} ${order} LIMIT 60`),
    ]);

    const total = totals?.total ?? 0;
    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    // Una pagina che non esiste più diventa l'ultima (di rado: un link vecchio).
    const page = Math.min(requestedPage, pageCount);
    const pageIds = page === requestedPage ? requestedIds : await pageOf(page);
    const wanted = [...new Set([...pageIds, ...factsIds].map((row) => row.id))];
    const profiles = await this.prisma.professionalProfile.findMany({
      where: { id: { in: wanted } },
      select: { ...SEARCH_ROW_SELECT, services: { ...SEARCH_ROW_SELECT.services, take: 0 } },
    });
    const today = new Date().toISOString().slice(0, 10);
    const rowById = new Map(profiles.map((profile) => [profile.id, toSearchRow(profile, { category: params.category, today, distanceById })]));
    const rowsOf = (list: { id: string }[]) => list.flatMap((row) => (rowById.has(row.id) ? [rowById.get(row.id)!] : []));

    const [results, services] = await Promise.all([
      this.searchDetails(rowsOf(pageIds), params.category).then(async (details) => {
        await this.fillSearchAgenda(details);
        return details;
      }),
      this.firstServiceNames(rowsOf(factsIds), params.category),
    ]);
    const nearestOutsideKm =
      scope?.outsideArea && distanceById ? Math.round(Math.min(...ids.map((id) => roundedKm(distanceById.get(id)!)))) : null;
    const facts: ResultsFacts = {
      count: totals?.count ?? 0,
      verified: totals?.verified ?? 0,
      reviewCount: totals?.reviewCount ?? 0,
      ratingSum: Math.round((totals?.ratingSum ?? 0) * 100) / 100,
      subTagCounts: Object.fromEntries(tagRows.map((row) => [row.tag, row.count])),
      services,
      cities: cityRows.sort((a, b) => b.count - a.count || a.city.localeCompare(b.city, "it")).slice(0, 30),
    };
    const languages = languageRows.map((row) => row.language).sort((a, b) => a.localeCompare(b, "it"));
    return { results, total, page, pageSize, pageCount, languages, nearestOutsideKm, facts };
  }

  /** Tutti i trovati, nell'ordine della ricerca, in forma leggera (SearchRow): le schede intere le dà searchDetails. */
  private async rankedSearch(params: ProfessionalSearchParams): Promise<SearchRow[]> {
    return (await this.rankedSearchWithArea(params)).rows;
  }

  /** Come rankedSearch, e dice se nessuno lavora nel comune cercato (i trovati sono i più vicini). */
  private async rankedSearchWithArea(params: ProfessionalSearchParams): Promise<{ rows: SearchRow[]; outsideArea: boolean }> {
    const { category, merit, problem } = params;
    const scope = await this.searchScope(params);
    if (!scope) return { rows: [], outsideArea: false };
    const { where, distanceById, outsideArea, unfiltered, serviceKey, canonicalize, problemServiceKey } = scope;
    // Le prestazioni di tutti i trovati servono solo per trovare quella che
    // corrisponde alla voce o al problema cercato: altrimenti non si leggono.
    const needServices = Boolean(serviceKey || problem);
    const profiles = await this.prisma.professionalProfile.findMany({
      where,
      select: needServices ? SEARCH_ROW_SELECT : { ...SEARCH_ROW_SELECT, services: { ...SEARCH_ROW_SELECT.services, take: 0 } },
      // Senza mestiere, luogo né parola (home vecchia, sitemap, chiamate da
      // fuori) al massimo i più recenti: prima si scaricava tutta Italia a
      // ogni chiamata (docs/changelog/2026-11-16-traffico-elevato.md).
      ...(unfiltered ? { orderBy: { createdAt: "desc" as const }, take: SEARCH_MAX_RESULTS } : {}),
    });

    const today = new Date().toISOString().slice(0, 10);
    const results = profiles.map((profile) => toSearchRow(profile, { category, today, distanceById, serviceKey, canonicalize, problem, problemServiceKey }));

    // Ranking sponsorizzabile: boost attivo prima, poi punteggio delle
    // recensioni (reviewScore), poi numero di recensioni (CLAUDE.md §1 — il ranking è la leva di monetizzazione).
    // Un profilo abbassato per segnalazioni accolte (§167) va in fondo per
    // 14 giorni, anche se ha un boost.
    const now = new Date();
    const demotedIds = new Set(profiles.filter((p) => professionalRestrictions(p, now).demoted).map((p) => p.id));
    // Chi non ha ancora fatto la verifica dell'identità resta nella ricerca
    // (decisione §253) ma dopo chi può già mandare un preventivo (collaudo
    // C-13): un cliente non deve scegliere per primo chi non può rispondergli.
    const notReadyIds = new Set(profiles.filter((p) => identityVerificationNeeded(p)).map((p) => p.id));
    // Nessuno lavora qui: tutti fuori zona, e conta prima la distanza
    // (docs/changelog/2026-11-17-mestiere-piu-vicino.md).
    const allOutside = outsideArea && results.length > 0;
    results.sort((a, b) => {
      const demotedDiff = Number(demotedIds.has(a.id)) - Number(demotedIds.has(b.id));
      if (demotedDiff !== 0) return demotedDiff;
      const notReadyDiff = Number(notReadyIds.has(a.id)) - Number(notReadyIds.has(b.id));
      if (notReadyDiff !== 0) return notReadyDiff;
      if (allOutside && a.distanceKm !== b.distanceKm) return a.distanceKm! - b.distanceKm!;
      // Dalla descrizione del problema, prima chi fa proprio quel lavoro.
      if (problem && Boolean(a.matchedServiceId) !== Boolean(b.matchedServiceId)) return a.matchedServiceId ? -1 : 1;
      if (!merit && a.boosted !== b.boosted) return a.boosted ? -1 : 1;
      // Punteggio delle recensioni: media pesata, poche recensioni pesano
      // meno di tante (docs/changelog/2026-12-17-punteggio-recensioni.md).
      const scoreDiff = reviewScore(b.rating, b.reviewCount) - reviewScore(a.rating, a.reviewCount);
      if (scoreDiff !== 0) return scoreDiff;
      const reviewDiff = b.reviewCount - a.reviewCount;
      if (reviewDiff !== 0) return reviewDiff;
      // A parità di tutto, nella ricerca per luogo prima il più vicino.
      const distanceDiff = (a.distanceKm ?? 0) - (b.distanceKm ?? 0);
      if (distanceDiff !== 0) return distanceDiff;
      // Poi un ordine fisso, uguale a quello del database (searchPageInDatabase):
      // le pagine non si scambiano i professionisti tra una richiesta e l'altra.
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });

    return { rows: results, outsideArea };
  }

  /**
   * Prime tre prestazioni diverse dei trovati, nell'ordine della ricerca, per
   * "in breve" (resultsFacts): si leggono a gruppi di 20 professionisti e ci
   * si ferma appena bastano, invece di leggere le prestazioni di tutti.
   */
  private async firstServiceNames(rows: SearchRow[], category: string | undefined): Promise<string[]> {
    const names: string[] = [];
    for (let start = 0; start < rows.length && names.length < 3; start += 20) {
      const chunk = rows.slice(start, start + 20);
      const services = await this.prisma.professionalService.findMany({
        where: { professionalProfileId: { in: chunk.map((row) => row.id) } },
        select: { professionalProfileId: true, name: true, categorySlug: true },
      });
      for (const row of chunk) {
        const own = services.filter((service) => service.professionalProfileId === row.id);
        for (const service of servicesFirstFor(own, category, row.categories.map((item) => item.slug))) {
          if (names.length < 3 && !names.includes(service.name)) names.push(service.name);
        }
        if (names.length >= 3) break;
      }
    }
    return names;
  }

  /**
   * Schede intere dei trovati da mostrare, nello stesso ordine
   * (docs/changelog/2026-11-16-ricerca-leggera.md): prestazioni con i prezzi,
   * indirizzo, tipo di professionista, ultima modifica. Stelle, distanza e
   * prestazione in evidenza vengono dalla riga leggera.
   */
  private async searchDetails(rows: SearchRow[], category: string | undefined): Promise<ProfessionalSearchResult[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((row) => row.id);
    const [profiles, statsByProfileId] = await Promise.all([
      this.prisma.professionalProfile.findMany({ where: { id: { in: ids } }, include: SEARCH_DETAIL_INCLUDE }),
      loadReviewStats(this.prisma, ids),
    ]);
    const profileById = new Map(profiles.map((profile) => [profile.id, profile]));
    return rows.flatMap((row) => {
      const profile = profileById.get(row.id);
      if (!profile) return [];
      const stats = statsByProfileId.get(profile.id) ?? emptyReviewStats();
      const categorySlugs = row.categories.map((item) => item.slug);
      const orderedServices = servicesFirstFor(profile.services, category, categorySlugs);
      // Il "da … €" della scheda solo sulle prestazioni del mestiere cercato.
      const categoryServiceCount =
        category && categorySlugs.length > 1 ? orderedServices.filter((service) => serviceCategoryOf(service, categorySlugs) === category).length : undefined;
      const result: ProfessionalSearchResult = {
        id: profile.id,
        businessName: profile.businessName,
        categorySlug: row.categorySlug,
        categoryLabel: row.categoryLabel,
        categories: row.categories,
        city: profile.city,
        ...(profile.cityArea ? { cityArea: cleanCityAreaName(profile.cityArea) } : {}),
        verified: row.verified,
        stripeVerified: row.stripeVerified,
        professionalKind: publicProfessionalKindOf(profile.fiscalProfile?.entityType, profile.businessName),
        rating: row.rating,
        reviewCount: row.reviewCount,
        boosted: row.boosted,
        remoteAvailable: profile.remoteAvailable,
        ...publicPosition(profile),
        imageUrl: profile.imageUrl,
        // Cercando un mestiere, le sue prestazioni per prime (richiesta di Luca,
        // docs/changelog/2026-11-05-registrazione-colonna-unica.md).
        services: mapServices(orderedServices),
        subTags: profile.subTags,
        spokenLanguages: profile.spokenLanguages,
        hasLiabilityInsurance: profile.hasLiabilityInsurance,
        // Riempita solo per le schede mostrate (fillSearchAgenda).
        availabilityPreview: [],
        availabilityFrom: row.availabilityFrom,
        availabilityCompleteUntil: undefined,
        createdAt: profile.createdAt.toISOString(),
        updatedAt: lastVisibleChange(profile.updatedAt, profile.services, stats.lastReviewAt ? [{ createdAt: stats.lastReviewAt }] : []).toISOString(),
        completedThisMonth: stats.completedThisMonth,
        isNewProfile: computeIsNewProfile(profile.createdAt),
        ...(row.matchedServiceId ? { matchedServiceId: row.matchedServiceId } : {}),
        ...(categoryServiceCount ? { categoryServiceCount } : {}),
        ...(row.distanceKm !== undefined ? { distanceKm: row.distanceKm } : {}),
      };
      return [result];
    });
  }

  /**
   * "Nuovi profili" della home: gli ultimi iscritti visibili nella ricerca,
   * con i soli dati della scheda (docs/changelog/2026-11-16-traffico-elevato.md).
   * Prima la home chiedeva l'intera ricerca di tutta Italia a ogni visita.
   */
  async newest(limit: number): Promise<ProfessionalNewestResult[]> {
    const profiles = await this.prisma.professionalProfile.findMany({
      where: this.publicSearchWhere(undefined, true),
      orderBy: { createdAt: "desc" },
      take: Math.min(Math.max(1, limit), NEWEST_MAX),
      select: {
        id: true,
        businessName: true,
        city: true,
        createdAt: true,
        imageUrl: true,
        coverImageUrl: true,
        coverPreset: true,
        verified: true,
        isDemo: true,
        categoryOrder: true,
        category: true,
        extraCategories: true,
      },
    });
    const stats = await loadReviewStats(this.prisma, profiles.map((profile) => profile.id));
    return profiles.map((profile) => {
      const main = profileCategories(profile)[0]!;
      return {
        id: profile.id,
        businessName: profile.businessName,
        categorySlug: main.slug,
        categoryLabel: main.label,
        city: profile.city,
        createdAt: profile.createdAt.toISOString(),
        imageUrl: profile.imageUrl,
        // Copertina in alto nella scheda di "Appena arrivati"
        // (docs/changelog/2026-12-20-copertina-appena-arrivati.md).
        coverImageUrl: profile.coverImageUrl,
        coverPreset: profile.coverPreset,
        rating: stats.get(profile.id)?.rating ?? null,
        verified: publicVerified(profile),
      };
    });
  }

  /**
   * Elenco leggero dei profili visibili per la sitemap: niente agenda, niente
   * prestazioni intere, recensioni contate dal database
   * (docs/changelog/2026-11-16-traffico-elevato.md).
   */
  async directory(): Promise<ProfessionalDirectoryEntry[]> {
    const profiles = await this.prisma.professionalProfile.findMany({
      where: this.publicSearchWhere(undefined, true),
      select: {
        id: true,
        businessName: true,
        city: true,
        updatedAt: true,
        subTags: true,
        categoryOrder: true,
        category: true,
        extraCategories: true,
        services: { select: { createdAt: true }, orderBy: { createdAt: "desc" }, take: 1 },
      },
    });
    const stats = await loadReviewStats(this.prisma, profiles.map((profile) => profile.id));
    return profiles.map((profile) => {
      const last = stats.get(profile.id)?.lastReviewAt;
      return {
        id: profile.id,
        businessName: profile.businessName,
        city: profile.city,
        categories: profileCategories(profile),
        subTags: profile.subTags,
        updatedAt: lastVisibleChange(profile.updatedAt, profile.services, last ? [{ createdAt: last }] : []).toISOString(),
      };
    });
  }

  /**
   * Profili con una prestazione della voce data (`serviceGroupKey`). Il
   * confronto si fa qui e non nel database perché la chiave può unire nomi
   * scritti in modo diverso; le prestazioni sono poche (al massimo 30 a
   * professionista).
   */
  private async profileIdsWithService(serviceKey: string, canonicalize: ServiceCanonicalizer): Promise<string[]> {
    const services = await this.prisma.professionalService.findMany({ select: { professionalProfileId: true, name: true } });
    return [...new Set(services.filter((item) => serviceGroupKey(item.name, canonicalize) === serviceKey).map((item) => item.professionalProfileId))];
  }

  /**
   * "Quanto costa in media" della home: ogni prestazione inserita dai
   * professionisti visibili in ricerca, mai un dato inventato. Raggruppamento,
   * mediana e soglie in `buildServicePriceIndex` (docs/CHANGELOG.md §398);
   * prima erano minimo e massimo delle sole voci con un prezzo.
   */
  async getServicePriceIndex(): Promise<ServicePriceIndexEntry[]> {
    const services = await this.prisma.professionalService.findMany({
      where: {
        // Solo chi compare nella ricerca: ogni voce porta all'elenco di chi la
        // offre, e il numero mostrato deve coincidere (docs/CHANGELOG.md §398).
        // Gli account di prova restano nella ricerca ma non nei prezzi (docs/changelog/2026-10-28-quanto-costa-sinonimi.md, decisione di Luca).
        professionalProfile: { isDemo: false, user: COUNTED_USER, ...searchableProfileWhere(), AND: [...searchableProfileConditions(), publicVisibilityWhere()] },
      },
      select: { name: true, professionalProfileId: true, priceMinEurCents: true, priceMaxEurCents: true, priceUnit: true },
    });
    return buildServicePriceIndex(services, await this.serviceNamesService.canonicalizer());
  }

  /**
   * Prezzi veri per la pagina "Quanto costa" di una categoria
   * (docs/CHANGELOG.md §296): preventivi accettati dai clienti (status
   * ACCEPTED, cioè con la prenotazione creata) e prestazioni dichiarate dai
   * professionisti che fanno solo quel lavoro (le prestazioni non dicono a
   * quale categoria appartengono). Professionisti demo esclusi; sotto le
   * soglie nessun numero.
   */
  async getCategoryPriceStats(categorySlug: string, city?: string): Promise<CategoryPriceStats> {
    if (!isProfessionalCategorySlug(categorySlug)) throw new NotFoundException("Categoria non trovata");
    // Con una città: solo la sua provincia (richiesta di Luca, §296), sia per
    // i preventivi (comune della richiesta) sia per i prezzi dichiarati
    // (comune del professionista). Il comune si risolve in memoria perché le
    // città sono testo libero.
    const comune = city ? findComuneByName(city) : undefined;
    if (city && !comune) throw new NotFoundException("Comune non trovato");
    const inProvince = (name: string | null | undefined) => !comune || findComuneByName(name ?? "")?.province === comune.province;
    const [allQuotes, allServices] = await Promise.all([
      this.prisma.quote.findMany({
        where: {
          status: "ACCEPTED",
          // Né preventivi di un account di prova, da una parte o dall'altra (docs/changelog/2026-10-28-quanto-costa-sinonimi.md).
          guidedRequest: { category: { slug: categorySlug }, client: COUNTED_USER },
          professionalProfile: { isDemo: false, user: COUNTED_USER },
        },
        select: {
          updatedAt: true,
          guidedRequest: { select: { city: true } },
          items: { select: { priceMinEurCents: true, priceMaxEurCents: true } },
        },
      }),
      this.prisma.professionalService.findMany({
        where: {
          OR: [{ priceMinEurCents: { not: null } }, { priceMaxEurCents: { not: null } }],
          professionalProfile: {
            isDemo: false,
            user: COUNTED_USER,
            deletedAt: null,
            suspendedAt: null,
            invitePendingAt: null,
            category: { slug: categorySlug },
            extraCategories: { none: {} },
            AND: [publicVisibilityWhere()],
          },
        },
        select: {
          name: true,
          priceMinEurCents: true,
          priceMaxEurCents: true,
          priceUnit: true,
          professionalProfileId: true,
          professionalProfile: { select: { city: true } },
        },
      }),
    ]);
    const canonicalize = await this.serviceNamesService.canonicalizer();
    const quotes = allQuotes.filter((quote) => inProvince(quote.guidedRequest.city));
    const services = allServices.filter((service) => inProvince(service.professionalProfile.city));
    const totals = quotes.flatMap((quote) => {
      const totalEurCents = quoteMidpointEurCents(quote.items);
      return totalEurCents === null ? [] : [{ totalEurCents, updatedAt: quote.updatedAt }];
    });
    return {
      categorySlug,
      province: comune ? comune.province : null,
      quotes: acceptedQuoteStats(totals),
      declared: declaredServiceStats(services, canonicalize),
    };
  }

  /**
   * Professionisti visibili nella ricerca per ogni categoria (richiesta di
   * Luca, docs/changelog/2026-11-02-categorie-telefono.md): ordina le
   * categorie della home e della scelta dei lavori, con le più scelte prima.
   * Stessi filtri della ricerca pubblica, senza i profili demo; un
   * professionista conta in ognuna delle sue categorie. Con una città
   * riconosciuta contano solo quelli che ci lavorano (zona di lavoro di
   * ognuno, come la ricerca); se lì non c'è nessuno, tutta Italia.
   * Solo numeri, mai chi né dove.
   */
  async getCategoryProfessionalCounts(city?: string): Promise<{ scope: "CITY" | "ALL"; counts: { slug: string; count: number }[] }> {
    const profiles = await this.prisma.professionalProfile.findMany({
      where: this.publicSearchWhere(undefined, true),
      select: { latitude: true, longitude: true, engagementRadiusKm: true, category: { select: { slug: true } }, extraCategories: { select: { slug: true } } },
    });
    const tally = (list: typeof profiles) => {
      const counts = new Map<string, number>();
      for (const profile of list) {
        const slugs = new Set([profile.category.slug, ...profile.extraCategories.map((c) => c.slug)]);
        for (const slug of slugs) counts.set(slug, (counts.get(slug) ?? 0) + 1);
      }
      return [...counts.entries()].map(([slug, count]) => ({ slug, count })).sort((a, b) => b.count - a.count);
    };
    const comune = city?.trim() ? findComuneByName(city.trim()) : undefined;
    if (comune) {
      // Chi lavora nel comune, con la sua zona di lavoro (workAreaMatch).
      const near = profiles.filter((p) => workAreaMatch(p, comune)?.covers);
      if (near.length > 0) return { scope: "CITY", counts: tally(near) };
    }
    return { scope: "ALL", counts: tally(profiles) };
  }

  /**
   * Conteggio reale di quante volte ogni lingua compare già in
   * `ProfessionalProfile.spokenLanguages` su tutta la piattaforma — richiesta
   * esplicita dell'utente: quando si aggiunge una lingua parlata in
   * `/dashboard/profilo`, i primi risultati mostrati non devono essere in
   * ordine alfabetico ma "in ordine delle più inserite già". Stesso principio
   * di `getServicePriceIndex` sopra (dato reale, mai un ordine inventato),
   * stessa esclusione demo/eliminati. Prisma non aggrega elementi di un array
   * lato query: si scaricano i soli array (mai l'intero profilo) e si conta
   * in memoria — scala già accettata altrove nel progetto per lo stesso
   * motivo (CLAUDE.md §7, singola città/poche categorie).
   */
  async getLanguagePopularity(): Promise<{ name: string; count: number }[]> {
    const profiles = await this.prisma.professionalProfile.findMany({
      where: { isDemo: false, deletedAt: null, suspendedAt: null },
      select: { spokenLanguages: true },
    });

    const counts = new Map<string, { label: string; count: number }>();
    for (const profile of profiles) {
      for (const lang of profile.spokenLanguages) {
        const trimmed = lang.trim();
        if (!trimmed) continue;
        const key = trimmed.toLowerCase();
        const existing = counts.get(key);
        if (existing) existing.count += 1;
        else counts.set(key, { label: trimmed, count: 1 });
      }
    }

    return Array.from(counts.values())
      .map((c) => ({ name: c.label, count: c.count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "it"));
  }

  /**
   * Anteprima "prossimi orari liberi" per la mini-agenda della card di
   * ricerca (richiesta esplicita dell'utente, riferimento miodottore.it).
   * Un'unica query batch per l'intera pagina di risultati invece di una per
   * professionista: a differenza di getPublicAgenda (stessi giorni, un solo
   * profilo, chiamata dalla pagina profilo) qui il numero di profili può
   * essere alto e questa funzione gira dentro l'endpoint di ricerca, dove un
   * N+1 sarebbe un problema di scala reale, non solo teorico.
   */
  /**
   * `days`: quanti giorni calcolare (di serie tutta l'agenda pubblica; 3 per i
   * filtri di disponibilità). `completeDays`: per le schede della ricerca
   * (docs/changelog/2026-11-16-pagine-da-20.md), i primi giorni interi e poi
   * solo il primo giorno libero a domicilio e il primo online, fermandosi
   * appena trovati: prima si calcolavano sempre 63 giorni anche se la scheda
   * ne riceveva 7.
   */
  private async buildAvailabilityPreviews(
    profileIds: string[],
    options: { days?: number; completeDays?: number } = {},
  ): Promise<Map<string, { days: ProfessionalAvailabilityPreviewDay[] }>> {
    const result = new Map<string, { days: ProfessionalAvailabilityPreviewDay[] }>();
    if (profileIds.length === 0) return result;
    const agendaDays = Math.min(options.days ?? PUBLIC_AGENDA_DAYS, PUBLIC_AGENDA_DAYS);
    const completeDays = options.completeDays;

    const startOfToday = wallClockToday();
    const searchEnd = new Date(startOfToday);
    searchEnd.setUTCDate(searchEnd.getUTCDate() + agendaDays);

    const [slots, bookingsByProfile, exceptions] = await Promise.all([
      // Ogni fascia, a prescindere dalla capienza (richiesta esplicita
      // dell'utente: "devono comparire da subito gli orari disponibili a
      // prescindere se il professionista ha impostato la capienza per
      // quella fascia 1 o più di 1") — non più filtrate a maxBookings: 1
      // né gated dietro un opt-in del professionista.
      this.prisma.availabilitySlot.findMany({
        where: { professionalProfileId: { in: profileIds } },
      }),
      loadCommitments(this.prisma, profileIds, startOfToday, searchEnd),
      this.prisma.availabilityException.findMany({
        where: { professionalProfileId: { in: profileIds }, date: { gte: startOfToday, lt: searchEnd } },
        select: { professionalProfileId: true, date: true },
      }),
    ]);

    const slotsByProfile = new Map<string, typeof slots>();
    for (const slot of slots) {
      const list = slotsByProfile.get(slot.professionalProfileId) ?? [];
      list.push(slot);
      slotsByProfile.set(slot.professionalProfileId, list);
    }
    const exceptionDatesByProfile = new Map<string, Set<string>>();
    for (const exception of exceptions) {
      const set = exceptionDatesByProfile.get(exception.professionalProfileId) ?? new Set<string>();
      set.add(exception.date.toISOString().slice(0, 10));
      exceptionDatesByProfile.set(exception.professionalProfileId, set);
    }

    for (const profileId of profileIds) {
      const profileSlots = slotsByProfile.get(profileId);
      if (!profileSlots || profileSlots.length === 0) continue;
      const profileBookings = bookingsByProfile.get(profileId) ?? [];
      const exceptionDates = exceptionDatesByProfile.get(profileId);

      // Solo i giorni con almeno una fascia: la card ricostruisce da sola le
      // colonne vuote a partire da `availabilityFrom` (risposta più leggera).
      const days: ProfessionalAvailabilityPreviewDay[] = [];
      let foundHome = false;
      let foundOnline = false;
      // Primo giorno con una fascia, anche al completo: la scheda mostra comunque la griglia (§206).
      let firstDay: ProfessionalAvailabilityPreviewDay | null = null;
      const offersHome = profileSlots.some((slot) => slot.allowsHome);
      const offersOnline = profileSlots.some((slot) => slot.allowsOnline);
      for (let offset = 0; offset < agendaDays; offset++) {
        // Oltre i giorni interi basta il primo giorno libero per modalità.
        if (completeDays !== undefined && offset >= completeDays && (foundHome || !offersHome) && (foundOnline || !offersOnline) && (days.length > 0 || firstDay)) break;
        const date = new Date(startOfToday);
        date.setUTCDate(date.getUTCDate() + offset);
        const dateStr = date.toISOString().slice(0, 10);
        if (exceptionDates?.has(dateStr)) continue;

        const times = profileSlots
          // Mai una fascia di oggi già finita o quasi (collaudo B-05, D-09).
          .filter((slot) => slotAppliesOnDate(slot, date) && slotStillOffered(dateStr, slot.endTime))
          .sort((a, b) => a.startTime.localeCompare(b.startTime))
          .map((slot) => {
            // Una fascia resta prenotabile finché ha capienza residua per
            // quel tipo, non solo finché è del tutto libera — coerente con
            // "una volta che quella fascia consuma la capienza non deve
            // essere più prenotabile" (richiesta esplicita dell'utente),
            // ora indipendente per home/online (CLAUDE.md §22).
            const homeAvailable =
              slot.allowsHome && countBookingsInSlot(profileBookings, dateStr, slot.startTime, slot.endTime, "HOME") < (slot.homeMaxBookings ?? 1);
            const onlineAvailable =
              slot.allowsOnline &&
              countBookingsInSlot(profileBookings, dateStr, slot.startTime, slot.endTime, "ONLINE") < (slot.onlineMaxBookings ?? 1);
            return { time: slot.startTime, endTime: slot.endTime, allowsHome: slot.allowsHome, allowsOnline: slot.allowsOnline, homeAvailable, onlineAvailable };
          });
        if (times.length === 0) continue;
        const day = { date: dateStr, times };
        const freeHome = times.some((slot) => slot.homeAvailable);
        const freeOnline = times.some((slot) => slot.onlineAvailable);
        if (completeDays === undefined || offset < completeDays || (freeHome && !foundHome) || (freeOnline && !foundOnline)) days.push(day);
        else firstDay ??= day;
        foundHome ||= freeHome;
        foundOnline ||= freeOnline;
      }
      if (days.length === 0 && firstDay) days.push(firstDay);

      // Restituita sempre quando il professionista ha almeno una fascia nei
      // prossimi due mesi, anche se oggi è tutto al completo (bug reale
      // segnalato dall'utente, docs/CHANGELOG.md §206): prima la griglia
      // spariva del tutto se nei primi 30 giorni non c'era nulla di libero,
      // e il cliente non vedeva più nessuna data.
      if (days.length > 0) result.set(profileId, { days });
    }

    return result;
  }

  async getById(id: string): Promise<ProfessionalDetail> {
    const profile = await this.prisma.professionalProfile.findUnique({ where: { id }, include: PROFESSIONAL_DETAIL_INCLUDE });

    // Senza dati fiscali la pagina non è ancora pubblica (docs/CHANGELOG.md §241).
    if (!profile || profile.deletedAt || profile.suspendedAt || profile.invitePendingAt || publicVisibilityMissing(profile)) {
      throw new NotFoundException("Professionista non trovato.");
    }
    return this.toProfessionalDetail(profile);
  }

  /**
   * Anteprima del proprio profilo pubblico in "Profilo pubblico"
   * (docs/CHANGELOG.md §252): gli stessi dati della pagina pubblica, anche
   * quando il profilo non è ancora visibile ai clienti, con il motivo.
   */
  async getMyPreview(userId: string): Promise<MyProfilePreview | null> {
    const profile = await this.prisma.professionalProfile.findUnique({ where: { userId }, include: PROFESSIONAL_DETAIL_INCLUDE });
    if (!profile || profile.deletedAt) return null;
    const visibility: MyProfilePreview["visibility"] = profile.suspendedAt
      ? "SUSPENDED"
      : profile.invitePendingAt || profile.profileDeclarationVersion !== PROFILE_DECLARATION_VERSION
        ? "NOT_CONFIRMED"
        : publicVisibilityMissing(profile)
          ? "FISCAL_DATA_MISSING"
          : "PUBLIC";
    return { profile: this.toProfessionalDetail(profile), visibility };
  }

  private toProfessionalDetail(profile: Prisma.ProfessionalProfileGetPayload<{ include: typeof PROFESSIONAL_DETAIL_INCLUDE }>): ProfessionalDetail {
    // Recensioni dei clienti pubbliche subito (docs/CHANGELOG.md §215).
    const reviewed = profile.bookings
      .flatMap((booking) => (booking.review !== null && booking.review.hiddenAt === null ? [{ review: booking.review, booking }] : []))
      .sort((a, b) => b.review.createdAt.getTime() - a.review.createdAt.getTime());
    const reviews = reviewed.map(({ review }) => review);
    const reviewCount = reviews.length;
    // Lavori di Babysitter e Dogsitter: sul profilo solo le foto delle recensioni già guardate
    // dall'IA (niente bambini, niente volti) e niente "Lavori fatti", che sono foto del lavoro
    // mai controllate. Conta il mestiere della richiesta, così chi fa anche l'idraulico tiene i
    // suoi (proposta 7, docs/changelog/2026-12-17-mestieri-di-cura-bacheca-foto.md).
    const careJob = (booking: (typeof reviewed)[number]["booking"]) => isCareCategory(booking.quote?.guidedRequest.category.slug ?? profile.category.slug);
    const careReviewsToCheck = reviewed.filter(({ review, booking }) => careJob(booking) && review.homePhotosCheckedAt === null);
    if (careReviewsToCheck.length > 0) {
      this.reviewPhotoCheck?.checkInBackground(careReviewsToCheck.map(({ review }) => ({ id: review.id, hasPhotos: review.photoUrls.length > 0 })));
    }
    const shownReviewPhotos = ({ review, booking }: (typeof reviewed)[number]) =>
      careJob(booking) ? (review.homePhotosCheckedAt ? review.homePhotoUrls : []) : review.photoUrls;
    const rating =
      reviewCount > 0 ? Math.round((reviews.reduce((sum, review) => sum + review.rating, 0) / reviewCount) * 10) / 10 : null;
    // Lavori fatti di Babysitter e Dogsitter: solo le foto già guardate dall'IA; le altre si
    // guardano adesso, senza far aspettare la pagina (docs/changelog/2026-12-17-mestieri-di-cura-migliorie.md).
    const portfolio = publicPortfolio(
      profileCategories(profile).map((category) => category.slug),
      profile.portfolioUrls,
      profile.portfolioCheckedUrls,
    );
    if (portfolio.pending) this.carePortfolioCheck?.checkInBackground(profile.id);

    return {
      id: profile.id,
      businessName: profile.businessName,
      categorySlug: profile.category.slug as ProfessionalCategorySlug,
      categoryLabel: profile.category.label,
      categories: profileCategories(profile),
      city: profile.city,
      verified: publicVerified(profile),
      stripeVerified: stripeVerified(profile.fiscalProfile),
      // Privato o professionista, per il cliente (Codice del consumo art. 49-bis, §241).
      traderStatus: publicTraderStatusOf(profile.fiscalProfile?.entityType, profile.businessName),
      // Profili di prova e d'esempio apribili dal link, ma mai in Google (collaudo 08/11 E8-04).
      indexable: !profile.isDemo && profile.user.testAccountAt === null,
      professionalKind: publicProfessionalKindOf(profile.fiscalProfile?.entityType, profile.businessName),
      rating,
      reviewCount,
      boosted: profile.visibilityBoosts.length > 0,
      remoteAvailable: profile.remoteAvailable,
      ...publicPosition(profile),
      // Solo con una sede aperta al pubblico scelta dal professionista.
      publicOfficeAddress: publicOfficeAddress(profile),
      imageUrl: profile.imageUrl,
      coverImageUrl: profile.coverImageUrl,
      coverPreset: profile.coverPreset,
      services: mapServices(profile.services),
      subTags: profile.subTags,
      spokenLanguages: profile.spokenLanguages,
      // La pagina profilo mostra già l'agenda completa (getPublicAgenda):
      // l'anteprima compatta esiste solo per la card nei risultati di ricerca.
      availabilityPreview: [],
      availabilityFrom: new Date().toISOString().slice(0, 10),
      createdAt: profile.createdAt.toISOString(),
      completedThisMonth: countCompletedThisMonth(profile.bookings),
      isNewProfile: computeIsNewProfile(profile.createdAt),
      bio: profile.bio,
      portfolioUrls: portfolio.urls,
      completedJobsTotal: profile.metrics?.completedJobs ?? 0,
      // Per mestiere, solo per i lavori nati da una richiesta del sito (docs/changelog/2026-12-17-cosa-ti-serve-e-altre-scelte.md).
      completedJobsByTrade: completedJobsByTrade(
        profileCategories(profile),
        profile.bookings.flatMap((booking) => (booking.status === "COMPLETED" && booking.quote?.guidedRequest ? [booking.quote.guidedRequest.category.slug] : [])),
      ),
      // Il tempo di risposta sul profilo pubblico solo con abbastanza risposte
      // misurate: "Risponde subito" su un profilo nuovo, con una sola risposta,
      // diceva più di quanto si sapeva (collaudo del 29/10/2026, M-14).
      avgResponseTimeMinutes:
        (profile.metrics?.totalResponsesMeasured ?? 0) >= MIN_RESPONSES_FOR_PUBLIC_TIME ? (profile.metrics?.avgResponseTimeMinutes ?? null) : null,
      yearsOfExperience: profile.yearsOfExperience,
      certifications: profile.certifications,
      // Lettere del DM 37/2008 mai sul profilo di chi lavora in modo occasionale, anche se salvate prima
      // di cambiare tipo di attività (docs/changelog/2026-12-16-imparato-dai-siti-simili.md).
      installerQualifications: qualificationsAllowedFor(profile.installerQualifications, profile.fiscalProfile?.entityType === "PRIVATE_INDIVIDUAL"),
      fgasRegistrationNumber: profile.fgasRegistrationNumber,
      wasteRegisterNumber: profile.wasteRegisterNumber,
      hasLiabilityInsurance: profile.hasLiabilityInsurance,
      acceptingRequests: !profile.pausedAt && !professionalRestrictions(profile, new Date()).blocked,
      // Solo la pausa scelta da lui si dice al cliente, mai il motivo delle altre (§162, §167).
      awayUntil: professionalRestrictions(profile, new Date()).away && profile.awayUntil ? profile.awayUntil.toISOString() : null,
      // "Lavori fatti" (docs/changelog/2026-11-08-lavori-fatti.md): foto di fine
      // lavoro del professionista con l'ok del cliente, recensione visibile.
      finishedJobs: reviewed
        .filter(({ review, booking }) => !careJob(booking) && review.showcaseConsentAt !== null && booking.status === "COMPLETED" && booking.professionalCompletionPhotoUrls.length > 0)
        .slice(0, FINISHED_JOBS_SHOWN)
        .map(({ review, booking }) => ({
          id: review.id,
          photoUrls: booking.professionalCompletionPhotoUrls,
          label: booking.quote?.items[0]?.name ?? booking.quote?.guidedRequest.category.label ?? profile.category.label,
          city: booking.quote?.guidedRequest.city ?? null,
          doneAt: booking.scheduledAt.toISOString(),
          rating: review.rating,
        })),
      reviews: reviewed.map(({ review, booking }) => ({
        id: review.id,
        rating: review.rating,
        comment: review.comment,
        photoUrls: shownReviewPhotos({ review, booking }),
        createdAt: review.createdAt.toISOString(),
        // Pagina pubblica: solo nome e iniziale del cognome (§216).
        clientName: publicClientName(booking.client),
        jobLabel: booking.quote?.guidedRequest.category.label ?? null,
        professionalReply: review.professionalReply,
        professionalRepliedAt: review.professionalRepliedAt?.toISOString() ?? null,
        updatedAfterIssueAt: review.updatedAfterIssueAt?.toISOString() ?? null,
      })),
    };
  }

  async getMyProfile(userId: string): Promise<MyProfessionalProfile | null> {
    const profile = await this.prisma.professionalProfile.findUnique({
      where: { userId },
      include: { category: true, extraCategories: true, services: true, fiscalProfile: { select: { stripePayoutsEnabled: true, entityType: true } } },
    });
    if (!profile) return null;

    return {
      id: profile.id,
      businessName: profile.businessName,
      categorySlug: profile.category.slug,
      categoryLabel: profile.category.label,
      categorySlugs: profileCategories(profile).map((category) => category.slug),
      city: profile.city,
      address: profile.address,
      publicOffice: profile.publicOffice,
      latitude: profile.latitude,
      longitude: profile.longitude,
      bio: profile.bio,
      subTags: profile.subTags,
      verified: profile.verified,
      verificationRequestedAt: profile.verificationRequestedAt?.toISOString() ?? null,
      remoteAvailable: profile.remoteAvailable,
      cancellationNoticeHours: profile.cancellationNoticeHours,
      lateCancelKeepsDeposit: profile.lateCancelKeepsDeposit,
      imageUrl: profile.imageUrl,
      coverImageUrl: profile.coverImageUrl,
      coverPreset: profile.coverPreset,
      portfolioUrls: profile.portfolioUrls,
      portfolioPendingUrls: pendingPortfolioUrls(profileCategories(profile).map((category) => category.slug), profile.portfolioUrls, profile.portfolioCheckedUrls),
      services: mapServices(profile.services),
      engagementRadiusKm: profile.engagementRadiusKm,
      urgentEngagementRadiusKm: profile.urgentEngagementRadiusKm,
      spokenLanguages: profile.spokenLanguages,
      yearsOfExperience: profile.yearsOfExperience,
      certifications: profile.certifications,
      installerQualifications: profile.installerQualifications,
      fgasRegistrationNumber: profile.fgasRegistrationNumber,
      wasteRegisterNumber: profile.wasteRegisterNumber,
      hasLiabilityInsurance: profile.hasLiabilityInsurance,
      profileDeclarationAccepted: profile.profileDeclarationVersion === PROFILE_DECLARATION_VERSION,
      demotedUntil: profile.demotedUntil && profile.demotedUntil > new Date() ? profile.demotedUntil.toISOString() : null,
      requestsBlockedUntil: profile.requestsBlockedUntil && profile.requestsBlockedUntil > new Date() ? profile.requestsBlockedUntil.toISOString() : null,
      awayUntil: profile.awayUntil && profile.awayUntil > new Date() ? profile.awayUntil.toISOString() : null,
      // Modi di pagamento di serie nei nuovi preventivi (docs/CHANGELOG.md §239).
      defaultPaymentOffer: quotePaymentOffer({ paymentOptions: profile.defaultPaymentOptions, depositPercent: profile.defaultDepositPercent }),
      stripeVerified: stripeVerified(profile.fiscalProfile),
      identityVerificationNeeded: identityVerificationNeeded(profile),
      clauseApprovalNeeded: clauseApprovalNeeded(profile, profile.fiscalProfile?.entityType),
    };
  }

  /**
   * `byOperator`: profilo creato da un operatore al telefono
   * (docs/CHANGELOG.md §170). Niente dichiarazione (la accetta il
   * professionista al primo salvataggio), profilo fuori dalla ricerca e
   * dallo smistamento finché non lo fa.
   */
  async upsertMyProfile(userId: string, input: ProfessionalProfileSelfInput, options: { byOperator?: boolean } = {}): Promise<MyProfessionalProfile> {
    // Da 1 a 3 categorie (limite già nello schema Zod), la prima è la
    // principale (docs/CHANGELOG.md §217).
    const categorySlugs = [...new Set(input.categorySlugs)];
    const categories = await this.prisma.category.findMany({ where: { slug: { in: categorySlugs } }, select: { id: true, slug: true } });
    if (categories.length !== categorySlugs.length) {
      throw new NotFoundException("Categoria non valida.");
    }
    const categoryIdBySlug = new Map(categories.map((category) => [category.slug, category.id]));
    const primaryCategoryId = categoryIdBySlug.get(categorySlugs[0]!)!;
    // Solo le specializzazioni delle categorie scelte (docs/CHANGELOG.md §296):
    // togliendo una categoria spariscono anche le sue.
    const subTags = validSubTags(input.subTags, categorySlugs as ProfessionalCategorySlug[]);
    const extraCategoryIds = categorySlugs.slice(1).map((slug) => ({ id: categoryIdBySlug.get(slug)! }));

    // Posizione sulla mappa: se il professionista indica un indirizzo
    // preciso, prova a geocodificarlo (Google Geocoding) per posizionarlo esatto
    // invece che al centro del comune — richiesta esplicita dell'utente
    // ("scegliere sia la città generica, che un indirizzo preciso che andrà
    // a posizionarsi precisamente sulla mappa"). Se la geocodifica non trova
    // nulla (indirizzo incompleto, servizio non raggiungibile) si ricade sul
    // centro del comune scelto (dataset ISTAT, sempre disponibile), mai su
    // un blocco del salvataggio del profilo.
    const comune = findComuneByName(input.city);
    let latitude = input.latitude ?? comune?.lat ?? 0;
    let longitude = input.longitude ?? comune?.lon ?? 0;
    if (input.latitude === undefined && input.longitude === undefined && input.address?.trim()) {
      const geocoded = await this.geocodingService.geocodeAddress(`${input.address.trim()}, ${input.city}, Italia`);
      if (geocoded) {
        latitude = geocoded.latitude;
        longitude = geocoded.longitude;
      }
    }

    // Serve saperlo PRIMA dell'upsert (che non lo dice da sé): solo alla
    // primissima creazione del profilo va coinvolto nelle richieste guidate
    // già aperte in zona (vedi matchNewProfileToOpenRequests più sotto) —
    // un professionista che modifica il profilo esistente non deve
    // riceverne di nuove ogni volta che salva.
    const existingProfile = await this.prisma.professionalProfile.findUnique({
      where: { userId },
      select: {
        id: true,
        businessName: true,
        profileDeclarationVersion: true,
        invitePendingAt: true,
        categoryId: true,
        extraCategories: { select: { id: true } },
        installerQualifications: true,
        fgasRegistrationNumber: true,
        wasteRegisterNumber: true,
      },
    });
    const isFirstTimeCreation = existingProfile === null;
    // Abilitazioni DM 37/2008 (docs/changelog/2026-11-23-termoidraulico.md):
    // non inviate = quelle già salvate; sempre solo quelle dei mestieri scelti,
    // così togliendo Idraulico sparisce anche "Impianti dell'acqua".
    // Chi lavora in modo occasionale non può avere le lettere del DM 37/2008, che sono delle
    // imprese (docs/changelog/2026-12-16-imparato-dai-siti-simili.md): non si salvano.
    const declared = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { signupEntityType: true, professionalProfile: { select: { fiscalProfile: { select: { entityType: true } } } } },
    });
    const declaredEntityType = declared?.professionalProfile?.fiscalProfile?.entityType ?? declared?.signupEntityType ?? null;
    const installerQualifications = validInstallerQualifications(
      input.installerQualifications ?? existingProfile?.installerQualifications ?? [],
      categorySlugs as ProfessionalCategorySlug[],
      declaredEntityType === "PRIVATE_INDIVIDUAL",
    );
    // Registro F-gas: non inviato = quello salvato; sparisce senza Climatizzazione o Elettrodomestici.
    const fgasRegistrationNumber = validFgasNumber(
      input.fgasRegistrationNumber ?? existingProfile?.fgasRegistrationNumber,
      categorySlugs as ProfessionalCategorySlug[],
    );
    // Traslochi e sgomberi (docs/changelog/2026-12-23-traslochi-senza-partita-iva.md):
    // il numero dell'Albo solo con partita IVA, e solo le prestazioni che può offrire.
    const isPrivate = declaredEntityType === "PRIVATE_INDIVIDUAL";
    const wasteRegisterNumber = validWasteRegisterNumber(
      input.wasteRegisterNumber ?? existingProfile?.wasteRegisterNumber,
      categorySlugs as ProfessionalCategorySlug[],
      isPrivate,
    );
    const services = allowedMovingServices(input.services, { isPrivate, wasteRegisterNumber }, (service) => isMovingService(service, categorySlugs));
    // Niente contatti nei testi del profilo: il cliente li avrebbe prima del
    // preventivo accettato (docs/changelog/2026-12-09-contatti-bloccati-ovunque.md).
    const contactProblem = profileTextContactMessage([
      { label: "Nome dell'attività", value: input.businessName },
      { label: "Descrizione", value: input.bio },
      { label: "Certificazioni", value: input.certifications },
      ...input.services.map((service) => ({ label: `Prestazione: ${service.name}`, value: service.name })),
      ...(input.spokenLanguages ?? []).map((language) => ({ label: "Lingue parlate", value: language })),
    ]);
    if (contactProblem) throw new BadRequestException(contactProblem);
    // Un privato senza partita IVA non può avere il nome di una società
    // (collaudo A-11, M-03): ai clienti comparirebbe "Privato" accanto a "S.R.L.".
    if (looksLikeCompanyName(input.businessName) && declaredEntityType === "PRIVATE_INDIVIDUAL") {
      throw new BadRequestException(
        "Da privato senza partita IVA il nome non può essere quello di una società (S.R.L. o simili). Toglila, oppure cambia il tipo di attività in Dati fiscali.",
      );
    }
    // Alla creazione senza un'immagine scelta, il profilo pubblico parte
    // dalla foto dell'account (quella di Google, se registrato con Google).
    const accountImageUrl =
      isFirstTimeCreation && !input.imageUrl
        ? ((await this.prisma.user.findUnique({ where: { id: userId }, select: { imageUrl: true } }))?.imageUrl ?? undefined)
        : undefined;

    // Dichiarazione di responsabilità (docs/CHANGELOG.md §158): senza la
    // versione attuale già accettata, il salvataggio richiede la casella.
    const declarationAlreadyAccepted = existingProfile?.profileDeclarationVersion === PROFILE_DECLARATION_VERSION;
    if (!options.byOperator && !declarationAlreadyAccepted && !input.profileDeclarationAccepted) {
      throw new BadRequestException("Per salvare il profilo conferma la dichiarazione sui dati inseriti.");
    }
    const declarationData =
      input.profileDeclarationAccepted && !options.byOperator
        ? { profileDeclarationAcceptedAt: new Date(), profileDeclarationVersion: PROFILE_DECLARATION_VERSION }
        : {};
    // Il professionista invitato salva per la prima volta il profilo creato
    // dall'operatore: entra in ricerca e riceve le richieste aperte in zona.
    const activatesInvite = !options.byOperator && !!existingProfile?.invitePendingAt;
    const inviteData = activatesInvite ? { invitePendingAt: null } : {};

    const profile = await this.prisma.professionalProfile.upsert({
      where: { userId },
      update: {
        categoryId: primaryCategoryId,
        extraCategories: { set: extraCategoryIds },
        categoryOrder: categorySlugs,
        subTags,
        businessName: input.businessName,
        city: input.city,
        address: input.address,
        // Senza indirizzo non c'è una sede da mostrare.
        publicOffice: input.publicOffice === undefined ? undefined : input.publicOffice && Boolean(input.address?.trim()),
        latitude,
        longitude,
        bio: input.bio,
        remoteAvailable: input.remoteAvailable,
        // undefined = non inviata in questo salvataggio: Prisma la ignora e
        // lascia il valore esistente invariato, non la azzera.
        imageUrl: input.imageUrl,
        portfolioUrls: input.portfolioUrls,
        spokenLanguages: input.spokenLanguages,
        yearsOfExperience: input.yearsOfExperience ?? null,
        certifications: input.certifications,
        installerQualifications,
        fgasRegistrationNumber,
        wasteRegisterNumber,
        hasLiabilityInsurance: input.hasLiabilityInsurance,
        cancellationNoticeHours: input.cancellationNoticeHours,
        lateCancelKeepsDeposit: input.lateCancelKeepsDeposit,
        ...declarationData,
        ...inviteData,
      },
      create: {
        userId,
        categoryId: primaryCategoryId,
        extraCategories: { connect: extraCategoryIds },
        categoryOrder: categorySlugs,
        subTags,
        businessName: input.businessName,
        city: input.city,
        address: input.address,
        // Senza indirizzo non c'è una sede da mostrare.
        publicOffice: input.publicOffice === undefined ? undefined : input.publicOffice && Boolean(input.address?.trim()),
        latitude,
        longitude,
        bio: input.bio,
        remoteAvailable: input.remoteAvailable,
        imageUrl: input.imageUrl || accountImageUrl,
        portfolioUrls: input.portfolioUrls,
        spokenLanguages: input.spokenLanguages,
        yearsOfExperience: input.yearsOfExperience ?? null,
        certifications: input.certifications,
        installerQualifications,
        fgasRegistrationNumber,
        wasteRegisterNumber,
        hasLiabilityInsurance: input.hasLiabilityInsurance,
        cancellationNoticeHours: input.cancellationNoticeHours,
        lateCancelKeepsDeposit: input.lateCancelKeepsDeposit,
        ...declarationData,
        ...(options.byOperator ? { invitePendingAt: new Date() } : {}),
      },
      include: { category: true, extraCategories: true },
    });
    // Quartiere della posizione pubblica, se è cambiata: dopo il salvataggio, senza farlo aspettare.
    void this.cityAreaService?.refresh(profile);

    // Lista prestazioni sostituita per intero ad ogni salvataggio (nessun
    // editing granulare per singola voce): coerente con la scala attesa
    // (poche voci a professionista), molto più semplice che diffare la
    // lista esistente contro quella inviata.
    // In un'unica transazione (docs/CHANGELOG.md §287): un errore a metà non lascia il profilo senza prestazioni.
    await this.prisma.$transaction([
      this.prisma.professionalService.deleteMany({ where: { professionalProfileId: profile.id } }),
      this.prisma.professionalService.createMany({
        data: services.map((service) => ({
          professionalProfileId: profile.id,
          name: service.name.trim(),
          priceMinEurCents: service.priceMinEurCents ?? null,
          priceMaxEurCents: service.priceMaxEurCents ?? null,
          priceUnit: service.priceUnit ?? "JOB",
          // Solo un mestiere che il profilo ha davvero.
          categorySlug: service.categorySlug && input.categorySlugs.includes(service.categorySlug) ? service.categorySlug : null,
        })),
      }),
    ]);
    const savedServices = await this.prisma.professionalService.findMany({ where: { professionalProfileId: profile.id } });

    // Badge "Verificato" (docs/CHANGELOG.md §200): il controllo valeva per il
    // nome dell'attività di prima, quindi si toglie se il nome cambia davvero;
    // maiuscole e spazi non contano (docs/changelog/2026-12-22-bollino-tolto-nome-maiuscole.md).
    if (existingProfile && !sameBusinessName(existingProfile.businessName, profile.businessName)) {
      await this.professionalVerificationService.revokeAfterOwnChange(
        profile.id,
        userId,
        "Hai cambiato il nome dell'attività: dobbiamo ricontrollare i tuoi dati.",
      );
    }

    // Babysitter o Dogsitter (anche appena aggiunti): le foto dei Lavori fatti non ancora
    // guardate passano dal controllo, in sottofondo (docs/changelog/2026-12-17-mestieri-di-cura-migliorie.md).
    if ([profile.category.slug, ...profile.extraCategories.map((category) => category.slug)].some(isCareCategory)) {
      this.carePortfolioCheck?.checkInBackground(profile.id);
    }

    // Coinvolgimento nei confronti delle richieste guidate già aperte in
    // zona (CLAUDE.md §14, STEP 4) — solo alla primissima creazione del
    // profilo: non esiste in questo progetto un vero flusso di verifica
    // admin da usare come innesco (ProfessionalProfile.verified non è mai
    // impostato da nessuna parte), quindi il momento reale in cui un
    // professionista diventa eleggibile per ricerca/fan-out è proprio la
    // creazione del profilo, coerente con come funziona già oggi il resto
    // del sistema.
    if (isFirstTimeCreation) {
      // Primo mese gratis per tutti (docs/CHANGELOG.md §161).
      await this.subscriptionsService.ensureTrial(profile.id);
      // Orari di partenza nell'agenda (docs/CHANGELOG.md §364): non devono
      // mai bloccare il salvataggio del profilo.
      try {
        await this.agendaService.applyStarterHours(profile.id, profile.remoteAvailable, [
          profile.category.slug,
          ...profile.extraCategories.map((category) => category.slug),
        ]);
      } catch (err) {
        this.logger.error(`Orari di partenza non messi per ${profile.id}`, err instanceof Error ? err.stack : String(err));
      }
    }
    // Categorie aggiunte a un profilo già attivo (docs/CHANGELOG.md §217):
    // riceve anche le richieste aperte di quelle categorie, solo quelle.
    const profileCategoryIds = [profile.categoryId, ...profile.extraCategories.map((category) => category.id)];
    const previousCategoryIds = existingProfile ? [existingProfile.categoryId, ...existingProfile.extraCategories.map((category) => category.id)] : [];
    const addedCategoryIds = profileCategoryIds.filter((id) => !previousCategoryIds.includes(id));
    const isActiveProfile = !!existingProfile && !existingProfile.invitePendingAt && !options.byOperator;
    // Prestazioni o numero dell'Albo cambiati: in "Traslochi e sgomberi" può
    // ora fare richieste che prima non riceveva. Quelle già avute non si ripetono.
    const movingCategoryIds = [profile.category, ...profile.extraCategories].filter((category) => category.slug === MOVING_CATEGORY).map((category) => category.id);
    const matchCategoryIds =
      (isFirstTimeCreation && !options.byOperator) || activatesInvite ? profileCategoryIds : isActiveProfile ? [...new Set([...addedCategoryIds, ...movingCategoryIds])] : [];
    if (matchCategoryIds.length > 0) {
      await this.guidedRequestsService.matchNewProfileToOpenRequests({
        id: profile.id,
        userId,
        categoryIds: matchCategoryIds,
        latitude: profile.latitude,
        longitude: profile.longitude,
        engagementRadiusKm: profile.engagementRadiusKm,
        urgentEngagementRadiusKm: profile.urgentEngagementRadiusKm,
        remoteAvailable: profile.remoteAvailable,
      });
    } else if (isActiveProfile) {
      // Prestazioni o descrizione cambiate: le richieste in attesa di un mestiere
      // che ora dichiara (docs/changelog/2026-11-17-richieste-in-attesa.md).
      await this.guidedRequestsService.matchProfileToWaitingTrades(profile.id);
    }

    const savedFiscal = await this.prisma.professionalFiscalProfile.findUnique({ where: { professionalProfileId: profile.id }, select: { stripePayoutsEnabled: true, entityType: true } });
    return {
      id: profile.id,
      businessName: profile.businessName,
      categorySlug: profile.category.slug,
      categoryLabel: profile.category.label,
      categorySlugs: profileCategories(profile).map((category) => category.slug),
      city: profile.city,
      address: profile.address,
      publicOffice: profile.publicOffice,
      latitude: profile.latitude,
      longitude: profile.longitude,
      bio: profile.bio,
      subTags: profile.subTags,
      verified: profile.verified,
      verificationRequestedAt: profile.verificationRequestedAt?.toISOString() ?? null,
      remoteAvailable: profile.remoteAvailable,
      cancellationNoticeHours: profile.cancellationNoticeHours,
      lateCancelKeepsDeposit: profile.lateCancelKeepsDeposit,
      imageUrl: profile.imageUrl,
      coverImageUrl: profile.coverImageUrl,
      coverPreset: profile.coverPreset,
      portfolioUrls: profile.portfolioUrls,
      portfolioPendingUrls: pendingPortfolioUrls(profileCategories(profile).map((category) => category.slug), profile.portfolioUrls, profile.portfolioCheckedUrls),
      services: mapServices(savedServices),
      engagementRadiusKm: profile.engagementRadiusKm,
      urgentEngagementRadiusKm: profile.urgentEngagementRadiusKm,
      spokenLanguages: profile.spokenLanguages,
      yearsOfExperience: profile.yearsOfExperience,
      certifications: profile.certifications,
      installerQualifications: profile.installerQualifications,
      fgasRegistrationNumber: profile.fgasRegistrationNumber,
      wasteRegisterNumber: profile.wasteRegisterNumber,
      hasLiabilityInsurance: profile.hasLiabilityInsurance,
      profileDeclarationAccepted: profile.profileDeclarationVersion === PROFILE_DECLARATION_VERSION,
      defaultPaymentOffer: quotePaymentOffer({ paymentOptions: profile.defaultPaymentOptions, depositPercent: profile.defaultDepositPercent }),
      stripeVerified: stripeVerified(savedFiscal),
      identityVerificationNeeded: identityVerificationNeeded(profile),
      clauseApprovalNeeded: clauseApprovalNeeded(profile, savedFiscal?.entityType),
    };
  }

  /** La copertina si aggiunge a un profilo già salvato (docs/changelog/2026-11-13-copertina-profilo.md). */
  /** Babysitter o Dogsitter tra i mestieri salvati (per il controllo delle foto dei Lavori fatti). */
  async isCareProfessional(userId: string): Promise<boolean> {
    const profile = await this.prisma.professionalProfile.findUnique({
      where: { userId },
      select: { category: { select: { slug: true } }, extraCategories: { select: { slug: true } } },
    });
    if (!profile) return false;
    return [profile.category.slug, ...profile.extraCategories.map((category) => category.slug)].some(isCareCategory);
  }

  async assertHasProfile(userId: string): Promise<void> {
    const profile = await this.prisma.professionalProfile.findUnique({ where: { userId }, select: { id: true } });
    if (!profile) throw new BadRequestException("Salva prima il profilo, poi aggiungi la copertina.");
  }

  async updateMyCover(userId: string, cover: { coverImageUrl: string | null; coverPreset: string | null }): Promise<void> {
    await this.prisma.professionalProfile.update({ where: { userId }, data: cover });
  }

  async updateMyImage(userId: string, imageUrl: string): Promise<void> {
    // "Immagine profilo" è la prima sezione del form in /dashboard/profilo:
    // un professionista alla primissima configurazione può naturalmente
    // provare a caricare la foto prima ancora di aver compilato e salvato il
    // resto (nessuna riga ProfessionalProfile ancora). In quel caso non c'è
    // nulla su cui persistere subito l'URL — non è un errore da bloccare con
    // "Completa prima il tuo profilo professionista" (bug reale segnalato
    // dall'utente: appariva anche se stava letteralmente completando il
    // profilo in quel momento), semplicemente non c'è ancora un profilo:
    // l'URL resta nello stato del form e viene incluso nel primo salvataggio
    // vero e proprio (vedi `imageUrl` in professionalProfileSchema).
    const profile = await this.prisma.professionalProfile.findUnique({ where: { userId }, select: { id: true } });
    if (!profile) return;
    await this.prisma.professionalProfile.update({ where: { userId }, data: { imageUrl } });
  }

  /**
   * Aggiorna i due raggi di ingaggio (standard/urgente) del professionista
   * autenticato — editabili separatamente dal resto del profilo
   * (EngagementRadiusMap in /dashboard/profilo ha un proprio bottone
   * "Salva"). Il range (1-50 km standard, 1-25 urgente) è già validato da updateEngagementRadiusSchema
   * (ZodValidationPipe, stessa fonte di verità usata da ogni altro endpoint
   * di questo modulo) prima che l'input arrivi qui — nessuna doppia
   * validazione nel service.
   */
  async updateEngagementRadius(userId: string, input: UpdateEngagementRadiusInput): Promise<{ engagementRadiusKm: number; urgentEngagementRadiusKm: number }> {
    await this.requireMyProfileId(userId);
    const updated = await this.prisma.professionalProfile.update({
      where: { userId },
      data: {
        engagementRadiusKm: input.engagementRadiusKm,
        urgentEngagementRadiusKm: input.urgentEngagementRadiusKm,
      },
      select: { engagementRadiusKm: true, urgentEngagementRadiusKm: true },
    });
    return updated;
  }

  /**
   * "Metti in pausa" fino a un giorno, o "Riprendi ora" con `until: null`
   * (collaudo C-16). Nella pausa niente richieste, prenotazioni né ricerca;
   * i lavori già fissati restano (`professionalRestrictions`).
   */
  async setAway(userId: string, input: SetAwayInput, now = new Date()): Promise<{ awayUntil: string | null }> {
    await this.requireMyProfileId(userId);
    let awayUntil: Date | null = null;
    if (input.until) {
      awayUntil = new Date(`${input.until}T00:00:00.000Z`);
      const today = wallClockToday(now).getTime();
      if (Number.isNaN(awayUntil.getTime()) || awayUntil.getTime() <= today) {
        throw new BadRequestException("Scegli un giorno da domani in poi.");
      }
      if (awayUntil.getTime() > today + MAX_AWAY_DAYS * 86_400_000) {
        throw new BadRequestException(`La pausa dura al massimo ${MAX_AWAY_DAYS} giorni.`);
      }
    }
    // Data nuova: l'avviso del giorno prima torna da mandare.
    const profile = await this.prisma.professionalProfile.update({ where: { userId }, data: { awayUntil, awayReminderSentAt: null }, select: { id: true } });
    // "Riprendi ora": subito le richieste ancora aperte della sua zona, come a fine pausa (AwayService).
    if (!awayUntil) await this.guidedRequestsService.matchWhenVisible(profile.id);
    return { awayUntil: awayUntil?.toISOString() ?? null };
  }

  private async requireMyProfileId(userId: string): Promise<string> {
    const profile = await this.prisma.professionalProfile.findUnique({ where: { userId }, select: { id: true } });
    if (!profile) {
      throw new NotFoundException("Completa prima il tuo profilo professionista.");
    }
    return profile.id;
  }

  /**
   * Una visita al profilo pubblico (docs/CHANGELOG.md §147): contatore per
   * giorno, mai la singola visita né chi guarda. Non conta il proprietario
   * che guarda il proprio profilo né un profilo non visibile. Né un admin o
   * un account di prova che guarda, né il profilo di un account di prova
   * (docs/CHANGELOG.md §395).
   */
  async recordProfileView(professionalProfileId: string, viewerUserId: string | null, fromLink = false): Promise<void> {
    const profile = await this.prisma.professionalProfile.findUnique({
      where: { id: professionalProfileId },
      select: { userId: true, deletedAt: true, suspendedAt: true, isDemo: true, user: { select: { testAccountAt: true } } },
    });
    if (!profile || profile.deletedAt || profile.suspendedAt || profile.isDemo || profile.user.testAccountAt) return;
    if (viewerUserId && viewerUserId === profile.userId) return;
    if (viewerUserId) {
      const viewer = await this.prisma.user.findUnique({ where: { id: viewerUserId }, select: { role: true, testAccountAt: true } });
      if (viewer && (viewer.role === "ADMIN" || viewer.testAccountAt)) return;
    }
    const day = new Date();
    day.setUTCHours(0, 0, 0, 0);
    await this.prisma.profileViewDay.upsert({
      where: { professionalProfileId_day: { professionalProfileId, day } },
      create: { professionalProfileId, day, count: 1, linkCount: fromLink ? 1 : 0 },
      update: { count: { increment: 1 }, ...(fromLink ? { linkCount: { increment: 1 } } : {}) },
    });
  }

  /**
   * Numeri per la Home "Oggi" (docs/CHANGELOG.md §147, CLAUDE.md §8: "il
   * tuo profilo ha ricevuto 12 visite, la media di categoria+zona è 28"):
   * tempo medio di risposta, recensioni e visite degli ultimi 30 giorni,
   * confrontati con la media dei professionisti della stessa categoria e
   * città. Medie `null` se in zona non c'è nessun altro con cui confrontarsi.
   */
  async getMyInsights(userId: string): Promise<ProfessionalInsights> {
    const professionalProfileId = await this.requireMyProfileId(userId);
    const me = await this.prisma.professionalProfile.findUniqueOrThrow({
      where: { id: professionalProfileId },
      select: {
        categoryId: true,
        city: true,
        category: { select: { id: true, slug: true, label: true } },
        extraCategories: { select: { id: true, slug: true, label: true } },
        categoryOrder: true,
        metrics: { select: { avgResponseTimeMinutes: true } },
        latitude: true,
        longitude: true,
        engagementRadiusKm: true,
      },
    });
    // Confronto con chi in città condivide almeno una delle sue categorie
    // (principale o aggiuntiva, docs/CHANGELOG.md §217).
    const myCategoryIds = [me.categoryId, ...me.extraCategories.map((category) => category.id)];
    // Visite contate dal lancio (docs/CHANGELOG.md §395): le prove di prima non si mescolano.
    const since30 = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    since30.setUTCHours(0, 0, 0, 0);
    const since = daySinceLaunch(since30, countingFrom());
    const peers = await this.prisma.professionalProfile.findMany({
      where: {
        id: { not: professionalProfileId },
        OR: [{ categoryId: { in: myCategoryIds } }, { extraCategories: { some: { id: { in: myCategoryIds } } } }],
        city: { equals: me.city, mode: "insensitive" },
        deletedAt: null,
        suspendedAt: null,
        isDemo: false,
        user: COUNTED_USER,
      },
      select: { id: true, metrics: { select: { avgResponseTimeMinutes: true } } },
    });
    const [myViews, peerViews, reviews] = await Promise.all([
      this.prisma.profileViewDay.aggregate({ where: { professionalProfileId, day: { gte: since } }, _sum: { count: true } }),
      peers.length > 0
        ? this.prisma.profileViewDay.aggregate({ where: { professionalProfileId: { in: peers.map((p) => p.id) }, day: { gte: since } }, _sum: { count: true } })
        : Promise.resolve({ _sum: { count: 0 } }),
      this.prisma.review.aggregate({
        where: { hiddenAt: null, booking: { professionalProfileId } },
        _avg: { rating: true },
        _count: { _all: true },
      }),
    ]);
    const peerResponseTimes = peers.map((p) => p.metrics?.avgResponseTimeMinutes).filter((v): v is number => typeof v === "number");
    const chatTimes = await this.chatReplyTimes([professionalProfileId, ...peers.map((p) => p.id)], since);
    const myChat = chatTimes.get(professionalProfileId) ?? null;
    const peerChat = peers.map((p) => chatTimes.get(p.id)).filter((v): v is number => typeof v === "number");
    const round = (value: number) => Math.round(value);
    const farRequests = await this.farRequestsHintFor(professionalProfileId, me);
    return {
      areaLabel: `${profileCategories(me)
        .map((category) => category.label)
        .join(", ")} a ${me.city}`,
      areaCategories: profileCategories(me).map((category) => category.label),
      areaCity: me.city,
      areaProfessionals: peers.length,
      avgResponseTimeMinutes: me.metrics?.avgResponseTimeMinutes != null ? round(me.metrics.avgResponseTimeMinutes) : null,
      areaAvgResponseTimeMinutes:
        peerResponseTimes.length > 0 ? round(peerResponseTimes.reduce((sum, v) => sum + v, 0) / peerResponseTimes.length) : null,
      rating: reviews._count._all > 0 && reviews._avg.rating != null ? Math.round(reviews._avg.rating * 10) / 10 : null,
      reviewCount: reviews._count._all,
      profileViews30d: myViews._sum.count ?? 0,
      areaAvgProfileViews30d: peers.length > 0 ? round((peerViews._sum.count ?? 0) / peers.length) : null,
      chatReplyMinutes: myChat !== null ? round(myChat) : null,
      areaChatReplyMinutes: peerChat.length > 0 ? round(peerChat.reduce((sum, v) => sum + v, 0) / peerChat.length) : null,
      farRequests,
    };
  }

  /**
   * Le richieste standard arrivate in automatico negli ultimi
   * FAR_REQUESTS_WINDOW_DAYS giorni e ormai chiuse per lui, con la distanza:
   * se lascia senza risposta quasi tutte quelle lontane, Oggi gli suggerisce
   * di restringere la zona (farRequestsHint,
   * docs/changelog/2026-12-15-zona-di-lavoro-35-km.md). Dal lancio e senza
   * clienti di prova (CLAUDE.md §5 punto 17). Solo un suggerimento: un errore
   * qui non deve mai fermare gli altri numeri di Oggi.
   */
  private async farRequestsHintFor(
    professionalProfileId: string,
    me: { latitude: number; longitude: number; engagementRadiusKm: number },
  ): Promise<FarRequestsHint | null> {
    if (me.latitude === 0 && me.longitude === 0) return null;
    try {
      const since = sinceLaunch(new Date(Date.now() - FAR_REQUESTS_WINDOW_DAYS * 24 * 60 * 60 * 1000), countingFrom());
      const leads = await this.prisma.lead.findMany({
        where: {
          professionalProfileId,
          createdAt: { gte: since },
          // Dalla bacheca le ha prese lui: non sono arrivate per la zona.
          fromBoardAt: null,
          // Solo le richieste mandate a tutti, standard, a domicilio: è il raggio delle standard che si suggerisce di cambiare.
          guidedRequest: {
            isUrgent: false,
            professionalProfileId: null,
            chosenProfileIds: { isEmpty: true },
            OR: [{ serviceMode: null }, { serviceMode: { not: "ONLINE" } }],
            client: COUNTED_USER,
          },
        },
        select: {
          status: true,
          guidedRequest: {
            select: {
              city: true,
              matchLatitude: true,
              matchLongitude: true,
              quotes: { where: { professionalProfileId }, select: { id: true }, take: 1 },
            },
          },
        },
        take: 500,
      });
      const closed: ClosedLeadDistance[] = [];
      for (const lead of leads) {
        const answered = lead.status === "CONVERTED" || lead.guidedRequest.quotes.length > 0;
        // Ancora aperta e senza preventivo: non si sa ancora.
        if (!answered && lead.status !== "EXPIRED" && lead.status !== "DECLINED") continue;
        const comune = findComuneByName(lead.guidedRequest.city);
        if (!comune) continue;
        const match = workAreaMatch(me, requestMatchPoint(comune, lead.guidedRequest));
        if (match) closed.push({ distanceKm: match.distanceKm, answered });
      }
      return farRequestsHint(me.engagementRadiusKm, closed);
    } catch (error) {
      this.logger.warn(`Suggerimento sulla zona non calcolato: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  }

  /**
   * "Risposta in chat" di ogni professionista dal `since` (dal lancio, senza
   * account di prova, CLAUDE.md §5 punto 17): valore di mezzo dei minuti tra
   * il messaggio del cliente e la sua risposta, solo con almeno
   * CHAT_REPLY_MIN_SAMPLES risposte (docs/changelog/2026-11-18-oggi-ti-stanno-aspettando.md).
   */
  private async chatReplyTimes(professionalProfileIds: string[], since: Date): Promise<Map<string, number>> {
    const events = await this.prisma.conversationEvent.findMany({
      where: { professionalProfileId: { in: professionalProfileIds }, createdAt: { gte: since }, guidedRequest: { client: COUNTED_USER } },
      orderBy: { createdAt: "asc" },
      select: { professionalProfileId: true, guidedRequestId: true, actor: true, automatic: true, hiddenAt: true, createdAt: true },
    });
    const byThread = new Map<string, { profileId: string; events: ChatTurnEvent[] }>();
    for (const event of events) {
      const key = `${event.professionalProfileId}:${event.guidedRequestId}`;
      const thread = byThread.get(key) ?? { profileId: event.professionalProfileId, events: [] };
      thread.events.push({ actor: event.actor, automatic: event.automatic, hidden: event.hiddenAt !== null, createdAt: event.createdAt });
      byThread.set(key, thread);
    }
    const samples = new Map<string, number[]>();
    for (const thread of byThread.values()) {
      samples.set(thread.profileId, [...(samples.get(thread.profileId) ?? []), ...chatReplyMinutes(thread.events)]);
    }
    const result = new Map<string, number>();
    for (const [profileId, minutes] of samples) {
      const value = minutes.length >= CHAT_REPLY_MIN_SAMPLES ? median(minutes) : null;
      if (value !== null) result.set(profileId, value);
    }
    return result;
  }

  /**
   * Richieste e lavori del professionista. `recent` toglie lo storico (lavori
   * finiti e fermi da più di 3 mesi, `leadHistoryWhere`), che Richieste e
   * lavori carica a pezzi con `getMyLeadHistory`
   * (docs/changelog/2026-11-30-storico-a-pezzi.md). Senza, tutto come prima.
   */
  async getMyLeads(userId: string, opts: { recent?: boolean } = {}): Promise<ProfessionalLead[]> {
    const professionalProfileId = await this.requireMyProfileId(userId);
    const where: Prisma.LeadWhereInput = opts.recent
      ? { AND: [this.myLeadsWhere(professionalProfileId), { NOT: leadHistoryWhere(professionalProfileId, historyCutoff()) }] }
      : this.myLeadsWhere(professionalProfileId);
    return this.loadMyLeads(userId, professionalProfileId, where, {});
  }

  /**
   * Lo storico a pezzi, dal più recente: `before` è il cursore restituito dalla
   * pagina prima, `take` 0 dà solo il numero. `guidedRequestId` cerca una sola
   * richiesta (link dalle email e dalle notifiche verso un lavoro vecchio).
   */
  async getMyLeadHistory(
    userId: string,
    opts: { before?: string | null; take?: number; guidedRequestId?: string | null },
  ): Promise<ProfessionalLeadHistoryPage> {
    const professionalProfileId = await this.requireMyProfileId(userId);
    const history = leadHistoryWhere(professionalProfileId, historyCutoff());
    const base: Prisma.LeadWhereInput = { AND: [this.myLeadsWhere(professionalProfileId), history] };
    const take = Math.min(Math.max(opts.take ?? LEAD_HISTORY_PAGE, 0), LEAD_HISTORY_MAX_TAKE);
    const total = await this.prisma.lead.count({ where: base });
    if (take === 0) return { items: [], total, nextCursor: null };
    const filters: Prisma.LeadWhereInput[] = [base];
    if (opts.guidedRequestId) filters.push({ guidedRequestId: opts.guidedRequestId });
    const cursor = decodeHistoryCursor(opts.before);
    // Ordine stabile anche a parità di data: prima la data, poi l'id.
    if (cursor) filters.push({ OR: [{ createdAt: { lt: cursor.createdAt } }, { createdAt: cursor.createdAt, id: { lt: cursor.id } }] });
    const items = await this.loadMyLeads(userId, professionalProfileId, { AND: filters }, { take: take + 1, orderBy: [{ createdAt: "desc" }, { id: "desc" }] });
    const page = items.slice(0, take);
    const last = page[page.length - 1];
    return { items: page, total, nextCursor: items.length > take && last ? encodeHistoryCursor(last.createdAt, last.id) : null };
  }

  private myLeadsWhere(professionalProfileId: string): Prisma.LeadWhereInput {
    return {
      professionalProfileId,
      // Le richieste "eliminate" dal professionista restano nel database,
      // solo nascoste a lui (deleteLead, docs/CHANGELOG.md §143).
      hiddenByProfessionalAt: null,
      // Richiesta rimossa da un admin su segnalazione (docs/CHANGELOG.md §144).
      guidedRequest: { hiddenAt: null },
    };
  }

  private async loadMyLeads(
    userId: string,
    professionalProfileId: string,
    where: Prisma.LeadWhereInput,
    page: { take?: number; orderBy?: Prisma.LeadOrderByWithRelationInput[] },
  ): Promise<ProfessionalLead[]> {
    const leads = await this.prisma.lead.findMany({
      where,
      take: page.take,
      include: {
        guidedRequest: {
          include: {
            category: true,
            client: true,
            quotes: { where: { professionalProfileId }, include: { items: { orderBy: { position: "asc" } }, booking: true } },
            // Stato personale del professionista sulla scheda (docs/CHANGELOG.md §130).
            userStates: { where: { userId } },
          },
        },
      },
      orderBy: page.orderBy ?? { createdAt: "desc" },
    });

    // Quanti professionisti hanno già risposto alla stessa richiesta, su
    // quanti l'hanno ricevuta (docs/CHANGELOG.md §147, decisione esplicita
    // dell'utente): solo i numeri, mai chi sono né cosa hanno offerto. Due
    // query raggruppate per l'intera pagina, mai una per richiesta.
    const requestIds = [...new Set(leads.map((lead) => lead.guidedRequest.id))];
    const worker = await this.prisma.professionalProfile.findUnique({ where: { id: professionalProfileId }, select: { businessName: true, fiscalProfile: { select: { entityType: true } } } });
    const workerTraderStatus = publicTraderStatusOf(worker?.fiscalProfile?.entityType, worker?.businessName);
    const [leadCounts, quoteCounts] =
      requestIds.length > 0
        ? await Promise.all([
            this.prisma.lead.groupBy({ by: ["guidedRequestId"], where: { guidedRequestId: { in: requestIds } }, _count: { _all: true } }),
            this.prisma.quote.groupBy({
              by: ["guidedRequestId"],
              where: { guidedRequestId: { in: requestIds }, professionalProfileId: { not: professionalProfileId }, status: { not: "WITHDRAWN" } },
              _count: { _all: true },
            }),
          ])
        : [[], []];
    const leadsPerRequest = new Map(leadCounts.map((row) => [row.guidedRequestId, row._count._all]));
    // Richieste dirette a cui ha già scritto in chat: l'inoltro non partirà (§209).
    const chattedRequestIds = new Set(
      requestIds.length > 0
        ? (
            await this.prisma.conversationEvent.findMany({
              where: { guidedRequestId: { in: requestIds }, professionalProfileId, actor: "PROFESSIONAL", automatic: false },
              select: { guidedRequestId: true },
              distinct: ["guidedRequestId"],
            })
          ).map((row) => row.guidedRequestId)
        : [],
    );
    const otherQuotesPerRequest = new Map(quoteCounts.map((row) => [row.guidedRequestId, row._count._all]));
    // Colonna "Ultimo aggiornamento" (docs/changelog/2026-12-01-ultimo-aggiornamento.md).
    const lastEvents = await lastConversationEvents(this.prisma, requestIds, professionalProfileId);
    // Richieste in cui il cliente ha accettato il preventivo di un altro
    // professionista (docs/CHANGELOG.md §346): il preventivo di chi non è
    // stato scelto non resta "in attesa del cliente" per sempre.
    const takenByOthers = new Set(
      requestIds.length > 0
        ? (
            await this.prisma.booking.findMany({
              where: { guidedRequestId: { in: requestIds }, status: { not: "CANCELED" }, professionalProfileId: { not: professionalProfileId } },
              select: { guidedRequestId: true },
            })
          ).map((row) => row.guidedRequestId)
        : [],
    );
    return leads.map((lead) => {
      // quotes è filtrato per professionalProfileId nella query: al più una
      // voce (un professionista invia un solo preventivo per richiesta,
      // QuotesService.createOrUpdate aggiorna quello esistente invece di
      // crearne un secondo).
      const quote = lead.guidedRequest.quotes[0] ?? null;
      // Il più recente tra l'aggiornamento del lead stesso (es. rifiuto) e
      // quello del preventivo (invio/modifica) — "ultimo aggiornamento" per
      // l'ordinamento richiesto dall'utente deve riflettere qualunque delle
      // due cose sia successa più di recente.
      const updatedAt = quote && quote.updatedAt > lead.updatedAt ? quote.updatedAt : lead.updatedAt;
      // Scadenze del 17/12 (docs/changelog/2026-12-17-scadenze-richieste.md).
      const respondUntil = requestOpenUntil(lead.guidedRequest);
      return {
        id: lead.id,
        status: lead.status,
        declineNote: lead.declineNote,
        professionalNote: lead.professionalNote,
        priceEurCents: lead.priceEurCents,
        createdAt: lead.createdAt.toISOString(),
        updatedAt: updatedAt.toISOString(),
        lastUpdate: lastUpdateOf(lastEvents.get(lead.guidedRequest.id), "PROFESSIONAL"),
        // Scadenza del Lead (CLAUDE.md §14) — mai esposta all'UI prima
        // d'ora: richiesta esplicita dell'utente ("evidenziare quanto manca
        // alla scadenza della richiesta spinge a quotare in fretta").
        // `null` per un Lead senza scadenza (righe create prima di questa
        // funzionalità) o già scaduto/con preventivo (non più pertinente).
        expiresAt: lead.expiresAt ? lead.expiresAt.toISOString() : null,
        forwardAt:
          lead.guidedRequest.professionalProfileId === professionalProfileId &&
          lead.guidedRequest.forwardAt &&
          !lead.guidedRequest.forwardedAt &&
          !quote &&
          !chattedRequestIds.has(lead.guidedRequest.id)
            ? lead.guidedRequest.forwardAt.toISOString()
            : null,
        // Fino a quando si può rispondere (richiesta esplicita dell'utente,
        // docs/CHANGELOG.md §221): la scadenza della richiesta, finché non
        // hai ancora inviato un preventivo e la richiesta è aperta. Non per
        // le urgenti: lì resta la dicitura di prima (decisione dell'utente).
        otherProfessionalChosen: !quote && takenByOthers.has(lead.guidedRequest.id),
        respondUntil:
          lead.status === "PENDING" &&
          !lead.guidedRequest.isUrgent &&
          !quote &&
          !takenByOthers.has(lead.guidedRequest.id) &&
          lead.guidedRequest.status !== "CLOSED" &&
          respondUntil &&
          respondUntil.getTime() > Date.now()
            ? respondUntil.toISOString()
            : null,
        competitors: {
          responded: otherQuotesPerRequest.get(lead.guidedRequest.id) ?? 0,
          total: Math.max(0, (leadsPerRequest.get(lead.guidedRequest.id) ?? 1) - 1),
        },
        audience: leadAudience(lead.guidedRequest, professionalProfileId),
        quote: quote
          ? {
              id: quote.id,
              status: quote.status,
              // Data+ora di invio (richiesta esplicita dell'utente,
              // visibile sia al cliente che al professionista): già
              // esistente sullo schema (Quote.createdAt), qui solo esposta.
              sentAt: quote.createdAt.toISOString(),
              estimatedStartDate: quote.estimatedStartDate.toISOString(),
              // Fine della fascia (richiesta esplicita dell'utente: mostrare
              // tutta la fascia oraria, non solo l'inizio) — null se non nota.
              estimatedEndDate: quote.estimatedEndDate?.toISOString() ?? null,
              skippedDays: quote.skippedDays,
              arrivalTime: quote.arrivalTime,
              clientProposedDate: quote.clientProposedDate?.toISOString() ?? null,
              clientProposedEndDate: quote.clientProposedEndDate?.toISOString() ?? null,
              clientProposedNote: quote.clientProposedNote,
              // Nota del cliente senza cambio di data (docs/CHANGELOG.md §196).
              clientNote: quote.clientNote,
              rejectionNote: quote.status === "REJECTED" ? quote.rejectionNote : null,
              // Modi di pagamento offerti (docs/CHANGELOG.md §237), coi valori di serie per i preventivi vecchi.
              ...quotePaymentOffer(quote),
              // Tappe tra acconto e saldo (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md).
              stagePercents: quote.stagePercents ?? [],
              // Preavviso e acconto trattenuto scelti nel preventivo (docs/CHANGELOG.md §348).
              cancellationNoticeHours: quote.cancellationNoticeHours ?? DEFAULT_CANCELLATION_NOTICE_HOURS,
              lateCancelKeepsDeposit: quote.lateCancelKeepsDeposit,
              repeatEvery: isRecurringFrequency(quote.repeatEvery) ? quote.repeatEvery : null,
              resentAt: quote.resentAt?.toISOString() ?? null,
              // Nuovo preventivo dopo il rifiuto del cliente, fino alla
              // scadenza della richiesta contata dal suo invio
              // (docs/CHANGELOG.md §188).
              ...(() => {
                const { canResend, resendUntil } = quoteResendWindow({
                  quoteStatus: quote.status,
                  hasBooking: quote.booking !== null,
                  request: lead.guidedRequest,
                  clientDeleted: lead.guidedRequest.client.deletedAt !== null,
                });
                return { canResend, resendUntil: resendUntil?.toISOString() ?? null };
              })(),
              // Il preventivo già inviato, per mostrarlo al professionista
              // sulla propria dashboard invece del solo stato — richiesta
              // esplicita dell'utente ("dai la possibilità di vedere il
              // preventivo inviato... allo stesso professionista").
              items: quote.items.map((item) => ({
                id: item.id,
                name: item.name,
                priceMinEurCents: item.priceMinEurCents,
                priceMaxEurCents: item.priceMaxEurCents,
              })),
              notes: quote.notes,
              // Stato della prenotazione nata da questo preventivo (solo se
              // accettato), per lo stepper di stato anche lato professionista
              // (richiesta esplicita dell'utente: "stepper stile deliveroo
              // visualizzabile anche dall'account professionista, non solo
              // cliente") — stesso campo già esposto lato cliente
              // (GuidedRequestsService.listForClient).
              bookingStatus: quote.booking?.status ?? null,
              otherProfessionalChosen: quote.booking === null && takenByOthers.has(lead.guidedRequest.id),
            }
          : null,
        guidedRequest: {
          id: lead.guidedRequest.id,
          // Il mestiere chiesto, per una richiesta rimasta in attesa (docs/changelog/2026-11-17-richieste-in-attesa.md).
          categoryLabel: lead.guidedRequest.waitingTrade ?? lead.guidedRequest.category.label,
          // Per i mestieri a visite ripetute il preventivo offre il lavoro ricorrente (docs/changelog/2026-11-09-lavori-ricorrenti.md).
          categorySlug: lead.guidedRequest.category.slug,
          withdrawalApplies: noWithdrawalReason({ traderStatus: workerTraderStatus, categorySlug: lead.guidedRequest.category.slug, description: lead.guidedRequest.description }) === null,
          description: lead.guidedRequest.description,
          city: lead.guidedRequest.city,
          // Solo il nome finché il preventivo non è accettato, il cognome
          // si sblocca con la Booking come telefono e indirizzo
          // (docs/CHANGELOG.md §216).
          // Dopo l'accettazione, per un account senza nome, quello scritto nella richiesta:
          // prima il titolo restava "Cliente" con il nome nei dettagli (prova da utente nuovo,
          // docs/changelog/2026-11-05-prova-utente-nuovo.md). Prima dell'accettazione mai.
          clientName:
            clientNameForProfessional(lead.guidedRequest.client, quote?.booking != null) ??
            (quote?.booking != null
              ? clientNameForProfessional({ name: lead.guidedRequest.recipientName, surname: lead.guidedRequest.recipientSurname }, true)
              : null),
          // Data di nascita ed età non esposte al professionista, né prima
          // né dopo l'accettazione (decisione dell'utente, §216).
          clientDetailsUnlocked: quote?.booking != null,
          // Solo il fatto che il telefono è confermato, mai il numero (docs/changelog/2026-12-16-telefono-confermato.md).
          clientPhoneConfirmed: clientPhoneConfirmed(lead.guidedRequest.client, lead.guidedRequest.recipientPhone),
          // Babysitter e Dogsitter (docs/changelog/2026-12-17-mestieri-di-cura-incontro-emergenze.md).
          meetingMode: careMeetingMode(lead.guidedRequest.meetingMode),
          petDeclared: lead.guidedRequest.petDeclarationAt !== null,
          // Telefono/email/indirizzo NON esposti finché il preventivo non è
          // accettato — decisione di privacy ribaltata di nuovo su richiesta
          // esplicita dell'utente rispetto alla correzione precedente (che
          // li mostrava già dalla prima richiesta): "tutte le info relative
          // al cliente gli verranno visualizzate solo ad accettazione del
          // lavoro". Una volta creata la Booking, restano disponibili come
          // sempre su ProfessionalBooking/getMyBookings (recipientPhone,
          // street, ecc. — dati raccolti alla richiesta ma girati al
          // professionista solo con l'accettazione).
          // Foto profilo del cliente solo a preventivo accettato, come il
          // cognome (decisione dell'utente, docs/CHANGELOG.md §216).
          clientImageUrl: quote?.booking != null ? lead.guidedRequest.client.imageUrl : null,
          clientEmailVerified: lead.guidedRequest.client.emailVerifiedAt !== null,
          clientAccountDeleted: lead.guidedRequest.client.deletedAt !== null,
          photoUrls: lead.guidedRequest.photoUrls,
          serviceMode: lead.guidedRequest.serviceMode,
          isUrgent: lead.guidedRequest.isUrgent,
          timing: lead.guidedRequest.timing,
          // Valorizzati solo se la richiesta è nata da una fascia generica
          // dell'agenda (AvailabilitySlot.maxBookings > 1): il professionista
          // deve vedere subito per quale orario è stata richiesta.
          preferredDate: lead.guidedRequest.preferredDate?.toISOString().slice(0, 10) ?? null,
          preferredTimeSlot: lead.guidedRequest.preferredTimeSlot,
          // Cliente arrivato dal tuo link personale: non conta nei lavori
          // (docs/changelog/2026-11-08-canale-del-professionista.md).
          fromProfessionalLink: ownClientRequest(lead.guidedRequest, professionalProfileId),
          // Eliminata (o annullata prima del §343) dal cliente: "Ritirata dal cliente", non "Scaduta".
          withdrawnByClient:
            lead.guidedRequest.closedReason === "CANCELED_BY_CLIENT"
              ? { at: (lead.guidedRequest.deletedByClientAt ?? lead.guidedRequest.updatedAt).toISOString(), reason: lead.guidedRequest.withdrawReason }
              : null,
        },
        myState: toMyState(lead.guidedRequest.userStates?.[0]),
      };
    });
  }

  /**
   * Il professionista rifiuta una richiesta ricevuta prima di inviare un
   * preventivo (richiesta esplicita dell'utente: un pop-up con nota
   * facoltativa per il cliente) — consentito solo se non ha già inviato un
   * preventivo per questa richiesta (a quel punto si ritira il preventivo,
   * non si rifiuta più il lead — vedi QuotesService.withdraw).
   */
  async declineLead(userId: string, leadId: string, input: DeclineLeadInput): Promise<void> {
    const professionalProfileId = await this.requireMyProfileId(userId);

    const lead = await this.prisma.lead.findUnique({
      where: { id: leadId },
      include: { guidedRequest: true },
    });
    if (!lead || lead.professionalProfileId !== professionalProfileId) {
      throw new ForbiddenException("Questa richiesta non è tua.");
    }
    if (lead.status === "DECLINED") {
      throw new ForbiddenException("Hai già rifiutato questa richiesta.");
    }
    const existingQuote = await this.prisma.quote.findFirst({
      where: { guidedRequestId: lead.guidedRequestId, professionalProfileId },
    });
    if (existingQuote) {
      throw new ForbiddenException("Hai già inviato un preventivo per questa richiesta: ritiralo invece di rifiutare il lead.");
    }

    await this.timelineService.assertNoContactsInNotes(lead.guidedRequestId, professionalProfileId, [input.note]);
    await this.prisma.lead.update({
      where: { id: leadId },
      data: { status: "DECLINED", declineNote: input.note?.trim() || null },
    });

    await this.notificationsService.notify(lead.guidedRequest.clientId, "LEAD_DECLINED", {
      guidedRequestId: lead.guidedRequestId,
      professionalProfileId,
    });

    const declineNote = input.note?.trim() || null;
    await this.timelineService.log(
      lead.guidedRequestId,
      professionalProfileId,
      "PROFESSIONAL",
      `Il professionista ha rifiutato la richiesta.${declineNote ? ` Nota: "${declineNote}"` : ""}`,
    );

    // Espande subito verso il prossimo candidato in coda di riserva
    // (CLAUDE.md §14) — non serve aspettare il prossimo giro del job
    // schedulato quando si sa già ora che questo professionista non
    // risponderà: no-op se la coda è vuota.
    await this.guidedRequestsService.expandLeadQueue(lead.guidedRequestId);

    // Metriche di affidabilità (CLAUDE.md §15, evento 7): un rifiuto
    // esplicito è comunque un'azione del professionista, anche se non è la
    // "prima risposta" misurata dall'evento 2 (quella è solo l'invio di un
    // preventivo).
    await this.professionalMetricsService.touchActivity(professionalProfileId);
  }

  /**
   * "Elimina" dal menu della scheda in "Richieste ricevute" (docs/CHANGELOG.md
   * §143): consentito solo su una richiesta non più azionabile — scaduta,
   * rifiutata dal professionista, preventivo ritirato o rifiutato dal
   * cliente — oppure con l'account cliente eliminato. Stessa classificazione
   * di `classifyLeadStage` (apps/web) per gli stadi "scaduta"/"chiusa".
   *
   * Non cancella nulla (richiesta esplicita dell'utente: "nascondile, in modo
   * che un admin possa vederle"): valorizza `Lead.hiddenByProfessionalAt`,
   * la scheda sparisce da `getMyLeads` e resta visibile in /admin. Il Lead
   * conserva prezzo e metriche; la Quote e la GuidedRequest restano intatte
   * per il cliente. Silenzia anche le notifiche di quella richiesta per il
   * professionista: una notifica porterebbe a una scheda che non vede più.
   */
  async deleteLead(userId: string, leadId: string): Promise<void> {
    const professionalProfileId = await this.requireMyProfileId(userId);

    const lead = await this.prisma.lead.findUnique({
      where: { id: leadId },
      include: { guidedRequest: { include: { client: true } } },
    });
    if (!lead || lead.professionalProfileId !== professionalProfileId) {
      throw new ForbiddenException("Questa richiesta non è tua.");
    }
    const clientAccountDeleted = lead.guidedRequest.client.deletedAt !== null;
    const leadClosed = lead.status === "EXPIRED" || lead.status === "DECLINED";
    if (!clientAccountDeleted && !leadClosed) {
      const closedQuote = await this.prisma.quote.findFirst({
        where: { guidedRequestId: lead.guidedRequestId, professionalProfileId, status: { in: ["WITHDRAWN", "REJECTED"] } },
        select: { id: true },
      });
      if (!closedQuote) {
        throw new ForbiddenException("Puoi eliminare solo una richiesta scaduta o chiusa.");
      }
    }

    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.lead.update({ where: { id: leadId }, data: { hiddenByProfessionalAt: now } }),
      this.prisma.guidedRequestUserState.upsert({
        where: { userId_guidedRequestId: { userId, guidedRequestId: lead.guidedRequestId } },
        create: { userId, guidedRequestId: lead.guidedRequestId, mutedAt: now },
        update: { mutedAt: now },
      }),
    ]);
  }

  /**
   * Nota privata del professionista su una richiesta ricevuta, mai vista dal
   * cliente (`/dashboard/richieste`) — a differenza di
   * `BookingsService.updateProfessionalNote`, valorizzabile fin dalla
   * ricezione del lead, prima ancora che esista un preventivo/prenotazione.
   */
  async updateLeadNote(userId: string, leadId: string, note: string): Promise<{ leadId: string; professionalNote: string | null }> {
    const professionalProfileId = await this.requireMyProfileId(userId);

    const lead = await this.prisma.lead.findUnique({ where: { id: leadId } });
    if (!lead || lead.professionalProfileId !== professionalProfileId) {
      throw new ForbiddenException("Questa richiesta non è tua.");
    }

    const trimmed = note.trim();
    const updated = await this.prisma.lead.update({
      where: { id: leadId },
      data: { professionalNote: trimmed || null },
    });
    return { leadId, professionalNote: updated.professionalNote };
  }

  async getMyBookings(userId: string): Promise<ProfessionalBooking[]> {
    const professionalProfileId = await this.requireMyProfileId(userId);
    const fiscal = await this.prisma.professionalFiscalProfile.findUnique({ where: { professionalProfileId }, select: ENTITY_TYPE_HISTORY_SELECT });

    // Ascendente (prossima prima): un'agenda operativa deve mostrare
    // l'appuntamento più vicino in cima, non il più lontano — bug reale,
    // l'ordinamento discendente precedente mostrava per primo l'impegno più
    // lontano nel futuro. La UI (/dashboard) raggruppa poi per giorno e
    // separa prossime/storico, questo endpoint resta la lista grezza.
    const rows = await this.prisma.booking.findMany({
      where: { professionalProfileId },
      include: {
        client: true,
        // guidedRequest solo se la prenotazione viene da un preventivo
        // accettato (Booking.quoteId): porta l'indirizzo preciso indicato
        // dal cliente nella richiesta, più descrizione e foto del lavoro
        // (richiesta esplicita dell'utente, visibili al click su una
        // prenotazione in agenda). Le prenotazioni dirette da agenda
        // (bookAgendaSlot) non hanno una Quote/GuidedRequest collegata,
        // tutti questi campi restano null/[] in quel caso.
        quote: {
          include: {
            items: { orderBy: { position: "asc" } },
            guidedRequest: { select: { address: true, description: true, photoUrls: true, serviceMode: true, category: { select: { slug: true, label: true } } } },
            invoiceRequest: true,
          },
        },
        finalItems: { orderBy: { position: "asc" } },
        extraItems: { orderBy: { proposedAt: "asc" } },
        dayLogs: { orderBy: { date: "asc" }, select: { date: true, note: true, photoUrls: true } },
        issue: true,
        // Tappe del pagamento (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md).
        jobPayment: { include: { stages: { orderBy: { number: "asc" } } } },
        courtesyDocument: { select: COURTESY_DOCUMENT_FIELDS },
        // Visite di un lavoro ricorrente dopo la prima: preventivo e richiesta della serie
        // (docs/changelog/2026-11-09-lavori-ricorrenti.md).
        recurringJob: {
          include: {
            quote: {
              include: {
                items: { orderBy: { position: "asc" } },
                guidedRequest: { select: { address: true, description: true, photoUrls: true, serviceMode: true, category: { select: { slug: true, label: true } } } },
                invoiceRequest: true,
              },
            },
          },
        },
      },
      orderBy: { scheduledAt: "asc" },
    });
    const bookings = rows.map((row) => ({ ...row, ownQuote: row.quote, quote: row.quote ?? row.recurringJob?.quote ?? null }));

    // Nota privata del professionista unificata con quella di
    // `/dashboard/richieste` (richiesta esplicita dell'utente, vedi
    // `BookingsService.updateProfessionalNote`): `Lead.professionalNote` è
    // la fonte di verità per ogni prenotazione nata da una GuidedRequest,
    // recuperata qui in un'unica query batch (mai una per prenotazione,
    // stesso principio anti-N+1 già seguito altrove in questo file) invece
    // della colonna `Booking.professionalNote`, ormai di sola lettura per
    // quel caso (resta scritta solo per le prenotazioni dirette da agenda
    // pubblica, senza GuidedRequest).
    const guidedRequestIds = bookings.map((b) => b.quote?.guidedRequestId).filter((id): id is string => Boolean(id));
    const leadNoteByGuidedRequestId = new Map<string, string | null>();
    if (guidedRequestIds.length > 0) {
      const leads = await this.prisma.lead.findMany({
        where: { professionalProfileId, guidedRequestId: { in: guidedRequestIds } },
        select: { guidedRequestId: true, professionalNote: true },
      });
      for (const lead of leads) leadNoteByGuidedRequestId.set(lead.guidedRequestId, lead.professionalNote);
    }
    // Ultima segnalazione "Qualcosa è andato male" per lavoro (§197), una
    // sola query per tutte le prenotazioni.
    const problemReportByGuidedRequestId = new Map<string, { reason: string; status: "OPEN" | "RESOLVED" | "DISMISSED"; createdAt: string }>();
    if (guidedRequestIds.length > 0) {
      const reports = await this.prisma.contentReport.findMany({
        where: {
          reporterId: userId,
          targetType: "GUIDED_REQUEST",
          targetId: { in: guidedRequestIds },
          reason: { startsWith: PROFESSIONAL_JOB_PROBLEM_REPORT_PREFIX },
        },
        orderBy: { createdAt: "desc" },
        select: { targetId: true, reason: true, status: true, createdAt: true },
      });
      for (const report of reports) {
        if (problemReportByGuidedRequestId.has(report.targetId)) continue;
        problemReportByGuidedRequestId.set(report.targetId, {
          reason: report.reason.slice(PROFESSIONAL_JOB_PROBLEM_REPORT_PREFIX.length),
          status: report.status,
          createdAt: report.createdAt.toISOString(),
        });
      }
    }

    // Promemoria al cliente degli appuntamenti da venire: consegnato o letto
    // su WhatsApp, oppure mandato per email (Luca, 29/10/2026,
    // docs/changelog/2026-10-28-promemoria-whatsapp.md). Una query sola.
    const upcomingIds = bookings.filter((b) => b.status === "CONFIRMED" && b.scheduledAt.getTime() > wallClockNow().getTime()).map((b) => b.id);
    const whatsAppReminderByBooking = new Map<string, { status: "SENT" | "DELIVERED" | "READ"; at: Date }>();
    if (upcomingIds.length > 0) {
      const rows = await this.prisma.outboundMessage.findMany({
        where: { bookingId: { in: upcomingIds }, type: "BOOKING_REMINDER_CLIENT", status: { in: ["SENT", "DELIVERED", "READ"] }, NOT: { idempotencyKey: { contains: ":spostato:" } } },
        orderBy: { createdAt: "asc" },
        select: { bookingId: true, status: true, sentAt: true, deliveredAt: true, readAt: true, createdAt: true },
      });
      for (const row of rows) {
        if (!row.bookingId || (row.status !== "SENT" && row.status !== "DELIVERED" && row.status !== "READ")) continue;
        const at = row.readAt ?? row.deliveredAt ?? row.sentAt ?? row.createdAt;
        whatsAppReminderByBooking.set(row.bookingId, { status: row.status, at });
      }
    }
    const clientReminder = (booking: (typeof bookings)[number]): ProfessionalBooking["clientReminder"] => {
      const whatsApp = whatsAppReminderByBooking.get(booking.id);
      if (whatsApp) return { channel: "WHATSAPP", status: whatsApp.status, at: whatsApp.at.toISOString() };
      const emailAt = booking.clientDepositReminderAt ?? booking.reminderSentAt;
      if (!upcomingIds.includes(booking.id) || !emailAt || !booking.client.email || booking.client.deletedAt) return null;
      if (!notificationChannelEnabled(resolveNotificationPreferences(booking.client.notificationPrefs), "BOOKING_REMINDER", "email")) return null;
      return { channel: "EMAIL", status: "SENT", at: emailAt.toISOString() };
    };

    return bookings.map((booking) => {
      // Lavoro annullato: niente più telefono, email e indirizzo del cliente
      // (§5 punto 9 di CLAUDE.md: i contatti valgono finché c'è un impegno
      // confermato; decisione di Luca del 24/11/2026,
      // docs/changelog/2026-11-24-annullato-senza-contatti.md). Tornano se si riapre.
      const hidden = booking.status === "CANCELED";
      return {
        id: booking.id,
        // Richiesta guidata di origine, per il bottone "Vai alla cronologia
        // della richiesta" (richiesta esplicita dell'utente) — null per le
        // prenotazioni dirette da agenda pubblica (bookAgendaSlot), che non
        // hanno una Quote/GuidedRequest collegata.
        guidedRequestId: booking.quote?.guidedRequestId ?? null,
        scheduledAt: booking.scheduledAt.toISOString(),
        // Fine della fascia (richiesta esplicita dell'utente: mostrare tutta
        // la fascia oraria, non solo l'inizio) — null se non nota.
        scheduledEndAt: booking.scheduledEndAt?.toISOString() ?? null,
        // Giorni saltati (docs/changelog/2026-12-09-lavori-piu-giorni-giorni-a-scelta.md).
        skippedDays: booking.skippedDays,
        arrivalTime: booking.arrivalTime,
        // Con il testo letto dal cliente (docs/changelog/2026-11-13-annullare-pagina-aperta.md).
        withdrawalUntil: booking.withdrawalUntil?.toISOString() ?? null,
        depositKeptOnLateCancel: depositKeptOnLateCancel(booking.ownQuote?.lateCancelKeepsDeposit, booking.acceptedTerms),
        createdAt: booking.createdAt.toISOString(),
        updatedAt: booking.updatedAt.toISOString(),
        status: booking.status,
        // Nome e cognome: prima esponeva solo booking.client.name (nome di
        // battesimo), non sufficiente per un professionista che deve
        // presentarsi al lavoro sapendo con chi ha a che fare — richiesta
        // esplicita dell'utente ("nome e cognome").
        // Account senza nome: quello scritto nella richiesta (docs/changelog/2026-11-05-prova-utente-nuovo.md).
        clientName: [booking.client.name, booking.client.surname].filter(Boolean).join(" ") || [booking.recipientName, booking.recipientSurname].filter(Boolean).join(" ") || null,
        clientImageUrl: booking.client.deletedAt ? null : booking.client.imageUrl,
        clientPhone: hidden ? null : booking.client.phone,
        // Mai l'email anonimizzata sintetica — stesso motivo di getMyLeads sopra.
        clientEmail: hidden || booking.client.deletedAt ? null : booking.client.email,
        clientAccountDeleted: booking.client.deletedAt !== null,
        address: hidden ? null : (booking.quote?.guidedRequest?.address ?? null),
        // Indirizzo di lavoro strutturato, raccolto nella schermata di
        // accettazione preventivo (richiesta esplicita dell'utente) — null
        // per le prenotazioni dirette da agenda pubblica (bookAgendaSlot,
        // che non passano da quella schermata) o per prenotazioni create
        // prima di questa funzionalità. Quando presente sostituisce, in UI,
        // il campo `address` libero sopra.
        recipientName: booking.recipientName,
        recipientSurname: booking.recipientSurname,
        recipientPhone: hidden ? null : booking.recipientPhone,
        // Dogsitter: contatto di emergenza e veterinario, spariscono con gli altri contatti
        // (docs/changelog/2026-12-17-mestieri-di-cura-incontro-emergenze.md).
        emergencyContactName: hidden ? null : booking.emergencyContactName,
        emergencyContactPhone: hidden ? null : booking.emergencyContactPhone,
        vetName: hidden ? null : booking.vetName,
        vetPhone: hidden ? null : booking.vetPhone,
        vetConsent: !hidden && booking.vetConsentAt !== null,
        street: hidden ? null : booking.street,
        houseNumber: hidden ? null : booking.houseNumber,
        addressExtra: hidden ? null : booking.addressExtra,
        postalCode: booking.postalCode,
        city: booking.city,
        province: booking.province,
        items: (booking.quote?.items ?? []).map((item) => ({
          id: item.id,
          name: item.name,
          priceMinEurCents: item.priceMinEurCents,
          priceMaxEurCents: item.priceMaxEurCents,
        })),
        finalAmountEurCents: booking.finalAmountEurCents,
        finalItems: booking.finalItems.map((item) => ({ id: item.id, name: item.name, priceEurCents: item.priceEurCents })),
        // "Aggiungi al lavoro" (docs/changelog/2026-12-10-lavori-aggiungi-al-lavoro.md): le voci ritirate non si mostrano.
        extraItems: booking.extraItems.filter((item) => item.status !== "WITHDRAWN").map(serializeExtraItem),
        // Diario del giorno (docs/changelog/2026-12-10-lavori-diario-del-giorno.md).
        dayLogs: booking.dayLogs,
        jobStages: (booking.jobPayment?.stages ?? []).map(serializeJobStage),
        cancellationNote: booking.cancellationNote,
        // Chi ha annullato — richiesta esplicita dell'utente, mostrato accanto
        // all'etichetta "Annullata".
        canceledBy: booking.canceledBy,
        // Quando (docs/changelog/2026-11-24-chi-ha-annullato-e-quando.md), null per i lavori annullati prima.
        canceledAt: booking.canceledAt?.toISOString() ?? null,
        // Richiesta di riaprire un appuntamento annullato, in attesa della risposta (collaudo F-08).
        reopenRequestedBy: booking.status === "CANCELED" && booking.reopenRequestedAt ? (booking.reopenRequestedBy === "PROFESSIONAL" ? ("PROFESSIONAL" as const) : ("CLIENT" as const)) : null,
        // Il cliente ha annullato dentro il preavviso scelto (docs/CHANGELOG.md §347).
        canceledLate: booking.canceledLate,
        // Pulsanti del promemoria WhatsApp (docs/changelog/2026-10-28-promemoria-whatsapp.md).
        clientConfirmedAt: booking.clientConfirmedAt?.toISOString() ?? null,
        clientCantComeAt: booking.clientCantComeAt?.toISOString() ?? null,
        clientReminder: clientReminder(booking),
        // Altra data proposta dal cliente sul preventivo accettato (docs/changelog/2026-10-28-promemoria-whatsapp.md).
        dateChange: bookingDateChange(booking, booking.ownQuote ?? (booking.recurringJobId ? booking.quote : null)),
        professionalProblemReport: booking.quote?.guidedRequestId ? (problemReportByGuidedRequestId.get(booking.quote.guidedRequestId) ?? null) : null,
        description: booking.quote?.guidedRequest?.description ?? null,
        photoUrls: booking.quote?.guidedRequest?.photoUrls ?? [],
        // Categoria e modalità (a domicilio/online) del lavoro — richiesta
        // esplicita dell'utente per il redesign "Lavori accettati" (titolo
        // card + badge). Copiati dalla GuidedRequest originale, `null` per le
        // prenotazioni dirette da agenda pubblica (bookAgendaSlot, dormiente
        // da CLAUDE.md §20) che non hanno una GuidedRequest collegata —
        // `Booking.serviceMode` esiste già come copia denormalizzata
        // (CLAUDE.md §23) ma non era ancora esposto qui.
        categorySlug: booking.quote?.guidedRequest?.category?.slug ?? null,
        categoryLabel: booking.quote?.guidedRequest?.category?.label ?? null,
        serviceMode: booking.serviceMode,
        professionalNote: booking.quote?.guidedRequestId
          ? (leadNoteByGuidedRequestId.get(booking.quote.guidedRequestId) ?? booking.professionalNote)
          : booking.professionalNote,
        // Il cliente ha segnalato che non ti sei presentato e ha chiesto un
        // rimborso — richiesta esplicita dell'utente, mai un cambio di
        // `status` automatico (il professionista può ancora contestarlo).
        refundRequested: booking.refundRequested,
        // Link della consulenza video (Meet/Zoom/ecc.), impostato dal
        // professionista stesso — richiesta esplicita dell'utente.
        meetingLink: booking.meetingLink,
        onTheWayAt: booking.onTheWayAt?.toISOString() ?? null,
        // Il cliente chiede di interrompere un lavoro su più giorni (docs/changelog/2026-12-09-lavori-piu-giorni-interrompere.md).
        interruptRequestedAt: booking.interruptRequestedAt?.toISOString() ?? null,
        interruptRequestNote: booking.interruptRequestNote,
        interruptedAt: booking.interruptedAt?.toISOString() ?? null,
        withdrawnAt: booking.withdrawnAt?.toISOString() ?? null,
        skipDayRequestedFor: booking.skipDayRequestedFor,
        skipDayRequestNote: booking.skipDayRequestNote,
        clientConfirmedCompletedAt: booking.clientConfirmedCompletedAt?.toISOString() ?? null,
        earlyCompletionAskedAt: booking.earlyCompletionAskedAt?.toISOString() ?? null,
        professionalCompletionPhotoUrls: booking.professionalCompletionPhotoUrls,
        clientCompletionPhotoUrls: booking.clientCompletionPhotoUrls,
        // Segnalazione del cliente sul lavoro, con la risposta del professionista (docs/CHANGELOG.md §164).
        issue: toJobIssueSummary(booking.issue, { paidOnline: jobPaidOnline(booking.jobPayment), assisted: jobIssueAssisted(booking.jobPayment?.paymentMethod, booking.issue?.late) }),
        // Pagamento del lavoro (§168), con commissione, costo Stripe e quanto riceve.
        payment: toJobPaymentSummary(booking.jobPayment, booking.finalAmountEurCents, true),
        // Fattura chiesta dal cliente (docs/CHANGELOG.md §378): c'è la Booking, quindi il preventivo è accettato.
        invoiceRequest: booking.quote?.invoiceRequest ? invoiceRequestView(booking.quote.invoiceRequest) : null,
        // Ricevuta o copia di cortesia già preparata: se l'importo cambia dopo il PDF va rifatta (§381).
        courtesyDocument: booking.courtesyDocument ? courtesyDocumentSummary(booking.courtesyDocument, booking) : null,
        // Ricevuta o fattura secondo come lavorava quando l'ha finito (docs/changelog/2026-12-22-cambio-tipo-privato-partita-iva.md).
        clientDocumentKind: workedAsPrivateAt(fiscal, jobDoneAt(booking)) ? ("RECEIPT" as const) : ("INVOICE" as const),
        recurring: recurringVisitInfo(booking),
      };
    });
  }

  /**
   * Fasce libere del professionista autenticato nei prossimi 14 giorni,
   * usate per far scegliere la data di un preventivo dentro l'agenda reale
   * invece di una data libera scollegata. Include sia le fasce esatte
   * (maxBookings=1) sia quelle a capienza (maxBookings>1) — bug reale
   * segnalato dall'utente ("negli invii dei preventivi non escono gli
   * orari disponibili già impostati nell'agenda personale"): il filtro
   * `maxBookings: 1` escludeva del tutto un professionista che avesse
   * impostato solo fasce a capienza (fasce che rappresentano comunque un
   * orario di lavoro reale, solo pensate per il fan-out di richieste
   * guidate — qui il professionista sta scegliendo quando iniziare un
   * lavoro già concordato, non sta consumando quella capienza). Ignora
   * bookableAgenda apposta (quel flag governa solo la prenotazione diretta
   * pubblica, qui il professionista guarda la propria agenda per
   * pianificare, non per farsi prenotare da un cliente).
   */
  async getMyAvailableSlots(userId: string): Promise<ProfessionalAvailableSlot[]> {
    const professionalProfileId = await this.requireMyProfileId(userId);
    const startOfToday = wallClockToday();
    const endWindow = new Date(startOfToday);
    endWindow.setUTCDate(endWindow.getUTCDate() + PUBLIC_AGENDA_DAYS);

    const [slots, bookings, exceptions] = await Promise.all([
      this.prisma.availabilitySlot.findMany({ where: { professionalProfileId } }),
      loadCommitments(this.prisma, [professionalProfileId], startOfToday, endWindow).then((byProfile) => byProfile.get(professionalProfileId) ?? []),
      this.prisma.availabilityException.findMany({
        where: { professionalProfileId, date: { gte: startOfToday, lt: endWindow } },
        select: { date: true },
      }),
    ]);
    const exceptionDates = new Set(exceptions.map((exception) => exception.date.toISOString().slice(0, 10)));

    const result: ProfessionalAvailableSlot[] = [];
    for (let i = 0; i < PUBLIC_AGENDA_DAYS; i++) {
      const date = new Date(startOfToday);
      date.setUTCDate(date.getUTCDate() + i);
      const dateStr = date.toISOString().slice(0, 10);
      if (exceptionDates.has(dateStr)) continue;

      const candidateSlots = slots.filter((slot) => slotAppliesOnDate(slot, date)).sort((a, b) => a.startTime.localeCompare(b.startTime));
      for (const slot of candidateSlots) {
        // Mai una fascia di oggi già finita o quasi (collaudo B-05, D-09).
        if (!slotStillOffered(dateStr, slot.endTime)) continue;
        const homeAvailable = slot.allowsHome && countBookingsInSlot(bookings, dateStr, slot.startTime, slot.endTime, "HOME") < (slot.homeMaxBookings ?? 1);
        const onlineAvailable =
          slot.allowsOnline && countBookingsInSlot(bookings, dateStr, slot.startTime, slot.endTime, "ONLINE") < (slot.onlineMaxBookings ?? 1);
        if (!homeAvailable && !onlineAvailable) continue;
        result.push({ date: dateStr, startTime: slot.startTime, endTime: slot.endTime, homeAvailable, onlineAvailable });
      }
    }
    return result;
  }

  async getMyAvailability(userId: string): Promise<MyAvailability> {
    const professionalProfileId = await this.requireMyProfileId(userId);
    const startOfToday = wallClockToday();
    const endWindow = new Date(startOfToday);
    endWindow.setUTCDate(endWindow.getUTCDate() + PUBLIC_AGENDA_DAYS);

    const [slots, upcomingBookings, exceptions] = await Promise.all([
      this.prisma.availabilitySlot.findMany({
        where: { professionalProfileId },
        orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
      }),
      // Finestra di 14 giorni: serve solo a segnalare
      // in UI "questa fascia ha già una prenotazione futura", non a bloccare
      // nulla lato server — un professionista resta libero di modificare la
      // propria agenda, viene solo avvisato prima di farlo.
      this.prisma.booking.findMany({
        where: {
          professionalProfileId,
          status: { in: ["PENDING", "CONFIRMED", "COMPLETED"] },
          scheduledAt: { gte: startOfToday, lt: endWindow },
        },
        select: { scheduledAt: true },
      }),
      this.prisma.availabilityException.findMany({
        where: { professionalProfileId, date: { gte: startOfToday } },
        orderBy: { date: "asc" },
        select: { date: true },
      }),
    ]);

    return {
      slots: slots.map((slot) => {
        const slotDateStr = slot.date ? slot.date.toISOString().slice(0, 10) : null;
        // Per una fascia legata a una data esatta, l'avviso "hai già un
        // impegno futuro" ha senso solo per QUELLA data — a differenza delle
        // fasce ricorrenti (date=null, comportamento storico), dove qualunque
        // occorrenza del giorno della settimana nella finestra conta.
        //
        // Stesso criterio per fasce esatte e generiche (richiesta esplicita
        // dell'utente): conta solo una trattativa conclusa (Booking reale),
        // non una richiesta di preventivo ancora senza risposta — altrimenti
        // il professionista vedrebbe l'avviso "hai già un impegno" anche per
        // richieste che potrebbe rifiutare o lasciare cadere.
        const hasUpcomingBooking = upcomingBookings.some((booking) => {
          const bookingDateStr = booking.scheduledAt.toISOString().slice(0, 10);
          const dayMatches = slotDateStr ? bookingDateStr === slotDateStr : booking.scheduledAt.getUTCDay() === slot.dayOfWeek;
          if (!dayMatches) return false;
          const bookingTime = booking.scheduledAt.toISOString().slice(11, 16);
          return bookingTime >= slot.startTime && bookingTime < slot.endTime;
        });
        return {
          id: slot.id,
          dayOfWeek: slot.dayOfWeek,
          startTime: slot.startTime,
          endTime: slot.endTime,
          allowsHome: slot.allowsHome,
          allowsOnline: slot.allowsOnline,
          homeMaxBookings: slot.homeMaxBookings,
          onlineMaxBookings: slot.onlineMaxBookings,
          date: slotDateStr,
          hasUpcomingBooking,
          fromWeekTemplate: slot.fromWeekTemplate,
        };
      }),
      exceptionDates: exceptions.map((exception) => exception.date.toISOString().slice(0, 10)),
    };
  }

  async upsertMyAvailability(userId: string, slots: AvailabilitySlotInput[]): Promise<MyAvailability> {
    const professionalProfileId = await this.requireMyProfileId(userId);

    // Lista sostituita per intero ad ogni salvataggio, stesso pattern già
    // usato per le prestazioni (ProfessionalService): coerente con la scala
    // attesa (poche decine di fasce a professionista), molto più semplice
    // che diffare la lista esistente contro quella inviata. La validazione
    // di non-sovrapposizione tra fasce dello stesso giorno vive a monte, nello
    // zod schema condiviso (professionalAvailabilitySchema in packages/shared,
    // applicato da ZodValidationPipe) — stessa regola usata anche lato client.
    // Tutto o niente (docs/CHANGELOG.md §287): se la creazione fallisce le
    // fasce di prima restano, invece di sparire con il solo deleteMany.
    await this.prisma.$transaction(async (tx) => {
      // Un giorno resta "della settimana tipo" solo se le sue fasce non sono
      // cambiate: cambiarle a mano ne fa un giorno a sé (docs/CHANGELOG.md §323).
      const [previous, profile] = await Promise.all([
        tx.availabilitySlot.findMany({ where: { professionalProfileId } }),
        tx.professionalProfile.findUnique({ where: { id: professionalProfileId }, select: { agendaWeekTemplate: true, agendaTemplateFilledUntil: true } }),
      ]);
      // Un giorno rimesso uguale alla settimana di tutti i mesi torna suo, senza "eccezione"
      // (docs/changelog/2026-11-10-eccezioni-settimana.md).
      const parsedTemplate = agendaWeekTemplateSchema.safeParse(profile?.agendaWeekTemplate);
      const activeTemplate = profile?.agendaTemplateFilledUntil && parsedTemplate.success ? parsedTemplate.data : null;
      const toTemplateSlot = (s: { startTime: string; endTime: string; allowsHome: boolean; allowsOnline: boolean; homeMaxBookings?: number | null; onlineMaxBookings?: number | null }) => ({
        start: s.startTime,
        end: s.endTime,
        allowsHome: s.allowsHome,
        allowsOnline: s.allowsOnline,
        homeMax: s.allowsHome ? (s.homeMaxBookings ?? 1) : null,
        onlineMax: s.allowsOnline ? (s.onlineMaxBookings ?? 1) : null,
      });
      const templateDates = weekTemplateDatesKept(
        previous.map((s) => ({ date: s.date ? s.date.toISOString().slice(0, 10) : null, fromWeekTemplate: s.fromWeekTemplate, slot: toTemplateSlot(s) })),
        slots.map((s) => ({ date: s.date ?? null, slot: toTemplateSlot(s) })),
        activeTemplate,
      );
      await tx.availabilitySlot.deleteMany({ where: { professionalProfileId } });
      if (!slots.length) return;
      await tx.availabilitySlot.createMany({
        data: slots.map((slot) => ({
          fromWeekTemplate: slot.date ? templateDates.has(slot.date) : false,
          professionalProfileId,
          dayOfWeek: slot.dayOfWeek,
          startTime: slot.startTime,
          endTime: slot.endTime,
          allowsHome: slot.allowsHome,
          allowsOnline: slot.allowsOnline,
          homeMaxBookings: slot.allowsHome ? (slot.homeMaxBookings ?? 1) : null,
          onlineMaxBookings: slot.allowsOnline ? (slot.onlineMaxBookings ?? 1) : null,
          date: slot.date ? new Date(`${slot.date}T00:00:00.000Z`) : null,
        })),
      });
    });
    // Metriche di affidabilità (CLAUDE.md §15, evento 7): aggiornamento
    // disponibilità è un'azione esplicita del professionista.
    await this.professionalMetricsService.touchActivity(professionalProfileId);
    return this.getMyAvailability(userId);
  }

  /**
   * Giorno di chiusura straordinaria (ferie, festività, imprevisto): blocca
   * una data specifica senza toccare la ricorrenza settimanale. `upsert`
   * invece di `create` per restare idempotente (aggiungere due volte la
   * stessa data non deve fallire con un errore di vincolo unico visibile
   * all'utente).
   */
  async addAvailabilityException(userId: string, dateStr: string): Promise<{ exceptionDates: string[] }> {
    const professionalProfileId = await this.requireMyProfileId(userId);
    const date = parseIsoDateUtc(dateStr);
    await this.prisma.availabilityException.upsert({
      where: { professionalProfileId_date: { professionalProfileId, date } },
      create: { professionalProfileId, date },
      update: {},
    });
    return this.listMyExceptionDates(professionalProfileId);
  }

  async removeAvailabilityException(userId: string, dateStr: string): Promise<{ exceptionDates: string[] }> {
    const professionalProfileId = await this.requireMyProfileId(userId);
    const date = parseIsoDateUtc(dateStr);
    await this.prisma.availabilityException.deleteMany({ where: { professionalProfileId, date } });
    return this.listMyExceptionDates(professionalProfileId);
  }

  private async listMyExceptionDates(professionalProfileId: string): Promise<{ exceptionDates: string[] }> {
    const startOfToday = wallClockToday();
    const exceptions = await this.prisma.availabilityException.findMany({
      where: { professionalProfileId, date: { gte: startOfToday } },
      orderBy: { date: "asc" },
      select: { date: true },
    });
    return { exceptionDates: exceptions.map((exception) => exception.date.toISOString().slice(0, 10)) };
  }

  /**
   * Agenda pubblica: proietta la disponibilità settimanale ricorrente sui
   * prossimi 14 giorni di calendario, barrando le fasce che coincidono con
   * una prenotazione reale già presa. Confronto su data/ora UTC (nessuna
   * libreria di timezone nello stack): coerente con come `scheduledAt` viene
   * già scritto/letto altrove nel progetto, senza introdurre una nuova
   * dipendenza per un confronto di sola data.
   */
  async getPublicAgenda(professionalProfileId: string): Promise<ProfessionalAgenda> {
    // Stessi filtri della pagina pubblica; in pausa o bloccato per le
    // richieste non si prenota, quindi nessuna fascia (CLAUDE.md §5.11,
    // §293). Con i lavori esauriti l'agenda resta (§363): serve al cliente
    // per scegliere quando nella richiesta, e il professionista deve poter
    // ricevere richieste (decisione dell'utente).
    const profile = await this.prisma.professionalProfile.findUnique({
      where: { id: professionalProfileId },
      select: { deletedAt: true, suspendedAt: true, invitePendingAt: true, pausedAt: true, requestsBlockedUntil: true, awayUntil: true, demotedUntil: true, ...PUBLIC_VISIBILITY_SELECT },
    });
    if (!profile || profile.deletedAt || profile.suspendedAt || profile.invitePendingAt || publicVisibilityMissing(profile)) {
      throw new NotFoundException("Professionista non trovato.");
    }
    if (profile.pausedAt || professionalRestrictions(profile, new Date()).blocked) return { days: [] };

    const startOfToday = wallClockToday();
    const endWindow = new Date(startOfToday);
    endWindow.setUTCDate(endWindow.getUTCDate() + PUBLIC_AGENDA_DAYS);

    const [slots, bookings, exceptions] = await Promise.all([
      this.prisma.availabilitySlot.findMany({ where: { professionalProfileId } }),
      loadCommitments(this.prisma, [professionalProfileId], startOfToday, endWindow).then((byProfile) => byProfile.get(professionalProfileId) ?? []),
      this.prisma.availabilityException.findMany({
        where: { professionalProfileId, date: { gte: startOfToday, lt: endWindow } },
        select: { date: true },
      }),
    ]);
    const exceptionDates = new Set(exceptions.map((exception) => exception.date.toISOString().slice(0, 10)));

    const days: ProfessionalAgendaDay[] = [];
    for (let i = 0; i < PUBLIC_AGENDA_DAYS; i++) {
      const date = new Date(startOfToday);
      date.setUTCDate(date.getUTCDate() + i);
      const dayOfWeek = date.getUTCDay();
      const dateStr = date.toISOString().slice(0, 10);

      // Giorno di chiusura straordinaria: nessuna fascia, indipendentemente
      // dalla ricorrenza settimanale — stesso effetto visivo di un giorno
      // senza orari impostati (il frontend nasconde già i giorni senza slot).
      const daySlots = exceptionDates.has(dateStr)
        ? []
        : slots
            // Mai una fascia di oggi già finita o quasi (collaudo B-05, D-09).
            .filter((slot) => slotAppliesOnDate(slot, date) && slotStillOffered(dateStr, slot.endTime))
            .sort((a, b) => a.startTime.localeCompare(b.startTime))
            .map((slot) => {
              // Sia per le fasce esatte che per quelle generiche, "prenotato"
              // conta solo una trattativa conclusa (Booking reale, creato
              // all'accettazione del preventivo) — non il semplice arrivo di
              // una richiesta di preventivo (richiesta esplicita dell'utente:
              // cliccare per richiedere non deve già "sbarrare" l'orario o
              // consumare la capienza mostrata al cliente). Una prenotazione
              // annullata non è nel set `bookings` (filtrato a monte su
              // PENDING/CONFIRMED/COMPLETED), quindi libera la fascia da sola.
              // Capienza indipendente per tipo (CLAUDE.md §22): `home`/`online`
              // null quando quel tipo non è offerto su questa fascia.
              // Stessa regola dei controlli all'invio (slotCapacity).
              const homeMax = slotCapacity(slot, "HOME");
              const onlineMax = slotCapacity(slot, "ONLINE");
              const home =
                homeMax === null ? null : { maxBookings: homeMax, bookedCount: countBookingsInSlot(bookings, dateStr, slot.startTime, slot.endTime, "HOME") };
              const online =
                onlineMax === null ? null : { maxBookings: onlineMax, bookedCount: countBookingsInSlot(bookings, dateStr, slot.startTime, slot.endTime, "ONLINE") };
              return { startTime: slot.startTime, endTime: slot.endTime, home, online };
            });

      days.push({ date: dateStr, dayOfWeek, slots: daySlots });
    }
    return { days };
  }

  /**
   * Prenotazione diretta di una fascia esatta (maxBookings=1) dell'agenda
   * pubblica — richiesta esplicita dell'utente: rimosso il precedente
   * opt-in `bookableAgenda` ("permetti ai clienti di prenotare
   * direttamente"), la prenotazione diretta è ora sempre disponibile per
   * ogni fascia esatta, senza bisogno che il professionista lo attivi.
   * Le fasce a capienza (maxBookings>1) restano sul percorso "richiesta di
   * preventivo" (`GuidedRequestsService.resolveGenericSlot`), invariato.
   * Rivalida server-side che la fascia esista davvero nella disponibilità
   * ricorrente, non sia già occupata e non cada in un giorno di chiusura,
   * invece di fidarsi ciecamente di quanto inviato dal client.
   *
   * Il controllo "libera?" e la creazione della prenotazione avvengono dentro
   * un'unica transazione Serializable: senza, due clienti che toccano la
   * stessa fascia nello stesso istante possono entrambi superare il
   * controllo prima che l'altro scriva (race condition reale, non teorica,
   * in un marketplace dove "il primo che risponde si aggiudica il lavoro" -
   * CLAUDE.md §8). Postgres rifiuta una delle due transazioni con un errore
   * di serializzazione (P2034), che qui diventa un 409 pulito invece di
   * propagarsi come 500. Nessuna modifica allo schema per questo fix (niente
   * vincolo unique su Booking.scheduledAt): quel campo ha già un secondo
   * significato per le prenotazioni da preventivo (data stimata di inizio,
   * non uno slot esatto — due preventivi diversi possono legittimamente
   * condividere la stessa data), un vincolo globale li avrebbe rotti.
   */
  async bookAgendaSlot(clientId: string, professionalProfileId: string, input: BookAgendaSlotInput): Promise<{ bookingId: string }> {
    const profile = await this.prisma.professionalProfile.findUnique({
      where: { id: professionalProfileId },
      select: { id: true, deletedAt: true, suspendedAt: true, invitePendingAt: true, pausedAt: true, jobLimitReachedAt: true, demotedUntil: true, requestsBlockedUntil: true, awayUntil: true, ...PUBLIC_VISIBILITY_SELECT },
    });
    if (!profile || profile.deletedAt || profile.suspendedAt || profile.invitePendingAt || publicVisibilityMissing(profile)) {
      throw new NotFoundException("Professionista non trovato.");
    }
    if (profile.pausedAt || professionalRestrictions(profile, new Date()).blocked) {
      throw new ConflictException(NOT_ACCEPTING_REQUESTS);
    }
    // Lavori esauriti (§362): niente prenotazione diretta, solo richieste (§363).
    if (profile.jobLimitReachedAt) {
      throw new ConflictException(NOT_BOOKABLE_ONLINE);
    }

    const date = parseIsoDateUtc(input.date);
    const dayOfWeek = date.getUTCDay();

    const [matchingSlot, exception] = await Promise.all([
      // Corrisponde sia a una fascia legata a questa data esatta sia a una
      // fascia ricorrente (date=null, comportamento storico) per lo stesso
      // giorno della settimana — vedi slotAppliesOnDate.
      this.prisma.availabilitySlot.findFirst({
        where: {
          professionalProfileId,
          startTime: input.startTime,
          endTime: input.endTime,
          OR: [{ date }, { date: null, dayOfWeek }],
        },
      }),
      this.prisma.availabilityException.findUnique({
        where: { professionalProfileId_date: { professionalProfileId, date } },
      }),
    ]);
    if (!matchingSlot) {
      throw new NotFoundException("Questa fascia oraria non fa parte dell'agenda del professionista.");
    }
    // Metodo dormiente (nessun chiamante frontend, CLAUDE.md §20): capienza
    // > 1 su uno qualunque dei due tipi resta comunque "fascia generica",
    // riservata al percorso richiesta di preventivo.
    if ((matchingSlot.homeMaxBookings ?? 1) > 1 || (matchingSlot.onlineMaxBookings ?? 1) > 1) {
      throw new ForbiddenException("Questa fascia richiede l'invio di una richiesta di preventivo, non un appuntamento diretto.");
    }
    if (exception) {
      throw new ConflictException("Il professionista non è disponibile in questa data.");
    }

    const [hoursStr, minutesStr] = input.startTime.split(":");
    const scheduledAt = new Date(date);
    scheduledAt.setUTCHours(Number(hoursStr), Number(minutesStr), 0, 0);

    const dayStart = new Date(date);
    const dayEnd = new Date(date);
    dayEnd.setUTCDate(dayEnd.getUTCDate() + 1);

    try {
      const booking = await this.prisma.$transaction(
        async (tx) => {
          await lockProfessionalAgenda(tx, professionalProfileId);
          const commitments = (await loadCommitments(tx, [professionalProfileId], dayStart, dayEnd)).get(professionalProfileId) ?? [];
          if (isSlotBooked(commitments, input.date, input.startTime, input.endTime)) {
            throw new ConflictException("Questa fascia è già stata prenotata.");
          }
          return tx.booking.create({
            data: {
              clientId,
              professionalProfileId,
              scheduledAt,
              scheduledEndAt: new Date(`${input.date}T${input.endTime}:00.000Z`),
              status: "PENDING",
              cancellationNoticeHours: await cancellationNoticeFor(tx, professionalProfileId),
            },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
      await this.subscriptionsService.afterJobAccepted(professionalProfileId);
      return { bookingId: booking.id };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2034") {
        throw new ConflictException("Questa fascia è già stata prenotata.");
      }
      throw err;
    }
  }
}

function parseIsoDateUtc(dateStr: string): Date {
  const date = new Date(`${dateStr}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) {
    throw new BadRequestException("Data non valida.");
  }
  return date;
}

/** Fascia già occupata da almeno un impegno (prenotazione o lavoro esterno, docs/CHANGELOG.md §310). */
function isSlotBooked(bookings: Commitment[], dateStr: string, startTime: string, endTime: string): boolean {
  return countBookingsInSlot(bookings, dateStr, startTime, endTime) > 0;
}

/** Pezzo dello storico di Richieste e lavori (docs/changelog/2026-11-30-storico-a-pezzi.md). */
export const LEAD_HISTORY_PAGE = 50;
const LEAD_HISTORY_MAX_TAKE = 200;
/** Mesi senza movimenti dopo cui un lavoro finito passa nello storico. */
export const LEAD_HISTORY_MONTHS = 3;

function historyCutoff(now = new Date()): Date {
  const cutoff = new Date(now);
  cutoff.setMonth(cutoff.getMonth() - LEAD_HISTORY_MONTHS);
  return cutoff;
}

/**
 * Storico = lavori finiti e fermi da più di 3 mesi: richiesta rifiutata o
 * scaduta senza preventivo, preventivo rifiutato o ritirato, lavoro terminato
 * o annullato. Mai un lavoro con una fattura o ricevuta chiesta e non ancora
 * fatta. Nel dubbio una richiesta resta tra le recenti: lo storico è solo più
 * lento da aprire, non nascosto.
 */
export function leadHistoryWhere(professionalProfileId: string, cutoff: Date): Prisma.LeadWhereInput {
  const stale = { lt: cutoff };
  return {
    updatedAt: stale,
    guidedRequest: { updatedAt: stale },
    OR: [
      { status: { in: ["DECLINED", "EXPIRED"] }, guidedRequest: { quotes: { none: { professionalProfileId } } } },
      {
        guidedRequest: {
          quotes: {
            some: {
              professionalProfileId,
              updatedAt: stale,
              OR: [
                { status: { in: ["REJECTED", "WITHDRAWN"] }, booking: null },
                {
                  booking: { status: { in: ["COMPLETED", "CANCELED", "NO_SHOW"] }, updatedAt: stale },
                  OR: [{ invoiceRequest: null }, { invoiceRequest: { professionalSeenAt: { not: null } } }],
                },
              ],
            },
          },
        },
      },
    ],
  };
}

function encodeHistoryCursor(createdAt: string, id: string): string {
  return Buffer.from(JSON.stringify([createdAt, id])).toString("base64url");
}

function decodeHistoryCursor(value: string | null | undefined): { createdAt: Date; id: string } | null {
  if (!value) return null;
  try {
    const [createdAt, id] = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as unknown[];
    if (typeof createdAt !== "string" || typeof id !== "string") return null;
    const date = new Date(createdAt);
    return Number.isNaN(date.getTime()) ? null : { createdAt: date, id };
  } catch {
    return null;
  }
}
