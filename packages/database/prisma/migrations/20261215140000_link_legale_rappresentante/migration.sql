-- Ultimo link per la verifica dell'identità mandato al legale rappresentante:
-- la pagina lo rimostra dopo un ricaricamento finché vale
-- (docs/changelog/2026-12-15-verifica-legale-pagina-ferma.md).
ALTER TABLE "fiscal_representatives" ADD COLUMN "linkCreatedAt" TIMESTAMP(3);
ALTER TABLE "fiscal_representatives" ADD COLUMN "linkExpiresAt" TIMESTAMP(3);
