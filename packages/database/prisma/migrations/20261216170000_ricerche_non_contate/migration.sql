-- Ricerche dei browser "Non contare" (admin e prove): fuori dalle proposte di Da approvare
-- (docs/changelog/2026-12-16-soglie-da-approvare.md). Solo additiva.
ALTER TABLE "problem_descriptions" ADD COLUMN "counted" BOOLEAN NOT NULL DEFAULT true;
