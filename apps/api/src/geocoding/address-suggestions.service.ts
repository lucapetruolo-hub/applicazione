import { Injectable, Logger, ServiceUnavailableException } from "@nestjs/common";
import { findComuneByName, type AddressPlace, type AddressSuggestion } from "@professionisti/shared";
import { DailyBudget } from "../common/daily-budget";
import { opsAlert } from "../common/ops-alert";
import { normalizePlaceName } from "./geocoding.service";

type GoogleAutocompleteResponse = {
  suggestions?: {
    placePrediction?: {
      placeId: string;
      /** Distanza dall'`origin` della richiesta, in metri. */
      distanceMeters?: number;
      text?: { text: string };
      structuredFormat?: { mainText?: { text: string }; secondaryText?: { text: string } };
    };
  }[];
};

type GooglePlaceResponse = {
  formattedAddress?: string;
  location?: { latitude: number; longitude: number };
  addressComponents?: { longText: string; shortText: string; types: string[] }[];
};

type GoogleTextSearchResponse = {
  places?: { types?: string[]; addressComponents?: { longText: string; shortText: string; types: string[] }[] }[];
};

const TIMEOUT_MS = 5000;
/**
 * Tetti giornalieri (§293): sopra l'uso normale di una città, sotto una
 * bolletta a sorpresa. Abbassati l'08/11/2026 vicino alla quota gratuita di
 * Google, circa 10.000 chiamate al mese per tipo
 * (docs/changelog/2026-11-08-infrastruttura-lancio.md): a un abuso da tanti
 * IP la bolletta resta di poche decine di euro. GOOGLE_PUBLIC_DAILY_LIMIT su
 * Render li cambia tutti insieme.
 */
const SUGGESTIONS_DAILY_LIMIT = 1000;
const PLACES_DAILY_LIMIT = 500;
const POSTAL_CODE_DAILY_LIMIT = 500;
/**
 * Dopo un errore di Google, per qualche minuto il sito apre il modulo già con
 * i campi separati (§324): meglio che vederlo cambiare mentre si scrive.
 */
const RECENT_FAILURE_MS = 5 * 60_000;

/**
 * Suggerimenti di indirizzo chiesti a Google dal nostro server (richiesta
 * dell'utente, docs/CHANGELOG.md §264), al posto della libreria Places nel
 * browser: nessuno script né cookie di Google sul sito, quindi niente
 * consenso da chiedere e suggerimenti per tutti. Places API (New) con la
 * chiave server `GOOGLE_MAPS_API_KEY`; il token di sessione arriva dal
 * browser, così Google conta una sola sessione per ricerca + scelta.
 */
@Injectable()
export class AddressSuggestionsService {
  private readonly logger = new Logger(AddressSuggestionsService.name);
  private readonly suggestionsBudget = new DailyBudget(SUGGESTIONS_DAILY_LIMIT, () =>
    this.alert("address-budget", "Tetto giornaliero dei suggerimenti di indirizzo raggiunto: fino a mezzanotte si scrive l'indirizzo a mano."),
  undefined, "google-suggerimenti-indirizzo");
  private readonly placesBudget = new DailyBudget(PLACES_DAILY_LIMIT, () =>
    this.alert("address-place-budget", "Tetto giornaliero dei dettagli di indirizzo raggiunto: fino a mezzanotte si scrive l'indirizzo a mano."),
  undefined, "google-dettagli-indirizzo");

  private readonly postalCodeBudget = new DailyBudget(POSTAL_CODE_DAILY_LIMIT, () =>
    this.alert("postal-code-budget", "Tetto giornaliero dei CAP cercati raggiunto: fino a mezzanotte il CAP si scrive a mano."),
  undefined, "google-cap-cercati");

  /** Nel log e, una volta l'ora, su Sentry: il cliente vede solo i campi separati (§324). */
  private alert(key: string, message: string): void {
    this.logger.error(message);
    opsAlert(key, message);
  }

  private lastFailureAt = 0;

  /**
   * I suggerimenti funzionano? Senza chiamare Google: chiave presente, tetto
   * di oggi non raggiunto, nessun errore di Google negli ultimi minuti. Il
   * sito lo chiede prima che si scriva l'indirizzo, così sceglie subito tra
   * campo unico con suggerimenti e campi separati (§324).
   */
  async available(now = Date.now()): Promise<boolean> {
    if (!process.env.GOOGLE_MAPS_API_KEY?.trim()) return false;
    if (!(await this.suggestionsBudget.hasRoom(new Date(now)))) return false;
    return now - this.lastFailureAt > RECENT_FAILURE_MS;
  }

