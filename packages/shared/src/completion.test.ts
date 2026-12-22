import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { balanceAutoChargeAllowed, completionDeviation, quotedWithAcceptedExtras } from "./completion";

// Scelta 92 di Luca del 22/12/2026 (docs/changelog/2026-12-22-scritte-pagamenti-nono-giro.md): una sola regola per
// "il saldo si può prendere da soli dalla carta", usata alla chiusura del lavoro e dopo una segnalazione respinta.
describe("balanceAutoChargeAllowed", () => {
  const quote = [{ name: "Posa del pavimento", priceMinEurCents: 35000, priceMaxEurCents: 45000 }];

  it("dentro il preventivo sì, anche al massimo esatto", () => {
    assert.equal(balanceAutoChargeAllowed(completionDeviation(quote, [{ name: "Posa del pavimento", priceEurCents: 40000 }])), true);
    assert.equal(balanceAutoChargeAllowed(completionDeviation(quote, [{ name: "Posa del pavimento", priceEurCents: 45000 }])), true);
    assert.equal(balanceAutoChargeAllowed(completionDeviation(quote, [{ name: "posa del pavimento ", priceEurCents: 30000 }])), true);
  });

  it("sopra il massimo no", () => {
    assert.equal(balanceAutoChargeAllowed(completionDeviation(quote, [{ name: "Posa del pavimento", priceEurCents: 45001 }])), false);
  });

  it("con una voce che nel preventivo non c'era no, anche se il totale sta dentro", () => {
    const final = [{ name: "Posa del pavimento", priceEurCents: 36000 }, { name: "Battiscopa", priceEurCents: 4000 }];
    assert.equal(balanceAutoChargeAllowed(completionDeviation(quote, final)), false);
    // Accettata dal cliente durante il lavoro vale come preventivata; proposta e non accettata no.
    assert.equal(balanceAutoChargeAllowed(completionDeviation(quotedWithAcceptedExtras(quote, [{ name: "Battiscopa", priceEurCents: 4000, status: "ACCEPTED" }]), final)), true);
    assert.equal(balanceAutoChargeAllowed(completionDeviation(quotedWithAcceptedExtras(quote, [{ name: "Battiscopa", priceEurCents: 4000, status: "PENDING" }]), final)), false);
  });

  it("senza preventivo o senza un massimo no", () => {
    assert.equal(balanceAutoChargeAllowed(null), false);
    assert.equal(balanceAutoChargeAllowed(completionDeviation([], [{ name: "Lavoro", priceEurCents: 1000 }])), false);
    const open = [{ name: "Posa del pavimento", priceMinEurCents: null, priceMaxEurCents: null }];
    assert.equal(balanceAutoChargeAllowed(completionDeviation(open, [{ name: "Posa del pavimento", priceEurCents: 1000 }])), false);
  });
});
