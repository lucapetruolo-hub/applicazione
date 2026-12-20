import assert from "node:assert/strict";
import { test } from "node:test";
import { formatJobDays } from "./appointmentTime";
import { interruptedJobText } from "./interruptedJob";

// Seconda prova alla cieca del 17/12/2026 (docs/changelog/2026-12-18-migliorie-prova-alla-cieca.md).
test("Interrotto: chi, quando, perché e quanto chiede", () => {
  const base = { businessName: "Ricci Decorazioni", interruptedAt: "2026-12-17T16:00:00.000Z", askedByClient: false, reason: "Manca la vernice scelta.", finalAmountEurCents: 45000, quoteMinEurCents: 80000, quoteMaxEurCents: 95000 };
  // Gli importi hanno lo spazio che non va a capo prima di "€".
  assert.equal(
    interruptedJobText(base).replace(/\u00a0/g, " "),
    'Ricci Decorazioni ha interrotto il lavoro giovedì 17 dicembre. Motivo: "Manca la vernice scelta". Per il lavoro fatto chiede 450 €, al posto di 800–950 € del preventivo.',
  );
  assert.match(interruptedJobText({ ...base, askedByClient: true }), /giovedì 17 dicembre, come avevi chiesto\./);
  assert.equal(interruptedJobText({ ...base, reason: null, finalAmountEurCents: null }), "Ricci Decorazioni ha interrotto il lavoro giovedì 17 dicembre.");
});

// "Dal 16 al 17 dicembre, tranne il 19": un lavoro interrotto finisce prima del giorno saltato.
test("giorni del lavoro: i giorni saltati fuori dal lavoro non si dicono", () => {
  assert.equal(formatJobDays("2026-12-16T07:00:00.000Z", "2026-12-17T23:59:00.000Z", ["2026-12-19"]), "dal 16 al 17 dicembre");
  assert.equal(formatJobDays("2026-12-16T07:00:00.000Z", "2026-12-21T15:00:00.000Z", ["2026-12-18"]), "dal 16 al 21 dicembre, tranne il 18");
});