  /** Oltre il tetto il sito mostra il campo di testo semplice, come quando Google non risponde. */
  private async takeBudget(budget: DailyBudget): Promise<void> {
    if (!(await budget.take())) throw new ServiceUnavailableException("Suggerimenti di indirizzo non disponibili.");
  }

  private apiKey(): string {
    const key = process.env.GOOGLE_MAPS_API_KEY?.trim();
    if (!key) {
      opsAlert("address-no-key", "GOOGLE_MAPS_API_KEY mancante: niente suggerimenti di indirizzo né mappa fissa.");
      throw new ServiceUnavailableException("Suggerimenti di indirizzo non disponibili.");
    }
    return key;
  }

  private async call<T>(url: string, init: RequestInit): Promise<T> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await fetch(url, { ...init, signal: controller.signal });
      if (!response.ok) {
        this.lastFailureAt = Date.now();
        this.alert("address-google-refused", `Google Places ha risposto ${response.status}: ${(await response.text()).slice(0, 300)}`);
        throw new ServiceUnavailableException("Suggerimenti di indirizzo non disponibili.");
      }
      return (await response.json()) as T;
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      this.lastFailureAt = Date.now();
      this.alert("address-google-unreachable", `Google Places non raggiungibile: ${error instanceof Error ? error.message : error}`);
      throw new ServiceUnavailableException("Suggerimenti di indirizzo non disponibili.");
    } finally {
      clearTimeout(timeout);
    }
  }

  /**
   * Prima gli indirizzi della zona giusta (collaudo 0-03, 0-09, C-20): prima
   * Google li favoriva soltanto e con "Via Isonzo 30" a Latina proponeva
   * Nettuno e Roma. Con un comune scritto nel testo ("Via Roma 10 Latina") o
   * una zona data dal sito si cercano solo gli indirizzi entro 30 km (15 km
   * dal comune scritto), dal più vicino, con quelli del comune scritto in
   * cima; se così non esce quasi nulla, o nulla con le parole scritte, si
   * cerca in tutta Italia. Il comune scritto vale più della città del modulo.
   */
  async suggest(input: { q: string; session: string; latitude?: number; longitude?: number }): Promise<AddressSuggestion[]> {
    const text = input.q.trim().slice(0, 200);
    if (text.length < 3) return [];
    const key = this.apiKey();
    await this.takeBudget(this.suggestionsBudget);
    const named = comuneNamedIn(text);
    const hasBias = input.latitude !== undefined && input.longitude !== undefined && Number.isFinite(input.latitude) && Number.isFinite(input.longitude);
    const center = named ? { latitude: named.lat, longitude: named.lon } : hasBias ? { latitude: input.latitude!, longitude: input.longitude! } : null;
    const ask = async (restrict: boolean) => {
      const data = await this.call<GoogleAutocompleteResponse>("https://places.googleapis.com/v1/places:autocomplete", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key },
        body: JSON.stringify({
          input: text,
          sessionToken: input.session,
          includedRegionCodes: ["it"],
          // Solo vie e numeri civici, niente negozi o luoghi di interesse.
          includedPrimaryTypes: ["street_address", "route", "premise", "subpremise"],
          languageCode: "it",
          ...(center
            ? {
                origin: center,
                ...(restrict
                  ? { locationRestriction: { circle: { center, radius: named ? 15_000 : 30_000 } } }
                  : { locationBias: { circle: { center, radius: 30_000 } } }),
              }
            : {}),
        }),
      });
      return (data.suggestions ?? []).flatMap((s) => {
        const p = s.placePrediction;
        if (!p) return [];
        return [
          {
            id: p.placeId,
            main: p.structuredFormat?.mainText?.text ?? p.text?.text ?? "",
            secondary: p.structuredFormat?.secondaryText?.text ?? "",
            distance: p.distanceMeters,
          },
        ];
      });
    };
    let found = await ask(center !== null);
    // Fuori zona anche quando nessun suggerimento ha le parole scritte: la via
    // cercata è altrove (la zona viene dalla città già nel modulo).
    const words = streetWords(text, named?.name ?? null);
    if (center && (found.length < 2 || !anyMatchesWords(found, words)) && (await this.suggestionsBudget.take())) {
      const wider = await ask(false);
      found = [...found, ...wider.filter((item) => !found.some((f) => f.id === item.id))];
    }
    return rankSuggestions(found, named?.name ?? null, words).map(({ id, main, secondary }) => ({ id, main, secondary }));
  }

  /**
   * CAP di via e civico (docs/CHANGELOG.md §357): Google non lo dà per una via
   * senza civico nelle città con più CAP, il modulo di richiesta lo cerca
   * appena si scrive il civico. Places API (New), ricerca testuale: il testo
   * va nel corpo della richiesta, come per i suggerimenti. `null` se non lo
   * trova, se l'indirizzo è di un altro comune o se Google non risponde: il
   * cliente lo scrive a mano.
   */
  async postalCodeFor(input: { street: string; houseNumber: string; city: string }): Promise<string | null> {
    const key = process.env.GOOGLE_MAPS_API_KEY?.trim();
    if (!key || !(await this.postalCodeBudget.take())) return null;
    const data = await this.call<GoogleTextSearchResponse>("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, "X-Goog-FieldMask": "places.types,places.addressComponents" },
      body: JSON.stringify({ textQuery: `${input.street} ${input.houseNumber}, ${input.city}`, languageCode: "it", regionCode: "it", pageSize: 1 }),
    }).catch(() => null);
    const place = data?.places?.[0];
    if (!place?.types?.some((t) => t === "street_address" || t === "premise" || t === "subpremise")) return null;
    const component = (type: string) => place.addressComponents?.find((c) => c.types.includes(type))?.longText;
    const comune = component("administrative_area_level_3") ?? component("locality");
    if (!comune || normalizePlaceName(comune) !== normalizePlaceName(input.city)) return null;
    const postalCode = component("postal_code");
    return postalCode && /^\d{5}$/.test(postalCode) ? postalCode : null;
  }

  async place(id: string, session: string): Promise<AddressPlace> {
    const key = this.apiKey();
    await this.takeBudget(this.placesBudget);
    const url = new URL(`https://places.googleapis.com/v1/places/${encodeURIComponent(id)}`);
    url.searchParams.set("languageCode", "it");
    if (session) url.searchParams.set("sessionToken", session);
    const data = await this.call<GooglePlaceResponse>(url.toString(), {
      headers: { "X-Goog-Api-Key": key, "X-Goog-FieldMask": "formattedAddress,location,addressComponents" },
    });
    if (!data.location) throw new ServiceUnavailableException("Indirizzo non trovato.");
    return placeFromGoogle(data);
  }
}

