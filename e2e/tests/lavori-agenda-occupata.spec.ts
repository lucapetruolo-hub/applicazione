import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { API_URL } from "../fixtures/env";
import { COMPUTER, PHONE, acceptQuote, createClient, createProfessional, createRequestWithQuotes, pageAsClient, testToken, wallDay } from "../fixtures/preventivi";

/**
 * Lavori su più giorni che occupano l'agenda e avviso di sovrapposizione
 * (docs/changelog/2026-12-10-lavori-piu-giorni-agenda-occupata.md): con
 * l'interruttore acceso (di serie) gli orari di un lavoro di 4 giorni non sono
 * più prenotabili; spento tornano liberi. Nel preventivo, un orario in uno di
 * quei giorni dice "In quegli orari sei da Giulia Bianchi (giorno 2 di 4)".
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: telefono e computer si provano qui dentro.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

const iso = (day: Date) => day.toISOString().slice(0, 10);

async function freeDates(userId: string): Promise<string[]> {
  const response = await fetch(`${API_URL}/professionals/me/available-slots`, { headers: { Authorization: `Bearer ${testToken(userId)}` } });
  expect(response.status).toBe(200);
  return ((await response.json()) as { date: string }[]).map((slot) => slot.date);
}

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`un lavoro di 4 giorni occupa i suoi orari e il preventivo avvisa (${device})`, async ({ browser }) => {
    const pro = await createProfessional(prisma, `Agenda Occupata ${device}`);
    await prisma.availabilitySlot.deleteMany({ where: { professionalProfileId: pro.id } });
    await prisma.availabilitySlot.createMany({
      data: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({ professionalProfileId: pro.id, dayOfWeek, startTime: "08:00", endTime: "13:00", allowsHome: true, homeMaxBookings: 1 })),
    });
    const owner = await prisma.professionalProfile.findUniqueOrThrow({ where: { id: pro.id } });
    // Un lavoro da domani per 4 giorni, 08-12.
    const client = await createClient(prisma);
    const { quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(1, "08:00"), end: wallDay(4, "12:00"), description: `Parquet di tutta la casa (${device}).` });
    expect((await acceptQuote(client.id, quotes[0]!.id)).status).toBe(201);
    const secondDay = iso(wallDay(2, "12:00"));
    const afterJob = iso(wallDay(6, "12:00"));

    // Acceso di serie: il secondo giorno non è prenotabile, dopo il lavoro sì.
    let free = await freeDates(owner.userId);
    expect(free).not.toContain(secondDay);
    expect(free).toContain(afterJob);

    // Nel preventivo per un'altra richiesta: orario nel secondo giorno del lavoro.
    const other = await createClient(prisma, "Marco");
    const category = await prisma.category.findFirstOrThrow({ where: { slug: "idraulico" } });
    const description = `Rubinetto che perde in bagno (${device}).`;
    const request = await prisma.guidedRequest.create({ data: { clientId: other.id, categoryId: category.id, description, city: "Latina", serviceMode: "HOME", preferredDate: wallDay(2, "00:00") } });
    await prisma.lead.create({ data: { guidedRequestId: request.id, professionalProfileId: pro.id, priceEurCents: 0 } });
    const page = await pageAsClient(browser, owner.userId, size);
    await page.goto("/dashboard/richieste");
    await page.getByText(description, { exact: false }).first().click();
    await page.getByRole("button", { name: "Prepara il preventivo" }).first().click();
    await page.getByRole("button", { name: "Altra data" }).click();
    const [y, m, d] = secondDay.split("-");
    await page.getByLabel("Data", { exact: true }).fill(`${d}/${m}/${y}`);
    await page.getByLabel("Ora di inizio").fill("09:00");
    await page.getByLabel("Ora di inizio").press("Tab");
    await page.getByLabel("Ora di fine (facoltativa)").fill("10:00");
    await page.getByLabel("Ora di fine (facoltativa)").press("Tab");
    const notice = page.getByTestId("busy-multi-day");
    await expect(notice).toContainText("In quegli orari sei da Giulia Bianchi (giorno 2 di 4)");
    // Di pomeriggio, fuori dall'orario del lavoro, niente avviso.
    await page.getByLabel("Ora di inizio").fill("15:00");
    await page.getByLabel("Ora di inizio").press("Tab");
    await page.getByLabel("Ora di fine (facoltativa)").fill("16:00");
    await page.getByLabel("Ora di fine (facoltativa)").press("Tab");
    await expect(notice).toHaveCount(0);
    await page.getByLabel("Ora di inizio").fill("09:00");
    await page.getByLabel("Ora di inizio").press("Tab");
    await page.getByLabel("Ora di fine (facoltativa)").fill("10:00");
    await page.getByLabel("Ora di fine (facoltativa)").press("Tab");
    await notice.scrollIntoViewIfNeeded();
    await page.waitForTimeout(600); // finestre e schede finiscono di comparire
    await page.screenshot({ path: `test-results/agenda-occupata-preventivo-${device}.png` });

    // In Agenda l'interruttore è acceso; spento, il secondo giorno torna prenotabile.
    await page.goto("/dashboard/agenda?tab=orari");
    const card = page.getByTestId("multi-day-blocks");
    const toggle = card.getByRole("switch", { name: "I lavori di più giorni occupano i miei orari" });
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await card.scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    await page.screenshot({ path: `test-results/agenda-occupata-interruttore-${device}.png` });
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await expect.poll(async () => (await prisma.professionalProfile.findUniqueOrThrow({ where: { id: pro.id } })).multiDayJobsBlockAgenda).toBe(false);
    free = await freeDates(owner.userId);
    expect(free).toContain(secondDay);
    await page.context().close();
  });
}

test("la data chiesta dal cliente che cade in un lavoro di più giorni avvisa prima di accettarla", async ({ browser }) => {
  // docs/changelog/2026-12-10-lavori-aggiungi-al-lavoro-migliorie.md
  const pro = await createProfessional(prisma, "Agenda Occupata Data Cliente");
  const owner = await prisma.professionalProfile.findUniqueOrThrow({ where: { id: pro.id } });
  const client = await createClient(prisma);
  const { quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(1, "08:00"), end: wallDay(4, "12:00"), description: "Parquet del soggiorno." });
  expect((await acceptQuote(client.id, quotes[0]!.id)).status).toBe(201);
  // Un altro cliente chiede di spostare il suo preventivo al secondo giorno, alle 9.
  const other = await createClient(prisma, "Marco");
  const description = "Caldaia da controllare, data cambiata.";
  const second = await createRequestWithQuotes(prisma, other.id, [pro.id], { start: wallDay(8, "09:00"), end: wallDay(8, "10:00"), description });
  await prisma.quote.update({ where: { id: second.quotes[0]!.id }, data: { status: "MODIFICATION_REQUESTED", clientProposedDate: wallDay(2, "09:00"), clientProposedEndDate: wallDay(2, "10:00") } });

  const page = await pageAsClient(browser, owner.userId, PHONE);
  await page.goto("/dashboard/richieste");
  await page.getByText(description, { exact: false }).first().click();
  const notice = page.getByTestId("busy-multi-day");
  await expect(notice).toContainText("In quegli orari sei da Giulia Bianchi (giorno 2 di 4)");
  await notice.scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  await page.screenshot({ path: "test-results/agenda-occupata-data-cliente.png" });
  await page.context().close();
});
