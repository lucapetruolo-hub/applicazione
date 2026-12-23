-- Numero di iscrizione all'Albo gestori ambientali dichiarato (docs/changelog/2026-12-23-traslochi-senza-partita-iva.md).
ALTER TABLE "professional_profiles" ADD COLUMN "wasteRegisterNumber" TEXT;
