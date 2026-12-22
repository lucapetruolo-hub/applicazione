import { test } from "node:test";
import assert from "node:assert/strict";
import {
  describePaymentOffer,
  jobPaymentChoiceCopy,
  ONLINE_PAYMENT_PRO_HOW,
  PAYMENT_MODE_NAME,
  PAYOUT_BANK_DAYS,
  QUOTE_PAYMENT_OPTION_LABEL,
  ONLINE_APP_FEE_PERCENT,
  ONLINE_FEE_QUOTE_NOTE,
  onlineApplicationFeeHoldEurCents,
  onlineFeeWithVatEurCents,
  onlineFeeWithVatPercentLabel,
  quoteAutoBalanceHint,
  quotePaymentSplit,
  ONLINE_RELEASE_DAYS,
  ONLINE_RELEASE_RULE,
  ONLINE_DEPOSIT_NOTE,
  ONLINE_PAYMENT_HOW_HREF,
  ONLINE_PAYMENT_HOW_LABEL,
  ONLINE_PAYMENT_NOTE,
  ONLINE_PAYMENT_PRO_NOTE,
} from "./onlinePayments";
import { categoryMayHaveTaxBonus } from "./accounting";
import { REFUND_CARD_DAYS, REFUND_CARD_WHEN, QUOTE_ONLINE_OPTION_HINT } from "./onlinePayments";
import { FAQ } from "./faq";

// docs/changelog/2026-12-17-pagamento-protetto.md, docs/changelog/2026-12-17-pagamento-protetto-limiti.md
// e docs/changelog/2026-12-17-percentuali-e-sette-giorni.md: il nome "Pagamento protetto" è stato tolto,
// resta "Come funziona" accanto ai modi con la carta e la frase su chi riceve i soldi e quando.
test("\"Come funziona\": nessuna scritta dice \"protetto\"", () => {
  assert.equal(ONLINE_PAYMENT_HOW_LABEL, "Come funziona");
  assert.equal(ONLINE_PAYMENT_HOW_HREF, "/problemi-e-rimborsi#pagamento-online");
  for (const text of [ONLINE_PAYMENT_HOW_LABEL, ONLINE_PAYMENT_NOTE, ONLINE_DEPOSIT_NOTE, ONLINE_RELEASE_RULE, ONLINE_PAYMENT_PRO_NOTE]) {
    assert.doesNotMatch(text, /protett/i);
  }
});

