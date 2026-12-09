import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { COMPUTER, PHONE, createClient, createProfessional, pageAsClient, wallDay } from "../fixtures/preventivi";

/**
 * Giorni di lavoro a scelta nel preventivo
 * (docs/changelog/2026-12-09-lavori-piu-giorni-giorni-a-scelta.md): un lavoro
 * di 4 giorni che parte di giovedì salta sabato e domenica da solo, e un tocco
 * toglie un giorno che si aggiunge in fondo.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: telefono e computer si provano qui dentro.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

const iso = (day: Date) => day.toISOString().slice(0, 10);
const plus = (day: Date, n: number) => new Date(day.getTime() + n * 86_400_000);

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`preventivo di 4 giorni: salta sabato e domenica e un giorno tolto va in fondo (${device})`, async ({ browser }) => {
    const pro = await createProfessional(prisma, `Giorni Scelta ${device}`);
    await prisma.availabilitySlot.createMany({
      data: [1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({ professionalProfileId: pro.id, dayOfWeek, startTime: "08:00", endTime: "13:00", allowsHome: true, homeMaxBookings: 1 })),
    });
    await prisma.professionalService.create({ data: { professionalProfileId: pro.id, name: "Tinteggiatura stanza", priceMinEurCents: 30000, priceMaxEurCents: 40000, categorySlug: "imbianchino" } });
    // Un giovedì tra una e due settimane.
    let thursday = wallDay(7, "00:00");
    while (thursday.getUTCDay() !== 4) thursday = plus(thursday, 1);
    const client = await createClient(prisma);
    const category = await prisma.category.findFirstOrThrow({ where: { slug: "imbianchino" } });
    const description = `Tinteggiatura di tutta la casa, giorni a scelta (${device}).`;
    const request = await prisma.guidedRequest.create({
      data: { clientId: client.id, categoryId: category.id, description, city: "Latina", serviceMode: "HOME", preferredDate: thursday, preferredTimeSlot: "08:00-13:00" },
    });
    await prisma.lead.create({ data: { guidedRequestId: request.id, professionalProfileId: pro.id, priceEurCents: 0 } });
    const owner = await prisma.professionalProfile.findUniqueOrThrow({ where: { id: pro.id } });

    const page = await pageAsClient(browser, owner.userId, size);
    await page.goto("/dashboard/richieste");
    await page.getByText(description, { exact: false }).first().click();
    await page.getByRole("button", { name: "Prepara il preventivo" }).first().click();
    await page.locator(".quick-service-pill").filter({ hasText: "Tinteggiatura stanza" }).click();
    await page.getByRole("radio", { name: "4 giorni" }).click();

    // Giovedì, venerdì, lunedì, martedì: sabato e domenica saltati da soli.
    await expect(page.getByTestId("skip-weekend")).toBeChecked();
    const chips = page.getByTestId("work-days").getByRole("button");
    await expect(chips).toHaveCount(4);
    await expect(page.getByTestId("job-days-preview")).toContainText("sabato e domenica esclusi");
    await page.getByTestId("work-days").scrollIntoViewIfNeeded();
    await page.waitForTimeout(600); // finestre e schede finiscono di comparire
    await page.screenshot({ path: `test-results/giorni-a-scelta-modulo-${device}.png` });

    // Tolto il venerdì: si lavora giovedì, lunedì, martedì e mercoledì.
    await chips.nth(1).click();
    await expect(chips).toHaveCount(4);
    await expect(page.getByRole("button", { name: "Rimetti i giorni tolti" })).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `test-results/giorni-a-scelta-tolto-${device}.png` });

    await page.getByRole("button", { name: "Invia preventivo" }).click();
    await expect.poll(() => prisma.quote.count({ where: { guidedRequestId: request.id, status: "SENT" } }), { timeout: 15_000 }).toBe(1);
    const quote = await prisma.quote.findFirstOrThrow({ where: { guidedRequestId: request.id } });
    expect(iso(quote.estimatedStartDate!)).toBe(iso(thursday));
    expect(iso(quote.estimatedEndDate!)).toBe(iso(plus(thursday, 6)));
    expect(quote.skippedDays).toEqual([iso(plus(thursday, 1)), iso(plus(thursday, 2)), iso(plus(thursday, 3))]);

    // Il cliente vede i giorni giusti nel preventivo.
    const clientPage = await pageAsClient(browser, client.id, size);
    await clientPage.goto(`/le-mie-richieste?open=${request.id}`);
    await expect(clientPage.getByText(/tranne/).first()).toBeVisible();
    await clientPage.getByText(/tranne/).first().scrollIntoViewIfNeeded();
    await clientPage.waitForTimeout(600); // finestre e schede finiscono di comparire
    await clientPage.screenshot({ path: `test-results/giorni-a-scelta-cliente-${device}.png` });
    await clientPage.context().close();
    await page.context().close();
  });
}
