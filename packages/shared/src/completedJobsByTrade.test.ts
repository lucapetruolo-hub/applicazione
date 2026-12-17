import assert from "node:assert/strict";
import { test } from "node:test";
import { completedJobsByTrade, completedJobsByTradeLine } from "./index";

const IDRAULICO = { slug: "idraulico", label: "Idraulico" };
const CLIMA = { slug: "climatizzazione", label: "Climatizzazione e caldaie" };
const FABBRO = { slug: "fabbro", label: "Fabbro" };

test("lavori per mestiere: solo con più mestieri e almeno un lavoro terminato in ognuno", () => {
  assert.deepEqual(completedJobsByTrade([IDRAULICO, CLIMA], ["idraulico", "climatizzazione", "idraulico"]), [
    { ...IDRAULICO, count: 2 },
    { ...CLIMA, count: 1 },
  ]);
  // Un mestiere solo: basta il totale.
  assert.deepEqual(completedJobsByTrade([IDRAULICO], ["idraulico", "idraulico"]), []);
  // Un mestiere senza lavori: niente zeri sul profilo.
  assert.deepEqual(completedJobsByTrade([IDRAULICO, CLIMA, FABBRO], ["idraulico", "climatizzazione"]), []);
  assert.deepEqual(completedJobsByTrade([IDRAULICO, CLIMA], []), []);
});

test("un lavoro di un mestiere che il profilo non ha più non si conta", () => {
  assert.deepEqual(completedJobsByTrade([IDRAULICO, CLIMA], ["idraulico", "climatizzazione", "fabbro"]), [
    { ...IDRAULICO, count: 1 },
    { ...CLIMA, count: 1 },
  ]);
});

test("la riga segue l'ordine dei mestieri e non supera mai il totale mostrato", () => {
  const rows = completedJobsByTrade([IDRAULICO, CLIMA], ["idraulico", "climatizzazione", "idraulico"]);
  assert.equal(completedJobsByTradeLine(rows, 3), "di cui Idraulico:\u00a02 · Climatizzazione e caldaie:\u00a01");
  // Lavori presi dall'agenda senza richiesta: il totale è più alto, "di cui" resta vero.
  assert.equal(completedJobsByTradeLine(rows, 5), "di cui Idraulico:\u00a02 · Climatizzazione e caldaie:\u00a01");
  assert.equal(completedJobsByTradeLine(rows, 2), null);
  assert.equal(completedJobsByTradeLine([], 4), null);
});
