import { PROFESSIONAL_CATEGORIES, POPULAR_SERVICES, SUB_TAG_LABELS, type ProfessionalCategorySlug } from "./categories";
import type { ProblemMatch } from "./problemLabels";
import { TRADE_NAMES } from "./problemMatch";
import { editDistance, serviceVariantKeys } from "./serviceNames";
import type { TradeSearchKind, TradeSearchResult } from "./tradeSearchReason";

/**
 * "Cerca il tuo lavoro" sopra le schede dei mestieri
 * (docs/changelog/2026-12-15-cerca-il-tuo-lavoro.md, decisioni di Luca del
 * 15/12/2026): trova il mestiere non solo dal nome ma da quello che c'è
 * dentro. In ordine di forza del motivo: nome del mestiere, altri nomi (anche
 * regionali), specializzazioni, prestazioni con le loro varianti, attività
 * delle descrizioni ATECO dell'ISTAT. Il dizionario dei problemi solo se
 * tutto il resto non trova niente, e mai l'intelligenza artificiale.
 *
 * Funzioni pure, senza servizi esterni. Il dizionario si passa da fuori
 * (`matchProblem`), così il sito lo scarica solo al primo tocco del campo.
 */

/**
 * Altri nomi del mestiere, come li dice chi lo fa: nomi regionali (trombaio
 * in Toscana, stagnaro a Roma), nomi dei corsi e delle associazioni di
 * categoria. Si aggiungono a `TRADE_NAMES` del dizionario.
 * Regola: mai ritoccarli guardando il banco delle 80 parole
 * (analisi/cerca-il-tuo-lavoro/banco-parole-professionisti.csv): il banco
 * serve a misurare, non a scegliere le parole.
 */
export const TRADE_OTHER_NAMES: Record<ProfessionalCategorySlug, readonly string[]> = {
  idraulico: ["stagnino", "stagnaro", "trombaio", "fontaniere", "installatore di impianti idraulici", "manutentore di impianti idraulici"],
  elettricista: ["elettrotecnico", "installatore elettrico", "impiantista elettrico", "quadrista", "installatore di impianti elettrici"],
  imbianchino: ["pittore", "pittore edile", "tinteggiatore", "decoratore", "verniciatore", "stuccatore"],
  pulizie: ["impresa di pulizie", "addetto alle pulizie", "colf", "collaboratrice domestica", "domestica", "donna delle pulizie", "lavavetri"],
  giardiniere: ["manutentore del verde", "potatore", "vivaista", "paesaggista", "arboricoltore", "tree climber"],
  traslochi: ["traslocatore", "sgomberatore", "facchino", "ditta di traslochi", "svuotacantine", "svuota cantine"],
  fabbro: ["fabbro ferraio", "carpentiere metallico", "saldatore", "serraturiere"],
  climatizzazione: ["caldaista", "frigorista", "condizionatorista", "termotecnico", "tecnico caldaie", "manutentore caldaie", "climatizzatorista", "spazzacamino", "fumista", "stufista", "tecnico stufe a pellet"],
  muratore: ["edile", "impresa edile", "capomastro", "piastrellista", "pavimentista", "cartongessista", "intonacatore", "lattoniere", "conciatetti", "impermeabilizzatore", "ristrutturatore"],
  falegname: ["ebanista", "mobiliere", "restauratore di mobili", "parquettista", "posatore di parquet"],
  tuttofare: ["factotum", "handyman", "manutentore", "montatore di mobili", "marito in affitto", "uomo di fatica"],
  elettrodomestici: ["tecnico elettrodomestici", "riparatore di elettrodomestici", "centro assistenza"],
  "tende-da-sole": ["tendista", "installatore di tende da sole", "zanzariere"],
  infissi: ["serramentista", "infissista", "posatore di infissi", "posatore di serramenti"],
  antennista: ["installatore di antenne", "installatore di antifurto", "installatore di allarmi", "installatore di impianti di sicurezza", "installatore di videosorveglianza"],
  dogsitter: ["petsitter", "pet sitter", "dog sitter", "dog walker", "catsitter", "cat sitter", "educatore cinofilo", "addestratore cinofilo"],
  babysitter: ["baby sitter", "tata", "bambinaia"],
};

/**
 * Attività dalle descrizioni della classificazione ATECO 2025 dell'ISTAT
 * (pubblica e gratuita): le parole con cui i professionisti descrivono la
 * loro attività alla Camera di Commercio. Si usa il testo, mai il codice
 * della partita IVA.
 */
