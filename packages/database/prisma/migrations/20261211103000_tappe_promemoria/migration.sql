-- Promemoria al cliente sulla tappa finita (docs/changelog/2026-12-11-lavori-tappe-migliorie.md)
ALTER TABLE "job_payment_stages" ADD COLUMN "reminderAt" TIMESTAMP(3);
