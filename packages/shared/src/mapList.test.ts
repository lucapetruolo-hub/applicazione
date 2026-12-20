import { test } from "node:test";
import assert from "node:assert/strict";
import { areaBeyondKm, areaContains, professionalsCount, widenArea } from "./mapList";

/** Mappa ed elenco (docs/changelog/2026-12-20-mappa-come-airbnb.md). */

test("numero dei professionisti al singolare e al plurale", () => {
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
