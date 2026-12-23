import type { ProfessionalCategorySlug } from "./categories";
import type { CompletedJobsByTrade } from "./completedJobsByTrade";
import { DEFAULT_ENGAGEMENT_RADIUS_KM } from "./limits";
import type { ProfessionalKind, ProfessionalTraderStatus } from "./fiscalCompleteness";

export type PlaceholderProfessional = {
  businessName: string;
  categorySlug: ProfessionalCategorySlug;
  categoryLabel: string;
  city: string;
  rating: number;
  verified: boolean;
};

/**
 * Profili di esempio, usati nella home e nell'autocomplete di ricerca finché
 * la piattaforma non ha professionisti reali (CLAUDE.md §9). Da sostituire
 * con una vera ricerca su `apps/api` quando esisteranno profili reali.
 */
/** Prestazione offerta dal professionista, con range di prezzo facoltativo (in centesimi). */
export type ProfessionalServiceItem = {
  id: string;
  name: string;
  priceMinEurCents: number | null;
  priceMaxEurCents: number | null;
  priceUnit: ServicePriceUnit;
  /** Mestiere della prestazione; null per quelle salvate prima del 05/11/2026. */
  categorySlug?: string | null;
};

/**
 * A cosa si riferisce il prezzo di una prestazione (docs/CHANGELOG.md §398,
 * richiesta di Luca dopo il test di compito: "10 €" per una tinteggiatura
 * può essere al m² o a lavoro). Stessi valori dell'enum Prisma.
 */
export const SERVICE_PRICE_UNITS = ["JOB", "HOUR", "DAY", "SQUARE_METER"] as const;
export type ServicePriceUnit = (typeof SERVICE_PRICE_UNITS)[number];

export const SERVICE_PRICE_UNIT_LABEL: Record<ServicePriceUnit, string> = {
  JOB: "a lavoro",
  HOUR: "all'ora",
  DAY: "al giorno",
  SQUARE_METER: "al m²",
};

/**
 * Unità da mostrare accanto a un prezzo: nessuna per "a lavoro", che è il
 * modo normale di leggere un prezzo (richiesta di Luca,
 * docs/changelog/2026-11-04-prezzi-e-foto-profilo.md); compare solo quando è
 * diversa (all'ora, al giorno, al m²). L'etichetta completa resta in
 * SERVICE_PRICE_UNIT_LABEL per la scelta in dashboard.
 */
export function shownServicePriceUnit(unit: ServicePriceUnit): string | undefined {
  return unit === "JOB" ? undefined : SERVICE_PRICE_UNIT_LABEL[unit];
}

/** Prezzo con l'unità se diversa da "a lavoro" ("8–15 € al m²"); senza prezzo "Su richiesta", senza unità. */
export function formatServicePrice(priceMinEurCents: number | null, priceMaxEurCents: number | null, unit: ServicePriceUnit): string {
  const range = formatServicePriceRange(priceMinEurCents, priceMaxEurCents);
  const shown = priceMinEurCents === null && priceMaxEurCents === null ? undefined : shownServicePriceUnit(unit);
  return shown ? `${range}\u00A0${shown}` : range;
}

/**
 * Formatta il prezzo di una prestazione all'italiana (docs/CHANGELOG.md
 * §231): range ("50–90 €") se sono impostati sia il minimo che il massimo
 * (e sono diversi), prezzo singolo ("12,50 €") se è impostato solo uno dei
 * due, "Su richiesta" se nessuno dei due lo è. Virgola per i decimali,
 * niente ",00" sugli importi tondi, spazio indivisibile prima di "€" così
 * il simbolo non va mai a capo da solo.
 */
export function formatServicePriceRange(priceMinEurCents: number | null, priceMaxEurCents: number | null): string {
  const amount = (cents: number) => formatEurAmount(cents, cents % 100 !== 0);
  if (priceMinEurCents !== null && priceMaxEurCents !== null && priceMaxEurCents > priceMinEurCents) {
    return `${amount(priceMinEurCents)}–${amount(priceMaxEurCents)}\u00A0€`;
  }
  const single = priceMinEurCents ?? priceMaxEurCents;
  return single !== null ? `${amount(single)}\u00A0€` : "Su richiesta";
}

/**
 * Cifra in euro all'italiana, senza simbolo: punto per le migliaia, virgola
 * per i decimali ("1.234,50"); con `withCents` falso solo la parte intera.
 */
