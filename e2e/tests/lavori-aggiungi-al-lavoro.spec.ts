import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { COMPUTER, PHONE, acceptQuote, createClient, createProfessional, createRequestWithQuotes, pageAsClient, wallDay } from "../fixtures/preventivi";

/**
 * "Aggiungi al lavoro" (docs/changelog/2026-12-10-lavori-aggiungi-al-lavoro.md):
 * durante il lavoro il professionista propone una voce con il prezzo, il
 * cliente la accetta con un tocco e la voce entra già scritta nella cifra
 * finale, senza motivo da spiegare.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: telefono e computer si provano qui dentro.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`il professionista aggiunge una voce, il cliente accetta, la cifra finale la contiene (${device})`, async ({ browser }) => {
    const pro = await createProfessional(prisma, `Aggiungi Voce ${device}`);
    const client = await createClient(prisma);
    const { quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(5, "08:00"), end: wallDay(8, "17:00"), description: `Bagno da rifare (${device}).` });
    expect((await acceptQuote(client.id, quotes[0]!.id)).status).toBe(201);
    const accepted = await prisma.booking.findFirstOrThrow({ where: { quoteId: quotes[0]!.id } });
    // Iniziato ieri, 4 giorni: oggi è il giorno 2 di 4.
    const booking = await prisma.booking.update({ where: { id: accepted.id }, data: { scheduledAt: wallDay(-1, "00:01"), scheduledEndAt: wallDay(2, "23:59") } });
    const owner = await prisma.professionalProfile.findUniqueOrThrow({ where: { id: pro.id } });

    const page = await pageAsClient(browser, owner.userId, size);
    await page.goto(`/dashboard/agenda?booking=${booking.id}`);
    const section = page.getByTestId("extra-items");
    await section.getByRole("button", { name: "Aggiungi al lavoro" }).click();
    await section.getByLabel("Cosa aggiungi al lavoro").fill("sostituzione del rubinetto");
    await section.getByLabel("Prezzo in euro").fill("45");
    await section.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `test-results/aggiungi-voce-pro-${device}.png` });
    await section.getByRole("button", { name: "Chiedi al cliente" }).click();
    await expect(section.getByTestId("extra-item")).toContainText("Aspetta il cliente");
    await expect(section.getByTestId("extra-item")).toContainText("Sostituzione del rubinetto");
    expect(await prisma.notification.count({ where: { userId: client.id, type: "JOB_EXTRA_PROPOSED" } })).toBe(1);

    const clientPage = await pageAsClient(browser, client.id, size);
    await clientPage.goto(`/le-mie-richieste?tab=lavori&open=${booking.guidedRequestId}`);
    const card = clientPage.getByTestId("client-extra-items");
    await expect(card).toContainText("Sostituzione del rubinetto");
    await expect(card).toContainText("45");
    await card.scrollIntoViewIfNeeded();
    await clientPage.waitForTimeout(600);
    await clientPage.screenshot({ path: `test-results/aggiungi-voce-cliente-${device}.png` });
    // Anche in "Tocca a te" (docs/changelog/2026-12-10-lavori-aggiungi-al-lavoro-migliorie.md).
    await expect(clientPage.getByText("Voce in più").first()).toBeVisible();
    // Dentro i 14 giorni la voce nuova chiede la casella (docs/changelog/2026-12-23-ripensamento-14-giorni-accettazione.md).
    await card.getByRole("checkbox").check();
    await card.getByRole("button", { name: "Accetta" }).click();
    await expect(clientPage.getByTestId("client-extra-accepted")).toContainText("Sostituzione del rubinetto");
    await expect(card).toHaveCount(0);
    await expect.poll(() => prisma.notification.count({ where: { userId: owner.userId, type: "JOB_EXTRA_ANSWERED" } })).toBe(1);
    await clientPage.context().close();

    // La voce accettata è già scritta nella finestra della cifra, senza motivo da spiegare.
    await page.reload();
    await expect(page.getByTestId("extra-item")).toContainText("Accettata");
    await page.getByRole("button", { name: "Lavoro terminato" }).click();
    await page.getByRole("button", { name: "Sì, è tutto finito" }).click();
    const field = page.getByLabel("Importo di Sostituzione del rubinetto in euro");
    await expect(field).toHaveValue("45");
    await page.getByLabel("Importo di Sostituzione sifone in euro").fill("100");
    await expect(page.getByText(/spiega il motivo/)).toHaveCount(0);
    await field.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `test-results/aggiungi-voce-cifra-${device}.png` });
    await page.context().close();
  });
}
