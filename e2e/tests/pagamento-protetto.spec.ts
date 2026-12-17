import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { COMPUTER, PHONE, createClient, createProfessional, createRequestWithQuotes, pageAsClient, wallDay } from "../fixtures/preventivi";

/**
 * "Pagamento protetto" (scelta di Luca del 17/12/2026,
 * docs/changelog/2026-12-17-pagamento-protetto.md): l'etichetta sui preventivi
 * che il cliente può pagare online, anche nel confronto, porta alla spiegazione
 * completa; al professionista la stessa cosa è detta dove sceglie come farsi
 * pagare e in "Per i professionisti". Mai "garanzia", mai una cifra.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: telefono e computer si provano qui dentro.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

const seriousOnly = (violations: { impact?: string | null }[]) => violations.filter((v) => v.impact === "critical" || v.impact === "serious");
/** Pagamento online acceso, come sul sito pubblicato (in locale manca la chiave di Stripe). */
const onlineOn = (page: Page) => page.route("**/health/features", (route) => route.fulfill({ json: { onlinePayments: true } }));
/**
 * Senza la chiave di Stripe il server toglie i modi online dai preventivi
 * (`clientPaymentOffer`): qui il preventivo torna com'è sul sito pubblicato
 * per un professionista con i pagamenti online attivi.
 */
