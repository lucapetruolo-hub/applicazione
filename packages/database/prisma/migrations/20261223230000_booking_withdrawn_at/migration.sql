-- Quando il cliente ha esercitato il ripensamento di 14 giorni (docs/changelog/2026-12-23-ripensamento-14-giorni-recedi.md)
ALTER TABLE "bookings" ADD COLUMN "withdrawnAt" TIMESTAMP(3);
