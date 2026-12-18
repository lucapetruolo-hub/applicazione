import { test } from "node:test";
import assert from "node:assert/strict";
import { areaBeyondKm, areaButtonLabel, areaContains, countInArea, pinInList, professionalsCount, widenArea } from "./mapList";

/** Mappa ed elenco allineati (docs/changelog/2026-12-17-mappa-ed-elenco-allineati.md). */

const roma = { latitude: 41.9, longitude: 12.5 };
const latina = { latitude: 41.47, longitude: 12.9, outsideList: true as const };
const zonaRoma = { north: 42, south: 41.8, east: 12.6, west: 12.4 };
const zonaLatina = { north: 41.6, south: 41.4, east: 13, west: 12.8 };

test("prima del pulsante: nell'elenco chi è nella ricerca per luogo, grigio chi l'API segna fuori", () => {
  assert.equal(pinInList(roma, null), true);
  assert.equal(pinInList(latina, null), false);
});

test("dopo il pulsante: nell'elenco chi sta nella zona cercata, anche se era fuori dalla ricerca per luogo", () => {
  assert.equal(pinInList(latina, zonaLatina), true);
  assert.equal(pinInList(roma, zonaLatina), false);
});

test("il numero del pulsante conta i puntini nell'inquadratura, senza quelli senza posizione", () => {
  const senzaPosizione = { latitude: 0, longitude: 0 };
  assert.equal(countInArea([roma, latina, senzaPosizione], zonaRoma), 1);
  assert.equal(countInArea([roma, latina], { north: 42, south: 41.4, east: 13, west: 12.4 }), 2);
  assert.equal(countInArea([], zonaRoma), 0);
});

test("scritte del pulsante e dei numeri, al singolare e al plurale", () => {
  assert.equal(areaButtonLabel(null), "Cerca in quest'area");
  assert.equal(areaButtonLabel(1), "Mostra 1 professionista in quest'area");
  assert.equal(areaButtonLabel(8), "Mostra 8 professionisti in quest'area");
  assert.equal(professionalsCount(1), "1 professionista");
  assert.equal(professionalsCount(0), "0 professionisti");
});

test("oltre 100 km dal luogo cercato la mappa lo dice", () => {
  const milano = { lat: 45.46, lon: 9.19 };
  assert.equal(areaBeyondKm({ north: 45.6, south: 45.3, east: 9.4, west: 9.0 }, milano, 100), false);
  // Tutta Italia inquadrata.
  assert.equal(areaBeyondKm({ north: 47, south: 36.5, east: 18.5, west: 6.6 }, milano, 100), true);
  // Un piccolo spostamento poco oltre i 100 km (fino a Torino, ~125 km) non basta.
  assert.equal(areaBeyondKm({ north: 45.6, south: 45.3, east: 9.4, west: 7.6 }, milano, 100), false);
  // Un lato a ~200 km sì.
  assert.equal(areaBeyondKm({ north: 45.6, south: 45.3, east: 9.4, west: 6.6 }, milano, 100), true);
});

test("la zona chiesta è più grande e contiene l'inquadratura, uno spostamento piccolo resta dentro", () => {
    const area = { north: 46, south: 44, east: 10, west: 8 };
    const wide = widenArea(area);
    assert.deepEqual(wide, { north: 46.5, south: 43.5, east: 10.5, west: 7.5 });
    assert.ok(areaContains(wide, area));
    assert.ok(areaContains(wide, { north: 46.3, south: 44.3, east: 10.2, west: 8.2 }));
    assert.ok(!areaContains(wide, { north: 47, south: 45, east: 10, west: 8 }));
});