/** Pezzi dell'indirizzo dalla risposta di Google. Il comune è "administrative_area_level_3"; "locality" può essere una frazione. */
export function placeFromGoogle(data: GooglePlaceResponse): AddressPlace {
  const component = (type: string) => data.addressComponents?.find((c) => c.types.includes(type));
  return {
    address: (data.formattedAddress ?? "").replace(/, Italia$/, ""),
    latitude: data.location?.latitude ?? 0,
    longitude: data.location?.longitude ?? 0,
    comune: component("administrative_area_level_3")?.longText ?? component("locality")?.longText ?? null,
    locality: component("locality")?.longText ?? null,
    street: component("route")?.longText ?? null,
    houseNumber: component("street_number")?.longText ?? null,
    postalCode: component("postal_code")?.longText ?? null,
    province: component("administrative_area_level_2")?.shortText ?? null,
  };
}

/** Parole che aprono il nome di una via: quello che segue fa parte della via, non è il comune. */
const STREET_WORDS = new Set([
  "via", "v", "viale", "vle", "piazza", "p", "pza", "piazzale", "p.le", "corso", "c.so", "largo", "vicolo", "vico", "strada", "str",
  "contrada", "c.da", "localita", "loc", "lungomare", "lungotevere", "borgo", "traversa", "salita", "discesa", "rampa", "stradone",
  "circonvallazione", "galleria", "passaggio", "piazzetta", "rione", "calle", "fondamenta", "campo", "sestiere", "frazione", "fraz",
]);
/** "Via Leonardo da Vinci" non è a Vinci: un comune dopo queste parole fa parte del nome della via. */
const NAME_PARTICLES = new Set(["da", "di", "de", "del", "della", "dei", "degli", "delle", "d", "san", "santa", "santo", "s"]);
/** "Via Monte Bianco" non è a Bianco: un comune dopo queste parole fa parte del nome della via. */
const PLACE_WORDS = new Set([
  "monte", "colle", "valle", "porta", "torre", "ponte", "capo", "isola", "pizzo", "punta", "villa", "castel", "castello", "sasso",
  "poggio", "rocca", "serra", "bosco", "casale", "case", "madonna", "papa", "fratelli", "martiri", "caduti", "lago", "fiume", "passo",
]);

function comuneFromWords(words: string[]): { name: string; lat: number; lon: number } | null {
  const text = words.join(" ").trim();
  if (!text) return null;
  const candidates = [text, text.replace(/\s+\(?[A-Za-z]{2}\)?$/, "")];
  for (const candidate of candidates) {
    const comune = findComuneByName(candidate);
    if (comune) return { name: comune.name, lat: comune.lat, lon: comune.lon };
  }
  return null;
}

