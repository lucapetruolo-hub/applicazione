import { describe, expect, it } from "vitest";
import { sameBandWithoutArrival, tomorrowSummaryItems } from "./agenda-tomorrow-summary.service";

describe("tomorrowSummaryItems", () => {
  it("mette in ordine di orario lavori e lavori esterni, con l'ora italiana", () => {
    const items = tomorrowSummaryItems(
      [
        {
          scheduledAt: new Date("2026-10-23T11:00:00.000Z"),
          scheduledEndAt: new Date("2026-10-23T13:00:00.000Z"),
          city: "Latina",
          serviceMode: "HOME",
          recipientName: "Luca",
          recipientSurname: "Neri",
          client: { name: "Mario", surname: "Rossi" },
        },
        {
          scheduledAt: new Date("2026-10-23T15:00:00.000Z"),
          scheduledEndAt: null,
          city: null,
          serviceMode: "ONLINE",
          recipientName: null,
          recipientSurname: null,
          client: { name: "Anna", surname: null },
        },
      ],
      [{ scheduledAt: new Date("2026-10-23T08:00:00.000Z"), scheduledEndAt: new Date("2026-10-23T09:30:00.000Z"), clientName: "Giulia", address: "Via Roma 10" }],
    );
    expect(items).toEqual([
      { time: "08:00–09:30", name: "Giulia", place: "Via Roma 10" },
      { time: "11:00–13:00", name: "Luca Neri", place: "Latina" },
      { time: "15:00", name: "Anna", place: "online" },
    ]);
  });

  it("in un lavoro su più giorni scrive che giorno è (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md)", () => {
    const items = tomorrowSummaryItems(
      [
        {
          scheduledAt: new Date("2026-12-06T08:00:00.000Z"),
          scheduledEndAt: new Date("2026-12-06T17:00:00.000Z"),
          jobDay: "giorno 3 di 4",
          city: "Roma",
          serviceMode: "HOME",
          recipientName: null,
          recipientSurname: null,
          client: { name: "Sara", surname: "Bianchi" },
        },
      ],
      [],
    );
    expect(items).toEqual([{ time: "08:00–17:00", name: "Sara Bianchi", place: "Roma", jobDay: "giorno 3 di 4" }]);
  });
});

describe("sameBandWithoutArrival (docs/changelog/2026-11-11-fasce-ampie.md)", () => {
  const band = (arrivalTime: string | null, start = "08:00", end = "19:00") => ({
    scheduledAt: new Date(`2026-11-12T${start}:00.000Z`),
    scheduledEndAt: new Date(`2026-11-12T${end}:00.000Z`),
    arrivalTime,
  });
  it("conta i lavori senza ora nella stessa fascia lunga, solo se sono almeno due", () => {
    expect(sameBandWithoutArrival([band(null), band(null), band("10:00")])).toBe(2);
    expect(sameBandWithoutArrival([band(null)])).toBe(0);
    expect(sameBandWithoutArrival([band(null, "09:00", "10:00"), band(null, "09:00", "10:00")])).toBe(0);
  });
});
