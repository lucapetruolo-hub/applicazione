/**
 * Categorie professionisti MVP e relativi sotto-tag di specializzazione.
 * Fonte di verità: CLAUDE.md §6. Ogni nuova categoria va aggiunta qui prima,
 * poi propagata allo schema Prisma (packages/database) e ai client.
 *
 * `icon`: chiave di `packages/ui/src/icons.tsx`/`icons.web.tsx` (nome icona
 * Lucide in kebab-case, es. "wrench"), non più un glifo emoji — questo
 * package resta senza dipendenze UI, quindi porta solo la chiave testuale;
 * la resa vera avviene in `<Icon name={category.icon} />` lato consumer
 * (redesign "Scheda Intervento", Fase 2: CLAUDE.md §10).
 */

import { nameSearchWords } from "./nameSearch";

export const PROFESSIONAL_CATEGORIES = [
  {
    slug: "idraulico",
    label: "Idraulico",
    icon: "wrench",
    subTags: ["riparazioni-urgenti", "impianti-gas", "impianti-sanitari"],
  },
  {
    slug: "elettricista",
    label: "Elettricista",
    icon: "zap",
    subTags: ["impianti-civili", "domotica", "certificazioni"],
  },
  {
    slug: "imbianchino",
    label: "Imbianchino",
    icon: "paint-roller",
    subTags: ["interni", "esterni", "decorazioni"],
  },
  {
    slug: "pulizie",
    label: "Pulizie",
    icon: "spray-can",
    subTags: ["casa", "ufficio", "fine-cantiere"],
  },
  {
    slug: "giardiniere",
    label: "Giardiniere",
    icon: "trees",
    subTags: ["manutenzione", "potatura", "progettazione"],
  },
  {
    slug: "traslochi",
    // Rinominato con gli sgomberi (scelta di Luca del 15/12/2026,
    // docs/changelog/2026-12-17-traslochi-sgomberi-petsitter.md): slug uguale.
    label: "Traslochi e sgomberi",
    icon: "truck",
    subTags: ["locali", "lunga-distanza", "smontaggio-mobili", "sgomberi"],
  },
  {
    slug: "fabbro",
    label: "Fabbro",
    icon: "key-round",
    subTags: ["apertura-porte", "serrature", "cancelli"],
  },
  {
    slug: "climatizzazione",
    label: "Climatizzazione e caldaie",
    icon: "thermometer",
    // Camini, canne fumarie e stufe a pellet: specializzazione, non un mestiere
    // a sé (scelta di Luca del 15/12/2026, prima "fuori servizio":
    // docs/changelog/2026-12-16-falegname-e-parquet.md).
    subTags: ["installazione", "manutenzione", "assistenza", "stufe-e-camini"],
  },
  {
    slug: "muratore",
    label: "Muratore e ristrutturazioni",
    icon: "hard-hat",
    subTags: ["ristrutturazioni", "opere-murarie", "cartongesso"],
  },
  {
    slug: "falegname",
    // "e parquet": il parquettista si riconosce nel nome (scelta di Luca del
    // 15/12/2026, niente mestiere a sé: docs/changelog/2026-12-16-falegname-e-parquet.md).
    label: "Falegname e parquet",
    icon: "hammer",
    // "Infissi" passato al mestiere Infissi e serramenti (MOVED_SUB_TAGS).
    subTags: ["mobili-su-misura", "riparazioni", "parquet"],
  },
  {
    slug: "tuttofare",
    label: "Tuttofare",
    icon: "drill",
    subTags: ["piccole-riparazioni", "montaggio-mobili", "manutenzione-generale"],
  },
  // Riparazione elettrodomestici (richiesta di Luca del 06/11/2026,
  // docs/changelog/2026-11-06-mestiere-elettrodomestici.md): prima era un
  // lavoro "fuori servizio" del dizionario.
  {
    slug: "elettrodomestici",
    label: "Elettrodomestici",
    icon: "washing-machine",
    subTags: ["lavatrici-e-lavastoviglie", "frigoriferi", "forni-e-piani-cottura"],
  },
  // Tende da sole e zanzariere (richiesta di Luca del 06/11/2026, stesso
  // file di changelog): a Latina si cerca quanto l'idraulico (Keyword Planner).
  {
    slug: "tende-da-sole",
    label: "Tende da sole e zanzariere",
    icon: "blinds",
    subTags: ["installazione-tende", "riparazione-tende", "zanzariere"],
  },
  // Infissi e serramenti (scelta di Luca del 15/12/2026,
  // docs/changelog/2026-12-15-mestiere-infissi.md): finestre in PVC e
  // alluminio, porte blindate e interne non le fa il falegname. Su ProntoPro
  // circa 5.100 clienti l'anno; su Google "porte blindate" 10.000-100.000.
  {
    slug: "infissi",
    label: "Infissi e serramenti",
    icon: "grid-2x2",
    subTags: ["finestre", "porte-blindate", "tapparelle-e-persiane"],
  },
  // Antennista con antifurto e videosorveglianza (scelta di Luca del
  // 15/12/2026, docs/changelog/2026-12-16-mestiere-antennista.md): prima era un
  // lavoro "fuori servizio" con le richieste in attesa. Impianti elettronici,
  // DM 37/08 lettera b.
  {
    slug: "antennista",
    label: "Antennista",
    icon: "antenna",
    subTags: ["antenne-e-parabole", "antifurto", "videosorveglianza"],
  },
  // Dogsitter e Babysitter al posto di OSS e Badanti (docs/CHANGELOG.md
  // §217, richiesta dell'utente).
  {
    slug: "dogsitter",
    // Anche gatti ed educazione del cane (scelta di Luca del 15/12/2026,
    // docs/changelog/2026-12-17-traslochi-sgomberi-petsitter.md): slug uguale.
    label: "Dogsitter e petsitter",
    icon: "dog",
    subTags: ["passeggiate", "visite-a-domicilio", "pensione-cani", "gatti", "educazione-cane"],
  },
  {
    slug: "babysitter",
    label: "Babysitter",
    icon: "baby",
    subTags: ["serate", "dopo-scuola", "neonati"],
  },
] as const;

