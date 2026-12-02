-- Tempi delle segnalazioni (docs/changelog/2026-12-02-tempi-segnalazioni.md):
-- informazioni chieste al cliente e promemoria di scadenza al professionista.
ALTER TABLE "job_issues" ADD COLUMN "clientInfoRequestText" TEXT;
ALTER TABLE "job_issues" ADD COLUMN "clientInfoRequestedAt" TIMESTAMP(3);
ALTER TABLE "job_issues" ADD COLUMN "clientInfoResponse" TEXT;
ALTER TABLE "job_issues" ADD COLUMN "clientInfoRespondedAt" TIMESTAMP(3);
ALTER TABLE "job_issues" ADD COLUMN "clientInfoPhotoUrls" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "job_issues" ADD COLUMN "proReminderKey" TEXT;
