-- "Segnala un fatto grave" (docs/changelog/2026-12-17-segnala-un-fatto-grave.md)
ALTER TABLE "content_reports" ADD COLUMN "requestsHeldUntil" TIMESTAMP(3);
