import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { PrismaClient } from "@professionisti/database";
import {
  countRequestedTrades,
  groupWaitingRequests,
  waitingTradeName,
  missingTradeZone,
  type WaitingRequestAdminRow,
  type WaitingRequestsAdmin,
  ALL_SUGGESTED_SERVICES,
  BOARD_DELAY_HOURS,
  BOARD_USE_ACTIONS,
  MISSING_TRADES_SHOWN,
  buildMissingTrades,
  OUT_OF_SERVICE_LABELS,
  POPULAR_SERVICES,
  PROFESSIONAL_CATEGORIES,
  catalogServiceFor,
  isProfessionalCategorySlug,
  matchProblem,
  normalizeProblemText,
  serviceNameKey,
  type AddStandardServiceInput,
  type AiSpeed,
  type ProblemSuggestionOutcomes,
  type ProblemMultiTradeOutcomes,
  type ServiceNamesAdminOverview,
  type TeachProblemWordInput,
} from "@professionisti/shared";
import { AuditLogService } from "../audit-log/audit-log.service";
import { PRISMA } from "../prisma/prisma.module";
import { COUNTED_USER, countedSearchWhere, countingFrom, sinceLaunch } from "../site-counts/counted";
import { ProblemMatchService } from "./problem-match.service";
import { ServiceNamesService } from "./service-names.service";
import { ServiceCatalogService } from "./service-catalog.service";
import { boardListedWhere } from "../request-board/board-rules";
import { boardSpeed } from "../request-board/board-speed";
import { RequestBoardService } from "../request-board/request-board.service";

/** Un nome scritto a mano da almeno tanti professionisti si propone da unire. */
export const HANDWRITTEN_SUGGEST_MIN = 3;

/**
 * Quante richieste tengono la categoria proposta dalla descrizione e quante la
 * cambiano (docs/changelog/2026-11-03-preventivo-descrizione-per-prima.md):
 * misura il dizionario sulle scelte vere dei clienti.
 */
export function suggestionOutcomes(rows: { suggested: string; chosen: string; withOthers: boolean }[]): ProblemSuggestionOutcomes {
  let kept = 0;
  let keptWithOthers = 0;
  const changes = new Map<string, { from: string; to: string; count: number }>();
  for (const row of rows) {
    if (row.suggested === row.chosen) {
      kept += 1;
      if (row.withOthers) keptWithOthers += 1;
      continue;
    }
    const key = `${row.suggested}>${row.chosen}`;
    const change = changes.get(key) ?? { from: row.suggested, to: row.chosen, count: 0 };
    change.count += 1;
    changes.set(key, change);
  }
  return {
    total: rows.length,
    kept,
    keptWithOthers,
    changed: rows.length - kept,
    changes: [...changes.values()].sort((a, b) => b.count - a.count).slice(0, 10),
  };
}

/**
 * Richieste mandate a più mestieri insieme (un invio, una richiesta per
 * mestiere, docs/changelog/2026-11-19-preventivo-piu-mestieri.md): quanti
 * preventivi arrivano dal primo mestiere e quanti dagli altri, e in quanti
 * invii hanno risposto solo gli altri. Dice se "A tutti e due" serve davvero.
 * Le righe arrivano nell'ordine di creazione: la prima di ogni invio è il primo mestiere.
 */
export function multiTradeOutcomes(rows: { submissionGroupId: string; quotes: number }[]): ProblemMultiTradeOutcomes {
  const groups = new Map<string, number[]>();
  for (const row of rows) groups.set(row.submissionGroupId, [...(groups.get(row.submissionGroupId) ?? []), row.quotes]);
  let sends = 0;
  let quotesFirst = 0;
  let quotesOthers = 0;
  let onlyOthers = 0;
  for (const quotes of groups.values()) {
    if (quotes.length < 2) continue;
    const [first = 0, ...others] = quotes;
    const fromOthers = others.reduce((sum, count) => sum + count, 0);
    sends += 1;
    quotesFirst += first;
    quotesOthers += fromOthers;
    if (first === 0 && fromOthers > 0) onlyOthers += 1;
  }
  return { sends, quotesFirst, quotesOthers, onlyOthers };
}

