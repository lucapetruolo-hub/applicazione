"use client";

import { professionalPath } from "@professionisti/shared";
import { useEffect, useRef, useState, type TouchEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { Avatar, BadgeInfo, Icon, Rating, Section, brand } from "@professionisti/ui";
import { apiClient } from "@/lib/apiClient";
import { usePrefersReducedMotion } from "@/lib/useMediaQuery";
import { CategoryIcon, CATEGORY_ACCENT } from "./icons/CategoryIcons";
import { PhotoLightbox } from "./PhotoLightbox";
import text from "./RecentReviews.module.css";

type RecentReview = {
  id: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  /** Foto del cliente già controllate (solo immagini), docs/changelog/2026-11-19-foto-recensioni-in-home.md. */
  photoUrls?: string[];
  clientName: string;
  professional: { id: string; businessName: string; categoryLabel: string; categorySlug: string; city: string; imageUrl: string | null };
};

// Ogni quanto passa da sola alla recensione successiva.
const ROTATE_MS = 6000;
// Spostamento orizzontale minimo del dito per cambiare recensione.
const SWIPE_MIN_PX = 50;
// Sotto questo numero di recensioni la media non dice ancora molto: non la
// mostriamo (docs/CHANGELOG.md §232).
const MIN_REVIEWS_FOR_AVERAGE = 10;
// Miniature delle foto del cliente sotto la recensione: oltre, "+N" sull'ultima.
const MAX_THUMBS = 3;

const FALLBACK_ACCENT = { bg: "#E4E2DE", fg: "#45423D" };

function accentFor(slug: string) {
  return CATEGORY_ACCENT[slug as keyof typeof CATEGORY_ACCENT] ?? FALLBACK_ACCENT;
}

function timeAgo(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  const rtf = new Intl.RelativeTimeFormat("it", { numeric: "auto" });
  if (days < 7) return rtf.format(-days, "day");
  if (days < 30) return rtf.format(-Math.floor(days / 7), "week");
  if (days < 365) return rtf.format(-Math.floor(days / 30), "month");
  return rtf.format(-Math.floor(days / 365), "year");
}

/**
 * Riprova sociale reale in home: le ultime 6 recensioni pubbliche da 3
 * stelle in su, con un testo e di professionisti non in pausa
 * (GET /reviews/recent). Sotto il titolo la media vera di tutte le
 * recensioni, da 10 in su (`summary`, da GET /stats/platform). Mai una recensione inventata: se non ce ne
 * sono, la sezione non compare.
 *
 * "Recensione in primo piano" (idea B scelta dall'utente, docs/CHANGELOG.md
 * §232): una recensione grande che cambia da sola ogni 6 secondi e, da
 * computer, l'elenco delle altre a destra da scegliere col clic. Sostituisce
 * la striscia che scorreva da sola: niente più scorrimento orizzontale,
 * quindi niente più spostamenti con la rotellina del mouse.
 *
 * Il giro automatico si ferma con il mouse o il focus della tastiera sulla
 * sezione e non parte con `prefers-reduced-motion`. Quando riparte,
 * ricomincia da capo i 6 secondi della recensione mostrata (`cycle`), così
 * la barra di avanzamento e il timer restano allineati.
 */
export function RecentReviews({
  summary,
  onCount,
}: {
  summary: { count: number; average: number } | null;
  /** Quante recensioni sono arrivate: la home cambia il titolo della sezione (docs/changelog/2026-11-08-trasparenza-chiara-prezzi-in-arrivo.md). */
  onCount?: (count: number) => void;
}) {
  // Fuori da React Compiler: usa `<style jsx>` (docs/CHANGELOG.md §345).
  "use no memo";
  const [reviews, setReviews] = useState<RecentReview[] | null>(null);
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [cycle, setCycle] = useState(0);
  const [lightbox, setLightbox] = useState<{ photos: string[]; index: number } | null>(null);
  const reducedMotion = usePrefersReducedMotion();
  const rootRef = useRef<HTMLDivElement>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    apiClient
      .getRecentReviews()
      // Anche il server le esclude: qui resta solo il controllo sugli spazi.
      .then((items) => {
        const withText = items.filter((item) => item.comment?.trim());
        setReviews(withText);
        onCount?.(withText.length);
      })
      .catch(() => {
        setReviews([]);
        onCount?.(0);
      });
    // Solo al primo caricamento: onCount non deve rifare la richiesta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const count = reviews?.length ?? 0;
  // Con le foto aperte in grande la recensione non cambia sotto.
  const rotating = count > 1 && !paused && !reducedMotion && !lightbox;

  useEffect(() => {
    if (!rotating) return undefined;
    const timeout = setTimeout(() => setActive((i) => (i + 1) % count), ROTATE_MS);
    return () => clearTimeout(timeout);
  }, [rotating, active, cycle, count]);

  if (!reviews || reviews.length === 0) return null;

  const review = reviews[Math.min(active, reviews.length - 1)];
  if (!review) return null;
  const profileHref = professionalPath(review.professional);
  const accent = accentFor(review.professional.categorySlug);
  const photos = review.photoUrls ?? [];

  function select(index: number) {
    setActive(index);
    setCycle((c) => c + 1);
  }

  // Da telefono si cambia recensione scorrendo col dito (docs/CHANGELOG.md
  // §232): solo un gesto più orizzontale che verticale, così lo scorrimento
  // della pagina resta com'è.
  function onTouchStart(e: TouchEvent) {
    const touch = e.touches[0];
    touchStartRef.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
  }

  function onTouchEnd(e: TouchEvent) {
    const start = touchStartRef.current;
    const touch = e.changedTouches[0];
    touchStartRef.current = null;
    if (!start || !touch || count < 2) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dx) <= Math.abs(dy)) return;
    select((active + (dx < 0 ? 1 : -1) + count) % count);
  }

  function pause() {
    setPaused(true);
  }

  function resume() {
    setPaused(false);
    setCycle((c) => c + 1);
  }

  return (
    // Senza un titolo suo: in home stava sotto "Cosa dicono i clienti." e i
    // due titoli di seguito dicevano la stessa cosa
    // (docs/changelog/2026-12-16-migliorie-giro-pagine.md). Restano le
    // recensioni da 4 stelle in su, decisione di Luca.
    <Section
      lead={
        summary && summary.count >= MIN_REVIEWS_FOR_AVERAGE
          ? `★ ${summary.average.toLocaleString("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} su 5 · ${summary.count} recensioni`
          : undefined
      }
      maxWidth={1160}
    >
      {/* Mostrare solo le migliori si può se è scritto accanto (linee guida AGCM, delibera 32067 del 13/10/2026,
          docs/changelog/2026-12-23-testi-chiesti-dal-legale.md). La media qui sopra le conta tutte. */}
      <p className="rr-note" data-testid="recensioni-scelte">
        Qui vedi le recensioni da 4 stelle in su. Le trovi tutte sui profili.
      </p>
      <div
        ref={rootRef}
        role="group"
        aria-label="Recensioni dei clienti"
        className={`rr-b${count > 1 ? " rr-b--list" : ""}`}
        onMouseEnter={pause}
        onMouseLeave={resume}
        onFocus={pause}
        onBlur={(e) => {
          if (!rootRef.current?.contains(e.relatedTarget as Node | null)) resume();
        }}
      >
        <article
          key={`${review.id}-${active}`}
          className="rr-feature"
          aria-live={rotating ? "off" : "polite"}
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
        >
          {/* Senza foto niente riquadro vuoto (docs/CHANGELOG.md §349): un
              rettangolo di 220 px con una piccola icona sembrava un'immagine
              rotta; l'iniziale colorata sta accanto al nome, in fondo. */}
          {review.professional.imageUrl ? (
            <Link href={profileHref} className="rr-feature-photo" aria-label={review.professional.businessName} style={{ backgroundColor: accent.bg }}>
              <Image src={review.professional.imageUrl} alt="" fill sizes="(min-width: 700px) 220px, 100vw" style={{ objectFit: "cover" }} />
            </Link>
          ) : null}

          <div className="rr-feature-body">
            <Rating value={review.rating} size={18} />
            <p className="rr-quote">&ldquo;{review.comment ?? ""}&rdquo;</p>
            <div className={`is_View ${text.byline}`}>
              <span className={`is_Text ${text.muted}`}>
                {review.clientName} · {timeAgo(review.createdAt)}
              </span>
              <BadgeInfo info="confirmedJob">
                <div className={`is_View ${text.confirmed}`}>
                  <Icon name="badge-check" size={13} color={brand.verificato} strokeWidth={2} />
                  <span className={`is_Text ${text.confirmedLabel}`}>Lavoro fatto tramite il sito</span>
                </div>
              </BadgeInfo>
            </div>

            {/* Foto del cliente (docs/changelog/2026-11-19-foto-recensioni-in-home.md):
                solo quelle controllate da Haiku; senza foto la scheda resta com'era. */}
            {photos.length > 0 ? (
              <div className="rr-photos">
                {photos.slice(0, MAX_THUMBS).map((url, index) => {
                  const extra = index === MAX_THUMBS - 1 ? photos.length - MAX_THUMBS : 0;
                  return (
                    <button
                      key={url}
                      type="button"
                      className="rr-thumb"
                      onClick={() => setLightbox({ photos, index })}
                      aria-label={`Ingrandisci foto ${index + 1} di ${photos.length} del cliente`}
                    >
                      <Image src={url} alt="" fill sizes="72px" style={{ objectFit: "cover" }} />
                      {extra > 0 ? (
                        <span className="rr-thumb-more" aria-hidden="true">
                          +{extra}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
                <span className={`is_Text ${text.photosLabel}`}>Foto del cliente</span>
              </div>
            ) : null}

            <div className="rr-feature-foot">
              <div className={`is_View ${text.pro}`}>
                {!review.professional.imageUrl ? (
                  <span className="rr-initial" style={{ backgroundColor: accent.bg, color: accent.fg }} aria-hidden="true">
                    {review.professional.businessName.trim().charAt(0).toUpperCase()}
                  </span>
                ) : null}
                <div className={`is_View ${text.proText}`}>
                  <span className={`is_Text font_heading ${text.proName} ${text.oneLine}`}>{review.professional.businessName}</span>
                  <span className={`is_Text ${text.muted} ${text.oneLine}`}>
                    {review.professional.categoryLabel} · {review.professional.city}
                  </span>
                </div>
              </div>
              <Link href={profileHref} className="rr-cta">
                Vedi profilo
              </Link>
            </div>

            {count > 1 ? (
              <div className="rr-progress" aria-hidden="true">
                <span key={`${active}-${cycle}`} className={`rr-progress-bar${rotating ? "" : " rr-progress-bar--still"}`} />
              </div>
            ) : null}
          </div>
        </article>

        {count > 1 ? (
          <>
            <ul className="rr-list" aria-label="Altre recensioni">
              {reviews.map((item, index) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`rr-item${index === active ? " rr-item--active" : ""}`}
                    aria-pressed={index === active}
                    onClick={() => select(index)}
                  >
                    <ReviewAvatar review={item} />
                    <span className="rr-item-text">
                      <span className={`is_Text ${text.itemName} ${text.oneLine}`}>{item.professional.businessName}</span>
                      <span className={`is_Text ${text.itemQuote} ${text.oneLine}`}>&ldquo;{item.comment ?? ""}&rdquo;</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>

            <div className="rr-dots">
              {reviews.map((item, index) => (
                <button
                  key={item.id}
                  type="button"
                  className={`rr-dot${index === active ? " rr-dot--active" : ""}`}
                  aria-label={`Recensione ${index + 1} di ${count}`}
                  aria-pressed={index === active}
                  onClick={() => select(index)}
                />
              ))}
            </div>
          </>
        ) : null}
      </div>

      {lightbox ? <PhotoLightbox photos={lightbox.photos} initialIndex={lightbox.index} onClose={() => setLightbox(null)} /> : null}

      <style jsx>{`
        .rr-note {
          margin: 0;
          font-size: 16px;
          color: ${brand.grafite70};
        }
        .rr-b {
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          gap: 16px;
          width: 100%;
        }
        @media (min-width: 900px) {
          .rr-b--list {
            grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr);
            gap: 20px;
          }
        }
        .rr-feature {
          display: flex;
          flex-direction: column;
          background: ${brand.calce};
          border-radius: 28px;
          overflow: hidden;
          min-width: 0;
          animation: rr-fade 420ms ease both;
          /* Lo scorrimento orizzontale col dito lo gestiamo noi (cambio di
             recensione): senza, il browser lo usa per "indietro". */
          touch-action: pan-y;
        }
        @media (min-width: 700px) {
          .rr-feature {
            flex-direction: row;
            min-height: 300px;
          }
        }
        @keyframes rr-fade {
          from {
            opacity: 0;
          }
          to {
            opacity: 1;
          }
        }
        .rr-b :global(.rr-feature-photo) {
          position: relative;
          display: block;
          flex-shrink: 0;
          height: 120px;
          overflow: hidden;
        }
        @media (min-width: 700px) {
          .rr-b :global(.rr-feature-photo) {
            width: 220px;
            height: auto;
          }
        }
        .rr-initial {
          width: 40px;
          height: 40px;
          border-radius: 999px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          font-family: var(--font-display), sans-serif;
          font-weight: 700;
          font-size: 17px;
        }
        .rr-feature-body {
          display: flex;
          flex-direction: column;
          gap: 14px;
          flex: 1;
          min-width: 0;
          padding: 24px;
        }
        @media (min-width: 700px) {
          .rr-feature-body {
            padding: 30px 34px;
          }
        }
        .rr-quote {
          margin: 0;
          font-size: 19px;
          line-height: 1.45;
          font-weight: 600;
          color: ${brand.grafite};
          display: -webkit-box;
          -webkit-line-clamp: 5;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
        @media (min-width: 700px) {
          .rr-quote {
            font-size: 22px;
          }
        }
        .rr-photos {
          display: flex;
          align-items: center;
          gap: 8px;
          min-width: 0;
        }
        .rr-thumb {
          position: relative;
          flex-shrink: 0;
          width: 64px;
          height: 64px;
          padding: 0;
          border: none;
          border-radius: 10px;
          overflow: hidden;
          background: ${brand.filetto};
          cursor: zoom-in;
        }
        .rr-thumb:focus-visible {
          outline: 2px solid ${brand.cianografiaPieno};
          outline-offset: 2px;
        }
        @media (min-width: 700px) {
          .rr-thumb {
            width: 72px;
            height: 72px;
          }
        }
        .rr-thumb-more {
          position: absolute;
          inset: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          background: rgba(15, 59, 59, 0.55);
          color: #fff;
          font-weight: 700;
          font-size: 16px;
        }
        .rr-feature-foot {
          margin-top: auto;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
        }
        .rr-b :global(.rr-cta) {
          flex-shrink: 0;
          background: ${brand.cianografiaPieno};
          color: ${brand.calce};
          font-weight: 700;
          font-size: 14px;
          padding: 10px 18px;
          border-radius: 999px;
          text-decoration: none;
        }
        .rr-progress {
          height: 4px;
          border-radius: 2px;
          background: ${brand.filetto};
          overflow: hidden;
        }
        .rr-progress-bar {
          display: block;
          height: 100%;
          background: ${brand.cianografiaPieno};
          transform-origin: left center;
          animation: rr-progress ${ROTATE_MS}ms linear both;
        }
        .rr-progress-bar--still {
          animation: none;
          transform: scaleX(0);
        }
        @keyframes rr-progress {
          from {
            transform: scaleX(0);
          }
          to {
            transform: scaleX(1);
          }
        }
        .rr-list {
          display: none;
          list-style: none;
          margin: 0;
          padding: 0;
          flex-direction: column;
          gap: 8px;
        }
        .rr-item {
          display: flex;
          align-items: center;
          gap: 12px;
          width: 100%;
          text-align: left;
          padding: 9px 12px;
          border: none;
          border-radius: 16px;
          background: rgba(255, 255, 255, 0.55);
          cursor: pointer;
          font: inherit;
          transition: background-color 160ms ease, box-shadow 160ms ease;
        }
        .rr-item:hover {
          background: ${brand.calce};
        }
        .rr-item--active {
          background: ${brand.calce};
          box-shadow: inset 0 0 0 2px ${brand.cianografia};
        }
        .rr-item-text {
          display: flex;
          flex-direction: column;
          min-width: 0;
        }
        .rr-dots {
          display: flex;
          justify-content: center;
          gap: 2px;
        }
        @media (min-width: 900px) {
          .rr-list {
            display: flex;
          }
          .rr-dots {
            display: none;
          }
        }
        .rr-dot {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 24px;
          height: 24px;
          padding: 0;
          border: none;
          background: none;
          cursor: pointer;
        }
        .rr-dot::after {
          content: "";
          width: 8px;
          height: 8px;
          border-radius: 4px;
          background: #e6cfb2;
          transition: width 200ms ease, background-color 200ms ease;
        }
        .rr-dot--active::after {
          width: 22px;
          background: ${brand.cianografiaPieno};
        }
      `}</style>
    </Section>
  );
}

function ReviewAvatar({ review }: { review: RecentReview }) {
  if (review.professional.imageUrl) {
    return <Avatar name={review.professional.businessName} imageUrl={review.professional.imageUrl} size={40} />;
  }
  const accent = accentFor(review.professional.categorySlug);
  return (
    <div className={`is_View ${text.categoryAvatar}`} style={{ backgroundColor: accent.bg }}>
      <CategoryIcon slug={review.professional.categorySlug} size={20} color={accent.fg} />
    </div>
  );
}
