import type { Metadata } from "next";
import {
  comuneFromProblem,
  findComuneByName,
  isProfessionalCategorySlug,
  matchProblem,
  problemMatchFromDictionary,
  timingFromProblem,
  activeResultFilterCount,
  emptyResultsPage,
  parseResultFilters,
  parseResultsPage,
  resultsPageQuery,
  type ProblemMatchResult,
  type ProfessionalCategorySlug,
  type ProfessionalSearchPage,
  type ProfessionalSearchResult,
  type ResultFilters,
} from "@professionisti/shared";
import { redirect } from "next/navigation";
import { apiClient } from "../../lib/apiClient";
import { mapStartCenter, placeParam, queryWithout, searchCityFix } from "@/lib/searchPlace";
import { SearchHeader } from "@/components/SearchHeader";

import { shouldCountVisit } from "@/lib/serverCounting";
import type { MapPoolQuery } from "@/components/ResultsListWithMap";
import { CercaContent, type ProblemSearch } from "./CercaContent";
import { problemCategoryChoices } from "@/lib/problemChoices";

type PageSearchParams = {
  citta?: string;
  online?: string;
  q?: string;
  urgente?: string;
  /** Prestazione di "Quanto costa in media" (docs/CHANGELOG.md §398). */
  servizio?: string;
  /** Descrizione del problema scritta nella barra (docs/CHANGELOG.md §392). */
  problema?: string;
  /** Mestiere scelto dal cliente (risposta alla domanda, "Oppure"). */
  mestiere?: string;
  /** "Non lo so" alla domanda. */
  domanda?: string;
  /** Ricerca partita da una foto: id del risultato sull'API (docs/changelog/2026-11-13-ricerca-con-foto.md). */
  foto?: string;
  /** Pagina dei risultati e filtri del pannello (`RESULT_FILTER_PARAMS`, docs/changelog/2026-11-16-pagine-da-20.md). */
  pagina?: string;
  [name: string]: string | string[] | undefined;
};

/** Un parametro dell'indirizzo come testo (ripetuto: il primo). */
function param(searchParams: PageSearchParams, name: string): string | undefined {
  const value = searchParams[name];
  return Array.isArray(value) ? value[0] : value;
}

/** Filtri del pannello e pagina dall'indirizzo. */
function pageOptions(searchParams: PageSearchParams): { filters: ResultFilters; pageNumber: number } {
  return { filters: parseResultFilters((name) => param(searchParams, name)), pageNumber: parseResultsPage(param(searchParams, "pagina")) };
}

/**
 * Professionisti di altri mestieri con quel lavoro tra le prestazioni
 * (docs/changelog/2026-11-03-preventivo-descrizione-per-prima.md): la
 * prestazione trovata deve essere, per il dizionario, proprio del mestiere
 * scelto ("Sostituzione rubinetto" è da idraulico, "Pulizia cucina" no),
 * così una parola in comune come "cucina" non basta. Mai con un avviso di
 * sicurezza (lo controlla chi chiama). Un errore non rompe la pagina.
 * Tutti, nello stesso ordine della ricerca, senza un massimo (richiesta di
 * Luca, docs/changelog/2026-11-06-mestiere-elettrodomestici.md).
 */
function alsoDoThisJob(
  all: ProfessionalSearchResult[],
  chosen: ProfessionalCategorySlug,
  shown: ProfessionalSearchResult[],
): ProfessionalSearchResult[] {
  const shownIds = new Set(shown.map((pro) => pro.id));
  return all.filter((pro) => {
    if (!pro.matchedServiceId || shownIds.has(pro.id) || pro.categories.some((category) => category.slug === chosen)) return false;
    const service = pro.services.find((item) => item.id === pro.matchedServiceId);
    return service ? matchProblem(service.name).categories[0]?.slug === chosen : false;
  });
}

/** Quanti professionisti dell'altro mestiere mostrare sotto l'ultima pagina; gli altri con "Vedi tutti". */
const NEXT_TRADE_SHOWN = 10;

