"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { PROFESSIONAL_CATEGORIES, tradeSearchReason, type ProfessionalCategorySlug } from "@professionisti/shared";
import { Icon } from "@professionisti/ui";
import { CATEGORY_ACCENT, CategoryIcon } from "@/components/icons/CategoryIcons";
import { cachedPopularOrder, loadPopularOrder, type CategoryOrderBy, type PopularOrder } from "@/lib/categoryOrder";
import { countMissingJob } from "@/lib/siteCounts";
import { useTradeSearch } from "@/lib/tradeSearchLazy";

/**
 * Oltre questo tempo si mostrano le tessere nell'ordine del catalogo: meglio
 * un ordine meno preciso che un'attesa lunga (l'API gratuita può essere
 * lenta al risveglio).
 */
const POPULAR_ORDER_TIMEOUT_MS = 1200;

/**
 * Categorie da scegliere, a pillole con l'icona colorata (dal 15/11/2026 al
 * posto delle tessere grandi, scelta di Luca,
 * docs/changelog/2026-11-15-scelta-categoria-suggerita.md; prima tessere di
 * docs/CHANGELOG.md §279-§280): scelta dei lavori del professionista
 * (`CategoryMultiPicker`) e categorie della richiesta di preventivo quando
 * non c'è una categoria suggerita (`CategoryChoice`).
 * Pulsanti veri con `aria-pressed`; raggiunto `max` le altre si attenuano.
 *
 * Ordine: in cima le categorie già scelte all'apertura (nella richiesta, la
 * categoria cercata, docs/CHANGELOG.md §281), poi le più cercate nella città
 * indicata o in tutta la piattaforma (`GET /categories/popular`); con
 * `orderBy="professionals"` quelle con più professionisti iscritti
 * (`GET /professionals/category-counts`, scelta dei lavori del professionista). Le tessere
 * compaiono una volta sola, già nell'ordine giusto (richiesta dell'utente,
 * docs/CHANGELOG.md §324: non si deve vedere il riordino): finché l'ordine
 * non arriva si vedono tessere vuote della stessa misura, al massimo per
 * `POPULAR_ORDER_TIMEOUT_MS`, poi l'ordine del catalogo. Mostrate, non si
 * spostano più.
 */
export function CategoryTiles({
  value,
  onToggle,
  max,
  city,
  showPrimary = false,
  ariaLabel,
  orderBy = "searches",
  first = [],
  allowMissingJob = false,
}: {
  value: ProfessionalCategorySlug[];
  onToggle: (slug: ProfessionalCategorySlug) => void;
  max: number;
  /** Città per l'ordine dei più cercati, letta una volta sola all'apertura. */
  city?: string;
  /** "Principale" sotto la prima scelta (solo per il professionista). */
  showPrimary?: boolean;
  ariaLabel?: string;
  /** Più cercati (di serie) o con più professionisti iscritti (scelta dei lavori del professionista). */
  orderBy?: CategoryOrderBy;
  /**
   * Tessere da mettere in cima, prima di tutte: le categorie suggerite dalla
   * descrizione nella richiesta di preventivo (scelta di Luca,
   * docs/changelog/2026-11-03-preventivo-descrizione-per-prima.md). Si spostano
   * solo quando cambia il suggerimento, non a ogni tocco.
   */
  first?: ProfessionalCategorySlug[];
  /**
   * "Non c'è il tuo lavoro? Scrivilo" quando la ricerca non trova niente: per
   * il professionista, la parola finisce in Admin tra i lavori che mancano.
   */
  allowMissingJob?: boolean;
}) {
  const gridClass = "cat-tiles";
  const [initialCity] = useState(city?.trim() || undefined);
  // Ordine già in memoria (seconda apertura): niente attesa.
  const [popularOrder, setPopularOrder] = useState<PopularOrder | undefined>(() => cachedPopularOrder(initialCity, orderBy));
  const ready = popularOrder !== undefined;
  // Scelte già fatte all'apertura: restano in cima per tutta la visita.
  const [pinned] = useState(value);

  useEffect(() => {
    if (ready) return;
    let settled = false;
    const settle = (order: PopularOrder) => {
      if (settled) return;
      settled = true;
      setPopularOrder(order);
    };
    const timer = setTimeout(() => settle(null), POPULAR_ORDER_TIMEOUT_MS);
    void loadPopularOrder(initialCity, orderBy).promise.then(settle);
    return () => {
      settled = true;
      clearTimeout(timer);
    };
  }, [initialCity, orderBy, ready]);

  const search = useTradeSearch();
  const [query, setQuery] = useState("");
  const searching = query.trim().length > 0;
  const searchId = useId();
  const statusId = useId();

  const field = (
    <TradeSearchField
      id={searchId}
      value={query}
      onChange={setQuery}
      onFirstTouch={search.start}
      controls={statusId}
    />
  );

  if (searching) {
    return (
      <div className="cat-search-wrap">
        {field}
        <TradeSearchResults
          query={query}
          statusId={statusId}
          results={search.search ? search.search(query) : null}
          value={value}
          onToggle={onToggle}
          max={max}
          ariaLabel={ariaLabel}
          allowMissingJob={allowMissingJob}
        />
      </div>
    );
  }

  if (!ready) {
    return (
      <div className="cat-search-wrap">
      {field}
      <div className={gridClass} role="group" aria-label={ariaLabel} aria-busy="true">
        {PROFESSIONAL_CATEGORIES.map((category) => (
          <div key={category.slug} className="cat-tile cat-tile-placeholder" aria-hidden="true">
            <span className="cat-tile-icon skeleton-shimmer" />
            <span className="cat-tile-placeholder-label skeleton-shimmer" />
          </div>
        ))}
      </div>
      </div>
    );
  }

  const baseOrder = popularOrder ?? PROFESSIONAL_CATEGORIES.map((category) => category.slug);
  const pinnedOrder = [...pinned.filter((slug) => baseOrder.includes(slug)), ...baseOrder.filter((slug) => !pinned.includes(slug))];
  const order = [...first.filter((slug) => baseOrder.includes(slug)), ...pinnedOrder.filter((slug) => !first.includes(slug))];
  const categories = order
    .map((slug) => PROFESSIONAL_CATEGORIES.find((category) => category.slug === slug))
    .filter((c): c is (typeof PROFESSIONAL_CATEGORIES)[number] => Boolean(c));
  const isFull = value.length >= max;

  return (
    <div className="cat-search-wrap">
      {field}
      <div className={`${gridClass} cat-tiles-ready`} role="group" aria-label={ariaLabel}>
        {categories.map((category) => (
          <CategoryTile
            key={category.slug}
            slug={category.slug}
            active={value.includes(category.slug)}
            primary={showPrimary && value[0] === category.slug}
            disabled={!value.includes(category.slug) && isFull}
            onToggle={onToggle}
          />
        ))}
      </div>
    </div>
  );
}

