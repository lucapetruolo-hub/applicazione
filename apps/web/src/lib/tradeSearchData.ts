// Caricato solo da `tradeSearchLazy.ts` con un import dinamico: mai importare
// questo file direttamente (docs/changelog/2026-12-15-cerca-il-tuo-lavoro.md).
import { matchProblem, searchTrades, type TradeSearchResult } from "@professionisti/shared";

/** Ricerca del mestiere con il dizionario dei problemi come ultima risorsa. */
export function searchTradesWithDictionary(query: string): TradeSearchResult[] {
  return searchTrades(query, matchProblem);
}