export type ProfessionalCategorySlug = (typeof PROFESSIONAL_CATEGORIES)[number]["slug"];

/**
 * Mestiere vicino da suggerire a chi sceglie una categoria (richiesta di
 * Luca, docs/changelog/2026-11-04-avviso-caldaie.md): le richieste sulle
 * caldaie arrivano a "Climatizzazione e caldaie", non all'idraulico, e un
 * termoidraulico che sceglie solo Idraulico non le vedrebbe.
 */
export const CATEGORY_COMPANIONS: Partial<Record<ProfessionalCategorySlug, { suggest: ProfessionalCategorySlug; question: string; reason: string }>> = {
  idraulico: {
    suggest: "climatizzazione",
    question: "Lavori anche su caldaie e riscaldamento?",
    reason: "le richieste sulle caldaie arrivano lì.",
  },
  // Finestre, porte blindate e tapparelle arrivano a Infissi e serramenti
  // (docs/changelog/2026-12-15-mestiere-infissi.md, miglioria 2 scelta da Luca).
  falegname: {
    suggest: "infissi",
    question: "Monti anche finestre, porte o tapparelle?",
    reason: "le richieste su finestre, porte blindate e tapparelle arrivano lì.",
  },
  // Antenne, antifurto e telecamere arrivano all'Antennista
  // (docs/changelog/2026-12-16-mestiere-antennista.md, miglioria 2 scelta da Luca).
  elettricista: {
    suggest: "antennista",
    question: "Installi anche antenne, antifurto o telecamere?",
    reason: "le richieste su antenne, parabole, allarmi e videosorveglianza arrivano lì.",
  },
  fabbro: {
    suggest: "infissi",
    question: "Monti anche porte blindate o finestre?",
    reason: "le richieste per porte blindate nuove e finestre arrivano lì.",
  },
};

/**
 * Mestieri che sul sito sono due categorie insieme, suggeriti sopra la scelta
 * dei mestieri (richiesta di Luca, docs/changelog/2026-11-23-termoidraulico.md):
 * il termoidraulico non trova la sua parola tra le schede e sceglieva solo
 * Idraulico, perdendo le richieste sulle caldaie.
 */
