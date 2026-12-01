-- Pallino "documento nuovo" nella colonna Documenti del cliente (docs/changelog/2026-12-01-colonna-documenti.md).
ALTER TABLE "courtesy_documents" ADD COLUMN "clientDownloadedAt" TIMESTAMP(3);
