import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { enterAction } from "./autocompleteModel";

// Giro delle novità del 17/12: da computer l'Invio nel campo città non avviava la ricerca.
describe("Invio nel campo con suggerimenti", () => {
  it("con un'opzione evidenziata la sceglie", () => {
    assert.equal(enterAction("Enter", true, 0, true), "choose");
  });
  it("senza opzione evidenziata avvia la ricerca", () => {
    assert.equal(enterAction("Enter", true, -1, true), "submit");
    assert.equal(enterAction("Enter", false, -1, true), "submit");
  });
  it("senza una ricerca da avviare non fa niente", () => {
    assert.equal(enterAction("Enter", false, -1, false), null);
  });
  it("gli altri tasti non c'entrano", () => {
    assert.equal(enterAction("ArrowDown", true, -1, true), null);
  });
});