export const COMBINED_TRADES: readonly { question: string; highlight: readonly string[]; categories: readonly ProfessionalCategorySlug[] }[] = [
  // `highlight`: parole in grassetto nella domanda, perché chi fa quel mestiere si riconosca a colpo d'occhio.
  { question: "Fai il termoidraulico o l'impiantista?", highlight: ["termoidraulico", "impiantista"], categories: ["idraulico", "climatizzazione"] },
];

export function isProfessionalCategorySlug(value: string): value is ProfessionalCategorySlug {
  return PROFESSIONAL_CATEGORIES.some((category) => category.slug === value);
}

/**
 * Nome leggibile delle specializzazioni (`subTags`), scelte dal professionista
 * nel profilo e usate dalle pagine per servizio
 * (`/cerca/[categoria]/[citta]/[servizio]`, docs/CHANGELOG.md §296).
 * Stesso slug in più categorie (es. "manutenzione") = stesso nome.
 */
export const SUB_TAG_LABELS: Record<(typeof PROFESSIONAL_CATEGORIES)[number]["subTags"][number], string> = {
  "riparazioni-urgenti": "Riparazioni urgenti",
  "impianti-gas": "Impianti gas",
  "impianti-sanitari": "Impianti sanitari",
  "impianti-civili": "Impianti civili",
  domotica: "Domotica",
  certificazioni: "Certificazioni",
  interni: "Interni",
  esterni: "Esterni",
  decorazioni: "Decorazioni",
  casa: "Casa",
  ufficio: "Uffici",
  "fine-cantiere": "Fine cantiere",
  manutenzione: "Manutenzione",
  potatura: "Potatura",
  progettazione: "Progettazione",
  locali: "Traslochi locali",
  "lunga-distanza": "Lunga distanza",
  "smontaggio-mobili": "Smontaggio mobili",
  sgomberi: "Sgomberi e svuota cantine",
  "apertura-porte": "Apertura porte",
  serrature: "Serrature",
  cancelli: "Cancelli",
  installazione: "Installazione",
  assistenza: "Assistenza",
  ristrutturazioni: "Ristrutturazioni",
  "opere-murarie": "Opere murarie",
  cartongesso: "Cartongesso",
  "mobili-su-misura": "Mobili su misura",
  riparazioni: "Riparazioni",
  "piccole-riparazioni": "Piccole riparazioni",
  "montaggio-mobili": "Montaggio mobili",
  "manutenzione-generale": "Manutenzione generale",
  "lavatrici-e-lavastoviglie": "Lavatrici e lavastoviglie",
  frigoriferi: "Frigoriferi e congelatori",
  "forni-e-piani-cottura": "Forni e piani cottura",
  "installazione-tende": "Installazione tende da sole",
  "riparazione-tende": "Riparazione tende da sole",
  zanzariere: "Zanzariere",
  finestre: "Finestre e porte finestre",
  "porte-blindate": "Porte blindate e porte interne",
  "tapparelle-e-persiane": "Tapparelle e persiane",
  "antenne-e-parabole": "Antenne e parabole",
  antifurto: "Antifurto e allarmi",
  videosorveglianza: "Videosorveglianza",
  parquet: "Parquet e pavimenti in legno",
  "stufe-e-camini": "Camini, canne fumarie e stufe a pellet",
  passeggiate: "Passeggiate",
  "visite-a-domicilio": "Visite a domicilio",
  "pensione-cani": "Pensione per cani",
  gatti: "Gatti e altri animali",
  "educazione-cane": "Educazione del cane",
  serate: "Serate",
  "dopo-scuola": "Dopo scuola",
  neonati: "Neonati",
};

/**
 * Specializzazioni tolte e dove portano ora le loro pagine per servizio
 * (docs/changelog/2026-11-23-termoidraulico.md): "Caldaie" sotto Idraulico
 * prometteva lavori che il sito manda a "Climatizzazione e caldaie" (DM
 * 37/2008); la vecchia /cerca/idraulico/<città>/caldaie va alla pagina di
 * Climatizzazione e caldaie della stessa città.
 */
export const MOVED_SUB_TAGS: Partial<Record<ProfessionalCategorySlug, Record<string, ProfessionalCategorySlug>>> = {
  idraulico: { caldaie: "climatizzazione" },
  // docs/changelog/2026-12-15-mestiere-infissi.md
  falegname: { infissi: "infissi" },
};

