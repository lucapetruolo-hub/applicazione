import { findCategoryByQuery } from "@professionisti/shared";
import { loadProblemMatch, type ProblemMatcher } from "@/lib/problemMatchLazy";
import { loadComuni } from "@/lib/comuniLazy";
import type { ProfessionalSuggestion, SearchMode } from "@professionisti/ui";

/**
 * Punto unico di routing per la barra di ricerca (home, header categoria,
 * header "tutti i professionisti"): stessa logica ovunque, per evitare che i
 * tre punti di ingresso alla ricerca si comportino in modo diverso.
 * Asincrona: per riconoscere il comune aspetta l'elenco dei comuni, che non
 * arriva con la pagina (lib/comuniLazy.ts); di solito è già arrivato quando
 * si è toccato un campo della barra.
 */
export async function buildSearchDestination({
  query,
  city,
  professional,
  mode,
  urgentOnly,
  service,
}: {
  query: string;
  city: string;
  professional?: ProfessionalSuggestion;
  mode: SearchMode;
  /** Preseleziona il filtro "Intervento urgente?" (disponibilità nelle prossime 24h) già in pagina risultati, richiesta esplicita dell'utente dalla homepage. */
  urgentOnly?: boolean;
  /**
   * Prestazione già filtrata (voce di "Quanto costa in media", §398): resta
   * se si cambia solo città o modalità, cioè se "Cosa cerchi?" è vuoto o
   * dice ancora la stessa prestazione. Un lavoro nuovo è una ricerca nuova.
   */
  service?: string;
}): Promise<string> {
  const isOnline = mode === "online";
  const params = new URLSearchParams();
  if (isOnline) params.set("online", "1");
  if (urgentOnly) params.set("urgente", "1");

  const serviceName = service?.trim();
  if (serviceName && !professional && (!query.trim() || query.trim().toLowerCase() === serviceName.toLowerCase())) {
    params.set("servizio", serviceName);
    if (city.trim()) params.set("citta", city.trim());
    return `/cerca?${params.toString()}`;
  }

  // Una descrizione del problema ("il rubinetto gocciola") va ai risultati con
  // la banda "Ti serve un…" (docs/CHANGELOG.md §392), non alla ricerca per nome.
  if (professional?.id.startsWith(PROBLEM_SUGGESTION_PREFIX) || (!professional && looksLikeProblem(query, await loadProblemMatch().catch(() => null)))) {
    params.set("problema", query.trim());
    if (city.trim()) params.set("citta", city.trim());
    return `/cerca?${params.toString()}`;
  }

  const categorySlug = professional?.categorySlug ?? findCategoryByQuery(query)?.slug;
  if (categorySlug) {
    // Comune reale → pagina indicizzabile /cerca/[categoria]/[citta]
    // (docs/CHANGELOG.md §132); testo libero non riconosciuto resta `?citta=`.
    const citySlug = city.trim() ? await loadComuni().then((comuni) => comuni.comuneSlug(city), () => undefined) : undefined;
    if (city.trim() && !citySlug) params.set("citta", city.trim());
    const qs = params.toString() ? `?${params.toString()}` : "";
    return `/cerca/${categorySlug}${citySlug ? `/${citySlug}` : ""}${qs}`;
  }
  if (city.trim()) params.set("citta", city.trim());
  if (query.trim()) params.set("q", query.trim());
  const finalQs = params.toString() ? `?${params.toString()}` : "";
  return `/cerca${finalQs}`;
}

/** Id del suggerimento "Ti serve…" nella barra di ricerca. */
export const PROBLEM_SUGGESTION_PREFIX = "problema:";

/**
 * Un testo che non è il nome di un mestiere ma descrive un lavoro. Senza il
 * dizionario (non ancora arrivato, `problemMatchLazy.ts`) conta solo il numero di parole.
 */
export function looksLikeProblem(query: string, matchProblem: ProblemMatcher | null): boolean {
  const text = query.trim();
  if (text.length < 3 || findCategoryByQuery(text)) return false;
  const match = matchProblem?.(text);
  return (match ? match.categories.length > 0 || match.safety !== null || match.outOfService !== null : false) || text.split(/\s+/).length >= 3;
}
