import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { COMPUTER, PHONE, acceptQuote, createClient, createProfessional, createRequestWithQuotes, pageAsClient, wallDay } from "../fixtures/preventivi";

/**
 * Diario del giorno con "No, solo per oggi" (docs/changelog/2026-12-10-lavori-diario-del-giorno.md):
 * il professionista scrive cosa ha fatto oggi, il cliente lo legge nella scheda del lavoro.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: telefono e computer si provano qui dentro.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`"No, solo per oggi" con la riga del giorno, il cliente la legge nel diario (${device})`, async ({ browser }) => {
    const pro = await createProfessional(prisma, `Diario ${device}`);
    const client = await createClient(prisma);
    const { quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(5, "08:00"), end: wallDay(8, "17:00"), description: `Pareti da rifare (${device}).` });
    expect((await acceptQuote(client.id, quotes[0]!.id)).status).toBe(201);
    const accepted = await prisma.booking.findFirstOrThrow({ where: { quoteId: quotes[0]!.id } });
    const booking = await prisma.booking.update({ where: { id: accepted.id }, data: { scheduledAt: wallDay(-1, "00:01"), scheduledEndAt: wallDay(2, "23:59") } });
    const owner = await prisma.professionalProfile.findUniqueOrThrow({ where: { id: pro.id } });

    const page = await pageAsClient(browser, owner.userId, size);
    await page.goto(`/dashboard/agenda?booking=${booking.id}`);
    await page.getByRole("button", { name: "Lavoro terminato" }).click();
    await page.getByRole("button", { name: "No, solo per oggi" }).click();
    await page.getByLabel("Cosa hai fatto oggi").fill("Stuccate le pareti della camera");
    await page.waitForTimeout(400);
    await page.screenshot({ path: `test-results/diario-pro-${device}.png` });
    await page.getByRole("button", { name: "Manda al cliente" }).click();
    await expect(page.getByText("A domani")).toBeVisible();
    await expect.poll(() => prisma.bookingDayLog.count({ where: { bookingId: booking.id } })).toBe(1);
    const notification = await prisma.notification.findFirstOrThrow({ where: { userId: client.id, type: "JOB_DAY_DONE" } });
    expect((notification.payload as Record<string, unknown>).note).toBe("Stuccate le pareti della camera");
    await page.getByRole("button", { name: "Chiudi" }).click();
    await page.goto(`/dashboard/agenda?booking=${booking.id}`);
    await expect(page.getByTestId("job-day-logs")).toContainText("Stuccate le pareti della camera");
    await page.context().close();

    const clientPage = await pageAsClient(browser, client.id, size);
    await clientPage.goto(`/le-mie-richieste?tab=lavori&open=${booking.guidedRequestId}`);
    const diary = clientPage.getByTestId("job-day-logs");
    await expect(diary).toContainText("Giorno 2");
    await expect(diary).toContainText("Stuccate le pareti della camera");
    await diary.scrollIntoViewIfNeeded();
    await clientPage.waitForTimeout(600);
    await clientPage.screenshot({ path: `test-results/diario-cliente-${device}.png` });
    await clientPage.context().close();
  });
}
