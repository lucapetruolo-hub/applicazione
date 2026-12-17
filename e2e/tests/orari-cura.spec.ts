import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { COMPUTER, PHONE, createClient, createProfessional, pageAsClient, wallDay } from "../fixtures/preventivi";

/**
 * Babysitter e Dogsitter, orari (docs/changelog/2026-12-17-babysitter-orari-esatti.md):
 * nel preventivo "Dalle" e "Alle" esatti al posto di "Verso che ora passi?",
 * la sera fino a mezzanotte, e per la Babysitter niente "Ogni quanto?".
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: telefono e computer si provano qui dentro.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

const plus = (day: Date, n: number) => new Date(day.getTime() + n * 86_400_000);
const iso = (value: Date) => value.toISOString().slice(0, 16);

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`babysitter: la sera dalle 20:00 alle 23:00, senza ora di arrivo né serie (${device})`, async ({ browser }, testInfo) => {
    const pro = await createProfessional(prisma, `Sera Babysitter ${device}`, "babysitter");
    await prisma.professionalService.create({ data: { professionalProfileId: pro.id, name: "Serata con i bambini", priceMinEurCents: 4000, priceMaxEurCents: 5000, categorySlug: "babysitter" } });
    // Un venerdì tra una e due settimane, con la sera libera.
    let friday = wallDay(7, "00:00");
    while (friday.getUTCDay() !== 5) friday = plus(friday, 1);
    await prisma.availabilitySlot.create({ data: { professionalProfileId: pro.id, dayOfWeek: 5, startTime: "19:00", endTime: "23:59", allowsHome: true, homeMaxBookings: 1 } });
    const client = await createClient(prisma);
    const category = await prisma.category.findFirstOrThrow({ where: { slug: "babysitter" } });
    const description = `Due bambini di 4 e 7 anni, cena e nanna (${device}).`;
    const request = await prisma.guidedRequest.create({
      data: { clientId: client.id, categoryId: category.id, description, city: "Latina", serviceMode: "HOME", preferredDate: friday, preferredTimeSlot: "19:00-23:59" },
    });
    await prisma.lead.create({ data: { guidedRequestId: request.id, professionalProfileId: pro.id, priceEurCents: 0 } });
    const owner = await prisma.professionalProfile.findUniqueOrThrow({ where: { id: pro.id } });

    const page = await pageAsClient(browser, owner.userId, size);
    await page.goto("/dashboard/richieste");
    await page.getByText(description, { exact: false }).first().click();
    await page.getByRole("button", { name: "Prepara il preventivo" }).first().click();
    await page.locator(".quick-service-pill").filter({ hasText: "Serata con i bambini" }).click();

    const times = page.getByTestId("orario-esatto");
    await expect(times).toBeVisible();
    await expect(page.getByText("Verso che ora passi?")).toHaveCount(0);
    await expect(page.getByRole("group", { name: "Ogni quanto" })).toHaveCount(0);

    // Senza orario esatto non parte.
    await page.getByRole("button", { name: "Invia preventivo" }).click();
    await expect(page.getByText("Per babysitter e dogsitter indica l'ora esatta di inizio e di fine.")).toBeVisible();

    await times.getByRole("radiogroup", { name: "Dalle", exact: true }).getByRole("radio", { name: "20:00", exact: true }).click();
    const ends = times.getByRole("radiogroup", { name: "Alle", exact: true });
    // Si può arrivare fino alla fine della sera.
    await expect(ends.getByRole("radio", { name: "24:00", exact: true })).toBeVisible();
    await expect(ends.getByRole("radio", { name: "20:00", exact: true })).toHaveCount(0);
    await ends.getByRole("radio", { name: "23:00", exact: true }).click();
    await expect(times).toContainText('Il cliente vede "dalle 20:00 alle 23:00"');
    await times.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await page.screenshot({ path: testInfo.outputPath(`orario-esatto-${device}.png`) });
    expect((await new AxeBuilder({ page }).include("[data-testid=orario-esatto]").analyze()).violations.filter((v) => v.impact === "critical" || v.impact === "serious")).toEqual([]);

    await page.getByRole("button", { name: "Invia preventivo" }).click();
    await expect.poll(() => prisma.quote.count({ where: { guidedRequestId: request.id, status: "SENT" } }), { timeout: 15_000 }).toBe(1);
    const quote = await prisma.quote.findFirstOrThrow({ where: { guidedRequestId: request.id } });
    expect(iso(quote.estimatedStartDate!)).toBe(`${friday.toISOString().slice(0, 10)}T20:00`);
    expect(iso(quote.estimatedEndDate!)).toBe(`${friday.toISOString().slice(0, 10)}T23:00`);
    expect(quote.arrivalTime).toBeNull();
    expect(quote.repeatEvery).toBeNull();

    // Il cliente vede l'orario esatto, senza "Arrivo tra le".
    const clientPage = await pageAsClient(browser, client.id, size);
    await clientPage.goto(`/le-mie-richieste?open=${request.id}`);
    const facts = clientPage.getByTestId("quote-facts").first();
    await expect(facts).toContainText("20:00");
    await expect(facts).toContainText("23:00");
    await expect(facts).not.toContainText("Arrivo tra le");
    // Ma il cliente si accorge che non è tutta la sera chiesta (prova alla cieca del 17/12, Luca sì).
    await expect(facts.getByTestId("care-time-differs")).toHaveText("Orario diverso da quello che hai chiesto (19:00–24:00)");
    // L'orario esatto dentro la sera chiesta non è una "nuova data".
    await expect(clientPage.getByText("Nuova data proposta")).toHaveCount(0);
    // La sera chiesta si legge "19:00–24:00", non "23:59" (prova alla cieca del 17/12).
    await expect(clientPage.getByText(/Orario chiesto: .* · 19:00–24:00/)).toBeVisible();
    await expect(clientPage.getByText("23:59")).toHaveCount(0);
    await facts.scrollIntoViewIfNeeded();
    await clientPage.waitForTimeout(400);
    await clientPage.screenshot({ path: testInfo.outputPath(`orario-esatto-cliente-${device}.png`) });
    await clientPage.context().close();
    await page.context().close();
  });
}


for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`agenda della babysitter: orari di partenza tutti i giorni con la sera (${device})`, async ({ browser }, testInfo) => {
    const pro = await createProfessional(prisma, `Agenda Babysitter ${device}`, "babysitter");
    const slot = (start: string, end: string) => ({ start, end, allowsHome: true, allowsOnline: false, homeMax: 1, onlineMax: null });
    // Come starterWeekTemplateFor(false, ["babysitter"]) di packages/shared/src/agendaTools.ts.
    const template = { days: [0, 1, 2, 3, 4, 5, 6].map(() => [slot("08:00", "13:00"), slot("14:00", "19:00"), slot("19:00", "23:59")]) };
    await prisma.professionalProfile.update({ where: { id: pro.id }, data: { agendaWeekTemplate: template, agendaStarterHoursAt: new Date() } });
    await prisma.availabilitySlot.createMany({
      data: [0, 1, 2, 3, 4, 5, 6].flatMap((dayOfWeek) =>
        [["08:00", "13:00"], ["14:00", "19:00"], ["19:00", "23:59"]].map(([startTime, endTime]) => ({ professionalProfileId: pro.id, dayOfWeek, startTime: startTime!, endTime: endTime!, allowsHome: true, homeMaxBookings: 1 })),
      ),
    });
    const owner = await prisma.professionalProfile.findUniqueOrThrow({ where: { id: pro.id } });
    const page = await pageAsClient(browser, owner.userId, size);
    await page.goto("/dashboard/agenda");
    await expect(page.getByText("Orari di partenza: tutti i giorni, 8\u2060–\u206013, 14\u2060–\u206019 e 19\u2060–\u206024.")).toBeVisible();
    // La sera fino alle 23:59 conta come fino a mezzanotte: niente "14 h 59 libere".
    await expect(page.getByText(/\b\d+\s?h\s?59\b/)).toHaveCount(0);
    await page.waitForTimeout(600);
    await page.screenshot({ path: testInfo.outputPath(`agenda-babysitter-${device}.png`) });
    await page.context().close();
  });
}
