import { COMUNI_DATA, REGION_BY_PROVINCE } from "./comuniCompatti";

export type Comune = {
  name: string;
  province: string;
  region: string;
  lat: number;
  lon: number;
  capoluogo: boolean;
};

/**
 * Elenco completo dei comuni italiani (ISTAT, ~7900 voci) con coordinate
 * reali, non solo i capoluoghi di provincia — usato per l'autocomplete del
 * campo "Città" in ricerca e per geolocalizzare il comune scelto dal
 * professionista in fase di registrazione profilo.
 */
// Letti da una stringa compatta e non da un JSON di ~8000 oggetti: l'elenco
// finisce nel JavaScript di ogni pagina del sito e su un telefono lento il
// suo peso bloccava la pagina (docs/CHANGELOG.md §320). Gli oggetti si
// creano solo al primo uso, non all'apertura di ogni pagina: l'agenda e le
// altre pagine che non cercano comuni non pagano più quel lavoro (§345).
let comuni: Comune[] | null = null;
let comuniByName: Map<string, Comune> | null = null;
let cityNames: string[] | null = null;

/** Elenco completo dei comuni, creato al primo uso. */
export function italianComuni(): Comune[] {
  if (!comuni) {
    comuni = COMUNI_DATA.split("\n").map((line) => {
      const [name = "", province = "", lat = "0", lon = "0", capoluogo] = line.split("|");
      return { name, province, region: REGION_BY_PROVINCE[province] ?? "", lat: Number(lat), lon: Number(lon), capoluogo: capoluogo === "1" };
    });
  }
  return comuni;
}

/**
 * Il comune scritto, anche come lo scrive la gente
 * (docs/changelog/2026-12-02-nomi-dei-comuni.md): senza accenti ("Forli"),
 * con la provincia ("Roma (RM)", "Roma, RM", "Castro LE"), con un trattino o
 * un apostrofo in meno, con il nome in uso invece di quello ISTAT ("Reggio
 * Calabria") o con un nome cambiato da poco ("Ionadi"). Prima il nome esatto,
 * che resta quello salvato ovunque.
 */
export function findComuneByName(name: string): Comune | undefined {
  comuniByName ??= new Map(italianComuni().map((c) => [c.name.toLowerCase(), c]));
  const text = name.trim().replace(/\s+/g, " ");
  const exact = comuniByName.get(text.toLowerCase());
  if (exact || !text) return exact;
  const index = getSlugIndex();
  const bySlug = (value: string) => {
    const slug = NAME_ALIASES[baseSlug(value)] ?? baseSlug(value);
    return index.byBase.get(slug) ?? index.bySlug.get(slug);
  };
  // "Roma (RM)", "Roma, RM", "Roma - RM", "Castro LE": la sigla vale solo se è quella del comune.
  const withProvince = splitProvince(text);
  if (withProvince) {
    const { base, province } = withProvince;
    const twin = comuniByName.get(`${base.toLowerCase()} (${province.toLowerCase()})`) ?? bySlug(`${base} ${province}`);
    if (twin?.province === province) return twin;
    const comune = bySlug(base);
    if (comune?.province === province) return comune;
  }
  return bySlug(text);
}

/**
 * "Roma (RM)" → Roma + RM. Senza espressioni regolari con ripetizioni: il
 * testo arriva da chiunque e non deve poter rallentare il server.
 */
function splitProvince(text: string): { base: string; province: string } | null {
  const end = text.endsWith(")") ? text.length - 1 : text.length;
  const sigla = text.slice(end - 2, end);
  if (end < 4 || !/^[A-Za-z]{2}$/.test(sigla)) return null;
  let cut = end - 2;
  if (!" ,(-".includes(text[cut - 1] ?? "")) return null;
  while (cut > 0 && " ,(-".includes(text[cut - 1] ?? "")) cut -= 1;
  return cut > 0 ? { base: text.slice(0, cut), province: sigla.toUpperCase() } : null;
}

/**
 * Nomi in uso diversi da quelli ISTAT, come slug: nome scritto → slug del
 * comune. Solo quelli che la gente scrive davvero, non ogni variante.
 */
const NAME_ALIASES: Record<string, string> = {
  "reggio-calabria": "reggio-di-calabria",
  "reggio-emilia": "reggio-nell-emilia",
  bozen: "bolzano",
  meran: "merano",
  brixen: "bressanone",
  aoste: "aosta",
  // Nomi cambiati di recente (il vecchio resta nei codici catastali).
  ionadi: "jonadi",
  tripi: "tripi-abakainon",
  murisengo: "murisengo-monferrato",
};

/** Nomi di tutti i comuni, per popolare autocomplete testuali semplici. */
export function allItalianCityNames(): string[] {
  cityNames ??= italianComuni().map((c) => c.name);
  return cityNames;
}

/**
 * Slug URL di un comune ("Reggio nell'Emilia" → "reggio-nell-emilia"), per le
 * pagine indicizzabili categoria+città `/cerca/[categoria]/[citta]`
 * (docs/CHANGELOG.md §132, SEO locale — CLAUDE.md §7.6). Unico per comune:
 * l'unico caso ISTAT di slug uguale (Paterno PZ / Paternò CT) riceve la
 * sigla di provincia in coda ("paterno-ct").
 */
function baseSlug(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    // Dopo la riga sopra i trattini non sono mai di seguito: basta toglierne
    // uno per lato (con "-+$" CodeQL segnala un'espressione lenta, ReDoS).
    .replace(/^-|-$/g, "");
}

let slugIndex: { bySlug: Map<string, Comune>; byName: Map<string, string>; byBase: Map<string, Comune> } | null = null;

function getSlugIndex() {
  if (!slugIndex) {
    const bySlug = new Map<string, Comune>();
    const byName = new Map<string, string>();
    // Slug senza la sigla aggiunta: per riconoscere un nome scritto senza
    // accenti o con la punteggiatura diversa (il primo comune vince).
    const byBase = new Map<string, Comune>();
    for (const comune of italianComuni()) {
      const base = baseSlug(comune.name);
      if (!byBase.has(base)) byBase.set(base, comune);
      let slug = base;
      if (bySlug.has(slug)) slug = `${slug}-${comune.province.toLowerCase()}`;
      bySlug.set(slug, comune);
      byName.set(comune.name.toLowerCase(), slug);
    }
    slugIndex = { bySlug, byName, byBase };
  }
  return slugIndex;
}

/** Slug del comune, o `undefined` se il nome non è un comune italiano. */
export function comuneSlug(name: string): string | undefined {
  const comune = findComuneByName(name);
  return comune ? getSlugIndex().byName.get(comune.name.toLowerCase()) : undefined;
}

export function findComuneBySlug(slug: string): Comune | undefined {
  return getSlugIndex().bySlug.get(slug);
}

/** Comune più vicino a una posizione ("Vicino a me" nel campo "Città", docs/CHANGELOG.md §383). */
export function nearestComune(lat: number, lon: number): Comune | undefined {
  let best: Comune | undefined;
  let bestScore = Number.POSITIVE_INFINITY;
  const cosLat = Math.cos((lat * Math.PI) / 180);
  for (const comune of italianComuni()) {
    // Distanza al quadrato su un piano: per scegliere il più vicino basta.
    const dLat = comune.lat - lat;
    const dLon = (comune.lon - lon) * cosLat;
    const score = dLat * dLat + dLon * dLon;
    if (score < bestScore) {
      bestScore = score;
      best = comune;
    }
  }
  return best;
}
