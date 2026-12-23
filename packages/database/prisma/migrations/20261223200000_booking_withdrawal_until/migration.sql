-- Fine del ripensamento di 14 giorni su un lavoro (docs/changelog/2026-12-23-ripensamento-14-giorni-soldi.md).
ALTER TABLE "bookings" ADD COLUMN "withdrawalUntil" TIMESTAMP(3);
