-- Quartieri e frazioni cercati, con il comune trovato (docs/changelog/2026-12-02-nomi-dei-comuni.md).
CREATE TABLE "place_lookups" (
    "key" TEXT NOT NULL,
    "comune" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "place_lookups_pkey" PRIMARY KEY ("key")
);