function formatEurAmount(cents: number, withCents: boolean): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(Math.round(cents));
  const euros = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return withCents ? `${sign}${euros},${(abs % 100).toString().padStart(2, "0")}` : `${sign}${euros}`;
}

/**
 * Importo esatto di un pagamento all'italiana, sempre con i centesimi:
 * "1.234,50 €" (docs/CHANGELOG.md §231). Spazio indivisibile prima di "€".
 * Solo per somme davvero pagate o da pagare (importo finale, pagamenti,
 * DAC7, finanza): per prezzi, preventivi e abbonamenti si usa `formatEur`.
 */
export function formatEurCents(cents: number): string {
  return `${formatEurAmount(cents, true)}\u00A0€`;
}

/**
 * Prezzo "parlato" (docs/CHANGELOG.md §349, regola unica dei numeri del
 * sito): importo tondo senza decimali ("180 €"), decimali solo se esistono
 * ("12,50 €"). Per una forbice vedi `formatEurRange`.
 */
export function formatEur(cents: number): string {
  return `${formatEurAmount(cents, Math.round(cents) % 100 !== 0)}\u00A0€`;
}

/**
 * Forbice di prezzo "250–280 €" (un solo simbolo, trattino corto senza
 * spazi): se minimo e massimo coincidono, o manca uno dei due, un solo
 * importo; senza nessuno dei due, "Su richiesta". Stessa regola di
 * `formatServicePriceRange`, di cui è il nome generico (§349).
 */
export function formatEurRange(minEurCents: number | null, maxEurCents: number | null): string {
  return formatServicePriceRange(minEurCents, maxEurCents);
}

/**
 * Riassunto dei preventivi con un prezzo ricevuti per la stessa richiesta
 * (§349, al posto della media "96,25 €" che nessuno aveva proposto): quanti
 * sono e la forbice dal totale più basso al più alto. `null` con meno di due
 * preventivi con prezzo (con uno solo il riassunto non aggiunge niente).
 */
export function quotesPriceSpan(
  quotesItems: { priceMinEurCents: number | null; priceMaxEurCents: number | null }[][],
): { count: number; minEurCents: number; maxEurCents: number } | null {
  const priced = quotesItems.map((items) => quotePriceTotals(items)).filter((totals) => totals.totalMinEurCents > 0 || totals.totalMaxEurCents > 0);
  if (priced.length < 2) return null;
  return {
    count: priced.length,
    minEurCents: Math.min(...priced.map((totals) => totals.totalMinEurCents)),
    maxEurCents: Math.max(...priced.map((totals) => totals.totalMaxEurCents)),
  };
}

/**
 * Somma minimi e massimi delle voci di un preventivo — richiesta esplicita
 * dell'utente: "alla fine delle varie voci... inserisci 'prezzo' con il
 * totale dei minimi in un riquadro e il totale dei massimi nell'altro". Una
 * voce "Su richiesta" (né minimo né massimo indicato) non contribuisce a
 * nessuno dei due totali: non è una spesa a 0€, è un prezzo non ancora
 * indicato. Una voce con un solo estremo indicato conta quel valore su
 * entrambi i totali (lo stesso principio già seguito da
 * `formatServicePriceRange` per un prezzo singolo).
 */
export function quotePriceTotals(
  items: { priceMinEurCents: number | null; priceMaxEurCents: number | null }[],
): { totalMinEurCents: number; totalMaxEurCents: number } {
  let totalMinEurCents = 0;
  let totalMaxEurCents = 0;
  for (const item of items) {
    totalMinEurCents += item.priceMinEurCents ?? item.priceMaxEurCents ?? 0;
    totalMaxEurCents += item.priceMaxEurCents ?? item.priceMinEurCents ?? 0;
  }
  return { totalMinEurCents, totalMaxEurCents };
}

/**
 * Prezzo totale medio tra più preventivi ricevuti per la stessa richiesta
 * guidata — richiesta esplicita dell'utente, solo per una richiesta
 * "generica" (non diretta a un singolo professionista) con almeno 1
 * risposta. Media del punto medio (min+max)/2 di ciascun preventivo; un
 * preventivo senza alcun prezzo indicato (tutte le voci "Su richiesta") non
 * entra nella media — `null` se nessun preventivo ha un prezzo indicato.
 */
