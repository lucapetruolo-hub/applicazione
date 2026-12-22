import { test } from "node:test";
import assert from "node:assert/strict";
import { entityTypeChangeBlockedMessage, entityTypeChangeBlockers, entityTypeChangeClosesVat, entityTypeChangeNeedsClosure, entityTypeChangeNeedsNewStripeAccount, entityTypeChangeNotice } from "./entityTypeChange";

// docs/changelog/2026-12-22-cambio-tipo-privato-partita-iva.md

test("solo aprire la partita IVA non aspetta i lavori aperti", () => {
  assert.equal(entityTypeChangeNeedsClosure("PRIVATE_INDIVIDUAL", "SOLE_PROPRIETOR"), false);
  assert.equal(entityTypeChangeNeedsClosure("SOLE_PROPRIETOR", "PRIVATE_INDIVIDUAL"), true);
  assert.equal(entityTypeChangeNeedsClosure("PRIVATE_INDIVIDUAL", "BUSINESS"), true);
  assert.equal(entityTypeChangeNeedsClosure("BUSINESS", "SOLE_PROPRIETOR"), true);
  assert.equal(entityTypeChangeNeedsClosure(null, "BUSINESS"), false);
  assert.equal(entityTypeChangeNeedsClosure("BUSINESS", "BUSINESS"), false);
});

test("su Stripe cambia il conto solo da o verso un'azienda", () => {
  assert.equal(entityTypeChangeNeedsNewStripeAccount("PRIVATE_INDIVIDUAL", "SOLE_PROPRIETOR"), false);
  assert.equal(entityTypeChangeNeedsNewStripeAccount("SOLE_PROPRIETOR", "BUSINESS"), true);
  assert.equal(entityTypeChangeNeedsNewStripeAccount("BUSINESS", "PRIVATE_INDIVIDUAL"), true);
});

test("la conferma della partita IVA chiusa serve solo a chi torna privato", () => {
  assert.equal(entityTypeChangeClosesVat("SOLE_PROPRIETOR", "PRIVATE_INDIVIDUAL"), true);
  assert.equal(entityTypeChangeClosesVat("PRIVATE_INDIVIDUAL", "SOLE_PROPRIETOR"), false);
});

test("il messaggio elenca quello che è aperto", () => {
  const blockers = entityTypeChangeBlockers({ jobs: 2, issues: 1, bankDisputes: 0, heldLabel: "50 €", owedLabel: null });
  assert.equal(
    entityTypeChangeBlockedMessage(blockers),
    "Per ora non puoi cambiare: hai ancora 2 lavori accettati da finire, 1 segnalazione di un cliente e 50 € pagati online che devono ancora arrivarti. Un lavoro si chiude con i dati con cui è stato accettato.",
  );
});

test("l'avviso prima di salvare: niente se il tipo non cambia", () => {
  assert.equal(entityTypeChangeNotice("BUSINESS", "BUSINESS"), null);
  assert.equal(entityTypeChangeNotice(null, "BUSINESS"), null);
  assert.match(entityTypeChangeNotice("SOLE_PROPRIETOR", "PRIVATE_INDIVIDUAL")!.changes[0]!, /ricevuta/);
  assert.match(entityTypeChangeNotice("PRIVATE_INDIVIDUAL", "SOLE_PROPRIETOR", true)!.changes.join(" "), /non aumentano/);
  // Chi non applica l'IVA (forfettario) non legge una riga sull'IVA.
  assert.doesNotMatch(entityTypeChangeNotice("PRIVATE_INDIVIDUAL", "SOLE_PROPRIETOR", false)!.changes.join(" "), /IVA/);
  assert.match(entityTypeChangeNotice("PRIVATE_INDIVIDUAL", "SOLE_PROPRIETOR", false)!.changes.join(" "), /restano uguali/);
  assert.match(entityTypeChangeNotice("PRIVATE_INDIVIDUAL", "BUSINESS")!.changes.join(" "), /non aumentano/);
  assert.match(entityTypeChangeNotice("SOLE_PROPRIETOR", "PRIVATE_INDIVIDUAL")!.changes.join(" "), /saltuari/);
});
