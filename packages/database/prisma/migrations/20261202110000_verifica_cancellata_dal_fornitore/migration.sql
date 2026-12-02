-- Immagini e dati della verifica cancellati da Didit (docs/changelog/2026-12-02-dati-didit-e-ia.md).
ALTER TABLE "identity_verifications" ADD COLUMN "providerDeletedAt" TIMESTAMP(3);
