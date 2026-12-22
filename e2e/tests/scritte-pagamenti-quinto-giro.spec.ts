import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { COMPUTER, PHONE, createClient, createProfessional, createRequestWithQuotes, pageAsClient, wallDay } from "../fixtures/preventivi";

/**
 * Scritte dei pagamenti, quinto giro (scelte 45-57 di Luca del 20/12/2026,
 * docs/changelog/2026-12-20-scritte-pagamenti-quinto-giro.md). Qui: la
 * spiegazione per il cliente dice del resto che parte da solo e scrive uguali
 * i due "7 giorni"; nel confronto la "i" dice cosa vuol dire "Verificato"; in
 * home non c'è più il vuoto tra "Scopri di più" e le domande. Le altre scelte
 * sono provate in pagamento-come-funziona.spec.ts e scritte-pagamenti-chiare.spec.ts.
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

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`spiegazione per il cliente: il resto parte da solo, e i due "7 giorni" sono scritti uguali (${device})`, async ({ browser }, testInfo) => {
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, ...size });
    const page = await context.newPage();
    await onlineOn(page);
    await page.goto("/problemi-e-rimborsi#pagamento-online");
    await page.getByRole("button", { name: "Solo necessari", exact: true }).click();
    const section = page.locator("#pagamento-online");
    // 46: il resto si addebita da solo sulla stessa carta, se resta dentro il preventivo.
    await expect(section).toContainText(
      'Il resto, a lavoro finito: Se hai scelto "Con la carta, sul sito", quando accetti paghi l\'acconto scritto nel preventivo. A lavoro finito il resto lo prendiamo dalla stessa carta, se il prezzo finale non supera il massimo del preventivo che hai accettato e non ci sono voci che nel preventivo non c\'erano. Un esempio, con un preventivo da 120 a 160 €: se il prezzo finale è 120 €, prendiamo subito il resto; se è più alto, per esempio 150 €, prima ti scriviamo il prezzo e aspettiamo 48 ore. Se ti va bene non devi fare nulla e dopo le 48 ore prendiamo il resto; se non ti va bene, entro le 48 ore scegli "Segnala un problema" e non prendiamo nulla finché la segnalazione è aperta.',
    );
    // 47: i 7 giorni per segnalare partono dallo stesso momento dei 7 giorni dello sblocco, con le stesse parole.
    await expect(section).toContainText("7 giorni dopo che il professionista ha segnato il lavoro come terminato i soldi passano a lui");
    await expect(section).toContainText("Finché non hai confermato, hai gli stessi 7 giorni dopo che il professionista ha segnato il lavoro come terminato, o dalla fine dell'appuntamento se non si è presentato, per aprire la scheda del lavoro");
    await expect(section).not.toContainText("giorni dalla fine del lavoro");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await section.getByText("Cosa succede ai soldi", { exact: false }).first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`quinto-giro-spiegazione-${device}.png`), fullPage: false });
    await section.screenshot({ path: testInfo.outputPath(`quinto-giro-spiegazione-intera-${device}.png`) });
    await context.close();
  });

  test(`confronto: la "i" dice cosa vuol dire Verificato, ed Esc chiude solo il fumetto (${device})`, async ({ browser }, testInfo) => {
    const client = await createClient(prisma);
    const first = await createProfessional(prisma, `Idraulica Rossi ${device}`);
    const second = await createProfessional(prisma, `Idraulica Bianchi ${device}`);
    const third = await createProfessional(prisma, `Idraulica Verdi ${device}`);
    const { request } = await createRequestWithQuotes(prisma, client.id, [first.id, second.id, third.id], { start: wallDay(4, "10:00") });
    const page = await pageAsClient(browser, client.id, size);
    await onlineOn(page);
    await page.goto(`/le-mie-richieste?open=${request.id}`);
    await page.getByRole("button", { name: "Confronta i 3 preventivi" }).click();
    const dialog = page.getByRole("dialog", { name: "Confronta i preventivi" });
    await expect(dialog).toBeVisible();
    // 54: la riga dice quanti sono, solo se la tabella non ci sta tutta.
    const scroller = dialog.getByRole("region", { name: "Tabella dei preventivi" });
    if (await scroller.evaluate((el) => el.scrollWidth - el.clientWidth > 8)) await expect(dialog.getByTestId("confronto-scorri")).toHaveText("Scorri di lato per vederli tutti e 3");
    else await expect(dialog.getByTestId("confronto-scorri")).toHaveCount(0);
    if (device === "telefono") await expect(dialog.getByTestId("confronto-scorri")).toBeVisible();
    // 55: la "i" accanto a "Verificato".
    const row = dialog.getByRole("row").filter({ has: page.getByRole("rowheader", { name: /Verificato/ }) });
    const tip = row.getByRole("button", { name: "Più informazioni: cosa vuol dire Verificato" });
    await tip.scrollIntoViewIfNeeded();
    expect((await tip.boundingBox())!.width).toBeGreaterThanOrEqual(24);
    await tip.focus();
    await page.keyboard.press("Enter");
    const bubble = page.getByRole("dialog", { name: "Verificato", exact: true });
    await expect(bubble).toHaveText(/"Verificato": ha confermato la sua identità\. "Non ancora": non l'ha ancora fatto\. Non è una garanzia sulla qualità del lavoro\./);
    // Il fumetto sta sopra la finestra del confronto, non dietro.
    const box = (await bubble.boundingBox())!;
    const onTop = await page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest(".badge-info-pop"), { x: box.x + box.width / 2, y: box.y + box.height / 2 });
    expect(onTop, "il fumetto si vede sopra il confronto").toBe(true);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(size.viewport.width + 1);
    await page.screenshot({ path: testInfo.outputPath(`quinto-giro-confronto-verificato-${device}.png`), animations: "disabled" });
    const axe = await new AxeBuilder({ page }).include(".quote-compare-overlay").analyze();
    expect(seriousOnly(axe.violations)).toEqual([]);
    // Esc chiude il fumetto, non il confronto; un secondo Esc chiude il confronto.
    await page.keyboard.press("Escape");
    await expect(bubble).toHaveCount(0);
    await expect(dialog).toBeVisible();
    await expect(tip).toBeFocused();
    await page.screenshot({ path: testInfo.outputPath(`quinto-giro-confronto-${device}.png`) });
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await page.context().close();
  });

  test(`home: nessun vuoto doppio tra "Scopri di più" e le domande (${device})`, async ({ browser }, testInfo) => {
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, ...size });
    const page = await context.newPage();
    await onlineOn(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Solo necessari", exact: true }).click();
    const more = page.locator('a.home-section-action[href="/problemi-e-rimborsi"]');
    const firstQuestion = page.locator(".home-faq-item").first();
    await expect(firstQuestion).toBeVisible();
    await more.scrollIntoViewIfNeeded();
    // 57: prima tra il link e le domande c'erano 112 px da telefono e 128 da computer (due spazi di sezione sommati):
    // ora uno solo. Dal 21/12/2026 le domande hanno il titolo "Domande frequenti" (scelta 65 di Luca,
    // docs/changelog/2026-12-21-scritte-pagamenti-sesto-giro.md): lo spazio si misura fino al titolo.
    const faqTitle = page.getByRole("heading", { name: "Domande frequenti", exact: true });
    await expect(faqTitle).toBeVisible();
    const gap = await page.evaluate(() => {
      const link = document.querySelector('a.home-section-action[href="/problemi-e-rimborsi"]')!.getBoundingClientRect();
      const title = [...document.querySelectorAll("h2, h3")].find((el) => el.textContent?.trim() === "Domande frequenti")!.getBoundingClientRect();
      const question = document.querySelector(".home-faq-item")!.getBoundingClientRect();
      // Il titolo sta sopra la prima domanda.
      if (title.bottom > question.top) return -1;
      return Math.round(title.top - link.bottom);
    });
    // Solo quando i prezzi non ci sono (in locale è così): con i prezzi sopra, le domande stanno dentro quella sezione.
    if ((await page.locator(".home-faq-alone").count()) > 0) {
      expect(gap, "spazio tra Scopri di più e il titolo delle domande").toBeGreaterThanOrEqual(40);
      expect(gap, "spazio tra Scopri di più e il titolo delle domande").toBeLessThanOrEqual(72);
    }
    // La sezione compare con una dissolvenza: si aspetta che sia finita prima della foto.
    await page.waitForTimeout(1200);
    await page.screenshot({ path: testInfo.outputPath(`quinto-giro-home-${device}.png`) });
    await context.close();
  });
}
