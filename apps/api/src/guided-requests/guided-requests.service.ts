import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, Logger, NotFoundException, Optional } from "@nestjs/common";
import { CloudinaryService } from "../cloudinary/cloudinary.service";
import { deleteExpiredMedia, requestPhotosNotShared } from "../cloudinary/delete-expired-media";
import { GeocodingService } from "../geocoding/geocoding.service";
import { takenInSlot } from "../agenda/commitments";
import { CronExpression } from "@nestjs/schedule";
import { randomUUID } from "node:crypto";
import { Prisma, type PrismaClient, type ProfessionalProfile } from "@professionisti/database";
import { requestPhotosAllowed, NO_REQUEST_PHOTOS_ERROR, requestTextContactMessage, DUPLICATE_REQUEST_CODE, REQUEST_EDIT_EMAIL_GAP_MINUTES, requestEditTimelineMessage, timingForPreferredDate, type RequestEditPart, WAITING_REQUEST_HOST_CATEGORY, WAITING_REQUEST_STILL_NEEDED_DAYS, isWaitingTradeKey, textsMatchWaitingTrade, waitingTradeCategory, waitingTradeKeywords, waitingTradeName, isRecurringFrequency, CLIENT_DELETED_REQUEST_RETENTION_DAYS, REPORTED_REQUEST_RETENTION_MONTHS, REQUEST_RESTORE_WINDOW_MINUTES, type RequestWithdrawReason, findComuneByName, DEFAULT_ENGAGEMENT_RADIUS_KM, notificationJobLabel, slotStillOffered, professionalChargesVat, professionalKindOf, professionalRestrictions, clientPaymentOffer, quotePriceTotals, scheduleChangeBetween, scheduleWithin, isCareCategory, PET_DECLARATION_CATEGORY_SLUG, careMeetingMode, type GuidedRequestInput, type GuidedRequestReach, type GuidedRequestStatusSummary, type GuidedRequestUpdateInput, lastUpdateOf, requestCloseLimits, requestOpenUntil, type RequestOpenInput, URGENT_REQUEST_OPEN_DAYS, requestChoiceReminderAt, choiceReminderCreatedBefore, noWithdrawalReason, publicTraderStatusOf } from "@professionisti/shared";
import { PRISMA } from "../prisma/prisma.module";
import { OPEN_REPORT } from "../job-content-retention/job-content-retention.service";
import { reviewSummariesFor, type ReviewSummary } from "../reviews/review-summary";
import { movingEligibleIds } from "./moving-worker";
import { PUBLIC_VISIBILITY_SELECT, publicVisibilityMissing, publicVisibilityWhere, publicVerified, stripeVerified } from "../professional-fiscal/public-visibility";
import { jobStagesEnabled } from "../job-payments/job-stages-enabled";
import { NOT_ACCEPTING_REQUESTS } from "../subscriptions/subscription-rules";
import { calculateDistanceKm } from "../common/geo.util";
import { slotCapacity } from "../common/availability.util";
import { requestMatchPoint, workAreaMatch } from "../common/work-area";
import { boardReplyProblem } from "../request-board/board-rules";
import { NotificationsService } from "../notifications/notifications.service";
import { ProfessionalMetricsService } from "../professional-metrics/professional-metrics.service";
import { TimelineService } from "../timeline/timeline.service";
import { lastConversationEvents } from "../timeline/last-update";
import { GeneralRequestsService } from "../general-requests/general-requests.service";
import { toMyState } from "./guided-request-user-state.service";
import { computeDirectForwardAt } from "./lead-routing";
import type { RequestSummary } from "../email/templates/job-emails";
import { invoiceRequestView } from "../client-invoice-requests/client-invoice-requests.service";
import { ScheduledJob } from "../common/scheduled-job";
import { isQuietHour } from "../notifications/email-hold";

/** Riga nella chat dei professionisti quando il cliente elimina una richiesta aperta (§343). */
export const WITHDRAWN_TIMELINE_MESSAGE = "Il cliente ha ritirato la richiesta.";

/** Candidato compatibile con la distanza dalla richiesta (null se non calcolabile). */
type MatchedCandidate = { profile: ProfessionalProfile; distanceKm: number | null; radiusKm: number | null };

// Lead standard vs urgente: la richiesta "ora" ha margine più alto per il
// professionista che risponde per primo (CLAUDE.md §7.5).
const LEAD_PRICE_STANDARD_EUR_CENTS = 500;
const LEAD_PRICE_URGENT_EUR_CENTS = 800;

// Smistamento (docs/CHANGELOG.md §210, decisione dell'utente): una richiesta
// generale va a tutti i professionisti della categoria nel cui raggio cade
// la città del cliente, senza tetto né scadenza per rispondere; resta aperta
// finché non si chiude (urgente una settimana; con un giorno scelto 15 giorni dopo; senza giorno "In settimana" 15 e gli altri 30; mestiere che nessuno fa 60, docs/changelog/2026-12-17-scadenze-richieste.md). Una
// richiesta diretta va solo al professionista scelto, senza scadenza per lui:
// l'eventuale inoltro agli altri parte dopo 60 minuti / 6 ore (§209).
// Il boost a pagamento non entra mai nello smistamento.

// Scadenza dell'intera richiesta guidata: oltre questo tempo, se ancora
// aperta senza nessuna Quote ricevuta, il job schedulato la chiude
// (closedReason EXPIRED) invece di lasciarla appesa per sempre.
const URGENT_REQUEST_EXPIRY_DAYS = URGENT_REQUEST_OPEN_DAYS;
const STANDARD_REQUEST_EXPIRY_DAYS = 60;

function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000);
}
function addHours(date: Date, hours: number): Date {
  return addMinutes(date, hours * 60);
}
function addDays(date: Date, days: number): Date {
  return addHours(date, days * 24);
}

/**
 * Scadenza da scrivere nell'email "Nuova richiesta" (docs/CHANGELOG.md
 * §224): la scadenza della richiesta, mai per le urgenti (resta la
 * dicitura di prima, decisione dell'utente §221).
 */
/** Con la scelta dei tempi (§344) è "Oggi" a rendere urgente la richiesta. */
/**
 * La descrizione arriva a tutti i professionisti della zona prima di ogni
 * accettazione: niente telefono, email o social (§5 punto 9 di CLAUDE.md,
 * docs/changelog/2026-12-09-contatti-bloccati-ovunque.md).
 */
function assertNoContactsInDescription(description: string | null | undefined): void {
  const problem = requestTextContactMessage(description);
  if (problem) throw new BadRequestException(problem);
}

function withTimingUrgency<T extends { isUrgent: boolean; timing?: GuidedRequestInput["timing"] }>(input: T): T {
  return input.timing ? { ...input, isUrgent: input.timing === "TODAY" } : input;
}

function respondUntilForEmail(request: RequestOpenInput & { isUrgent: boolean }): string | null {
  const until = requestOpenUntil(request);
  return !request.isUrgent && until ? until.toISOString() : null;
}

/** Riepilogo per l'email di conferma al cliente (docs/CHANGELOG.md §355). */
function requestSummary(request: {
  timing?: RequestSummary["timing"];
  serviceMode?: RequestSummary["serviceMode"];
  address?: string | null;
  houseNumber?: string | null;
  addressExtra?: string | null;
  postalCode?: string | null;
  province?: string | null;
  photoUrls?: string[];
}): RequestSummary {
  const { timing, serviceMode, address, houseNumber, addressExtra, postalCode, province, photoUrls } = request;
  return { timing, serviceMode, address, houseNumber, addressExtra, postalCode, province, photoUrls };
}

/** "Idraulico, Elettricista e Muratore". */
function joinItalian(items: string[]): string {
  return items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} e ${items[items.length - 1]}`;
}

/**
 * Chi esegue il lavoro, detto al cliente prima di accettare (collaudo M-02,
 * Codice del consumo artt. 49 e 49-bis): ragione sociale o nome, partita IVA
 * e città della sede. Mai per chi lavora come privato: non è un
 * professionista per il Codice del consumo e i suoi dati restano suoi.
 */
export function quoteExecutor(
  fiscal: {
    entityType: string | null;
    businessName: string | null;
    fiscalFirstName: string | null;
    fiscalLastName: string | null;
    vatNumber: string | null;
    registeredCity: string | null;
    registeredProvince: string | null;
  } | null,
): { name: string; vatNumber: string | null; seat: string | null } | null {
  if (!fiscal || professionalKindOf(fiscal.entityType) === null || professionalKindOf(fiscal.entityType) === "PRIVATE") return null;
  const name = fiscal.businessName?.trim() || [fiscal.fiscalFirstName, fiscal.fiscalLastName].filter(Boolean).join(" ").trim();
  if (!name) return null;
  const city = fiscal.registeredCity?.trim();
  const seat = city ? `${city}${fiscal.registeredProvince?.trim() ? ` (${fiscal.registeredProvince.trim()})` : ""}` : null;
  return { name, vatNumber: fiscal.vatNumber?.trim() || null, seat };
}

/** Finestra in cui la stessa richiesta mandata di nuovo è un doppio invio (collaudo I-10). */
const DUPLICATE_REQUEST_MINUTES = 30;
/** Raggio di partenza di un profilo nuovo (ProfessionalProfile.engagementRadiusKm), per "Vicino a te ci sono…". */
const WAITING_NEARBY_RADIUS_KM = DEFAULT_ENGAGEMENT_RADIUS_KM;

/** Riga per il professionista che riceve una richiesta rimasta in attesa del suo mestiere. */
export function waitingRequestTimelineMessage(createdAt: Date, now: Date): string {
  const days = Math.floor((now.getTime() - createdAt.getTime()) / (24 * 60 * 60 * 1000));
  const when = days <= 0 ? "oggi" : days === 1 ? "ieri" : `${days} giorni fa`;
  return `Il cliente l'ha mandata ${when}, quando nessuno faceva questo lavoro nella sua zona: ora arriva a te.`;
}

/** Chi ha le parole del mestiere nelle prestazioni, nei patentini o nella descrizione (come la ricerca "Chi offre…"). */
function tradeKeywordsWhere(keywords: readonly string[]): Prisma.ProfessionalProfileWhereInput[] {
  return keywords.flatMap((word) => [
    { services: { some: { name: { contains: word, mode: "insensitive" as const } } } },
    { certifications: { contains: word, mode: "insensitive" as const } },
    { bio: { contains: word, mode: "insensitive" as const } },
  ]);
}
/** Testo confrontato senza maiuscole, spazi doppi e punteggiatura finale. */
function sameRequestText(text: string | null | undefined): string {
  const spaced = (text ?? "").toLowerCase().replace(/\s+/g, " ");
  // Punteggiatura e spazi finali tolti senza espressione regolare con "$" (CodeQL: lenta su testi lunghi).
  let end = spaced.length;
  while (end > 0 && " .!?".includes(spaced[end - 1]!)) end--;
  return spaced.slice(0, end).trim();
}

