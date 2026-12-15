-- Zona di lavoro di partenza 35 km per le richieste standard (decisione di
-- Luca del 15/12/2026, docs/changelog/2026-12-15-zona-di-lavoro-35-km.md).
-- Le urgenti restano 25. I profili che hanno ancora il vecchio valore di
-- partenza (25) passano a 35: oggi sono solo account di prova.
ALTER TABLE "professional_profiles" ALTER COLUMN "engagementRadiusKm" SET DEFAULT 35;

UPDATE "professional_profiles" SET "engagementRadiusKm" = 35 WHERE "engagementRadiusKm" = 25;
