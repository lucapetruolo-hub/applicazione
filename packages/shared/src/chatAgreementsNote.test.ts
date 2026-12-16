import { test } from "node:test";
import assert from "node:assert/strict";
import { CHAT_AGREEMENTS_NOTE, QUOTE_ACCEPTED_EVENT_START, isQuoteAcceptedEvent } from "./chatAgreementsNote";

test("la riga sugli accordi compare solo sotto il passo automatico dell'accettazione", () => {
  for (const tail of [
    " e pagato l'acconto online: lavoro fissato, saldo online a lavoro finito.",
    " e pagato l'acconto online: lavoro fissato, saldo diretto al professionista.",
    ": lavoro fissato, pagamento diretto al professionista.",
  ]) {
    assert.equal(isQuoteAcceptedEvent({ automatic: true, message: QUOTE_ACCEPTED_EVENT_START + tail }), true);
  }
  // La stessa frase scritta a mano in chat non è il passo del sistema.
  assert.equal(isQuoteAcceptedEvent({ automatic: false, message: `${QUOTE_ACCEPTED_EVENT_START}: lavoro fissato.` }), false);
  assert.equal(isQuoteAcceptedEvent({ message: `${QUOTE_ACCEPTED_EVENT_START}: lavoro fissato.` }), false);
  // Altri passi automatici e messaggi nascosti: niente riga.
  assert.equal(isQuoteAcceptedEvent({ automatic: true, message: "Il professionista ha inviato un preventivo." }), false);
  assert.equal(isQuoteAcceptedEvent({ automatic: true, hidden: true, message: "" }), false);
});

test("la riga sugli accordi non promette nulla a nome della piattaforma", () => {
  // Regola dell'intermediario (CLAUDE.md §5.18): un consiglio, mai "garantiamo".
  assert.doesNotMatch(CHAT_AGREEMENTS_NOTE, /garant/i);
  assert.ok(CHAT_AGREEMENTS_NOTE.length <= 120);
});