/** I professionisti dell'altro mestiere proposto, senza chi è già nell'elenco o fa anche il primo mestiere. */
function nextTradeList(
  all: ProfessionalSearchResult[],
  slug: ProfessionalCategorySlug,
  chosen: ProfessionalCategorySlug | null,
  shown: ProfessionalSearchResult[],
): { slug: ProfessionalCategorySlug; professionals: ProfessionalSearchResult[]; total: number } | undefined {
  const shownIds = new Set(shown.map((pro) => pro.id));
  const list = all.filter(
    (pro) =>
      !shownIds.has(pro.id) &&
      pro.categories.some((category) => category.slug === slug) &&
      !pro.categories.some((category) => category.slug === chosen),
  );
  return list.length > 0 ? { slug, professionals: list.slice(0, NEXT_TRADE_SHOWN), total: list.length } : undefined;
}

/** Tutti i professionisti della zona, di ogni mestiere: un errore non rompe la pagina. */
async function loadAllNearby(description: string, city: string | undefined, isOnline: boolean): Promise<ProfessionalSearchResult[] | null> {
  try {
    return await apiClient.searchProfessionals({ city, remote: isOnline, merit: true, problem: description });
  } catch {
    return null;
  }
}

/** Se il server non risponde resta il dizionario: la pagina non deve mai fallire. */
async function loadProblemMatch(description: string, city: string | undefined, chosen?: string, photo?: string): Promise<ProblemMatchResult> {
  try {
    // Admin, chi prova il sito e robot: la ricerca non fa nascere proposte in Admin (docs/changelog/2026-12-16-soglie-da-approvare.md).
    const uncounted = !(await shouldCountVisit());
    return await apiClient.matchProblem({ description, city, chosen, photo, ...(uncounted ? { uncounted } : {}) });
  } catch {
    return problemMatchFromDictionary(matchProblem(description));
  }
}

// Pagina "tutti i professionisti": raggiunta quando la ricerca non riconosce
// una categoria specifica (solo città, solo modalità online, o nome libero).
// Dinamica (non SSG) perché le combinazioni città/online/q sono troppe per
// pre-generarle, ma resta server-rendered per lo stesso motivo SEO delle
// pagine categoria (CLAUDE.md §5.4).
export const dynamic = "force-dynamic";

export async function generateMetadata(props: { searchParams: Promise<PageSearchParams> }): Promise<Metadata> {
  const searchParams = await props.searchParams;
  // Le varianti con filtri (città libera, online, nome) sono ricerche, non
  // pagine da indicizzare: canonical sulla pagina base e fuori da Google. Le
  // pagine città indicizzabili sono /cerca/[categoria]/[citta].
  const filtered = Boolean(
    searchParams.online ||
      searchParams.citta ||
      searchParams.q ||
      searchParams.urgente ||
      searchParams.servizio ||
      searchParams.problema ||
      activeResultFilterCount(pageOptions(searchParams).filters) > 0,
  );
  const seo: Metadata = {
    alternates: { canonical: "/cerca" },
    ...(filtered ? { robots: { index: false, follow: true } } : {}),
  };
  if (searchParams.problema) {
    return { ...seo, title: "Chi ti serve", description: "I professionisti adatti al problema che hai descritto." };
  }
  if (searchParams.servizio) {
    return { ...seo, title: `Chi offre "${searchParams.servizio}"`, description: `Professionisti che offrono ${searchParams.servizio}.` };
  }
  if (searchParams.online === "1") {
    return { ...seo, title: "Consulenze online", description: "Professionisti disponibili per consulenza online." };
  }
  if (searchParams.citta) {
    return {
      ...seo,
      title: `Professionisti a ${searchParams.citta}`,
      description: `Trova professionisti a ${searchParams.citta}.`,
    };
  }
  return { ...seo, title: "Tutti i professionisti", description: "Idraulici, elettricisti, imprese di pulizie e altri professionisti vicino a te: confronta profili, prezzi e recensioni e chiedi un preventivo gratis." };
}

