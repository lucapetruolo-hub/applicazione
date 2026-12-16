import type { ProfessionalCategorySlug } from "./categories";

/**
 * Tipi, etichette e risposta del dizionario dei problemi senza il dizionario
 * (`problemMatch.ts`, ~70 KB con `problemServiceWords.ts`): chi mostra solo
 * un'etichetta o una risposta dell'API non scarica il dizionario
 * (docs/changelog/2026-12-10-dizionario-al-primo-tocco.md).
 */

/** Testo in minuscolo, senza accenti né segni, con uno spazio prima e dopo. */
export function normalizeProblemText(text: string): string {
  return ` ${text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()} `;
}

export type ProblemSafety = "gas" | "elettrico" | "acqua-elettrico" | "monossido";

/** Lavori che nessuna nostra categoria copre: prima si cercano i professionisti che li dichiarano, poi la richiesta in attesa (docs/changelog/2026-11-17-richieste-in-attesa.md). */
export type ProblemOutOfService =
  | "antennista"
  | "disinfestazione"
  | "spurghi"
  | "spazzacamino"
  | "vetraio"
  | "antifurto"
  | "ascensori"
  | "badante";

export const OUT_OF_SERVICE_LABELS: Record<ProblemOutOfService, string> = {
  antennista: "Antennista",
  disinfestazione: "Disinfestazione",
  spurghi: "Spurghi",
  spazzacamino: "Spazzacamino",
  vetraio: "Vetraio",
  antifurto: "Antifurto",
  ascensori: "Ascensori",
  badante: "Badante",
};

/**
 * Lavori "fuori servizio" diventati mestieri del sito
 * (docs/changelog/2026-12-16-mestiere-antennista.md) o specializzazioni di un
 * mestiere (spazzacamino in Climatizzazione,
 * docs/changelog/2026-12-16-falegname-e-parquet.md): il dizionario e l'IA non
 * li danno più come fuori servizio, e le richieste in attesa di prima arrivano
 * anche a chi sceglie quel mestiere. Restano nell'elenco per i dati già salvati.
 */
export const OUT_OF_SERVICE_NOW_CATEGORY: Partial<Record<ProblemOutOfService, ProfessionalCategorySlug>> = {
  antennista: "antennista",
  antifurto: "antennista",
  spazzacamino: "climatizzazione",
};

/** I lavori ancora fuori servizio: quelli che il dizionario e l'IA possono dare oggi. */
export const ACTIVE_OUT_OF_SERVICE = (Object.keys(OUT_OF_SERVICE_LABELS) as ProblemOutOfService[]).filter((key) => !OUT_OF_SERVICE_NOW_CATEGORY[key]);

/** Parole da cercare nei servizi, nei patentini e nella descrizione dei professionisti prima di dire "fuori servizio". */
export const OUT_OF_SERVICE_KEYWORDS: Record<ProblemOutOfService, readonly string[]> = {
  antennista: ["antenn", "parabol", "digitale terrestre"],
  disinfestazione: ["disinfest", "derattizz", "blatte"],
  spurghi: ["spurg", "pozzo nero", "fossa biologica"],
  spazzacamino: ["spazzacamin", "canna fumaria", "canne fumarie"],
  vetraio: ["vetrai", "vetri", "vetro"],
  antifurto: ["antifurto", "allarm", "videosorveglianz"],
  ascensori: ["ascensor", "montascale"],
  badante: ["badant", "anzian"],
};

export type ProblemQuestion = {
  id: string;
  text: string;
  answers: readonly { label: string; category: ProfessionalCategorySlug }[];
};

export type ProblemMatch = {
  /** Mestieri in ordine, dal più probabile; vuoto se il testo non dice niente di riconoscibile. */
  categories: { slug: ProfessionalCategorySlug; score: number }[];
  safety: ProblemSafety | null;
  outOfService: ProblemOutOfService | null;
  /** Domanda con risposte cliccabili quando i primi due mestieri sono una coppia ambigua nota. */
  question: ProblemQuestion | null;
  /** `false` appena c'è un dubbio: il server chiede all'intelligenza artificiale. */
  confident: boolean;
  /**
   * Prestazione suggerita del primo mestiere a cui portano le parole del testo
   * (`SERVICE_WORDS`, docs/changelog/2026-11-06-dizionario-prestazioni.md), o null.
   */
  service: string | null;
};

/** Risposta di `POST /problem-match`: il dizionario, corretto dall'intelligenza artificiale quando ha un dubbio. */
export type ProblemMatchResult = {
  /** Da uno a tre mestieri in ordine; vuoto se non si capisce o se nessun mestiere va bene. */
  categories: ProfessionalCategorySlug[];
  /** Sempre e solo dal dizionario, mai dall'intelligenza artificiale. */
  safety: ProblemSafety | null;
  /**
   * Ricerca con foto: impianto a gas, elettrico o caldaia visto nella foto
   * senza un pericolo certo. Il sito mostra solo una riga leggera che apre
   * l'avviso (decisione di Luca del 13/11/2026,
   * docs/changelog/2026-11-13-pericoli-dalla-foto.md).
   */
  safetyHint?: ProblemSafety | null;
  outOfService: ProblemOutOfService | null;
  question: ProblemQuestion | null;
  /** Riga "Perché" breve, solo quando risponde l'intelligenza artificiale. */
  reason: string | null;
  /**
   * Prestazione del catalogo scelta dall'intelligenza artificiale per il primo
   * mestiere (docs/changelog/2026-11-06-ia-conosce-i-servizi.md): nei
   * risultati prima chi la offre. Null dal dizionario.
   */
  service: string | null;
  source: "dizionario" | "parola" | "ia";
  /**
   * Mestiere che il sito non ha, scritto dall'IA quando nessun mestiere va bene
   * e non è uno dei lavori fuori servizio fissi: il cliente lo vede con "Ce ne
   * occupiamo noi" (docs/changelog/2026-11-11-mestieri-che-mancano.md).
   */
  missingTrade?: string | null;
  /**
   * Per "Segnala un errore" sotto la proposta dell'IA: l'id della ricerca
   * salvata (docs/changelog/2026-11-13-segnala-risposta-ia.md).
   */
  reportId?: string | null;
};

/** Perché il cliente segnala la proposta dell'IA. */
export const PROBLEM_REPORT_REASONS = ["mestiere", "prestazione", "altro"] as const;
export type ProblemReportReason = (typeof PROBLEM_REPORT_REASONS)[number];
export const PROBLEM_REPORT_LABELS: Record<ProblemReportReason, string> = {
  mestiere: "Il mestiere è sbagliato",
  prestazione: "Il lavoro indicato è sbagliato",
  altro: "Altro",
};

/**
 * La risposta del solo dizionario, nella forma di `POST /problem-match`: la usano
 * l'API (quando non serve l'intelligenza artificiale), la ricerca se l'API non
 * risponde e la richiesta di preventivo mentre si scrive.
 */
export function problemMatchFromDictionary(dictionary: ProblemMatch): ProblemMatchResult {
  // Gli altri mestieri solo se quasi forti quanto il primo: "cucina" non deve aggiungere il falegname al rubinetto.
  const top = dictionary.categories[0]?.score ?? 0;
  const categories = dictionary.categories.filter((category) => category.score * 2 >= top).slice(0, 3);
  return {
    categories: dictionary.outOfService ? [] : categories.map((category) => category.slug),
    safety: dictionary.safety,
    outOfService: dictionary.outOfService,
    question: dictionary.question,
    reason: null,
    service: dictionary.outOfService ? null : dictionary.service,
    source: "dizionario",
  };
}

