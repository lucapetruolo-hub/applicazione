-- "Aggiungi al lavoro": voci proposte durante il lavoro, il cliente accetta o rifiuta
-- (docs/changelog/2026-12-10-lavori-aggiungi-al-lavoro.md).
CREATE TYPE "BookingExtraItemStatus" AS ENUM ('PROPOSED', 'ACCEPTED', 'REJECTED', 'WITHDRAWN');

CREATE TABLE "booking_extra_items" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "priceEurCents" INTEGER NOT NULL,
    "status" "BookingExtraItemStatus" NOT NULL DEFAULT 'PROPOSED',
    "proposedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answeredAt" TIMESTAMP(3),

    CONSTRAINT "booking_extra_items_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "booking_extra_items_bookingId_idx" ON "booking_extra_items"("bookingId");

ALTER TABLE "booking_extra_items" ADD CONSTRAINT "booking_extra_items_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
