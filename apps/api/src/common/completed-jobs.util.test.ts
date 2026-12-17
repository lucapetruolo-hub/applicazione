import { describe, expect, it } from "vitest";
import { completedThisMonthWhere, countCompletedThisMonth } from "./completed-jobs.util";

// "Ha terminato N lavori questo mese" conta il giorno di "Lavoro terminato",
// non l'ultima modifica (docs/changelog/2026-12-17-pagine-che-si-capiscono.md).
describe("lavori terminati questo mese", () => {
  const now = new Date("2026-12-17T09:00:00Z");

  it("un lavoro terminato a ottobre e modificato oggi non è di questo mese", () => {
    const bookings = [
      { status: "COMPLETED", professionalCompletedAt: new Date("2026-10-08T12:00:00Z"), updatedAt: new Date("2026-12-17T06:00:00Z") },
      { status: "COMPLETED", professionalCompletedAt: new Date("2026-12-03T12:00:00Z"), updatedAt: new Date("2026-12-03T12:00:00Z") },
      { status: "CONFIRMED", professionalCompletedAt: null, updatedAt: new Date("2026-12-10T12:00:00Z") },
    ];
    expect(countCompletedThisMonth(bookings, now)).toBe(1);
  });

  it("i lavori vecchi senza la data di chiusura usano ancora l'ultima modifica", () => {
    expect(countCompletedThisMonth([{ status: "COMPLETED", professionalCompletedAt: null, updatedAt: new Date("2026-12-02T12:00:00Z") }], now)).toBe(1);
  });

  it("il filtro del database guarda prima la data di chiusura", () => {
    const start = new Date("2026-12-01T00:00:00Z");
    const end = new Date("2027-01-01T00:00:00Z");
    expect(completedThisMonthWhere(start, end)).toEqual({
      status: "COMPLETED",
      OR: [{ professionalCompletedAt: { gte: start, lt: end } }, { professionalCompletedAt: null, updatedAt: { gte: start, lt: end } }],
    });
  });
});
