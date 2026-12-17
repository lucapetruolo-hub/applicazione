import { PROFESSIONAL_CATEGORIES, type ProfessionalCategorySlug } from "./categories";

/**
 * Frasi d'esempio della ricerca per problema in home (richiesta di Luca,
 * docs/changelog/2026-11-03-luci-che-accelerano.md): sotto il riquadro
 * ("Prova: …") e in cima all'elenco del campo vuoto "Cosa è successo?".
 *
 * Elenco di partenza, finché l'admin non lo cambia in "Mestieri richiesti":
 * frasi brevi che il dizionario riconosce con sicurezza, almeno una per i
 * mestieri del lancio (idraulico, elettricista, pulizie, falegname). Mai
 * frasi scritte dai clienti, che possono contenere dati personali.
 */
export const DEFAULT_PROBLEM_EXAMPLES: readonly string[] = [
  "Scarico intasato",
  "Salta la corrente",
  "Pulizie dopo i lavori",
  "Armadio in legno su misura",
  "Il rubinetto perde",
  "Impianto elettrico da rifare",
  "Caldaia in blocco",
  "Serratura bloccata",
  "Pulizia di casa a fondo",
  "Imbiancare una stanza",
  "Prato da tagliare",
  "Crepe nel muro",
  "Trasloco di un bilocale",
  "Condizionatore che non raffredda",
];

export const PROBLEM_EXAMPLE_MAX = 60;

/**
 * Ordine dei mestieri prima che ci siano ricerche vere: volumi di ricerca di
 * Google (Keyword Planner, docs/CHANGELOG.md §303), poi il catalogo.
 */
export const GOOGLE_VOLUME_ORDER: readonly ProfessionalCategorySlug[] = [
  "idraulico",
  "elettricista",
  "pulizie",
  "falegname",
  "climatizzazione",
  "fabbro",
  "imbianchino",
  "traslochi",
  "giardiniere",
  "muratore",
];

/** Nome da scrivere nel campo per un mestiere: corto, e che la ricerca riconosce. */
const TRADE_SHORT: Partial<Record<ProfessionalCategorySlug, string>> = {
  climatizzazione: "Climatizzazione",
  falegname: "Falegname",
  traslochi: "Traslochi",
  dogsitter: "Dogsitter",
  muratore: "Muratore",
};

export function tradeExampleName(slug: ProfessionalCategorySlug): string {
  return TRADE_SHORT[slug] ?? PROFESSIONAL_CATEGORIES.find((category) => category.slug === slug)?.label ?? slug;
}

export type ProblemExample = {
  text: string;
  /** Mestiere che il dizionario riconosce con sicurezza; null se nessuno. */
  categorySlug: ProfessionalCategorySlug | null;
  /** "Ti serve: Idraulico" sotto la frase. */
  categoryLabel: string | null;
};

/** `GET /problem-match/examples`: frasi e mestieri già nell'ordine delle ricerche. */
export type ProblemExamplesResponse = {
  examples: ProblemExample[];
  /** I mestieri più cercati, per "O scrivi solo chi cerchi:". */
  trades: { slug: ProfessionalCategorySlug; name: string }[];
};

/**
 * `orderProblemExamples(DEFAULT_PROBLEM_EXAMPLES, [])` già calcolato, per la
 * home quando l'API non risponde: così la home non scarica il dizionario dei
 * problemi solo per questo (docs/changelog/2026-12-10-dizionario-al-primo-tocco.md).
 * Un test controlla che resti uguale al calcolo.
 */
