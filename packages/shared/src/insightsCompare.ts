import type { ProfessionalInsights } from "./dashboard";

/**
 * Sottotitolo di "Il tuo andamento" in Oggi: "Rispetto agli altri
 * professionisti di …" solo se almeno una tessera mostra davvero la media
 * della zona. Senza nessun confronto il titolo prometteva una cosa che non
 * c'era (scelta 3 di Luca, docs/changelog/2026-12-17-scelte-pagine-chiare.md).
 */
export function insightsCompareSubtitle(insights: ProfessionalInsights): string | null {
  const compares =
    Boolean(insights.areaAvgProfileViews30d) ||
    insights.areaAvgResponseTimeMinutes !== null ||
    (insights.chatReplyMinutes != null && insights.areaChatReplyMinutes != null);
  return compares ? `Rispetto agli altri professionisti di ${insights.areaLabel}` : null;
}
