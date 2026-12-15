import { describe, expect, it } from "vitest";
import { farRequestsHint, type ClosedLeadDistance } from "./far-requests-hint";

const lead = (distanceKm: number, answered: boolean): ClosedLeadDistance => ({ distanceKm, answered });
const many = (n: number, distanceKm: number, answered: boolean) => Array.from({ length: n }, () => lead(distanceKm, answered));

describe("farRequestsHint (Oggi: restringi la zona)", () => {
  it("lascia senza risposta le lontane e risponde alle vicine: suggerisce", () => {
    const hint = farRequestsHint(35, [...many(5, 30, false), ...many(3, 10, true)]);
    expect(hint).toEqual({ far: 5, unanswered: 5, beyondKm: 25 });
  });

  it("con 50 km le lontane sono oltre i 40", () => {
    const hint = farRequestsHint(50, [...many(4, 45, false), lead(48, true), ...many(4, 38, true)]);
    expect(hint).toEqual({ far: 5, unanswered: 4, beyondKm: 40 });
  });

  it("non risponde a nessuna, nemmeno vicina: niente suggerimento sulla zona", () => {
    expect(farRequestsHint(35, [...many(6, 30, false), ...many(4, 10, false)])).toBeNull();
  });

  it("risponde a buona parte delle lontane: niente suggerimento", () => {
    expect(farRequestsHint(35, [...many(3, 30, false), ...many(3, 30, true), ...many(3, 10, true)])).toBeNull();
  });

  it("troppo pochi casi: niente suggerimento", () => {
    expect(farRequestsHint(35, [...many(4, 30, false), ...many(5, 10, true)])).toBeNull();
    expect(farRequestsHint(35, [...many(8, 30, false), ...many(2, 10, true)])).toBeNull();
  });

  it("zona già stretta: niente suggerimento", () => {
    expect(farRequestsHint(15, [...many(8, 12, false), ...many(5, 2, true)])).toBeNull();
  });
});
