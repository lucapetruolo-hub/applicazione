-- "No, solo per oggi" in un lavoro su più giorni (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md).
ALTER TABLE "bookings" ADD COLUMN "dayDoneAt" TIMESTAMP(3);
