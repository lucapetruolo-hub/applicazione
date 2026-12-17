/**
 * Lavori terminati divisi per mestiere, sul profilo di chi ne fa più di uno
 * (scelta di Luca del 17/12/2026 dal confronto con TaskRabbit, che mostra i
 * lavori fatti "in quel mestiere", docs/changelog/2026-12-17-cosa-ti-serve-e-altre-scelte.md).
 * Si mostra solo con almeno due mestieri e almeno un lavoro terminato in
 * ognuno: uno zero accanto a un mestiere direbbe "qui non ha mai lavorato",
 * che per un profilo nuovo è un giudizio più duro del vero.
 */
export type CompletedJobsByTrade = { slug: string; label: string; count: number };

export function completedJobsByTrade(
  /** Mestieri del profilo, nell'ordine in cui li mostra. */
  categories: readonly { slug: string; label: string }[],
  /** Mestiere di ogni lavoro terminato nato da una richiesta del sito. */
  completedJobSlugs: readonly string[],
): CompletedJobsByTrade[] {
  if (categories.length < 2) return [];
  const rows = categories.map((category) => ({
    slug: category.slug,
    label: category.label,
    count: completedJobSlugs.filter((slug) => slug === category.slug).length,
  }));
  return rows.every((row) => row.count > 0) ? rows : [];
}

/** "di cui Idraulico: 8 · Climatizzazione: 4", oppure niente se i conti non tornano con il totale mostrato. */
export function completedJobsByTradeLine(rows: readonly CompletedJobsByTrade[], shownTotal: number): string | null {
  if (rows.length < 2) return null;
  const sum = rows.reduce((total, row) => total + row.count, 0);
  if (sum > shownTotal) return null;
  // "Idraulico: 2", con i due punti: senza, "Idraulico 2" si leggeva come un nome. Lo spazio che non
  // va a capo tiene il numero accanto al suo mestiere (prova con chi non conosce il sito, 17/12/2026).
  return `di cui ${rows.map((row) => `${row.label}:\u00a0${row.count}`).join(" · ")}`;
}
