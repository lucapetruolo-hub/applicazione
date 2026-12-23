import { expect, test } from "@playwright/test";
import ICAL from "ical.js";
import { PrismaClient } from "@professionisti/database";
import { API_URL } from "../fixtures/env";
import { createClient, createProfessional, testToken } from "../fixtures/preventivi";

/**
 * Link del calendario (docs/CHANGELOG.md §288 e §309): il file che leggono
 * Google Calendar e iPhone, letto con un lettore iCalendar indipendente
 * (ical.js, lo stesso di Thunderbird). Ogni appuntamento deve cadere
 * all'istante giusto: le 09:00 italiane sono le 07:00 UTC d'estate e le
 * 08:00 UTC d'inverno.
 *
 * Gli appuntamenti stanno attorno ai prossimi due cambi d'ora, calcolati da
 * oggi: il file porta solo gli ultimi 60 giorni e con le date fisse di ottobre
 * 2026 la prova è scaduta il 23/12/2026
 * (docs/changelog/2026-12-23-prove-che-scadono.md).
 */
test.describe.configure({ mode: "serial" });

const prisma = new PrismaClient();
test.afterAll(async () => {
  await prisma.$disconnect();
});

const DAY_MS = 86_400_000;

/** Giorno del prossimo cambio d'ora europeo: ultima domenica di marzo (3) o di ottobre (10), almeno una settimana da oggi. */
function nextClockChange(month: 3 | 10): Date {
  for (let year = new Date().getUTCFullYear(); ; year++) {
    const lastDay = new Date(Date.UTC(year, month, 0));
    const sunday = new Date(lastDay.getTime() - lastDay.getUTCDay() * DAY_MS);
    if (sunday.getTime() > Date.now() + 7 * DAY_MS) return sunday;
  }
}

/** Appuntamento `days` giorni dal cambio d'ora: ora italiana e differenza vera da UTC quel giorno. */
function around(change: Date, days: number, time: string, utcOffsetHours: 1 | 2, label: string) {
  const day = new Date(change.getTime() + days * DAY_MS).toISOString().slice(0, 10);
  const wall = new Date(`${day}T${time}:00.000Z`);
  return { label: `${label} (${day} ${time})`, wall, utc: new Date(wall.getTime() - utcOffsetHours * 60 * 60_000).toISOString() };
}

test("il calendario collegato porta gli appuntamenti all'istante giusto, prima e dopo il cambio d'ora", async ({ request }, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Il file è lo stesso per tutti i dispositivi: basta leggerlo una volta.");
  const autumn = nextClockChange(10);
  const spring = nextClockChange(3);
  const cases = [
    around(autumn, -1, "09:00", 2, "sabato prima del cambio d'ora di ottobre"),
    around(autumn, 1, "09:00", 1, "lunedì dopo il cambio d'ora di ottobre"),
    around(autumn, 1, "23:30", 1, "sera tardi"),
    around(spring, -2, "09:00", 1, "venerdì prima del cambio d'ora di marzo"),
    around(spring, 1, "09:00", 2, "lunedì dopo il cambio d'ora di marzo"),
  ];
  const pro = await createProfessional(prisma, "Calendario Collegato");
  const client = await createClient(prisma);
  const bookings: { id: string; label: string; utc: string }[] = [];
  for (const item of cases) {
    const booking = await prisma.booking.create({
      data: {
        clientId: client.id,
        professionalProfileId: pro.id,
        scheduledAt: item.wall,
        scheduledEndAt: new Date(item.wall.getTime() + 15 * 60_000),
        status: "CONFIRMED",
        serviceMode: "HOME",
        street: "Via Emanuele Filiberto",
        houseNumber: "12",
        city: "Latina",
        postalCode: "04100",
        province: "LT",
        recipientName: "Giulia",
        recipientSurname: "Bianchi",
      },
    });
    bookings.push({ id: booking.id, label: item.label, utc: item.utc });
  }
  const token = testToken(pro.userId);
  const enabled = await request.post(`${API_URL}/agenda/calendar-feed`, { headers: { Authorization: `Bearer ${token}` } });
  expect(enabled.ok()).toBe(true);
  const { token: feedToken } = (await enabled.json()) as { token: string };

  const response = await request.get(`${API_URL}/calendar/${feedToken}.ics`);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("text/calendar");
  const ics = await response.text();
  for (const line of ics.split("\r\n")) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);

  const calendar = new ICAL.Component(ICAL.parse(ics));
  const timezone = new ICAL.Timezone(calendar.getFirstSubcomponent("vtimezone")!);
  const events = calendar.getAllSubcomponents("vevent").map((v) => new ICAL.Event(v));

  for (const booking of bookings) {
    const event = events.find((e) => e.uid === `booking-${booking.id}@agenda`);
    expect(event, booking.label).toBeTruthy();
    const start = event!.startDate;
    start.zone = timezone;
    expect(start.toJSDate().toISOString(), booking.label).toBe(booking.utc);
  }

  // Spento il link, quello vecchio non funziona più.
  const disabled = await request.delete(`${API_URL}/agenda/calendar-feed`, { headers: { Authorization: `Bearer ${token}` } });
  expect(disabled.ok()).toBe(true);
  expect((await request.get(`${API_URL}/calendar/${feedToken}.ics`)).status()).toBe(404);
});
