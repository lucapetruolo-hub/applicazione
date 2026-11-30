import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { acceptQuote, COMPUTER, createClient, createProfessional, createRequestWithQuotes, pageAsClient, PHONE, wallDay } from "../fixtures/preventivi";

/**
 * "Nuovo" solo su una richiesta ancora da preventivare; su un lavoro già
 * fissato con qualcosa da leggere la scheda dice "Novità"
 * (docs/changelog/2026-11-30-nuovo-sui-lavori-fissati.md).
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: l'etichetta non dipende dal fuso.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

for (const [name, device] of [
  ["telefono", PHONE],
  ["computer", COMPUTER],
] as const) {
  test(`lavoro fissato da leggere: "Novità", richiesta da preventivare: "Nuovo" (${name})`, async ({ browser }) => {
    const pro = await createProfessional(prisma, "Marco Idraulica");
    const fixedClient = await createClient(prisma, "Ornella");
    const { request: fixed, quotes } = await createRequestWithQuotes(prisma, fixedClient.id, [pro.id], { start: wallDay(3, "09:00"), end: wallDay(3, "12:00") });
    expect((await acceptQuote(fixedClient.id, quotes[0].id)).status).toBe(201);

    const newClient = await createClient(prisma, "Teresa");
    const { request: fresh, quotes: freshQuotes } = await createRequestWithQuotes(prisma, newClient.id, [pro.id], { start: wallDay(4, "09:00") });
    await prisma.quoteItem.deleteMany({ where: { quoteId: freshQuotes[0].id } });
    await prisma.quote.delete({ where: { id: freshQuotes[0].id } });

    // "Segna come da leggere" su tutte e due: accende l'etichetta senza dipendere dalle notifiche.
    for (const guidedRequestId of [fixed.id, fresh.id]) {
      await prisma.guidedRequestUserState.create({ data: { userId: pro.userId, guidedRequestId, markedUnreadAt: new Date() } });
    }

    const page = await pageAsClient(browser, pro.userId, device);
    await page.goto("/dashboard/richieste");

    const fixedCard = page.locator('[id^="request-"]').filter({ has: page.getByText("Ornella Bianchi", { exact: true }) });
    const freshCard = page.locator('[id^="request-"]').filter({ has: page.getByText("Teresa", { exact: true }) });

    await expect(fixedCard).toBeVisible();
    await expect(freshCard).toBeVisible();
    // Foto per la PR, solo se richieste (FOTO_DIR).
    if (process.env.FOTO_DIR) await fixedCard.locator("..").screenshot({ path: `${process.env.FOTO_DIR}/${name}.png` });

    await expect(fixedCard.getByText("Novità", { exact: true }).filter({ visible: true })).toBeVisible();
    await expect(fixedCard.getByText("Nuovo", { exact: true })).toHaveCount(0);
    await expect(freshCard.getByText("Novità", { exact: true })).toHaveCount(0);
    await expect(freshCard.getByText("Nuovo", { exact: true }).filter({ visible: true })).toBeVisible();

    await page.context().close();
  });
}