export function averageQuoteTotalEurCents(
  quotesItems: { priceMinEurCents: number | null; priceMaxEurCents: number | null }[][],
): number | null {
  const midpoints = quotesItems
    .map((items) => quotePriceTotals(items))
    .filter((totals) => totals.totalMinEurCents > 0 || totals.totalMaxEurCents > 0)
    .map((totals) => (totals.totalMinEurCents + totals.totalMaxEurCents) / 2);
  if (midpoints.length === 0) return null;
  return Math.round(midpoints.reduce((sum, value) => sum + value, 0) / midpoints.length);
}

/**
 * Costruisce un link `wa.me` da un numero di telefono già raccolto
 * (nessuna API WhatsApp Business, nessuna nuova integrazione — richiesta
 * esplicita dell'utente di poter chiamare su WhatsApp riusando lo stesso
 * numero già mostrato come link `tel:`). `wa.me` richiede solo cifre più
 * prefisso internazionale, senza `+`/spazi/trattini: un numero italiano
 * salvato come "+39 333 1234567" o "333 1234567" diventa entrambi
 * "393331234567" — se il numero non ha già un prefisso internazionale
 * (non inizia con "00"/"+"), si assume "39" (Italia, unico mercato di
 * lancio, CLAUDE.md §7). Ritorna `null` se il numero, ripulito, è vuoto.
 */
export function buildWhatsAppLink(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const trimmed = phone.trim();
  const hasExplicitCountryCode = trimmed.startsWith("+") || trimmed.startsWith("00");
  const digits = trimmed.replace(/\D/g, "").replace(/^0+/, hasExplicitCountryCode ? "" : "");
  if (!digits) return null;
  const withCountryCode = hasExplicitCountryCode || digits.startsWith("39") ? digits : `39${digits}`;
  return `https://wa.me/${withCountryCode}`;
}

/**
 * Compone in un'unica riga leggibile l'indirizzo strutturato raccolto nella
 * schermata di accettazione preventivo (street/houseNumber/addressExtra/
 * postalCode/city/province su ProfessionalBooking) — riusata sia da
 * AcceptedJobCard che da BookingDetailPanel invece di duplicare la logica
 * di composizione in entrambi i punti. Ritorna `null` se i campi
 * strutturati non sono presenti (prenotazione diretta da agenda pubblica o
 * creata prima di questa funzionalità).
 */
export function formatBookingAddress(booking: {
  street: string | null;
  houseNumber: string | null;
  addressExtra: string | null;
  postalCode: string | null;
  city: string | null;
  province: string | null;
}): string | null {
  if (!booking.street || !booking.houseNumber || !booking.postalCode || !booking.city || !booking.province) {
    return null;
  }
  const line1 = `${booking.street} ${booking.houseNumber}${booking.addressExtra ? `, ${booking.addressExtra}` : ""}`;
  const line2 = `${booking.postalCode} ${booking.city} (${booking.province})`;
  return `${line1} — ${line2}`;
}

/**
 * Un orario configurato in un giorno della mini-agenda, con disponibilità
 * indipendente per modalità (richiesta esplicita dell'utente: tab "A
 * domicilio"/"Online" sopra "Prossima disponibilità", ognuna mostra solo
 * gli orari con quella modalità offerta e la relativa capienza residua).
 * `allowsHome`/`allowsOnline` = il professionista offre quel tipo su
 * questa fascia; `homeAvailable`/`onlineAvailable` = offerto E con
 * capienza ancora residua per quel tipo (sempre `false` se il tipo non è
 * offerto). La UI filtra/mostra in base al tab attivo.
 */
export type ProfessionalAvailabilityPreviewSlot = {
  time: string;
  /** Fine della fascia (es. "10:00"): mostrata insieme a `time` come intervallo completo, non solo l'inizio. */
  endTime: string;
  allowsHome: boolean;
  allowsOnline: boolean;
  homeAvailable: boolean;
  onlineAvailable: boolean;
};

