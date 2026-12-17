/// <reference lib="dom" />
"use client";

import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { BADGE_INFO, type BadgeInfoKey } from "./badgeInfo";
import { BUBBLE_CSS, BUBBLE_WIDTH, bubblePlace, bubbleWidth, type BubblePlace } from "./bubble.web";
import { brand } from "./tokens";

export type BadgeInfoProps = {
  info: BadgeInfoKey;
  children: ReactNode;
};

// Stile del fumetto e del contorno da tastiera: un solo blocco, aggiunto da
// React nel <head> una volta sola anche con molti badge nella pagina. Il
// fumetto è lo stesso della "i" delle spiegazioni (bubble.web.ts).
const OPEN_DELAY_MS = 120;
const CLOSE_DELAY_MS = 180;
const CSS = `
.badge-info{all:unset;display:inline-flex;max-width:100%;cursor:help;border-radius:999px;-webkit-tap-highlight-color:transparent}
.badge-info:focus-visible{outline:2px solid ${brand.cianografiaScuro};outline-offset:2px}
${BUBBLE_CSS}`;

/**
 * Badge del professionista con il suo significato in un fumetto
 * (docs/CHANGELOG.md §338): si apre passando col mouse, toccando il badge
 * da telefono o raggiungendolo col tasto Tab; si chiude con Esc, toccando
 * altrove o allontanando il mouse. Il mouse può spostarsi sul fumetto senza
 * chiuderlo (WCAG 1.4.13). Il clic sul badge non apre la scheda che lo
 * contiene. Il lettore di schermo legge sempre la descrizione, anche a
 * fumetto chiuso.
 */
export function BadgeInfo({ info, children }: BadgeInfoProps) {
  const { title, text, note } = BADGE_INFO[info];
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPointer = useRef<string>("mouse");
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<BubblePlace | null>(null);

  const clearTimer = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const hide = useCallback(() => {
    clearTimer();
    setOpen(false);
    setPlace(null);
  }, []);
  const later = (next: boolean, ms: number) => {
    clearTimer();
    timer.current = setTimeout(() => (next ? setOpen(true) : hide()), ms);
  };

  const position = useCallback(() => {
    if (triggerRef.current) setPlace(bubblePlace(triggerRef.current, popRef.current));
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") hide();
    };
    const onOutside = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!triggerRef.current?.contains(target) && !popRef.current?.contains(target)) hide();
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
  }, [open, position, hide]);

  useEffect(() => clearTimer, []);

  const hoverHandlers = {
    onPointerEnter: (e: { pointerType: string }) => {
      if (e.pointerType === "mouse") later(true, OPEN_DELAY_MS);
    },
    onPointerLeave: (e: { pointerType: string }) => {
      if (e.pointerType === "mouse") later(false, CLOSE_DELAY_MS);
    },
  };

  const popStyle: CSSProperties = place
    ? { left: place.left, top: place.top, width: bubbleWidth() }
    : { left: -9999, top: 0, width: BUBBLE_WIDTH, visibility: "hidden" };

  return (
    <>
      <style href="badge-info" precedence="default">
        {CSS}
      </style>
      <button
        ref={triggerRef}
        type="button"
        className="badge-info"
        aria-describedby={id}
        {...hoverHandlers}
        onPointerDown={(e) => {
          lastPointer.current = e.pointerType;
          // Il badge sta spesso dentro una scheda cliccabile: niente pressione della scheda.
          e.stopPropagation();
        }}
        onFocus={(e) => {
          if (!e.currentTarget.matches(":focus-visible")) return;
          clearTimer();
          setOpen(true);
        }}
        onBlur={() => later(false, CLOSE_DELAY_MS)}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          clearTimer();
          // Da telefono il tocco apre e richiude; col mouse il clic lo tiene aperto.
          if (lastPointer.current !== "mouse" && open) hide();
          else setOpen(true);
        }}
      >
        {children}
        {/* Nascosta: fuori dal nome del pulsante (altrimenti il lettore la
            legge due volte), ma aria-describedby la legge lo stesso. */}
        <span id={id} hidden>
          {`${text}${note ? ` ${note}` : ""}`}
        </span>
      </button>
      {open
        ? createPortal(
            <div
              ref={(node) => {
                popRef.current = node;
                // Misura il fumetto appena c'è, prima che si veda (parte nascosto).
                if (node && !place) position();
              }}
              className="badge-info-pop" aria-hidden="true" style={popStyle} {...hoverHandlers} onPointerEnter={() => clearTimer()}>
              {place ? <span className="badge-info-arrow" style={{ left: place.arrowLeft, [place.below ? "top" : "bottom"]: -5 }} /> : null}
              <strong>{title}</strong>
              {text}
              {note ? <small>{note}</small> : null}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
