-- Video anche da "Scatta dal telefono" (docs/changelog/2026-12-15-video-dal-telefono.md). Solo aggiunte.
ALTER TABLE "photo_handoffs" ADD COLUMN "allowVideo" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "photo_handoffs" ADD COLUMN "forChat" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "photo_handoff_photos" ADD COLUMN "videoUrl" TEXT;
ALTER TABLE "photo_handoff_photos" ADD COLUMN "takenAt" TIMESTAMP(3);