export const TRADE_ACTIVITIES: Record<ProfessionalCategorySlug, readonly string[]> = {
  idraulico: ["installazione di impianti idraulici", "impianti sanitari"],
  elettricista: ["installazione di impianti elettrici"],
  imbianchino: ["tinteggiatura", "stuccatura"],
  pulizie: ["pulizia generale di edifici", "pulizia specializzata di edifici"],
  giardiniere: ["cura e manutenzione del paesaggio", "parchi e giardini"],
  traslochi: ["servizi di trasloco"],
  fabbro: ["duplicazione di chiavi", "strutture metalliche", "carpenteria metallica"],
  climatizzazione: ["impianti di riscaldamento", "impianti di condizionamento dell'aria", "impianti per la distribuzione del gas"],
  muratore: ["costruzione di edifici", "isolamento termico", "isolamento acustico", "intonacatura", "rivestimento di pavimenti e di muri", "realizzazione di coperture", "demolizione", "completamento e finitura di edifici"],
  falegname: ["falegnameria", "carpenteria in legno", "riparazione di mobili", "pavimenti in legno"],
  tuttofare: ["piccoli lavori di manutenzione"],
  elettrodomestici: ["riparazione di elettrodomestici"],
  "tende-da-sole": ["posa di tende da sole"],
  infissi: ["posa in opera di infissi", "posa in opera di porte blindate", "porte e finestre"],
  antennista: ["installazione di impianti elettronici", "sistemi di allarme"],
  dogsitter: ["cura degli animali da compagnia"],
  babysitter: ["assistenza ai bambini"],
};

/** Peso del motivo: più basso, più forte. */
const KIND_WEIGHT: Record<TradeSearchKind, number> = { nome: 0, "altro-nome": 1, specializzazione: 2, prestazione: 3, attivita: 4, problema: 9 };

const STOP_WORDS = new Set(["di", "del", "della", "dello", "dei", "degli", "delle", "e", "ed", "a", "al", "alla", "ai", "alle", "da", "in", "per", "con", "su", "il", "lo", "la", "i", "gli", "le", "un", "una", "uno", "d", "l"]);

/** Minuscole, senza accenti né punteggiatura, senza articoli: "Pittore d'interni" → ["pittore", "interni"]. */
export function tradeSearchWords(text: string): string[] {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((word) => word.length > 0 && !STOP_WORDS.has(word));
}

type Entry = {
  slug: ProfessionalCategorySlug;
  kind: TradeSearchKind;
  matched: string;
  words: string[];
  /** Parole già accorciate (radici come "stagnin" o chiavi delle varianti): valgono anche se la parola scritta è più lunga. */
  stems: boolean;
  /** Ordine tra più mestieri dello stesso nome ("termoidraulico": prima Idraulico). */
  position: number;
};

/** Quanto una parola scritta somiglia a una dell'indice: 0 uguale o inizio, 1 errore di battitura, null niente. */
function wordTier(query: string, word: string, stems: boolean): 0 | 1 | null {
  if (query === word) return 0;
  // Mentre si scrive: "idra" è l'inizio di "idraulico". Da 3 lettere, o "tv" troverebbe tutto.
  if (query.length >= 3 && word.startsWith(query)) return 0;
  // Radici del dizionario: "stagnino" comincia con "stagnin".
  if (stems && word.length >= 4 && query.startsWith(word)) return 0;
  // Plurali e desinenze: "idraulici" e "idraulico" cambiano solo l'ultima lettera.
  const shorter = Math.min(query.length, word.length);
  if (shorter >= 6 && Math.abs(query.length - word.length) <= 1 && query.slice(0, shorter - 1) === word.slice(0, shorter - 1)) return 0;
  if (query.length < 4) return null;
  const allowed = query.length >= 8 ? 2 : 1;
  if (Math.abs(query.length - word.length) <= allowed && editDistance(query, word) <= allowed) return 1;
  // Errore di battitura a parola non finita: "elettric" → "elettricista".
  if (query.length >= 5 && word.length > query.length && editDistance(query, word.slice(0, query.length)) <= allowed) return 1;
  return null;
}

/** Tutte le parole scritte devono stare nel nome; vale la peggiore. "baby sitter" trova anche "babysitter". */
function entryTier(query: readonly string[], entry: Entry): 0 | 1 | null {
  const compactQuery = query.join("");
  const compactEntry = entry.words.join("");
  if (compactQuery.length >= 4 && query.length !== entry.words.length && compactEntry.startsWith(compactQuery)) return 0;
  let worst: 0 | 1 = 0;
  for (const searched of query) {
    let best: 0 | 1 | null = null;
    for (const word of entry.words) {
      const tier = wordTier(searched, word, entry.stems);
      if (tier !== null && (best === null || tier < best)) best = tier;
      if (best === 0) break;
    }
    if (best === null) return null;
    if (best > worst) worst = best;
  }
  return worst;
}

/**
 * Il nome scritto è il nome intero, non solo il suo inizio: "manutentore" è
 * il nome del Tuttofare, non l'inizio di "manutentore del verde" (scelta di
 * Luca del 16/12/2026). Per le radici basta che la parola cominci così.
 */
function wholeName(query: readonly string[], entry: Entry): boolean {
  if (query.length !== entry.words.length) return false;
  return query.every((word, i) => {
    const target = entry.words[i]!;
    return word === target || (entry.stems && word.startsWith(target)) || (word.length >= 6 && word.slice(0, -1) === target.slice(0, -1));
  });
}

