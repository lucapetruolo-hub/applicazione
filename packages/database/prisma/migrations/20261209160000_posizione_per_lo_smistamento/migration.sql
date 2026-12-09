-- Posizione del quartiere cercato e dell'indirizzo della richiesta (docs/changelog/2026-12-09-ricerca-migliorie.md).
ALTER TABLE "place_lookups" ADD COLUMN "latitude" DOUBLE PRECISION;
ALTER TABLE "place_lookups" ADD COLUMN "longitude" DOUBLE PRECISION;
ALTER TABLE "guided_requests" ADD COLUMN "matchLatitude" DOUBLE PRECISION;
ALTER TABLE "guided_requests" ADD COLUMN "matchLongitude" DOUBLE PRECISION;
