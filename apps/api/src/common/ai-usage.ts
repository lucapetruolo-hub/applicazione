import { Logger } from "@nestjs/common";
import { prisma } from "@professionisti/database";
import type { AiFeature } from "@professionisti/shared";

/**
 * Quanto si spende di IA e tetto del mese (docs/changelog/2026-11-30-costi-ia-admin.md,
 * scelta di Luca del 30/11/2026). Ogni chiamata a Claude passa da qui:
 * `aiBudgetOpen()` prima, `recordAiUsage()` dopo, con i token che Anthropic
 * restituisce. Il conto sta nel database (`ai_usage_days`), uguale per tutte
 * le copie dell'API. A tetto raggiunto ogni funzione fa come senza chiave:
 * la ricerca usa il dizionario, nei casi dell'Admin propongono solo le regole
 * (`admin/case-rules.ts`) e gli altri si decidono a mano.
 */

/** Prezzi in dollari per milione di token (listino Anthropic al 3/11/2026). */
type Price = { input: number; output: number; cacheRead: number; cacheWrite: number };
const HAIKU_5_5: Price = { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 };
const FREE: Price = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };

/** Cambio usato solo per mostrare il conto in euro: è un "circa", Anthropic fattura in dollari. */
export const USD_TO_EUR = 0.92;

/** Tetto di partenza se `AI_MONTHLY_BUDGET_EUR` non c'è: dieci volte la spesa stimata a sito avviato. */
export const DEFAULT_AI_MONTHLY_BUDGET_EUR = 20;

const logger = new Logger("CostiIA");
const warnedModels = new Set<string>();

export function priceFor(model: string): Price {
  if (model.endsWith(":free")) return FREE;
  if (model.includes("claude-haiku-5-5")) return HAIKU_5_5;
  if (!warnedModels.has(model)) {
    warnedModels.add(model);
    logger.warn(`Prezzo sconosciuto per il modello ${model}: conto come Claude Haiku 5.5.`);
  }
  return HAIKU_5_5;
}

export type AiUsageTokens = {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
};

/** Costo di una chiamata in milionesimi di dollaro (arrotondato in su: meglio contare un po' di più). */
export function costMicroUsd(model: string, usage: AiUsageTokens): number {
  const p = priceFor(model);
  const dollarsPerMillionTokens = (usage.input_tokens ?? 0) * p.input + (usage.output_tokens ?? 0) * p.output + (usage.cache_read_input_tokens ?? 0) * p.cacheRead + (usage.cache_creation_input_tokens ?? 0) * p.cacheWrite;
  // token × $/milione = milionesimi di dollaro.
  return Math.ceil(dollarsPerMillionTokens);
}

/** Il tetto del mese in euro; 0 spegne l'IA. Un valore non valido vale il tetto di partenza. */
export function aiMonthlyBudgetEur(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.AI_MONTHLY_BUDGET_EUR?.trim();
  if (!raw) return DEFAULT_AI_MONTHLY_BUDGET_EUR;
  const value = Number(raw.replace(",", "."));
  return Number.isFinite(value) && value >= 0 ? value : DEFAULT_AI_MONTHLY_BUDGET_EUR;
}

