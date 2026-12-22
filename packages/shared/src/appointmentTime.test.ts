import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { bookingMoment } from "./appointmentTime";

/** Ore di parete italiane come UTC finto; 17/12 10:13 a Roma = 09:13 UTC. */
const NOW = new Date("2026-12-17T09:13:00Z");
const today = { scheduledAt: "2026-12-17T07:30:00.000Z", scheduledEndAt: "2026-12-17T16:30:00.000Z", onTheWayAt: null };

describe("bookingMoment", () => {
  it("lavoro fissato a quest'ora: in corso", () => {
    assert.deepEqual(bookingMoment({ status: "CONFIRMED", ...today }, NOW), { kind: "inProgress" });
  });

  // Giro delle novità del 17/12/2026: interrotto alle 10 restava "In corso".
  it("chiuso dal professionista, anche prima dell'ora di fine: finito", () => {
    assert.deepEqual(bookingMoment({ status: "COMPLETED", ...today }, NOW), { kind: "over" });
  });

  it("annullato: nessun momento", () => {
    assert.equal(bookingMoment({ status: "CANCELED", ...today }, NOW), null);
  });
});

it("addebito da solo: a fine giornata italiana (23:00), mai prima del momento dato", async () => {
  const { endOfItalianDayFrom, formatItalianDay } = await import("./appointmentTime");
  // Inverno (UTC+1): 24/12 07:01 italiane -> 24/12 23:00 italiane = 22:00 UTC.
  assert.equal(endOfItalianDayFrom(new Date("2026-12-24T06:01:00.000Z")).toISOString(), "2026-12-24T22:00:00.000Z");
  // Già dopo le 23:00: il giorno dopo.
  assert.equal(endOfItalianDayFrom(new Date("2026-12-24T22:30:00.000Z")).toISOString(), "2026-12-25T22:00:00.000Z");
  // Dopo mezzanotte italiana ma prima in UTC: è già il giorno dopo in Italia.
  assert.equal(endOfItalianDayFrom(new Date("2026-12-24T23:30:00.000Z")).toISOString(), "2026-12-25T22:00:00.000Z");
  // Estate (UTC+2).
  assert.equal(endOfItalianDayFrom(new Date("2026-07-10T08:00:00.000Z")).toISOString(), "2026-07-10T21:00:00.000Z");
  // Giorno del cambio d'ora (29/03/2026, ora legale dalle 02:00): 23:00 italiane = 21:00 UTC.
  assert.equal(endOfItalianDayFrom(new Date("2026-03-29T00:30:00.000Z")).toISOString(), "2026-03-29T21:00:00.000Z");
  assert.equal(formatItalianDay("2026-12-24T22:00:00.000Z"), "giovedì 24 dicembre");
  const { formatAutoChargeDay } = await import("./appointmentTime");
  assert.equal(formatAutoChargeDay("2026-12-24T22:00:00.000Z"), "giovedì 24 dicembre alle 23");
  assert.equal(formatAutoChargeDay("2026-07-10T21:00:00.000Z"), "venerdì 10 luglio alle 23");
});