/** Nome leggibile di una specializzazione; uno slug sconosciuto (dati vecchi) resta leggibile. */
export function subTagLabel(slug: string): string {
  return (SUB_TAG_LABELS as Record<string, string>)[slug] ?? slug.replace(/-/g, " ");
}

/** Specializzazioni previste per una categoria. */
export function categorySubTags(categorySlug: ProfessionalCategorySlug): readonly string[] {
  return PROFESSIONAL_CATEGORIES.find((category) => category.slug === categorySlug)?.subTags ?? [];
}

/** Tiene solo le specializzazioni delle categorie scelte, senza doppioni. */
export function validSubTags(subTags: string[], categorySlugs: readonly ProfessionalCategorySlug[]): string[] {
  const allowed = new Set(categorySlugs.flatMap((slug) => categorySubTags(slug)));
  return [...new Set(subTags)].filter((tag) => allowed.has(tag));
}

/**
 * Prestazioni più richieste per categoria, suggerite in /dashboard/profilo
 * come scorciatoia per aggiungere una prestazione senza doverne scrivere il
 * nome da zero — il prezzo (range) resta comunque da compilare a mano,
 * queste sono solo il nome. `Record<ProfessionalCategorySlug, ...>` così il
 * compilatore segnala se manca una categoria quando se ne aggiunge una nuova.
 */
