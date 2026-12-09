import assert from "node:assert/strict";
import { test } from "node:test";
import { comuneSlug, findComuneByName, findComuneBySlug } from "./data/comuni";

// docs/changelog/2026-12-02-nomi-dei-comuni.md
const casi: [scritto: string, nome: string, provincia: string][] = [
  ["Roma", "Roma", "RM"],
  ["  roma  ", "Roma", "RM"],
  ["Forli", "Forlì", "FC"],
  ["forli", "Forlì", "FC"],
  ["Roma (RM)", "Roma", "RM"],
  ["Roma, RM", "Roma", "RM"],
  ["Roma RM", "Roma", "RM"],
  ["Roma - rm", "Roma", "RM"],
  ["Reggio Calabria", "Reggio di Calabria", "RC"],
  ["Reggio Emilia", "Reggio nell'Emilia", "RE"],
  ["Bozen", "Bolzano", "BZ"],
  ["Ionadi", "Jonadi", "VV"],
  ["Castro", "Castro", "BG"],
  ["Castro (BG)", "Castro", "BG"],
  ["Castro (LE)", "Castro (LE)", "LE"],
  ["Castro LE", "Castro (LE)", "LE"],
  ["castro, le", "Castro (LE)", "LE"],
  ["San Teodoro SS", "San Teodoro (SS)", "SS"],
  ["San Teodoro", "San Teodoro", "ME"],
  ["Samone (TN)", "Samone (TN)", "TN"],
  ["Paterno", "Paterno", "PZ"],
  ["Paternò", "Paternò", "CT"],
  ["Paterno CT", "Paternò", "CT"],
  ["Montecatini Terme", "Montecatini-Terme", "PT"],
  ["Sant Antioco", "Sant'Antioco", "SU"],
  ["Ne", "Ne", "GE"],
];

for (const [scritto, nome, provincia] of casi) {
  test(`"${scritto}" è ${nome} (${provincia})`, () => {
    const comune = findComuneByName(scritto);
    assert.equal(comune?.name, nome);
    assert.equal(comune?.province, provincia);
  });
}

test("una sigla sbagliata non porta in un altro comune", () => {
  assert.equal(findComuneByName("Roma (MI)"), undefined);
  assert.equal(findComuneByName("Ostia"), undefined);
  assert.equal(findComuneByName(""), undefined);
});

test("gli omonimi hanno ognuno la sua pagina", () => {
  assert.equal(comuneSlug("Castro"), "castro");
  assert.equal(comuneSlug("Castro (LE)"), "castro-le");
  assert.equal(findComuneBySlug("castro-le")?.province, "LE");
  assert.equal(comuneSlug("Forli"), "forli");
  assert.equal(comuneSlug("Reggio Calabria"), "reggio-di-calabria");
});

test("in Sardegna le sigle sono quelle di oggi", () => {
  assert.equal(findComuneByName("Olbia")?.province, "SS");
  assert.equal(findComuneByName("Carbonia")?.province, "SU");
  assert.equal(findComuneByName("Tortolì")?.province, "NU");
  assert.equal(findComuneByName("Olbia SS")?.name, "Olbia");
});
