import { test } from "node:test";
import assert from "node:assert/strict";
import {
  jobPaymentChoiceCopy,
  offersProtectedPayment,
  ONLINE_FEE_QUOTE_NOTE,
  quoteAutoBalanceHint,
  quotePaymentSplit,
  ONLINE_RELEASE_DAYS,
  ONLINE_RELEASE_RULE,
  PROTECTED_DEPOSIT_NOTE,
  PROTECTED_PAYMENT_HREF,
  PROTECTED_PAYMENT_LABEL,
  PROTECTED_PAYMENT_NOTE,
  PROTECTED_PAYMENT_PRO_NOTE,
  showsProtectedPaymentBadge,
} from "./onlinePayments";

// docs/changelog/2026-12-17-pagamento-protetto.md
// docs/changelog/2026-12-17-pagamento-protetto-limiti.md: il bollino sta solo accanto
// al modo in cui tutto passa dalla carta, mai accanto al pagamento diretto.
test("\"Pagamento protetto\" solo accanto al pagamento tutto online", () => {
  assert.equal(showsProtectedPaymentBadge("ONLINE"), true);
  assert.equal(showsProtectedPaymentBadge("MIXED"), false);
  assert.equal(showsProtectedPaymentBadge("DIRECT"), false);
  assert.equal(offersProtectedPayment(["ONLINE", "DIRECT"]), true);
  assert.equal(offersProtectedPayment(["MIXED", "DIRECT"]), false);
  assert.equal(offersProtectedPayment(["DIRECT"]), false);
  assert.equal(offersProtectedPayment([]), false);
});

test("la riga accanto all'etichetta dice chi riceve i soldi, quando e a quale condizione", () => {
  for (const note of [PROTECTED_PAYMENT_NOTE, PROTECTED_DEPOSIT_NOTE, ONLINE_RELEASE_RULE]) {
    assert.match(note, /^Il professionista riceve /);
    assert.match(note, /solo quando confermi che il lavoro è terminato/);
    // "confermi il lavoro" si legge anche come "accetti il preventivo".
    assert.doesNotMatch(note, /confermi il lavoro|lavoro confermato/);
    assert.ok(note.includes(`${ONLINE_RELEASE_DAYS} giorni dopo la fine del lavoro se non segnali problemi`), note);
  }
  // Con il saldo diretto vale solo per l'acconto, e lo dice.
  assert.match(PROTECTED_DEPOSIT_NOTE, /riceve l'acconto/);
  assert.match(PROTECTED_DEPOSIT_NOTE, /non passa dal sito/);
});

test("la riga per il professionista dice a quale modo si riferisce", () => {
  assert.match(PROTECTED_PAYMENT_PRO_NOTE, /^Chi ti paga tutto con la carta/);
  assert.match(PROTECTED_PAYMENT_PRO_NOTE, /solo a lavoro terminato, quando lo conferma o dopo 7 giorni/);
  assert.doesNotMatch(PROTECTED_PAYMENT_PRO_NOTE, /lavoro confermato/);
});

test("le scritte non promettono una garanzia né una cifra", () => {
  for (const text of [PROTECTED_PAYMENT_LABEL, PROTECTED_PAYMENT_NOTE, PROTECTED_DEPOSIT_NOTE, ONLINE_RELEASE_RULE, PROTECTED_PAYMENT_PRO_NOTE]) {
    assert.doesNotMatch(text, /garan/i);
    assert.doesNotMatch(text, /€|euro/i);
    assert.doesNotMatch(text, /sicur|assicur|rimbors/i);
  }
  assert.match(PROTECTED_PAYMENT_PRO_NOTE, /Pagamento protetto/);
  assert.equal(PROTECTED_PAYMENT_HREF, "/problemi-e-rimborsi#pagamento-protetto");
});

// docs/changelog/2026-12-17-scritte-pagamenti-chiare.md
test("\"A lavoro finito\": dice chi scrive il prezzo finale e quando parte l'addebito", () => {
  // Prezzo unico 100 €, acconto 20%: il resto parte quando il professionista chiude il lavoro.
  const fixed = quotePaymentSplit("ONLINE", { totalMinEurCents: 10000, totalMaxEurCents: 10000 }, 20)!;
  assert.equal(quoteAutoBalanceHint(fixed, { totalMinEurCents: 10000 }), "Quando il professionista chiude il lavoro, in automatico sulla stessa carta.");
  // Forbice 80-120 €, acconto 20%: sopra il minimo il cliente ha 48 ore.
  const range = quotePaymentSplit("ONLINE", { totalMinEurCents: 8000, totalMaxEurCents: 12000 }, 20)!;
  assert.equal(
    quoteAutoBalanceHint(range, { totalMinEurCents: 8000 }),
    "Il prezzo finale lo scrive il professionista a lavoro finito. Fino a 80,00\u00a0€ (il minimo del preventivo) l'addebito parte subito sulla stessa carta; se è di più ti avvisiamo e hai 48 ore per dire se va bene, poi l'addebito parte.",
  );
  // Tutto online con la forbice: adesso il minimo, il resto solo se il prezzo finale è più alto.
  const minimumNow = quotePaymentSplit("ONLINE", { totalMinEurCents: 8000, totalMaxEurCents: 12000 }, 100)!;
  assert.equal(minimumNow.nowIsMinimum, true);
  assert.match(quoteAutoBalanceHint(minimumNow, { totalMinEurCents: 8000 }), /^Solo se il prezzo finale, scritto dal professionista a lavoro finito, supera 80,00\s€ \(il minimo del preventivo\): ti avvisiamo e hai 48 ore per dire se va bene, poi l'addebito parte sulla stessa carta\.$/);
});

test("il modulo del preventivo dice quanto costa farsi pagare online", () => {
  assert.equal(ONLINE_FEE_QUOTE_NOTE, "Su quello che il cliente paga online tratteniamo il 7% + IVA. Sul pagamento diretto nulla.");
});

test("nessuna scritta della scelta del pagamento dice \"confermi il lavoro\"", () => {
  for (const percent of [20, 100]) {
    const body = jobPaymentChoiceCopy("ONLINE", percent).body ?? "";
    assert.match(body, /quando confermi che il lavoro è terminato/);
    assert.doesNotMatch(body, /confermi il lavoro/);
  }
});
