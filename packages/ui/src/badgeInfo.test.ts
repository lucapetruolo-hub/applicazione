import { test } from "node:test";
import assert from "node:assert/strict";
import { BADGE_INFO } from "./badgeInfo";

// docs/changelog/2026-12-17-pagamento-protetto.md: il fumetto "Pagamenti online"
// dice che i soldi restano fermi fino alla conferma del cliente, senza chiamarla garanzia.
test("fumetto \"Pagamenti online\": soldi fermi fino alla conferma, mai una garanzia sul lavoro", () => {
  const info = BADGE_INFO.stripeVerified;
  assert.match(info.text, /riceve i soldi solo quando confermi che il lavoro è terminato, oppure 7 giorni dopo che l'ha segnato come terminato, se non segnali problemi/);
  assert.doesNotMatch(info.text, /garan/i);
  assert.equal(info.note, "Non è una garanzia sulla qualità del lavoro.");
});
