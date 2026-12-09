-- Lavori su più giorni con giorni saltati (docs/changelog/2026-12-09-lavori-piu-giorni-giorni-a-scelta.md).
ALTER TABLE "quotes" ADD COLUMN "skippedDays" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "quotes" ADD COLUMN "clientProposedSkippedDays" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "bookings" ADD COLUMN "skippedDays" TEXT[] DEFAULT ARRAY[]::TEXT[];
-- Promemoria dopo 24 ore senza risposta alla richiesta di interrompere.
ALTER TABLE "bookings" ADD COLUMN "interruptReminderAt" TIMESTAMP(3);
