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
