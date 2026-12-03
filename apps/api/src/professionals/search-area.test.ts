import { describe, expect, it } from "vitest";
import { findComuneByName, italianComuni } from "@professionisti/shared";
import { calculateDistanceKm } from "../common/geo.util";
import { coveredComuni, hasNearbyResult, searchAreaBox, selectSearchArea, type SearchAreaCandidate } from "./search-area";

const milano = findComuneByName("Milano")!;
const monza = findComuneByName("Monza")!;
const bergamo = findComuneByName("Bergamo")!;
const torino = findComuneByName("Torino")!;
const roma = findComuneByName("Roma")!;

function at(id: string, comune: { lat: number; lon: number }): SearchAreaCandidate {
  return { id, latitude: comune.lat, longitude: comune.lon };
}

describe("selectSearchArea (ricerca per luogo con raggio)", () => {
  it("include i professionisti dei comuni vicini, non solo quello cercato", () => {
    const result = selectSearchArea(milano, [at("milano", milano), at("monza", monza), at("roma", roma)], 25);
    expect([...result.keys()].sort()).toEqual(["milano", "monza"]);
    expect(result.get("milano")).toBe(0);
    expect(result.get("monza")!).toBeGreaterThan(10);
  });

  it("se nel raggio non c'è nessuno, restituisce il professionista più vicino", () => {
    const result = selectSearchArea(milano, [at("bergamo", bergamo), at("torino", torino), at("roma", roma)], 25);
    expect([...result.keys()]).toEqual(["bergamo"]);
    expect(result.get("bergamo")!).toBeGreaterThan(25);
  });

  it("allargando, include tutti quelli alla stessa distanza del più vicino", () => {
    const result = selectSearchArea(milano, [at("bg1", bergamo), at("bg2", bergamo), at("torino", torino)], 25);
    expect([...result.keys()].sort()).toEqual(["bg1", "bg2"]);
  });

  it("non si allarga oltre il limite: troppo lontano non è un'alternativa", () => {
    // Milano-Roma sono circa 480 km, Milano-Bergamo circa 42.
    expect(selectSearchArea(milano, [at("roma", roma)], 25, 100).size).toBe(0);
    expect([...selectSearchArea(milano, [at("bergamo", bergamo), at("roma", roma)], 25, 100).keys()]).toEqual(["bergamo"]);
  });

  it("per un mestiere raro, fuori raggio tutti quelli entro il limite, non solo il più vicino", () => {
    // Milano-Bergamo circa 42 km, Milano-Torino circa 126, Milano-Roma circa 480.
    const result = selectSearchArea(milano, [at("bergamo", bergamo), at("torino", torino), at("roma", roma)], 25, 200, "all");
    expect([...result.keys()].sort()).toEqual(["bergamo", "torino"]);
    // Con qualcuno nel raggio restano solo quelli vicini.
    expect([...selectSearchArea(milano, [at("monza", monza), at("bergamo", bergamo)], 25, 200, "all").keys()]).toEqual(["monza"]);
  });

  it("con la zona di lavoro decide chi lavora qui, non la distanza fissa", () => {
    // Bergamo è a circa 42 km da Milano: fuori dai 25 km, ma "lavora qui" se la sua zona arriva.
    const result = selectSearchArea(milano, [{ ...at("bergamo", bergamo), covers: true }, { ...at("monza", monza), covers: false }], 25);
    expect([...result.keys()]).toEqual(["bergamo"]);
    // Nessuno lavora qui: il più vicino, anche se abita a pochi km ma non ci lavora.
    const nobody = selectSearchArea(milano, [{ ...at("monza", monza), covers: false }, { ...at("bergamo", bergamo), covers: false }], 25, 100);
    expect([...nobody.keys()]).toEqual(["monza"]);
  });

  it("ignora chi non ha coordinate", () => {
    expect(selectSearchArea(milano, [{ id: "x", latitude: 0, longitude: 0 }], 25).size).toBe(0);
  });
});

