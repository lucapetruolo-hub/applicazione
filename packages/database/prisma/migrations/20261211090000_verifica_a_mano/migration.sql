-- Controllo a mano dell'identità, senza riconoscimento del volto
-- (docs/changelog/2026-12-10-verifica-a-mano.md): solo aggiunte e campi che
-- diventano facoltativi, così l'API di prima continua a funzionare.
ALTER TABLE "identity_verifications" ADD COLUMN "manualReview" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "identity_verifications" ALTER COLUMN "biometricConsentAt" DROP NOT NULL;
ALTER TABLE "identity_verifications" ALTER COLUMN "biometricConsentVersion" DROP NOT NULL;
