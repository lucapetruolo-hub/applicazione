-- "Recensioni recenti" in home ordinate per data senza leggere tutte le recensioni
-- (docs/changelog/2026-12-14-mille-persone-insieme.md).
CREATE INDEX "reviews_createdAt_idx" ON "reviews"("createdAt");
