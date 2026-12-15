import type { ProfessionalCategorySlug } from "./categories";

/**
 * Tipi e testo del perché di "Cerca il tuo lavoro", in un file a parte da
 * `tradeSearch.ts`: le schede lo importano subito, mentre l'indice (con il
 * dizionario) arriva solo al primo tocco del campo
 * (docs/changelog/2026-12-15-cerca-il-tuo-lavoro.md).
 */

export type TradeSearchKind = "nome" | "altro-nome" | "specializzazione" | "prestazione" | "attivita" | "problema";

export type TradeSearchResult = {
  slug: ProfessionalCategorySlug;
  kind: TradeSearchKind;
  /** La parola o il nome che ha fatto trovare il mestiere ("stagnaro", "Porte blindate e porte interne"). */
  matched: string;
};

/** Il perché sotto il mestiere trovato, in una riga ("Si chiama anche stagnaro"); null per il nome stesso. */
export function tradeSearchReason(result: TradeSearchResult): string | null {
  switch (result.kind) {
    case "nome":
      return null;
    case "altro-nome":
      return `Si chiama anche ${result.matched.toLowerCase()}`;
    case "specializzazione":
      return `Specializzazione: ${result.matched}`;
    case "prestazione":
      return `Prestazione: ${result.matched}`;
    case "attivita":
      return `Attività: ${result.matched}`;
    case "problema":
      return "Di solito se ne occupa";
  }
}