/**
 * Anteprima "agenda" mostrata nella card di ricerca (richiesta esplicita
 * dell'utente, riferimento miodottore.it: colonne Oggi/Domani/... con una
 * riga per ogni orario configurato, "-" dove il professionista non ha
 * nulla, orario barrato dove la capienza è già esaurita). Ogni fascia
 * configurata dal professionista, a prescindere dalla capienza (1 o più) —
 * "devono comparire da subito gli orari disponibili a prescindere se il
 * professionista ha impostato la capienza per quella fascia 1 o più di 1".
 * Calcolata lato server in un'unica query batch per l'intera pagina di
 * risultati (mai una query per professionista, vedi ProfessionalsService.search).
 * Solo i giorni con almeno una fascia (al completo comprese) nei
 * PUBLIC_AGENDA_DAYS giorni da `availabilityFrom`: la card ricostruisce da
 * sola le colonne vuote e le etichette (Oggi/Domani/"Lun", "7 Ago"), così
 * la risposta della ricerca resta leggera anche con due mesi di agenda
 * (docs/CHANGELOG.md §206). La UI pagina in finestre da 4 colonne con le
 * frecce, senza richieste di rete aggiuntive.
 */
export type ProfessionalAvailabilityPreviewDay = {
  /** Data ISO (yyyy-mm-dd). */
  date: string;
  /** Ogni orario configurato quel giorno, ordinato. */
  times: ProfessionalAvailabilityPreviewSlot[];
};

/** "Nuovi profili" della home: GET /professionals/newest (docs/changelog/2026-11-16-traffico-elevato.md). */
export type ProfessionalNewestResult = Pick<
  ProfessionalSearchResult,
  "id" | "businessName" | "categorySlug" | "categoryLabel" | "city" | "createdAt" | "imageUrl" | "rating" | "verified"
> & {
  /**
   * Copertina scelta dal professionista, in alto nella scheda di "Appena
   * arrivati" al posto del colore del mestiere (richiesta di Luca del
   * 20/12/2026, docs/changelog/2026-12-20-copertina-appena-arrivati.md).
   * Solo qui: le schede dei risultati di ricerca restano senza (PR #363).
   * Facoltativi: un'API non ancora aggiornata non li manda.
   */
  coverImageUrl?: string | null;
  coverPreset?: string | null;
};

/** Elenco leggero per la sitemap: GET /professionals/directory. */
export type ProfessionalDirectoryEntry = Pick<ProfessionalSearchResult, "id" | "businessName" | "city" | "categories" | "subTags"> & {
  updatedAt: string;
};

