import { Suspense, type ComponentProps } from "react";
import type { Metadata } from "next";
import {
  PROFESSIONAL_CATEGORIES,
  CATEGORY_SEO_NOUN,
  comuneSlug,
  MIN_PROFESSIONALS_TO_INDEX_CITY,
  hasCategoryPrices,
  subTagLabel,
  findComuneByName,
  activeResultFilterCount,
  emptyResultsPage,
  parseResultFilters,
  parseResultsPage,
  resultsPageQuery,
  type ProfessionalCategorySlug,
  type ProfessionalSearchPage,
  type ResultFilters,
  PROVINCE_NAMES,
  provinceOfCity,
} from "@professionisti/shared";
import { mapStartCenter, placeParam } from "@/lib/searchPlace";
import { apiClient } from "@/lib/apiClient";
import { SITE_INDEXABLE } from "@/lib/siteIndexing";
import { shouldCountVisit } from "@/lib/serverCounting";
import { breadcrumbJsonLd } from "@/lib/jsonLd";
import { JsonLd } from "@/components/JsonLd";
import { PopularServicesLinks } from "@/components/PopularServicesLinks";
import { CategoryCityLinks } from "@/components/CategoryCityLinks";
import { CityFacts, type CityReview } from "@/components/CityFacts";
import { SearchHeader } from "@/components/SearchHeader";
import type { MapPoolQuery } from "@/components/ResultsListWithMap";
import { CategoryContent } from "./CategoryContent";
import { openGraphFor } from "@/lib/openGraph";

type Category = (typeof PROFESSIONAL_CATEGORIES)[number];
/** Parametri dell'indirizzo: città, modalità e i filtri e la pagina dei risultati (`RESULT_FILTER_PARAMS`). */
export type CategorySearchParams = { citta?: string; online?: string; urgente?: string; pagina?: string; [name: string]: string | string[] | undefined };

/** Un parametro dell'indirizzo come testo (ripetuto: il primo). */
function param(searchParams: CategorySearchParams | undefined, name: string): string | undefined {
  const value = searchParams?.[name];
  return Array.isArray(value) ? value[0] : value;
}

/** Filtri del pannello dall'indirizzo, più la specializzazione della pagina per servizio. */
function filtersFrom(searchParams: CategorySearchParams | undefined, subTag?: string): ResultFilters {
  const filters = parseResultFilters((name) => param(searchParams, name));
  return subTag ? { ...filters, subTag } : filters;
}

export function findCategory(slug: ProfessionalCategorySlug): Category {
  return PROFESSIONAL_CATEGORIES.find((c) => c.slug === slug)!;
}

/**
 * Titolo/descrizione/canonical condivisi da /cerca/[categoria] e dalla
 * pagina indicizzabile categoria+città /cerca/[categoria]/[citta]
 * (docs/CHANGELOG.md §132, SEO locale — CLAUDE.md §7.6).
 */
/** Oltre questo tempo la pagina non aspetta i più richiesti: resta l'ordine del catalogo. */
const POPULAR_TIMEOUT_MS = 1500;

/** Ordine dei servizi più richiesti (docs/CHANGELOG.md §282); vuoto se l'API non risponde in tempo. */
async function popularOrder(city?: string): Promise<string[]> {
  const timeout = new Promise<string[]>((resolve) => setTimeout(() => resolve([]), POPULAR_TIMEOUT_MS));
  const fetched = apiClient
    .getCategoryPopularity(city)
    .then(({ counts }) => counts.map((item) => item.slug))
    .catch(() => []);
  return Promise.race([fetched, timeout]);
}

/**
 * Categorie con almeno un professionista nella città (docs/CHANGELOG.md §282):
 * si collegano solo pagine con risultati, come nella sitemap. Contano solo i
 * professionisti veri entro il raggio della ricerca, dal conteggio per
 * mestiere dell'API: prima qui si chiedeva la ricerca completa di tutti i
 * professionisti della città, la chiamata più pesante del sito
 * (docs/changelog/2026-11-16-traffico-elevato.md). `null` se l'API non
 * risponde: meglio nessun link che link a pagine vuote.
 */