export const DEFAULT_PROBLEM_EXAMPLES_RESPONSE: ProblemExamplesResponse = {
  examples: [
    { text: "Scarico intasato", categorySlug: "idraulico", categoryLabel: "Idraulico" },
    { text: "Salta la corrente", categorySlug: "elettricista", categoryLabel: "Elettricista" },
    { text: "Pulizie dopo i lavori", categorySlug: "pulizie", categoryLabel: "Pulizie" },
    { text: "Armadio in legno su misura", categorySlug: "falegname", categoryLabel: "Falegname e parquet" },
    { text: "Caldaia in blocco", categorySlug: "climatizzazione", categoryLabel: "Climatizzazione e caldaie" },
    { text: "Serratura bloccata", categorySlug: "fabbro", categoryLabel: "Fabbro" },
    { text: "Imbiancare una stanza", categorySlug: "imbianchino", categoryLabel: "Imbianchino" },
    { text: "Trasloco di un bilocale", categorySlug: "traslochi", categoryLabel: "Traslochi e sgomberi" },
    { text: "Prato da tagliare", categorySlug: "giardiniere", categoryLabel: "Giardiniere" },
    { text: "Crepe nel muro", categorySlug: "muratore", categoryLabel: "Muratore e ristrutturazioni" },
    { text: "Il rubinetto perde", categorySlug: "idraulico", categoryLabel: "Idraulico" },
    { text: "Impianto elettrico da rifare", categorySlug: "elettricista", categoryLabel: "Elettricista" },
    { text: "Pulizia di casa a fondo", categorySlug: "pulizie", categoryLabel: "Pulizie" },
    { text: "Condizionatore che non raffredda", categorySlug: "climatizzazione", categoryLabel: "Climatizzazione e caldaie" },
  ],
  trades: [
    { slug: "idraulico", name: "Idraulico" },
    { slug: "elettricista", name: "Elettricista" },
    { slug: "pulizie", name: "Pulizie" },
  ],
};

/** Le 5 frasi sotto il riquadro (scelta di Luca): le più utili, sempre le stesse finché non cambia l'ordine. */
export const VISIBLE_PROBLEM_EXAMPLES = 5;
/** Nel campo vuoto: 2 frasi a rotazione tra le 4 successive. */
export const FIELD_PROBLEM_EXAMPLES = 2;
export const FIELD_PROBLEM_EXAMPLES_POOL = 4;

/**
 * Frasi pronte da proporre in Admin per i mestieri senza una frase d'esempio
 * (docs/changelog/2026-11-03-automazioni-admin.md): tutte riconosciute con
 * sicurezza dal dizionario (lo controlla `problemExamples.test.ts`), la prima
 * libera è quella proposta.
 */
export const SUGGESTED_PROBLEM_EXAMPLES: Record<ProfessionalCategorySlug, readonly string[]> = {
  idraulico: ["Il rubinetto perde", "Scarico intasato", "Lo sciacquone perde acqua"],
  elettricista: ["Salta la corrente", "Impianto elettrico da rifare"],
  imbianchino: ["Imbiancare una stanza"],
  pulizie: ["Pulizia di casa a fondo", "Pulizie dopo i lavori", "Pulizia delle scale del condominio"],
  giardiniere: ["Prato da tagliare", "Potare la siepe", "Potatura degli alberi"],
  traslochi: ["Trasloco di un bilocale", "Trasportare un divano"],
  fabbro: ["Serratura bloccata", "Porta blindata che non si apre", "Cambiare la serratura"],
  climatizzazione: ["Condizionatore che non raffredda", "Caldaia in blocco", "Installare un condizionatore", "Pulire la canna fumaria del camino"],
  muratore: ["Crepe nel muro", "Rifare il bagno", "Infiltrazioni dal terrazzo"],
  falegname: ["Armadio in legno su misura", "Levigare il parquet"],
  tuttofare: ["Montare una mensola"],
  elettrodomestici: ["La lavatrice non scarica", "Il frigorifero non raffredda", "La lavastoviglie non lava bene"],
  infissi: ["Cambiare le finestre con infissi in PVC", "Montare una porta blindata nuova", "Sostituire le tapparelle vecchie"],
  antennista: ["La TV non prende i canali", "Installare una parabola", "Installare l'antifurto in casa"],
  "tende-da-sole": ["Montare una tenda da sole", "Tenda da sole bloccata", "Telo della tenda da sole strappato"],
  dogsitter: ["Passeggiate per il cane", "Qualcuno che porti fuori il cane", "Tenere il cane nel weekend"],
  babysitter: ["Babysitter per la sera"],
};
