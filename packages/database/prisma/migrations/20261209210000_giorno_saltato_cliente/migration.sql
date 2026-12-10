-- Lavori su più giorni: promemoria ogni sera e "Domani non ci sono"
-- (docs/changelog/2026-12-09-lavori-piu-giorni-promemoria-ogni-giorno.md).
ALTER TABLE "bookings" ADD COLUMN "skipDayRequestedFor" TEXT;
ALTER TABLE "bookings" ADD COLUMN "skipDayRequestNote" TEXT;
ALTER TABLE "bookings" ADD COLUMN "nextDayReminderFor" TEXT;
ALTER TABLE "bookings" ADD COLUMN "skipDayRequestedAt" TIMESTAMP(3);
ALTER TABLE "bookings" ADD COLUMN "skipDayReminderAt" TIMESTAMP(3);