/** Risultato reale restituito da GET /professionals/search su apps/api. */
export type ProfessionalSearchResult = {
  id: string;
  businessName: string;
  categorySlug: ProfessionalCategorySlug;
  categoryLabel: string;
  /**
   * Tutte le categorie del professionista, da 1 a 3 (docs/CHANGELOG.md §217).
   * In una ricerca per categoria `categorySlug`/`categoryLabel` sono quella
   * cercata, qui la principale resta la prima.
   */
  categories: { slug: ProfessionalCategorySlug; label: string }[];
  city: string;
  /** Quartiere o frazione della posizione pubblica, se Google lo conosce (docs/changelog/2026-12-20-quartiere-sulle-schede.md). */
  cityArea?: string;
  verified: boolean;
  /** Identità verificata da Stripe (KYC/KYB), badge distinto da `verified` (docs/CHANGELOG.md §241). */
  stripeVerified: boolean;
  /** Come si è iscritto: privato, con partita IVA o azienda (badge, docs/CHANGELOG.md §338); null se non ancora indicato. */
  professionalKind: ProfessionalKind | null;
  rating: number | null;
  reviewCount: number;
  boosted: boolean;
  remoteAvailable: boolean;
  /**
   * Posizione approssimata a circa 1 km (`publicPosition`): l'indirizzo
   * preciso non esce dalle risposte pubbliche
   * (docs/changelog/2026-11-25-correzioni-test-sicurezza.md), tranne per una
   * sede aperta al pubblico scelta dal professionista.
   */
  latitude: number;
  longitude: number;
  /**
   * Indirizzo della sede aperta al pubblico, solo se il professionista l'ha
   * scelto (`publicOffice`); altrimenti null e la posizione resta arrotondata.
   */
  publicOfficeAddress?: string | null;
  imageUrl: string | null;
  services: ProfessionalServiceItem[];
  subTags: string[];
  /** Lingue parlate (richiesta esplicita dell'utente, filtro "Lingua parlata" nel pannello filtri di ricerca) — sempre almeno una in pratica ("Italiano" precompilato), ma tecnicamente può essere vuota se il professionista le rimuove tutte. */
  spokenLanguages: string[];
  /** Assicurazione RC professionale dichiarata dal professionista (non verificata): badge nella card e filtro di ricerca, docs/CHANGELOG.md §157. */
  hasLiabilityInsurance: boolean;
  /**
   * Tutti i giorni dell'agenda pubblica (PUBLIC_AGENDA_DAYS), anche quelli al
   * completo: la card cerca qui il primo orario libero. Vuota se il
   * professionista non ha alcuna fascia configurata in quel periodo.
   */
  availabilityPreview: ProfessionalAvailabilityPreviewDay[];
  /** Primo giorno dell'agenda (oggi, AAAA-MM-GG in UTC): la colonna "Oggi" della card. */
  availabilityFrom: string;
  /**
   * Ultimo giorno che `availabilityPreview` contiene per intero
   * (packages/shared/src/searchAgenda.ts): dopo ci sono solo i primi giorni
   * liberi, e la scheda chiede l'agenda completa quando si sfoglia oltre.
   * Assente = agenda completa.
   */
  availabilityCompleteUntil?: string;
  /**
   * Data di creazione del profilo — usata dalla vetrina "Sulla piattaforma"
   * in homepage per ordinare per più recenti e mostrare un badge "Nuovo"
   * (richiesta esplicita dell'utente, carosello in stile miodottore.it),
   * non incide sul ranking di ricerca vero e proprio (boost→rating→
   * recensioni, invariato).
   */
  createdAt: string;
  /**
   * Ultima modifica visibile del profilo (dati del profilo, prestazione
   * aggiunta, recensione nuova): `lastModified` della sitemap (collaudo 08/11
   * E8-10). Solo nei risultati di ricerca.
   */
  updatedAt?: string;
  /**
   * "Ha completato N interventi questo mese" (richiesta esplicita
   * dell'utente): conteggio reale di `Booking` con stato `COMPLETED`
   * aggiornate nel mese di calendario corrente — mostrato sia sulla card
   * di ricerca sia sul profilo pubblico (`ProfessionalDetail` eredita
   * questo campo).
   */
  completedThisMonth: number;
  /**
   * Vero per i primi 30 giorni dalla creazione del profilo (richiesta
   * esplicita dell'utente — "Verbale Cognitivo" F3.1: un profilo appena
   * creato appare "vuoto" invece che "nuovo"), mostrato come badge "Nuovo
   * profilo" — resta visibile per tutta la finestra a prescindere da
   * quanto il professionista ha già compilato nel frattempo (chiarimento
   * esplicito dell'utente: non sparisce al primo campo riempito).
   * Calcolato server-side (ProfessionalsService.computeIsNewProfile).
   */
  isNewProfile: boolean;
  /**
   * Distanza in linea d'aria (km, una cifra decimale) dal centro del comune
   * cercato: presente solo nelle ricerche con una città riconosciuta
   * (`SEARCH_RADIUS_KM`).
   */
  /**
   * Ricerca per prestazione (`?servizio=`, voce di "Quanto costa in media",
   * docs/CHANGELOG.md §398): la prestazione del professionista che
   * corrisponde, da mettere in evidenza nella scheda.
   */
  matchedServiceId?: string;
  /**
   * Cercando un mestiere, quante prestazioni in cima a `services` sono di quel
   * mestiere: il "da … €" della scheda chiusa si calcola solo su quelle
   * (docs/changelog/2026-11-05-registrazione-colonna-unica.md).
   */
  categoryServiceCount?: number;
  distanceKm?: number;
};

/**
 * Raggio della ricerca per luogo (richiesta esplicita dell'utente): con una
 * città cercata compaiono i professionisti entro questa distanza dal centro
 * del comune, non solo quelli di quel comune. Se non ce n'è nessuno, la
 * ricerca si allarga fino al professionista più vicino. Stesso valore del
 * raggio di ingaggio predefinito del professionista (`engagementRadiusKm`):
 * oggi conta solo per chi non ha una zona di lavoro (`workAreaMatch`).
 */
export const SEARCH_RADIUS_KM = DEFAULT_ENGAGEMENT_RADIUS_KM;

/**
 * Fin dove si allarga la ricerca per trovare il professionista più vicino
 * (docs/CHANGELOG.md §349): oltre, la pagina dice che nella zona non c'è
 * nessuno e invita a mandare lo stesso la richiesta. Prima si arrivava a
 * proporre un giardiniere di Bologna a chi cercava a Latina (circa 360 km).
 */
