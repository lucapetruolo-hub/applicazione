/**
 * Punteggio delle recensioni che ordina i risultati della ricerca
 * (docs/changelog/2026-12-17-punteggio-recensioni.md, scelta di Luca):
 * una media pesata in cui ogni profilo parte come se avesse già
 * REVIEW_SCORE_PRIOR_COUNT recensioni da REVIEW_SCORE_PRIOR_STARS stelle.
 * Così poche recensioni pesano meno di tante (1 da 5 stelle vale meno di 40
 * da 4,9) e chi non ne ha ancora parte da 4: dopo chi le ha buone, prima di
 * chi le ha cattive.
 *
 * Serve solo per l'ordine: le schede mostrano sempre la media vera.
 * Lo stesso conto, con le stesse operazioni nello stesso ordine, è nella
 * query di ProfessionalsService.searchPageInDatabase: se cambia qui, cambia
 * anche lì, e cambia il testo "Come è ordinato l'elenco".
 */
export const REVIEW_SCORE_PRIOR_COUNT = 5;
export const REVIEW_SCORE_PRIOR_STARS = 4;

/** `rating` è la media salvata nel profilo (un decimale), `reviewCount` le recensioni visibili. */
export function reviewScore(rating: number | null, reviewCount: number): number {
  const stars = reviewCount > 0 && rating !== null ? rating * reviewCount : 0;
  return (REVIEW_SCORE_PRIOR_COUNT * REVIEW_SCORE_PRIOR_STARS + stars) / (REVIEW_SCORE_PRIOR_COUNT + reviewCount);
}