/** Giorno "AAAA-MM-GG" all'ora di Roma: il mese del tetto è quello italiano. */
export function romeDay(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export const microUsdToEur = (micro: number) => (micro / 1_000_000) * USD_TO_EUR;

/** Quanto resta in memoria la risposta "tetto aperto?": un minuto, come le regole dell'IA. */
const OPEN_TTL_MS = 60_000;
let openCache: { at: number; open: boolean } | null = null;

/** Dove sta il conto: il database, tranne nelle prove (memoria, nessuna prova tocca il database vero). */
export interface AiUsageStore {
  add(row: { day: string; feature: AiFeature; model: string; usage: AiUsageTokens; cost: number }): Promise<void>;
  /** Spesa del mese che contiene `day` ("AAAA-MM-GG"), in milionesimi di dollaro. */
  monthMicro(day: string): Promise<number>;
}

export const prismaAiUsageStore: AiUsageStore = {
  async add({ day, feature, model, usage, cost }) {
    await prisma.$executeRaw`
      INSERT INTO ai_usage_days (day, feature, model, calls, "inputTokens", "outputTokens", "cacheReadTokens", "cacheWriteTokens", "costMicroUsd")
      VALUES (${day}::date, ${feature}, ${model}, 1, ${usage.input_tokens ?? 0}, ${usage.output_tokens ?? 0}, ${usage.cache_read_input_tokens ?? 0}, ${usage.cache_creation_input_tokens ?? 0}, ${cost})
      ON CONFLICT (day, feature, model) DO UPDATE SET
        calls = ai_usage_days.calls + 1,
        "inputTokens" = ai_usage_days."inputTokens" + EXCLUDED."inputTokens",
        "outputTokens" = ai_usage_days."outputTokens" + EXCLUDED."outputTokens",
        "cacheReadTokens" = ai_usage_days."cacheReadTokens" + EXCLUDED."cacheReadTokens",
        "cacheWriteTokens" = ai_usage_days."cacheWriteTokens" + EXCLUDED."cacheWriteTokens",
        "costMicroUsd" = ai_usage_days."costMicroUsd" + EXCLUDED."costMicroUsd"`;
  },
  async monthMicro(day) {
    const first = `${day.slice(0, 7)}-01`;
    const rows = await prisma.$queryRaw<{ total: bigint | number | null }[]>`
      SELECT COALESCE(SUM("costMicroUsd"), 0) AS total FROM ai_usage_days
      WHERE day >= ${first}::date AND day < (${first}::date + INTERVAL '1 month')`;
    return Number(rows[0]?.total ?? 0);
  },
};

export class MemoryAiUsageStore implements AiUsageStore {
  readonly rows: { day: string; feature: AiFeature; model: string; cost: number }[] = [];
  async add(row: { day: string; feature: AiFeature; model: string; cost: number }): Promise<void> {
    this.rows.push({ day: row.day, feature: row.feature, model: row.model, cost: row.cost });
  }
  async monthMicro(day: string): Promise<number> {
    return this.rows.filter((r) => r.day.slice(0, 7) === day.slice(0, 7)).reduce((sum, r) => sum + r.cost, 0);
  }
}

let store: AiUsageStore = prismaAiUsageStore;

/** Solo per le prove (`src/test-setup.ts`). */
export function setAiUsageStore(next: AiUsageStore): void {
  store = next;
  openCache = null;
}

/** Spesa del mese che contiene `day` ("AAAA-MM-GG"), in milionesimi di dollaro. */
export function monthCostMicroUsd(day: string): Promise<number> {
  return store.monthMicro(day);
}

/** Si può chiamare l'IA? No se il tetto del mese è pieno (o è 0). Mai un'eccezione. */
export async function aiBudgetOpen(now: Date = new Date()): Promise<boolean> {
  const budget = aiMonthlyBudgetEur();
  if (budget <= 0) return false;
  if (openCache && now.getTime() - openCache.at < OPEN_TTL_MS) return openCache.open;
  try {
    const open = microUsdToEur(await monthCostMicroUsd(romeDay(now))) < budget;
    if (!open && openCache?.open !== false) logger.warn(`Tetto dell'IA del mese raggiunto (${budget} €): l'IA è ferma fino al mese prossimo.`);
    openCache = { at: now.getTime(), open };
    return open;
  } catch (error) {
    // Senza database il tetto non si legge: meglio lasciar lavorare l'IA che spegnere la ricerca.
    logger.warn(`Tetto dell'IA non letto: ${error instanceof Error ? error.message : String(error)}`);
    return true;
  }
}

/** Solo per le prove. */
export function resetAiBudgetCache(): void {
  openCache = null;
}

/**
 * Conta una chiamata riuscita. Non fa aspettare chi chiama e non lancia mai:
 * un conto mancato non deve rompere la ricerca o una proposta.
 */
export function recordAiUsage(feature: AiFeature, model: string, usage: AiUsageTokens | null | undefined, now: Date = new Date()): Promise<void> {
  if (!usage) return Promise.resolve();
  const day = romeDay(now);
  const cost = costMicroUsd(model, usage);
  return store
    .add({ day, feature, model, usage, cost })
    .then(() => undefined)
    .catch((error: unknown) => logger.warn(`Spesa dell'IA non contata (${feature}): ${error instanceof Error ? error.message : String(error)}`));
}