@Injectable()
export class GuidedRequestsService {
  private readonly logger = new Logger(GuidedRequestsService.name);

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly notificationsService: NotificationsService,
    private readonly professionalMetricsService: ProfessionalMetricsService,
    private readonly timelineService: TimelineService,
    private readonly generalRequestsService: GeneralRequestsService,
    // Facoltativo solo per i test che costruiscono il servizio a mano.
    @Optional() private readonly geocodingService?: GeocodingService,
    @Optional() private readonly cloudinary?: CloudinaryService,
  ) {}

  /**
   * Richiesta del modulo, con una o più categorie (docs/CHANGELOG.md §259):
   * una richiesta separata per ogni categoria, con gli stessi dati. I
   * controlli (categorie, zona aperta, indirizzo) si fanno tutti prima di
   * crearne una, così non resta mai una parte delle richieste a metà.
   */
  async createForCategories(clientId: string, rawInput: GuidedRequestInput) {
    assertNoContactsInDescription(rawInput.description);
    const input = withTimingUrgency(rawInput);
    const { extraCategorySlugs, ...rest } = input;
    const slugs = [input.categorySlug, ...(extraCategorySlugs ?? [])];
    // Prima di creare qualunque richiesta: con la Babysitter tra i mestieri niente foto.
    if (input.photoUrls?.length && !requestPhotosAllowed(slugs)) throw new BadRequestException(NO_REQUEST_PHOTOS_ERROR);
    if (slugs.length === 1) {
      const created = await this.create(clientId, rest);
      return { ...created, requests: [{ ...created, categorySlug: input.categorySlug }] };
    }
    const categories = await this.prisma.category.findMany({ where: { slug: { in: slugs } } });
    if (categories.length !== slugs.length) {
      throw new BadRequestException("Categoria non valida.");
    }
    // Scelti di due mestieri ("Può farlo anche…" nei risultati): ogni
    // richiesta va solo ai suoi scelti, anche dove le richieste generali sono
    // chiuse (docs/changelog/2026-11-17-scelti-due-mestieri.md).
    const chosenBySlug = rest.professionalProfileIds?.length ? await this.chosenByCategory(rest.professionalProfileIds, categories, slugs) : null;
    for (const slug of slugs) {
      const category = categories.find((c) => c.slug === slug)!;
      if (!chosenBySlug) await this.assertGeneralRequestsOpen(category, input.city ?? null, true);
      await this.assertNotDuplicate(clientId, category.id, input, null);
    }
    const matchPoint = await this.assertAddressInCity(input);
    const submissionGroupId = randomUUID();
    const requests: { guidedRequestId: string; matchedProfessionals: number; categorySlug: string }[] = [];
    const alreadySentTo = new Set<string>();
    for (const slug of slugs) {
      // La categoria proposta si conta una volta sola, sulla prima richiesta.
      const suggestedCategorySlug = slug === slugs[0] ? rest.suggestedCategorySlug : undefined;
      const created = await this.create(
        clientId,
        {
          ...rest,
          categorySlug: slug as GuidedRequestInput["categorySlug"],
          suggestedCategorySlug,
          ...(chosenBySlug ? { professionalProfileIds: chosenBySlug.get(slug)! } : {}),
        },
        { checksDone: true, submissionGroupId, matchPoint, alreadySentTo },
      );
      requests.push({ ...created, categorySlug: slug });
    }
    // Una sola email di conferma per tutto l'invio, non una per categoria.
    this.notificationsService.emailRequestSent(clientId, {
      category: joinItalian(slugs.map((slug) => categories.find((c) => c.slug === slug)!.label)),
      requestsCount: slugs.length,
      city: input.city ?? null,
      isUrgent: input.isUrgent,
      sentTo: requests.reduce((sum, r) => sum + r.matchedProfessionals, 0),
      direct: false,
      ...(chosenBySlug ? { chosen: rest.professionalProfileIds!.length } : {}),
      description: input.description,
      summary: requestSummary(input),
    });
    return {
      guidedRequestId: requests[0]!.guidedRequestId,
      matchedProfessionals: requests.reduce((sum, r) => sum + r.matchedProfessionals, 0),
      requests,
    };
  }

  /**
   * I professionisti scelti divisi per mestiere: ognuno va nella richiesta del
   * primo mestiere che fa, tra quelli inviati. Ogni mestiere deve avere
   * almeno un scelto, e nessun scelto può restare fuori
   * (docs/changelog/2026-11-17-scelti-due-mestieri.md). Gli altri controlli
   * (profilo sospeso, in pausa…) li fa `create` per ogni richiesta.
   */
  private async chosenByCategory(ids: string[], categories: { id: string; slug: string }[], slugs: string[]): Promise<Map<string, string[]>> {
    const profiles = await this.prisma.professionalProfile.findMany({
      where: { id: { in: ids } },
      select: { id: true, businessName: true, categoryId: true, extraCategories: { select: { id: true } } },
    });
    const bySlug = new Map<string, string[]>(slugs.map((slug) => [slug, []]));
    for (const id of ids) {
      const profile = profiles.find((candidate) => candidate.id === id);
      if (!profile) throw new NotFoundException("Uno dei professionisti scelti non è più sul sito: torna ai risultati e scegline un altro.");
      const slug = slugs.find((candidate) => {
        const categoryId = categories.find((category) => category.slug === candidate)?.id;
        return profile.categoryId === categoryId || profile.extraCategories.some((extra) => extra.id === categoryId);
      });
      if (!slug) throw new BadRequestException(`${profile.businessName} non fa questo lavoro: toglilo dalla scelta.`);
      bySlug.get(slug)!.push(id);
    }
    if ([...bySlug.values()].some((list) => list.length === 0)) {
      throw new BadRequestException("Scegli almeno un professionista per ogni mestiere della richiesta.");
    }
    return bySlug;
  }

  /**
   * La stessa richiesta mandata di nuovo entro pochi minuti (collaudo I-10):
   * con "indietro" e "Invia", o ricaricando la pagina, il professionista se ne
   * trovava due uguali. Stesso testo, stessa categoria e stesso professionista
   * (o stessa città per una richiesta generale); una richiesta eliminata dal
   * cliente non conta.
   */
  private async assertNotDuplicate(
    clientId: string,
    categoryId: string,
    input: Pick<GuidedRequestInput, "description" | "city" | "serviceMode" | "address" | "houseNumber" | "preferredDate" | "preferredTimeSlot" | "sendAnyway">,
    target: { id: string; businessName: string } | null,
  ) {
    // Il cliente ha letto l'avviso e ha premuto "Invia comunque": decide lui
    // (Luca, 19/11, docs/changelog/2026-11-19-errore-di-rete-in-italiano.md).
    // La riprova da sola dopo una rete caduta non lo manda mai.
    if (input.sendAnyway) return;
    const since = new Date(Date.now() - DUPLICATE_REQUEST_MINUTES * 60 * 1000);
    const recent = await this.prisma.guidedRequest.findMany({
      where: {
        clientId,
        categoryId,
        createdAt: { gte: since },
        deletedByClientAt: null,
        professionalProfileId: target?.id ?? null,
        ...(target ? {} : { city: { equals: input.city ?? "", mode: "insensitive" as const } }),
      },
      select: { description: true, serviceMode: true, address: true, houseNumber: true, preferredDate: true, preferredTimeSlot: true },
    });
    const text = sameRequestText(input.description);
    // Con data, orario o indirizzo diversi è un altro appuntamento, non un doppione.
    const same = (a: string | null | undefined, b: string | null | undefined) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();
    const sameWhenAndWhere = (r: (typeof recent)[number]) =>
      same(r.serviceMode, input.serviceMode) &&
      same(r.address, input.address) &&
      same(r.houseNumber, input.houseNumber) &&
      same(r.preferredDate ? r.preferredDate.toISOString().slice(0, 10) : null, input.preferredDate) &&
      same(r.preferredTimeSlot, input.preferredTimeSlot);
    if (recent.some((r) => sameRequestText(r.description) === text && sameWhenAndWhere(r))) {
      // Col codice il sito capisce che, dopo una rete caduta, il primo invio era arrivato.
      throw new ConflictException({
        code: DUPLICATE_REQUEST_CODE,
        message: target
          ? `Hai già mandato questa richiesta a ${target.businessName} pochi minuti fa: la trovi in "Le mie richieste".`
          : `Hai già mandato questa richiesta pochi minuti fa: la trovi in "Le mie richieste".`,
      });
    }
  }

  /** Indirizzo vero e nel comune indicato (docs/CHANGELOG.md §214). */
  private async assertAddressInCity(
    input: Pick<GuidedRequestInput, "serviceMode" | "address" | "houseNumber" | "postalCode" | "city">,
  ): Promise<{ matchLatitude: number; matchLongitude: number } | null> {
    if (input.serviceMode === "HOME" && input.address?.trim() && input.city?.trim()) {
      const point = await this.geocodingService?.assertAddressInCity({
        street: input.address,
        houseNumber: input.houseNumber,
        postalCode: input.postalCode,
        city: input.city,
      });
      return point ? { matchLatitude: point.latitude, matchLongitude: point.longitude } : null;
    }
    return null;
  }

  /**
   * Richieste generali chiuse per tutto il sito o per questa categoria in
   * questa città (docs/CHANGELOG.md §211).
   */
  private async assertGeneralRequestsOpen(category: { id: string; label: string }, city: string | null, nameCategory = false) {
    const availability = await this.generalRequestsService.availability(category.id, city);
    if (!availability.open) {
      throw new ForbiddenException(
        availability.closedScope === "GLOBAL"
          ? "Le richieste generali non sono attive: scegli un professionista dalla ricerca e invia la richiesta dal suo profilo."
          : `In questa zona le richieste generali per ${nameCategory ? category.label : "questa categoria"} sono chiuse: scegli un professionista dalla ricerca e invia la richiesta dal suo profilo.`,
      );
    }
  }

  /**
   * Professionisti scelti dal cliente nei risultati (docs/CHANGELOG.md §393):
   * gli stessi controlli di una richiesta diretta, per ognuno. Uno che nel
   * frattempo non accetta più richieste blocca l'invio con il suo nome, così
   * il cliente lo toglie dalla scelta invece di credere di averlo raggiunto.
   */
  private async loadChosenProfiles(ids: string[], categoryId: string) {
    const profiles = await this.prisma.professionalProfile.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        userId: true,
        deletedAt: true,
        suspendedAt: true,
        invitePendingAt: true,
        pausedAt: true,
        demotedUntil: true,
        requestsBlockedUntil: true,
        awayUntil: true,
        businessName: true,
        remoteAvailable: true,
        categoryId: true,
        extraCategories: { select: { id: true } },
        ...PUBLIC_VISIBILITY_SELECT,
      },
    });
    const now = new Date();
    return ids.map((id) => {
      const profile = profiles.find((candidate) => candidate.id === id);
      if (!profile || profile.deletedAt || profile.suspendedAt || profile.invitePendingAt || publicVisibilityMissing(profile)) {
        throw new NotFoundException("Uno dei professionisti scelti non è più sul sito: torna ai risultati e scegline un altro.");
      }
      if (profile.pausedAt || professionalRestrictions(profile, now).blocked) {
        throw new ConflictException(`${profile.businessName} al momento non accetta nuove richieste: toglilo dalla scelta.`);
      }
      if (profile.categoryId !== categoryId && !profile.extraCategories.some((extra) => extra.id === categoryId)) {
        throw new BadRequestException(`${profile.businessName} non fa questo lavoro: toglilo dalla scelta.`);
      }
      return profile;
    });
  }

  /**
   * `opts.excludeProfileId`: professionista da escludere dallo smistamento
   * (richiesta rinviata ad altri dopo una mancata presentazione accolta,
   * docs/CHANGELOG.md §167). `opts.checksDone`: zona e indirizzo già
   * controllati da createForCategories, che manda anche una sola email di
   * conferma per tutto l'invio (`submissionGroupId` valorizzato).
   */
  /**
   * Cliente del link personale (docs/changelog/2026-11-08-canale-del-professionista.md):
   * vale solo se il sito non gli aveva già portato questo cliente, cioè se
   * il cliente non gli ha mai mandato una richiesta (o non l'ha ricevuta
   * dallo smistamento) se non dal suo link. Così un cliente trovato con la
   * ricerca non diventa "suo" facendogli riscrivere la richiesta dal link.
   */
  private async isOwnClient(clientId: string, professionalProfileId: string): Promise<boolean> {
    const fromSite = await this.prisma.lead.findFirst({
      // Una richiesta dal link di un altro professionista, inoltrata a questo, l'ha portata il sito.
      where: { professionalProfileId, guidedRequest: { clientId, OR: [{ fromProfessionalLink: false }, { professionalProfileId: { not: professionalProfileId } }] } },
      select: { id: true },
    });
    return fromSite === null;
  }

  async create(
    clientId: string,
    rawInput: Omit<GuidedRequestInput, "extraCategorySlugs">,
    opts: {
      excludeProfileId?: string;
      checksDone?: boolean;
      submissionGroupId?: string;
      /** Posizione dell'indirizzo già trovata con i controlli (`checksDone`). */
      matchPoint?: { matchLatitude: number; matchLongitude: number } | null;
      /**
       * Invio a più mestieri: chi ha già ricevuto la richiesta di un altro
       * mestiere dello stesso invio non la riceve una seconda volta; qui si
       * aggiungono quelli che la ricevono ora
       * (docs/changelog/2026-12-16-migliorie-giro-pagine.md).
       */
      alreadySentTo?: Set<string>;
    } = {},
  ) {
    assertNoContactsInDescription(rawInput.description);
    // Richiesta in attesa di un mestiere che nessuno fa ancora vicino al
    // cliente (docs/changelog/2026-11-17-richieste-in-attesa.md, decisioni di
    // Luca): una richiesta generale salvata con una categoria di comodo, che
    // arriva a chi dichiara quel mestiere. "Oggi" non si promette: vale per i
    // prossimi giorni (il modulo lo dice prima dell'invio).
    // Antenne e antifurto ora sono il mestiere Antennista
    // (docs/changelog/2026-12-16-mestiere-antennista.md): una richiesta da un
    // vecchio link diventa una richiesta normale a quel mestiere.
    const movedCategory = waitingTradeCategory(rawInput.waitingTradeKey);
    if (movedCategory) rawInput = { ...rawInput, categorySlug: movedCategory, waitingTradeKey: undefined, waitingTrade: undefined };
    const wantsWaiting = Boolean(rawInput.waitingTradeKey || rawInput.waitingTrade);
    const waitingTrade = wantsWaiting ? waitingTradeName({ key: rawInput.waitingTradeKey, name: rawInput.waitingTrade }) : null;
    if (wantsWaiting && !waitingTrade) {
      throw new BadRequestException("Mestiere non valido.");
    }
    const waitingTradeKey = waitingTrade && isWaitingTradeKey(rawInput.waitingTradeKey) ? rawInput.waitingTradeKey : null;
    const input: Omit<GuidedRequestInput, "extraCategorySlugs"> = waitingTrade
      ? {
          ...rawInput,
          categorySlug: WAITING_REQUEST_HOST_CATEGORY,
          isUrgent: false,
          timing: rawInput.timing === "TODAY" ? "WEEK" : rawInput.timing,
          professionalProfileId: undefined,
          professionalProfileIds: undefined,
          preferredDate: undefined,
          preferredTimeSlot: undefined,
          forwardIfNoReply: false,
          viaProfessionalLink: false,
        }
      : rawInput;
    const tradeKeywords = waitingTrade ? waitingTradeKeywords({ key: waitingTradeKey, name: waitingTrade }) : undefined;

    let category = await this.prisma.category.findUnique({ where: { slug: input.categorySlug } });
    if (!category) {
      throw new BadRequestException("Categoria non valida.");
    }
    // Babysitter: niente foto nella richiesta (docs/changelog/2026-12-17-mestieri-di-cura-bacheca-foto.md).
    if (input.photoUrls?.length && !requestPhotosAllowed([category.slug])) {
      throw new BadRequestException(NO_REQUEST_PHOTOS_ERROR);
    }
    const matchPoint = opts.checksDone ? (opts.matchPoint ?? null) : await this.assertAddressInCity(input);
    // Non vale per il rinvio fatto dal sistema dopo una mancata
    // presentazione (excludeProfileId, §167).
    // Professionisti scelti dai risultati (§393): come una richiesta diretta,
    // vale anche dove le richieste generali sono chiuse.
    const chosenIds = input.professionalProfileId ? [] : (input.professionalProfileIds ?? []);
    if (waitingTrade) {
      // Solo la chiusura di tutto il sito: la categoria di comodo non è il mestiere.
      const availability = await this.generalRequestsService.availability(null, input.city ?? null);
      if (!availability.open) {
        throw new ForbiddenException("Le richieste generali non sono attive: scegli un professionista dalla ricerca e invia la richiesta dal suo profilo.");
      }
    } else if (!input.professionalProfileId && chosenIds.length === 0 && !opts.excludeProfileId && !opts.checksDone) {
      await this.assertGeneralRequestsOpen(category, input.city ?? null);
    }
    const chosenProfiles = chosenIds.length > 0 ? await this.loadChosenProfiles(chosenIds, category.id) : [];
    // Online solo a scelti che lavorano online, come per il professionista
    // singolo qui sotto (docs/changelog/2026-11-24-online-scelti-e-profilo.md).
    const chosenOffline = input.serviceMode === "ONLINE" ? chosenProfiles.filter((profile) => !profile.remoteAvailable) : [];
    if (chosenOffline.length > 0) {
      const names = new Intl.ListFormat("it-IT", { type: "conjunction" }).format(chosenOffline.map((profile) => profile.businessName));
      throw new BadRequestException(`${names} ${chosenOffline.length === 1 ? "non lavora" : "non lavorano"} online: ${chosenOffline.length === 1 ? "toglilo" : "toglili"} dalla scelta o scegli "A domicilio".`);
    }

    let targetProfile: {
      id: string;
      deletedAt: Date | null;
      suspendedAt: Date | null;
      invitePendingAt: Date | null;
      pausedAt: Date | null;
      demotedUntil: Date | null;
      requestsBlockedUntil: Date | null;
      awayUntil: Date | null;
      businessName: string;
      remoteAvailable: boolean;
      category: NonNullable<typeof category>;
      extraCategories: { id: string }[];
      isDemo: boolean;
      fiscalProfile: { fiscalDataCompleteAt: Date | null } | null;
    } | null = null;
    if (input.professionalProfileId) {
      targetProfile = await this.prisma.professionalProfile.findUnique({
        where: { id: input.professionalProfileId },
        select: {
          id: true,
          deletedAt: true,
          suspendedAt: true,
          invitePendingAt: true,
          pausedAt: true,
          demotedUntil: true,
          requestsBlockedUntil: true,
          awayUntil: true,
          businessName: true,
          remoteAvailable: true,
          category: true,
          extraCategories: { select: { id: true } },
          ...PUBLIC_VISIBILITY_SELECT,
        },
      });
      // Un professionista che ha eliminato l'account (soft-delete) non può
      // ricevere nuove richieste — stesso stato di "non trovato" già
      // applicato altrove alle query pubbliche su ProfessionalProfile.
      if (!targetProfile || targetProfile.deletedAt || targetProfile.suspendedAt || targetProfile.invitePendingAt || publicVisibilityMissing(targetProfile)) {
        throw new NotFoundException("Professionista non trovato.");
      }
      // Account in pausa per l'abbonamento (docs/CHANGELOG.md §162).
      // Account in pausa, o bloccato per segnalazioni accolte (§167).
      if (targetProfile.pausedAt || professionalRestrictions(targetProfile, new Date()).blocked) {
        throw new ConflictException(NOT_ACCEPTING_REQUESTS);
      }
      // Online solo a chi lavora online: il modulo spegne il tasto, qui si
      // ferma un link vecchio o una chiamata diretta
      // (docs/changelog/2026-11-24-data-richiesta-senza-orari.md).
      if (input.serviceMode === "ONLINE" && !targetProfile.remoteAvailable) {
        throw new BadRequestException(`${targetProfile.businessName} non lavora online: scegli "A domicilio".`);
      }
      // La categoria di una richiesta diretta deve essere una delle sue
      // (docs/CHANGELOG.md §217): il modulo non la fa più scegliere, ma un
      // link vecchio o una chiamata diretta potrebbero mandarne un'altra.
      // Si usa la sua principale invece di rifiutare la richiesta.
      const ownCategoryIds = [targetProfile.category.id, ...targetProfile.extraCategories.map((extra) => extra.id)];
      if (!ownCategoryIds.includes(category.id)) {
        category = targetProfile.category;
      }
    }

    // Traslochi e sgomberi: il professionista scelto deve poter fare quel lavoro.
    const pickedForMoving = targetProfile ? [targetProfile] : chosenProfiles;
    const canMove = await movingEligibleIds(this.prisma, category.slug, input.description, pickedForMoving.map((profile) => profile.id));
    const cannotMove = pickedForMoving.filter((profile) => !canMove.has(profile.id));
    if (cannotMove.length > 0) {
      const names = new Intl.ListFormat("it-IT", { type: "conjunction" }).format(cannotMove.map((profile) => profile.businessName));
      throw new BadRequestException(`${names} non ${cannotMove.length === 1 ? "può" : "possono"} fare questo lavoro di traslochi e sgomberi: scegli un altro professionista.`);
    }

    if (!opts.excludeProfileId && !opts.checksDone) {
      await this.assertNotDuplicate(clientId, category.id, input, targetProfile ? { id: targetProfile.id, businessName: targetProfile.businessName } : null);
    }

    // Richiesta agganciata a una fascia "generica" dell'agenda pubblica
    // (AvailabilitySlot.maxBookings > 1, vedi packages/shared/src/
    // availability.ts): rivalida server-side che la fascia esista davvero,
    // non cada in un giorno di chiusura e abbia ancora capienza libera,
    // invece di fidarsi ciecamente di quanto inviato dal client — stessa
    // cautela già applicata a bookAgendaSlot.
    let resolvedSlot: { date: Date; maxBookings: number } | null = null;
    if (input.preferredDate && input.preferredTimeSlot) {
      if (!targetProfile) {
        throw new BadRequestException("Una fascia oraria preferita richiede un professionista specifico.");
      }
      resolvedSlot = await this.resolveGenericSlot(
        targetProfile.id,
        input.preferredDate,
        input.preferredTimeSlot,
        input.serviceMode,
      );
    }

    const fromProfessionalLink = targetProfile && input.viaProfessionalLink ? await this.isOwnClient(clientId, targetProfile.id) : false;

    let guidedRequest;
    try {
      guidedRequest = await this.prisma.$transaction(
        async (tx) => {
          if (resolvedSlot && targetProfile && input.preferredTimeSlot) {
            // Riconta dentro la transazione (isolamento Serializable) per
            // evitare che due clienti superino insieme la capienza massima
            // della stessa fascia nello stesso istante — stesso principio
            // già applicato a ProfessionalsService.bookAgendaSlot.
            // Contano solo i lavori fissati, come nell'agenda (takenInSlot).
            const currentCount = await takenInSlot(tx, targetProfile.id, resolvedSlot.date, input.preferredTimeSlot, input.serviceMode);
            if (currentCount >= resolvedSlot.maxBookings) {
              throw new ConflictException("Questa fascia ha già raggiunto il numero massimo di richieste.");
            }
          }
          return tx.guidedRequest.create({
            data: {
              clientId,
              categoryId: category.id,
              description: input.description,
              photoUrls: input.photoUrls,
              // Facoltativa per un intervento online (richiesta esplicita
              // dell'utente) — la colonna resta non-nullable a livello DB
              // (nessuna migrazione, stessa convenzione già in uso per
              // altri campi opzionali di questo modello: stringa vuota =
              // "non indicata", non un null).
              city: input.city?.trim() ?? "",
              address: input.address?.trim() || null,
              // Destinatario + resto dell'indirizzo strutturato, raccolti
              // fin dall'invio della richiesta (richiesta esplicita
              // dell'utente) — mai esposti al professionista prima della
              // conferma, vedi ProfessionalsService.getMyLeads.
              recipientName: input.recipientName?.trim() || null,
              recipientSurname: input.recipientSurname?.trim() || null,
              recipientPhone: input.recipientPhone?.trim() || null,
              houseNumber: input.houseNumber?.trim() || null,
              addressExtra: input.addressExtra?.trim() || null,
              postalCode: input.postalCode?.trim() || null,
              province: input.province?.trim() || null,
              isUrgent: input.isUrgent,
              timing: input.timing ?? null,
              // Babysitter e Dogsitter: incontro di conoscenza e dichiarazione del
              // proprietario (docs/changelog/2026-12-17-mestieri-di-cura-incontro-emergenze.md).
              meetingMode: isCareCategory(category.slug) ? (input.meetingMode ?? null) : null,
              petDeclarationAt: category.slug === PET_DECLARATION_CATEGORY_SLUG && input.petDeclaration ? new Date() : null,
              serviceMode: input.serviceMode,
              professionalProfileId: targetProfile?.id,
              forwardIfNoReply: !!targetProfile && input.forwardIfNoReply,
              forwardAt: targetProfile && input.forwardIfNoReply ? computeDirectForwardAt(input.isUrgent) : null,
              // "Mostra in Lavori cercati" spento dal cliente: mai in bacheca.
              boardOptOut: input.boardAllowed === false,
              // "Poi in Lavori cercati" sotto "Inoltra se non risponde": vale per
              // l'inoltro, mai per le urgenti (docs/changelog/2026-11-19-inoltrate-in-lavori-cercati.md).
              boardAfterForward: !!targetProfile && input.forwardIfNoReply && !input.isUrgent,
              chosenProfileIds: chosenProfiles.map((profile) => profile.id),
              fromProfessionalLink,
              preferredDate: resolvedSlot?.date,
              preferredTimeSlot: resolvedSlot ? input.preferredTimeSlot : undefined,
              submissionGroupId: opts.submissionGroupId,
              trafficSource: input.trafficSource ?? null,
              suggestedCategorySlug: waitingTrade ? null : (input.suggestedCategorySlug ?? null),
              waitingTrade,
              waitingTradeKey,
              // Solo per lo smistamento, mai in una risposta (docs/changelog/2026-12-09-ricerca-migliorie.md).
              ...(matchPoint ?? {}),
            },
          });
        },
        resolvedSlot ? { isolationLevel: Prisma.TransactionIsolationLevel.Serializable } : undefined,
      );
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2034") {
        throw new ConflictException("Questa fascia ha già raggiunto il numero massimo di richieste.");
      }
      throw err;
    }

    // Fan-out: se la richiesta parte dal profilo di un professionista specifico
    // va solo a lui, altrimenti a tutti i professionisti compatibili per
    // categoria + raggio di ingaggio (CLAUDE.md §8) — non più un match
    // esatto sulla stringa città: ogni professionista imposta il proprio
    // raggio (standard/urgente, vedi updateEngagementRadiusSchema),
    // rispettato da matchProfilesForFanOut sotto.
    const matchingProfiles: MatchedCandidate[] = input.professionalProfileId
      ? (await this.prisma.professionalProfile.findMany({ where: { id: input.professionalProfileId } })).map((profile) => ({
          profile,
          distanceKm: null,
          radiusKm: null,
        }))
      : chosenProfiles.length > 0
        ? (await this.prisma.professionalProfile.findMany({ where: { id: { in: chosenProfiles.map((chosen) => chosen.id) } } })).map((profile) => ({
            profile,
            distanceKm: null,
            radiusKm: null,
          }))
        : await this.matchProfilesForFanOut(category.id, input.city ?? "", input.isUrgent, {
          excludeProfileId: opts.excludeProfileId,
          remoteOnly: input.serviceMode === "ONLINE",
          tradeKeywords,
          point: matchPoint,
          work: waitingTrade ? undefined : { categorySlug: category.slug, description: input.description },
        });

    // A tutti i compatibili, senza tetto né coda di riserva (docs/CHANGELOG.md §210),
    // tranne chi l'ha già ricevuta per un altro mestiere dello stesso invio.
    const alreadySentTo = opts.alreadySentTo;
    const leadRecipients = matchingProfiles.map((m) => m.profile).filter((profile) => !alreadySentTo?.has(profile.id));
    for (const profile of leadRecipients) alreadySentTo?.add(profile.id);

    const leadPriceEurCents = input.isUrgent ? LEAD_PRICE_URGENT_EUR_CENTS : LEAD_PRICE_STANDARD_EUR_CENTS;
    const requestExpiresAt = this.computeRequestExpiry(input.isUrgent);

    if (leadRecipients.length > 0) {
      // Nessuna scadenza per rispondere (docs/CHANGELOG.md §209-§210): si
      // risponde finché la richiesta è aperta. Per una richiesta diretta
      // l'eventuale inoltro ad altri parte da GuidedRequest.forwardAt.
      await this.prisma.lead.createMany({
        data: leadRecipients.map((profile) => ({
          guidedRequestId: guidedRequest.id,
          professionalProfileId: profile.id,
          priceEurCents: leadPriceEurCents,
          expiresAt: null,
        })),
        skipDuplicates: true,
      });

      await this.prisma.guidedRequest.update({
        where: { id: guidedRequest.id },
        data: { status: "MATCHED", expiresAt: requestExpiresAt },
      });

      // Notifica a ogni destinatario con `notify` (docs/CHANGELOG.md §154):
      // prima era una createMany diretta, che saltava il push in tempo reale
      // (il professionista la vedeva solo al controllo successivo, fino a
      // 45s dopo) e le preferenze di notifica; `notify` fa anche l'email.
      for (const profile of leadRecipients) {
        await this.notificationsService.notify(profile.userId, "NEW_LEAD", {
          guidedRequestId: guidedRequest.id,
          category: waitingTrade ?? category.label,
          city: input.city ?? null,
          // A domicilio o online, nel testo della notifica e dell'email
          // (docs/changelog/2026-11-24-domicilio-online-nelle-notifiche.md).
          serviceMode: input.serviceMode ?? null,
          timing: input.timing ?? null,
          isUrgent: input.isUrgent,
          respondUntil: respondUntilForEmail({ ...guidedRequest, isUrgent: input.isUrgent, expiresAt: requestExpiresAt }),
          // Solo per te, scelto tra pochi o a più professionisti: cambia oggetto
          // e testo dell'email (docs/changelog/2026-11-10-richiesta-solo-per-te.md).
          // Inoltri e richieste arrivate dopo restano "shared" (nessun campo).
          ...(input.professionalProfileId
            ? { audience: "direct", forwardAt: guidedRequest.forwardAt?.toISOString() ?? null }
            : chosenProfiles.length > 0
              ? { audience: "chosen", among: chosenProfiles.length }
              : { audience: "shared" }),
        });
      }

      // Metriche di affidabilità (CLAUDE.md §15, evento 1): ogni
      // destinatario del fan-out ha appena "ricevuto una richiesta".
      await Promise.all(leadRecipients.map((profile) => this.professionalMetricsService.recordRequestReceived(profile.id)));

      // Cronologia (richiesta esplicita dell'utente): primo evento del
      // thread per ogni professionista che ha davvero ricevuto il Lead.
      const receivedMessage = input.professionalProfileId
        ? "Il cliente ha inviato una richiesta di preventivo direttamente a te."
        : chosenProfiles.length > 0
          ? chosenProfiles.length === 1
            ? // Scelti di due mestieri: per questo mestiere solo lui (docs/changelog/2026-11-17-scelti-due-mestieri.md).
              "Il cliente ha scelto te per questa richiesta di preventivo."
            : `Il cliente ha scelto te e ${chosenProfiles.length === 2 ? "un altro professionista" : `altri ${chosenProfiles.length - 1} professionisti`} per questa richiesta di preventivo.`
          : "Il cliente ha inviato una richiesta di preventivo, ricevuta anche da te.";
      await Promise.all(
        leadRecipients.map((profile) => this.timelineService.log(guidedRequest.id, profile.id, "CLIENT", receivedMessage)),
      );
    } else {
      // Nessun candidato entro il raggio oggi: la richiesta resta OPEN, ma
      // ha comunque una scadenza propria — un professionista compatibile
      // che si iscrive più tardi (STEP 4, coinvolgimento a posteriori) la
      // trova comunque ancora valida solo se non è scaduta nel frattempo.
      await this.prisma.guidedRequest.update({ where: { id: guidedRequest.id }, data: { expiresAt: requestExpiresAt } });
    }

    // Conferma al cliente che la richiesta è partita (docs/CHANGELOG.md §185).
    if (!opts.submissionGroupId) this.notificationsService.emailRequestSent(clientId, {
      category: waitingTrade ?? category.label,
      waiting: Boolean(waitingTrade) && leadRecipients.length === 0,
      requestId: guidedRequest.id,
      city: guidedRequest.city || null,
      isUrgent: input.isUrgent,
      sentTo: leadRecipients.length,
      direct: Boolean(input.professionalProfileId),
      chosen: chosenProfiles.length,
      description: guidedRequest.description,
      summary: {
        ...requestSummary(guidedRequest),
        preferredDate: guidedRequest.preferredDate,
        preferredTimeSlot: guidedRequest.preferredTimeSlot,
        businessName: targetProfile?.businessName ?? (chosenProfiles.length > 0 ? joinItalian(chosenProfiles.map((profile) => profile.businessName)) : null),
      },
    });

    return {
      // Professionisti che hanno DAVVERO ricevuto un Lead (dopo la
      // selezione), non solo i candidati compatibili trovati — questo
      // numero coincide con matchingProfiles.length (nessun tetto, §210).
      guidedRequestId: guidedRequest.id,
      matchedProfessionals: leadRecipients.length,
    };
  }

  /**
   * Indirizzo dell'ultima richiesta a domicilio con la via, del cliente
   * stesso (mai di altri): serve solo a precompilare la richiesta nuova.
   */
  async lastAddressForClient(clientId: string) {
    const last = await this.prisma.guidedRequest.findFirst({
      where: { clientId, address: { not: null }, serviceMode: "HOME" },
      orderBy: { createdAt: "desc" },
      select: { address: true, houseNumber: true, addressExtra: true, postalCode: true, city: true, province: true },
    });
    if (!last?.address?.trim()) return { address: null };
    return {
      address: {
        street: last.address,
        houseNumber: last.houseNumber,
        addressExtra: last.addressExtra,
        postalCode: last.postalCode,
        city: last.city,
        province: last.province,
      },
    };
  }

  /**
   * "Togli dai lavori cercati" (decisione di Luca, docs/changelog/2026-11-18-bacheca-cliente.md):
   * la scheda sparisce subito dalla bacheca; rimessa, rientra al prossimo giro
   * se ne ha ancora diritto. Solo il cliente della richiesta.
   */
  async setBoardAllowed(clientId: string, guidedRequestId: string, allowed: boolean): Promise<void> {
    const updated = await this.prisma.guidedRequest.updateMany({
      where: { id: guidedRequestId, clientId, deletedByClientAt: null },
      data: { boardOptOut: !allowed },
    });
    if (updated.count === 0) throw new NotFoundException("Richiesta non trovata.");
  }

  /** Richieste (con relativi lead) inviate dal cliente autenticato. */
  async listForClient(clientId: string) {
    const requests = await this.prisma.guidedRequest.findMany({
      // Le eliminate dal cliente restano solo per i professionisti e l'admin (§343).
      where: { clientId, deletedByClientAt: null },
      include: {
        category: true,
        // `booking` (relazione inversa 1:1 su Quote, valorizzata solo per il
        // preventivo eventualmente accettato) serve per lo stato "Completato"
        // dello stepper "Richiesta → Preventivo inviato → Preventivo
        // accettato → Completato" (richiesta esplicita dell'utente, stile
        // Deliveroo) — nessun altro punto del prodotto aveva ancora bisogno
        // di leggere lo stato della prenotazione da qui.
        quotes: {
          include: {
            professionalProfile: {
              include: {
                fiscalProfile: {
                  select: {
                    stripePayoutsEnabled: true,
                    entityType: true,
                    chargesVat: true,
                    // Chi esegue il lavoro (collaudo M-02).
                    businessName: true,
                    fiscalFirstName: true,
                    fiscalLastName: true,
                    vatNumber: true,
                    registeredCity: true,
                    registeredProvince: true,
                  },
                },
              },
            },
            items: { orderBy: { position: "asc" } },
            booking: { select: { status: true } },
            // Fattura chiesta al professionista (docs/CHANGELOG.md §378).
            invoiceRequest: true,
          },
        },
        // A chi è stata inviata la richiesta: mostrato in /le-mie-richieste
        // (richiesta esplicita dell'utente — "deve essere chiaro a chi si è
        // inviata la richiesta"), un professionista o più in caso di fan-out.
        leads: { include: { professionalProfile: { include: { category: true } } } },
        // Stato personale del cliente sulla scheda (archiviata, silenziata,
        // ecc. — docs/CHANGELOG.md §130): al più una riga per utente.
        userStates: { where: { userId: clientId } },
      },
      orderBy: { createdAt: "desc" },
    });

    // Stelle e numero di recensioni accanto al nome del professionista, per
    // scegliere tra più preventivi (docs/CHANGELOG.md §342). Mai per un
    // profilo eliminato.
    const reviewSummaries = await reviewSummariesFor(
      this.prisma,
      requests.flatMap((request) => [
        ...request.leads.map((lead) => lead.professionalProfileId),
        ...request.quotes.map((quote) => quote.professionalProfileId),
      ]),
    );
    const reviewsOf = (profile: { id: string; deletedAt: Date | null }): ReviewSummary | null =>
      profile.deletedAt ? null : (reviewSummaries.get(profile.id) ?? { rating: null, count: 0 });

    // Colonna "Ultimo aggiornamento" (docs/changelog/2026-12-01-ultimo-aggiornamento.md).
    const lastEvents = await lastConversationEvents(this.prisma, requests.map((request) => request.id));

    return requests.map((request) => {
      // Altre richieste dello stesso invio con più categorie (§259).
      const sentWith = request.submissionGroupId
        ? requests
            .filter((other) => other.id !== request.id && other.submissionGroupId === request.submissionGroupId)
            .map((other) => ({ id: other.id, categoryLabel: other.category.label }))
        : [];
      // Il più recente tra l'aggiornamento della richiesta stessa (modifica
      // descrizione/città/foto) e quello di un qualunque preventivo ricevuto
      // (invio/modifica/accettazione/rifiuto) — "ultimo aggiornamento" per
      // l'ordinamento richiesto dall'utente deve riflettere l'evento più
      // recente sull'intera richiesta, non solo sulla riga stessa.
      const latestQuoteUpdate = request.quotes.reduce(
        (latest, quote) => (quote.updatedAt > latest ? quote.updatedAt : latest),
        request.updatedAt,
      );
      // Se la richiesta è nata da una fascia generica dell'agenda pubblica
      // (preferredDate/preferredTimeSlot), l'orario che il cliente aveva
      // effettivamente chiesto — usato sotto per segnalare al cliente se il
      // professionista ha inviato il preventivo con un orario diverso da
      // quello richiesto (richiesta esplicita dell'utente: "evidenzialo
      // quando viene restituito al cliente per farglielo notare").
      const requestedStart = this.preferredStartDate(request.preferredDate, request.preferredTimeSlot);
      const requestedEnd = this.preferredStartDate(request.preferredDate, request.preferredTimeSlot?.split("-")[1] ?? null);
      const openUntil = requestOpenUntil(request);
      return {
        id: request.id,
        categorySlug: request.category.slug,
        // In attesa di un mestiere: il cliente vede sempre il mestiere che ha chiesto.
        categoryLabel: request.waitingTrade ?? request.category.label,
        waitingTrade: request.waitingTrade ? { name: request.waitingTrade, key: request.waitingTradeKey } : null,
        // "Lavori cercati": in bacheca adesso e scelta del cliente (docs/changelog/2026-11-18-bacheca-cliente.md).
        onBoard: request.boardAt !== null && !request.boardOptOut,
        boardOptOut: request.boardOptOut,
        // Diretta con "Poi in Lavori cercati": anche lei si può togliere o rimettere.
        boardAfterForward: request.boardAfterForward && request.forwardIfNoReply,
        lastUpdate: lastUpdateOf(lastEvents.get(request.id), "CLIENT"),
        description: request.description,
        city: request.city,
        address: request.address,
        // Valorizzato solo se la richiesta è nata dal profilo di un
        // professionista specifico ("Richiedi un preventivo a [nome]"),
        // null per una richiesta generica (fan-out categoria+città) — usato
        // in UI per mostrare "prezzo totale medio" solo su queste ultime
        // (richiesta esplicita dell'utente).
        professionalProfileId: request.professionalProfileId,
        // I 2-5 professionisti scelti nei risultati (§393): "Ripeti la
        // richiesta" li ripropone nel modulo
        // (docs/changelog/2026-11-10-ripeti-richiesta-scelti.md).
        chosenProfileIds: request.chosenProfileIds,
        // Destinatario + resto dell'indirizzo strutturato: visibili qui
        // perché è il cliente stesso a vederli (i propri dati), a
        // differenza di ProfessionalLead.guidedRequest, che non li espone
        // prima della conferma (richiesta esplicita dell'utente).
        recipientName: request.recipientName,
        recipientSurname: request.recipientSurname,
        recipientPhone: request.recipientPhone,
        houseNumber: request.houseNumber,
        addressExtra: request.addressExtra,
        postalCode: request.postalCode,
        province: request.province,
        // Necessarie qui (non solo lato professionista in ProfessionalLead)
        // per permettere al cliente di modificare le foto già inviate in
        // /le-mie-richieste — prima non erano esposte affatto lato cliente.
        photoUrls: request.photoUrls,
        // Babysitter e Dogsitter (docs/changelog/2026-12-17-mestieri-di-cura-incontro-emergenze.md).
        meetingMode: careMeetingMode(request.meetingMode),
        petDeclared: request.petDeclarationAt !== null,
        serviceMode: request.serviceMode,
        isUrgent: request.isUrgent,
        timing: request.timing,
        status: request.status,
        // Esposto ora anche qui (richiesta esplicita dell'utente,
        // /le-mie-richieste "simile alle richieste ricevute"): distingue
        // lato client una richiesta scaduta da una annullata volontariamente,
        // stesso dato già usato solo internamente da getStatus() sopra.
        closedReason: request.closedReason,
        // "La richiesta resta aperta fino al …" (docs/CHANGELOG.md §224):
        // finché è aperta e nessun preventivo è stato accettato.
        openUntil:
          request.status !== "CLOSED" &&
          openUntil &&
          openUntil.getTime() > Date.now() &&
          !request.quotes.some((quote) => quote.status === "ACCEPTED")
            ? openUntil.toISOString()
            : null,
        createdAt: request.createdAt.toISOString(),
        updatedAt: latestQuoteUpdate.toISOString(),
        sentWith,
        preferredDate: request.preferredDate?.toISOString().slice(0, 10) ?? null,
        preferredTimeSlot: request.preferredTimeSlot,
        sentTo: request.leads.map((lead) => ({
          id: lead.professionalProfileId,
          businessName: lead.professionalProfile.businessName,
          imageUrl: lead.professionalProfile.imageUrl,
          categorySlug: lead.professionalProfile.category.slug,
          categoryLabel: lead.professionalProfile.category.label,
          city: lead.professionalProfile.city,
          verified: publicVerified(lead.professionalProfile),
          reviews: reviewsOf(lead.professionalProfile),
          declined: lead.status === "DECLINED",
          declineNote: lead.declineNote,
        })),
        quotes: request.quotes.map((quote) => ({
          id: quote.id,
          professionalProfileId: quote.professionalProfileId,
          businessName: quote.professionalProfile.businessName,
          // Per il link diretto all'indirizzo leggibile del profilo (§367).
          city: quote.professionalProfile.city,
          // Foto profilo accanto al nome nella scheda del preventivo
          // (richiesta esplicita dell'utente: riconoscere a colpo d'occhio
          // di chi si tratta). Mai per un profilo eliminato.
          imageUrl: quote.professionalProfile.deletedAt ? null : quote.professionalProfile.imageUrl,
          reviews: reviewsOf(quote.professionalProfile),
          // Che tipo di lavoratore ha mandato il preventivo (richiesta dell'utente, §338).
          professionalKind: professionalKindOf(quote.professionalProfile.fiscalProfile?.entityType),
          // Bollino "Verificato" anche nel preventivo, dove il cliente decide (Luca, 06/11/2026).
          verified: publicVerified(quote.professionalProfile),
          executor: quoteExecutor(quote.professionalProfile.fiscalProfile),
          // "IVA inclusa" solo per chi la applica, altrimenti "Tutto compreso" (docs/CHANGELOG.md §378).
          chargesVat: professionalChargesVat(quote.professionalProfile.fiscalProfile?.entityType, quote.professionalProfile.fiscalProfile?.chargesVat),
          invoiceRequest: quote.invoiceRequest ? invoiceRequestView(quote.invoiceRequest) : null,
          items: quote.items.map((item) => ({
            id: item.id,
            name: item.name,
            priceMinEurCents: item.priceMinEurCents,
            priceMaxEurCents: item.priceMaxEurCents,
          })),
          // Data+ora di invio (richiesta esplicita dell'utente, visibile
          // sia al cliente che al professionista) — già esistente sullo
          // schema (Quote.createdAt), qui solo esposta.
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
          // Totale prima dell'ultima modifica dei prezzi (docs/CHANGELOG.md §196).
          previousPrice:
            quote.previousPriceMinEurCents !== null || quote.previousPriceMaxEurCents !== null
              ? { minEurCents: quote.previousPriceMinEurCents, maxEurCents: quote.previousPriceMaxEurCents }
              : null,
          // Appuntamento che quello attuale ha sostituito, per il "prima →
          // ora" del cliente (docs/CHANGELOG.md §186, come lo vede il
          // professionista): l'ultima modifica del professionista se c'è,
          // altrimenti l'orario che il cliente aveva chiesto quando la
          // richiesta è nata da una fascia dell'agenda pubblica e il
          // preventivo non lo rispetta (docs/CHANGELOG.md §180).
          // Data del cliente accettata dal professionista (E1-02): nessun "prima → ora".
          proposedDateAccepted: quote.proposedDateAcceptedAt !== null && quote.status === "SENT",
          previousSchedule: quote.proposedDateAcceptedAt
            ? null
            : quote.previousStartDate
            ? { start: quote.previousStartDate.toISOString(), end: quote.previousEndDate?.toISOString() ?? null }
            : requestedStart &&
                scheduleChangeBetween({ start: requestedStart }, { start: quote.estimatedStartDate }) &&
                // Babysitter e Dogsitter: l'orario esatto dentro la fascia chiesta non è una data nuova
                // (docs/changelog/2026-12-17-babysitter-orari-esatti.md).
                !(isCareCategory(request.category.slug) && scheduleWithin({ start: quote.estimatedStartDate, end: quote.estimatedEndDate }, { start: requestedStart, end: requestedEnd }))
              ? { start: requestedStart.toISOString(), end: requestedEnd?.toISOString() ?? null }
              : null,
          // Nota lasciata dal professionista quando modifica direttamente
          // l'orario proposto dal cliente durante la trattativa (richiesta
          // esplicita dell'utente) — valorizzata solo appena dopo quella
          // azione, resta finché il cliente non agisce di nuovo sul
          // preventivo (non azzerata da qui, il ciclo di vita è dello
          // stesso Quote.notes-like campo).
          professionalCounterNote: quote.professionalCounterNote,
          // Nota del rifiuto e nuovo preventivo dopo il rifiuto (docs/CHANGELOG.md §188).
          rejectionNote: quote.status === "REJECTED" ? quote.rejectionNote : null,
          // Modi di pagamento offerti (docs/CHANGELOG.md §237), coi valori di
          // serie per i preventivi vecchi; senza la verifica su Stripe del
          // professionista l'acconto online non si può scegliere (§241).
          ...clientPaymentOffer(quote, stripeVerified(quote.professionalProfile.fiscalProfile), quotePriceTotals(quote.items).totalMinEurCents),
          // Tappe tra acconto e saldo, solo se il pagamento a tappe è acceso (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md).
          stagePercents: jobStagesEnabled() ? (quote.stagePercents ?? []) : [],
          // Preavviso per annullare scelto nel preventivo (docs/CHANGELOG.md §347, §348), detto prima di Accetta.
          cancellationNoticeHours: quote.cancellationNoticeHours ?? quote.professionalProfile.cancellationNoticeHours,
          lateCancelKeepsDeposit: quote.lateCancelKeepsDeposit,
          // Accettandolo ha 14 giorni per ripensarci (docs/changelog/2026-12-23-ripensamento-14-giorni-soldi.md).
          withdrawalApplies:
            noWithdrawalReason({
              traderStatus: publicTraderStatusOf(quote.professionalProfile.fiscalProfile?.entityType, quote.professionalProfile.businessName),
              categorySlug: request.category.slug,
              description: request.description,
            }) === null,
          repeatEvery: isRecurringFrequency(quote.repeatEvery) ? quote.repeatEvery : null,
          resentAt: quote.resentAt?.toISOString() ?? null,
          notes: quote.notes,
          status: quote.status,
          // Stato della prenotazione nata da questo preventivo (solo se
          // accettato), per lo stepper di stato — richiesta esplicita
          // dell'utente ("Richiesta → Preventivo inviato → Preventivo
          // accettato → Completato"). `null` finché il preventivo non è
          // stato accettato.
          bookingStatus: quote.booking?.status ?? null,
        })),
        myState: toMyState(request.userStates?.[0]),
      };
    });
  }

  /**
   * Modifica di una richiesta già inviata: descrizione, città, indirizzo
   * preciso e foto (vedi guidedRequestUpdateSchema), non la categoria —
   * determina già a chi è stata inoltrata la richiesta. Consentita finché
   * non è CLOSED (una richiesta chiusa ha già portato a una prenotazione,
   * non ha senso modificarla — stesso confine già usato per
   * l'eliminazione). `photoUrls` sostituisce l'intero set solo se presente
   * nel payload (richiesta esplicita dell'utente: "dai la possibilità di
   * modificare anche le foto inviate") — se assente il set esistente resta
   * intatto, coerente con `photoUrls` opzionale nello schema.
   */
  async update(clientId: string, id: string, input: GuidedRequestUpdateInput) {
    assertNoContactsInDescription(input.description);
    const request = await this.requireOwnEditableRequest(clientId, id, "modificare");
    // Una volta che un professionista ha già inviato un preventivo basato
    // su descrizione/città/indirizzo/foto della richiesta, cambiarli
    // dopo invaliderebbe silenziosamente quel lavoro — richiesta esplicita
    // dell'utente. La categoria non è modificabile per un motivo analogo
    // (determina già a chi è stata inoltrata), ma quel vincolo era già
    // presente da prima; questo è nuovo e riguarda l'intera richiesta non
    // appena arriva anche un solo preventivo (il fan-out può aver
    // raggiunto più professionisti, basta che uno solo abbia già risposto).
    const quoteCount = await this.prisma.quote.count({ where: { guidedRequestId: request.id } });
    if (quoteCount > 0) {
      throw new ForbiddenException("Non puoi modificare la richiesta: un professionista ha già inviato un preventivo.");
    }
    // Richiesta generale: la città resta obbligatoria anche online (§210).
    if (!request.professionalProfileId && !input.city?.trim()) {
      throw new BadRequestException("La città è obbligatoria.");
    }
    // Indirizzo controllato solo se cambia via, civico o città (docs/CHANGELOG.md §214).
    const newAddress = input.address?.trim() || null;
    const newHouseNumber = input.houseNumber !== undefined ? input.houseNumber.trim() || null : request.houseNumber;
    const newCity = input.city?.trim() ?? "";
    // Nuova posizione per lo smistamento solo se cambiano indirizzo o città
    // (docs/changelog/2026-12-09-ricerca-migliorie.md): undefined = invariata.
    let matchPoint: { matchLatitude: number | null; matchLongitude: number | null } | undefined;
    const placeChanged = newAddress !== request.address || newHouseNumber !== request.houseNumber || newCity !== request.city;
    if ((input.serviceMode ?? request.serviceMode) === "HOME" && newAddress && newCity && placeChanged) {
      const point = await this.geocodingService?.assertAddressInCity({
        street: newAddress,
        houseNumber: newHouseNumber,
        postalCode: input.postalCode !== undefined ? input.postalCode : request.postalCode,
        city: newCity,
      });
      matchPoint = { matchLatitude: point?.latitude ?? null, matchLongitude: point?.longitude ?? null };
    } else if (placeChanged) {
      matchPoint = { matchLatitude: null, matchLongitude: null };
    }
    // Data e orario dall'agenda, cambiabili finché non arriva il preventivo
    // (docs/changelog/2026-12-01-cambiare-orario-richiesta.md, scelta di
    // Luca): stessi controlli dell'invio (fascia vera, non passata, ancora
    // libera nella modalità della richiesta). Assenti = invariati.
    const oldDate = request.preferredDate ? request.preferredDate.toISOString().slice(0, 10) : null;
    const oldSlot = oldDate && request.preferredTimeSlot ? { date: oldDate, timeSlot: request.preferredTimeSlot } : null;
    const newSlot =
      input.preferredDate === undefined || input.preferredTimeSlot === undefined
        ? oldSlot
        : input.preferredDate && input.preferredTimeSlot
          ? { date: input.preferredDate, timeSlot: input.preferredTimeSlot }
          : null;
    const slotChanged = (oldSlot?.date ?? null) !== (newSlot?.date ?? null) || (oldSlot?.timeSlot ?? null) !== (newSlot?.timeSlot ?? null);
    let resolvedSlot: { date: Date; maxBookings: number } | null = null;
    if (slotChanged && newSlot) {
      if (!request.professionalProfileId) {
        throw new BadRequestException("Una fascia oraria preferita richiede un professionista specifico.");
      }
      resolvedSlot = await this.resolveGenericSlot(request.professionalProfileId, newSlot.date, newSlot.timeSlot, request.serviceMode ?? "HOME");
    }

    const newPhotos = input.photoUrls ?? request.photoUrls;
    if (input.photoUrls?.length) {
      const requestCategory = await this.prisma.category.findUnique({ where: { id: request.categoryId }, select: { slug: true } });
      if (requestCategory && !requestPhotosAllowed([requestCategory.slug])) throw new BadRequestException(NO_REQUEST_PHOTOS_ERROR);
    }
    const parts: RequestEditPart[] = [];
    if (input.description.trim() !== request.description.trim()) parts.push("description");
    if (newPhotos.join("\n") !== request.photoUrls.join("\n")) parts.push("photos");
    const sameText = (next: string | undefined, prev: string | null) => (next === undefined ? true : (next.trim() || null) === (prev ?? null));
    if (
      newCity !== request.city ||
      newAddress !== request.address ||
      !sameText(input.houseNumber, request.houseNumber) ||
      !sameText(input.postalCode, request.postalCode) ||
      !sameText(input.addressExtra, request.addressExtra)
    ) {
      parts.push("address");
    }

    const data: Prisma.GuidedRequestUpdateInput = {
      description: input.description,
      city: newCity,
      address: newAddress,
      ...(matchPoint ?? {}),
      ...(input.recipientName !== undefined ? { recipientName: input.recipientName.trim() || null } : {}),
      ...(input.recipientSurname !== undefined ? { recipientSurname: input.recipientSurname.trim() || null } : {}),
      ...(input.recipientPhone !== undefined ? { recipientPhone: input.recipientPhone.trim() || null } : {}),
      ...(input.houseNumber !== undefined ? { houseNumber: input.houseNumber.trim() || null } : {}),
      ...(input.addressExtra !== undefined ? { addressExtra: input.addressExtra.trim() || null } : {}),
      ...(input.postalCode !== undefined ? { postalCode: input.postalCode.trim() || null } : {}),
      ...(input.province !== undefined ? { province: input.province.trim() || null } : {}),
      ...(input.photoUrls !== undefined ? { photoUrls: input.photoUrls } : {}),
      ...(input.serviceMode !== undefined ? { serviceMode: input.serviceMode } : {}),
      ...(slotChanged
        ? {
            preferredDate: resolvedSlot?.date ?? null,
            preferredTimeSlot: newSlot?.timeSlot ?? null,
            // "Quando ti serve?" segue il giorno scelto, come nel modulo; l'urgente resta urgente.
            ...(newSlot && request.timing !== "TODAY" ? { timing: timingForPreferredDate(newSlot.date) } : {}),
          }
        : {}),
    };
    let updated;
    try {
      updated = await this.prisma.$transaction(
        async (tx) => {
          if (resolvedSlot && newSlot && request.professionalProfileId) {
            // Riconta dentro la transazione, senza questa richiesta: stessa
            // cautela dell'invio contro due clienti sull'ultimo posto.
            // Contano solo i lavori fissati, come nell'agenda (takenInSlot).
            const taken = await takenInSlot(tx, request.professionalProfileId, resolvedSlot.date, newSlot.timeSlot, request.serviceMode ?? "HOME");
            if (taken >= resolvedSlot.maxBookings) {
              throw new ConflictException("Questo orario è appena stato preso: scegline un altro, oppure \"Nessuna preferenza\".");
            }
          }
          return tx.guidedRequest.update({ where: { id: request.id }, data });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2034") {
        throw new ConflictException("Questo orario è appena stato preso: scegline un altro, oppure \"Nessuna preferenza\".");
      }
      throw err;
    }

    // Cronologia e avviso ai professionisti che l'hanno ricevuta (nessuno ha
    // ancora risposto, quoteCount === 0 sopra): si dice cosa è cambiato
    // (scelta di Luca). Del destinatario non si dice nulla (§5 punto 9):
    // cambiato solo quello, resta la riga di sempre e nessun avviso.
    if (slotChanged || parts.length > 0 || this.recipientChanged(request, input)) {
      const message = requestEditTimelineMessage({ from: oldSlot, to: newSlot, slotChanged, parts });
      const leads = await this.prisma.lead.findMany({
        where: { guidedRequestId: request.id },
        select: { professionalProfileId: true, status: true, professionalProfile: { select: { userId: true } } },
      });
      await Promise.all(leads.map((lead) => this.timelineService.log(request.id, lead.professionalProfileId, "CLIENT", message)));
      if (slotChanged || parts.length > 0) {
        const category = await this.prisma.category.findUnique({ where: { id: request.categoryId }, select: { label: true } });
        const type = slotChanged ? "REQUEST_SLOT_CHANGED" : "REQUEST_EDITED";
        for (const lead of leads.filter((candidate) => candidate.status !== "DECLINED" && candidate.status !== "EXPIRED")) {
          await this.notifyRequestEdited(lead.professionalProfile.userId, type, {
            guidedRequestId: request.id,
            category: category?.label ?? null,
            city: updated.city || null,
            serviceMode: updated.serviceMode,
            jobLabel: notificationJobLabel(updated.description),
            parts,
            ...(slotChanged ? { from: oldSlot, to: newSlot } : {}),
          });
        }
      }
    }

    return {
      id: updated.id,
      description: updated.description,
      city: updated.city,
      address: updated.address,
      recipientName: updated.recipientName,
      recipientSurname: updated.recipientSurname,
      recipientPhone: updated.recipientPhone,
      houseNumber: updated.houseNumber,
      addressExtra: updated.addressExtra,
      postalCode: updated.postalCode,
      province: updated.province,
      photoUrls: updated.photoUrls,
      preferredDate: updated.preferredDate ? updated.preferredDate.toISOString().slice(0, 10) : null,
      preferredTimeSlot: updated.preferredTimeSlot,
    };
  }

  /** Cambiato solo chi apre la porta (nome, cognome, telefono): mai detto al professionista. */
  private recipientChanged(
    request: { recipientName: string | null; recipientSurname: string | null; recipientPhone: string | null },
    input: GuidedRequestUpdateInput,
  ): boolean {
    const changed = (next: string | undefined, prev: string | null) => next !== undefined && (next.trim() || null) !== prev;
    return changed(input.recipientName, request.recipientName) || changed(input.recipientSurname, request.recipientSurname) || changed(input.recipientPhone, request.recipientPhone);
  }

  /**
   * Avviso di una richiesta cambiata prima del preventivo
   * (docs/changelog/2026-12-01-cambiare-orario-richiesta.md): nella
   * campanella resta solo l'ultimo cambio della stessa richiesta, e l'email
   * parte al massimo una ogni REQUEST_EDIT_EMAIL_GAP_MINUTES (scelta di
   * Luca: il cliente che prova tre orari non manda tre email).
   */
  private async notifyRequestEdited(userId: string, type: "REQUEST_SLOT_CHANGED" | "REQUEST_EDITED", payload: Prisma.InputJsonObject & { guidedRequestId: string }): Promise<void> {
    const editTypes = ["REQUEST_SLOT_CHANGED", "REQUEST_EDITED"];
    const sameRequest = { userId, type: { in: editTypes }, payload: { path: ["guidedRequestId"], equals: payload.guidedRequestId } };
    const recent = await this.prisma.notification.count({
      where: { ...sameRequest, createdAt: { gte: new Date(Date.now() - REQUEST_EDIT_EMAIL_GAP_MINUTES * 60_000) } },
    });
    // Un'email ancora da spedire (sera e notte) non si spegne: la porta lei.
    await this.prisma.notification.updateMany({ where: { ...sameRequest, readAt: null, emailHoldUntil: null }, data: { readAt: new Date() } });
    await this.notificationsService.notify(userId, type, payload, { noEmail: recent > 0 });
  }

  /**
   * "Elimina richiesta" del cliente (docs/CHANGELOG.md §343, decisione
   * dell'utente): una sola azione finché la richiesta non ha portato a un
   * lavoro. Per il cliente sparisce subito; se era aperta si chiude
   * (CANCELED_BY_CLIENT, i Lead ancora in attesa diventano EXPIRED) e i
   * professionisti la vedono "Ritirata dal cliente", con il motivo se c'è,
   * senza email. Resta nel database, visibile all'admin con chat e
   * preventivi, finché `purgeClientDeletedRequests` non la cancella davvero
   * (mai se è stata segnalata: servono le prove). "Annulla" per qualche
   * minuto: `restoreDeletedByClient`.
   * Con una prenotazione (anche annullata) non si elimina: documenta un
   * lavoro, e `Booking.quoteId` non è in cascata. Si archivia.
   */
  async deleteByClient(clientId: string, id: string, reason?: RequestWithdrawReason): Promise<void> {
    const request = await this.prisma.guidedRequest.findUnique({ where: { id } });
    if (!request || request.deletedByClientAt) {
      throw new NotFoundException("Richiesta non trovata.");
    }
    if (request.clientId !== clientId) {
      throw new ForbiddenException("Questa richiesta non è tua.");
    }
    const bookingCount = await this.prisma.booking.count({ where: { quote: { guidedRequestId: id } } });
    if (bookingCount > 0) {
      throw new ForbiddenException("Questa richiesta è diventata un lavoro: non si può eliminare, puoi archiviarla.");
    }
    const wasOpen = request.status !== "CLOSED";
    const leads = wasOpen
      ? await this.prisma.lead.findMany({ where: { guidedRequestId: id }, select: { professionalProfileId: true, status: true, professionalProfile: { select: { userId: true } } } })
      : [];
    const category = wasOpen ? await this.prisma.category.findUnique({ where: { id: request.categoryId }, select: { label: true } }) : null;
    await this.prisma.$transaction([
      ...(wasOpen ? [this.prisma.lead.updateMany({ where: { guidedRequestId: id, status: "PENDING" }, data: { status: "EXPIRED" } })] : []),
      this.prisma.guidedRequest.update({
        where: { id },
        data: {
          ...(wasOpen ? { status: "CLOSED" as const, closedReason: "CANCELED_BY_CLIENT" as const } : {}),
          deletedByClientAt: new Date(),
          deletedWhileOpen: wasOpen,
          withdrawReason: reason ?? null,
        },
      }),
      // Le sue notifiche porterebbero a una scheda che per lui non c'è più.
      this.prisma.notification.updateMany({
        where: { userId: clientId, readAt: null, payload: { path: ["guidedRequestId"], equals: id } },
        data: { readAt: new Date() },
      }),
    ]);
    await Promise.all(
      leads.map((lead) => this.timelineService.log(id, lead.professionalProfileId, "CLIENT", WITHDRAWN_TIMELINE_MESSAGE)),
    );
    // Avviso solo sul sito a chi l'aveva ricevuta e non l'aveva rifiutata
    // (collaudo B-09; niente email, §343), e il "Nuova richiesta" ancora da
    // leggere si spegne: non c'è più niente da fare.
    for (const lead of leads.filter((candidate) => candidate.status !== "DECLINED")) {
      const userId = lead.professionalProfile.userId;
      await this.prisma.notification.updateMany({
        where: { userId, readAt: null, type: "NEW_LEAD", payload: { path: ["guidedRequestId"], equals: id } },
        data: { readAt: new Date() },
      });
      await this.notificationsService.notify(userId, "REQUEST_WITHDRAWN", {
        guidedRequestId: id,
        category: category?.label ?? null,
        city: request.city || null,
        jobLabel: notificationJobLabel(request.description),
        ...(reason ? { reason } : {}),
      });
    }
  }

  /**
   * "Annulla" subito dopo "Elimina richiesta" (§343): la richiesta torna
   * com'era, riaperta se era aperta, e sparisce la riga "ritirata" dalla
   * chat dei professionisti. Solo entro REQUEST_RESTORE_WINDOW_MINUTES.
   */
  async restoreDeletedByClient(clientId: string, id: string): Promise<void> {
    const request = await this.prisma.guidedRequest.findUnique({ where: { id } });
    if (!request || request.clientId !== clientId || !request.deletedByClientAt) {
      throw new NotFoundException("Richiesta non trovata.");
    }
    const deletedAt = request.deletedByClientAt;
    if (Date.now() - deletedAt.getTime() > REQUEST_RESTORE_WINDOW_MINUTES * 60_000) {
      throw new ForbiddenException("È passato troppo tempo per annullare l'eliminazione.");
    }
    const reopen = request.deletedWhileOpen && request.closedReason === "CANCELED_BY_CLIENT";
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.guidedRequest.update({
        where: { id },
        data: {
          deletedByClientAt: null,
          deletedWhileOpen: false,
          withdrawReason: null,
          ...(reopen ? { status: "OPEN" as const, closedReason: null } : {}),
        },
      }),
      // Tornano in attesa solo i Lead chiusi dall'eliminazione: quelli
      // scaduti da soli hanno una scadenza già passata.
      ...(reopen
        ? [
            this.prisma.lead.updateMany({
              where: { guidedRequestId: id, status: "EXPIRED", OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
              data: { status: "PENDING" },
            }),
            this.prisma.conversationEvent.deleteMany({
              where: { guidedRequestId: id, automatic: true, message: WITHDRAWN_TIMELINE_MESSAGE, createdAt: { gte: deletedAt } },
            }),
            // Anche l'avviso "ritirata" ai professionisti (collaudo B-09).
            this.prisma.notification.deleteMany({
              where: { type: "REQUEST_WITHDRAWN", createdAt: { gte: deletedAt }, payload: { path: ["guidedRequestId"], equals: id } },
            }),
          ]
        : []),
    ]);
  }

  /**
   * Cancellazione vera delle richieste eliminate dai clienti (§343), una
   * volta al giorno: dopo CLIENT_DELETED_REQUEST_RETENTION_DAYS, con Lead,
   * preventivi, chat e notifiche in cascata, e foto e video da Cloudinary. Se un professionista l'ha
   * segnalata resta come prova fino a REPORTED_REQUEST_RETENTION_MONTHS mesi
   * dall'ultima decisione, mai con la segnalazione o il ricorso aperti (prima
   * per sempre, docs/changelog/2026-12-23-scadenze-chat-foto.md). Mai se ha un
   * lavoro (non si può eliminare comunque).
   */
  @ScheduledJob(CronExpression.EVERY_DAY_AT_4AM)
  async purgeClientDeletedRequests(now = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - CLIENT_DELETED_REQUEST_RETENTION_DAYS * 24 * 60 * 60_000);
    const candidates = await this.prisma.guidedRequest.findMany({
      where: { deletedByClientAt: { lt: cutoff }, quotes: { none: { booking: { isNot: null } } } },
      select: {
        id: true,
        clientId: true,
        photoUrls: true,
        timelineEvents: { select: { mediaUrls: true, professionalProfile: { select: { userId: true } } } },
      },
      take: 500,
    });
    if (candidates.length === 0) return 0;
    const reportCutoff = new Date(now);
    reportCutoff.setUTCMonth(reportCutoff.getUTCMonth() - REPORTED_REQUEST_RETENTION_MONTHS);
    const reported = await this.prisma.contentReport.findMany({
      where: {
        targetType: "GUIDED_REQUEST",
        targetId: { in: candidates.map((c) => c.id) },
        OR: [
          ...OPEN_REPORT.OR,
          { resolvedAt: null },
          { resolvedAt: { gte: reportCutoff } },
          { appealRejectedAt: { gte: reportCutoff } },
          { revertedAt: { gte: reportCutoff } },
        ],
      },
      select: { targetId: true },
    });
    const keep = new Set(reported.map((r) => r.targetId));
    let purged = 0;
    for (const request of candidates) {
      if (keep.has(request.id)) continue;
      const requestId = request.id;
      // Prima i file e poi la riga: senza la riga nessuno saprebbe più che il file c'è ancora.
      if (this.cloudinary) {
        const urls = [...(await requestPhotosNotShared(this.prisma, requestId, request.photoUrls)), ...request.timelineEvents.flatMap((event) => event.mediaUrls)];
        const owners = [request.clientId, ...request.timelineEvents.map((event) => event.professionalProfile.userId)];
        if (!(await deleteExpiredMedia(this.cloudinary, owners, urls))) continue;
      }
      await this.prisma.$transaction([
        this.prisma.notification.deleteMany({ where: { payload: { path: ["guidedRequestId"], equals: requestId } } }),
        this.prisma.guidedRequest.delete({ where: { id: requestId } }),
      ]);
      purged += 1;
    }
    if (purged > 0) this.logger.log(`Richieste eliminate dai clienti cancellate: ${purged}`);
    return purged;
  }

  /**
   * Stato aggregato di una richiesta guidata per il cliente (CLAUDE.md
   * §14): solo tre numeri, mai l'identità dei professionisti contattati né
   * dettagli interni (expiresAt, wasExpanded — quelli restano solo lato
   * professionista/debug). "responded" conta chi ha inviato almeno un
   * preventivo (qualunque stato attuale, anche se poi ritirato/rifiutato:
   * la domanda è "ha risposto", non "il preventivo è ancora valido").
   * Nessuna relazione diretta Lead→Quote nello schema: il conteggio passa
   * per guidedRequestId, non serve nemmeno passare da Lead.
   */
  async getStatus(clientId: string, id: string): Promise<GuidedRequestStatusSummary> {
    const request = await this.prisma.guidedRequest.findUnique({ where: { id } });
    if (!request) {
      throw new NotFoundException("Richiesta non trovata.");
    }
    if (request.clientId !== clientId) {
      throw new ForbiddenException("Questa richiesta non è tua.");
    }

    const [totalContacted, responded, pending] = await Promise.all([
      this.prisma.lead.count({ where: { guidedRequestId: id } }),
      this.prisma.quote.count({ where: { guidedRequestId: id } }),
      // expiresAt nullo: professionista scelto dal cliente, senza scadenza (§209).
      this.prisma.lead.count({
        where: { guidedRequestId: id, status: "PENDING", OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
      }),
    ]);
    return statusSummaryFor(request, { totalContacted, responded, pending });
  }

  /**
   * Lo stesso stato di getStatus per tutte le richieste del cliente in una
   * sola chiamata: "Le mie richieste" ne faceva una per scheda, e ogni
   * risposta ridisegnava la pagina (docs/changelog/2026-12-09-le-mie-richieste-leggera.md).
   * Tre conteggi raggruppati invece di tre per richiesta.
   */
  async getStatusesForClient(clientId: string): Promise<Record<string, GuidedRequestStatusSummary>> {
    const requests = await this.prisma.guidedRequest.findMany({
      where: { clientId },
      select: { id: true, status: true, closedReason: true, waitingTrade: true },
    });
    if (requests.length === 0) return {};
    const ids = requests.map((request) => request.id);
    const [contacted, quoted, pendingLeads] = await Promise.all([
      this.prisma.lead.groupBy({ by: ["guidedRequestId"], where: { guidedRequestId: { in: ids } }, _count: { _all: true } }),
      this.prisma.quote.groupBy({ by: ["guidedRequestId"], where: { guidedRequestId: { in: ids } }, _count: { _all: true } }),
      this.prisma.lead.groupBy({
        by: ["guidedRequestId"],
        where: { guidedRequestId: { in: ids }, status: "PENDING", OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
        _count: { _all: true },
      }),
    ]);
    const countOf = (rows: { guidedRequestId: string | null; _count: { _all: number } }[]) =>
      new Map(rows.map((row) => [row.guidedRequestId, row._count._all]));
    const contactedBy = countOf(contacted);
    const quotedBy = countOf(quoted);
    const pendingBy = countOf(pendingLeads);
    const result: Record<string, GuidedRequestStatusSummary> = {};
    for (const request of requests) {
      result[request.id] = statusSummaryFor(request, {
        totalContacted: contactedBy.get(request.id) ?? 0,
        responded: quotedBy.get(request.id) ?? 0,
        pending: pendingBy.get(request.id) ?? 0,
      });
    }
    return result;
  }

  /**
   * A quanti professionisti arriverebbe la richiesta senza e con "Urgente"
   * (docs/CHANGELOG.md §344): stessa selezione del fan-out, così il
   * riepilogo del modulo mostra un numero vero. Con `excludeProfileId`
   * (richiesta diretta) conta l'inoltro: zona del cliente o, se manca,
   * quella del professionista scelto, come in forwardDirectRequest.
   */
  async reach(input: {
    categorySlugs: string[];
    city?: string;
    serviceMode?: string;
    excludeProfileId?: string;
    /** Indirizzo scelto nel modulo: si conta da lì come farà lo smistamento (docs/changelog/2026-12-09-ricerca-migliorie.md). */
    point?: { matchLatitude: number; matchLongitude: number } | null;
  }): Promise<GuidedRequestReach> {
    const categories = input.categorySlugs.length
      ? await this.prisma.category.findMany({ where: { slug: { in: input.categorySlugs.slice(0, 5) } }, select: { id: true } })
      : [];
    if (categories.length === 0) return { standard: 0, urgent: 0 };
    let zone = input.city?.trim() ?? "";
    if (!zone && input.excludeProfileId) {
      const chosen = await this.prisma.professionalProfile.findUnique({ where: { id: input.excludeProfileId }, select: { city: true } });
      zone = chosen?.city ?? "";
    }
    const opts = { excludeProfileId: input.excludeProfileId, remoteOnly: input.serviceMode === "ONLINE", point: input.point ?? null };
    // Più categorie: professionisti diversi, chi ne fa due conta una volta.
    const count = async (isUrgent: boolean) => {
      const ids = new Set<string>();
      for (const category of categories) {
        for (const match of await this.matchProfilesForFanOut(category.id, zone, isUrgent, opts)) ids.add(match.profile.id);
      }
      return ids.size;
    };
    const [standard, urgent] = await Promise.all([count(false), count(true)]);
    return { standard, urgent };
  }

  /**
   * Professionisti compatibili col fan-out di una richiesta guidata:
   * stessa categoria + entro il raggio di ingaggio del professionista
   * candidato (engagementRadiusKm per le richieste standard,
   * urgentEngagementRadiusKm per quelle urgenti — indipendenti tra loro,
   * richiesta esplicita dell'utente), non più un match esatto sulla
   * stringa città. La posizione della richiesta viene geocodificata dal
   * nome del comune (`findComuneByName`, stesso dataset ISTAT già usato
   * per geolocalizzare il professionista in upsertMyProfile — nessun nuovo
   * servizio di geocoding introdotto). Se il comune non è riconosciuto
   * (nome libero non presente nel dataset), si ricade sul comportamento
   * storico (match esatto per stringa città) invece di non inoltrare la
   * richiesta a nessuno: fallire in modo silenzioso qui costerebbe un
   * intero fan-out perso, peggio del comportamento meno preciso che
   * sostituisce.
   */
  private async matchProfilesForFanOut(
    categoryId: string,
    city: string,
    isUrgent: boolean,
    opts: {
      excludeProfileId?: string;
      remoteOnly?: boolean;
      tradeKeywords?: string[];
      /** Posizione dell'indirizzo della richiesta, se Google l'ha trovata (docs/changelog/2026-12-09-ricerca-migliorie.md). */
      point?: { matchLatitude: number | null; matchLongitude: number | null } | null;
      /** Lavoro chiesto: in "Traslochi e sgomberi" non tutti possono fare tutto (`moving-worker.ts`). */
      work?: { categorySlug: string; description: string };
    } = {},
  ): Promise<MatchedCandidate[]> {
    const { excludeProfileId, remoteOnly, tradeKeywords, point, work } = opts;
    // Richiesta in attesa di un mestiere (docs/changelog/2026-11-17-richieste-in-attesa.md):
    // chi lo dichiara nelle prestazioni, nei patentini o nella descrizione, di
    // qualunque categoria, come la ricerca "Chi offre…". Senza parole, nessuno.
    if (tradeKeywords && tradeKeywords.length === 0) return [];
    const scopeWhere: Prisma.ProfessionalProfileWhereInput = tradeKeywords
      ? { OR: tradeKeywordsWhere(tradeKeywords) }
      : // Categoria principale o una delle aggiuntive (docs/CHANGELOG.md §217).
        { OR: [{ categoryId }, { extraCategories: { some: { id: categoryId } } }] };
    // Un professionista che ha eliminato l'account (soft-delete) non entra
    // mai nel fan-out — stesso filtro già applicato a search()/getById().
    const found = await this.prisma.professionalProfile.findMany({
      where: {
        deletedAt: null,
        suspendedAt: null,
        pausedAt: null,
        // Profilo creato da un operatore, non ancora confermato (§170).
        invitePendingAt: null,
        // Mai una richiesta vera a un profilo dimostrativo (collaudo 08/11, miglioria E1).
        isDemo: false,
        // Nessuna nuova richiesta per 14 giorni dopo la 3ª segnalazione accolta (§167),
        // né durante la pausa scelta dal professionista (collaudo C-16).
        AND: [
          scopeWhere,
          // Dati fiscali compilati (docs/CHANGELOG.md §239, §241).
          publicVisibilityWhere(),
          { OR: [{ requestsBlockedUntil: null }, { requestsBlockedUntil: { lte: new Date() } }] },
          { OR: [{ awayUntil: null }, { awayUntil: { lte: new Date() } }] },
        ],
        ...(excludeProfileId ? { id: { not: excludeProfileId } } : {}),
        // Intervento online: solo chi offre consulenza da remoto (§210).
        ...(remoteOnly ? { remoteAvailable: true } : {}),
      },
    });
    const eligible = work ? await movingEligibleIds(this.prisma, work.categorySlug, work.description, found.map((profile) => profile.id)) : null;
    const candidates = eligible ? found.filter((profile) => eligible.has(profile.id)) : found;
    const trimmedCity = city.trim();
    // Città facoltativa per una richiesta "online": senza una zona il raggio
    // non si applica, il match ricade su chi offre consulenza da remoto.
    if (!trimmedCity) {
      return candidates.filter((profile) => profile.remoteAvailable).map((profile) => ({ profile, distanceKm: null, radiusKm: null }));
    }
    const requestComune = findComuneByName(trimmedCity);
    if (!requestComune) {
      return candidates
        .filter((profile) => profile.city.toLowerCase() === trimmedCity.toLowerCase())
        .map((profile) => ({ profile, distanceKm: null, radiusKm: null }));
    }
    const matched: MatchedCandidate[] = [];
    // Da casa del cliente quando l'indirizzo c'è, altrimenti dal centro del comune.
    const origin = requestMatchPoint(requestComune, point);
    for (const profile of candidates) {
      // Stessa regola della ricerca (workAreaMatch); senza coordinate mai dentro.
      const match = workAreaMatch(profile, origin, isUrgent);
      if (match?.covers) matched.push({ profile, distanceKm: match.distanceKm, radiusKm: match.radiusKm });
    }
    return matched;
  }

  /**
   * Coinvolge un professionista APPENA CREATO nelle richieste guidate
   * ancora aperte e compatibili — CLAUDE.md §14, STEP 4. Solo per le
   * richieste rimaste senza nessun Lead PENDING attivo (coda di riserva
   * del fan-out originale esaurita): se c'è già qualcuno in corsa non ha
   * senso aggiungerne un altro adesso, arriverà comunque se quelli
   * scadono/vengono rifiutati tramite expandLeadQueue — solo che quella
   * coda è stata "congelata" al momento del fan-out originale e non
   * include chi non esisteva ancora, da qui questo secondo canale.
   * Richieste dirette a un professionista specifico (professionalProfileId
   * valorizzato) sono escluse: sono già una scelta esplicita del cliente,
   * non fan-out generico.
   */
  async matchNewProfileToOpenRequests(profile: {
    id: string;
    userId: string;
    /** Categorie per cui cercare richieste aperte: tutte alla creazione, solo le nuove quando le cambia. */
    categoryIds: string[];
    latitude: number;
    longitude: number;
    engagementRadiusKm: number;
    urgentEngagementRadiusKm: number;
    remoteAvailable: boolean;
  }): Promise<void> {
    // Comune non ancora geocodificato (0,0 placeholder) — stessa
    // convenzione già usata in matchProfilesForFanOut, mai eleggibile.
    if (profile.latitude === 0 && profile.longitude === 0) return;
    // Solo chi è già visibile nella ricerca, con gli stessi filtri dello
    // smistamento (collaudo 0-01, docs/changelog/2026-11-02-iscrizione-verifica-professionisti.md):
    // prima un professionista appena iscritto, senza dati fiscali, riceveva
    // subito le richieste aperte. Diventato visibile le riceve da
    // `matchWhenVisible`.
    if (!(await this.receivesRequests(profile.id))) return;

    const now = new Date();
    const openRequests = await this.prisma.guidedRequest.findMany({
      where: {
        status: { in: ["OPEN", "MATCHED"] },
        categoryId: { in: profile.categoryIds },
        professionalProfileId: null,
        // Scelti dal cliente (§393): solo a loro, mai a chi si iscrive dopo.
        chosenProfileIds: { isEmpty: true },
        // In attesa di un mestiere: arrivano per mestiere, non per categoria (matchProfileToWaitingTrades).
        waitingTrade: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      include: { category: true },
    });

    for (const request of openRequests) {
      // Ogni richiesta generale va a tutti i compatibili (§210): anche a chi
      // si iscrive dopo, purché non l'abbia già ricevuta.
      if (request.serviceMode === "ONLINE" && !profile.remoteAvailable) continue;
      if (!(await movingEligibleIds(this.prisma, request.category.slug, request.description, [profile.id])).has(profile.id)) continue;
      const alreadyReceived = await this.prisma.lead.count({ where: { guidedRequestId: request.id, professionalProfileId: profile.id } });
      if (alreadyReceived > 0) continue;
      // Nessun destinatario finora: il cliente aveva inviato la richiesta
      // quando in zona non c'era nessuno e va avvisato (docs/CHANGELOG.md §271).
      const isFirstRecipient = (await this.prisma.lead.count({ where: { guidedRequestId: request.id } })) === 0;

      const requestComune = findComuneByName(request.city);
      if (!requestComune) continue;
      if (!workAreaMatch(profile, requestMatchPoint(requestComune, request), request.isUrgent)?.covers) continue;

      await this.prisma.lead.create({
        data: {
          guidedRequestId: request.id,
          professionalProfileId: profile.id,
          priceEurCents: request.isUrgent ? LEAD_PRICE_URGENT_EUR_CENTS : LEAD_PRICE_STANDARD_EUR_CENTS,
          expiresAt: null,
          wasExpanded: true,
        },
      });
      await this.prisma.guidedRequest.update({ where: { id: request.id }, data: { status: "MATCHED" } });
      await this.notificationsService.notify(profile.userId, "NEW_LEAD", {
        guidedRequestId: request.id,
        category: request.category.label,
        city: request.city,
        serviceMode: request.serviceMode ?? null,
        timing: request.timing ?? null,
        isUrgent: request.isUrgent,
        respondUntil: respondUntilForEmail(request),
        audience: "shared",
      }, { emailInSummary: true });
      if (isFirstRecipient) {
        await this.notificationsService.notify(request.clientId, "REQUEST_MATCHED_LATER", { guidedRequestId: request.id });
      }
      // Metriche di affidabilità (CLAUDE.md §15, evento 1).
      await this.professionalMetricsService.recordRequestReceived(profile.id);
      await this.timelineService.log(
        request.id,
        profile.id,
        "SYSTEM",
        "La richiesta ti è stata inoltrata: sei un professionista compatibile appena iscritto.",
      );
    }
    await this.matchProfileToWaitingTrades(profile.id);
  }

  /**
   * Quante richieste in attesa di un mestiere ci sono vicino a una città, per
   * i mestieri che il professionista scrive nelle prestazioni o nella
   * descrizione (decisione di Luca del 17/11/2026: "Vicino a te ci sono 3
   * richieste" durante l'iscrizione). Solo il nome del mestiere e il numero,
   * entro il raggio di partenza di un profilo nuovo.
   */
  async waitingNearby(city: string, text: string): Promise<{ trade: string; count: number }[]> {
    const comune = findComuneByName(city.trim());
    if (!comune || !text.trim()) return [];
    const now = new Date();
    const requests = await this.prisma.guidedRequest.findMany({
      where: {
        waitingTrade: { not: null },
        status: { in: ["OPEN", "MATCHED"] },
        deletedByClientAt: null,
        hiddenAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      select: { city: true, waitingTrade: true, waitingTradeKey: true },
      take: 2000,
    });
    const counts = new Map<string, number>();
    for (const request of requests) {
      const keywords = waitingTradeKeywords({ key: request.waitingTradeKey, name: request.waitingTrade });
      if (!request.waitingTrade || !textsMatchWaitingTrade(keywords, [text])) continue;
      const requestComune = findComuneByName(request.city);
      if (!requestComune) continue;
      if (calculateDistanceKm(requestComune.lat, requestComune.lon, comune.lat, comune.lon) > WAITING_NEARBY_RADIUS_KM) continue;
      counts.set(request.waitingTrade, (counts.get(request.waitingTrade) ?? 0) + 1);
    }
    return [...counts.entries()].map(([trade, count]) => ({ trade, count })).sort((a, b) => b.count - a.count);
  }

  /**
   * Richieste in attesa di un mestiere (docs/changelog/2026-11-17-richieste-in-attesa.md,
   * decisioni di Luca del 17/11/2026): appena il professionista è visibile e
   * dichiara quel mestiere nelle prestazioni, nei patentini o nella
   * descrizione, riceve le richieste aperte nel suo raggio, anche vecchie
   * (nessuna domanda al cliente prima, decisione di Luca). Si può chiamare a
   * ogni salvataggio del profilo: una richiesta già ricevuta non si ripete.
   */
  async matchProfileToWaitingTrades(professionalProfileId: string): Promise<void> {
    if (!(await this.receivesRequests(professionalProfileId))) return;
    const profile = await this.prisma.professionalProfile.findUnique({
      where: { id: professionalProfileId },
      select: {
        id: true,
        userId: true,
        isDemo: true,
        categoryId: true,
        category: { select: { slug: true } },
        extraCategories: { select: { slug: true } },
        latitude: true,
        longitude: true,
        engagementRadiusKm: true,
        remoteAvailable: true,
        bio: true,
        certifications: true,
        services: { select: { name: true, categorySlug: true } },
      },
    });
    // Mai a un profilo dimostrativo né senza coordinate vere (come matchProfilesForFanOut).
    if (!profile || profile.isDemo || (profile.latitude === 0 && profile.longitude === 0)) return;

    const now = new Date();
    const requests = await this.prisma.guidedRequest.findMany({
      where: {
        waitingTrade: { not: null },
        status: { in: ["OPEN", "MATCHED"] },
        deletedByClientAt: null,
        hiddenAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        leads: { none: { professionalProfileId: profile.id } },
      },
      select: { id: true, clientId: true, city: true, serviceMode: true, timing: true, expiresAt: true, preferredDate: true, createdAt: true, waitingTrade: true, waitingTradeKey: true, matchLatitude: true, matchLongitude: true },
    });

    for (const request of requests) {
      const trade = { key: request.waitingTradeKey, name: request.waitingTrade };
      const keywords = waitingTradeKeywords(trade);
      // Un lavoro diventato mestiere del sito (antennista e antifurto → Antennista,
      // docs/changelog/2026-12-16-mestiere-antennista.md): arriva a chi sceglie il mestiere.
      const tradeCategory = waitingTradeCategory(request.waitingTradeKey);
      const byCategory = tradeCategory !== null && [profile.category.slug, ...profile.extraCategories.map((category) => category.slug)].includes(tradeCategory);
      if (!byCategory) {
        if (keywords.length === 0) continue;
        if (!textsMatchWaitingTrade(keywords, [...profile.services.map((service) => service.name), profile.certifications, profile.bio])) continue;
      }
      if (request.serviceMode === "ONLINE" && !profile.remoteAvailable) continue;
      const requestComune = findComuneByName(request.city);
      if (!requestComune) continue;
      if (!workAreaMatch(profile, requestMatchPoint(requestComune, request))?.covers) continue;

      const isFirstRecipient = (await this.prisma.lead.count({ where: { guidedRequestId: request.id } })) === 0;
      // Al primo che la riceve la richiesta prende il suo mestiere: quello della
      // prestazione con le parole del lavoro, se ce l'ha, altrimenti il principale.
      let categoryId: string | undefined;
      if (isFirstRecipient) {
        const tradeService = profile.services.find((service) => service.categorySlug && textsMatchWaitingTrade(keywords, [service.name]));
        const slug = byCategory ? tradeCategory : tradeService?.categorySlug;
        const serviceCategory = slug ? await this.prisma.category.findUnique({ where: { slug }, select: { id: true } }) : null;
        categoryId = serviceCategory?.id ?? profile.categoryId;
      }
      await this.prisma.lead.create({
        data: { guidedRequestId: request.id, professionalProfileId: profile.id, priceEurCents: LEAD_PRICE_STANDARD_EUR_CENTS, expiresAt: null, wasExpanded: true },
      });
      await this.prisma.guidedRequest.update({ where: { id: request.id }, data: { status: "MATCHED", ...(categoryId ? { categoryId } : {}) } });
      await this.notificationsService.notify(profile.userId, "NEW_LEAD", {
        guidedRequestId: request.id,
        category: request.waitingTrade,
        city: request.city,
        serviceMode: request.serviceMode ?? null,
        timing: request.timing ?? null,
        isUrgent: false,
        respondUntil: respondUntilForEmail({ ...request, isUrgent: false }),
        audience: "shared",
      }, { emailInSummary: true });
      if (isFirstRecipient) {
        await this.notificationsService.notify(request.clientId, "REQUEST_MATCHED_LATER", { guidedRequestId: request.id });
      }
      await this.professionalMetricsService.recordRequestReceived(profile.id);
      await this.timelineService.log(request.id, profile.id, "SYSTEM", waitingRequestTimelineMessage(request.createdAt, now));
    }
  }

  /**
   * "Rispondi" dalla bacheca "Lavori cercati" (docs/changelog/2026-11-17-bacheca-rispondi.md):
   * il professionista sceglie lui la richiesta, quindi niente avviso "Nuova
   * richiesta" a lui; il cliente è avvisato se è il primo a riceverla, come
   * per chi si iscrive dopo (§271). Chi chiama ha già controllato che la
   * richiesta sia in bacheca e con posti liberi.
   */
  async addBoardLead(
    professionalProfileId: string,
    guidedRequestId: string,
    now: Date = new Date(),
  ): Promise<"added" | "already" | "saved" | "other-trade" | "too-far" | "no-online" | "closed"> {
    if (!(await this.receivesRequests(professionalProfileId))) return "saved";
    const [profile, request] = await Promise.all([
      this.prisma.professionalProfile.findUnique({
        where: { id: professionalProfileId },
        select: {
          id: true,
          isDemo: true,
          categoryId: true,
          category: { select: { slug: true } },
          extraCategories: { select: { slug: true } },
          latitude: true,
          longitude: true,
          remoteAvailable: true,
          bio: true,
          certifications: true,
          services: { select: { name: true, categorySlug: true } },
        },
      }),
      this.prisma.guidedRequest.findUnique({
        where: { id: guidedRequestId },
        select: { id: true, clientId: true, city: true, description: true, category: { select: { slug: true } }, serviceMode: true, createdAt: true, boardTrade: true, waitingTrade: true, waitingTradeKey: true },
      }),
    ]);
    if (!profile || profile.isDemo || !request?.boardTrade) return "closed";
    const problem = boardReplyProblem({
      request: { ...request, boardTrade: request.boardTrade },
      profile: {
        categorySlugs: [profile.category.slug, ...profile.extraCategories.map((category) => category.slug)],
        services: profile.services,
        certifications: profile.certifications,
        bio: profile.bio,
        latitude: profile.latitude,
        longitude: profile.longitude,
        remoteAvailable: profile.remoteAvailable,
      },
    });
    if (problem) return problem;
    if (request.boardTrade && !request.waitingTrade && !(await movingEligibleIds(this.prisma, request.category.slug, request.description, [profile.id])).has(profile.id)) return "other-trade";

    const isFirstRecipient = (await this.prisma.lead.count({ where: { guidedRequestId } })) === 0;
    // Un lavoro che il sito non ha prende il mestiere del primo che risponde,
    // come in `matchProfileToWaitingTrades`.
    let categoryId: string | undefined;
    if (isFirstRecipient && request.waitingTrade) {
      const keywords = waitingTradeKeywords({ key: request.waitingTradeKey, name: request.waitingTrade });
      const tradeService = profile.services.find((service) => service.categorySlug && textsMatchWaitingTrade(keywords, [service.name]));
      // Lavoro diventato mestiere del sito: la richiesta prende quel mestiere, se il professionista l'ha scelto.
      const tradeCategory = waitingTradeCategory(request.waitingTradeKey);
      const chosen = [profile.category.slug, ...profile.extraCategories.map((category) => category.slug)];
      const slug = tradeCategory && chosen.includes(tradeCategory) ? tradeCategory : tradeService?.categorySlug;
      const serviceCategory = slug ? await this.prisma.category.findUnique({ where: { slug }, select: { id: true } }) : null;
      categoryId = serviceCategory?.id ?? profile.categoryId;
    }
    try {
      await this.prisma.lead.create({
        data: { guidedRequestId, professionalProfileId, priceEurCents: LEAD_PRICE_STANDARD_EUR_CENTS, expiresAt: null, wasExpanded: true, fromBoardAt: now },
      });
    } catch (error) {
      // Due tocchi insieme su "Rispondi": la seconda volta c'è già.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return "already";
      throw error;
    }
    await this.prisma.guidedRequest.update({ where: { id: guidedRequestId }, data: { status: "MATCHED", ...(categoryId ? { categoryId } : {}) } });
    if (isFirstRecipient) {
      await this.notificationsService.notify(request.clientId, "REQUEST_MATCHED_LATER", { guidedRequestId });
    }
    await this.professionalMetricsService.recordRequestReceived(professionalProfileId);
    await this.timelineService.log(guidedRequestId, professionalProfileId, "SYSTEM", "Hai scelto questa richiesta da \"Lavori cercati\": manda il tuo preventivo.");
    return "added";
  }

  /** Il professionista può ricevere richieste generali (stessi filtri di `matchProfilesForFanOut`)? */
  async receivesRequests(professionalProfileId: string): Promise<boolean> {
    const candidate = await this.prisma.professionalProfile.findUnique({
      where: { id: professionalProfileId },
      select: {
        deletedAt: true,
        suspendedAt: true,
        invitePendingAt: true,
        pausedAt: true,
        requestsBlockedUntil: true,
        awayUntil: true,
        demotedUntil: true,
        ...PUBLIC_VISIBILITY_SELECT,
      },
    });
    return (
      !!candidate &&
      !candidate.deletedAt &&
      !candidate.suspendedAt &&
      !candidate.invitePendingAt &&
      !candidate.pausedAt &&
      !publicVisibilityMissing(candidate) &&
      !professionalRestrictions(candidate, new Date()).blocked
    );
  }

  /**
   * Il professionista è appena diventato visibile (dati fiscali completati o
   * corretti): riceve le richieste generali aperte della sua zona, come chi
   * si iscrive dopo una richiesta (§271). Le richieste già ricevute non si
   * ripetono, quindi si può chiamare a ogni salvataggio dei dati fiscali.
   */
  async matchWhenVisible(professionalProfileId: string): Promise<void> {
    const profile = await this.prisma.professionalProfile.findUnique({
      where: { id: professionalProfileId },
      select: {
        id: true,
        userId: true,
        categoryId: true,
        extraCategories: { select: { id: true } },
        latitude: true,
        longitude: true,
        engagementRadiusKm: true,
        urgentEngagementRadiusKm: true,
        remoteAvailable: true,
      },
    });
    if (!profile) return;
    await this.matchNewProfileToOpenRequests({
      id: profile.id,
      userId: profile.userId,
      categoryIds: [profile.categoryId, ...profile.extraCategories.map((category) => category.id)],
      latitude: profile.latitude,
      longitude: profile.longitude,
      engagementRadiusKm: profile.engagementRadiusKm,
      urgentEngagementRadiusKm: profile.urgentEngagementRadiusKm,
      remoteAvailable: profile.remoteAvailable,
    });
  }

  private computeRequestExpiry(isUrgent: boolean): Date {
    return isUrgent ? addDays(new Date(), URGENT_REQUEST_EXPIRY_DAYS) : addDays(new Date(), STANDARD_REQUEST_EXPIRY_DAYS);
  }

  /**
   * Inoltra una richiesta diretta ad altri professionisti simili quando
   * quello scelto non ha risposto entro `forwardAt` (runExpiryCheck) o ha
   * rifiutato, se il cliente ha lasciato attiva la casella (docs/CHANGELOG.md
   * §154, tempi in §209). Una sola volta: la
   * prima chiamata "prenota" l'inoltro con un update condizionato su
   * `forwardedAt` nullo, così due espansioni concorrenti non lo raddoppiano.
   * Stessa selezione per punteggio delle richieste generiche, escluso il
   * professionista scelto: va a tutti i compatibili della zona, senza
   * scadenza (§210).
   */
  private async forwardDirectRequest(guidedRequestId: string): Promise<void> {
    const claimed = await this.prisma.guidedRequest.updateMany({
      where: { id: guidedRequestId, forwardedAt: null, forwardIfNoReply: true, status: { in: ["OPEN", "MATCHED"] } },
      data: { forwardedAt: new Date() },
    });
    if (claimed.count === 0) return;
    const request = await this.prisma.guidedRequest.findUnique({ where: { id: guidedRequestId }, include: { category: true } });
    if (!request) return;

    // Zona: quella scritta dal cliente; se non l'ha indicata (es. intervento
    // online), quella del professionista scelto (docs/CHANGELOG.md §209).
    const chosen = request.professionalProfileId
      ? await this.prisma.professionalProfile.findUnique({ where: { id: request.professionalProfileId }, select: { city: true } })
      : null;
    const zone = request.city.trim() || chosen?.city || "";
    const matched = await this.matchProfilesForFanOut(request.categoryId, zone, request.isUrgent, {
      excludeProfileId: request.professionalProfileId ?? undefined,
      remoteOnly: request.serviceMode === "ONLINE",
      // Il punto dell'indirizzo vale solo per la città della richiesta.
      point: request.city.trim() ? request : null,
      work: { categorySlug: request.category.slug, description: request.description },
    });
    // A tutti i compatibili della zona, come una richiesta generale (§210).
    const selected = matched.map((m) => m.profile);

    if (selected.length === 0) {
      await this.notificationsService.notify(request.clientId, "REQUEST_FORWARD_NO_MATCH", { guidedRequestId });
      return;
    }

    await this.prisma.lead.createMany({
      data: selected.map((profile) => ({
        guidedRequestId,
        professionalProfileId: profile.id,
        priceEurCents: request.isUrgent ? LEAD_PRICE_URGENT_EUR_CENTS : LEAD_PRICE_STANDARD_EUR_CENTS,
        expiresAt: null,
        wasExpanded: true,
      })),
      skipDuplicates: true,
    });
    await this.prisma.guidedRequest.update({ where: { id: guidedRequestId }, data: { status: "MATCHED" } });

    for (const profile of selected) {
      await this.notificationsService.notify(profile.userId, "NEW_LEAD", {
        guidedRequestId,
        category: request.category.label,
        city: request.city,
        serviceMode: request.serviceMode ?? null,
        timing: request.timing ?? null,
        isUrgent: request.isUrgent,
        respondUntil: respondUntilForEmail(request),
        audience: "shared",
      });
      await this.professionalMetricsService.recordRequestReceived(profile.id);
      await this.timelineService.log(
        guidedRequestId,
        profile.id,
        "SYSTEM",
        "Il cliente aveva scelto un altro professionista che non ha ancora risposto: la richiesta è stata inoltrata anche a te.",
      );
    }
    await this.notificationsService.notify(request.clientId, "REQUEST_FORWARDED", { guidedRequestId, count: selected.length });
  }

  /** Combina preferredDate (data pura, mezzanotte UTC) + preferredTimeSlot ("HH:MM-HH:MM") nell'orario di inizio esatto originariamente richiesto — null se la richiesta non ne porta uno. */
  private preferredStartDate(preferredDate: Date | null, preferredTimeSlot: string | null): Date | null {
    if (!preferredDate || !preferredTimeSlot) return null;
    const [startTime] = preferredTimeSlot.split("-");
    if (!startTime) return null;
    const [hoursStr, minutesStr] = startTime.split(":");
    const result = new Date(preferredDate);
    result.setUTCHours(Number(hoursStr), Number(minutesStr), 0, 0);
    return result;
  }

  /**
   * Pesca il prossimo candidato dalla coda di riserva di una richiesta
   * guidata (STEP 1 sopra) e gli crea un nuovo Lead — richiamata sia dal
   * job schedulato (runExpiryCheck, Lead scaduto) sia subito da
   * ProfessionalsService.declineLead (rifiuto esplicito: non ha senso far
   * aspettare al cliente il prossimo giro del job quando si sa già ora che
   * quel professionista non risponderà). Se la coda è vuota non fa nulla,
   * come da richiesta esplicita dell'utente.
   *
   * Transazione Serializable (stesso principio già in uso per
   * bookAgendaSlot/resolveGenericSlot altrove nel progetto): due
   * espansioni concorrenti sulla stessa richiesta — es. due Lead scadono
   * nello stesso istante nello stesso giro del job — non devono poter
   * pescare due volte lo stesso candidato dalla coda o perderne uno.
   */
  async expandLeadQueue(guidedRequestId: string): Promise<void> {
    // Richiesta diretta senza risposta: se il cliente l'ha chiesto, la si
    // inoltra ad altri professionisti simili (docs/CHANGELOG.md §154).
    const pre = await this.prisma.guidedRequest.findUnique({
      where: { id: guidedRequestId },
      select: { reserveCandidateIds: true, professionalProfileId: true, forwardIfNoReply: true, forwardedAt: true },
    });
    if (pre && pre.reserveCandidateIds.length === 0 && pre.professionalProfileId && pre.forwardIfNoReply && !pre.forwardedAt) {
      await this.forwardDirectRequest(guidedRequestId);
      return;
    }
    type NotifyTarget = { userId: string; professionalProfileId: string; categoryLabel: string; city: string; serviceMode: string | null; isUrgent: boolean; timing: string | null; expiresAt: Date | null; createdAt: Date; preferredDate: Date | null; waitingTrade: string | null };
    let notifyTarget: NotifyTarget | null;

    try {
      notifyTarget = await this.prisma.$transaction(
        async (tx): Promise<NotifyTarget | null> => {
          const request = await tx.guidedRequest.findUnique({ where: { id: guidedRequestId }, include: { category: true } });
          if (!request || request.reserveCandidateIds.length === 0) return null;

          const [nextCandidateId, ...remainingReserve] = request.reserveCandidateIds;
          const candidate = await tx.professionalProfile.findUnique({ where: { id: nextCandidateId }, include: { fiscalProfile: { select: { fiscalDataCompleteAt: true } } } });
          // Scartato anche se nel frattempo è uscito dallo smistamento
          // (eliminato, sospeso, in pausa, bloccato per segnalazioni, §167).
          if (
            !candidate ||
            candidate.deletedAt ||
            candidate.suspendedAt ||
            candidate.invitePendingAt ||
            candidate.pausedAt ||
            publicVisibilityMissing(candidate) ||
            professionalRestrictions(candidate, new Date()).blocked
          ) {
            // Il candidato non esiste più (profilo eliminato nel
            // frattempo): lo scarta e aggiorna comunque la coda, così non
            // resta bloccato lì per sempre — il prossimo trigger proverà
            // col candidato successivo.
            await tx.guidedRequest.update({ where: { id: guidedRequestId }, data: { reserveCandidateIds: remainingReserve } });
            return null;
          }

          await tx.lead.create({
            data: {
              guidedRequestId,
              professionalProfileId: candidate.id,
              priceEurCents: request.isUrgent ? LEAD_PRICE_URGENT_EUR_CENTS : LEAD_PRICE_STANDARD_EUR_CENTS,
              expiresAt: null,
              wasExpanded: true,
            },
          });
          await tx.guidedRequest.update({
            where: { id: guidedRequestId },
            data: { reserveCandidateIds: remainingReserve, status: "MATCHED" },
          });

          return {
            userId: candidate.userId,
            professionalProfileId: candidate.id,
            categoryLabel: request.category.label,
            city: request.city,
            serviceMode: request.serviceMode ?? null,
            isUrgent: request.isUrgent,
            timing: request.timing,
            expiresAt: request.expiresAt,
            createdAt: request.createdAt,
            preferredDate: request.preferredDate,
            waitingTrade: request.waitingTrade,
          };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2034") {
        // Conflitto di serializzazione: un'altra espansione concorrente ha
        // già consumato la coda in questo istante — non un errore da
        // propagare, il prossimo trigger (job o decline) riproverà.
        return;
      }
      throw err;
    }

    if (notifyTarget) {
      await this.notificationsService.notify(notifyTarget.userId, "NEW_LEAD", {
        guidedRequestId,
        category: notifyTarget.categoryLabel,
        city: notifyTarget.city,
        serviceMode: notifyTarget.serviceMode,
        timing: notifyTarget.timing ?? null,
        isUrgent: notifyTarget.isUrgent,
        respondUntil: respondUntilForEmail(notifyTarget),
        audience: "shared",
      });
      // Metriche di affidabilità (CLAUDE.md §15, evento 1).
      await this.professionalMetricsService.recordRequestReceived(notifyTarget.professionalProfileId);
      await this.timelineService.log(
        guidedRequestId,
        notifyTarget.professionalProfileId,
        "SYSTEM",
        "Richiesta inoltrata a te: il professionista precedente non ha risposto in tempo.",
      );
    }
  }

  /**
   * Job schedulato (CLAUDE.md §14): ogni 5 minuti, in due passaggi
   * indipendenti.
   *
   * 1. Lead scaduti — PENDING, expiresAt superato, e SENZA una Quote
   *    collegata (un professionista che ha già risposto non va scaduto
   *    solo perché Lead.status resta PENDING per sempre anche dopo l'invio
   *    di un preventivo — nessuna colonna lo aggiorna, verificato in
   *    QuotesService.createOrUpdate: bisogna escluderli esplicitamente qui
   *    incrociando Quote per la stessa coppia guidedRequestId+
   *    professionalProfileId, l'unico modo di sapere "ha risposto" visto
   *    che Quote non ha una relazione diretta con Lead). Marcati EXPIRED,
   *    poi espansi verso il prossimo candidato in coda.
   * 2. Richieste guidate scadute — OPEN/MATCHED, expiresAt superato: i Lead
   *    PENDING ancora aperti vengono marcati EXPIRED (senza espansione,
   *    la richiesta stessa sta chiudendo), la richiesta passa a CLOSED con
   *    closedReason EXPIRED, il cliente viene notificato.
   */
  @ScheduledJob(CronExpression.EVERY_5_MINUTES)
  async runExpiryCheck(): Promise<void> {
    const now = new Date();

    const expiredLeads = await this.prisma.lead.findMany({
      where: { status: "PENDING", expiresAt: { lt: now } },
    });
    if (expiredLeads.length > 0) {
      const respondedQuotes = await this.prisma.quote.findMany({
        where: {
          guidedRequestId: { in: expiredLeads.map((l) => l.guidedRequestId) },
          professionalProfileId: { in: expiredLeads.map((l) => l.professionalProfileId) },
        },
        select: { guidedRequestId: true, professionalProfileId: true },
      });
      const respondedPairs = new Set(respondedQuotes.map((q) => `${q.guidedRequestId}:${q.professionalProfileId}`));
      const leadsToExpire = expiredLeads.filter((l) => !respondedPairs.has(`${l.guidedRequestId}:${l.professionalProfileId}`));

      for (const lead of leadsToExpire) {
        await this.prisma.lead.update({ where: { id: lead.id }, data: { status: "EXPIRED" } });
        await this.timelineService.log(
          lead.guidedRequestId,
          lead.professionalProfileId,
          "SYSTEM",
          "La richiesta è scaduta: nessuna risposta in tempo.",
        );
        await this.expandLeadQueue(lead.guidedRequestId);
      }
      if (leadsToExpire.length > 0) {
        this.logger.log(`Scaduti ed espansi ${leadsToExpire.length} lead.`);
      }
    }

    // Richieste dirette senza risposta dal professionista scelto entro
    // forwardAt (60 minuti se urgente, 6 ore se normale, docs/CHANGELOG.md
    // §209), né preventivo né messaggio in chat: se il cliente ha lasciato
    // la casella, si inoltrano ad altri.
    // Il professionista scelto tiene la richiesta e può ancora rispondere.
    const dueForward = await this.prisma.guidedRequest.findMany({
      where: { forwardIfNoReply: true, forwardedAt: null, forwardAt: { lt: now }, status: { in: ["OPEN", "MATCHED"] } },
      select: { id: true, professionalProfileId: true },
    });
    for (const request of dueForward) {
      if (!request.professionalProfileId) continue;
      // Risposta = un preventivo o un messaggio scritto da lui in chat.
      const [quotes, messages] = await Promise.all([
        this.prisma.quote.count({ where: { guidedRequestId: request.id, professionalProfileId: request.professionalProfileId } }),
        this.prisma.conversationEvent.count({
          where: { guidedRequestId: request.id, professionalProfileId: request.professionalProfileId, actor: "PROFESSIONAL", automatic: false },
        }),
      ]);
      if (quotes + messages > 0) {
        // Ha già risposto: nessun inoltro, e la richiesta esce da questo controllo.
        await this.prisma.guidedRequest.update({ where: { id: request.id }, data: { forwardAt: null } });
        continue;
      }
      await this.forwardDirectRequest(request.id);
    }

    // "Ti serve ancora?" dopo 30 giorni senza nessuno che faccia il mestiere
    // (docs/changelog/2026-11-17-richieste-in-attesa.md, decisione di Luca):
    // una volta sola; se non risponde la richiesta resta fino alla scadenza.
    const askBefore = new Date(now.getTime() - WAITING_REQUEST_STILL_NEEDED_DAYS * 24 * 60 * 60 * 1000);
    const stillNeeded = await this.prisma.guidedRequest.findMany({
      where: {
        waitingTrade: { not: null },
        status: "OPEN",
        stillNeededAskedAt: null,
        deletedByClientAt: null,
        createdAt: { lt: askBefore },
        expiresAt: { gt: now },
        leads: { none: {} },
      },
      select: { id: true, clientId: true, expiresAt: true },
    });
    for (const request of stillNeeded) {
      // Prenota l'avviso prima di mandarlo: due giri insieme non lo raddoppiano.
      const claimed = await this.prisma.guidedRequest.updateMany({ where: { id: request.id, stillNeededAskedAt: null }, data: { stillNeededAskedAt: now } });
      if (claimed.count === 0) continue;
      // Il giorno di chiusura: "fino alla scadenza" non diceva quando
      // (prova alla cieca, docs/changelog/2026-12-17-prova-alla-cieca.md).
      await this.notificationsService.notify(request.clientId, "WAITING_REQUEST_STILL_NEEDED", { guidedRequestId: request.id, openUntil: request.expiresAt?.toISOString() ?? null });
    }

    // "Hai trovato qualcuno?" a metà del tempo della richiesta, se il cliente
    // ha preventivi ma non ne ha accettato nessuno: una volta sola e mai di
    // notte (scelta di Luca del 17/12, docs/changelog/2026-12-17-scadenze-richieste.md).
    if (!isQuietHour(now)) {
      const toRemind = await this.prisma.guidedRequest.findMany({
        where: {
          status: { in: ["OPEN", "MATCHED"] },
          choiceReminderSentAt: null,
          deletedByClientAt: null,
          waitingTrade: null,
          expiresAt: { gt: now },
          createdAt: { lt: choiceReminderCreatedBefore(now) },
          quotes: { some: { status: "SENT" } },
          NOT: { quotes: { some: { booking: { is: { status: { not: "CANCELED" } } } } } },
        },
        select: { id: true, clientId: true, createdAt: true, expiresAt: true, preferredDate: true, isUrgent: true, timing: true, waitingTrade: true },
      });
      for (const request of toRemind) {
        const remindAt = requestChoiceReminderAt(request);
        const openUntil = requestOpenUntil(request);
        if (!remindAt || !openUntil || remindAt.getTime() > now.getTime() || openUntil.getTime() <= now.getTime()) continue;
        // Prenota l'avviso prima di mandarlo: due giri insieme non lo raddoppiano.
        const claimed = await this.prisma.guidedRequest.updateMany({ where: { id: request.id, choiceReminderSentAt: null }, data: { choiceReminderSentAt: now } });
        if (claimed.count === 0) continue;
        await this.notificationsService.notify(request.clientId, "REQUEST_CHOICE_REMINDER", { guidedRequestId: request.id });
      }
    }

    // Urgenti dopo una settimana, con il giorno scelto 15 giorni dopo, senza giorno 15 ("In settimana") o 30
    // (scelta di Luca del 17/12, docs/changelog/2026-12-17-scadenze-richieste.md).
    const limits = requestCloseLimits(now);
    const expiredRequests = await this.prisma.guidedRequest.findMany({
      where: {
        status: { in: ["OPEN", "MATCHED"] },
        OR: [
          { expiresAt: { lt: now } },
          { expiresAt: { not: null }, waitingTrade: null, isUrgent: false, preferredDate: { lt: limits.preferredDateBefore } },
          { expiresAt: { not: null }, waitingTrade: null, isUrgent: true, createdAt: { lt: limits.urgentCreatedBefore } },
          { expiresAt: { not: null }, waitingTrade: null, isUrgent: false, preferredDate: null, timing: "WEEK", createdAt: { lt: limits.weekCreatedBefore } },
          { expiresAt: { not: null }, waitingTrade: null, isUrgent: false, preferredDate: null, createdAt: { lt: limits.undatedCreatedBefore } },
        ],
      },
    });
    for (const request of expiredRequests) {
      const leads = await this.prisma.lead.findMany({ where: { guidedRequestId: request.id }, select: { professionalProfileId: true } });
      await this.prisma.lead.updateMany({
        where: { guidedRequestId: request.id, status: "PENDING" },
        data: { status: "EXPIRED" },
      });
      await this.prisma.guidedRequest.update({
        where: { id: request.id },
        data: { status: "CLOSED", closedReason: "EXPIRED" },
      });
      await this.notificationsService.notify(request.clientId, "GUIDED_REQUEST_EXPIRED", {
        guidedRequestId: request.id,
        // Nessuno che faccia il mestiere in 60 giorni: testo e "Rimandala" diversi.
        ...(request.waitingTrade && leads.length === 0 ? { waiting: true } : {}),
      });
      await Promise.all(
        leads.map((lead) =>
          this.timelineService.log(request.id, lead.professionalProfileId, "SYSTEM", "La richiesta è stata chiusa per scadenza."),
        ),
      );
    }
    if (expiredRequests.length > 0) {
      this.logger.log(`Chiuse per scadenza ${expiredRequests.length} richieste guidate.`);
    }
  }

  private async requireOwnEditableRequest(clientId: string, id: string, action: string) {
    const request = await this.prisma.guidedRequest.findUnique({ where: { id } });
    if (!request) {
      throw new NotFoundException("Richiesta non trovata.");
    }
    if (request.clientId !== clientId) {
      throw new ForbiddenException("Questa richiesta non è tua.");
    }
    if (request.status === "CLOSED") {
      throw new ForbiddenException(`Non puoi ${action} una richiesta già conclusa.`);
    }
    return request;
  }

  /**
   * Valida che dateStr/timeSlot corrispondano a una fascia reale del
   * professionista (esatta o generica), e che quella data non sia un giorno
   * di chiusura straordinaria. Accetta anche le fasce esatte
   * (maxBookings=1): prima richiedeva esplicitamente maxBookings > 1 perché
   * quelle venivano prenotate direttamente (bookAgendaSlot, istantaneo,
   * senza passare da una richiesta di preventivo) — da quando la
   * prenotazione diretta è stata rimossa (CLAUDE.md §20, "ogni fascia apre
   * sempre una richiesta di preventivo, esatta o generica"), il profilo
   * pubblico linka a questo stesso percorso anche per le fasce esatte, che
   * senza questo fix venivano sempre rifiutate con "Questa fascia oraria
   * non è disponibile" — bug reale segnalato dall'utente (tentativo di
   * richiesta su una fascia 9–13, rifiutato sistematicamente).
   */
  private async resolveGenericSlot(
    professionalProfileId: string,
    dateStr: string,
    timeSlot: string,
    serviceMode: "HOME" | "ONLINE",
  ): Promise<{ date: Date; maxBookings: number }> {
    const date = new Date(`${dateStr}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime())) {
      throw new BadRequestException("Data non valida.");
    }
    const [startTime, endTime] = timeSlot.split("-");
    const dayOfWeek = date.getUTCDay();

    const [slot, exception] = await Promise.all([
      // Corrisponde sia a una fascia legata a questa data esatta sia a una
      // fascia ricorrente (date=null, comportamento storico) per lo stesso
      // giorno della settimana — vedi slotAppliesOnDate (apps/api/src/common).
      this.prisma.availabilitySlot.findFirst({
        where: { professionalProfileId, startTime, endTime, OR: [{ date }, { date: null, dayOfWeek }] },
      }),
      this.prisma.availabilityException.findUnique({
        where: { professionalProfileId_date: { professionalProfileId, date } },
      }),
    ]);
    if (!slot) {
      throw new BadRequestException("Questa fascia oraria non è disponibile per l'invio di una richiesta di preventivo.");
    }
    // Fascia di oggi già finita o quasi (collaudo B-05, D-09, I-07).
    if (endTime && !slotStillOffered(dateStr, endTime)) {
      throw new BadRequestException("Questo orario è già passato: torna alla scelta della data e scegline un altro, oppure \"Nessuna preferenza\".");
    }
    if (exception) {
      throw new ConflictException("Il professionista non è disponibile in questa data.");
    }
    // La fascia deve offrire proprio il tipo richiesto (richiesta esplicita
    // dell'utente: "differenzia sempre se si è partiti con una consulenza
    // online... in base a quale casella il professionista ha flaggato") —
    // capienza indipendente per tipo, mai un fallback sull'altro.
    const maxBookings = slotCapacity(slot, serviceMode);
    if (maxBookings === null) {
      throw new BadRequestException(
        serviceMode === "HOME"
          ? "Il professionista non offre interventi a domicilio su questa fascia oraria."
          : "Il professionista non offre consulenza online su questa fascia oraria.",
      );
    }
    return { date, maxBookings };
  }
}

/** Frase sotto la scheda del cliente: una sola fonte per getStatus e getStatusesForClient. */
export function statusSummaryFor(
  request: { status: string; closedReason: string | null; waitingTrade: string | null },
  counts: { totalContacted: number; responded: number; pending: number },
): GuidedRequestStatusSummary {
  const { totalContacted, responded, pending } = counts;
  let statusMessage: string | null = null;
  if (request.status === "CLOSED") {
    if (request.closedReason === "EXPIRED") {
      statusMessage = "Nessun professionista ha risposto in tempo: la richiesta è scaduta.";
    } else if (request.closedReason === "CANCELED_BY_CLIENT") {
      statusMessage = "Hai annullato questa richiesta.";
    } else if (request.closedReason === "COMPLETED") {
      statusMessage = "Richiesta conclusa: hai accettato un preventivo.";
    }
  } else if (request.waitingTrade && totalContacted === 0) {
    // Decisioni di Luca del 17/11/2026 (docs/changelog/2026-11-17-richieste-in-attesa.md).
    statusMessage = `Nessuno fa ancora il lavoro di ${request.waitingTrade.toLowerCase()} vicino a te: la mandiamo da sola a chi lo fa appena si iscrive nella tua zona. Il preventivo te lo fa lui, e scegli tu se accettarlo.`;
  } else if (pending === 0 && responded === 0) {
    // Coda di riserva esaurita, nessuno ha risposto — richiesta esplicita
    // dell'utente, testo esatto.
    statusMessage =
      "Al momento non ci sono professionisti disponibili nella tua zona per questa richiesta. La lasciamo attiva: appena un professionista compatibile si iscrive, gli arriverà automaticamente e riceverai il suo preventivo.";
  }
  return { totalContacted, responded, pending, statusMessage };
}
