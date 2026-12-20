"use client";

import { useEffect, useMemo, useState } from "react";
import { PROFESSIONAL_CATEGORIES, type ProblemExample } from "@professionisti/shared";
import { tradeNameMatcher, useProblemMatch, type ProblemMatcher } from "@/lib/problemMatchLazy";
import type { ProfessionalSuggestion } from "@professionisti/ui";
import { apiClient } from "@/lib/apiClient";
import { cachedPopularOrder, loadPopularOrder } from "@/lib/categoryOrder";
import { loadComuni, useComuni } from "@/lib/comuniLazy";
import { buildSearchSuggestions } from "@/lib/searchSuggestions";
import { PROBLEM_SUGGESTION_PREFIX, looksLikeProblem } from "@/lib/searchNavigation";

/*
 * Suggerimenti della barra di ricerca (docs/CHANGELOG.md §383, richieste
 * dell'utente): al clic su "Cosa cerchi" i lavori più cercati prima; al clic
 * su "Città" "Vicino a me", l'ultima città usata e le più cercate; mentre si
 * scrive, prima le città con professionisti del lavoro scelto (senza numeri).
 */

const LAST_CITY_KEY = "ricerca:ultima-citta";

type CityHints = { popular: string[]; covered: string[] };
const cityHintsCache = new Map<string, Promise<CityHints | null>>();

function loadCityHints(category: string | undefined): Promise<CityHints | null> {
  const key = category ?? "";
  let entry = cityHintsCache.get(key);
  if (!entry) {
    entry = apiClient.getCityHints(category).catch(() => {
      // Un errore non resta in memoria: al prossimo cambio si riprova.
      cityHintsCache.delete(key);
      return null;
    });
    cityHintsCache.set(key, entry);
  }
  return entry;
}

function readLastCity(): string | null {
  try {
    return window.localStorage.getItem(LAST_CITY_KEY);
  } catch {
    return null;
  }
}

/** Da chiamare quando si cerca: la città torna prima la volta dopo. */
export function rememberSearchCity(city: string): void {
  const trimmed = city.trim();
  if (!trimmed) return;
  try {
    window.localStorage.setItem(LAST_CITY_KEY, trimmed);
  } catch {
    // Navigazione privata o memoria piena: si fa senza.
  }
}

/** Posizione del dispositivo → nome del comune, o `null` (permesso negato, nessun segnale, 10 secondi). */
function locateComune(): Promise<string | null> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) =>
        void loadComuni().then(
          (comuni) => resolve(comuni.nearestComune(position.coords.latitude, position.coords.longitude)?.name ?? null),
          () => resolve(null),
        ),
      () => resolve(null),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 10 * 60_000 },
    );
  });
}

function categorySlugFor(query: string): string | undefined {
  const normalized = query.trim().toLowerCase();
  return PROFESSIONAL_CATEGORIES.find((category) => category.label.toLowerCase() === normalized)?.slug;
}

/** Nomi femminili: "Fa anche la colf". */
const FEMININE_NAMES = /^(colf|domestica|collaboratrice|donna|bambinaia|addetta|impresa)\b/;

/**
 * Riga sotto il mestiere quando si è scritto un altro suo nome ("Fa anche il
 * parquettista", scelta di Luca del 17/12/2026): spiega perché compare un nome
 * diverso. Al plurale, dove l'articolo suonerebbe strano, il nome tra «».
 */