export const POPULAR_SERVICES: Record<ProfessionalCategorySlug, string[]> = {
  // Dalla sesta voce in poi: i lavori più chiesti nelle 769 frasi dei clienti
  // (docs/CHANGELOG.md §392), così il nome scelto dal professionista è quello
  // che i clienti cercano e i prezzi della stessa prestazione si sommano.
  idraulico: [
    "Riparazione perdita d'acqua",
    "Sostituzione rubinetteria",
    "Sturatura scarichi",
    "Installazione scaldabagno",
    "Installazione caldaia",
    "Riparazione cassetta WC",
    "Sostituzione sifone",
    "Sostituzione box doccia",
    "Ricerca perdite e infiltrazioni",
    "Installazione lavatrice e lavastoviglie",
    "Trasformazione vasca in doccia",
    "Riparazione scaldabagno elettrico",
  ],
  elettricista: [
    "Impianto elettrico civile",
    "Installazione punti luce",
    "Sostituzione quadro elettrico",
    "Installazione videocitofono",
    "Riparazione citofono e videocitofono",
    "Certificazione impianto",
    "Ricerca guasti (salvavita che scatta)",
    "Sostituzione prese e interruttori",
    "Automazione cancelli",
    "Motorizzazione tapparelle",
    "Riparazione elettrodomestici",
    "Installazione impianto fotovoltaico",
    "Batteria di accumulo",
    "Installazione wallbox",
  ],
  imbianchino: [
    "Tinteggiatura interni",
    "Tinteggiatura esterni",
    "Rasatura pareti",
    "Decorazioni pareti",
    "Verniciatura infissi",
    "Trattamento antimuffa",
    "Tinteggiatura soffitti",
    "Stuccatura crepe",
  ],
  pulizie: [
    "Pulizie di casa",
    "Pulizie di ufficio",
    "Pulizie di fine cantiere",
    "Pulizie post-trasloco",
    "Sanificazione ambienti",
    "Pulizie settimanali",
    "Pulizia vetri",
    "Pulizia profonda di cucina e bagno",
    "Pulizia divani, tappeti e materassi",
    "Stiratura",
    "Pulizie condominiali",
  ],
  giardiniere: [
    "Manutenzione giardino",
    "Potatura siepi",
    "Taglio erba",
    "Progettazione giardino",
    "Rimozione alberi",
    "Impianto di irrigazione",
    "Rimozione ceppi",
    "Semina e rifacimento prato",
    "Potatura alberi",
    "Manutenzione piscine",
  ],
  traslochi: [
    "Trasloco locale",
    "Trasloco lunga distanza",
    "Smontaggio e montaggio mobili",
    "Imballaggio oggetti",
    "Carico e scarico, senza trasporto",
    "Trasporto con montacarichi",
    "Trasporto singoli mobili",
    "Sgombero cantine e appartamenti",
    "Piccoli traslochi",
    "Smaltimento ingombranti",
  ],
  fabbro: [
    "Apertura porte bloccate",
    "Sostituzione serratura",
    "Installazione cancelli",
    "Riparazione grate",
    "Duplicazione chiavi",
    "Sostituzione cilindro europeo",
    "Riparazione porte blindate",
    "Riparazione persiane in ferro",
  ],
  climatizzazione: [
    "Installazione condizionatore",
    "Manutenzione caldaia",
    "Ricarica gas condizionatore",
    "Pulizia filtri condizionatore",
    "Riparazione condizionatore",
    "Riparazione caldaia",
    "Riparazione scaldabagno",
    "Controllo fumi caldaia",
    "Sostituzione termostato",
    "Installazione caldaia",
    "Installazione pompa di calore",
    "Manutenzione stufa a pellet",
    "Pulizia canna fumaria e camino",
  ],
  muratore: [
    "Ristrutturazione bagno",
    "Ristrutturazione cucina",
    "Realizzazione cartongesso",
    "Demolizioni",
    "Rifacimento pavimenti",
    "Impermeabilizzazione terrazzi e balconi",
    "Risanamento umidità e infiltrazioni",
    "Posa piastrelle",
    "Rifacimento fughe",
    "Riparazione crepe nei muri",
    "Trasformazione vasca in doccia",
    "Rifacimento tetto",
    "Pulizia e riparazione grondaie",
    "Cappotto termico",
  ],
  falegname: [
    "Mobili su misura",
    "Riparazione mobili",
    "Sostituzione infissi in legno",
    "Montaggio mobili",
    "Restauro mobili",
    "Riparazione porte in legno",
    "Riparazione finestre e persiane in legno",
    "Posa e riparazione parquet",
    "Levigatura e lamatura parquet",
    "Posa pavimento laminato",
    "Pergolati in legno",
  ],
  tuttofare: [
    "Piccole riparazioni domestiche",
    "Montaggio mobili",
    "Manutenzione generale casa",
    // Niente "piccoli lavori idraulici/elettrici": per il DM 37/2008 i lavori
    // sugli impianti spettano agli installatori abilitati (§388, decisione di Luca).
    "Montaggio tende e bastoni",
    "Sigillatura con silicone (bagno e cucina)",
    "Montaggio zanzariere",
    "Riparazione tapparelle",
    "Fissaggio a muro (mensole, quadri, TV)",
    "Riparazione elettrodomestici",
    "Montaggio cucine",
  ],
  elettrodomestici: [
    "Riparazione lavatrice",
    "Riparazione lavastoviglie",
    "Riparazione frigorifero",
    "Riparazione forno",
    "Riparazione asciugatrice",
    "Riparazione piano cottura a induzione",
    "Riparazione microonde",
    "Riparazione cappa aspirante",
    "Riparazione TV",
  ],
  infissi: [
    "Sostituzione finestre e infissi",
    "Installazione porta blindata",
    "Installazione porte interne",
    "Riparazione infissi in PVC e alluminio",
    "Regolazione finestre e porte finestre",
    "Sostituzione vetri e vetrocamera",
    "Sostituzione tapparelle",
    "Installazione persiane e scuri",
    "Sostituzione guarnizioni degli infissi",
  ],
  antennista: [
    "Installazione antenna TV",
    "Puntamento e riparazione antenna",
    "Installazione parabola satellitare",
    "Impianto TV centralizzato condominiale",
    "Installazione presa TV",
    "Installazione impianto antifurto",
    "Manutenzione impianto antifurto",
    "Installazione telecamere di videosorveglianza",
  ],
  "tende-da-sole": [
    "Installazione tende da sole",
    "Riparazione tende da sole",
    "Sostituzione telo tenda da sole",
    "Installazione pergotenda",
    "Installazione zanzariere",
    "Riparazione zanzariere",
    "Tende da sole su misura",
  ],
  dogsitter: [
    "Passeggiata con il cane",
    "Visita a domicilio",
    "Pensione per cani",
    "Accudimento durante le vacanze",
    "Accompagnamento dal veterinario",
    "Dogsitter durante l'orario di lavoro",
    "Visita ai gatti",
    "Educazione del cane",
  ],
  babysitter: [
    "Babysitting serale",
    "Uscita da scuola e compiti",
    "Accudimento neonati",
    "Babysitting nel weekend",
    "Babysitting durante eventi",
    "Babysitting al mattino prima della scuola",
  ],
};

