import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { COMPUTER, PHONE, acceptQuote, createClient, createProfessional, createRequestWithQuotes, pageAsClient, wallFromNow } from "../fixtures/preventivi";

/**
 * Frasi chieste dalle risposte legali (docs/changelog/2026-12-23-testi-chiesti-dal-legale.md):
 * il pagamento diretto dice prima che il sito non può rimborsare, la conferma
 * chiede di controllare, la home dice che le recensioni sono scelte.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: telefono e computer si provano qui dentro.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`prima di scegliere, di confermare e nelle recensioni (${device})`, async ({ browser }) => {
    const shot = async (page: import("@playwright/test").Page, name: string) => {
      if (!process.env.E2E_SHOTS_DIR) return;
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/${name}-${device}.png` });
    };
    const client = await createClient(prisma);
    const pro = await createProfessional(prisma, `Verdi Idraulica ${device}`);
    const { request, quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallFromNow(60) });
    const page = await pageAsClient(browser, client.id, size);

    await page.goto(`/le-mie-richieste?open=${request.id}`);
    const direct = page.getByTestId("diretto-senza-rimborso").first();
    await expect(direct).toHaveText("Quello che paghi così il sito non può rimborsarlo.");
    await direct.scrollIntoViewIfNeeded();
    await shot(page, "legale-1-preventivo");

    expect((await acceptQuote(client.id, quotes[0]!.id)).ok).toBe(true);
    const booking = await prisma.booking.update({ where: { quoteId: quotes[0]!.id }, data: { scheduledAt: wallFromNow(-120), scheduledEndAt: wallFromNow(-10) } });
    await page.goto(`/le-mie-richieste?open=${request.id}`);
    await page.getByRole("button", { name: "Tutto bene" }).first().click();
    await expect(page.getByTestId("controlla-prima")).toHaveText("Controlla il lavoro prima di confermare.");
    await shot(page, "legale-2-conferma");

    await prisma.booking.update({ where: { id: booking.id }, data: { status: "COMPLETED" } });
    await prisma.review.create({ data: { bookingId: booking.id, rating: 5, comment: "Puntuale e preciso, ha lasciato tutto pulito." } });
    await page.goto("/");
    const note = page.getByTestId("recensioni-scelte");
    await note.scrollIntoViewIfNeeded();
    await expect(note).toHaveText("Qui vedi le recensioni da 4 stelle in su. Le trovi tutte sui profili.");
    await shot(page, "legale-3-home");

    await page.goto("/problemi-e-rimborsi#dopo-i-7-giorni");
    await expect(page.getByText("a volte la legge ti dà solo 8 giorni", { exact: false })).toBeVisible();
    await shot(page, "legale-4-problemi");
    await page.context().close();
  });
}
