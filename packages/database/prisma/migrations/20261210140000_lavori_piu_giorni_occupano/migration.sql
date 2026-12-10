-- "I lavori di più giorni occupano i miei orari", acceso di serie
-- (docs/changelog/2026-12-10-lavori-piu-giorni-agenda-occupata.md).
ALTER TABLE "professional_profiles" ADD COLUMN "multiDayJobsBlockAgenda" BOOLEAN NOT NULL DEFAULT true;