export default async function CercaPage(props: { searchParams: Promise<PageSearchParams> }) {
  const searchParams = await props.searchParams;
  const isOnline = searchParams.online === "1";
  // La città resta un filtro valido anche in modalità "Online": permette di
  // trovare professionisti che offrono consulenza da remoto ma sono radicati
  // in una zona specifica, invece di scartarla del tutto — richiesta esplicita
  // dell'utente ("dai la possibilità di selezionare un luogo" anche online).
  const city = searchParams.citta;
  // "Forli", "Roma (RM)", "Ostia": si cerca nel comune giusto, col suo nome
  // (docs/changelog/2026-12-02-nomi-dei-comuni.md).
  const cityFix = await searchCityFix(city);
  if (cityFix) {
    const query = queryWithout(searchParams, ["citta", "luogo"]);
    query.set("citta", cityFix.comune);
    if (cityFix.place) query.set("luogo", cityFix.place);
    redirect(`/cerca?${query.toString()}`);
  }
  // Voce di "Quanto costa in media" in homepage (docs/CHANGELOG.md §398).
  const service = searchParams.servizio?.trim() || undefined;

  const description = searchParams.problema?.trim().slice(0, 1000) || undefined;
  if (description) {
    return <ProblemResults description={description} searchParams={searchParams} isOnline={isOnline} city={city} />;
  }

  // Una pagina da 20 schede con filtri e ordine dell'API (docs/changelog/2026-11-16-pagine-da-20.md).
  const place = placeParam(searchParams.luogo);
  const search = { city, place, q: searchParams.q, remote: isOnline, service };
  const { filters, pageNumber } = pageOptions(searchParams);
  let page: ProfessionalSearchPage = emptyResultsPage();
  // API non raggiungibile ≠ nessun risultato: si mostra "Riprova", non
  // "nessun professionista" (docs/CHANGELOG.md §284).
  let loadFailed = false;
  try {
    // Contata solo con una città o una parola scritta, mai il testo (§370), e
    // una volta sola: sfogliare le pagine o accendere un filtro non è una nuova ricerca.
    const firstLook = pageNumber === 1 && activeResultFilterCount(filters) === 0;
    const track = firstLook && Boolean(city?.trim() || searchParams.q?.trim()) && (await shouldCountVisit());
    page = await apiClient.searchProfessionalsPage({ ...search, track }, resultsPageQuery(filters, pageNumber));
  } catch {
    loadFailed = true;
  }

  // Tutti i professionisti (nessun filtro città, ma stesso filtro online):
  // alimenta i puntini sulla mappa così, allontanando lo zoom, ne compaiono
  // altri oltre a quelli della città cercata — vedi stessa logica in
  // /cerca/[categoria]. Li chiede il browser quando apre la mappa (collaudo
  // N-02, docs/changelog/2026-10-30-velocita-telefono.md); senza città la
  // ricerca è già quella.
  // Una parola che non è il nome di nessuna attività (per esempio un mestiere
  // che il sito non ha ancora): la pagina "Che lavoro ti serve?" invece di
  // una lista vuota, e la ricerca finisce in Admin → Mestieri richiesti
  // (docs/changelog/2026-11-04-avviso-caldaie.md).
  const word = searchParams.q?.trim();
  if (word && !service && !loadFailed && page.facts.count === 0) {
    return <ProblemResults description={word.slice(0, 1000)} searchParams={searchParams} isOnline={isOnline} city={city} />;
  }

  const comune = city ? findComuneByName(city) : undefined;
  const mapPool: MapPoolQuery | undefined = city?.trim() ? { q: searchParams.q, remote: isOnline, service, city, place } : undefined;

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: "100%" }}>
      <SearchHeader initialQuery={searchParams.q ?? service ?? ""} initialCity={city ?? ""} initialMode={isOnline ? "online" : "domicilio"} service={service} />
      {/* Key che cambia con i search params: forza il remount completo del
          contenuto quando si cambia modalita'/citta'/testo, cosi' la lista si
          aggiorna sempre anche navigando verso lo stesso percorso. */}
      <CercaContent
        key={`${isOnline}-${city ?? ""}-${searchParams.q ?? ""}-${service ?? ""}`}
        city={city}
        cityCenter={mapStartCenter(page.center, comune)}
        online={isOnline}
        q={searchParams.q}
        service={service}
        page={page}
        search={search}
        filters={filters}
        mapPool={mapPool}
        loadFailed={loadFailed}
      />
    </div>
  );
}

/**
 * Risultati dalla descrizione del problema (docs/CHANGELOG.md §392): stessa
 * pagina dei risultati, con la banda in cima, ordinati senza boost.
 */
