/**
 * Quanto si spende di IA (docs/changelog/2026-11-30-costi-ia-admin.md, scelta
 * di Luca del 30/11/2026): ogni chiamata a Claude conta i suoi token per
 * funzione, e c'è un tetto al mese con l'avviso.
 */
export const AI_FEATURES = ["ADMIN_ADVICE", "AI_LEARNING", "PROBLEM_MATCH", "PROBLEM_PHOTO", "REQUEST_BOARD", "COVER_CHECK", "REVIEW_PHOTO_CHECK"] as const;
export type AiFeature = (typeof AI_FEATURES)[number];

export const AI_FEATURE_LABEL: Record<AiFeature, string> = {
  ADMIN_ADVICE: "Proposte nei casi dell'Admin",
  AI_LEARNING: "Il sito impara (banco e regole nuove)",
  PROBLEM_MATCH: "Ricerca a parole",
  PROBLEM_PHOTO: "Ricerca con foto",
  REQUEST_BOARD: "Lavori cercati (titolo senza dati)",
  COVER_CHECK: "Controllo delle copertine",
  REVIEW_PHOTO_CHECK: "Controllo delle foto nelle recensioni",
};

/** Quota del tetto oltre la quale arriva il primo avviso. */
export const AI_BUDGET_WARN_SHARE = 0.8;

export type AiCostOverview = {
  /** Mese in corso, "AAAA-MM" (ora di Roma). */
  month: string;
  /** Spesa del mese in euro (circa: Anthropic fattura in dollari). */
  spentEur: number;
  /** Tetto del mese in euro; 0 = IA spenta. */
  budgetEur: number;
  /** Tetto raggiunto: l'IA è ferma fino al mese dopo. */
  closed: boolean;
  /** Spesa del mese per funzione, dalla più alta. */
  features: { feature: AiFeature; calls: number; spentEur: number }[];
  /** Spesa del mese scorso, per confronto. */
  lastMonthEur: number;
  /**
   * Proposte dell'Admin del mese: quante dalle regole fisse del sito (gratis),
   * quante dall'IA, e di queste quante chieste con "Chiedi all'IA" su una
   * proposta delle regole (docs/changelog/2026-11-30-sfogo-e-contatore.md).
   */
  proposals: { rules: number; ai: number; askedAi: number };
};
