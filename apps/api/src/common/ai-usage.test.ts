import { describe, expect, it } from "vitest";
import { MemoryAiUsageStore, aiBudgetOpen, aiMonthlyBudgetEur, costMicroUsd, priceFor, recordAiUsage, romeDay, setAiUsageStore } from "./ai-usage";

/** Spesa dell'IA e tetto del mese (docs/changelog/2026-11-30-costi-ia-admin.md). */
describe("costo di una chiamata", () => {
  it("Haiku 5.5: 3.000 token in entrata e 500 in uscita costano 0,055 centesimi di dollaro", () => {
    expect(costMicroUsd("claude-haiku-5-5", { input_tokens: 3000, output_tokens: 500 })).toBe(550);
  });

  it("la cache costa un decimo in lettura e un quarto in più in scrittura", () => {
    expect(costMicroUsd("claude-haiku-5-5", { cache_read_input_tokens: 10_000 })).toBe(100);
    expect(costMicroUsd("claude-haiku-5-5", { cache_creation_input_tokens: 10_000 })).toBe(1250);
  });

  it("i modelli gratuiti di OpenRouter non costano, Haiku attraverso OpenRouter sì", () => {
    expect(priceFor("google/gemma-4-31b-it:free").output).toBe(0);
    expect(priceFor("anthropic/claude-haiku-5-5").output).toBe(0.5);
  });
});

describe("tetto del mese", () => {
  it("senza variabile 20 €, 0 spegne, un valore sbagliato torna a 20", () => {
    expect(aiMonthlyBudgetEur({})).toBe(20);
    expect(aiMonthlyBudgetEur({ AI_MONTHLY_BUDGET_EUR: "0" })).toBe(0);
    expect(aiMonthlyBudgetEur({ AI_MONTHLY_BUDGET_EUR: "7,5" })).toBe(7.5);
    expect(aiMonthlyBudgetEur({ AI_MONTHLY_BUDGET_EUR: "tanti" })).toBe(20);
  });

  it("il mese è quello italiano: la notte del 30 novembre alle 23:30 UTC è già dicembre a Roma", () => {
    expect(romeDay(new Date("2026-11-30T23:30:00Z"))).toBe("2026-12-01");
  });

  it("si chiude quando la spesa del mese arriva al tetto, e conta solo il mese in corso", async () => {
    const store = new MemoryAiUsageStore();
    setAiUsageStore(store);
    process.env.AI_MONTHLY_BUDGET_EUR = "1";
    try {
      const now = new Date("2026-11-15T10:00:00Z");
      // Il mese scorso non conta.
      await recordAiUsage("ADMIN_ADVICE", "claude-haiku-5-5", { output_tokens: 5_000_000 }, new Date("2026-10-15T10:00:00Z"));
      expect(await aiBudgetOpen(now)).toBe(true);
      // 2,5 milioni di token in uscita = 1,25 $ ≈ 1,15 €: oltre il tetto di 1 €.
      await recordAiUsage("PROBLEM_MATCH", "claude-haiku-5-5", { output_tokens: 2_500_000 }, now);
      setAiUsageStore(store); // svuota la risposta tenuta in memoria per un minuto
      expect(await aiBudgetOpen(now)).toBe(false);
    } finally {
      delete process.env.AI_MONTHLY_BUDGET_EUR;
    }
  });

  it("un conto che non si scrive non rompe chi chiama", async () => {
    setAiUsageStore({ add: () => Promise.reject(new Error("database spento")), monthMicro: () => Promise.reject(new Error("database spento")) });
    await expect(recordAiUsage("COVER_CHECK", "claude-haiku-5-5", { input_tokens: 10 })).resolves.toBeUndefined();
    expect(await aiBudgetOpen()).toBe(true);
  });
});
