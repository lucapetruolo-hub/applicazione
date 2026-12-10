-- "Aggiungi al lavoro": foto facoltative della voce e promemoria al cliente dopo 24 ore
-- (docs/changelog/2026-12-10-lavori-aggiungi-al-lavoro-migliorie.md).
ALTER TABLE "booking_extra_items" ADD COLUMN "photoUrls" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "booking_extra_items" ADD COLUMN "reminderAt" TIMESTAMP(3);