test("la riga sul pagamento con la carta dice chi riceve i soldi, quando e a quale condizione", () => {
  for (const note of [ONLINE_PAYMENT_NOTE, ONLINE_DEPOSIT_NOTE, ONLINE_RELEASE_RULE]) {
    assert.match(note, /^Il professionista riceve /);
    assert.match(note, /solo quando confermi che il lavoro è terminato/);
    // "confermi il lavoro" si legge anche come "accetti il preventivo".
    assert.doesNotMatch(note, /confermi il lavoro|lavoro confermato/);
    // I 7 giorni si contano da quando il professionista segna il lavoro come terminato: stesse parole dappertutto.
    assert.ok(note.includes(`${ONLINE_RELEASE_DAYS} giorni dopo che l'ha segnato come terminato, se non segnali problemi`), note);
    assert.doesNotMatch(note, /dopo la fine del lavoro/);
  }
  // Con il saldo diretto vale solo per l'acconto, e lo dice.
  assert.match(ONLINE_DEPOSIT_NOTE, /riceve l'acconto/);
  assert.match(ONLINE_DEPOSIT_NOTE, /non passa dal sito/);
});

test("la riga per il professionista dice che anche l'acconto arriva a lavoro terminato", () => {
  assert.equal(
    ONLINE_PAYMENT_PRO_NOTE,
    "Al cliente lo diciamo prima che paghi: ricevi i soldi, anche l'acconto, solo quando conferma che il lavoro è terminato, o 7 giorni dopo che l'hai segnato come terminato, se non segnala problemi.",
  );
});

test("le scritte non promettono una garanzia né una cifra", () => {
  for (const text of [ONLINE_PAYMENT_HOW_LABEL, ONLINE_PAYMENT_NOTE, ONLINE_DEPOSIT_NOTE, ONLINE_RELEASE_RULE, ONLINE_PAYMENT_PRO_NOTE]) {
    assert.doesNotMatch(text, /garan/i);
    assert.doesNotMatch(text, /€|euro/i);
    assert.doesNotMatch(text, /sicur|assicur|rimbors/i);
  }
});

// docs/changelog/2026-12-17-percentuali-e-sette-giorni.md: quello che scriviamo è quello che tratteniamo.
test("la trattenuta è il 7% + IVA, cioè l'8,54% di quanto pagato online", () => {
  assert.equal(ONLINE_APP_FEE_PERCENT, 7);
  assert.equal(onlineFeeWithVatPercentLabel(), "8,54%");
  // 200 €: 14,00 € di trattenuta + 3,08 € di IVA.
  assert.equal(onlineFeeWithVatEurCents(20_000), 1708);
  // È la stessa cifra che Stripe trattiene al pagamento (application fee).
  assert.equal(onlineApplicationFeeHoldEurCents(20_000), 1708);
  assert.equal(onlineApplicationFeeHoldEurCents(1_600), Math.round(1_600 * 0.07) + Math.round(Math.round(1_600 * 0.07) * 0.22));
});

// docs/changelog/2026-12-17-scritte-pagamenti-chiare.md
test("\"A lavoro finito\": dice chi scrive il prezzo finale e quando parte l'addebito", () => {
  // Prezzo unico 100 €, acconto 20%: il resto parte quando il professionista chiude il lavoro.
  const fixed = quotePaymentSplit("ONLINE", { totalMinEurCents: 10000, totalMaxEurCents: 10000 }, 20)!;
  assert.equal(quoteAutoBalanceHint(fixed, { totalMinEurCents: 10000 }), "Quando il professionista segna il lavoro come terminato, in automatico con la stessa carta.");
  // Forbice 80-120 €, acconto 20%: sopra il minimo il cliente ha 48 ore.
  const range = quotePaymentSplit("ONLINE", { totalMinEurCents: 8000, totalMaxEurCents: 12000 }, 20)!;
  assert.equal(
    quoteAutoBalanceHint(range, { totalMinEurCents: 8000 }),
    // Mai "l'addebito parte subito" (si leggeva "adesso"), e dice cosa succede se non sei d'accordo
    // (docs/changelog/2026-12-17-scritte-pagamenti-terzo-giro.md).
    "Il prezzo finale lo scrive il professionista a lavoro finito. Solo allora, se non supera 80,00\u00a0€ (il prezzo più basso del preventivo), il resto lo prendiamo dalla stessa carta. Se lo supera ti avvisiamo e da quel momento hai 48 ore: se va bene non devi fare nulla e dopo le 48 ore lo prendiamo, se non sei d'accordo segnali un problema e non prendiamo nulla finché la segnalazione è aperta.",
  );
  // Tutto online con la forbice: adesso il minimo, il resto solo se il prezzo finale è più alto.
  const minimumNow = quotePaymentSplit("ONLINE", { totalMinEurCents: 8000, totalMaxEurCents: 12000 }, 100)!;
  assert.equal(minimumNow.nowIsMinimum, true);
  assert.match(quoteAutoBalanceHint(minimumNow, { totalMinEurCents: 8000 }), /^Solo se il prezzo finale, scritto dal professionista a lavoro finito, supera 80,00\s€ \(il prezzo più basso del preventivo\)\. In quel caso ti avvisiamo e da quel momento hai 48 ore: se va bene non devi fare nulla e dopo le 48 ore prendiamo la differenza dalla stessa carta, se non sei d'accordo segnali un problema e non prendiamo nulla finché la segnalazione è aperta\.$/);
});

test("il modulo del preventivo dice quanto costa farsi pagare online", () => {
  assert.equal(ONLINE_FEE_QUOTE_NOTE, "Su quello che il cliente paga online tratteniamo il 7% + IVA (8,54% in tutto). Sul pagamento diretto nulla.");
});

test("nessuna scritta della scelta del pagamento dice \"confermi il lavoro\"", () => {
  for (const percent of [20, 100]) {
    const body = jobPaymentChoiceCopy("ONLINE", percent).body ?? "";
    assert.match(body, /quando confermi che il lavoro è terminato/);
    assert.doesNotMatch(body, /confermi il lavoro/);
  }
});

// docs/changelog/2026-12-17-scritte-pagamenti-terzo-giro.md
test("l'avviso della detrazione vale anche per Infissi e serramenti", () => {
  assert.equal(categoryMayHaveTaxBonus("infissi"), true);
  assert.equal(categoryMayHaveTaxBonus("idraulico"), true);
  assert.equal(categoryMayHaveTaxBonus("pulizie"), false);
});

// docs/changelog/2026-12-20-scritte-pagamenti-quarto-giro.md: un nome solo per ogni modo di pagare.
test("ogni modo di pagare ha lo stesso nome in scheda, \"Accetta\", PDF, email e modulo del professionista", () => {
  assert.equal(PAYMENT_MODE_NAME.ONLINE, "Con la carta, sul sito");
  for (const percent of [20, 100]) {
    for (const only of [true, false]) {
      assert.equal(jobPaymentChoiceCopy("ONLINE", percent, only).title, "Con la carta, sul sito");
      assert.equal(jobPaymentChoiceCopy("MIXED", percent, only).title, "Acconto con la carta, il resto direttamente al professionista");
    }
  }
  assert.equal(jobPaymentChoiceCopy("DIRECT", 20, true).title, "Direttamente al professionista");
  // Al professionista gli stessi nomi, con "a te".
  assert.deepEqual(QUOTE_PAYMENT_OPTION_LABEL, {
    ONLINE: "Con la carta, sul sito",
    MIXED: "Acconto con la carta, il resto direttamente a te",
    DIRECT: "Direttamente a te, in contanti o con bonifico",
  });
  // Nell'email e nella cronologia che legge il cliente, mai "a te" né i nomi di prima.
  const line = describePaymentOffer({ paymentOptions: ["DIRECT", "ONLINE", "MIXED"], depositPercent: 30 });
  assert.equal(line, "direttamente al professionista; con la carta, sul sito; acconto con la carta, il resto direttamente al professionista (acconto online 30%)");
  for (const text of [line, ...Object.values(QUOTE_PAYMENT_OPTION_LABEL), ...Object.values(PAYMENT_MODE_NAME)]) {
    assert.doesNotMatch(text, /online con carta|saldo online|saldo diretto|tutto diretto|consigliato/i);
  }
});

test("i giorni del bonifico sono gli stessi dietro la \"i\" del professionista e nelle domande frequenti", () => {
  assert.equal(PAYOUT_BANK_DAYS, "1-4 giorni lavorativi");
  assert.ok(ONLINE_PAYMENT_PRO_HOW.includes(`arriva sulla tua banca in ${PAYOUT_BANK_DAYS}`));
  assert.ok(FAQ.find((item) => item.id === "quando-arriva-bonifico")!.answer.includes(`in ${PAYOUT_BANK_DAYS}`));
  assert.doesNotMatch(ONLINE_PAYMENT_PRO_HOW, /protett|garanzia/i);
  // Stripe spiegato anche qui: chi apre solo la "i" non sa di chi è il conto.
  assert.ok(ONLINE_PAYMENT_PRO_HOW.includes("un conto a tuo nome presso Stripe, la società che gestisce i pagamenti con carta"));
  // Le domande frequenti usano i nomi dei modi, non "online con carta".
  assert.equal(FAQ.filter((item) => /online con carta/i.test(item.answer)).length, 0);
});

// Settimo giro (Luca, 22/12/2026, docs/changelog/2026-12-22-scritte-pagamenti-settimo-giro.md).
test("82: le frasi del saldo che parte da solo non usano più \"addebito\"", () => {
  const fixed = quotePaymentSplit("ONLINE", { totalMinEurCents: 10000, totalMaxEurCents: 10000 }, 20)!;
  const range = quotePaymentSplit("ONLINE", { totalMinEurCents: 8000, totalMaxEurCents: 12000 }, 20)!;
  for (const text of [QUOTE_ONLINE_OPTION_HINT, quoteAutoBalanceHint(fixed, { totalMinEurCents: 10000 }), quoteAutoBalanceHint(range, { totalMinEurCents: 8000 })]) {
    assert.doesNotMatch(text, /addebit/i, text);
  }
  assert.match(QUOTE_ONLINE_OPTION_HINT, /il resto lo prendiamo dalla stessa carta del cliente/);
    // "Si paga da solo" si leggeva anche "non lo pago io", "il pagamento parte" si confondeva con "rimborso partito".
    for (const text of [QUOTE_ONLINE_OPTION_HINT, quoteAutoBalanceHint(range, { totalMinEurCents: 8000 })]) assert.doesNotMatch(text, /si paga da sol|pagamento (non )?parte/, text);
  // 77: stesse parole di tutto il sito, mai "chiude il lavoro".
  assert.match(quoteAutoBalanceHint(fixed, { totalMinEurCents: 10000 }), /segna il lavoro come terminato/);
});

test("83: il rimborso sulla carta dice i giorni che dà Stripe, non \"pochi giorni\"", () => {
  // docs.stripe.com/refunds, letta il 22/12/2026: "approximately 5-10 business days later, depending upon the bank".
  assert.equal(REFUND_CARD_DAYS, "5-10 giorni lavorativi");
  assert.equal(REFUND_CARD_WHEN, "di solito in 5-10 giorni lavorativi");
});
