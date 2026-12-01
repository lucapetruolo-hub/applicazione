-- Colonne dell'Elenco salvate sull'account (docs/changelog/2026-12-01-colonne-sul-conto.md).
ALTER TABLE "users" ADD COLUMN "requestListLayout" JSONB;