const quoteOffersOnline = (page: Page, quoteId: string) =>
  page.route("**/guided-requests/me", async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    const response = await route.fetch();
    const body = (await response.json()) as { quotes?: { id: string }[] }[];
    const patched = body.map((request) => ({
      ...request,
      quotes: request.quotes?.map((quote) => (quote.id === quoteId ? { ...quote, paymentOptions: ["ONLINE", "DIRECT"], depositPercent: 30 } : quote)),
    }));
    await route.fulfill({ response, json: patched });
  });

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`preventivi: "Pagamento protetto" solo dove si può pagare online, e porta alla spiegazione (${device})`, async ({ browser }, testInfo) => {
    const client = await createClient(prisma);
    const online = await createProfessional(prisma, `Carta Idraulica ${device}`);
    const direct = await createProfessional(prisma, `Contanti Idraulica ${device}`);
    const { request, quotes } = await createRequestWithQuotes(prisma, client.id, [online.id, direct.id], { start: wallDay(4, "10:00") });
    await prisma.quote.update({ where: { id: quotes[0]!.id }, data: { paymentOptions: ["ONLINE", "DIRECT"], depositPercent: 30 } });
    const page = await pageAsClient(browser, client.id, size);
    await onlineOn(page);
    await quoteOffersOnline(page, quotes[0]!.id);
    await page.goto(`/le-mie-richieste?open=${request.id}`);

    const onlineCard = page.locator(`#quote-${quotes[0]!.id}`);
    const directCard = page.locator(`#quote-${quotes[1]!.id}`);
    const label = onlineCard.getByTestId("pagamento-protetto");
    await expect(label).toBeVisible();
    await expect(label).toHaveText("Pagamento protetto");
    await expect(onlineCard.getByTestId("pagamento-protetto-riga")).toHaveText("Quello che paghi online resta fermo fino alla tua conferma.");
    // Chi accetta solo il pagamento diretto non ha l'etichetta.
    await expect(directCard.getByText("Direttamente al professionista", { exact: false }).first()).toBeVisible();
    await expect(directCard.getByTestId("pagamento-protetto")).toHaveCount(0);
    // Si può toccare: almeno 24 px.
    const box = (await label.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(24);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await label.scrollIntoViewIfNeeded();
    await onlineCard.screenshot({ path: testInfo.outputPath(`pagamento-protetto-preventivo-${device}.png`) });
    const axe = await new AxeBuilder({ page }).include(`#quote-${quotes[0]!.id}`).analyze();
    expect(seriousOnly(axe.violations)).toEqual([]);

    // Confronto: l'etichetta solo nella colonna giusta, e una riga sola di spiegazione.
    await page.getByRole("button", { name: "Confronta i 2 preventivi" }).click();
    const dialog = page.getByRole("dialog", { name: "Confronta i preventivi" });
    // Le colonne dei professionisti, nell'ordine delle celle (la prima intestazione è l'angolo vuoto).
    const proHeaders = dialog.getByRole("columnheader").filter({ hasText: "Idraulica" });
    await expect(proHeaders).toHaveCount(2);
    const headers = await proHeaders.allInnerTexts();
    const column = (name: string) => headers.findIndex((h) => h.includes(name));
    const payRow = dialog.getByRole("row").filter({ has: page.getByRole("rowheader", { name: "Pagamento" }) });
    await expect(payRow.getByRole("cell").nth(column("Carta Idraulica")).getByTestId("pagamento-protetto")).toBeVisible();
    await expect(payRow.getByRole("cell").nth(column("Contanti Idraulica")).getByTestId("pagamento-protetto")).toHaveCount(0);
    await expect(dialog.getByTestId("confronto-pagamento-protetto-riga")).toHaveText("Pagamento protetto: quello che paghi online resta fermo fino alla tua conferma.");
    await payRow.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`pagamento-protetto-confronto-${device}.png`) });
    const axeDialog = await new AxeBuilder({ page }).include(".quote-compare-overlay").analyze();
    expect(seriousOnly(axeDialog.violations)).toEqual([]);

    // Toccandola si apre la spiegazione completa, in una nuova scheda: il preventivo resta aperto.
    const [explain] = await Promise.all([page.context().waitForEvent("page"), payRow.getByTestId("pagamento-protetto").click()]);
    await explain.waitForLoadState("domcontentloaded");
    expect(new URL(explain.url()).pathname + new URL(explain.url()).hash).toBe("/problemi-e-rimborsi#pagamento-protetto");
    const section = explain.locator("#pagamento-protetto");
    await expect(section).toBeVisible();
    await expect(section.getByText('Quando accetti: cosa vuol dire "Pagamento protetto"')).toBeVisible();
    await expect(explain.getByText("restano fermi finché confermi che il lavoro è terminato, oppure per 7 giorni dopo il lavoro", { exact: false })).toBeVisible();
    await expect(explain.getByText("il sito non promette una cifra", { exact: false })).toBeVisible();
    await section.scrollIntoViewIfNeeded();
    await explain.screenshot({ path: testInfo.outputPath(`pagamento-protetto-spiegazione-${device}.png`) });
    await page.context().close();
  });

  test(`senza pagamento online acceso l'etichetta non c'è (${device})`, async ({ browser }) => {
    const client = await createClient(prisma);
    const pro = await createProfessional(prisma, `Spento Idraulica ${device}`);
    const { request, quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(4, "10:00"), paymentOptions: ["ONLINE", "DIRECT"] });
    const page = await pageAsClient(browser, client.id, size);
    // Il preventivo offre l'online, ma il sito ha i pagamenti online spenti.
    await page.route("**/health/features", (route) => route.fulfill({ json: { onlinePayments: false } }));
    await quoteOffersOnline(page, quotes[0]!.id);
    await page.goto(`/le-mie-richieste?open=${request.id}`);
    const card = page.locator(`#quote-${quotes[0]!.id}`);
    await expect(card.getByText("Direttamente al professionista", { exact: false }).first()).toBeVisible();
    await expect(card.getByText("Il pagamento online con carta sarà disponibile a breve.")).toBeVisible();
    await expect(card.getByTestId("pagamento-protetto")).toHaveCount(0);
    await page.context().close();
  });

  test(`professionista: scegliendo un modo online legge cosa vedono i clienti (${device})`, async ({ browser }, testInfo) => {
    const pro = await createProfessional(prisma, `Preventivo Idraulica ${device}`);
    const client = await createClient(prisma);
    const category = await prisma.category.findFirstOrThrow({ where: { slug: "idraulico" } });
    const request = await prisma.guidedRequest.create({
      data: { clientId: client.id, categoryId: category.id, description: `Lo scarico del lavello perde ${device}.`, city: "Latina", serviceMode: "HOME" },
    });
    await prisma.lead.create({ data: { guidedRequestId: request.id, professionalProfileId: pro.id, priceEurCents: 0 } });
    const page = await pageAsClient(browser, pro.userId, size);
    await onlineOn(page);
    // In locale il server non ha la chiave di Stripe: il profilo dice "pagamenti online attivi" come per chi li ha attivati.
    await page.route("**/professionals/me", async (route) => {
      if (route.request().method() !== "GET") return route.continue();
      const response = await route.fetch();
      const body = await response.json();
      await route.fulfill({ response, json: body ? { ...body, stripeVerified: true } : body });
    });
    await page.goto(`/dashboard/richieste?open=${request.id}`);
    await page.getByRole("button", { name: "Prepara il preventivo" }).first().click();
    const group = page.getByRole("group", { name: "Come vuoi essere pagato" });
    await expect(group).toBeVisible();
    const note = group.getByTestId("pagamento-protetto-pro");
    const onlineBox = group.getByLabel("Acconto online e saldo online");
    const mixedBox = group.getByLabel("Acconto online e saldo diretto");
    await onlineBox.setChecked(true);
    await expect(note).toHaveText('I clienti vedono "Pagamento protetto" sul tuo preventivo.');
    await group.scrollIntoViewIfNeeded();
    await group.screenshot({ path: testInfo.outputPath(`pagamento-protetto-professionista-${device}.png`) });
    // Solo diretto: la riga sparisce.
    await onlineBox.setChecked(false);
    await mixedBox.setChecked(false);
    await expect(note).toHaveCount(0);
    await page.context().close();
  });

  test(`per i professionisti: la stessa riga nella fascia del pagamento online (${device})`, async ({ browser }, testInfo) => {
    const client = await createClient(prisma);
    const page = await pageAsClient(browser, client.id, size);
    await onlineOn(page);
    await page.goto("/per-professionisti");
    const note = page.getByTestId("pagamento-protetto-pro");
    await expect(note).toHaveText('I clienti vedono "Pagamento protetto" sul tuo preventivo.');
    await expect(page.getByText("garanzia", { exact: false })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await note.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`pagamento-protetto-per-professionisti-${device}.png`) });
    await page.context().close();
  });
}
