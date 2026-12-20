import { useEffect, useState } from "react";

/**
 * Dizionario dei problemi ("rubinetto" → idraulico, avvisi di sicurezza,
 * ~70 KB) scaricato al primo tocco di un campo e non con la pagina, come
 * l'elenco dei comuni (`comuniLazy.ts`,
 * docs/changelog/2026-12-10-dizionario-al-primo-tocco.md): per scrivere un
 * problema bisogna prima toccare il campo, quindi arriva in tempo.
 */
export type ProblemMatcher = typeof import("./problemMatchData").matchProblem;
/** Il mestiere di un nome scritto per intero ("parquettista" → falegname), arriva con il dizionario. */
export type TradeNameMatcher = typeof import("./problemMatchData").tradeByName;

let loaded: ProblemMatcher | null = null;
let loadedTradeName: TradeNameMatcher | null = null;
let pending: Promise<ProblemMatcher> | null = null;

export function loadProblemMatch(): Promise<ProblemMatcher> {
  pending ??= import("./problemMatchData").then(
    (module) => {
      loadedTradeName = module.tradeByName;
      return (loaded = module.matchProblem);
    },
    (error: unknown) => {
      // Rete caduta: al prossimo tentativo si riprova.
      pending = null;
      throw error;
    },
  );
  return pending;
}

/** Il riconoscimento dei nomi dei mestieri, che arriva insieme al dizionario. */
export async function loadTradeName(): Promise<TradeNameMatcher> {
  await loadProblemMatch();
  return loadedTradeName!;
}

/** Già arrivato con il dizionario, o `null`: per chi ha già in mano il dizionario da `useProblemMatch`. */
export function tradeNameMatcher(): TradeNameMatcher | null {
  return loadedTradeName;
}

/**
 * Il dizionario, o `null` finché non è arrivato. Con `eager` si scarica subito
 * (per esempio quando il campo arriva già scritto); altrimenti al primo campo
 * toccato della pagina.
 */
export function useProblemMatch(eager = false): ProblemMatcher | null {
  const [matcher, setMatcher] = useState<ProblemMatcher | null>(() => loaded);
  useEffect(() => {
    if (matcher) return;
    let active = true;
    const start = () => {
      loadProblemMatch().then(
        (match) => {
          if (active) setMatcher(() => match);
        },
        () => undefined,
      );
    };
    if (eager) {
      start();
      return () => {
        active = false;
      };
    }
    window.addEventListener("focusin", start, { once: true });
    return () => {
      active = false;
      window.removeEventListener("focusin", start);
    };
  }, [matcher, eager]);
  return matcher;
}
