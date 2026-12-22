-- CreateTable
CREATE TABLE "fiscal_entity_periods" (
    "id" TEXT NOT NULL,
    "fiscalProfileId" TEXT NOT NULL,
    "entityType" "ProfessionalEntityType" NOT NULL,
    "chargesVat" BOOLEAN,
    "issuer" JSONB NOT NULL,
    "endedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fiscal_entity_periods_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "fiscal_entity_periods_fiscalProfileId_endedAt_idx" ON "fiscal_entity_periods"("fiscalProfileId", "endedAt");

-- AddForeignKey
ALTER TABLE "fiscal_entity_periods" ADD CONSTRAINT "fiscal_entity_periods_fiscalProfileId_fkey" FOREIGN KEY ("fiscalProfileId") REFERENCES "professional_fiscal_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

