import { test } from "node:test";
import assert from "node:assert/strict";
import { displayPersonName, identityReasonNeedsFiscalFix } from "./identityVerification";

test("il link ai dati fiscali solo quando il motivo li riguarda", () => {
  assert.equal(identityReasonNeedsFiscalFix("Il documento non coincide con i dati fiscali (cognome). Se nei dati fiscali c'è un errore correggilo."), true);
  assert.equal(identityReasonNeedsFiscalFix("Completa nome e cognome nei dati fiscali, poi rifai la verifica."), true);
  assert.equal(identityReasonNeedsFiscalFix("Non siamo riusciti a leggere i dati del documento: rifai la foto più nitida, con buona luce e senza riflessi."), false);
  assert.equal(identityReasonNeedsFiscalFix("Il selfie non è riuscito: rifallo da solo, guardando la fotocamera, con il viso ben illuminato."), false);
  assert.equal(identityReasonNeedsFiscalFix(null), false);
});

test("il nome scritto tutto minuscolo o tutto maiuscolo si mostra con le iniziali maiuscole", () => {
  assert.equal(displayPersonName("marco rossi"), "Marco Rossi");
  assert.equal(displayPersonName("  MARCO   ROSSI "), "Marco Rossi");
  assert.equal(displayPersonName("anna d'angelo"), "Anna D'Angelo");
  assert.equal(displayPersonName("gian-luca de luca"), "Gian-Luca De Luca");
  assert.equal(displayPersonName("niccolò"), "Niccolò");
  // Scritto già con le maiuscole: resta com'è.
  assert.equal(displayPersonName("Marco de Luca"), "Marco de Luca");
  assert.equal(displayPersonName("McDonald"), "McDonald");
});
