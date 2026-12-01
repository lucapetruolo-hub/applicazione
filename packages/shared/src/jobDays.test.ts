import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isExtraDayProposal, jobDayOf, jobDaysText, jobEndOn, jobEndPlusOneDay } from "./agendaTools";
import { onTheWaySentToday } from "./appointmentTime";

/** Lavoro su più giorni chiuso a metà o allungato (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md). */
describe("lavori su più giorni", () => {
  const start = "2026-12-04T08:00:00.000Z";
  const end = "2026-12-07T17:00:00.000Z";

  it("dice che giorno è e quali restano", () => {
    assert.deepEqual(jobDayOf(start, end, "2026-12-05"), { day: 2, total: 4, isLast: false, daysAfter: ["2026-12-06", "2026-12-07"] });
    assert.deepEqual(jobDayOf(start, end, "2026-12-07"), { day: 4, total: 4, isLast: true, daysAfter: [] });
    assert.equal(jobDayOf(start, end, "2026-12-08"), null);
    // Un giorno solo: niente "giorno 1 di 1".
    assert.equal(jobDayOf("2026-12-04T08:00:00.000Z", "2026-12-04T12:00:00.000Z", "2026-12-04"), null);
  });

  it("scrive i giorni liberati", () => {
    assert.equal(jobDaysText(["2026-12-07"]), "il giorno 7 dicembre");
    assert.equal(jobDaysText(["2026-12-06", "2026-12-07"]), "i giorni 6 e 7 dicembre");
    assert.equal(jobDaysText(["2026-12-06", "2026-12-07", "2026-12-08"]), "i giorni dal 6 all'8 dicembre");
    assert.equal(jobDaysText(["2026-12-08", "2026-12-09", "2026-12-10"]), "i giorni dall'8 al 10 dicembre");
    assert.equal(jobDaysText(["2026-11-30", "2026-12-01"]), "i giorni 30 novembre e 1 dicembre");
    assert.equal(jobDaysText([]), "");
  });

  it("accorcia la fine a oggi e allunga di un giorno con lo stesso orario", () => {
    assert.equal(jobEndOn(end, "2026-12-05").toISOString(), "2026-12-05T17:00:00.000Z");
    assert.equal(jobEndPlusOneDay(start, end).toISOString(), "2026-12-08T17:00:00.000Z");
    assert.equal(jobEndPlusOneDay("2026-12-04T09:00:00.000Z", "2026-12-04T12:00:00.000Z").toISOString(), "2026-12-05T12:00:00.000Z");
    assert.equal(jobEndPlusOneDay("2026-12-04T09:00:00.000Z", null).toISOString(), "2026-12-05T10:00:00.000Z");
  });

  it("riconosce il giorno in più rispetto a uno spostamento", () => {
    assert.equal(isExtraDayProposal({ start, end }, { start, end: "2026-12-08T17:00:00.000Z" }), true);
    assert.equal(isExtraDayProposal({ start, end }, { start: "2026-12-05T08:00:00.000Z", end: "2026-12-08T17:00:00.000Z" }), false);
    assert.equal(isExtraDayProposal({ start, end }, { start, end }), false);
  });

  it("\"Sto arrivando\" già premuto oggi, in ora italiana", () => {
    const now = new Date("2026-12-05T06:30:00.000Z");
    assert.equal(onTheWaySentToday("2026-12-05T06:10:00.000Z", now), true);
    assert.equal(onTheWaySentToday("2026-12-04T06:40:00.000Z", now), false);
    // 23:30 del 4 a Roma è il 4, non il 5.
    assert.equal(onTheWaySentToday("2026-12-04T22:30:00.000Z", now), false);
    assert.equal(onTheWaySentToday(null, now), false);
  });
});
