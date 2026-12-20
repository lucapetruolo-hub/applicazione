/// <reference lib="dom" />
"use client";

import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { BUBBLE_CSS, bubblePlace, bubbleWidth, BUBBLE_WIDTH, type BubblePlace } from "./bubble.web";
import { Icon } from "./Icon";
import { brand } from "./tokens";

export type InfoTipProps = {
  /** Di cosa parla la spiegazione, per il lettore di schermo: "Più informazioni: <label>". */
  label: string;
  /** Titolo in grassetto nel fumetto; se manca si usa `label`. */
  title?: string;
  /** Il "come funziona": una o due frasi. */
  children: ReactNode;
  /** Pagina con la spiegazione completa: aggiunge "Scopri di più" in fondo al fumetto. */
  moreHref?: string;
  /** Testo del link alla pagina completa. */
  moreLabel?: string;
  testId?: string;
};

// Il tasto "i": simbolo "info" di 20 px (lo stesso dei pagamenti con la carta), area di tocco di 44 px (prova alla cieca del
// 17/12: "piccola, la prendo a fatica"), stesso verde scuro dei link. Un solo blocco di stile per pagina, anche con molte "i".
const CSS = `${BUBBLE_CSS}
.info-tip{all:unset;position:relative;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;box-sizing:border-box;width:24px;height:24px;margin:0 1px;border-radius:999px;cursor:pointer;vertical-align:-6px;-webkit-tap-highlight-color:transparent}
.info-tip::before{content:"";position:absolute;inset:-11px}
.info-tip[aria-expanded="true"]{background:${brand.gesso}}
.info-tip:focus-visible{outline:2px solid ${brand.cianografiaScuro};outline-offset:2px}
.info-tip-pop{padding-right:44px}
.info-tip-close{all:unset;position:absolute;top:6px;right:6px;display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:999px;color:${brand.grafite70};font:400 22px/1 system-ui,sans-serif;cursor:pointer}
.info-tip-close:focus-visible{outline:2px solid ${brand.cianografiaScuro};outline-offset:1px}
.info-tip-list{margin:4px 0 0;padding-left:18px}.info-tip-list li{margin-top:4px}
.info-tip-more{display:inline-block;margin-top:8px;color:${brand.cianografiaScuro};font-weight:700;text-decoration:underline;text-underline-offset:2px}
`;

const FOCUSABLE = 'a[href],button:not([disabled]),input,select,textarea,[tabindex]:not([tabindex="-1"])';

/**
 * La "i" delle spiegazioni (docs/changelog/2026-12-17-spiegazioni-dietro-la-i.md,
 * scelta di Luca del 17/12/2026): sotto una voce resta al massimo una riga per
 * soldi, tempi e obblighi; il "come funziona" sta qui, in un fumetto che si
 * apre toccando la "i" o premendo Invio/Spazio, mai passando col mouse (da
 * telefono il passaggio non esiste). Il fumetto prende il fuoco, così il
 * lettore di schermo lo legge subito; "Chiudi" (la x), Esc o Tab fuori lo
 * chiudono e il fuoco torna sulla "i"; un tocco fuori lo chiude. La x c'è
 * perché senza, chi usa VoiceOver o ingrandisce non sapeva come chiuderlo
 * (prova alla cieca del 17/12/2026). Stesso aspetto del fumetto dei bollini
 * (BadgeInfo).
 *
 * Mai qui dentro una cifra, una scadenza o un obbligo che serve prima di
 * pagare o di impegnarsi: quelle righe restano scritte nella pagina.
 */
export function InfoTip({ label, title, children, moreHref, moreLabel = "Scopri di più", testId }: InfoTipProps) {
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<BubblePlace | null>(null);

  const position = useCallback(() => {
    if (triggerRef.current) setPlace(bubblePlace(triggerRef.current, popRef.current));
  }, []);

  const close = useCallback((refocus: boolean) => {
    setOpen(false);
    setPlace(null);
    if (refocus) triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close(true);
    };
    const onOutside = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!triggerRef.current?.contains(target) && !popRef.current?.contains(target)) close(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onOutside);
    window.addEventListener("scroll", position, true);
    window.addEventListener("resize", position);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onOutside);
      window.removeEventListener("scroll", position, true);
      window.removeEventListener("resize", position);
    };
  }, [open, position, close]);

  // Appena misurato, il fumetto prende il fuoco: il lettore di schermo ne legge il titolo e il testo.
  useEffect(() => {
    if (open && place) popRef.current?.focus({ preventScroll: true });
  }, [open, place === null]); // eslint-disable-line react-hooks/exhaustive-deps

  const popStyle: CSSProperties = place
    ? { left: place.left, top: place.top, width: bubbleWidth() }
    : { left: -9999, top: 0, width: BUBBLE_WIDTH, visibility: "hidden" };

  return (
    <>
      <style href="info-tip" precedence="default">
        {CSS}
      </style>
      <button
        ref={triggerRef}
        type="button"
        className="info-tip"
        aria-label={`Più informazioni: ${label}`}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        data-testid={testId}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          // Spesso sta dentro una scelta o una scheda cliccabile: il tocco apre solo la spiegazione.
          e.preventDefault();
          e.stopPropagation();
          if (open) close(false);
          else setOpen(true);
        }}
      >
        {/* Lo stesso simbolo di "Come funziona" accanto ai pagamenti con la carta (OnlinePaymentHow). */}
        <span aria-hidden="true" style={{ display: "inline-flex" }}>
          <Icon name="info" size={20} color={brand.cianografiaScuro} strokeWidth={2.2} />
        </span>
      </button>
      {open
        ? createPortal(
            <div
              ref={(node) => {
                popRef.current = node;
                if (node && !place) position();
              }}
              id={id}
              role="dialog"
              aria-label={title ?? label}
              tabIndex={-1}
              className="badge-info-pop info-tip-pop"
              style={popStyle}
              data-testid={testId ? `${testId}-testo` : undefined}
              onKeyDown={(e) => {
                if (e.key !== "Tab") return;
                const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE));
                const first = items[0];
                const last = items[items.length - 1];
                const active = document.activeElement;
                // Tab oltre l'ultimo elemento (o Maiusc+Tab prima del primo): si chiude e si torna alla "i".
                if (items.length === 0 || (!e.shiftKey && active === last) || (e.shiftKey && (active === first || active === e.currentTarget))) {
                  e.preventDefault();
                  close(true);
                }
              }}
            >
              {place ? <span className="badge-info-arrow" aria-hidden="true" style={{ left: place.arrowLeft, [place.below ? "top" : "bottom"]: -5 }} /> : null}
              {/* Il titolo lo dice già il nome della finestra: nascosto al lettore di schermo, che lo leggeva
                  due volte di fila (seconda prova alla cieca del 17/12/2026). */}
              <strong aria-hidden="true">{title ?? label}</strong>
              {children}
              {moreHref ? (
                <>
                  <br />
                  <a className="info-tip-more" href={moreHref}>
                    {moreLabel}
                  </a>
                </>
              ) : null}
              {/* Dopo il testo: il lettore di schermo legge prima la spiegazione, poi "Chiudi". */}
              <button type="button" className="info-tip-close" aria-label="Chiudi" onClick={() => close(true)}>
                <span aria-hidden="true">×</span>
              </button>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