/** Ricerche non capite mostrate in "Mestieri richiesti". */
const MISSING_SHOWN = 20;

/**
 * Pagine admin "Mestieri richiesti" e "Richieste da seguire"
 * (docs/CHANGELOG.md §392, richieste di Luca).
 */
/** Risposte dell'IA della settimana: arrivate, tardive, errori, oltre il limite; tempo mediano di quelle arrivate. */
/** Coppie "proposto X, scelto Y" più frequenti (al massimo 10). */
export function choiceSwitchesOf(rows: { categories: string[]; chosenCategory: string | null }[]) {
  const counts = new Map<string, { proposed: string | null; chosen: string; count: number }>();
  for (const row of rows) {
    if (!row.chosenCategory) continue;
    const proposed = row.categories[0] ?? null;
    const key = `${proposed ?? ""}>${row.chosenCategory}`;
    const entry = counts.get(key) ?? { proposed, chosen: row.chosenCategory, count: 0 };
    entry.count += 1;
    counts.set(key, entry);
  }
  return [...counts.values()].sort((a, b) => b.count - a.count).slice(0, 10);
}

export function aiSpeedOf(rows: { aiMs: number | null; aiOutcome: string | null }[]): AiSpeed {
  const count = (outcome: string) => rows.filter((row) => row.aiOutcome === outcome).length;
  const times = rows
    .filter((row) => row.aiOutcome === "ok" && row.aiMs !== null)
    .map((row) => row.aiMs!)
    .sort((a, b) => a - b);
  return {
    asked: rows.length,
    ok: count("ok"),
    late: count("tardi"),
    failed: count("errore"),
    capped: count("tetto"),
    medianMs: times[Math.floor(times.length / 2)] ?? null,
  };
}

/** Prestazioni più cercate mostrate per mestiere in "Mestieri richiesti". */
const SEARCHED_ADMIN_ROWS = 8;