/**
 * Testo di esempio (placeholder) del campo "Descrivi il lavoro" nella
 * richiesta guidata (`/preventivo`), specifico per categoria — richiesta
 * esplicita dell'utente: prima era un unico esempio fisso (a tema
 * idraulico) indipendente dalla categoria scelta. `Record<ProfessionalCategorySlug, ...>`
 * stesso principio già in uso per `POPULAR_SERVICES` sopra. Usato solo
 * quando una categoria è già selezionata: prima di quel momento il
 * chiamante mostra un placeholder generico, mai un esempio inventato per
 * una categoria non ancora scelta.
 */
export const CATEGORY_DESCRIPTION_EXAMPLES: Record<ProfessionalCategorySlug, string> = {
  idraulico:
    "Es. Perdita d'acqua sotto il lavandino della cucina: si forma una pozzanghera ogni volta che apro il rubinetto, penso sia il sifone da sostituire. Nessuna urgenza immediata, ma vorrei sistemarlo nei prossimi giorni.",
  elettricista:
    "Es. Il differenziale scatta ogni volta che accendo forno e lavatrice insieme, l'impianto ha più di 20 anni e non è mai stato revisionato. Vorrei anche un preventivo per aggiungere qualche presa in soggiorno.",
  imbianchino:
    "Es. Tinteggiatura di due camere da letto (circa 30 mq totali), le pareti hanno alcune crepe da stuccare prima di dipingere. Colore chiaro, vorrei iniziare entro il mese.",
  pulizie:
    "Es. Pulizie di fine cantiere in un appartamento di 80 mq appena ristrutturato: polvere ovunque, vetri e pavimenti da sgrassare prima di trasferirci. Serve qualcuno entro la settimana.",
  giardiniere:
    "Es. Siepe di circa 15 metri da potare e prato di 200 mq da tagliare, non viene curato da qualche mese. Vorrei anche un consiglio su come sistemare un'aiuola secca vicino all'ingresso.",
  traslochi:
    "Es. Trasloco da un bilocale al terzo piano senza ascensore a una casa al piano terra a 20 km di distanza, circa 40 scatoloni più un divano e un armadio da smontare. Data prevista tra due settimane.",
  fabbro:
    "Es. La serratura della porta di casa gira a vuoto e non riesco più ad aprire dall'interno, penso vada sostituita insieme al cilindro. Vorrei anche un preventivo per una seconda mandata di sicurezza.",
  climatizzazione:
    "Es. Climatizzatore in camera da letto che non raffredda più come prima, penso serva la ricarica del gas o una pulizia dei filtri. Impianto installato circa 6 anni fa, mai fatto manutenzione.",
  muratore:
    "Es. Ristrutturazione del bagno: sostituzione di sanitari e piastrelle, spostamento del lavandino di circa un metro. Circa 6 mq, vorrei un preventivo comprensivo di smaltimento macerie.",
  falegname:
    "Es. Armadio su misura per una camera mansardata con soffitto inclinato, larghezza circa 2,5 metri. Vorrei anche sistemare un cassetto rotto di un altro mobile mentre siete qui.",
  tuttofare:
    "Es. Montaggio di un armadio e di una libreria appena acquistati, più il fissaggio di due mensole in bagno. Piccoli lavori da completare in una mattina.",
  elettrodomestici:
    "Es. La lavatrice non scarica l'acqua e sul display compare l'errore E21: è una Candy di circa 6 anni. Vorrei sapere se conviene ripararla e quanto costa.",
  infissi:
    "Es. Vorrei sostituire quattro finestre in legno ormai rovinate con infissi in PVC con doppio vetro, più la porta finestra del balcone. Mi serve un preventivo con la posa e lo smaltimento delle vecchie.",
  antennista:
    "Es. Da qualche giorno la TV non prende più diversi canali e il segnale va e viene: l'antenna sul tetto è vecchia e forse si è spostata con il vento. Vorrei farla controllare e puntare.",
  "tende-da-sole":
    "Es. Vorrei una tenda da sole a bracci per il balcone, circa 3 metri di larghezza, con il telo chiaro. Vorrei anche le zanzariere su due finestre della stessa stanza.",
  dogsitter:
    "Es. Cerco qualcuno che porti fuori il mio cane, un labrador di 4 anni, due volte al giorno dal lunedì al venerdì mentre sono al lavoro. È socievole e abituato al guinzaglio.",
  babysitter:
    "Es. Cerco una babysitter per due bambini di 4 e 7 anni, due sere a settimana dalle 19 alle 23: cena, gioco e messa a letto. Preferibile un'esperienza con bambini piccoli.",
};

