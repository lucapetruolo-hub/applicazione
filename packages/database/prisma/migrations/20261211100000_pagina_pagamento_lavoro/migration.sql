-- Una sola pagina di pagamento per acconto o saldo del lavoro
-- (docs/changelog/2026-12-11-acconto-una-pagina-sola.md): solo un'aggiunta.
ALTER TABLE "job_payments" ADD COLUMN "checkoutSessionId" TEXT;
