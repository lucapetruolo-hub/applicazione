import assert from "node:assert/strict";
import { test } from "node:test";
import { MATERIAL_HINT, MATERIAL_HINT_CATEGORY_SLUGS, PROFESSIONAL_CATEGORIES, chosenTradesText, showsMaterialHint } from "./index";

/** Suggerimento "Se il materiale ce l'hai già, scrivilo qui." (docs/changelog/2026-12-17-cosa-ti-serve-e-altre-scelte.md). */
test("il suggerimento sul materiale c'è solo nei mestieri con pezzi", () => {
  assert.equal(showsMaterialHint(["idraulico"], "Il rubinetto perde"), true);
  assert.equal(showsMaterialHint(["pulizie", "infissi"], "Finestre da cambiare"), true);
  for (const slug of ["pulizie", "giardiniere", "traslochi", "dogsitter", "babysitter"]) {
    assert.equal(showsMaterialHint([slug], "Mi serve una mano"), false, slug);
  }
  assert.equal(showsMaterialHint([], "Il rubinetto perde"), false);
});

test("sparisce quando il cliente ha già scritto del materiale", () => {
  assert.equal(showsMaterialHint(["idraulico"], "Il rubinetto nuovo ce l'ho già"), false);
  assert.equal(showsMaterialHint(["imbianchino"], "La vernice l'ho già comprata"), false);
  assert.equal(showsMaterialHint(["elettricista"], "Il materiale lo porta lei"), false);
  assert.equal(showsMaterialHint(["idraulico"], "Il rubinetto perde già da ieri"), true);
});

test("ogni mestiere dell'elenco esiste, e la frase è una sola riga breve", () => {
  const known = new Set(PROFESSIONAL_CATEGORIES.map((c) => c.slug as string));
  for (const slug of MATERIAL_HINT_CATEGORY_SLUGS) assert.ok(known.has(slug), slug);
  assert.ok(MATERIAL_HINT.length <= 50);
});

test("a campo vuoto non si vede, nemmeno col mestiere arrivato dal link (prova alla cieca 18/12)", () => {
  assert.equal(showsMaterialHint(["idraulico"], ""), false);
  assert.equal(showsMaterialHint(["idraulico"], "   "), false);
  assert.equal(showsMaterialHint(["idraulico"], "Perde"), true);
});

test("i mestieri scelti si contano a parole, mai \"1 di 3\"", () => {
  assert.equal(chosenTradesText(0, 3), "Scegli fino a 3");
  assert.equal(chosenTradesText(1, 3), "1 mestiere scelto, massimo 3");
  assert.equal(chosenTradesText(2, 3), "2 mestieri scelti, massimo 3");
  assert.doesNotMatch(chosenTradesText(1, 3), /\d di \d/);
});
