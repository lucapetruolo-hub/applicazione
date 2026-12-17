import { describe, expect, it } from "vitest";
import { earlyCompletionDates } from "./bookings.service";

/**
 * Lavoro chiuso prima del giorno fissato (giro delle novità del 17/12/2026,
 * docs/changelog/2026-12-17-errori-giro-novita.md): resta nelle sue ore di
 * sempre, mai di notte. Orari in ora italiana "di parete" (UTC finto) per le
 * date del lavoro; `doneAt` è un istante vero (Roma = UTC+1 a dicembre).
 */
const wall = (iso: string) => new Date(`${iso}:00.000Z`);
const rome = (iso: string) => new Date(new Date(`${iso}:00.000Z`).getTime() - 60 * 60_000);

describe("earlyCompletionDates", () => {
  it("detto finito alle 10:13: dalle 7:30 alle 10:13 di oggi, non di notte", () => {
    const dates = earlyCompletionDates(wall("2026-12-23T07:30"), wall("2026-12-23T16:30"), rome("2026-12-17T10:13"));
    expect(dates).toEqual({ scheduledAt: wall("2026-12-17T07:30"), scheduledEndAt: wall("2026-12-17T10:13") });
  });

  it("detto finito dopo le ore solite: le stesse ore di oggi", () => {
    const dates = earlyCompletionDates(wall("2026-12-23T09:00"), wall("2026-12-23T12:00"), rome("2026-12-17T18:40"));
    expect(dates).toEqual({ scheduledAt: wall("2026-12-17T09:00"), scheduledEndAt: wall("2026-12-17T12:00") });
  });

  it("detto finito alle 6, prima dell'ora solita: il giorno prima, nelle ore solite", () => {
    const dates = earlyCompletionDates(wall("2026-12-23T08:00"), wall("2026-12-23T11:00"), rome("2026-12-17T06:00"));
    expect(dates).toEqual({ scheduledAt: wall("2026-12-16T08:00"), scheduledEndAt: wall("2026-12-16T11:00") });
  });

  it("lavoro su più giorni: conta le ore di un giorno, non tutta la durata", () => {
    const dates = earlyCompletionDates(wall("2026-12-22T07:30"), wall("2026-12-28T16:30"), rome("2026-12-17T19:00"));
    expect(dates).toEqual({ scheduledAt: wall("2026-12-17T07:30"), scheduledEndAt: wall("2026-12-17T16:30") });
  });

  it("senza ora di fine: resta senza, all'ora solita di oggi", () => {
    const dates = earlyCompletionDates(wall("2026-12-23T09:00"), null, rome("2026-12-17T10:00"));
    expect(dates).toEqual({ scheduledAt: wall("2026-12-17T09:00"), scheduledEndAt: null });
  });
});