/**
 * Mestieri in cui il lavoro ha quasi sempre dei pezzi o del materiale
 * (rubinetto, vernice, serratura, ricambio): sotto "Descrivi il lavoro" il
 * cliente legge un suggerimento a scrivere se li ha già, perché cambia il
 * preventivo. Solo un suggerimento, nessun campo nuovo (scelta di Luca del
 * 17/12/2026 dal confronto con i moduli degli altri siti,
 * docs/changelog/2026-12-17-cosa-ti-serve-e-altre-scelte.md). Fuori: pulizie,
 * giardiniere, traslochi, dogsitter e babysitter, dove non ci sono pezzi da
 * comprare.
 */
export const MATERIAL_HINT_CATEGORY_SLUGS: readonly ProfessionalCategorySlug[] = [
  "idraulico",
  "elettricista",
  "imbianchino",
  "fabbro",
  "climatizzazione",
  "muratore",
  "falegname",
  "tuttofare",
  "elettrodomestici",
  "infissi",
  "antennista",
  "tende-da-sole",
];

export const MATERIAL_HINT = "Se il materiale ce l'hai già, scrivilo qui.";

/**
 * Quanti mestieri sono scelti nella richiesta. Prima "1 di 3": i lettori della
 * prova alla cieca del 18/12/2026 lo leggevano come un passo o una foto
 * (docs/changelog/2026-12-18-quattro-dubbi-dei-lettori.md).
 */
export function chosenTradesText(count: number, max: number): string {
  if (count <= 0) return `Scegli fino a ${max}`;
  return `${count} ${count === 1 ? "mestiere scelto" : "mestieri scelti"}, massimo ${max}`;
}

/**
 * Il suggerimento si vede con almeno un mestiere "con pezzi" tra quelli
 * scelti, e sparisce quando il cliente ne ha già parlato nella descrizione.
 * Solo dopo che ha cominciato a scrivere: a campo vuoto, con il mestiere
 * arrivato dal link, una babysitter e una dogsitter lo leggevano come una
 * frase per tutti (prova alla cieca del 18/12/2026,
 * docs/changelog/2026-12-18-quattro-dubbi-dei-lettori.md).
 */
export function showsMaterialHint(categorySlugs: readonly string[], description: string): boolean {
  if (description.trim().length < 4) return false;
  if (!categorySlugs.some((slug) => (MATERIAL_HINT_CATEGORY_SLUGS as readonly string[]).includes(slug))) return false;
  return !/material|ce l['’ ]?ho gi[aà]|l['’ ]?ho gi[aà] (comprat|pres|acquistat)|gi[aà] (comprat|acquistat)|da comprare/i.test(description);
}

/**
 * Variante per la richiesta urgente (`/urgente`, `isUrgent: true`), stesso
 * principio di `CATEGORY_DESCRIPTION_EXAMPLES` ma con esempi che riflettono
 * un'emergenza reale della categoria invece di un lavoro programmabile.
 */
