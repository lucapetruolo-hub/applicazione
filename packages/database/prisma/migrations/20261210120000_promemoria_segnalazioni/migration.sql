-- Avviso agli admin 12 ore prima della scadenza e promemoria al cliente dopo 3 e 7 giorni
-- (docs/changelog/2026-12-10-tempi-segnalazioni-migliorie.md).
ALTER TABLE "job_issues" ADD COLUMN "adminReminderKey" TEXT;
ALTER TABLE "job_issues" ADD COLUMN "clientReminderKey" TEXT;
