"use client";
"use no memo";

import { useEffect, useState, useSyncExternalStore, type FocusEvent, type ReactNode } from "react";
import Link from "next/link";
import { formatServicePrice, shownServicePriceUnit, formatServicePriceRange, serviceNameMatches, priceToolVisible, type ServicePriceIndexEntry } from "@professionisti/shared";
import { Search } from "lucide-react";
import { Section, brand, radiusDoc } from "@professionisti/ui";
import { apiClient } from "@/lib/apiClient";
import { readLastSearchCity } from "@/lib/lastSearchCity";
import { countPriceToolEntry } from "@/lib/siteCounts";
import styles from "./PriceEstimatorTool.module.css";
import { WaitBarSignal } from "@/components/WaitBar";

type PriceEntry = ServicePriceIndexEntry;

/** La città dell'ultima ricerca non cambia mentre si guarda la home. */
const subscribeNothing = () => () => undefined;

/** Indirizzo dell'elenco di chi offre la voce, nella città dell'ultima ricerca se c'è (§398). */
function entryHref(name: string, city: string | null): string {
  const params = new URLSearchParams({ servizio: name });
  if (city) params.set("citta", city);
  return `/cerca?${params.toString()}`;
}

/**
 * Micro-tool "Quanto costa in media" (richiesta esplicita dell'utente):
 * elenco delle prestazioni realmente inserite dai professionisti, visibile
 * subito senza dover scrivere nulla, filtrabile scrivendo — mai un dato
 * finto, il range basso-alto viene da `GET /professionals/services/price-index`
 * (aggregazione reale su `ProfessionalService`, apps/api). Nessuna nuova
 * chiamata ad ogni tasto premuto: un solo fetch iniziale, filtro client-side
 * (stessa scala di lancio già documentata per ListControls/pannello filtri
 * ricerca, CLAUDE.md §23).
 */
// Solo le 10 prestazioni più inserite dai professionisti quando l'elenco è
// a riposo (richiesta esplicita dell'utente) — l'elenco completo, scorribile,
// compare solo quando si clicca nel campo per scrivere (vedi showFullList).
const IDLE_VISIBLE_COUNT = 10;

/**
 * In homepage sotto i prezzi ci sono anche le domande frequenti (`children`),
 * prima sezione a parte (docs/CHANGELOG.md §219).
 */
