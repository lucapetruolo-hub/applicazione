"use client";

import { memo, useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { GuidedRequestCard } from "./GuidedRequestCard";

type CardProps = ComponentProps<typeof GuidedRequestCard>;
type Props = CardProps & {
  /** Orologio al minuto della pagina: solo per ridisegnare la scheda quando cambia (orari "fra 2 ore"). */
  clock: number;
};

/**
 * Le schede di "Le mie richieste" si ridisegnano solo quando cambia qualcosa
 * che le riguarda (docs/changelog/2026-12-09-le-mie-richieste-leggera.md).
 * All'apertura la pagina si aggiorna 5-6 volte (richieste, lavori, notifiche,
 * cose da fare) e ogni volta ridisegnava tutte le schede: circa 380 ms su un
 * telefono lento, la causa principale della lentezza.
 *
 * Le funzioni passate dalla pagina cambiano a ogni giro: qui diventano
 * stabili e chiamano sempre l'ultima versione, così la scheda non resta mai
 * con uno stato vecchio. Gli elenchi ricreati a ogni giro (per esempio con
 * `filter`) contano come uguali se hanno gli stessi elementi.
 */
/** Le funzioni che la pagina passa alla scheda: qui diventano stabili. */
const CALLBACKS = [
  "onChanged",
  "onAcceptQuote",
  "onToggle",
  "onChatAutoOpenHandled",
  "onAutoEditHandled",
  "onAutoDocumentsHandled",
  "onAutoRescheduleHandled",
  "onMarkedRead",
] as const satisfies readonly (keyof CardProps)[];
type Callbacks = Pick<CardProps, (typeof CALLBACKS)[number]>;

export function StableGuidedRequestCard({ clock, ...props }: Props) {
  const latest = useRef<CardProps>(props);
  // Aggiornata dopo ogni disegno, prima degli effetti della scheda: le
  // funzioni stabili chiamano sempre l'ultima versione passata dalla pagina.
  useLayoutEffect(() => {
    latest.current = props;
  });
  const [stable] = useState(() => {
    const call =
      (key: (typeof CALLBACKS)[number]) =>
      (...args: unknown[]) =>
        (latest.current[key] as ((...a: unknown[]) => unknown) | undefined)?.(...args);
    return Object.fromEntries(CALLBACKS.map((key) => [key, call(key)])) as unknown as Required<Callbacks>;
  });
  const callbacks = {} as Callbacks;
  for (const key of CALLBACKS) {
    // Una funzione facoltativa assente resta assente (la scheda decide da sé cosa mostrare).
    if (props[key]) (callbacks as Record<string, unknown>)[key] = stable[key];
  }
  return <MemoCard {...props} {...callbacks} clock={clock} />;
}

const MemoCard = memo(function MemoCard({ clock: _clock, ...props }: Props) {
  return <GuidedRequestCard {...props} />;
}, sameProps);

function sameProps(a: Props, b: Props): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) {
    const x = (a as unknown as Record<string, unknown>)[key];
    const y = (b as unknown as Record<string, unknown>)[key];
    if (Object.is(x, y)) continue;
    if (Array.isArray(x) && Array.isArray(y) && x.length === y.length && x.every((item, i) => Object.is(item, y[i]))) continue;
    return false;
  }
  return true;
}
