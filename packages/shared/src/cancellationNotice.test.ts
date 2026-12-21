import assert from "node:assert/strict";
import { test } from "node:test";
import { freeCancellationUntilLabel, rescheduleFreeCancelText as freeCancel } from "./cancellationNotice";

// Orari "di parete": 10 novembre 08:00 italiane salvate come 08:00 UTC.
test("annullamento gratuito fino al giorno e all'ora prima del preavviso", () => {
  assert.equal(freeCancellationUntilLabel("2026-11-10T08:00:00.000Z", 24), "lunedì 9 novembre alle 08:00");
  assert.equal(freeCancellationUntilLabel("2026-11-10T08:00:00.000Z", 72), "sabato 7 novembre alle 08:00");
});

// Prova alla cieca del 17/12/2026 (docs/changelog/2026-12-17-dubbi-prova-alla-cieca.md).

test("annullare dopo un'altra data del professionista: ore vere e cosa vale dopo", () => {
  for (const audience of ["client", "professional"] as const) {
    for (const online of [true, false]) {
      const text = freeCancel(audience, online, 48);
      assert.ok(text.endsWith("Dopo, valgono le regole di sempre per annullare."), text);
      assert.ok(!text.includes("preavviso"), text);
    }
    assert.match(freeCancel(audience, false, 48), /anche se mancano meno di 48 ore/);
    assert.match(freeCancel(audience, false, null), /anche se mancano meno di 24 ore/);
  }
});

// Terza prova alla cieca del 18/12/2026: "quanto è l'acconto che mi torna?"
// (docs/changelog/2026-12-20-lavoro-interrotto-pagamento.md).
test("annullare dopo un'altra data: si dice quanto è l'acconto pagato", () => {
  assert.match(freeCancel("client", true, 24, 30000).replace(/\u00a0/g, " "), /puoi annullare il lavoro: l'acconto di 300 € ti torna sulla carta\./);
  assert.match(freeCancel("professional", true, 24, 30000).replace(/\u00a0/g, " "), /può annullare: l'acconto di 300 € gli torna sulla carta\./);
  assert.match(freeCancel("client", true, 24, null), /puoi annullare il lavoro: l'acconto ti torna sulla carta\./);
});

// Quinta prova alla cieca: "nessuna delle due date: quali?" (Luca sì il 21/12,
// docs/changelog/2026-12-21-annulla-date-prezzo-motivo.md).
test("annullare dopo un'altra data: si dice quali sono le due date", () => {
  assert.match(freeCancel("client", true, 24), /^Se non ti va bene né la data di adesso né la nuova, finché non rispondi/);
  assert.match(freeCancel("professional", false, 24), /^Se al cliente non va bene né la data di adesso né la nuova, finché non risponde/);
});