async function categoriesInCity(city: string): Promise<string[] | null> {
  try {
    const { scope, counts } = await apiClient.getCategoryProfessionalCounts(city);
    // Nessuno vicino: il conteggio passa a tutta Italia, qui nessun link.
    if (scope !== "CITY") return [];
    // Solo i mestieri con abbastanza professionisti in città: un link a una
    // pagina città compare dai 3 in su, come in Google (scelta di Luca,
    // docs/changelog/2026-10-30-velocita-telefono.md).
    return counts.filter((item) => item.count >= MIN_PROFESSIONALS_TO_INDEX_CITY).map((item) => item.slug);
  } catch {
    return null;
  }
}

/**
 * Pagina con troppo pochi professionisti veri: resta uguale per chi la apre,
 * con l'invio della richiesta (§271), ma fuori da Google, che altrimenti
 * indicizzerebbe pagine quasi vuote tutte uguali (docs/CHANGELOG.md §295-§296).
 * Categoria+città: almeno `MIN_PROFESSIONALS_TO_INDEX_CITY`; categoria in
 * tutta Italia: almeno uno. Solo con il sito aperto ai motori di ricerca, così
 * prima del lancio nessuna chiamata in più. Se la ricerca non risponde non si
 * sa: la pagina resta indicizzabile, meglio di un noindex per un errore
 * passeggero.
 */
async function tooFewRealProfessionals(categorySlug: string, city?: string, subTag?: string): Promise<boolean> {
  if (!SITE_INDEXABLE) return false;
  try {
    // Solo il numero: una pagina di schede, non tutti i professionisti (docs/changelog/2026-11-16-pagine-da-20.md).
    const { total } = await apiClient.searchProfessionalsPage({ category: categorySlug, city, excludeDemo: true }, resultsPageQuery(subTag ? { subTag } : {}));
    return total < (city ? MIN_PROFESSIONALS_TO_INDEX_CITY : 1);
  } catch {
    return false;
  }
}

/** Pagina "Quanto costa" da collegare dalla pagina città, o null se nessuna ha prezzi veri. */
async function pricePageHref(categorySlug: string, city: string): Promise<string | null> {
  const has = (cityName?: string) => apiClient.getCategoryPrices(categorySlug, cityName).then(hasCategoryPrices, () => false);
  if (await has(city)) return `/prezzi/${categorySlug}/${comuneSlug(city)}`;
  return (await has()) ? `/prezzi/${categorySlug}` : null;
}

/**
 * Pagina dei risultati per Google (docs/changelog/2026-11-16-pagine-da-20.md):
 * dalla seconda in poi l'indirizzo canonico ha `?pagina=N`, così ogni pagina
 * conta per sé; con un filtro acceso è una ricerca, fuori da Google come le
 * altre varianti (/cerca con filtri).
 */
function pageSeo(base: string, searchParams?: CategorySearchParams): { canonical: string; filtered: boolean } {
  const filtered = activeResultFilterCount(filtersFrom(searchParams)) > 0;
  const page = parseResultsPage(param(searchParams, "pagina"));
  return { canonical: page > 1 && !filtered ? `${base}?pagina=${page}` : base, filtered };
}

export async function categoryMetadata(category: Category, city?: string, subTag?: string, searchParams?: CategorySearchParams): Promise<Metadata> {
  const comune = city ? findComuneByName(city) : undefined;
  const base = comune && subTag ? `/cerca/${category.slug}/${comuneSlug(comune.name)}/${subTag}` : comune ? `/cerca/${category.slug}/${comuneSlug(comune.name)}` : `/cerca/${category.slug}`;
  const { canonical, filtered } = pageSeo(base, searchParams);
  const empty = filtered || (await tooFewRealProfessionals(category.slug, comune?.name, subTag));
  const robots: Metadata = empty ? { robots: { index: false, follow: true } } : {};
  if (comune && subTag) {
    const service = subTagLabel(subTag);
    return {
      ...robots,
      title: `${category.label} a ${comune.name}: ${service.toLowerCase()}`,
      description: `${category.label} a ${comune.name} per ${service.toLowerCase()}: confronta profili, prezzi e recensioni e chiedi un preventivo gratis.`,
      alternates: { canonical },
      openGraph: openGraphFor(base),
    };
  }
  if (comune) {
    return {
      ...robots,
      title: `${category.label} a ${comune.name}`,
      // Con l'articolo ("un idraulico"), collaudo N-11.
      description: `Trova e contatta ${CATEGORY_SEO_NOUN[category.slug].findQuestion} a ${comune.name}: confronta profili, prezzi e recensioni e chiedi un preventivo gratis.`,
      alternates: { canonical },
      openGraph: openGraphFor(base),
    };
  }
  return {
    ...robots,
    title: `${category.label} vicino a te`,
    description: `Trova e contatta ${CATEGORY_SEO_NOUN[category.slug].findQuestion} nella tua zona: confronta profili, prezzi e recensioni e chiedi un preventivo gratis.`,
    alternates: { canonical },
    openGraph: openGraphFor(base),
  };
}

