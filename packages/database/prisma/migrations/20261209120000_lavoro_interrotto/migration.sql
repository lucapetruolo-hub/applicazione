-- Lavori su più giorni interrotti a metà (docs/changelog/2026-12-09-lavori-piu-giorni-interrompere.md).
ALTER TABLE "bookings" ADD COLUMN "interruptRequestedAt" TIMESTAMP(3);
ALTER TABLE "bookings" ADD COLUMN "interruptRequestNote" TEXT;
ALTER TABLE "bookings" ADD COLUMN "interruptedAt" TIMESTAMP(3);
