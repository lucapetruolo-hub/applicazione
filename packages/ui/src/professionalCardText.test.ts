import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cardPlaceLine, formatDistanceKm, priceUnitSuffix } from "./cardText";

// Collaudo dell'08/11/2026: "da 50 € undefined" (E6-02) e "a 0 km" (E6-20).
describe("priceUnitSuffix", () => {
  it("non scrive nulla per il prezzo a lavoro", () => {
    assert.equal(priceUnitSuffix("JOB"), "");
    assert.equal(priceUnitSuffix(undefined), "");
  });
  it("scrive l'unità quando c'è", () => {
    assert.equal(priceUnitSuffix("HOUR"), " all'ora");
    assert.equal(priceUnitSuffix("SQUARE_METER"), " al m²");
  });
});

describe("formatDistanceKm", () => {
  it("non dice mai 0 km", () => {
    assert.equal(formatDistanceKm(0), "a meno di 1 km");
    assert.equal(formatDistanceKm(0.4), "a meno di 1 km");
  });
  it("un decimale sotto i 10 km, intero sopra", () => {
    assert.equal(formatDistanceKm(3.46), "a 3,5 km");
    assert.equal(formatDistanceKm(12.6), "a 13 km");
  });
});

// Prova alla cieca del 20/12: "Roma · a 24 km dal centro di Roma" non si capiva,
// e con "dal centro" da solo non si sapeva di quale centro.
describe("cardPlaceLine", () => {
  it("scrive il quartiere senza ripetere il comune", () => {
    assert.equal(cardPlaceLine({ city: "Roma", cityArea: "Lido di Ostia", distanceKm: 24, distanceFrom: "dal centro di Roma" }), "Lido di Ostia · a 24 km dal centro di Roma");
    assert.equal(cardPlaceLine({ city: "Roma", distanceKm: 24, distanceFrom: "dal centro di Roma" }), "Roma · a 24 km dal centro di Roma");
  });
  it("mette il comune tra parentesi quando la riga non lo dice", () => {
    assert.equal(cardPlaceLine({ city: "Fiumicino", distanceKm: 25, distanceFrom: "dal centro di Roma" }), "Fiumicino · a 25 km dal centro di Roma");
    assert.equal(cardPlaceLine({ city: "Roma", cityArea: "Trastevere", distanceKm: 3, distanceFrom: "da Ostia" }), "Trastevere (Roma) · a 3 km da Ostia");
    assert.equal(cardPlaceLine({ city: "Latina", cityArea: "Borgo Sabotino" }), "Borgo Sabotino (Latina)");
  });
});