@Injectable()
export class ProblemMatchAdminService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly auditLogService: AuditLogService,
    private readonly problemMatchService: ProblemMatchService,
    private readonly serviceNamesService: ServiceNamesService,
    private readonly serviceCatalog: ServiceCatalogService,
    private readonly requestBoard: RequestBoardService,
  ) {}

  async overview(filter: "tutte" | "fuori" | "ia" | "nessuno") {
    const since = new Date(Date.now() - 30 * 24 * 60 * 60_000);
    const where =
      filter === "fuori"
        ? { outOfService: { not: null } }
        : filter === "ia"
          ? { source: "ia" }
          : filter === "nessuno"
            ? { categories: { isEmpty: true }, outOfService: null }
            : {};
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60_000);
    const [descriptions, lastMonth, words, suggested, aiCalls, reports, multiTrade] = await Promise.all([
      this.prisma.problemDescription.findMany({ where, orderBy: { createdAt: "desc" }, take: 200 }),
      // I numeri del mese senza le ricerche dei browser "Non contare", dal lancio (docs/changelog/2026-12-16-soglie-da-approvare.md).
      this.prisma.problemDescription.findMany({
        where: { createdAt: { gte: since }, ...countedSearchWhere(countingFrom()) },
        select: { text: true, city: true, categories: true, outOfService: true, safety: true, source: true, missingTrade: true, chosenCategory: true },
      }),
      this.prisma.problemWord.findMany({ orderBy: { createdAt: "desc" } }),
      // Richieste inviate con la categoria proposta dalla descrizione (dal lancio, senza account di prova, §395).
      this.prisma.guidedRequest.findMany({
        where: { createdAt: { gte: sinceLaunch(since, countingFrom()) }, suggestedCategorySlug: { not: null }, client: COUNTED_USER },
        select: { suggestedCategorySlug: true, submissionGroupId: true, category: { select: { slug: true } } },
      }),
      // Domande all'IA della settimana: quante risposte arrivano in tempo (docs/changelog/2026-11-12-attesa-ia-5-secondi.md).
      this.prisma.problemDescription.findMany({
        where: { createdAt: { gte: weekAgo }, aiOutcome: { not: null } },
        select: { aiMs: true, aiOutcome: true },
      }),
      // Proposte dell'IA segnalate dai clienti (docs/changelog/2026-11-13-segnala-risposta-ia.md).
      this.prisma.problemDescription.findMany({
        where: { reportedAt: { gte: since } },
        orderBy: { reportedAt: "desc" },
        take: 50,
        select: { id: true, text: true, categories: true, service: true, reportReason: true, reportNote: true, reportedAt: true },
      }),
      // Invii a più mestieri, senza professionisti scelti (dal lancio, senza account di prova, §395).
      this.prisma.guidedRequest.findMany({
        where: { createdAt: { gte: sinceLaunch(since, countingFrom()) }, submissionGroupId: { not: null }, chosenProfileIds: { isEmpty: true }, client: COUNTED_USER },
        orderBy: { createdAt: "asc" },
        select: { submissionGroupId: true, _count: { select: { quotes: { where: { status: { not: "WITHDRAWN" } } } } } },
      }),
    ]);

    const byCategory = new Map<string, number>();
    const byOutOfService = new Map<string, number>();
    let safety = 0;
    let ai = 0;
    let none = 0;
    const missing = new Map<string, number>();
    for (const row of lastMonth) {
      const first = row.categories[0];
      if (first) byCategory.set(first, (byCategory.get(first) ?? 0) + 1);
      if (row.outOfService) byOutOfService.set(row.outOfService, (byOutOfService.get(row.outOfService) ?? 0) + 1);
      if (row.safety) safety += 1;
      if (row.source === "ia") ai += 1;
      if (!first && !row.outOfService) {
        none += 1;
        const key = row.text.trim().toLowerCase().replace(/\s+/g, " ");
        if (key) missing.set(key, (missing.get(key) ?? 0) + 1);
      }
    }
    const sorted = (map: Map<string, number>) =>
      [...map.entries()].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count);
    const suggestions = suggestionOutcomes(suggested.map((row) => ({ suggested: row.suggestedCategorySlug!, chosen: row.category.slug, withOthers: Boolean(row.submissionGroupId) })));

    return {
      lastMonth: { total: lastMonth.length, safety, ai, none, byCategory: sorted(byCategory), byOutOfService: sorted(byOutOfService), missing: sorted(missing).slice(0, MISSING_SHOWN).map(({ key, count }) => ({ text: key, count })), missingTrades: buildMissingTrades(lastMonth).slice(0, MISSING_TRADES_SHOWN), suggestions, multiTrade: multiTradeOutcomes(multiTrade.map((row) => ({ submissionGroupId: row.submissionGroupId!, quotes: row._count.quotes }))), aiSpeed: aiSpeedOf(aiCalls), photosToday: await this.problemMatchService.photoUsage(), choiceSwitches: choiceSwitchesOf(lastMonth), reports: reports.map((row) => ({ id: row.id, text: row.text, categories: row.categories, service: row.service, reason: row.reportReason ?? "altro", note: row.reportNote, reportedAt: row.reportedAt!.toISOString() })) },
      descriptions: descriptions.map((row) => ({
        id: row.id,
        text: row.text,
        city: row.city,
        categories: row.categories,
        safety: row.safety,
        outOfService: row.outOfService,
        missingTrade: row.missingTrade,
        source: row.source,
        createdAt: row.createdAt.toISOString(),
      })),
      words: words.map((row) => ({ id: row.id, word: row.word, categorySlug: row.categorySlug, outOfService: row.outOfService, serviceName: row.serviceName })),
    };
  }

  async teachWord(adminUserId: string, input: TeachProblemWordInput) {
    const word = normalizeProblemText(input.word).trim();
    if (word.length < 3) throw new BadRequestException("Scrivi almeno 3 lettere.");
    const categorySlug = input.categorySlug && isProfessionalCategorySlug(input.categorySlug) ? input.categorySlug : null;
    const outOfService = input.outOfService && input.outOfService in OUT_OF_SERVICE_LABELS ? input.outOfService : null;
    if (Boolean(categorySlug) === Boolean(outOfService))
      throw new BadRequestException("Scegli un mestiere oppure un lavoro fuori servizio.");
    // La prestazione solo se è nel catalogo di quel mestiere (docs/changelog/2026-11-06-dizionario-prestazioni.md).
    let serviceName: string | null = null;
    if (input.serviceName?.trim()) {
      serviceName = categorySlug ? catalogServiceFor(await this.serviceCatalog.catalog(), [categorySlug], input.serviceName) : null;
      if (!serviceName) throw new BadRequestException("La prestazione non è tra quelle di questo mestiere.");
    }
    const saved = await this.prisma.problemWord.upsert({
      where: { word },
      create: { word, categorySlug, outOfService, serviceName, createdById: adminUserId },
      update: { categorySlug, outOfService, serviceName, createdById: adminUserId },
    });
    await this.auditLogService.record({
      entityType: "ProblemWord",
      entityId: saved.id,
      fieldName: "word",
      newValue: { word, categorySlug, outOfService, serviceName },
      changedByUserId: adminUserId,
    });
    this.problemMatchService.forgetTaughtWords();
    return { id: saved.id, word, categorySlug, outOfService, serviceName };
  }

  async forgetWord(adminUserId: string, id: string) {
    const existing = await this.prisma.problemWord.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException();
    await this.prisma.problemWord.delete({ where: { id } });
    await this.auditLogService.record({
      entityType: "ProblemWord",
      entityId: id,
      fieldName: "word",
      oldValue: existing.word,
      changedByUserId: adminUserId,
    });
    this.problemMatchService.forgetTaughtWords();
    return { ok: true as const };
  }

  /**
   * "Prestazioni per mestiere" (§388, richiesta di Luca): per ogni mestiere le
   * prestazioni standard (le nostre e quelle aggiunte dall'admin) e quelle
   * scritte a mano dai professionisti, ognuna con quanti la usano.
   */
  /**
   * `onlyCounted`: senza account di prova anche prima del lancio (le proposte di
   * "Da approvare"); la pagina li toglie solo dal lancio, per poterla provare.
   */
  async handwrittenServices(onlyCounted = false): Promise<ServiceNamesAdminOverview> {
    // Mai gli account di prova nelle proposte; nella pagina dal lancio (§395, docs/changelog/2026-12-16-soglie-da-approvare.md).
    const withoutTests = onlyCounted || countingFrom() !== null ? { user: { testAccountAt: null } } : {};
    const [services, aliases, standard, canonical, searchedCounts, profiles] = await Promise.all([
      this.prisma.professionalService.findMany({
        where: { professionalProfile: { isDemo: false, deletedAt: null, ...withoutTests } },
        select: {
          name: true,
          professionalProfileId: true,
          professionalProfile: { select: { category: { select: { slug: true } }, extraCategories: { select: { slug: true } } } },
        },
      }),
      this.prisma.serviceNameAlias.findMany({ orderBy: { createdAt: "desc" } }),
      this.prisma.standardServiceName.findMany({ orderBy: { createdAt: "asc" } }),
      this.serviceNamesService.canonicalizer(),
      this.serviceNamesService.searchedCounts(),
      // Quanti professionisti per mestiere, per la quota minima (docs/changelog/2026-12-16-soglie-da-approvare.md).
      this.prisma.professionalProfile.findMany({
        where: { isDemo: false, deletedAt: null, ...withoutTests },
        select: { category: { select: { slug: true } }, extraCategories: { select: { slug: true } } },
      }),
    ]);
    const totalBySlug = new Map<string, number>();
    for (const p of profiles) {
      for (const slug of new Set([p.category.slug, ...p.extraCategories.map((c) => c.slug)])) totalBySlug.set(slug, (totalBySlug.get(slug) ?? 0) + 1);
    }

    type Group = { name: string; variants: Set<string>; professionals: Set<string> };
    // Per mestiere: nome (chiave) → chi lo usa. Una prestazione conta in tutti i mestieri del professionista.
    const usage = new Map<string, Map<string, Group>>();
    for (const service of services) {
      const name = canonical(service.name);
      if (!name) continue;
      const key = serviceNameKey(name);
      const profile = service.professionalProfile;
      for (const slug of new Set([profile.category.slug, ...profile.extraCategories.map((c) => c.slug)])) {
        const byName = usage.get(slug) ?? new Map<string, Group>();
        const group = byName.get(key) ?? { name, variants: new Set<string>(), professionals: new Set<string>() };
        group.variants.add(service.name.trim());
        group.professionals.add(service.professionalProfileId);
        byName.set(key, group);
        usage.set(slug, byName);
      }
    }

    const categories = PROFESSIONAL_CATEGORIES.map((category) => {
      const byName = usage.get(category.slug) ?? new Map<string, Group>();
      const added = standard.filter((row) => row.categorySlug === category.slug);
      const standardRows = [
        ...POPULAR_SERVICES[category.slug].map((name) => ({ name, id: null as string | null })),
        ...added.map((row) => ({ name: row.name, id: row.id as string | null })),
      ].map((row) => ({ ...row, professionalCount: byName.get(serviceNameKey(row.name))?.professionals.size ?? 0 }));
      const standardKeys = new Set(standardRows.map((row) => serviceNameKey(row.name)));
      const handwritten = [...byName.entries()]
        .filter(([key]) => !standardKeys.has(key))
        .map(([, group]) => ({ name: group.name, variants: [...group.variants], professionalCount: group.professionals.size }))
        .sort((a, b) => b.professionalCount - a.professionalCount || a.name.localeCompare(b.name, "it"));
      // Cercate dai clienti accanto a chi le offre (docs/changelog/2026-11-17-prestazioni-veloci.md).
      const searched = Object.entries(searchedCounts[category.slug] ?? {})
        .map(([name, searchCount]) => ({ name, searchCount, professionalCount: byName.get(serviceNameKey(name))?.professionals.size ?? 0 }))
        .sort((a, b) => b.searchCount - a.searchCount || a.name.localeCompare(b.name, "it"))
        .slice(0, SEARCHED_ADMIN_ROWS);
      return { slug: category.slug, label: category.label, standard: standardRows, handwritten, searched, professionalTotal: totalBySlug.get(category.slug) ?? 0 };
    });

    return {
      minProfessionals: HANDWRITTEN_SUGGEST_MIN,
      suggested: [...new Set([...ALL_SUGGESTED_SERVICES, ...standard.map((row) => row.name)])].sort((a, b) => a.localeCompare(b, "it")),
      categories,
      aliases: aliases.map((row) => ({ key: row.key, canonical: row.canonical })),
    };
  }

  /** "Aggiungi alle standard" (§388): il nome compare tra le prestazioni suggerite della categoria. */
  async addStandardService(adminUserId: string, input: AddStandardServiceInput) {
    if (!isProfessionalCategorySlug(input.categorySlug)) throw new BadRequestException("Categoria sconosciuta.");
    const name = input.name.trim().replace(/\s+/g, " ");
    const displayName = name.charAt(0).toLocaleUpperCase("it") + name.slice(1);
    const key = serviceNameKey(displayName);
    if (!key) throw new BadRequestException("Nome mancante.");
    if (POPULAR_SERVICES[input.categorySlug].some((popular) => serviceNameKey(popular) === key)) {
      throw new BadRequestException("È già tra le prestazioni standard di questa categoria.");
    }
    const existing = await this.prisma.standardServiceName.findMany({
      where: { categorySlug: input.categorySlug },
      select: { name: true },
    });
    if (existing.some((row) => serviceNameKey(row.name) === key))
      throw new BadRequestException("È già tra le prestazioni standard di questa categoria.");
    const saved = await this.prisma.standardServiceName.create({
      data: { categorySlug: input.categorySlug, name: displayName, createdById: adminUserId },
    });
    await this.auditLogService.record({
      entityType: "StandardServiceName",
      entityId: saved.id,
      fieldName: "name",
      newValue: { name: displayName, categorySlug: input.categorySlug },
      changedByUserId: adminUserId,
    });
    this.serviceNamesService.forget();
    return { id: saved.id, categorySlug: saved.categorySlug, name: saved.name };
  }

  async removeStandardService(adminUserId: string, id: string) {
    const existing = await this.prisma.standardServiceName.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException();
    await this.prisma.standardServiceName.delete({ where: { id } });
    await this.auditLogService.record({
      entityType: "StandardServiceName",
      entityId: id,
      fieldName: "name",
      oldValue: { name: existing.name, categorySlug: existing.categorySlug },
      changedByUserId: adminUserId,
    });
    this.serviceNamesService.forget();
    return { ok: true as const };
  }

  async mergeServiceName(adminUserId: string, input: { name: string; canonical: string }) {
    const key = serviceNameKey(input.name);
    const canonical = input.canonical.trim();
    if (!key || !canonical) throw new BadRequestException("Nome mancante.");
    if (serviceNameKey(canonical) === key) throw new BadRequestException("È già lo stesso nome.");
    await this.prisma.serviceNameAlias.upsert({
      where: { key },
      create: { key, canonical, createdById: adminUserId },
      update: { canonical, createdById: adminUserId },
    });
    await this.auditLogService.record({
      entityType: "ServiceNameAlias",
      entityId: key,
      fieldName: "canonical",
      newValue: { name: input.name.trim(), canonical },
      changedByUserId: adminUserId,
    });
    this.serviceNamesService.forget();
    return { ok: true as const };
  }

  async removeAlias(adminUserId: string, key: string) {
    const existing = await this.prisma.serviceNameAlias.findUnique({ where: { key } });
    if (!existing) throw new NotFoundException();
    await this.prisma.serviceNameAlias.delete({ where: { key } });
    await this.auditLogService.record({
      entityType: "ServiceNameAlias",
      entityId: key,
      fieldName: "canonical",
      oldValue: existing.canonical,
      changedByUserId: adminUserId,
    });
    this.serviceNamesService.forget();
    return { ok: true as const };
  }

  /**
   * Richieste in attesa di un mestiere degli ultimi 90 giorni
   * (docs/changelog/2026-11-17-richieste-in-attesa.md): per mestiere e zona,
   * per sapere chi reclutare. Mai i contatti del cliente.
   */
  async waitingRequests(now = new Date()): Promise<WaitingRequestsAdmin> {
    const since = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
    const requests = await this.prisma.guidedRequest.findMany({
      where: { waitingTrade: { not: null }, createdAt: { gte: since } },
      orderBy: { createdAt: "asc" },
      take: 500,
      select: {
        id: true,
        waitingTrade: true,
        description: true,
        city: true,
        status: true,
        deletedByClientAt: true,
        createdAt: true,
        expiresAt: true,
        stillNeededAskedAt: true,
        _count: { select: { leads: true } },
      },
    });
    const rows: WaitingRequestAdminRow[] = requests.map((request) => ({
      id: request.id,
      trade: request.waitingTrade ?? "",
      description: request.description,
      city: request.city,
      zone: missingTradeZone(request.city),
      state: request.status === "CLOSED" || request.deletedByClientAt ? "CLOSED" : request._count.leads > 0 ? "SENT" : "WAITING",
      recipients: request._count.leads,
      createdAt: request.createdAt.toISOString(),
      expiresAt: request.expiresAt?.toISOString() ?? null,
      stillNeededAskedAt: request.stillNeededAskedAt?.toISOString() ?? null,
    }));
    // Contatore dei più richiesti: le richieste in attesa e quelle di prima
    // ("Ce ne occupiamo noi") insieme, negli stessi 90 giorni
    // (docs/changelog/2026-11-17-mestiere-piu-vicino.md).
    const old = await this.prisma.problemTakeover.findMany({
      where: { createdAt: { gte: since }, OR: [{ outOfService: { not: null } }, { missingTrade: { not: null } }] },
      select: { outOfService: true, missingTrade: true, city: true },
      take: 2000,
    });
    const mostRequested = countRequestedTrades([
      ...rows.map((row) => ({ trade: row.trade, zone: row.zone })),
      ...old.map((row) => ({ trade: waitingTradeName({ key: row.outOfService, name: row.missingTrade }), zone: missingTradeZone(row.city) })),
    ]);
    return { groups: groupWaitingRequests(rows), rows, mostRequested, board: await this.boardCounts(since, now) };
  }

  /**
   * Misure della bacheca "Lavori cercati" (docs/changelog/2026-11-18-bacheca-cliente.md):
   * quante richieste si vedono, quanti professionisti hanno risposto e con
   * quanti preventivi, chi aspetta. Solo numeri, mai i contatti.
   */
  private async boardCounts(since: Date, now: Date) {
    const [listed, optedOut, boardLeads, claimsPending, alertsPending] = await Promise.all([
      this.prisma.guidedRequest.count({ where: boardListedWhere(now) }),
      this.prisma.guidedRequest.count({ where: { boardAt: { not: null }, boardOptOut: true, createdAt: { gte: since } } }),
      this.prisma.lead.findMany({
        where: { fromBoardAt: { gte: since } },
        select: { guidedRequestId: true, professionalProfileId: true, guidedRequest: { select: { professionalProfileId: true } } },
        take: 2000,
      }),
      this.prisma.boardClaim.count(),
      this.prisma.boardAlert.count(),
    ]);
    const quotesOf = (leads: typeof boardLeads) =>
      leads.length
        ? this.prisma.quote.count({
            where: { OR: leads.map((lead) => ({ guidedRequestId: lead.guidedRequestId, professionalProfileId: lead.professionalProfileId })) },
          })
        : Promise.resolve(0);
    // Richieste a un professionista scelto, entrate in bacheca dopo l'inoltro: per capire se l'inoltro rende.
    const forwarded = boardLeads.filter((lead) => lead.guidedRequest.professionalProfileId !== null);
    const [quotes, quotesAfterForward, measures] = await Promise.all([quotesOf(boardLeads), quotesOf(forwarded), this.boardMeasures(since, now)]);
    return { listed, optedOut, replies: boardLeads.length, quotes, repliesAfterForward: forwarded.length, quotesAfterForward, claimsPending, alertsPending, ...measures };
  }

  /**
   * Misure C, D, E e G della versione profonda (docs/changelog/2026-11-20-misure-lavori-cercati.md):
   * uso di pagina e mappa, iscritti partiti dalla bacheca, preventivo entro 7
   * giorni contro le richieste rimaste fuori, dove mancano professionisti.
   * Dal lancio e senza account di prova.
   */
  private async boardMeasures(since: Date, now: Date) {
    const from = sinceLaunch(since, countingFrom(now));
    const day = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
    const quotesSelect = { select: { createdAt: true } } as const;
    const [useDays, boardSignups, onBoard, outside, uncovered] = await Promise.all([
      this.prisma.boardUseDay.groupBy({ by: ["action"], where: { day: { gte: day } }, _sum: { count: true } }),
      this.prisma.user.findMany({
        where: { role: "PROFESSIONAL", signupFromBoard: true, createdAt: { gte: from }, ...COUNTED_USER },
        take: 2000,
        select: { createdAt: true, professionalProfile: { select: { quotes: { orderBy: { createdAt: "asc" }, take: 1, select: { createdAt: true } } } } },
      }),
      this.prisma.guidedRequest.findMany({
        where: { boardAt: { gte: from }, client: COUNTED_USER },
        take: 2000,
        select: { boardAt: true, quotes: quotesSelect },
      }),
      // Richieste generali rimaste fuori (tolte dal cliente o non pubblicabili): partono quando sarebbero entrate.
      this.prisma.guidedRequest.findMany({
        where: {
          boardAt: null,
          createdAt: { gte: from },
          professionalProfileId: null,
          chosenProfileIds: { isEmpty: true },
          fromProfessionalLink: false,
          isUrgent: false,
          waitingTrade: null,
          client: COUNTED_USER,
        },
        take: 2000,
        select: { createdAt: true, quotes: quotesSelect },
      }),
      this.requestBoard.uncovered(now),
    ]);
    const delay = BOARD_DELAY_HOURS * 3_600_000;
    const monthMs = 30 * 24 * 3_600_000;
    return {
      use: BOARD_USE_ACTIONS.map((action) => ({ action, count: useDays.find((row) => row.action === action)?._sum.count ?? 0 })),
      signupsFromBoard: boardSignups.length,
      signupsFromBoardQuoted: boardSignups.filter((user) => {
        const first = user.professionalProfile?.quotes[0]?.createdAt;
        return first !== undefined && first.getTime() - user.createdAt.getTime() <= monthMs;
      }).length,
      speedOnBoard: boardSpeed(
        onBoard.flatMap((row) => (row.boardAt ? [{ start: row.boardAt, quotes: row.quotes.map((quote) => quote.createdAt) }] : [])),
        now,
      ),
      speedOutside: boardSpeed(
        outside
          .map((row) => ({ start: new Date(row.createdAt.getTime() + delay), quotes: row.quotes.map((quote) => quote.createdAt) }))
          // Con un preventivo nelle prime 48 ore non sarebbe mai entrata: fuori dal confronto.
          .filter((row) => !row.quotes.some((quote) => quote.getTime() < row.start.getTime()) && row.start.getTime() <= now.getTime()),
        now,
      ),
      uncovered: uncovered.slice(0, 20),
    };
  }

  async takeovers(status: "OPEN" | "DONE") {
    const rows = await this.prisma.problemTakeover.findMany({
      where: { status },
      orderBy: { createdAt: status === "OPEN" ? "asc" : "desc" },
      take: 200,
      include: { user: { select: { name: true, surname: true, email: true, phone: true } } },
    });
    // "Prendo io" anche qui, come in Da fare (misura "dopo" del riordino): stessa chiave del caso.
    const claims = rows.length ? await this.prisma.adminCaseClaim.findMany({ where: { caseKey: { in: rows.map((row) => `PROBLEM_TAKEOVER:${row.id}`) } } }) : [];
    const claimers = claims.length
      ? new Map(
          (await this.prisma.user.findMany({ where: { id: { in: [...new Set(claims.map((c) => c.adminUserId))] } }, select: { id: true, name: true, surname: true, email: true } })).map((u) => [
            u.id,
            [u.name, u.surname].filter(Boolean).join(" ") || u.email || "Admin",
          ]),
        )
      : new Map<string, string>();
    const claimByKey = new Map(claims.map((c) => [c.caseKey, { id: c.adminUserId, name: claimers.get(c.adminUserId) ?? "Admin" }]));
    return rows.map((row) => {
      const match = matchProblem(row.description);
      const top = match.categories[0]?.slug;
      return {
        id: row.id,
        description: row.description,
        city: row.city,
        outOfService: row.outOfService,
        missingTrade: row.missingTrade,
        // Pericolo e mestiere più probabile, come in Da fare: la pagina non resta con "—".
        safety: match.safety,
        likelyCategory: top ? (PROFESSIONAL_CATEGORIES.find((c) => c.slug === top)?.label ?? null) : null,
        claimedBy: claimByKey.get(`PROBLEM_TAKEOVER:${row.id}`) ?? null,
        status: row.status,
        createdAt: row.createdAt.toISOString(),
        handledAt: row.handledAt?.toISOString() ?? null,
        client: { name: [row.user.name, row.user.surname].filter(Boolean).join(" ") || null, email: row.user.email, phone: row.user.phone },
      };
    });
  }

  async markTakeover(adminUserId: string, id: string, status: "OPEN" | "DONE") {
    const existing = await this.prisma.problemTakeover.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException();
    await this.prisma.problemTakeover.update({ where: { id }, data: { status, handledAt: status === "DONE" ? new Date() : null } });
    await this.auditLogService.record({
      entityType: "ProblemTakeover",
      entityId: id,
      fieldName: "status",
      oldValue: existing.status,
      newValue: status,
      changedByUserId: adminUserId,
    });
    return { ok: true as const };
  }
}
