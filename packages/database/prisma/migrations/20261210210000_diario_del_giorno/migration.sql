-- Diario del giorno con "No, solo per oggi" (docs/changelog/2026-12-10-lavori-diario-del-giorno.md).
CREATE TABLE "booking_day_logs" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "note" TEXT,
    "photoUrls" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "booking_day_logs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "booking_day_logs_bookingId_date_key" ON "booking_day_logs"("bookingId", "date");

ALTER TABLE "booking_day_logs" ADD CONSTRAINT "booking_day_logs_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
