-- Via i numeri di posto dei "primi 100" (docs/changelog/2026-12-10-via-numeri-di-posto.md, passo 2):
-- l'API non legge né scrive più questa colonna dalla #607.
DROP INDEX IF EXISTS "subscriptions_founderNumber_key";
ALTER TABLE "subscriptions" DROP COLUMN IF EXISTS "founderNumber";
