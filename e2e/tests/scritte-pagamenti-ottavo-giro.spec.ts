import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { COMPUTER, PHONE, acceptQuote, createClient, createProfessional, createRequestWithQuotes, pageAsClient, wallDay } from "../fixtures/preventivi";

/**
 * Scritte dei pagamenti, ottavo giro (scelte 84-91 di Luca del 22/12/2026,
 * docs/changelog/2026-12-22-scritte-pagamenti-ottavo-giro.md). Qui: "Problemi
 * e rimborsi" spiega le 48 ore con un esempio in euro, dice "Il sito a te non
 * costa nulla" e chi decide se c'è una segnalazione; campanella, scheda del
 * lavoro e Domande frequenti dicono "lavoro annullato" come il pulsante
 * "Annulla il lavoro"; "prezzo più basso" e "segna il lavoro come terminato"
 * anche in Domande frequenti e in Documenti. Le email sono provate in
 * email-pagamenti-chiare.test.ts, i modelli WhatsApp in
 * meta-whatsapp.provider.test.ts, le frasi dell'acconto in
 * onlinePaymentHow.test.ts e prima-di-accettare.spec.ts.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: telefono e computer si provano qui dentro.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

async function openBell(page: Page) {
  await page.getByRole("button", { name: /^Notifiche/ }).first().click();
  const panel = page.getByRole("dialog", { name: "Notifiche" });
  await expect(panel).toBeVisible();
  return panel;
}

test("Problemi e rimborsi: le 48 ore con un esempio in euro, cosa costa il sito e chi decide", async ({ browser }, testInfo) => {
  for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
    const context = await browser.newContext(size);
    const page = await context.newPage();
    await page.goto("/problemi-e-rimborsi#pagamento-online");
    const main = page.locator("main");
    // 84: "sopra il minimo del preventivo" non si capiva: ora un esempio con le cifre.
    const example = page.getByText("Un esempio, con un preventivo da 120 a 160 €: se il prezzo finale è 120 €, prendiamo subito il resto; se è più alto, per esempio 150 €, prima ti scriviamo il prezzo e aspettiamo 48 ore.", { exact: false }).first();
    await expect(example).toBeVisible();
    await expect(main).toContainText('se non ti va bene, entro le 48 ore scegli "Segnala un problema" e non prendiamo nulla finché la segnalazione è aperta.');
    await expect(main).not.toContainText(/sopra il minimo|prezzo minimo/);
    // 85: accanto a "paghi con la carta sul sito", "Al sito non paghi nulla" sembrava una contraddizione.
    await expect(main).toContainText("Il sito a te non costa nulla.");
    await expect(main).not.toContainText("Al sito non paghi nulla");
    // 88: chi decide, non "finché non si chiarisce".
    await expect(main).toContainText("i soldi già pagati restano fermi: il professionista non li riceve finché non trovate un accordo o non decide il nostro team, dopo aver sentito entrambi.");
    await expect(main).not.toContainText("non si chiarisce");
    // 91: una parola sola, quella del pulsante "Annulla il lavoro".
    await expect(main).toContainText("Un lavoro annullato si riapre solo se siete d'accordo entrambi.");
    await expect(main).not.toContainText(/appuntamento annullato|annullare l'appuntamento/);
    expect(await noSideScroll(page)).toBe(true);
    await example.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`ottavo-giro-problemi-e-rimborsi-${device}.png`) });
    await page.locator("#pagamento-online").screenshot({ path: testInfo.outputPath(`ottavo-giro-come-funziona-intero-${device}.png`) });
    await context.close();
  }
});

test("Domande frequenti: \"annullare un lavoro\", mai \"prezzo minimo\"", async ({ browser }, testInfo) => {
  // Senza accesso: chi è entrato come professionista vede le domande dei professionisti.
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, ...PHONE });
  const page = await context.newPage();
  await page.goto("/faq");
  const main = page.locator("main");
  // 89 e 91.
  await expect(main).toContainText("Posso annullare un lavoro?");
  // La domanda sull'acconto compare solo con i pagamenti online accesi: le sue parole sono provate in faq.test.ts.
  await expect(main).not.toContainText(/prezzo minimo|annullare un appuntamento/);
  // L'elenco si ridisegna quando la pagina diventa interattiva: si aspetta che sia fermo.
  await page.waitForLoadState("networkidle");
  const question = page.getByText("Posso annullare un lavoro?", { exact: true }).first();
  await expect(question).toBeVisible();
  await question.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("ottavo-giro-domande-frequenti-telefono.png") });
  await context.close();
});

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`campanella e scheda: "lavoro annullato", mai "appuntamento annullato" (${device})`, async ({ browser }, testInfo) => {
    const client = await createClient(prisma);
    const pro = await createProfessional(prisma, `Verdi Idraulica ${device}`);
    const { request, quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(4, "11:00"), description: `Rubinetto che perde ${device}` });
    expect((await acceptQuote(client.id, quotes[0]!.id)).status).toBe(201);
    const booking = await prisma.booking.findFirstOrThrow({ where: { quoteId: quotes[0]!.id } });
    // Annullato dal professionista, che ora chiede di riaprirlo.
    await prisma.booking.update({ where: { id: booking.id }, data: { status: "CANCELED", canceledBy: "PROFESSIONAL", canceledAt: new Date(), reopenRequestedAt: new Date(), reopenRequestedBy: "PROFESSIONAL" } });
    const base = { guidedRequestId: request.id, bookingId: booking.id };
    for (const [userId, type, payload] of [
      [client.id, "BOOKING_CANCELED_BY_PROFESSIONAL", { ...base, onlineRefundEurCents: 2400 }],
      [client.id, "BOOKING_REOPEN_REQUESTED", { ...base, audience: "CLIENT" }],
      [client.id, "BOOKING_REOPEN_DECLINED", { ...base, audience: "CLIENT" }],
      [pro.userId, "BOOKING_CANCELED_BY_CLIENT", base],
    ] as const) {
      await prisma.notification.create({ data: { userId, channel: "PUSH", type, payload, sentAt: new Date() } });
    }

    const page = await pageAsClient(browser, client.id, size);
    await page.goto("/professionisti-salvati");
    const panel = await openBell(page);
    await expect(panel).toContainText(/ha annullato il lavoro.*l'acconto di 24\s€ ti torna per intero sulla carta/);
    await expect(panel).toContainText("Ti hanno chiesto di riaprire un lavoro annullato: accetta o rifiuta dalla scheda.");
    await expect(panel).toContainText("La tua richiesta di riaprire il lavoro non è stata accettata.");
    await expect(panel).not.toContainText(/appuntamento/i);
    expect(await noSideScroll(page)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`ottavo-giro-campanella-cliente-${device}.png`), animations: "disabled" });

    // La scheda del lavoro usa la stessa parola.
    await page.goto(`/le-mie-richieste?open=${request.id}`);
    const ask = page.getByText(`Verdi Idraulica ${device} chiede di riaprire il lavoro annullato. Se accetti torna valido.`, { exact: false }).last();
    await expect(ask).toBeVisible();
    await ask.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`ottavo-giro-scheda-riaprire-${device}.png`), animations: "disabled" });
    await page.context().close();

    const proPage = await pageAsClient(browser, pro.userId, size);
    await proPage.goto("/dashboard");
    const proPanel = await openBell(proPage);
    await expect(proPanel).toContainText("ha annullato il lavoro");
    await expect(proPanel).not.toContainText(/annullato l'appuntamento/);
    await proPage.context().close();
  });
}

test("Documenti: il pulsante \"Lavoro terminato\", non \"chiudi il lavoro\"", async ({ browser }, testInfo) => {
  const pro = await createProfessional(prisma, "Gialli Idraulica");
  const page = await pageAsClient(browser, pro.userId, PHONE);
  // Una ricevuta senza importo (lavoro non ancora segnato come terminato): la riga la dà il server, qui basta il testo.
  await page.route("**/documents", async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    await route.fulfill({
      response,
      json: {
        ...json,
        clientDocuments: [
          { bookingId: "bk-prova", kind: "RECEIPT", label: "Ricevuta 3/2026", year: 2026, customerName: "Giulia Bianchi", jobLabel: "Idraulico a Milano", totalEurCents: null, pdfDownloadedAt: null, pdfTotalEurCents: null, amountChanged: false },
        ],
      },
    });
  });
  await page.goto("/dashboard/documenti");
  // 90: dove andare e il nome del pulsante, "Lavoro terminato".
  const row = page.getByText('Senza importo: apri il lavoro da Richieste, tocca "Lavoro terminato" e scrivi il prezzo finale', { exact: true });
  await expect(row).toBeVisible();
  await expect(page.locator("main")).not.toContainText("chiudi il lavoro");
  expect(await noSideScroll(page)).toBe(true);
  await row.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("ottavo-giro-documenti-telefono.png"), animations: "disabled" });
  await page.context().close();
});
