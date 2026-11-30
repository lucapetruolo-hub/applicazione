-- Costi dell'IA (docs/changelog/2026-11-30-costi-ia-admin.md): spesa per
-- giorno e funzione per il tetto del mese, tentativi non riusciti delle
-- proposte dell'Admin. Solo additiva.
CREATE TABLE "admin_case_advice_attempts" (
    "kind" TEXT NOT NULL,
    "caseId" TEXT NOT NULL,
    "failures" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "nextTryAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "admin_case_advice_attempts_pkey" PRIMARY KEY ("kind","caseId")
);

CREATE TABLE "ai_usage_days" (
    "day" DATE NOT NULL,
    "feature" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "calls" INTEGER NOT NULL DEFAULT 0,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "cacheReadTokens" INTEGER NOT NULL DEFAULT 0,
    "cacheWriteTokens" INTEGER NOT NULL DEFAULT 0,
    "costMicroUsd" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "ai_usage_days_pkey" PRIMARY KEY ("day","feature","model")
);

-- Proposta delle regole quando l'admin chiede anche all'IA (docs/changelog/2026-11-30-regole-prima-dell-ia.md).
ALTER TABLE "admin_case_advice" ADD COLUMN "ruleDecision" TEXT;
