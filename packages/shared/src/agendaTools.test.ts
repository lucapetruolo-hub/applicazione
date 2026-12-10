import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  addWorkDays,
  jobDayIntervals,
  cleanSkippedDays,
  jobDayOf,
  jobOccurrences,
  movedSkippedDays,
  multiDayDates,
  pickWorkDates,
  skippedBetween,
  touchesWeekend,
} from "./agendaTools";
import { formatJobDays } from "./appointmentTime";


// Giorni a scelta (docs/changelog/2026-12-09-lavori-piu-giorni-giorni-a-scelta.md).
describe("giorni saltati nei lavori di più giorni", () => {
  // Da venerdì 4 a mercoledì 9 dicembre 2026, sabato 5 e domenica 6 saltati.
  const start = "2026-12-04T08:00:00.000Z";
  const end = "2026-12-09T17:00:00.000Z";
  const weekend = ["2026-12-05", "2026-12-06"];
  it("i giorni di lavoro tolgono quelli saltati, mai il primo né l'ultimo", () => {
    assert.deepEqual(multiDayDates(start, end, weekend), ["2026-12-04", "2026-12-07", "2026-12-08", "2026-12-09"]);
    assert.deepEqual(multiDayDates(start, end, ["2026-12-04", "2026-12-09"]).length, 6);
    assert.deepEqual(jobDayOf(start, end, "2026-12-07", weekend), { day: 2, total: 4, isLast: false, daysAfter: ["2026-12-08", "2026-12-09"] });
    assert.equal(jobDayOf(start, end, "2026-12-05", weekend), null);
    assert.equal(jobOccurrences(start, end, weekend).length, 4);
  });
  it("sceglie i giorni saltando sabato, domenica e quelli tolti", () => {
    assert.deepEqual(pickWorkDates("2026-12-04", 4, { skipWeekend: true }), ["2026-12-04", "2026-12-07", "2026-12-08", "2026-12-09"]);
    assert.deepEqual(pickWorkDates("2026-12-04", 3, { skipWeekend: true, removed: ["2026-12-07"] }), ["2026-12-04", "2026-12-08", "2026-12-09"]);
    assert.deepEqual(skippedBetween(["2026-12-04", "2026-12-08", "2026-12-09"]), ["2026-12-05", "2026-12-06", "2026-12-07"]);
    assert.equal(touchesWeekend("2026-12-04", 2), true);
    assert.equal(touchesWeekend("2026-12-07", 3), false);
  });
  it("controlla i giorni saltati mandati dal modulo", () => {
    assert.deepEqual(cleanSkippedDays(start, end, ["2026-12-06", "2026-12-05", "2026-12-05"]), weekend);
    assert.equal(cleanSkippedDays(start, end, ["2026-12-04"]), null);
    assert.equal(cleanSkippedDays(start, end, ["2026-12-20"]), null);
  });
  it("spostando il lavoro, sabato e domenica restano sabato e domenica", () => {
    // Una settimana dopo: da venerdì 11 a mercoledì 16.
    assert.deepEqual(movedSkippedDays(start, weekend, "2026-12-11T08:00:00.000Z", "2026-12-16T17:00:00.000Z"), ["2026-12-12", "2026-12-13"]);
    // Un giorno tolto a mano si sposta degli stessi giorni.
    assert.deepEqual(movedSkippedDays(start, ["2026-12-07"], "2026-12-05T08:00:00.000Z", "2026-12-10T17:00:00.000Z"), ["2026-12-08"]);
  });
  it("servono altri giorni: saltano sabato e domenica se finora non si è lavorato nel fine settimana", () => {
    // Da lunedì 7 a giovedì 10, +2 giorni: venerdì 11 e lunedì 14.
    assert.deepEqual(addWorkDays("2026-12-07T08:00:00.000Z", "2026-12-10T17:00:00.000Z", [], 2), { lastDate: "2026-12-14", skipped: ["2026-12-12", "2026-12-13"], workDays: 6 });
    // Si lavorava anche di sabato: niente salti.
    assert.equal(addWorkDays("2026-12-04T08:00:00.000Z", "2026-12-05T17:00:00.000Z", [], 2).lastDate, "2026-12-07");
  });
});

describe("giorni saltati detti a parole", () => {
  it("sabato e domenica in breve, gli altri giorni a parte", () => {
    assert.equal(formatJobDays("2026-12-04T08:00:00.000Z", "2026-12-09T13:00:00.000Z", ["2026-12-05", "2026-12-06"]), "dal 4 al 9 dicembre, sabato e domenica esclusi");
    assert.equal(formatJobDays("2026-12-10T08:00:00.000Z", "2026-12-16T13:00:00.000Z", ["2026-12-11", "2026-12-12", "2026-12-13"]), "dal 10 al 16 dicembre, tranne l'11, sabato e domenica esclusi");
    assert.equal(formatJobDays("2026-12-07T08:00:00.000Z", "2026-12-10T13:00:00.000Z", ["2026-12-09"]), "dal 7 al 10 dicembre, tranne il 9");
  });
});

describe("jobDayIntervals", () => {
  it("un intervallo per giorno di lavoro, stesso orario, senza i giorni saltati", () => {
    const days = jobDayIntervals("2026-12-14T08:00:00.000Z", "2026-12-17T17:00:00.000Z", ["2026-12-16"]);
    assert.deepEqual(days.map((d) => d.date), ["2026-12-14", "2026-12-15", "2026-12-17"]);
    assert.equal(days[1]!.start.toISOString(), "2026-12-15T08:00:00.000Z");
    assert.equal(days[1]!.end!.toISOString(), "2026-12-15T17:00:00.000Z");
  });

  it("un lavoro di un giorno resta com'è", () => {
    const days = jobDayIntervals("2026-12-14T08:00:00.000Z", "2026-12-14T10:00:00.000Z");
    assert.equal(days.length, 1);
    assert.equal(days[0]!.end!.toISOString(), "2026-12-14T10:00:00.000Z");
  });
});