export function PriceEstimatorTool({ children, initialEntries }: { children?: ReactNode; initialEntries?: PriceEntry[] | null }) {
  // Prezzi già arrivati dal server con la pagina: si leggono subito, anche
  // senza JavaScript e da Google (collaudo N-06,
  // docs/changelog/2026-10-30-velocita-telefono.md). Se il server non li ha
  // avuti, li chiede il browser come prima.
  const [entries, setEntries] = useState<PriceEntry[] | null>(initialEntries ?? null);
  const [query, setQuery] = useState("");
  // Campo attivo (a fuoco) o con del testo scritto: solo in quel caso si
  // apre l'elenco completo scorribile — richiesta esplicita dell'utente
  // ("il resto mettilo solo a comparsa... quando si clicca per scriverci
  // che può scorrere"). Resta espanso finché resta a fuoco o c'è del testo,
  // torna ai primi 10 solo quando si lascia il campo vuoto e senza fuoco.
  // Conta anche il fuoco sulle voci (sono link): passando con Tab dal campo
  // a una voce l'elenco non deve richiudersi sotto il dito.
  const [isFocused, setIsFocused] = useState(false);
  const handleBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsFocused(false);
  };
  const showFullList = isFocused || query.trim().length > 0;
  // Città dell'ultima ricerca su questo browser: il clic apre già la zona
  // giusta, senza obbligarla (si cambia dalla pagina dei risultati).
  // Letta dopo l'idratazione (sul server non c'è): stesso HTML del server.
  const lastCity = useSyncExternalStore(subscribeNothing, readLastSearchCity, () => null);

  useEffect(() => {
    if (initialEntries) return;
    apiClient
      .getServicePriceIndex()
      .then(setEntries)
      .catch(() => setEntries([]));
  }, [initialEntries]);

  // Nessun dato reale ancora (piattaforma agli inizi, §7): il tool non ha
  // senso da mostrare finché nessun professionista ha inserito un prezzo,
  // stesso principio già seguito per la vetrina professionisti/social proof
  // (mai una sezione vuota o con dati inventati). In quel caso mostriamo un
  // invito utile (richiedi un preventivo) invece di sparire lasciando un
  // vuoto nella pagina — il problema non era il null in sé ma l'effetto
  // "buco bianco" segnalato in audit.
  const isEmpty = entries !== null && entries.length === 0;

  // Con meno di 3 lavori con un prezzo la sezione non si mostra (Luca,
  // 19/11/2026, docs/changelog/2026-11-19-whatsapp-nelle-scritte.md): restano
  // solo le domande. Chi arriva da "Quanto costa un lavoro" (/#quanto-costa)
  // va alla pagina dei prezzi per mestiere invece che su un punto vuoto.
  const hidden = !priceToolVisible(entries);
  useEffect(() => {
    if (!hidden) return;
    const toPrices = () => {
      if (window.location.hash === "#quanto-costa") window.location.replace("/prezzi");
    };
    toPrices();
    window.addEventListener("hashchange", toPrices);
    return () => window.removeEventListener("hashchange", toPrices);
  }, [hidden]);

  // "Più inserite" = da più professionisti diversi (professionalCount) —
  // ordinamento usato solo per l'elenco a riposo (i primi 10), l'elenco
  // completo filtrato dalla ricerca resta nell'ordine restituito dall'API.
  // Prima le voci con i prezzi: sono quelle che rispondono alla domanda.
  const mostAdded = [...(entries ?? [])].sort((a, b) => Number(b.price !== null) - Number(a.price !== null) || b.professionalCount - a.professionalCount);

  // Con le parole di chi scrive: plurali, accenti e sinonimi compresi (docs/changelog/2026-10-28-quanto-costa-sinonimi.md,
  // dalla prova con 5 persone: "perdite" e "imbiancatura" non trovavano nulla).
  const filtered = (entries ?? []).filter((entry) => serviceNameMatches(entry.name, query));
  const visibleEntries = showFullList ? filtered : mostAdded.slice(0, IDLE_VISIBLE_COUNT);

  // Senza prezzi restano le sole domande, senza titolo: tolto lo spazio sopra la loro sezione, che sommato a quello
  // della sezione prima lasciava un vuoto di 112 px da telefono e 128 da computer (prova alla cieca e Luca,
  // 20/12/2026, docs/changelog/2026-12-20-scritte-pagamenti-quinto-giro.md; `.home-faq-alone` in globals.css).
  if (hidden) return children ? <div className="home-faq-alone">{children}</div> : null;

  return (
    // Larga come le altre sezioni della home, con le voci su due colonne da
    // computer (docs/changelog/2026-11-11-home-caroselli-larghi.md): a 780 px
    // il titolo non era allineato agli altri.
    <Section title="Quanto costa in media?" maxWidth={1080}>
      <div className={`is_View ${styles.body}`}>
        <span className={`is_Text ${styles.muted}`}>
          {/* Nessuna cifra finché nessun lavoro ha 3 prezzi (§398): allora la
              riga non promette "prezzi veri" (collaudo N-06). */}
          {isEmpty
            ? "Prezzi veri dei professionisti del sito, mai cifre inventate."
            : entries && entries.length > 0 && !entries.some((entry) => entry.price)
            ? "I lavori offerti dai professionisti del sito: il prezzo medio compare quando almeno 3 lo indicano. Tocca un lavoro per vedere chi lo fa."
            : "Prezzi veri dei professionisti del sito. Tocca un lavoro per vedere chi lo fa."}
        </span>
        {/* Campo e voci in un unico riquadro bianco (Luca: "quella finestra
            non mi convince", §398): si legge come una finestra sola, il campo
            non ha più il bordo nero del fuoco ma un anello verde sul riquadro. */}
        <div className="price-panel" onFocus={() => setIsFocused(true)} onBlur={handleBlur}>
          <label className="price-search">
            <Search size={20} strokeWidth={2} aria-hidden="true" className="price-search-icon" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Es. sostituzione caldaia, tinteggiatura, trasloco..."
              aria-label="Cerca un lavoro per conoscere il prezzo medio"
              className="price-search-input"
              enterKeyHint="go"
              // Invio apre la prima voce trovata (docs/changelog/2026-10-28-quanto-costa-sinonimi.md): chi scrive e preme
              // Invio si aspetta di andare avanti, non che non succeda nulla.
              onKeyDown={(event) => {
                const first = filtered[0];
                if (event.key !== "Enter" || !query.trim() || !first) return;
                event.preventDefault();
                countPriceToolEntry();
                window.location.assign(entryHref(first.name, lastCity));
              }}
            />
          </label>

          {isEmpty ? (
            <div className={`is_View ${styles.message} ${styles.messageWide}`}>
              <span className={`is_Text ${styles.muted}`}>
                {/* Mai nascosta (Luca, 07/11/2026): la sezione dice che i prezzi
                    veri arrivano. Compaiono da soli quando almeno
                    MIN_PROFESSIONALS_FOR_SERVICE_PRICE professionisti veri li
                    indicano (account di prova esclusi), docs/changelog/2026-11-08-trasparenza-chiara-prezzi-in-arrivo.md. */}
                <span className={`is_Text font_body ${styles.strong}`}>Stiamo raccogliendo i prezzi veri dei professionisti.</span>{" "}
                Li pubblichiamo a breve. Intanto un preventivo gratuito ti dice quanto costa il tuo lavoro.
              </span>
              <a
                href="/preventivo"
                style={{
                  display: "inline-block",
                  backgroundColor: brand.cianografiaPieno,
                  color: "#fff",
                  fontWeight: 700,
                  fontSize: 16,
                  padding: "12px 22px",
                  borderRadius: 999,
                  textDecoration: "none",
                }}
              >
                Richiedi un preventivo gratuito
              </a>
            </div>
          ) : entries === null ? (
            <p className="price-message">
              Caricamento...
              <WaitBarSignal />
            </p>
          ) : visibleEntries.length === 0 ? (
            <div className={`is_View ${styles.message}`}>
              <span className={`is_Text ${styles.muted}`}>
                Nessun prezzo ancora per {'"'}
                {query.trim()}
                {'"'}.
              </span>
              {/* Mai un vicolo cieco (docs/changelog/2026-10-28-quanto-costa-sinonimi.md): il preventivo dice il prezzo vero. */}
              <a href={`/preventivo?descrizione=${encodeURIComponent(`${query.trim()}. `)}`} className="price-empty-link">
                Chiedi un preventivo gratuito
              </a>
            </div>
          ) : (
            // Elenco completo scorribile solo da aperto (a fuoco/con testo
            // scritto) — richiesta esplicita dell'utente. A riposo (soli
            // primi 10) non serve scroll, l'elenco è già corto.
            <div className={`is_View ${styles.list} ${showFullList ? styles.listOpen : ""}`}>
              {visibleEntries.map((entry) => (
                // Ogni voce apre i professionisti che offrono quella prestazione
                // (richiesta di Luca, docs/CHANGELOG.md §398).
                <a
                  key={entry.name}
                  href={entryHref(entry.name, lastCity)}
                  className="price-row"
                  aria-label={`${entry.name}, ${entry.price ? `in media ${formatServicePrice(entry.price.medianEurCents, null, entry.price.unit)}, di solito ${formatServicePriceRange(entry.price.lowEurCents, entry.price.highEurCents)}` : "prezzo su preventivo"}: vedi chi lo fa`}
                  // Il clic non toglie il fuoco al campo: l'elenco aperto non si
                  // richiude (e non sposta le voci) tra la pressione e il rilascio.
                  onMouseDown={(event) => event.preventDefault()}
                  // Conteggio anonimo della voce toccata (§399), per l'Andamento del sito.
                  onClick={countPriceToolEntry}
                >
                  <div className={`is_View ${styles.rowText}`}>
                    <span className={`is_Text ${styles.rowName}`}>{entry.name}</span>
                    {/* Sotto i 3 professionisti il numero dice solo quanto è piccola
                      l'offerta: resta la forbice, che è l'informazione utile (§349). */}
                    {entry.professionalCount >= 3 ? (
                      <span className={`is_Text ${styles.small}`}>{entry.professionalCount} professionisti</span>
                    ) : null}
                  </div>
                  <div className={`is_View ${styles.rowPrice}`}>
                    {/* Mediana e intervallo tipico (metà dei professionisti), mai
                        minimo e massimo; sotto i 3 prezzi nessuna cifra (§398). */}
                    {entry.price ? (
                      <div className={`is_View ${styles.priceBox}`}>
                        {/* Unità prima del prezzo (Luca, §399): le cifre restano allineate a destra. */}
                        <span className={`is_Text ${styles.price}`}>
                          {shownServicePriceUnit(entry.price.unit) ? (
                            <span className={`is_Text ${styles.priceUnit}`}>
                              {shownServicePriceUnit(entry.price.unit)}
                              {"\u00A0\u00A0"}
                            </span>
                          ) : null}
                          {formatServicePriceRange(entry.price.medianEurCents, null)}
                        </span>
                        {entry.price.highEurCents > entry.price.lowEurCents ? (
                          <span className={`is_Text ${styles.small}`}>
                            di solito {formatServicePriceRange(entry.price.lowEurCents, entry.price.highEurCents)}
                          </span>
                        ) : null}
                      </div>
                    ) : (
                      <span className={`is_Text ${styles.onRequest}`}>Su preventivo</span>
                    )}
                    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" className="price-row-chevron">
                      <path
                        d="M6 3.5 10.5 8 6 12.5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>
                </a>
              ))}
            </div>
          )}
        </div>
        {/* Le pagine dei prezzi per mestiere (collaudo N-05,
            docs/changelog/2026-10-30-velocita-telefono.md). */}
        <span className="price-index">
          <Link href="/prezzi">Prezzi per mestiere</Link>
        </span>
      </div>
      {children}
      <style jsx>{`
        .price-panel {
          display: flex;
          flex-direction: column;
          background: ${brand.calce};
          border: 1px solid ${brand.filetto};
          border-radius: ${radiusDoc}px;
          box-shadow: var(--card-shadow);
          overflow: hidden;
          transition: box-shadow 0.15s ease, border-color 0.15s ease;
        }
        .price-panel:focus-within {
          border-color: ${brand.cianografia};
          box-shadow: 0 0 0 3px ${brand.cianografiaVelo}, var(--card-shadow);
        }
        .price-search {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 0 18px;
          min-height: 56px;
          border-bottom: 1px solid ${brand.filetto};
          cursor: text;
        }
        .price-panel :global(.price-search-icon) {
          color: ${brand.grafite70};
          flex-shrink: 0;
        }
        .price-search-input {
          flex: 1;
          min-width: 0;
          border: 0;
          outline: none;
          background: transparent;
          padding: 16px 0;
          font-size: 16px;
          font-family: inherit;
          color: ${brand.grafite};
        }
        .price-search-input::placeholder {
          color: ${brand.grafite70};
        }
        .price-message {
          margin: 0;
          padding: 18px;
          font-size: 16px;
          color: ${brand.grafite70};
        }
        .price-empty-link {
          display: inline-flex;
          align-items: center;
          min-height: 44px;
          font-size: 16px;
          font-weight: 700;
          color: ${brand.cianografiaScuro};
          text-decoration: underline;
          text-underline-offset: 3px;
        }
        .price-index :global(a) {
          display: inline-flex;
          align-items: center;
          min-height: 44px;
          font-size: 16px;
          font-weight: 700;
          color: ${brand.cianografiaScuro};
          text-decoration: underline;
          text-underline-offset: 3px;
        }
        .price-index :global(a:focus-visible),
        .price-empty-link:focus-visible {
          outline: 2px solid ${brand.cianografiaScuro};
          outline-offset: 2px;
          border-radius: 4px;
        }
        .price-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
          padding: 14px 18px;
          text-decoration: none;
          color: inherit;
          transition: background-color 0.15s ease;
        }
        .price-row + .price-row {
          box-shadow: inset 0 1px 0 ${brand.filetto};
        }
        .price-row:hover {
          background-color: ${brand.cianografiaVelo};
        }
        /* Due colonne da computer (PriceEstimatorTool.module.css): la riga di
           separazione sopra ogni voce tranne le prime due, e una verticale
           tra le colonne. */
        @media (min-width: 900px) {
          .price-row:nth-child(2) {
            box-shadow: inset 1px 0 0 ${brand.filetto};
          }
          .price-row:nth-child(2n + 4) {
            box-shadow: inset 1px 0 0 ${brand.filetto}, inset 0 1px 0 ${brand.filetto};
          }
        }
        .price-row:focus-visible {
          outline: 2px solid ${brand.cianografiaScuro};
          outline-offset: -2px;
        }
        .price-row-chevron {
          color: ${brand.cianografiaScuro};
          transition: transform 0.15s ease;
        }
        @media (hover: hover) and (pointer: fine) {
          .price-row:hover .price-row-chevron {
            transform: translateX(2px);
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .price-panel,
          .price-row,
          .price-row-chevron {
            transition: none;
          }
        }
      `}</style>
    </Section>
  );
}
