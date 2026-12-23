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
 */
test.describe.configure({ mode: "serial" });

const prisma = new PrismaClient();
test.afterAll(() => prisma.$disconnect());

/** Ultima domenica del mese (mese da 0), come data "AAAA-MM-GG". */
function lastSunday(year: number, month: number): string {
  const last = new Date(Date.UTC(year, month + 1, 0));
  last.setUTCDate(last.getUTCDate() - last.getUTCDay());
  return last.toISOString().slice(0, 10);
}
const shift = (iso: string, days: number) => new Date(Date.parse(`${iso}T12:00:00.000Z`) + days * 86_400_000).toISOString().slice(0, 10);
/** Il prossimo cambio d'ora del mese dato, sempre nel futuro: il calendario tiene solo gli ultimi 60 giorni (prima le date erano fisse e a Natale 2026 erano già uscite). */
function nextChange(month: number): string {
  const year = new Date().getUTCFullYear();
  const thisYear = lastSunday(year, month);
  return Date.parse(`${shift(thisYear, -1)}T00:00:00Z`) > Date.now() + 86_400_000 ? thisYear : lastSunday(year + 1, month);
}

test("il calendario collegato porta gli appuntamenti all'istante giusto, prima e dopo il cambio d'ora", async ({ request }, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Il file è lo stesso per tutti i dispositivi: basta leggerlo una volta.");
  const october = nextChange(9);
  const march = nextChange(2);
  // Ora italiana (nel database l'ora scritta sta come UTC, come in tutto il sito) → istante vero atteso (CEST = UTC+2, CET = UTC+1).
  const cases = [
    { label: "sabato prima del cambio d'ora di ottobre", wall: `${shift(october, -1)}T09:00`, utc: `${shift(october, -1)}T07:00:00.000Z`, minutes: 90 },
    { label: "lunedì dopo il cambio d'ora di ottobre", wall: `${shift(october, 1)}T09:00`, utc: `${shift(october, 1)}T08:00:00.000Z`, minutes: 90 },
    { label: "sera tardi", wall: `${shift(october, 1)}T23:30`, utc: `${shift(october, 1)}T22:30:00.000Z`, minutes: 15 },
    { label: "venerdì prima del cambio d'ora di marzo", wall: `${shift(march, -2)}T09:00`, utc: `${shift(march, -2)}T08:00:00.000Z`, minutes: 60 },
    { label: "lunedì dopo il cambio d'ora di marzo", wall: `${shift(march, 1)}T09:00`, utc: `${shift(march, 1)}T07:00:00.000Z`, minutes: 60 },
  ];
  const profile = await createProfessional(prisma, "Calendario Prova");
  const client = await createClient(prisma);
  const category = await prisma.category.findFirstOrThrow({ where: { slug: "idraulico" } });
  const bookings: { id: string; label: string; start: string }[] = [];
  for (const item of cases) {
    const scheduledAt = new Date(`${item.wall}:00.000Z`);
    const guided = await prisma.guidedRequest.create({ data: { clientId: client.id, categoryId: category.id, description: "Perdita sotto il lavandino della cucina.", city: "Latina" } });
    const quote = await prisma.quote.create({ data: { guidedRequestId: guided.id, professionalProfileId: profile.id, estimatedStartDate: scheduledAt, status: "ACCEPTED" } });
    const booking = await prisma.booking.create({
      data: {
        quoteId: quote.id,
        clientId: client.id,
        professionalProfileId: profile.id,
        scheduledAt,
        scheduledEndAt: new Date(scheduledAt.getTime() + item.minutes * 60_000),
        status: "CONFIRMED",
        serviceMode: "HOME",
        street: "Via Emanuele Filiberto",
        houseNumber: "12",
        city: "Latina",
        postalCode: "04100",
        province: "LT",
        recipientName: "Giulia",
        recipientSurname: "Bianchi",
        recipientPhone: "+393334445555",
      },
    });
    bookings.push({ id: booking.id, label: item.label, start: item.utc });
  }
  const token = testToken(profile.userId);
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
    expect(start.toJSDate().toISOString(), booking.label).toBe(booking.start);
  }

  // Spento il link, quello vecchio non funziona più.
  const disabled = await request.delete(`${API_URL}/agenda/calendar-feed`, { headers: { Authorization: `Bearer ${token}` } });
  expect(disabled.ok()).toBe(true);
  expect((await request.get(`${API_URL}/calendar/${feedToken}.ics`)).status()).toBe(404);
});
