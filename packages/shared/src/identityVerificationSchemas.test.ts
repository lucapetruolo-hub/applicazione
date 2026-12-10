import { test } from "node:test";
import assert from "node:assert/strict";
import { startIdentityVerificationSchema } from "./identityVerificationSchemas";

// Selfie con il consenso, oppure controllo a mano (docs/changelog/2026-12-10-verifica-a-mano.md).
test("si parte con il consenso al selfie o con il controllo a mano, mai senza nessuno dei due", () => {
  assert.equal(startIdentityVerificationSchema.safeParse({ biometricConsent: true }).success, true);
  assert.equal(startIdentityVerificationSchema.safeParse({ manualReview: true }).success, true);
  const empty = startIdentityVerificationSchema.safeParse({});
  assert.equal(empty.success, false);
  assert.equal(empty.error?.issues[0]?.message, "Per continuare spunta il consenso al confronto del selfie.");
  const no = startIdentityVerificationSchema.safeParse({ biometricConsent: false });
  assert.equal(no.success, false);
  if (!no.success) assert.equal(no.error.issues[0]?.message, "Per continuare spunta il consenso al confronto del selfie.");
});
