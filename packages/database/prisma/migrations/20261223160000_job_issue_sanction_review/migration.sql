-- Misure per le segnalazioni accolte confermate da una persona
-- (docs/changelog/2026-12-23-misure-confermate-da-una-persona.md).
ALTER TABLE "job_issues" ADD COLUMN "sanctionPendingAt" TIMESTAMP(3);
ALTER TABLE "job_issues" ADD COLUMN "sanctionReviewedAt" TIMESTAMP(3);
ALTER TABLE "job_issues" ADD COLUMN "sanctionReviewedByUserId" TEXT;
