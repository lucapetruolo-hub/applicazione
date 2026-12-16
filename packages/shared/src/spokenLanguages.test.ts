import assert from "node:assert/strict";
import { test } from "node:test";
import { spokenLanguagesInSentence } from "./spokenLanguages";

test("nella frase \"Parla …\" le lingue vanno in minuscolo, le sigle restano", () => {
  assert.equal(spokenLanguagesInSentence(["Italiano", "Inglese"]), "italiano, inglese");
  assert.equal(spokenLanguagesInSentence(["Italiano", "LIS"]), "italiano, LIS");
  assert.equal(spokenLanguagesInSentence([]), "");
});
