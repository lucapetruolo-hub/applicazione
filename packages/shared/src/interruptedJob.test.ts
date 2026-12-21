import assert from "node:assert/strict";
import { test } from "node:test";
import { formatJobDays } from "./appointmentTime";
import { interruptedJobText, interruptedPaymentText } from "./interruptedJob";

// Seconda prova alla cieca del 17/12/2026 (docs/changelog/2026-12-18-migliorie-prova-alla-cieca.md).
test("Interrotto: chi, quando, perché e quanto chiede", () => {
  const base = { businessName: "Ricci Decorazioni", interruptedAt: "2026-12-17T16:00:00.000Z", askedByClient: false, reason: "Manca la vernice scelta.", finalAmountEurCents: 45000, quoteMinEurCents: 80000, quoteMaxEurCents: 95000 };
  // Gli importi hanno lo spazio che non va a capo prima di "€".
  assert.equal(
    interruptedJobText(base).replace(/\u00a0/g, " "),
    'Ricci Decorazioni ha interrotto il lavoro giovedì 17 dicembre. Il motivo, con le sue parole: "Manca la vernice scelta". Per il lavoro fatto chiede 450 €, al posto di 800–950 € del preventivo.',
  );
  assert.match(interruptedJobText({ ...base, askedByClient: true }), /giovedì 17 dicembre, come avevi chiesto\./);
  assert.equal(interruptedJobText({ ...base, reason: null, finalAmountEurCents: null }), "Ricci Decorazioni ha interrotto il lavoro giovedì 17 dicembre.");
});

// "Dal 16 al 17 dicembre, tranne il 19": un lavoro interrotto finisce prima del giorno saltato.
test("giorni del lavoro: i giorni saltati fuori dal lavoro non si dicono", () => {
  assert.equal(formatJobDays("2026-12-16T07:00:00.000Z", "2026-12-17T23:59:00.000Z", ["2026-12-19"]), "dal 16 al 17 dicembre");
  assert.equal(formatJobDays("2026-12-16T07:00:00.000Z", "2026-12-21T15:00:00.000Z", ["2026-12-18"]), "dal 16 al 21 dicembre, tranne il 18");
});

// Terza prova alla cieca del 18/12/2026: "non so quando pago né se l'acconto è già dentro"
// (docs/changelog/2026-12-20-lavoro-interrotto-pagamento.md).
test("Interrotto: come e quando si paga, e se l'acconto è compreso", () => {
  const n = (s: string | null) => s?.replace(/\u00a0/g, " ") ?? null;
  const online = { method: "ONLINE" as const, balanceDirect: false, directBalanceEurCents: null, depositEurCents: 30000, paidEurCents: 30000, refundedEurCents: 0, refundWaitingEurCents: 0, finalAmountEurCents: 88000, balanceDueEurCents: 58000, balanceAutoChargeAt: null as string | null };
  assert.equal(n(interruptedPaymentText(null, "Ricci")), "Non paghi nulla sul sito: lo paghi direttamente a Ricci.");
  assert.equal(n(interruptedPaymentText({ ...online, method: "DIRECT" }, "Ricci")), "Non paghi nulla sul sito: lo paghi direttamente a Ricci.");
  // Foto del 20/12: "Ricci Decorazioni S.r.l.." con due punti.
  assert.equal(n(interruptedPaymentText(null, "Ricci S.r.l.")), "Non paghi nulla sul sito: lo paghi direttamente a Ricci S.r.l.");
  assert.equal(
    n(interruptedPaymentText({ ...online, balanceAutoChargeAt: "2026-12-19T15:00:00.000Z" }, "Ricci")),
    "L'acconto di 300 € che hai già pagato online è compreso in questa cifra. Il resto, 580 €, lo addebitiamo sulla stessa carta quando confermi, o da solo sabato 19 dicembre alle 16:00 se non segnali un problema prima.",
  );
  assert.match(
    n(interruptedPaymentText({ ...online, balanceAutoChargeAt: "2026-12-19T15:00:00.000Z" }, "Ricci", true)) ?? "",
    /Il resto, 580 €, lo addebitiamo sulla stessa carta sabato 19 dicembre alle 16:00, se non segnali un problema prima\.$/,
  );
  assert.equal(
    n(interruptedPaymentText(online, "Ricci")),
    "L'acconto di 300 € che hai già pagato online è compreso in questa cifra. Il resto, 580 €, lo paghi online con il pulsante \"Paga il saldo\" qui sotto.",
  );
  assert.equal(
    n(interruptedPaymentText({ ...online, balanceDirect: true, directBalanceEurCents: 58000, balanceDueEurCents: 0 }, "Ricci")),
    "L'acconto di 300 € che hai già pagato online è compreso in questa cifra: il resto, 580 €, lo paghi direttamente a Ricci.",
  );
  assert.equal(
    n(interruptedPaymentText({ ...online, finalAmountEurCents: 20000, balanceDueEurCents: 0 }, "Ricci")),
    "L'acconto di 300 € che hai già pagato online copre tutto il lavoro: la differenza, 100 €, torna sulla tua carta in 5-10 giorni lavorativi.",
  );
  assert.equal(
    n(interruptedPaymentText({ ...online, paidEurCents: 88000, balanceDueEurCents: 0 }, "Ricci")),
    "I 880 € che hai già pagato online sono compresi in questa cifra: non devi pagare altro.",
  );
});