let index: Entry[] | null = null;

/** Indice costruito una volta sola, al primo uso. */
function tradeSearchIndex(): Entry[] {
  if (index) return index;
  const entries: Entry[] = [];
  const add = (slug: ProfessionalCategorySlug, kind: TradeSearchKind, matched: string, text: string, stems = false, position = 0) => {
    const words = tradeSearchWords(text);
    if (words.length > 0) entries.push({ slug, kind, matched, words, stems, position });
  };
  for (const category of PROFESSIONAL_CATEGORIES) {
    add(category.slug, "nome", category.label, category.label);
    for (const name of TRADE_OTHER_NAMES[category.slug]) add(category.slug, "altro-nome", name, name);
    for (const tag of category.subTags) add(category.slug, "specializzazione", SUB_TAG_LABELS[tag], SUB_TAG_LABELS[tag]);
    for (const service of POPULAR_SERVICES[category.slug]) {
      add(category.slug, "prestazione", service, service);
      for (const variant of serviceVariantKeys(service)) add(category.slug, "prestazione", service, variant, true);
    }
    for (const activity of TRADE_ACTIVITIES[category.slug]) add(category.slug, "attivita", activity, activity);
  }
  // Nomi del mestiere del dizionario (serramentista, termoidraulico,
  // impiantista...): sono radici, e un nome può portare a più mestieri.
  for (const trade of TRADE_NAMES) {
    for (const word of trade.words) {
      trade.categories.forEach((slug, position) => add(slug, "altro-nome", word.trim(), word, true, position));
    }
  }
  index = entries;
  return entries;
}

/**
 * Il mestiere quando tutto quello scritto è un suo nome ("parquettista",
 * "pittore", "colf", "serramentista"): la barra di ricerca porta alla pagina
 * del mestiere e non ai risultati per problema (scelta 8 di Luca del
 * 15/12/2026, docs/changelog/2026-12-17-nomi-dei-mestieri-pagina.md). Solo
 * nomi interi e scritti giusti, mai specializzazioni o prestazioni. Un nome
 * che porta a più mestieri ("termoidraulico", "impiantista") dà `null`: i
 * risultati per problema li mostrano tutti.
 */
export function tradeByName(query: string): ProfessionalCategorySlug | null {
  const words = tradeSearchWords(query);
  if (words.length === 0) return null;
  const slugs = new Set<ProfessionalCategorySlug>();
  for (const entry of tradeSearchIndex()) {
    if ((entry.kind === "nome" || entry.kind === "altro-nome") && wholeName(words, entry)) slugs.add(entry.slug);
  }
  return slugs.size === 1 ? [...slugs][0]! : null;
}

/**
 * Mestieri che corrispondono a quello scritto, dal motivo più forte. Gli
 * errori di battitura contano solo se non c'è niente di scritto giusto; il
 * dizionario dei problemi (`matchProblem`, facoltativo) solo se non c'è
 * niente del tutto. Un mestiere compare una volta, con il motivo più forte.
 */
export function searchTrades(query: string, matchProblem?: (text: string) => ProblemMatch): TradeSearchResult[] {
  const words = tradeSearchWords(query);
  if (words.length === 0) return [];
  const catalogOrder = (slug: ProfessionalCategorySlug) => PROFESSIONAL_CATEGORIES.findIndex((category) => category.slug === slug);
  const best = new Map<ProfessionalCategorySlug, { entry: Entry; tier: 0 | 1; score: number }>();
  for (const entry of tradeSearchIndex()) {
    const tier = entryTier(words, entry);
    if (tier === null) continue;
    const current = best.get(entry.slug);
    // Mezzo punto in meno al nome intero: passa davanti ai nomi dello stesso tipo che soltanto cominciano così.
    const score = tier * 10 + KIND_WEIGHT[entry.kind] - (tier === 0 && wholeName(words, entry) ? 0.5 : 0);
    if (!current || score < current.score) best.set(entry.slug, { entry, tier, score });
  }
  let found = [...best.values()];
  if (found.some((item) => item.tier === 0)) found = found.filter((item) => item.tier === 0);
  found.sort(
    (a, b) =>
      a.score - b.score ||
      a.entry.position - b.entry.position ||
      catalogOrder(a.entry.slug) - catalogOrder(b.entry.slug),
  );
  const results = found.map(({ entry }) => ({
    slug: entry.slug,
    kind: entry.kind,
    // Per le radici si mostra la parola scritta: "stagnino", non "stagnin".
    matched: entry.stems && entry.kind === "altro-nome" ? query.trim() : entry.matched,
  }));
  if (results.length > 0 || !matchProblem) return results;
  // Le parole del problema solo da 4 lettere in su: "ca" troverebbe mezzo dizionario.
  if (words.join(" ").length < 4) return [];
  return matchProblem(query)
    .categories.slice(0, 3)
    .map(({ slug }) => ({ slug, kind: "problema" as const, matched: query.trim() }));
}
