-- Il cliente ha chiesto di iniziare prima dei 14 giorni (docs/changelog/2026-12-23-ripensamento-14-giorni-accettazione.md)
ALTER TABLE "bookings" ADD COLUMN "earlyStartRequestedAt" TIMESTAMP(3);
ALTER TABLE "booking_extra_items" ADD COLUMN "earlyStartRequestedAt" TIMESTAMP(3);
