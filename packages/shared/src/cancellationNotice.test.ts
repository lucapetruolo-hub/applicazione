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

// docs/changelog/2026-12-23-ripensamento-14-giorni-accettazione.md
test("annullare dopo un'altra data, nei 14 giorni: in diretto non si paga mai, con l'acconto si dice fino a quando torna", () => {
  assert.match(freeCancel("client", false, 24, null, "2027-01-07T23:59:00.000Z"), /puoi annullare il lavoro: prima che inizi non paghi niente\.$/);
  assert.match(
    freeCancel("client", true, 24, 30000, "2027-01-07T23:59:00.000Z").replace(/\u00a0/g, " "),
    /Fino a giovedì 7 gennaio, prima che inizi, l'acconto di 300 € ti torna sulla carta\. Dopo, valgono le regole di sempre per annullare\.$/,
  );
});

// Quinta prova alla cieca: "nessuna delle due date: quali?" (Luca sì il 21/12,
// docs/changelog/2026-12-21-annulla-date-prezzo-motivo.md).
test("annullare dopo un'altra data: si dice quali sono le due date", () => {
  assert.match(freeCancel("client", true, 24), /^Se non ti va bene né la data di adesso né la nuova, finché non rispondi/);
  assert.match(freeCancel("professional", false, 24), /^Se al cliente non va bene né la data di adesso né la nuova, finché non risponde/);
});
