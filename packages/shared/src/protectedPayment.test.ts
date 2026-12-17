import { test } from "node:test";
import assert from "node:assert/strict";
import { offersProtectedPayment, PROTECTED_PAYMENT_HREF, PROTECTED_PAYMENT_LABEL, PROTECTED_PAYMENT_NOTE, PROTECTED_PAYMENT_PRO_NOTE } from "./onlinePayments";

// docs/changelog/2026-12-17-pagamento-protetto.md
test("\"Pagamento protetto\" solo se il cliente può pagare online", () => {
  assert.equal(offersProtectedPayment(["ONLINE", "DIRECT"]), true);
  assert.equal(offersProtectedPayment(["MIXED"]), true);
  assert.equal(offersProtectedPayment(["DIRECT"]), false);
  assert.equal(offersProtectedPayment([]), false);
});

test("le scritte non promettono una garanzia né una cifra", () => {
  for (const text of [PROTECTED_PAYMENT_LABEL, PROTECTED_PAYMENT_NOTE, PROTECTED_PAYMENT_PRO_NOTE]) {
    assert.doesNotMatch(text, /garan/i);
    assert.doesNotMatch(text, /€|euro/i);
  }
  assert.match(PROTECTED_PAYMENT_PRO_NOTE, /Pagamento protetto/);
  assert.equal(PROTECTED_PAYMENT_HREF, "/problemi-e-rimborsi#pagamento-protetto");
});