async function ProblemResults({
  description,
  searchParams,
  isOnline,
  city,
}: {
  description: string;
  searchParams: PageSearchParams;
  isOnline: boolean;
  city: string | undefined;
}) {
  const picked = searchParams.mestiere && isProfessionalCategorySlug(searchParams.mestiere) ? searchParams.mestiere : null;
  // Il mestiere toccato dal cliente va all'API solo per contarlo in Admin ("proposto X, scelto Y").
  const photo = searchParams.foto && /^[0-9a-f-]{36}$/i.test(searchParams.foto) ? searchParams.foto : undefined;
  const result = await loadProblemMatch(description, city, picked ?? undefined, photo);
  const chosen = picked ?? (result.outOfService ? null : (result.categories[0] ?? null));
  // Lavoro fuori servizio o mestiere che il sito non ha: prima chi lo dichiara
  // (docs/changelog/2026-11-11-mestieri-che-mancano.md).
  const offers = picked ? undefined : (result.outOfService ?? (result.categories.length === 0 ? result.missingTrade : null) ?? undefined);
  const problem: ProblemSearch = {
    description,
    // Scegliendo un mestiere a mano il "fuori servizio" e il mestiere che manca non valgono più.
    result: picked ? { ...result, outOfService: null, missingTrade: null } : result,
    chosen,
    questionDone: Boolean(picked) || searchParams.domanda === "no",
    // Quando serve e comune dal testo, per precompilare la richiesta: il cliente li può cambiare.
    requestHints: { timing: timingFromProblem(description), city: city ? null : comuneFromProblem(description) },
    photo,
  };

  let page: ProfessionalSearchPage = emptyResultsPage();
  let mapPool: MapPoolQuery | undefined;
  let loadFailed = false;
  const { filters, pageNumber } = pageOptions(searchParams);
  // La prestazione scelta dall'IA vale solo per il suo mestiere (docs/changelog/2026-11-06-ia-conosce-i-servizi.md).
  const problemService = chosen && chosen === result.categories[0] ? (result.service ?? undefined) : undefined;
  const base = { category: chosen ?? undefined, offers, remote: isOnline, merit: true };
  const place = placeParam(searchParams.luogo);
  const search = { ...base, problem: description, problemService, city, place };
  if (chosen || offers) {
    try {
      const firstLook = pageNumber === 1 && activeResultFilterCount(filters) === 0;
      const track = firstLook && Boolean(chosen && city?.trim()) && (await shouldCountVisit());
      page = await apiClient.searchProfessionalsPage({ ...search, track }, resultsPageQuery(filters, pageNumber));
    } catch {
      loadFailed = true;
    }
    // Puntini della mappa entro 100 km dalla città: li chiede il browser (vedi sopra).
    if (city?.trim()) mapPool = { ...base, city, place };
  }
  // Una sola ricerca per i mestieri proposti con quanti professionisti
  // (docs/changelog/2026-11-09-mestieri-proposti-pulsanti.md) e per
  // "Potrebbero fare anche questo lavoro".
  const choices = problemCategoryChoices(result, chosen);
  const needAll = choices.length > 1 || Boolean(chosen && !result.safety && !loadFailed);
  const all = needAll ? await loadAllNearby(description, city, isOnline) : null;
  const alsoDo = chosen && !result.safety && !loadFailed && all ? alsoDoThisJob(all, chosen, page.results) : [];
  if (choices.length > 1 && all) {
    problem.categoryCounts = Object.fromEntries(
      choices.map((slug) => [
        slug,
        slug === chosen && !loadFailed ? page.facts.count : all.filter((pro) => pro.categories.some((category) => category.slug === slug)).length,
      ]),
    );
  }
  // Finito l'elenco del mestiere scelto, quello dell'altro mestiere proposto
  // sotto, con un titolo suo (giro di prova del 17/11,
  // docs/changelog/2026-11-17-ricerca-home-in-attesa.md): due elenchi in fila,
  // mai mescolati. Solo senza filtri, che valgono per il primo mestiere.
  const nextSlug = choices.find((slug) => slug !== chosen);
  const nextTrade =
    nextSlug && all && !loadFailed && activeResultFilterCount(filters) === 0
      ? nextTradeList(all, nextSlug, chosen, [...page.results, ...alsoDo])
      : undefined;
  const comune = city ? findComuneByName(city) : undefined;

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: "100%" }}>
      <SearchHeader initialQuery={description} initialCity={city ?? ""} initialMode={isOnline ? "online" : "domicilio"} />
      <CercaContent
        key={`${isOnline}-${city ?? ""}-${description}-${chosen ?? ""}-${searchParams.domanda ?? ""}`}
        city={city}
        cityCenter={mapStartCenter(page.center, comune)}
        online={isOnline}
        page={page}
        search={search}
        filters={filters}
        mapPool={mapPool}
        loadFailed={loadFailed}
        problem={problem}
        alsoDoThisJob={alsoDo}
        nextTrade={nextTrade}
      />
    </div>
  );
}
