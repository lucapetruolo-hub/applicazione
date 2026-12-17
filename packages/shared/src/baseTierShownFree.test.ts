import assert from "node:assert/strict";
import { test } from "node:test";
import { baseTierShownFree } from "./plans";

test("Base è \"Gratis\" nei mesi gratis e quando si riprendono", () => {
  assert.equal(baseTierShownFree({ state: "TRIAL", freeMonths: { months: 3, currentMonth: 0 }, freeMonthsWaiting: 0 }), true);
  assert.equal(baseTierShownFree({ state: "ACTIVE", freeMonths: { months: 3, currentMonth: 2 }, freeMonthsWaiting: 0 }), true);
  // Abbonamento chiuso con mesi gratis in attesa: il pulsante dice "Riprendi 2 mesi gratis".
  assert.equal(baseTierShownFree({ state: "CANCELED", freeMonths: null, freeMonthsWaiting: 2 }), true);
  assert.equal(baseTierShownFree({ state: "TRIAL_ENDED", freeMonths: null, freeMonthsWaiting: 1 }), true);
});

test("Base col prezzo quando si paga", () => {
  assert.equal(baseTierShownFree({ state: "ACTIVE", freeMonths: null, freeMonthsWaiting: 0 }), false);
  // Su Plus pagato con mesi in attesa: Base costa di nuovo solo dopo, non si mostra "Gratis" oggi.
  assert.equal(baseTierShownFree({ state: "ACTIVE", freeMonths: null, freeMonthsWaiting: 3 }), false);
  assert.equal(baseTierShownFree({ state: "CANCELED", freeMonths: null, freeMonthsWaiting: 0 }), false);
});
