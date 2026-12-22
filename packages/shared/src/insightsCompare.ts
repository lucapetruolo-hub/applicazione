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
  return compares ? `Rispetto agli altri professionisti ${areaGroupText(insights)}` : null;
}

/**
 * "della categoria Idraulico a Latina" / "delle categorie Idraulico ed
 * Elettricista a Latina": "professionisti di Elettricista" suonava male alla
 * prova alla cieca (Luca sì il 22/12, docs/changelog/2026-12-22-statistiche-spostare-annullare.md).
 */
export function areaGroupText(insights: Pick<ProfessionalInsights, "areaLabel" | "areaCategories" | "areaCity">): string {
  const categories = insights.areaCategories?.filter(Boolean) ?? [];
  if (categories.length === 0 || !insights.areaCity) return `di ${insights.areaLabel}`;
  const last = categories[categories.length - 1]!;
  const and = /^[aeiouAEIOU]/.test(last) ? "ed" : "e";
  const list = categories.length === 1 ? last : `${categories.slice(0, -1).join(", ")} ${and} ${last}`;
  return `${categories.length === 1 ? "della categoria" : "delle categorie"} ${list} a ${insights.areaCity}`;
}
