import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { chatPaymentWarning } from "./chatPaymentWarning";

describe("avviso sui pagamenti chiesti in chat", () => {
  it("riconosce link, IBAN e richieste di bonifico", () => {
    assert.equal(chatPaymentWarning("Il pagamento non è andato, paga qui https://booking-pay.com/x"), true);
    assert.equal(chatPaymentWarning("vai su bit.ly/acconto entro oggi"), true);
    assert.equal(chatPaymentWarning("www.pagamento-sicuro.it"), true);
    assert.equal(chatPaymentWarning("IT60 X054 2811 1010 0000 0123 456"), true);
    assert.equal(chatPaymentWarning("mi fai un bonifico?"), true);
    assert.equal(chatPaymentWarning("ti mando l'IBAN"), true);
    assert.equal(chatPaymentWarning("ricarica la postepay"), true);
  });

  it("lascia stare i messaggi normali", () => {
    assert.equal(chatPaymentWarning("Arrivo verso le 15, porto i ricambi"), false);
    assert.equal(chatPaymentWarning("Il pagamento lo facciamo a fine lavoro come da preventivo."), false);
    assert.equal(chatPaymentWarning("Ci vediamo in via Roma 12, terzo piano."), false);
    assert.equal(chatPaymentWarning("Ok, grazie mille. A domani!"), false);
    assert.equal(chatPaymentWarning("scrivimi a mario@gmail.com"), false);
  });
});