export function alsoDoes(query: string): string {
  const name = query.trim().toLowerCase().replace(/^(un|uno|una|il|lo|la|l')\s*/, "").replace(/\s+/g, " ");
  const first = name.split(" ")[0] ?? "";
  if (/i$/.test(first)) return `Per «${name}»`;
  const article = /^[aeiou]/.test(name) ? "l'" : FEMININE_NAMES.test(name) ? "la " : /^(s[^aeiou]|z|gn|ps|x|y)/.test(name) ? "lo " : "il ";
  return `Fa anche ${article}${name}`;
}

/**
 * "Ti serve: Idraulico" in cima all'elenco mentre si descrive il problema
 * (docs/CHANGELOG.md §392): solo il dizionario, nessuna chiamata al server a
 * ogni tasto. Il nome resta il testo scritto, così sceglierlo non lo cambia.
 */
function problemSuggestion(query: string, matchProblem: ProblemMatcher | null): ProfessionalSuggestion | null {
  // Il dizionario arriva al primo tocco del campo (`problemMatchLazy.ts`): prima, niente "Ti serve".
  if (!matchProblem) return null;
  // Il nome di un mestiere ("parquettista") propone la pagina del mestiere,
  // non i risultati per problema (docs/changelog/2026-12-17-nomi-dei-mestieri-pagina.md).
  const named = categorySlugFor(query) ? undefined : tradeNameMatcher()?.(query);
  const namedLabel = named ? PROFESSIONAL_CATEGORIES.find((category) => category.slug === named)?.label : undefined;
  if (named && namedLabel) return { id: `category:${named}`, name: query, title: namedLabel, subtitle: alsoDoes(query), categorySlug: named, city: "" };
  if (!looksLikeProblem(query, matchProblem)) return null;
  const match = matchProblem(query);
  const first = match.outOfService ? undefined : match.categories[0];
  const label = first ? PROFESSIONAL_CATEGORIES.find((category) => category.slug === first.slug)?.label : undefined;
  return {
    id: `${PROBLEM_SUGGESTION_PREFIX}${first?.slug ?? ""}`,
    name: query,
    // "Ti serve" solo quando il dizionario è sicuro: nel dubbio decide la pagina dei risultati.
    title: label && match.confident ? `Ti serve: ${label}` : "Trova chi ti serve",
    subtitle: match.safety ? "Leggi prima l'avviso di sicurezza" : `Per «${query.trim().slice(0, 60)}»`,
    categorySlug: first?.slug ?? "",
    city: "",
  };
}

/**
 * Frasi d'esempio in cima all'elenco del campo "Cosa è successo?" a campo
 * vuoto (richiesta di Luca, docs/changelog/2026-11-03-luci-che-accelerano.md),
 * con "Ti serve: …" sotto. Toccandone una va nel campo e "Cerca" porta ai
 * risultati per problema.
 */
export function problemExampleSuggestions(examples: readonly ProblemExample[]): ProfessionalSuggestion[] {
  return examples.map((example) => ({
    id: `${PROBLEM_SUGGESTION_PREFIX}${example.categorySlug ?? ""}`,
    name: example.text,
    title: example.text,
    subtitle: example.categoryLabel ? `Ti serve: ${example.categoryLabel}` : "Trova chi ti serve",
    categorySlug: example.categorySlug ?? "",
    city: "",
  }));
}

const NO_CITIES: string[] = [];
const NO_CITIES_ALIASES: { name: string; city: string }[] = [];

export function useSearchBarHints(initialQuery = "") {
  // Elenco dei comuni scaricato quando si tocca un campo (lib/comuniLazy.ts):
  // fino ad allora il campo "Città" ha solo i suggerimenti del server.
  const comuni = useComuni();
  const matchProblem = useProblemMatch(initialQuery.trim().length > 0);
  const [query, setQuery] = useState(initialQuery);
  const [order, setOrder] = useState(() => cachedPopularOrder() ?? null);
  const [hints, setHints] = useState<CityHints | null>(null);
  // Non mostrata finché non si apre l'elenco: leggerla subito non cambia la pagina generata dal server.
  const [lastCity] = useState<string | null>(() => (typeof window === "undefined" ? null : readLastCity()));
  const category = categorySlugFor(query);

  // La barra in alto resta montata cambiando pagina: si riparte dal lavoro della nuova pagina.
  const [previousInitialQuery, setPreviousInitialQuery] = useState(initialQuery);
  if (previousInitialQuery !== initialQuery) {
    setPreviousInitialQuery(initialQuery);
    setQuery(initialQuery);
  }

  useEffect(() => {
    let active = true;
    void loadPopularOrder().promise.then((value) => {
      if (active) setOrder(value);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    void loadCityHints(category).then((value) => {
      if (active) setHints(value);
    });
    return () => {
      active = false;
    };
  }, [category]);

  const professionalSuggestions = useMemo<ProfessionalSuggestion[]>(() => {
    const suggestions = buildSearchSuggestions();
    const problem = problemSuggestion(query, matchProblem);
    if (!order) return problem ? [problem, ...suggestions] : suggestions;
    const rank = new Map<string, number>(order.map((slug, index) => [slug, index]));
    const sorted = [...suggestions].sort((a, b) => (rank.get(a.categorySlug) ?? 99) - (rank.get(b.categorySlug) ?? 99));
    return problem ? [problem, ...sorted] : sorted;
  }, [order, query, matchProblem]);

  const cityDefaults = useMemo(() => {
    const list = [lastCity, ...(hints?.popular ?? [])].filter((city): city is string => !!city);
    return [...new Set(list)].slice(0, 6);
  }, [lastCity, hints]);

  return {
    professionalSuggestions,
    citySuggestions: comuni?.allItalianCityNames() ?? NO_CITIES,
    cityAliases: comuni?.FRAZIONI ?? NO_CITIES_ALIASES,
    cityDefaults,
    preferredCities: hints?.covered ?? [],
    onNearMe: locateComune,
    onQueryChange: setQuery,
  };
}
