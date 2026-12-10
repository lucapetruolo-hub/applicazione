-- Pagamento a tappe nei lavori lunghi (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md)
ALTER TABLE "quotes" ADD COLUMN "stagePercents" INTEGER[] DEFAULT ARRAY[]::INTEGER[];

CREATE TYPE "JobPaymentStageStatus" AS ENUM ('PENDING', 'DONE', 'AWAITING_PAYMENT', 'PAID', 'CANCELED');

CREATE TABLE "job_payment_stages" (
    "id" TEXT NOT NULL,
    "jobPaymentId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "percent" INTEGER NOT NULL,
    "amountEurCents" INTEGER NOT NULL,
    "status" "JobPaymentStageStatus" NOT NULL DEFAULT 'PENDING',
    "doneAt" TIMESTAMP(3),
    "autoConfirmAt" TIMESTAMP(3),
    "confirmedAt" TIMESTAMP(3),
    "rejectedAt" TIMESTAMP(3),
    "rejectNote" TEXT,
    "paidAt" TIMESTAMP(3),
    "stripePaymentIntentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "job_payment_stages_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "job_payment_stages_stripePaymentIntentId_key" ON "job_payment_stages"("stripePaymentIntentId");
CREATE UNIQUE INDEX "job_payment_stages_jobPaymentId_number_key" ON "job_payment_stages"("jobPaymentId", "number");
CREATE INDEX "job_payment_stages_status_autoConfirmAt_idx" ON "job_payment_stages"("status", "autoConfirmAt");

ALTER TABLE "job_payment_stages" ADD CONSTRAINT "job_payment_stages_jobPaymentId_fkey" FOREIGN KEY ("jobPaymentId") REFERENCES "job_payments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