export const CATEGORY_URGENT_DESCRIPTION_EXAMPLES: Record<ProfessionalCategorySlug, string> = {
  idraulico:
    "Es. Tubo rotto sotto il lavello della cucina, l'acqua continua a uscire nonostante abbia chiuso il rubinetto generale: rischio di allagare anche il vicino di sotto, serve qualcuno subito.",
  elettricista:
    "Es. Metà casa è rimasta senza corrente dopo un blackout localizzato e sento un leggero odore di bruciato vicino al contatore: per sicurezza serve qualcuno subito.",
  imbianchino:
    "Es. Infiltrazione d'acqua dal soffitto ha lasciato una macchia scura che si sta allargando, temo si formi muffa: vorrei qualcuno a breve per trattarla e ridipingere prima che peggiori.",
  pulizie:
    "Es. Una perdita ha allagato parte del salotto, serve un'asciugatura e sanificazione urgente prima che si formi muffa sul pavimento.",
  giardiniere:
    "Es. Un albero del giardino è caduto durante il temporale di stanotte e blocca l'accesso al garage, serve rimozione urgente prima di domani mattina.",
  traslochi:
    "Es. Devo lasciare l'appartamento entro domani per un problema con il proprietario e non ho ancora imballato nulla: cerco un trasloco lampo, anche solo per salvare i mobili principali.",
  fabbro:
    "Es. Sono rimasto chiuso fuori casa, la porta blindata si è chiusa da sola e le chiavi sono rimaste dentro: serve qualcuno subito per l'apertura.",
  climatizzazione:
    "Es. La caldaia si è spenta e non riparte, in casa ci sono bambini piccoli e fa freddo: serve qualcuno subito per riaccenderla o capire il guasto.",
  muratore:
    "Es. Una crepa nel muro del garage si è allargata visibilmente dopo un piccolo smottamento del terreno: vorrei un sopralluogo urgente per capire se è pericolosa.",
  falegname:
    "Es. La porta d'ingresso si è scardinata dai cardini e non chiude più, la casa resta di fatto senza protezione: serve una riparazione urgente.",
  tuttofare:
    "Es. Una tapparella è rimasta bloccata a metà e non riesco a chiuderla né alzarla, è previsto forte vento nelle prossime ore: serve qualcuno a breve.",
  elettrodomestici:
    "Es. Il frigorifero si è spento stanotte e non raffredda più, dentro c'è la spesa della settimana: serve un tecnico oggi per capire se si può riparare.",
  infissi:
    "Es. La porta blindata non si chiude più bene dopo il temporale e la finestra della camera è uscita dal binario: la casa non resta chiusa e vorrei qualcuno entro domani.",
  antennista:
    "Es. L'antifurto suona da solo da stanotte e non riesco a spegnerlo dal tastierino, i vicini si lamentano: serve qualcuno oggi per capire il guasto.",
  "tende-da-sole":
    "Es. Il vento ha strappato il telo della tenda da sole e un braccio è piegato, la tenda resta mezza aperta e non si chiude: serve qualcuno prima del prossimo temporale.",
  dogsitter:
    "Es. Devo partire stasera per un'emergenza familiare e non so a chi lasciare il mio cane: cerco qualcuno che lo tenga o passi da casa per i prossimi 3 giorni.",
  babysitter:
    "Es. Mi hanno chiamato per un turno di lavoro imprevisto stasera e non ho nessuno per mia figlia di 5 anni: cerco una babysitter dalle 18 a mezzanotte.",
};

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(new RegExp("[\\u0300-\\u036f]", "g"), "")
    .trim();
}

/** Trova la categoria più vicina a un testo libero digitato nella search bar. */
export function findCategoryByQuery(query: string) {
  const normalizedQuery = normalize(query);
  if (!normalizedQuery) return undefined;

  const exact = PROFESSIONAL_CATEGORIES.find((category) => {
    if (normalize(category.slug).includes(normalizedQuery)) return true;
    if (normalize(category.label).includes(normalizedQuery)) return true;
    return category.subTags.some((tag) => normalize(tag).includes(normalizedQuery));
  });
  if (exact) return exact;
  // Plurali e desinenze ("idraulici", "elettricisti", "muratori"): la pagina
  // del mestiere, non quella del problema (richiesta di Luca,
  // docs/changelog/2026-11-04-nomi-dei-mestieri.md). Solo sul nome del
  // mestiere, mai sulle specializzazioni: "porta" non è "apertura porte".
  const stem = nameSearchWords(normalizedQuery).join(" ");
  if (stem === normalizedQuery || stem.length < 5) return undefined;
  return PROFESSIONAL_CATEGORIES.find((category) => normalize(category.slug).includes(stem) || normalize(category.label).includes(stem));
}