/** Risultati di ricerca per categoria (e città facoltativa), server-rendered. */
export async function CategoryResults({
  category,
  city,
  subTag,
  searchParams,
}: {
  category: Category;
  city?: string;
  /** Specializzazione della pagina per servizio (`/cerca/[categoria]/[citta]/[servizio]`). */
  subTag?: string;
  searchParams: CategorySearchParams;
}) {
  // La città resta un filtro valido anche in modalità "Online" (vedi stessa
  // nota in /cerca/page.tsx).
  const isOnline = searchParams.online === "1";
  // Solo un comune vero ha la sua pagina categoria+città a cui collegarsi.
  const comune = city ? findComuneByName(city) : undefined;
  // Fetch server-side: contenuto SEO-critico deve essere presente nell'HTML
  // già al primo render, non caricato via client-side fetch (CLAUDE.md §5.4).
  // Una pagina da 20 schede con filtri e ordine dell'API
  // (docs/changelog/2026-11-16-pagine-da-20.md).
  const place = placeParam(searchParams.luogo);
  const search = { category: category.slug, city, place, remote: isOnline };
  const filters = filtersFrom(searchParams, subTag);
  const pageNumber = parseResultsPage(param(searchParams, "pagina"));
  let page: ProfessionalSearchPage = emptyResultsPage();
  // API non raggiungibile ≠ nessun risultato: si mostra "Riprova", non
  // "nessun professionista" (docs/CHANGELOG.md §284).
  let loadFailed = false;
  try {
    // Contata una volta, alla prima pagina senza filtri: sfogliare non è una nuova ricerca.
    const track = pageNumber === 1 && activeResultFilterCount(filters) === 0 && (await shouldCountVisit());
    page = await apiClient.searchProfessionalsPage({ ...search, track }, resultsPageQuery(filters, pageNumber));
  } catch {
    loadFailed = true;
  }

  // Dopo la ricerca e fuori dall'attesa della pagina: arrivano dopo, nella
  // stessa risposta, dentro <Suspense> (collaudo N-02,
  // docs/changelog/2026-10-30-velocita-telefono.md). Prima la pagina
  // aspettava tre ricerche di fila e arrivava dopo 4-6 secondi; partite
  // insieme alla ricerca principale la rallentavano, perché il server
  // dell'API le serve quasi una alla volta.
  const popularPromise = popularOrder(comune?.name);
  const availablePromise = comune ? categoriesInCity(comune.name) : Promise.resolve(undefined);
  // Link alla pagina "Quanto costa" solo se ha prezzi veri (§296): quella
  // della città se la provincia ha abbastanza dati, altrimenti la nazionale.
  const pricePagePromise = comune ? pricePageHref(category.slug, comune.name) : Promise.resolve(null);
  // Ultime recensioni del mestiere in questa città, per il testo "in breve"
  // (collaudo N-04); senza risposta la sezione resta senza recensioni.
  const reviewsPromise = comune && !loadFailed && page.facts.count > 0
    ? apiClient
        .getRecentReviews({ category: category.slug, city: comune.name })
        // Solo di questa città anche da un'API non ancora aggiornata, che darebbe quelle di tutto il sito.
        .then((reviews) => reviews.filter((review) => review.professional.city.trim().toLowerCase() === comune.name.toLowerCase()))
        .catch((): CityReview[] => [])
    : Promise.resolve([]);
  // Richieste del mese nella provincia, solo da 10 in su (decisione di Luca, docs/changelog/2026-11-18-bacheca-cliente.md).
  const provinceCode = comune ? provinceOfCity(comune.name) : null;
  const demandPromise =
    provinceCode && !loadFailed && page.facts.count > 0
      ? apiClient
          .getRequestDemand(category.slug, provinceCode)
          .then((demand) => (demand.count ? { count: demand.count, provinceName: PROVINCE_NAMES[provinceCode] ?? provinceCode } : null))
          .catch(() => null)
      : Promise.resolve(null);

  // Puntini sulla mappa: tutti quelli della categoria entro 100 km dalla città
  // (stesso filtro online e stessi filtri), anche oltre il raggio della lista;
  // la lista cambia solo con "Cerca in quest'area"
  // (docs/changelog/2026-12-01-mappa-cerca-in-quest-area.md). Li chiede il
  // browser quando apre la mappa; senza città la ricerca è già quella.
  const mapPool: MapPoolQuery | undefined = city ? { category: category.slug, remote: isOnline, city, place } : undefined;

  // Percorso per Google (Home › Idraulico › Latina), senza riquadro visibile:
  // il titolo sopra i risultati era stato tolto (docs/CHANGELOG.md §271, §295).
  const citySlug = comune ? comuneSlug(comune.name) : undefined;
  const breadcrumbs = breadcrumbJsonLd([
    { label: "Home", href: "/" },
    { label: category.label, href: `/cerca/${category.slug}` },
    ...(comune && citySlug ? [{ label: comune.name, href: `/cerca/${category.slug}/${citySlug}` }] : []),
    ...(comune && citySlug && subTag ? [{ label: subTagLabel(subTag), href: `/cerca/${category.slug}/${citySlug}/${subTag}` }] : []),
  ]);

  // "In breve" nella colonna dei risultati, subito sotto le schede
  // (docs/CHANGELOG.md §349): sotto la pagina restava dopo l'altezza della
  // mappa, con un vuoto di 900 px quando c'era un solo risultato.
  const cityFacts =
    comune && !loadFailed ? (
      <Suspense fallback={null}>
        <CityFactsWhenReady
          categorySlug={category.slug}
          categoryLabel={category.label}
          city={comune.name}
          facts={page.facts}
          pricePageHref={pricePagePromise}
          reviews={reviewsPromise}
          monthRequests={demandPromise}
          subTag={subTag}
        />
      </Suspense>
    ) : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: "100%" }}>
      <JsonLd data={breadcrumbs} />
      <SearchHeader initialQuery={category.label} initialCity={city ?? ""} initialMode={isOnline ? "online" : "domicilio"} />
      {/* Key che cambia con i search params: forza il remount completo del
          contenuto quando si cambia modalita'/citta', cosi' la lista si
          aggiorna sempre anche navigando verso lo stesso percorso. */}
      <CategoryContent
        key={`${category.slug}-${isOnline}-${city ?? ""}-${subTag ?? ""}`}
        category={category}
        city={city}
        cityCenter={mapStartCenter(page.center, comune)}
        online={isOnline}
        page={page}
        search={search}
        filters={filters}
        mapPool={mapPool}
        loadFailed={loadFailed}
        footer={cityFacts}
        subTag={subTag}
      />
      {!city && !loadFailed ? <CategoryCityLinks categorySlug={category.slug} categoryLabel={category.label} cities={page.facts.cities} /> : null}
      <Suspense fallback={null}>
        <PopularServicesLinksWhenReady currentSlug={category.slug} city={comune?.name} citySlug={citySlug} order={popularPromise} available={availablePromise} />
      </Suspense>
    </div>
  );
}

async function CityFactsWhenReady({
  pricePageHref,
  reviews,
  monthRequests,
  ...props
}: Omit<ComponentProps<typeof CityFacts>, "pricePageHref" | "reviews" | "monthRequests"> & {
  pricePageHref: Promise<string | null>;
  reviews: Promise<CityReview[]>;
  monthRequests: Promise<{ count: number; provinceName: string } | null>;
}) {
  const [href, reviewList, demand] = await Promise.all([pricePageHref, reviews, monthRequests]);
  return <CityFacts {...props} pricePageHref={href} reviews={reviewList} monthRequests={demand} />;
}

async function PopularServicesLinksWhenReady({
  order,
  available,
  ...props
}: Omit<ComponentProps<typeof PopularServicesLinks>, "order" | "available"> & {
  order: Promise<string[]>;
  available: Promise<string[] | null | undefined>;
}) {
  const [orderValue, availableValue] = await Promise.all([order, available]);
  return <PopularServicesLinks {...props} order={orderValue} available={availableValue} />;
}