describe("hasNearbyResult (§370)", () => {
  it("vicino solo con qualcuno nel raggio", () => {
    expect(hasNearbyResult([])).toBe(false);
    expect(hasNearbyResult([{ distanceKm: 40 }])).toBe(false);
    expect(hasNearbyResult([{ distanceKm: 40 }, { distanceKm: 12 }])).toBe(true);
    expect(hasNearbyResult([{}])).toBe(true);
  });
});

describe("coveredComuni (città con professionisti vicini, §383)", () => {
  const latina = findComuneByName("Latina")!;
  const sabaudia = findComuneByName("Sabaudia")!;

  it("tiene i comuni entro il raggio, prima i più serviti", () => {
    const names = coveredComuni(italianComuni(), [{ latitude: latina.lat, longitude: latina.lon, radiusKm: 25 }, { latitude: sabaudia.lat, longitude: sabaudia.lon, radiusKm: 25 }]).map((c) => c.name);
    expect(names).toContain("Latina");
    expect(names).toContain("Sabaudia");
    expect(names).not.toContain("Milano");
    // Latina è vicina a tutti e due, Sabaudia anche: entrambe prima di un comune servito da uno solo.
    const served = coveredComuni(italianComuni(), [{ latitude: latina.lat, longitude: latina.lon, radiusKm: 25 }]).map((c) => c.name);
    expect(served.length).toBeLessThan(names.length);
  });

  it("conta la zona di lavoro di ognuno, non 25 km fissi", () => {
    const aprilia = findComuneByName("Aprilia")!;
    // Latina-Aprilia circa 25 km: con 10 km di raggio Aprilia non è servita, con 30 sì.
    expect(coveredComuni(italianComuni(), [{ latitude: latina.lat, longitude: latina.lon, radiusKm: 10 }]).map((c) => c.name)).not.toContain("Aprilia");
    expect(coveredComuni(italianComuni(), [{ latitude: latina.lat, longitude: latina.lon, radiusKm: 30 }]).map((c) => c.name)).toContain(aprilia.name);
  });

  it("senza posizione (0,0) nessun comune", () => {
    expect(coveredComuni(italianComuni(), [{ latitude: 0, longitude: 0, radiusKm: 25 }])).toEqual([]);
  });
});

describe("searchAreaBox (docs/changelog/2026-11-16-stelle-nel-profilo.md)", () => {
  it("contiene tutto ciò che sta entro la distanza massima, in ogni direzione, anche al nord", () => {
    for (const center of [{ lat: 41.4676, lon: 12.9037 }, { lat: 46.5, lon: 11.35 }, { lat: 37.5, lon: 15.08 }]) {
      const box = searchAreaBox(center, 100);
      for (let bearing = 0; bearing < 360; bearing += 15) {
        // Punto a 100 km nella direzione data (formula della sfera).
        const r = 100 / 6371;
        const lat1 = (center.lat * Math.PI) / 180;
        const lon1 = (center.lon * Math.PI) / 180;
        const b = (bearing * Math.PI) / 180;
        const lat2 = Math.asin(Math.sin(lat1) * Math.cos(r) + Math.cos(lat1) * Math.sin(r) * Math.cos(b));
        const lon2 = lon1 + Math.atan2(Math.sin(b) * Math.sin(r) * Math.cos(lat1), Math.cos(r) - Math.sin(lat1) * Math.sin(lat2));
        const point = { lat: (lat2 * 180) / Math.PI, lon: (lon2 * 180) / Math.PI };
        expect(calculateDistanceKm(center.lat, center.lon, point.lat, point.lon)).toBeCloseTo(100, 0);
        expect(point.lat).toBeGreaterThan(box.south);
        expect(point.lat).toBeLessThan(box.north);
        expect(point.lon).toBeGreaterThan(box.west);
        expect(point.lon).toBeLessThan(box.east);
      }
    }
  });
});
