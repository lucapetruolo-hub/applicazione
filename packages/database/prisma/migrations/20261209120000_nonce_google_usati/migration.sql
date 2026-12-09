-- `nonce` dell'accesso con Google già usati, nel database e non in memoria
-- (docs/changelog/2026-12-09-database-free-scaduto.md).
CREATE TABLE "used_google_nonces" (
    "random" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "used_google_nonces_pkey" PRIMARY KEY ("random")
);

CREATE INDEX "used_google_nonces_expiresAt_idx" ON "used_google_nonces"("expiresAt");
