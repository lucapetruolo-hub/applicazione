/// <reference lib="dom" />
import { brand, motionEasing, motionFast } from "./tokens";

/**
 * Fumetto comune a BadgeInfo (il significato dei bollini) e InfoTip (la "i"
 * delle spiegazioni): stesso aspetto e stessa posizione, così in tutto il sito
 * una spiegazione che si apre ha una forma sola
 * (docs/changelog/2026-12-17-spiegazioni-dietro-la-i.md).
 */
export const BUBBLE_GAP = 8;
export const BUBBLE_EDGE = 16;
export const BUBBLE_WIDTH = 288;

export type BubblePlace = { left: number; top: number; arrowLeft: number; below: boolean };

export const BUBBLE_CSS = `
.badge-info-pop{position:fixed;z-index:1100;box-sizing:border-box;padding:12px 14px;border-radius:16px;background:${brand.calce};color:${brand.grafite};box-shadow:0 10px 30px rgba(43,32,19,.16),0 1px 3px rgba(43,32,19,.10);font-size:14px;line-height:1.45;text-align:left;animation:badge-info-in ${motionFast} ${motionEasing}}
.badge-info-pop strong{display:block;font-weight:700;margin-bottom:2px}
.badge-info-pop small{display:block;margin-top:6px;font-size:13px;color:${brand.grafite70}}
.badge-info-pop:focus{outline:none}
.badge-info-pop:focus-visible{outline:2px solid ${brand.cianografiaScuro};outline-offset:2px}
.badge-info-arrow{position:absolute;width:12px;height:12px;background:${brand.calce};transform:rotate(45deg);border-radius:2px}
@keyframes badge-info-in{from{opacity:0;transform:translateY(-2px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){.badge-info-pop{animation:none}}
`;

export function bubbleWidth(): number {
  return Math.min(BUBBLE_WIDTH, document.documentElement.clientWidth - BUBBLE_EDGE * 2);
}

/** Sotto l'elemento se c'è posto, altrimenti sopra; mai fuori dallo schermo ai lati. */
export function bubblePlace(trigger: HTMLElement, pop: HTMLElement | null): BubblePlace {
  const rect = trigger.getBoundingClientRect();
  const vw = document.documentElement.clientWidth;
  const width = bubbleWidth();
  const height = pop?.offsetHeight ?? 0;
  const center = rect.left + rect.width / 2;
  const left = Math.min(Math.max(center - width / 2, BUBBLE_EDGE), vw - BUBBLE_EDGE - width);
  const below = rect.bottom + BUBBLE_GAP + height <= window.innerHeight - BUBBLE_EDGE || rect.top - BUBBLE_GAP - height < BUBBLE_EDGE;
  return {
    left,
    top: below ? rect.bottom + BUBBLE_GAP : rect.top - BUBBLE_GAP - height,
    arrowLeft: Math.min(Math.max(center - left - 6, 14), width - 26),
    below,
  };
}