export const SEARCH_FALLBACK_MAX_KM = 100;

/** Dettaglio profilo, restituito da GET /professionals/:id per la pagina pubblica. */
export type ProfessionalDetail = ProfessionalSearchResult & {
  /** Privato senza P.IVA o professionista/azienda (Codice del consumo art. 49-bis, §241); null se non ancora indicato. */
  traderStatus: ProfessionalTraderStatus | null;
  /**
   * Falso per un account di prova o un profilo d'esempio: la pagina resta
   * apribile dal link ma ha `noindex` e niente dati strutturati (collaudo
   * 08/11 E8-04). Facoltativo: un'API non ancora aggiornata non lo manda.
   */
  indexable?: boolean;
  bio: string | null;
  reviews: {
    id: string;
    rating: number;
    comment: string | null;
    photoUrls: string[];
    createdAt: string;
    /**
     * Chi l'ha scritta: nome e iniziale del cognome, come nelle recensioni
     * in home (docs/CHANGELOG.md §216, §349). Null per un account eliminato o
     * senza nome. Facoltativo: un'API non ancora aggiornata non lo manda.
     */
    clientName?: string | null;
    /** Il servizio del lavoro recensito (la categoria della richiesta), se noto. */
    jobLabel?: string | null;
    /** Risposta pubblica del professionista (decisione di Luca del 30/10/2026). */
    professionalReply?: string | null;
    professionalRepliedAt?: string | null;
    /** Aggiornata dal cliente dopo una segnalazione a lavoro chiuso. */
    updatedAfterIssueAt?: string | null;
  }[];
  /**
   * Foto reali di lavori svolti (fino a 10), mostrate in una galleria sul
   * profilo pubblico — richiesta esplicita dell'utente: "un'idea dei lavori
   * svolti" aprendo il profilo. Solo qui (non su ProfessionalSearchResult,
   * dove appesantirebbe la risposta di ricerca senza essere mostrata nella
   * card).
   */
  portfolioUrls: string[];
  /**
   * Copertina del profilo pubblico (docs/changelog/2026-11-13-copertina-profilo.md):
   * foto caricata dal professionista oppure una copertina pronta
   * (`coverPreset`, packages/shared/src/coverPresets.ts). Facoltativi: un'API
   * non ancora aggiornata non li manda.
   */
  coverImageUrl?: string | null;
  coverPreset?: string | null;
  /**
   * Lavori completati in totale (non solo nel mese corrente, a differenza
   * di `completedThisMonth` sopra) e tempo medio di risposta a una
   * richiesta — CEO, consiglio esperti (CPO): dati già calcolati da tempo
   * in `ProfessionalMetrics` per il solo ranking interno di ricerca, mai
   * esposti al cliente. Segnali di fiducia standard nei marketplace
   * concorrenti (ProntoPro), qui aggiunti solo sul profilo pubblico (non
   * sulla card di ricerca, stesso principio di `portfolioUrls` sopra).
   * `null`/`0` quando non ci sono ancora dati misurati (professionista
   * nuovo) — il componente che li mostra li nasconde in quel caso, non
   * mostra mai uno zero fuorviante.
   */
  completedJobsTotal: number;
  /**
   * Lavori terminati per mestiere: vuoto con un mestiere solo o con un
   * mestiere ancora senza lavori (`completedJobsByTrade`,
   * docs/changelog/2026-12-17-cosa-ti-serve-e-altre-scelte.md).
   */
  completedJobsByTrade: CompletedJobsByTrade[];
  avgResponseTimeMinutes: number | null;
  /** Segnali di fiducia dichiarati dal professionista, non verificati — mai confusi con `verified`. */
  yearsOfExperience: number | null;
  certifications: string | null;
  /** Abilitazioni DM 37/2008 dichiarate, lettere a-e (docs/changelog/2026-11-23-termoidraulico.md). */
  installerQualifications: string[];
  /** Numero di iscrizione al Registro F-gas dichiarato (docs/changelog/2026-11-23-termoidraulico.md). */
  fgasRegistrationNumber: string | null;
  /** Numero dell'Albo gestori ambientali dichiarato (docs/changelog/2026-12-23-traslochi-senza-partita-iva.md). */
  wasteRegisterNumber: string | null;
  hasLiabilityInsurance: boolean;
  /**
   * Falso quando l'account è in pausa per l'abbonamento (docs/CHANGELOG.md
   * §162): il profilo resta visibile dal link ma non accetta nuove richieste
   * né prenotazioni. Mai il motivo: è un fatto tra il professionista e noi.
   */
  acceptingRequests: boolean;
  /** In pausa per scelta sua (collaudo C-16): da questo giorno torna a ricevere richieste. */
  awayUntil?: string | null;
  /**
   * "Lavori fatti" (docs/changelog/2026-11-08-lavori-fatti.md): foto di fine
   * lavoro del professionista, mostrate solo con l'ok del cliente dato
   * recensendo. Mai il nome del cliente né l'indirizzo: la prestazione
   * scritta nel preventivo, la città, il mese e le stelle della recensione.
   */
  finishedJobs?: { id: string; photoUrls: string[]; label: string; city: string | null; doneAt: string; rating: number }[];
};

