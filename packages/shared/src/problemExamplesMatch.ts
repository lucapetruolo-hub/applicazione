import { PROFESSIONAL_CATEGORIES, type ProfessionalCategorySlug } from "./categories";
import { matchProblem } from "./problemMatch";
import { GOOGLE_VOLUME_ORDER, tradeExampleName, type ProblemExample, type ProblemExamplesResponse } from "./problemExamples";

// Le funzioni delle frasi d'esempio che usano il dizionario dei problemi, in un
// file loro: `problemExamples.ts` resta leggero per la home
// (docs/changelog/2026-12-10-dizionario-al-primo-tocco.md).

/** Il mestiere di una frase, solo se il dizionario è sicuro. */
export function describeProblemExample(text: string): ProblemExample {
  const match = matchProblem(text);
  const first = match.outOfService || !match.confident ? undefined : match.categories[0];
  const category = first ? PROFESSIONAL_CATEGORIES.find((item) => item.slug === first.slug) : undefined;
  return { text, categorySlug: category?.slug ?? null, categoryLabel: category?.label ?? null };
}

/**
 * Frasi ordinate per mestiere più cercato (a parità, l'ordine dell'elenco) e
 * i primi tre mestieri. `order` vuoto: l'ordine dei volumi di Google.
 */
export function orderProblemExamples(texts: readonly string[], order: readonly ProfessionalCategorySlug[]): ProblemExamplesResponse {
  // Le ricerche vere prima; i mestieri mai cercati seguono l'ordine di Google.
  const ranking = [...new Set([...order, ...GOOGLE_VOLUME_ORDER])];
  const rank = new Map<string, number>(ranking.map((slug, index) => [slug, index]));
  const described = texts.map(describeProblemExample).filter((example) => example.categorySlug);
  // Una frase per mestiere prima, poi le altre: così i primi posti coprono mestieri diversi.
  const seen = new Set<string>();
  const firsts: ProblemExample[] = [];
  const rest: ProblemExample[] = [];
  for (const example of described) {
    if (example.categorySlug && !seen.has(example.categorySlug)) {
      seen.add(example.categorySlug);
      firsts.push(example);
    } else {
      rest.push(example);
    }
  }
  const byRank = (a: ProblemExample, b: ProblemExample) => (rank.get(a.categorySlug ?? "") ?? 99) - (rank.get(b.categorySlug ?? "") ?? 99);
  const examples = [...firsts.sort(byRank), ...rest.sort(byRank)];
  const trades = ranking.slice(0, 3).map((slug) => ({ slug, name: tradeExampleName(slug) }));
  return { examples, trades };
}

