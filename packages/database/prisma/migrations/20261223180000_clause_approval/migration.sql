-- Clausole pesanti dei Termini approvate a parte (docs/changelog/2026-12-23-clausole-da-approvare.md)

-- AlterTable
ALTER TABLE "professional_profiles" ADD COLUMN "clausesApprovedVersion" TEXT;
ALTER TABLE "professional_profiles" ADD COLUMN "clausesApprovedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "clause_approvals" (
    "id" TEXT NOT NULL,
    "professionalProfileId" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "entityType" "ProfessionalEntityType" NOT NULL,
    "codeHash" TEXT,
    "codeExpiresAt" TIMESTAMP(3),
    "codeAttempts" INTEGER NOT NULL DEFAULT 0,
    "codeSentAt" TIMESTAMP(3),
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "clause_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "clause_approvals_professionalProfileId_version_key" ON "clause_approvals"("professionalProfileId", "version");

-- AddForeignKey
ALTER TABLE "clause_approvals" ADD CONSTRAINT "clause_approvals_professionalProfileId_fkey" FOREIGN KEY ("professionalProfileId") REFERENCES "professional_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
