import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { API_URL } from "../fixtures/env";
import { COMPUTER, PHONE, createClient, createProfessional, createRequestWithQuotes, pageAsClient, wallDay } from "../fixtures/preventivi";

/**
 * Scritte più vecchie sui pagamenti che non si capivano (lettura a freddo del
 * 17/12/2026, scelte 3-8 di Luca,
 * docs/changelog/2026-12-17-scritte-pagamenti-chiare.md): l'acconto non si
 * incassa prima di cominciare, chi scrive il prezzo finale, cosa promette la
 * home, il costo dell'online nel modulo del preventivo e "oppure" tra i modi.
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
/** Senza la chiave di Stripe il server toglie i modi online dai preventivi: qui tornano come sul sito pubblicato. */
const quoteOffers = (page: Page, quoteId: string, paymentOptions: string[]) =>
  page.route("**/guided-requests/me", async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    const response = await route.fetch();
    const body = (await response.json()) as { quotes?: { id: string }[] }[];
    const patched = body.map((request) => ({
      ...request,
      quotes: request.quotes?.map((quote) => (quote.id === quoteId ? { ...quote, paymentOptions, depositPercent: 20 } : quote)),
    }));
    await route.fulfill({ response, json: patched });
  });

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`per i professionisti: l'acconto si riceve quando il cliente conferma, non prima (${device})`, async ({ browser }, testInfo) => {
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, ...size });
    const page = await context.newPage();
    await onlineOn(page);
    await page.goto("/per-professionisti");
    // "Tu lo ricevi a lavoro terminato" era letto "appena finisco" (Luca, 20/12/2026).
    const title = page.getByRole("heading", { name: "Il cliente paga l'acconto quando accetta. Tu lo ricevi quando conferma che è terminato." });
    await expect(title).toBeVisible();
    await expect(page.getByRole("heading", { name: /Tu lo ricevi a lavoro terminato/ })).toHaveCount(0);
    // Il titolo di prima faceva credere di incassare l'acconto prima di cominciare.
    await expect(page.getByText("Tu lavori tranquillo", { exact: false })).toHaveCount(0);
    await expect(page.getByText("Il bonifico parte alla conferma", { exact: false })).toHaveCount(0);
    // La regola dei 7 giorni non è più scritta due volte di fila: il paragrafo si ferma qui, la regola la dice la nota sotto
    // (Luca, 20/12/2026, docs/changelog/2026-12-20-scritte-pagamenti-quinto-giro.md).
    await expect(page.getByText("Se chiedi l'acconto online, il lavoro è fissato solo dopo che il cliente ha pagato. I soldi non ti arrivano prima di cominciare e nemmeno appena finisci.", { exact: true })).toBeVisible();
    await expect(page.getByText("nemmeno appena finisci: li ricevi quando", { exact: false })).toHaveCount(0);
    await expect(page.getByTestId("pagamento-online-pro")).toContainText("o 7 giorni dopo che l'hai segnato come terminato, se non segnala problemi.");
    // Il passo 3 aveva lo stesso difetto del titolo: "a lavoro terminato" si leggeva "appena finisco".
    await expect(page.getByText("Ricevi i soldi quando il cliente conferma", { exact: true })).toBeVisible();
    await expect(page.getByText("Ricevi i soldi a lavoro terminato", { exact: true })).toHaveCount(0);
    // La regola intera dei 7 giorni non si legge più due volte nella stessa fascia: il passo 3 la dice in breve
    // (Luca, 21/12/2026, docs/changelog/2026-12-21-scritte-pagamenti-sesto-giro.md).
    await expect(page.getByText("Se non conferma, li ricevi 7 giorni dopo che hai segnato il lavoro come terminato, se non segnala problemi.", { exact: true })).toBeVisible();
    await expect(page.getByText("Il bonifico parte quando il cliente conferma", { exact: false })).toHaveCount(0);
    await expect(page.getByText("7 giorni dopo che l'hai segnato come terminato", { exact: false }).filter({ visible: true })).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    // Foto di tutta la fascia (titolo e i tre passi), senza l'avviso dei cookie davanti.
    await page.getByRole("button", { name: "Solo necessari", exact: true }).click();
    await title.locator("xpath=ancestor::*[.//ol][1]").screenshot({ path: testInfo.outputPath(`scritte-pagamenti-per-professionisti-${device}.png`) });
    await context.close();
  });

  test(`home: "Assistenza se qualcosa va storto" dice a quale condizione tornano i soldi (${device})`, async ({ browser }, testInfo) => {
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, ...size });
    const page = await context.newPage();
    await onlineOn(page);
    await page.goto("/");
    // Titolo e frase stanno sulla stessa riga: "Titolo. Frase".
    const point = page.getByText("Assistenza se qualcosa va storto.", { exact: true });
    await expect(point).toBeVisible();
    await expect(page.getByText("Assistenza e rimborso", { exact: false })).toHaveCount(0);
    await expect(
      page.getByText("Assistenza se qualcosa va storto. Con il pagamento online segnali il problema: se la segnalazione è accolta ti torna tutto o una parte di quello che hai pagato online.", { exact: true }),
    ).toBeVisible();
    // "Contatti privati" non diceva di chi sono i contatti.
    await expect(page.getByText("Contatti privati. Il professionista vede telefono e indirizzo solo se accetti il suo preventivo.", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Solo necessari", exact: true }).click();
    await point.scrollIntoViewIfNeeded();
    // La sezione compare con una dissolvenza: si aspetta che sia finita prima della foto.
    await page.waitForTimeout(1200);
    await page.screenshot({ path: testInfo.outputPath(`scritte-pagamenti-home-${device}.png`) });
    await context.close();
  });

  test(`preventivo: "oppure" tra i modi di pagare, e chi scrive il prezzo finale (${device})`, async ({ browser }, testInfo) => {
    const client = await createClient(prisma);
    const three = await createProfessional(prisma, `Tre Modi Idraulica ${device}`);
    const one = await createProfessional(prisma, `Un Modo Idraulica ${device}`);
    const { request, quotes } = await createRequestWithQuotes(prisma, client.id, [three.id, one.id], { start: wallDay(5, "10:00") });
    const page = await pageAsClient(browser, client.id, size);
    await onlineOn(page);
    await quoteOffers(page, quotes[0]!.id, ["ONLINE", "MIXED", "DIRECT"]);
    await page.goto(`/le-mie-richieste?open=${request.id}`);
    const threeCard = page.locator(`#quote-${quotes[0]!.id}`);
    const oneCard = page.locator(`#quote-${quotes[1]!.id}`);
    await expect(threeCard.getByText("Con la carta, sul sito", { exact: true })).toBeVisible();
    // Tre modi: due "oppure", ognuno tra un modo e il successivo. Un modo solo: nessuno.
    const or = threeCard.getByTestId("pagamento-oppure");
    await expect(or).toHaveCount(2);
    await expect(or.first()).toHaveText("oppure");
    const [firstMode, firstOr, secondMode] = await Promise.all([
      threeCard.getByText("Con la carta, sul sito", { exact: true }).boundingBox(),
      or.first().boundingBox(),
      threeCard.getByText("Acconto con la carta, il resto direttamente a lui", { exact: true }).boundingBox(),
    ]);
    expect(firstOr!.y).toBeGreaterThan(firstMode!.y);
    expect(firstOr!.y).toBeLessThan(secondMode!.y);
    await expect(oneCard.getByTestId("pagamento-oppure")).toHaveCount(0);
    const axe = await new AxeBuilder({ page }).include(`#quote-${quotes[0]!.id}`).analyze();
    expect(seriousOnly(axe.violations)).toEqual([]);
    await threeCard.scrollIntoViewIfNeeded();
    await threeCard.screenshot({ path: testInfo.outputPath(`scritte-pagamenti-oppure-${device}.png`) });

    // "Accetta il preventivo": sotto "A lavoro finito" chi scrive la cifra e quando parte l'addebito.
    await threeCard.getByText("Accetta preventivo", { exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Accetta il preventivo" });
    // Detrazione: riga corta sempre visibile, il bonifico in parole semplici nella "i"
    // (scelta 1 di Luca, docs/changelog/2026-12-18-detrazione-dietro-la-i.md).
    await expect(dialog.locator("[data-riga-breve]", { hasText: "Detrazione fiscale? Di solito serve il pagamento diretto." })).toBeVisible();
    await expect(dialog.getByText("Di solito serve il bonifico parlante, non la carta", { exact: false })).toHaveCount(0);
    await page.waitForTimeout(400); // la foto dopo la breve comparsa della finestra
    await page.screenshot({ path: testInfo.outputPath(`scritte-pagamenti-detrazione-${device}.png`) });
    await dialog.getByRole("button", { name: "Più informazioni: detrazione fiscale e pagamento" }).click();
    const taxInfo = page.getByRole("dialog", { name: "Detrazione fiscale" });
    await expect(taxInfo).toContainText("un bonifico fatto apposta per le detrazioni (la banca lo chiama bonifico parlante), non la carta");
    await page.waitForTimeout(400); // la foto dopo la breve comparsa del fumetto
    await page.screenshot({ path: testInfo.outputPath(`scritte-pagamenti-detrazione-aperta-${device}.png`) });
    await page.keyboard.press("Escape");
    await expect(taxInfo).toHaveCount(0);
    await expect(dialog).toBeVisible();
    await dialog.getByText("Con la carta, sul sito", { exact: true }).click();
    const amounts = dialog.getByTestId("quote-accept-amounts");
    await expect(amounts.getByText(/^Il prezzo finale lo scrive il professionista a lavoro finito\. Solo allora, se non supera 80,00\s€ \(il prezzo più basso del preventivo\), il resto lo prendiamo dalla stessa carta\. Se lo supera ti avvisiamo e da quel momento hai 48 ore: se va bene non devi fare nulla e dopo le 48 ore lo prendiamo, se non sei d'accordo segnali un problema e non prendiamo nulla finché la segnalazione è aperta\.$/)).toBeVisible();
    await expect(amounts.getByText("In automatico, sulla stessa carta", { exact: true })).toHaveCount(0);
    await amounts.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`scritte-pagamenti-accetta-${device}.png`) });
    await page.context().close();
  });

  test(`Oggi del professionista: l'acconto lo paga il cliente quando accetta, tu lo ricevi a lavoro terminato (${device})`, async ({ browser }, testInfo) => {
    const pro = await createProfessional(prisma, `Oggi Idraulica ${device}`);
    const page = await pageAsClient(browser, pro.userId, size);
    // Dati fiscali e identità a posto, pagamenti online non ancora attivati: resta solo il passo facoltativo.
    await page.route(`${API_URL}/professionals/me/verification`, (route) =>
      route.fulfill({
        json: {
          isBusiness: false,
          representativeName: null,
          representativeLink: null,
          fiscalDataComplete: true,
          fiscalMissing: [],
          taxIdState: "OK",
          taxIdChecks: [],
          identity: { available: true, status: "APPROVED", reason: null, updatedAt: null, standby: false, canStart: false, blockedReason: null, renewal: false, manualAvailable: false, manualReview: false },
          verified: true,
          publicVisible: true,
          canSendQuotes: true,
        },
      }),
    );
    await page.goto("/dashboard");
    const step = page.getByRole("status", { name: "Completa il profilo" });
    await expect(step).toContainText("Pagamenti online");
    await expect(step).toContainText("Il cliente paga l'acconto con la carta quando accetta. Tu lo ricevi quando conferma che il lavoro è terminato, o 7 giorni dopo che l'hai segnato come terminato, se non segnala problemi.");
    // Prima: "Per farti pagare un acconto online prima del lavoro", che si leggeva "lo incassi prima".
    await expect(step).not.toContainText("prima del lavoro");
    await expect(step.getByRole("link", { name: "Attiva" })).toBeVisible();
    // Costi e tempi stanno in "Come vieni pagato": il link sta accanto ad "Attiva" (Luca, 20/12/2026).
    const how = step.getByRole("link", { name: "Come funzionano i pagamenti online" });
    await expect(how).toHaveText("Come funziona");
    await expect(how).toHaveAttribute("href", "/per-professionisti/pagamenti");
    expect((await how.boundingBox())!.height).toBeGreaterThanOrEqual(18);
    // Cosa chiede dopo "Attiva": dati e conto bancario, mai il costo (Luca, 20/12/2026).
    const after = step.getByTestId("passo-dopo");
    await expect(after).toHaveText('Con "Attiva", Stripe (la società dei pagamenti con carta) ti chiede i tuoi dati e il conto bancario su cui ricevere i bonifici.');
    await expect(after).not.toContainText("%");
    await expect(after).toBeVisible();
    await step.scrollIntoViewIfNeeded();
    await step.screenshot({ path: testInfo.outputPath(`scritte-pagamenti-oggi-${device}.png`) });
    await page.context().close();
  });

  test(`professionista: acconto e costo stanno sotto i modi con la carta, prima del diretto (${device})`, async ({ browser }, testInfo) => {
    const pro = await createProfessional(prisma, `Costo Idraulica ${device}`);
    const client = await createClient(prisma);
    const category = await prisma.category.findFirstOrThrow({ where: { slug: "idraulico" } });
    const request = await prisma.guidedRequest.create({
      data: { clientId: client.id, categoryId: category.id, description: `Il rubinetto della cucina gocciola ${device}.`, city: "Latina", serviceMode: "HOME" },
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
    // Gli stessi nomi che legge il cliente, detti al professionista (prima "Acconto online e saldo online").
    const onlineBox = group.getByLabel("Con la carta, sul sito", { exact: true });
    const mixedBox = group.getByLabel("Acconto con la carta, il resto direttamente a te", { exact: true });
    const directBox = group.getByLabel("Direttamente a te, in contanti o con bonifico", { exact: true });
    await expect(group.getByText(/Acconto online e saldo|Tutto diretto/)).toHaveCount(0);
    await onlineBox.setChecked(true);
    await directBox.setChecked(true);
    const settings = group.getByTestId("quote-online-settings");
    const percent = settings.getByLabel("Percentuale dell'acconto online");
    await expect(percent).toBeVisible();
    await expect(settings.getByTestId("quote-online-fee")).toContainText("Su quello che il cliente paga online tratteniamo il 7% + IVA (8,54% in tutto). Sul pagamento diretto nulla.");
    await expect(settings.getByRole("link", { name: "Come vieni pagato" })).toHaveAttribute("href", "/per-professionisti/pagamenti");
    // Sotto i due modi online e sopra "Tutto diretto": prima stava sotto il diretto e sembrava suo.
    await expect(async () => {
      const [mixedRect, settingsRect, directRect] = await Promise.all([mixedBox.boundingBox(), settings.boundingBox(), directBox.boundingBox()]);
      expect(settingsRect!.y).toBeGreaterThan(mixedRect!.y);
      expect(settingsRect!.y + settingsRect!.height).toBeLessThanOrEqual(directRect!.y + 1);
    }).toPass({ timeout: 5000 });
    const axe = await new AxeBuilder({ page }).include('[role="group"][aria-label="Come vuoi essere pagato"]').analyze();
    expect(seriousOnly(axe.violations)).toEqual([]);
    await group.scrollIntoViewIfNeeded();
    await group.screenshot({ path: testInfo.outputPath(`scritte-pagamenti-modulo-${device}.png`) });
    // Solo il diretto: né acconto né costo, non c'è niente di online.
    await onlineBox.setChecked(false);
    await mixedBox.setChecked(false);
    await expect(settings).toHaveCount(0);
    await page.context().close();
  });
}
