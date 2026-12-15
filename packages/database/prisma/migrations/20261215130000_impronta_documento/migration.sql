-- Impronta del numero del documento della verifica d'identità (solo additiva).
ALTER TABLE "identity_verifications" ADD COLUMN "documentNumberHash" TEXT;
CREATE INDEX "identity_verifications_documentNumberHash_idx" ON "identity_verifications"("documentNumberHash");
ALTER TABLE "identity_verifications" ADD COLUMN "duplicateHeldAt" TIMESTAMP(3);
