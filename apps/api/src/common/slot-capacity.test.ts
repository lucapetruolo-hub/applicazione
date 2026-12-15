import { describe, expect, it } from "vitest";
import { slotCapacity } from "./availability.util";

/**
 * Una regola sola per "questa fascia offre questa modalità?", sia nell'agenda
 * mostrata al cliente sia nei controlli all'invio
 * (docs/changelog/2026-12-15-fascia-scelta-poi-rifiutata.md).
 */
describe("slotCapacity", () => {
  const slot = { allowsHome: true, allowsOnline: false, homeMaxBookings: null, onlineMaxBookings: null };

  it("casella spuntata senza capienza scritta: vale 1", () => {
    expect(slotCapacity(slot, "HOME")).toBe(1);
  });

  it("casella non spuntata: modalità non offerta", () => {
    expect(slotCapacity(slot, "ONLINE")).toBeNull();
    expect(slotCapacity({ ...slot, allowsHome: false, homeMaxBookings: 3 }, "HOME")).toBeNull();
  });

  it("capienza scritta: usata così com'è", () => {
    expect(slotCapacity({ ...slot, homeMaxBookings: 4, allowsOnline: true, onlineMaxBookings: 2 }, "HOME")).toBe(4);
    expect(slotCapacity({ ...slot, homeMaxBookings: 4, allowsOnline: true, onlineMaxBookings: 2 }, "ONLINE")).toBe(2);
  });
});
