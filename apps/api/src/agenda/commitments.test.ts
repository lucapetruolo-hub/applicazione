import { describe, expect, it } from "vitest";
import { countBookingsInSlot, countOverlapping, loadCommitments } from "./commitments";

/**
 * "I lavori di più giorni occupano i miei orari"
 * (docs/changelog/2026-12-10-lavori-piu-giorni-agenda-occupata.md): acceso, un
 * lavoro dal lunedì al giovedì 08-17 occupa 08-17 di ogni giorno (non le notti,
 * non i giorni saltati); spento, non occupa nulla come prima (§310).
 */
function db(blocks: boolean) {
  return {
    booking: {
      findMany: async () => [
        {
          professionalProfileId: "p1",
          scheduledAt: new Date("2026-12-14T08:00:00.000Z"),
          scheduledEndAt: new Date("2026-12-17T17:00:00.000Z"),
          serviceMode: "HOME",
          skippedDays: ["2026-12-16"],
        },
      ],
    },
    externalJob: { findMany: async () => [] },
    professionalProfile: { findMany: async () => (blocks ? [{ id: "p1" }] : []) },
  };
}

describe("lavori su più giorni nell'agenda", () => {
  it("acceso: occupa ogni giorno di lavoro nel suo orario", async () => {
    const commitments = (await loadCommitments(db(true) as never, ["p1"], new Date("2026-12-14T00:00:00.000Z"), new Date("2026-12-18T00:00:00.000Z"))).get("p1")!;
    expect(commitments).toHaveLength(3);
    expect(countBookingsInSlot(commitments, "2026-12-15", "14:00", "20:00", "HOME")).toBe(1);
    // Di notte, nel giorno saltato e online è libero.
    expect(countBookingsInSlot(commitments, "2026-12-15", "18:00", "20:00", "HOME")).toBe(0);
    expect(countBookingsInSlot(commitments, "2026-12-16", "08:00", "13:00", "HOME")).toBe(0);
    expect(countBookingsInSlot(commitments, "2026-12-15", "08:00", "13:00", "ONLINE")).toBe(0);
    expect(countOverlapping(commitments, new Date("2026-12-17T10:00:00.000Z"), new Date("2026-12-17T11:00:00.000Z"), "HOME")).toBe(1);
  });

  it("spento: non occupa nulla, come prima", async () => {
    const commitments = (await loadCommitments(db(false) as never, ["p1"], new Date("2026-12-14T00:00:00.000Z"), new Date("2026-12-18T00:00:00.000Z"))).get("p1")!;
    expect(commitments).toHaveLength(1);
    expect(countBookingsInSlot(commitments, "2026-12-15", "14:00", "20:00", "HOME")).toBe(0);
  });
});
