import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { API_URL } from "../fixtures/env";
import { COMPUTER, PHONE, acceptQuote, createClient, createProfessional, createRequestWithQuotes, pageAsClient, wallDay } from "../fixtures/preventivi";

/**
 * Scritte dei pagamenti, sesto giro (scelte 63-73 di Luca del 21/12/2026,
 * docs/changelog/2026-12-21-scritte-pagamenti-sesto-giro.md). Qui: la scheda
 * del lavoro del professionista dice "si sblocca… poi il bonifico", il riquadro
 * "Attiva i pagamenti online" non fa più credere di incassare prima, i 7 giorni
 * per segnalare sono scritti con le stesse parole nella finestra "Segnala un
 * problema", in "Problemi e rimborsi", nelle domande frequenti e nei Termini.
 * Le scelte 63, 65, 66, 67 e 72 sono provate in pagamento-come-funziona.spec.ts,
 * scritte-pagamenti-chiare.spec.ts e scritte-pagamenti-quinto-giro.spec.ts.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: telefono e computer si provano qui dentro.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

/** Pagamento online acceso, come sul sito pubblicato (in locale manca la chiave di Stripe). */
const onlineOn = (page: Page) => page.route("**/health/features", (route) => route.fulfill({ json: { onlinePayments: true } }));
const SEVEN = "giorni dopo che il professionista ha segnato il lavoro come terminato";

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`scheda del lavoro del professionista: l'acconto "si sblocca", poi il bonifico (${device})`, async ({ browser }, testInfo) => {
    const client = await createClient(prisma);
    const pro = await createProfessional(prisma, `Sblocco Idraulica ${device}`);
    const { request, quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(4, "11:00"), description: `Sifone da cambiare ${device}` });
    expect((await acceptQuote(client.id, quotes[0]!.id)).status).toBe(201);
    await prisma.jobPayment.updateMany({
      where: { booking: { quoteId: quotes[0]!.id } },
      data: { paymentMethod: "MANOVIA", onlineStage: "DEPOSIT_PAID", depositEurCents: 2400, depositPaidAt: new Date(), paidEurCents: 2400 },
    });
    const page = await pageAsClient(browser, pro.userId, size);
    await onlineOn(page);
    await page.goto(`/dashboard/richieste?open=${request.id}`);
    // 70: alla conferma i soldi si sbloccano, in banca arrivano dopo i giorni del bonifico.
    // In vista che si sblocca anche da solo (senza, sembrava bloccato per sempre se il cliente non conferma); da
    // quando si contano i giorni e il bonifico stanno nella "i" (scelta 105 di Luca del 22/12/2026,
    // docs/changelog/2026-12-22-scritte-pagamenti-meno-parole.md).
    const body = page.getByText("Si sblocca quando il cliente conferma che il lavoro è terminato, o da solo dopo 7 giorni.", { exact: false }).last();
    await expect(body).toBeVisible();
    await expect(page.getByText("Poi il bonifico arriva sulla tua banca", { exact: false })).toHaveCount(0);
    await page.getByRole("button", { name: "Più informazioni: acconto pagato dal cliente" }).last().click();
    const tip = page.getByRole("dialog", { name: "Acconto pagato dal cliente" });
    await expect(tip).toContainText("I 7 giorni si contano da quando segni il lavoro come terminato, e valgono se il cliente non segnala problemi. Poi il bonifico arriva sulla tua banca in 1-4 giorni lavorativi.");
    await expect(tip.getByRole("link", { name: "Scopri di più" })).toHaveAttribute("href", "/per-professionisti/pagamenti");
    await page.keyboard.press("Escape");
    await expect(tip).toHaveCount(0);
    await expect(page.getByText("col saldo", { exact: false })).toHaveCount(0);
    await expect(page.getByText("Lo ricevi in banca", { exact: false })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await body.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`sesto-giro-scheda-lavoro-pro-${device}.png`) });
    await page.context().close();
  });

  test(`"Attiva i pagamenti online": l'acconto lo paga il cliente quando accetta (${device})`, async ({ browser }, testInfo) => {
    const pro = await createProfessional(prisma, `Attiva Idraulica ${device}`);
    const page = await pageAsClient(browser, pro.userId, size);
    await onlineOn(page);
    // Dati fiscali e identità a posto, pagamenti online non ancora attivati: il riquadro "Attiva" è aperto.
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
    await page.goto("/dashboard/fiscale/pagamenti");
    // 71: "prima ancora di iniziare il lavoro" si leggeva "lo incassi prima".
    const line = page.getByText("Il cliente paga l'acconto con la carta quando accetta il preventivo.", { exact: false }).first();
    await expect(line).toBeVisible();
    await expect(page.getByText("prima ancora di iniziare", { exact: false })).toHaveCount(0);
    // Subito sotto, quando li riceve lui.
    await expect(page.getByTestId("pagamento-online-pro").first()).toContainText("o 7 giorni dopo che l'hai segnato come terminato, se non segnala problemi.");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await line.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`sesto-giro-attiva-pagamenti-${device}.png`) });
    await page.context().close();
  });

  test(`lavoro annullato dal professionista: il link dell'email apre la chat con lui (${device})`, async ({ browser }, testInfo) => {
    // 69: l'email "Lavoro annullato" ha il pulsante "Scrivi a <nome> in chat", con questo indirizzo.
    const client = await createClient(prisma);
    const pro = await createProfessional(prisma, `Annulla Idraulica ${device}`);
    const { request, quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(3, "15:00"), description: `Scarico da sturare ${device}` });
    expect((await acceptQuote(client.id, quotes[0]!.id)).status).toBe(201);
    await prisma.booking.updateMany({ where: { quoteId: quotes[0]!.id }, data: { status: "CANCELED", canceledBy: "PROFESSIONAL", canceledAt: new Date() } });
    const page = await pageAsClient(browser, client.id, size);
    await page.goto(`/le-mie-richieste?tab=richieste&open=${request.id}&chat=${pro.id}`);
    await expect(page.getByRole("textbox", { name: "Scrivi un messaggio" })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath(`sesto-giro-chat-dopo-annullamento-${device}.png`), animations: "disabled" });
    await page.context().close();
  });

  test(`i 7 giorni per segnalare, con le stesse parole dappertutto (${device})`, async ({ browser }, testInfo) => {
    // 73, finestra "Segnala un problema" di un lavoro di ieri.
    const client = await createClient(prisma);
    const pro = await createProfessional(prisma, `Sette Idraulica ${device}`);
    const { request, quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(-1, "09:00"), end: wallDay(-1, "11:00"), description: `Rubinetto che perde ${device}` });
    expect((await acceptQuote(client.id, quotes[0]!.id)).status).toBe(201);
    const page = await pageAsClient(browser, client.id, size);
    await onlineOn(page);
    await page.goto(`/le-mie-richieste?tab=lavori&open=${request.id}`);
    await page.getByRole("button", { name: "C'è un problema" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Segnala un problema" });
    await expect(dialog.getByText("Entro 7 giorni dopo che il professionista l'ha segnato come terminato, finché non confermi anche tu che è terminato.", { exact: false })).toBeVisible();
    await expect(dialog).not.toContainText("dalla fine del lavoro");
    await page.screenshot({ path: testInfo.outputPath(`sesto-giro-segnala-${device}.png`), animations: "disabled" });
    await page.keyboard.press("Escape");

    // "Problemi e rimborsi": le due sezioni sotto la spiegazione del pagamento online.
    await page.goto("/problemi-e-rimborsi#lavoro-fatto-male");
    const bad = page.locator("#lavoro-fatto-male");
    await expect(bad).toContainText(`Hai 7 ${SEVEN} per segnalarlo, con almeno una foto, finché non confermi anche tu che è terminato`);
    await expect(page.locator("#dopo-i-7-giorni")).toContainText(`I soldi pagati online passano al professionista 7 giorni dopo che ha segnato il lavoro come terminato, o prima se confermi che è terminato`);
    await expect(page.locator("main")).not.toContainText("giorni dalla fine del lavoro");
    await expect(page.locator("main")).not.toContainText("giorni dopo il lavoro,");
    await bad.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`sesto-giro-lavoro-non-va-bene-${device}.png`) });

    // Domande frequenti: le due risposte del cliente.
    await page.goto("/faq");
    await expect(page.locator("main")).toContainText(`Hai 7 ${SEVEN} per segnalarlo, con una foto, finché non confermi anche tu che è terminato.`);
    await expect(page.locator("main")).toContainText("Online i soldi restano fermi finché non confermi che il lavoro è terminato, o fino a 7 giorni dopo che il professionista l'ha segnato come terminato");
    await expect(page.locator("main")).not.toContainText("giorni dalla fine del lavoro");

    // Termini, punto 6: stesso punto di partenza, e la data nuova.
    await page.goto("/termini");
    await expect(page.locator("main")).toContainText("entro 7 giorni da quando il professionista lo ha segnato come terminato, o dalla fine dell'appuntamento se viene dopo, con almeno una foto");
    await expect(page.locator("main")).not.toContainText("entro 7 giorni dalla sua conclusione");
    await expect(page.locator("main")).toContainText("22 dicembre 2026");
    await page.context().close();
  });
}
