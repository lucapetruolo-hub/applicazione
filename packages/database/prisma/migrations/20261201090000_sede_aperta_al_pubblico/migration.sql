-- Sede aperta al pubblico (docs/changelog/2026-12-01-correzioni-security-review.md).
ALTER TABLE "professional_profiles" ADD COLUMN "publicOffice" BOOLEAN NOT NULL DEFAULT false;
