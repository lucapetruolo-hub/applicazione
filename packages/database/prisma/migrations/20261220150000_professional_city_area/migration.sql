-- Quartiere o frazione della posizione pubblica sulle schede dei risultati
-- (docs/changelog/2026-12-20-quartiere-sulle-schede.md).
ALTER TABLE "professional_profiles" ADD COLUMN "cityArea" TEXT;
ALTER TABLE "professional_profiles" ADD COLUMN "cityAreaPosition" TEXT;