function CategoryTile({
  slug,
  active,
  primary = false,
  disabled,
  reason,
  onToggle,
}: {
  slug: ProfessionalCategorySlug;
  active: boolean;
  primary?: boolean;
  disabled: boolean;
  /** Il perché sotto il mestiere trovato con "Cerca il tuo lavoro". */
  reason?: string | null;
  onToggle: (slug: ProfessionalCategorySlug) => void;
}) {
  const label = PROFESSIONAL_CATEGORIES.find((category) => category.slug === slug)?.label ?? slug;
  const accent = CATEGORY_ACCENT[slug];
  return (
    <button
      type="button"
      className={`cat-tile${active ? " is-on" : ""}${reason ? " has-reason" : ""}`}
      onClick={() => onToggle(slug)}
      aria-pressed={active}
      disabled={disabled}
      aria-label={[label, primary ? "principale" : null, reason].filter(Boolean).join(", ")}
    >
      {/* Scelta: la spunta prende il posto dell'icona, come un interruttore acceso. */}
      <span className="cat-tile-icon" style={active ? undefined : { background: accent.bg, color: accent.fg }} aria-hidden="true">
        {active ? <Icon name="check" size={16} color="white" strokeWidth={3} /> : <CategoryIcon slug={slug} size={18} />}
      </span>
      {reason ? (
        <span className="cat-tile-text">
          <span className="cat-tile-label">{label}</span>
          <span className="cat-tile-reason">{reason}</span>
        </span>
      ) : (
        <span className="cat-tile-label">{label}</span>
      )}
      {primary ? <span className="cat-tile-primary">Principale</span> : null}
    </button>
  );
}

export const TRADE_SEARCH_PLACEHOLDER = "Cerca il tuo lavoro: piastrellista, porte blindate…";
export const TRADE_SEARCH_PLACEHOLDER_SHORT = "Cerca il tuo lavoro: piastrellista…";
const NARROW_PLACEHOLDER_MAX_WIDTH = 480;

/**
 * "Cerca il tuo lavoro" sopra le schede (docs/changelog/2026-12-15-cerca-il-tuo-lavoro.md):
 * l'indice e il dizionario si scaricano al primo tocco. Esc svuota il campo;
 * il fuoco resta nel campo mentre si scrive.
 */
