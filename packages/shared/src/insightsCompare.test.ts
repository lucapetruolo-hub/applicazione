import assert from "node:assert/strict";
import { test } from "node:test";
import type { ProfessionalInsights } from "./dashboard";
import { areaGroupText, insightsCompareSubtitle } from "./insightsCompare";

const base: ProfessionalInsights = {
  areaLabel: "Idraulico a Bari",
  areaProfessionals: 0,
  avgResponseTimeMinutes: 30,
  areaAvgResponseTimeMinutes: null,
  rating: 4.8,
  reviewCount: 3,
  profileViews30d: 12,
  areaAvgProfileViews30d: null,
  chatReplyMinutes: null,
  areaChatReplyMinutes: null,
};

test("senza medie della zona niente \"Rispetto agli altri\"", () => {
  assert.equal(insightsCompareSubtitle(base), null);
  // La media della chat senza il proprio tempo in chat non si vede.
  assert.equal(insightsCompareSubtitle({ ...base, areaChatReplyMinutes: 20 }), null);
});

test("con almeno una media della zona il sottotitolo c'è", () => {
  const expected = "Rispetto agli altri professionisti di Idraulico a Bari";
  assert.equal(insightsCompareSubtitle({ ...base, areaAvgProfileViews30d: 8 }), expected);
  assert.equal(insightsCompareSubtitle({ ...base, areaAvgResponseTimeMinutes: 45 }), expected);
  assert.equal(insightsCompareSubtitle({ ...base, chatReplyMinutes: 10, areaChatReplyMinutes: 20 }), expected);
});

test("la zona si legge \"della categoria Idraulico a Bari\", non \"di Idraulico\" (22/12)", () => {
  assert.equal(areaGroupText({ areaLabel: "Idraulico a Bari", areaCategories: ["Idraulico"], areaCity: "Bari" }), "della categoria Idraulico a Bari");
  assert.equal(
    areaGroupText({ areaLabel: "x", areaCategories: ["Idraulico", "Imbianchino", "Elettricista"], areaCity: "Bari" }),
    "delle categorie Idraulico, Imbianchino ed Elettricista a Bari",
  );
  // API vecchia: com'era.
  assert.equal(areaGroupText({ areaLabel: "Idraulico a Bari" }), "di Idraulico a Bari");
});
