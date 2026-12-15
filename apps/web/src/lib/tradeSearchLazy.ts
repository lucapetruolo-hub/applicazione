import { useEffect, useState } from "react";

/**
 * Indice di "Cerca il tuo lavoro" (nomi, specializzazioni, prestazioni,
 * attività ISTAT) più il dizionario dei problemi, scaricati al primo tocco
 * del campo e non con la pagina, come il dizionario di `problemMatchLazy.ts`
 * (docs/changelog/2026-12-15-cerca-il-tuo-lavoro.md): chi non cerca non paga
 * niente in velocità.
 */
export type TradeSearcher = typeof import("./tradeSearchData").searchTradesWithDictionary;

let loaded: TradeSearcher | null = null;
let pending: Promise<TradeSearcher> | null = null;

export function loadTradeSearch(): Promise<TradeSearcher> {
  pending ??= import("./tradeSearchData").then(
    (module) => (loaded = module.searchTradesWithDictionary),
    (error: unknown) => {
      // Rete caduta: al prossimo tocco si riprova.
      pending = null;
      throw error;
    },
  );
  return pending;
}

/** La ricerca, o `null` finché non è arrivata; parte con `start()` (primo tocco del campo) o subito con `eager`. */
export function useTradeSearch(eager = false): { search: TradeSearcher | null; start: () => void } {
  const [search, setSearch] = useState<TradeSearcher | null>(() => loaded);
  const [wanted, setWanted] = useState(eager);
  useEffect(() => {
    if (search || !wanted) return;
    let active = true;
    loadTradeSearch().then(
      (found) => {
        if (active) setSearch(() => found);
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [search, wanted]);
  return { search, start: () => setWanted(true) };
}
