-- Promemoria al cliente del saldo da pagare, a metà dei 7 giorni, una volta sola
-- (docs/changelog/2026-12-22-dopo-la-conferma-quattro-migliorie.md). Solo additiva.
ALTER TABLE "job_payments" ADD COLUMN "balanceReminderSentAt" TIMESTAMP(3);