function TradeSearchField({
  id,
  value,
  onChange,
  onFirstTouch,
  controls,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  onFirstTouch: () => void;
  controls: string;
}) {
  // Sul telefono l'esempio lungo veniva tagliato: uno solo (scelta di Luca
  // del 16/12/2026, docs/changelog/2026-12-16-camino-uni-10847-campo-corto.md).
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const query = window.matchMedia(`(max-width: ${NARROW_PLACEHOLDER_MAX_WIDTH}px)`);
    const update = () => setNarrow(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape" && value) {
      event.preventDefault();
      onChange("");
    }
  }
  return (
    <div className="cat-search">
      <label className="cat-search-field" htmlFor={id}>
        <Icon name="search" size={18} color="#6f665d" />
        <input
          id={id}
          type="search"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onFocus={onFirstTouch}
          onPointerDown={onFirstTouch}
          onKeyDown={onKeyDown}
          placeholder={narrow ? TRADE_SEARCH_PLACEHOLDER_SHORT : TRADE_SEARCH_PLACEHOLDER}
          aria-label="Cerca il tuo lavoro"
          aria-describedby={controls}
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
        />
      </label>
    </div>
  );
}

function TradeSearchResults({
  query,
  statusId,
  results,
  value,
  onToggle,
  max,
  ariaLabel,
  allowMissingJob,
}: {
  query: string;
  statusId: string;
  results: import("@professionisti/shared").TradeSearchResult[] | null;
  value: ProfessionalCategorySlug[];
  onToggle: (slug: ProfessionalCategorySlug) => void;
  max: number;
  ariaLabel?: string;
  allowMissingJob: boolean;
}) {
  const isFull = value.length >= max;
  const found = results ?? [];
  // Le scelte già fatte restano sempre visibili, sotto i risultati.
  const chosen = value.filter((slug) => !found.some((result) => result.slug === slug));
  const status =
    results === null ? "Sto cercando…" : found.length === 0 ? `Nessun mestiere per «${query.trim()}».` : found.length === 1 ? "1 mestiere trovato." : `${found.length} mestieri trovati.`;
  return (
    <>
      <p className="cat-search-status" id={statusId} role="status">
        {status}
      </p>
      {found.length > 0 ? (
        <div className="cat-tiles cat-tiles-ready" role="group" aria-label={ariaLabel}>
          {found.map((result) => (
            <CategoryTile
              key={result.slug}
              slug={result.slug}
              active={value.includes(result.slug)}
              primary={value[0] === result.slug && max > 1}
              disabled={!value.includes(result.slug) && isFull}
              reason={tradeSearchReason(result)}
              onToggle={onToggle}
            />
          ))}
        </div>
      ) : null}
      {results !== null && found.length === 0 && allowMissingJob ? <MissingJob query={query} /> : null}
      {chosen.length > 0 ? (
        <div className="cat-search-chosen">
          <p className="cat-search-chosen-title">Già scelti</p>
          <div className="cat-tiles" role="group" aria-label="Già scelti">
            {chosen.map((slug) => (
              <CategoryTile key={slug} slug={slug} active primary={value[0] === slug && max > 1} disabled={false} onToggle={onToggle} />
            ))}
          </div>
        </div>
      ) : null}
    </>
  );
}

/** "Non c'è il tuo lavoro? Scrivilo": la parola va in Admin, contata solo se ripetuta in più giorni. */
function MissingJob({ query }: { query: string }) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState(query.trim());
  const [sent, setSent] = useState(false);
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  // Dopo "Scrivilo" il fuoco va nel campo che si è appena aperto.
  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);
  if (sent) {
    return (
      <p className="cat-search-missing" role="status">
        Grazie: lo terremo presente per i prossimi mestieri. Intanto scegli quello più vicino al tuo lavoro.
      </p>
    );
  }
  if (!open) {
    return (
      <p className="cat-search-missing">
        Non c&apos;è il tuo lavoro?{" "}
        <button
          type="button"
          className="cat-search-link"
          onClick={() => {
            setTerm(query.trim());
            setOpen(true);
          }}
        >
          Scrivilo
        </button>
      </p>
    );
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (term.trim().length < 3) return;
    countMissingJob(term);
    setSent(true);
  }
  return (
    <form className="cat-search-missing-form" onSubmit={submit}>
      <label htmlFor={inputId}>Che lavoro fai? Una o due parole</label>
      <div className="cat-search-missing-row">
        <input id={inputId} value={term} onChange={(event) => setTerm(event.target.value)} maxLength={40} autoComplete="off" ref={inputRef} />
        <button type="submit" className="cat-search-send" disabled={term.trim().length < 3}>
          Invia
        </button>
      </div>
    </form>
  );
}