export const PLACEHOLDER_PROFESSIONALS: PlaceholderProfessional[] = [
  { businessName: "Rossi Impianti", categorySlug: "elettricista", categoryLabel: "Elettricista", city: "Latina", rating: 4.8, verified: true },
  { businessName: "Bianchi Idraulica", categorySlug: "idraulico", categoryLabel: "Idraulico", city: "Roma", rating: 4.6, verified: true },
  { businessName: "Verdi Pulizie", categorySlug: "pulizie", categoryLabel: "Pulizie", city: "Napoli", rating: 4.9, verified: false },
  { businessName: "Colombo Ristrutturazioni", categorySlug: "muratore", categoryLabel: "Muratore e ristrutturazioni", city: "Milano", rating: 4.7, verified: true },
  { businessName: "Ferrari Elettricità", categorySlug: "elettricista", categoryLabel: "Elettricista", city: "Torino", rating: 4.5, verified: true },
  { businessName: "Romano Giardini", categorySlug: "giardiniere", categoryLabel: "Giardiniere", city: "Bologna", rating: 4.7, verified: false },
  { businessName: "Ricci Traslochi", categorySlug: "traslochi", categoryLabel: "Traslochi", city: "Firenze", rating: 4.4, verified: true },
  { businessName: "Marino Serrature", categorySlug: "fabbro", categoryLabel: "Fabbro", city: "Genova", rating: 4.6, verified: true },
  { businessName: "Greco Climatizzazione", categorySlug: "climatizzazione", categoryLabel: "Climatizzazione e caldaie", city: "Bari", rating: 4.8, verified: true },
  { businessName: "Costa Falegnameria", categorySlug: "falegname", categoryLabel: "Falegname", city: "Verona", rating: 4.9, verified: false },
];

/**
 * Voto medio con una cifra decimale e la virgola, come si scrive in italiano
 * ("4,7"), in tutto il sito (docs/CHANGELOG.md §342). Mai nei dati per Google
 * (JSON-LD), che vogliono il numero.
 */
export function formatRating(value: number): string {
  return value.toFixed(1).replace(".", ",");
}

/**
 * Coordinata mostrata a tutti: due decimali, circa 1 km
 * (docs/changelog/2026-11-25-correzioni-test-sicurezza.md). Basta per la
 * mappa e per "a 3 km"; i calcoli del server usano quella esatta.
 */
export function publicCoordinate(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Posizione pubblica di un professionista: esatta solo con una sede aperta al
 * pubblico scelta da lui, altrimenti arrotondata a ~1 km. La usano anche le
 * distanze della ricerca: una distanza al decimale dalla posizione esatta
 * permetteva di ritrovarla cercando da tre comuni vicini (Security Review del
 * 30/11, docs/changelog/2026-12-01-correzioni-security-review.md).
 */
export function publicPosition(profile: { latitude: number; longitude: number; publicOffice?: boolean | null }): { latitude: number; longitude: number } {
  if (profile.publicOffice) return { latitude: profile.latitude, longitude: profile.longitude };
  return { latitude: publicCoordinate(profile.latitude), longitude: publicCoordinate(profile.longitude) };
}

/** Indirizzo da mostrare a tutti: solo con una sede aperta al pubblico. */
export function publicOfficeAddress(profile: { address?: string | null; publicOffice?: boolean | null }): string | null {
  return profile.publicOffice && profile.address?.trim() ? profile.address.trim() : null;
}
