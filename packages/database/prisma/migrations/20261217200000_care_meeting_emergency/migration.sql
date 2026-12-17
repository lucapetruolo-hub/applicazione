-- Babysitter e Dogsitter: incontro di conoscenza, dichiarazione del proprietario,
-- contatto di emergenza e veterinario (docs/changelog/2026-12-17-mestieri-di-cura-incontro-emergenze.md).
ALTER TABLE "guided_requests" ADD COLUMN "meetingMode" TEXT;
ALTER TABLE "guided_requests" ADD COLUMN "petDeclarationAt" TIMESTAMP(3);
ALTER TABLE "bookings" ADD COLUMN "emergencyContactName" TEXT;
ALTER TABLE "bookings" ADD COLUMN "emergencyContactPhone" TEXT;
ALTER TABLE "bookings" ADD COLUMN "vetName" TEXT;
ALTER TABLE "bookings" ADD COLUMN "vetPhone" TEXT;
ALTER TABLE "bookings" ADD COLUMN "vetConsentAt" TIMESTAMP(3);