/**
 * Il comune scritto dal cliente, in qualunque ordine: dopo il civico o una
 * virgola ("Via Roma 10 Latina", "Via Roma, Latina LT"), prima della via
 * ("Marcianise via Giulio Foglia") o in fondo senza virgola ("via Giulio
 * Foglia Marcianise"). Mai il nome della via stessa: "Via Roma" non è Roma,
 * "Via Vittorio Veneto" non è Vittorio Veneto, "Via Leonardo da Vinci" non è
 * Vinci (docs/changelog/2026-12-01-suggerimenti-indirizzo-comune.md).
 */
export function comuneNamedIn(text: string): { name: string; lat: number; lon: number } | null {
  const trimmed = text.trim();
  // 1. Dopo il civico o una virgola.
  const match = /(?:,|\d[a-z]?(?:\/\w{1,3})?)\s+([^\d,]{2,60})$/i.exec(trimmed);
  if (match) {
    const found = comuneFromWords([match[1]!.trim()]);
    if (found) return found;
  }
  const words = trimmed.replace(/,/g, " ").split(/\s+/).filter(Boolean);
  const isStreetWord = (w: string) => STREET_WORDS.has(w.toLowerCase().replace(/\.$/, ""));
  const firstStreet = words.findIndex(isStreetWord);
  // 2. Prima della via: "Marcianise via Giulio Foglia", "Reggio nell'Emilia, viale Piave 3".
  if (firstStreet > 0) {
    const found = comuneFromWords(words.slice(0, firstStreet));
    if (found) return found;
  }
  // 3. In fondo senza virgola né civico: deve restare una via di almeno due
  // parole. Se per sbaglio è parte della via, nessun suggerimento ha le
  // parole scritte e si cerca anche fuori zona (anyMatchesWords).
  if (firstStreet >= 0 && !/\d/.test(words.slice(firstStreet).join(" "))) {
    for (let size = Math.min(5, words.length - firstStreet - 2); size >= 1; size--) {
      const start = words.length - size;
      const before = words[start - 1]!.toLowerCase().replace(/['’]$/, "");
      if (isStreetWord(before) || NAME_PARTICLES.has(before) || PLACE_WORDS.has(before)) continue;
      const found = comuneFromWords(words.slice(start));
      if (found) return found;
    }
  }
  return null;
}

/** Parole della via scritte dal cliente, senza tipo di via, civico, comune né parole corte. */
function streetWords(text: string, comune: string | null): string[] {
  const skip = new Set(comune ? normalizePlaceName(comune).split(/[\s'-]+/) : []);
  return normalizePlaceName(text)
    .split(/[\s,.'’/-]+/)
    .filter((w) => w.length >= 3 && !/\d/.test(w) && !STREET_WORDS.has(w) && !NAME_PARTICLES.has(w) && !skip.has(w));
}

/**
 * Almeno un suggerimento ha tutte le parole scritte? Con "via giulio foglia"
 * e la zona di Roma Google propone "Via Giulio Krall": nessuno le ha, allora
 * si cerca anche fuori zona.
 */
export function anyMatchesWords(items: { main: string }[], words: string[]): boolean {
  if (words.length === 0) return true;
  return items.some((item) => {
    const main = normalizePlaceName(item.main).split(/[\s,.'’/-]+/);
    return words.every((w) => main.some((m) => m.startsWith(w)));
  });
}

/** Il comune del testo secondario di Google: "04100 Cisterna di Latina LT, Italia" → "cisterna di latina". */
function suggestionComune(secondary: string): string {
  const first = secondary.split(",")[0] ?? "";
  return normalizePlaceName(first.replace(/^\d{5}\s+/, "").replace(/\s+[A-Z]{2}$/, ""));
}

/**
 * Prima quelli del comune scritto, poi quelli con tutte le parole scritte,
 * poi dal più vicino; senza distanza resta l'ordine di Google.
 */
export function rankSuggestions<T extends { secondary: string; distance?: number; main?: string }>(items: T[], comune: string | null, words: string[] = []): T[] {
  const wanted = comune ? normalizePlaceName(comune) : null;
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      if (wanted) {
        const inA = suggestionComune(a.item.secondary) === wanted;
        const inB = suggestionComune(b.item.secondary) === wanted;
        if (inA !== inB) return inA ? -1 : 1;
      }
      if (words.length > 0) {
        const okA = anyMatchesWords([{ main: a.item.main ?? "" }], words);
        const okB = anyMatchesWords([{ main: b.item.main ?? "" }], words);
        if (okA !== okB) return okA ? -1 : 1;
      }
      const da = a.item.distance ?? Number.POSITIVE_INFINITY;
      const db = b.item.distance ?? Number.POSITIVE_INFINITY;
      if (da !== db) return da - db;
      return a.index - b.index;
    })
    .map(({ item }) => item);
}
