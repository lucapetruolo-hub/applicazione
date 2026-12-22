import assert from "node:assert/strict";
import { test } from "node:test";
import { capitalizeFirst, displayBusinessName, greetingFirstName, ilGiorno, requestRowTitle, sameBusinessName } from "./displayText";

test("solo la prima lettera maiuscola", () => {
  assert.equal(capitalizeFirst("mercoledì 16 dicembre"), "Mercoledì 16 dicembre");
  assert.equal(capitalizeFirst("14 – 20 dicembre 2026"), "14 – 20 dicembre 2026");
  assert.equal(capitalizeFirst(""), "");
});

test("riga delle richieste da telefono: il lavoro, non solo \"Cliente\"", () => {
  assert.equal(requestRowTitle(null, "montaggio parquet"), "montaggio parquet");
  assert.equal(requestRowTitle("Mario Rossi", "montaggio  parquet"), "Mario Rossi · montaggio parquet");
  assert.equal(requestRowTitle(null, ""), "Cliente");
});

test("saluto con il nome della persona", () => {
  assert.equal(greetingFirstName("Luca Petruolo"), "Luca");
  assert.equal(greetingFirstName("LUCA"), "Luca");
  assert.equal(greetingFirstName(null), "");
});

test("nome dell'attività tutto maiuscolo con le iniziali maiuscole", () => {
  assert.equal(displayBusinessName("PETRUOLO MURATORE"), "Petruolo Muratore");
  assert.equal(displayBusinessName("EDILIZIA ROSSI E FIGLI SRL"), "Edilizia Rossi e Figli Srl");
  assert.equal(displayBusinessName("Idraulica Ferri"), "Idraulica Ferri");
  assert.equal(displayBusinessName("IDRAULICA DI MARCO"), "Idraulica Di Marco");
  assert.equal(displayBusinessName("ABC"), "ABC");
});

test("il profilo salva il nome dell'attività tutto maiuscolo con le iniziali maiuscole", async () => {
  const { professionalProfileSelfSchema } = await import("./schemas");
  const shape = professionalProfileSelfSchema.shape.businessName;
  assert.equal(shape.parse("PETRUOLO MURATORE"), "Petruolo Muratore");
  assert.equal(shape.parse("Idraulica Ferri"), "Idraulica Ferri");
});

test("l'8 e l'11 davanti a una data, il per le altre", () => {
  assert.equal(ilGiorno("8 ottobre 2026"), "l'8 ottobre 2026");
  assert.equal(ilGiorno("11 novembre"), "l'11 novembre");
  assert.equal(ilGiorno("1 dicembre"), "l'1 dicembre");
  assert.equal(ilGiorno("18 ottobre"), "il 18 ottobre");
  assert.equal(ilGiorno("13 settembre 2026"), "il 13 settembre 2026");
  assert.equal(ilGiorno("10 dicembre"), "il 10 dicembre");
});

// Bollino tolto a chi salvava il profilo con il nome in maiuscolo (22/12).
test("stesso nome dell'attività a parte maiuscole e spazi", () => {
  assert.equal(sameBusinessName("ROSSI IMPIANTI SRL", displayBusinessName("ROSSI IMPIANTI SRL")), true);
  assert.equal(sameBusinessName("Rossi  Impianti ", "rossi impianti"), true);
  assert.equal(sameBusinessName("Rossi Impianti", "Bianchi Impianti"), false);
});
