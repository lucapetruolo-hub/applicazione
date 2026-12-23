import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { TERMS_CHANGES, formatTermsDate } from "@professionisti/shared";
import { COMPUTER, PHONE, acceptQuote, createClient, createProfessional, createRequestWithQuotes, pageAsClient, wallDay } from "../fixtures/preventivi";

/**
 * Scritte dei pagamenti, nono giro (scelte 92, 93, 94, 96 e 98 di Luca del
 * 22/12/2026, docs/changelog/2026-12-22-scritte-pagamenti-nono-giro.md). Qui:
 * dopo una segnalazione chiusa, con il prezzo sopra il massimo, campanella e
 * scheda dicono che il resto rimane da pagare e non promettono un addebito;
 * "Problemi e rimborsi" dice a chi non arrivano i soldi fermi; i Termini
 * usano "prezzo più basso" e "segna il lavoro come terminato". La regola del
 * saldo è provata in online-money.service.test.ts e completion.test.ts, le
 * email in email-pagamenti-chiare.test.ts, il modello WhatsApp della visita
 * saltata in whatsapp.service.test.ts e meta-whatsapp.provider.test.ts.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: telefono e computer si provano qui dentro.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

test("Problemi e rimborsi e Termini: a chi non arrivano i soldi fermi, e le parole dei pulsanti", async ({ browser }, testInfo) => {
  for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, ...size });
    const page = await context.newPage();
    // 94: "restano fermi" da solo non diceva a chi non arrivano.
    await page.goto("/problemi-e-rimborsi#pagamento-online");
    const main = page.locator("main");
    const held = page.getByText("Restano fermi: il professionista non li riceve finché non trovate un accordo o non decide il nostro team, dopo aver sentito entrambi.", { exact: false }).first();
    await expect(held).toBeVisible();
    await held.scrollIntoViewIfNeeded();
    expect(await noSideScroll(page)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`nono-giro-problemi-e-rimborsi-${device}.png`), animations: "disabled" });

    // 98: i Termini con le parole delle altre pagine. La regola è la stessa.
    await page.goto("/termini#pagamenti");
    await expect(page.locator("main")).toContainText(`Ultimo aggiornamento: ${formatTermsDate(TERMS_CHANGES.at(-1)!.version)}`);
    // Solo il punto 5: l'elenco "cosa è cambiato" cita apposta le parole di prima.
    const terms = page.locator("#pagamenti");
    await expect(terms).toContainText("la percentuale dell'acconto online, calcolata sul prezzo più basso del preventivo");
    await expect(terms).toContainText("al massimo l'80% del prezzo più basso del preventivo, come acconto");
    await expect(terms).toContainText("quando il professionista segna il lavoro come terminato e scrive l'importo finale si paga il saldo");
    await expect(terms).not.toContainText(/prezzo minimo|chiude il lavoro|chiudere il lavoro/);
    // 92 anche nei Termini: dopo una segnalazione chiusa il saldo sopra il massimo non si addebita da solo.
    await expect(page.locator("main")).toContainText("se resta da pagare, 24 ore dopo la chiusura della segnalazione si addebita alle condizioni del punto 5 (importo finale entro il massimo del preventivo), altrimenti lo paga il cliente.");
    const sentence = page.getByText("segna il lavoro come terminato e scrive l'importo finale", { exact: false }).first();
    await sentence.scrollIntoViewIfNeeded();
    expect(await noSideScroll(page)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`nono-giro-termini-${device}.png`), animations: "disabled" });
    await main.page().context().close();
  }
});

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`segnalazione chiusa con il prezzo sopra il massimo: il resto rimane da pagare, nessun addebito promesso (${device})`, async ({ browser }, testInfo) => {
    const client = await createClient(prisma);
    const pro = await createProfessional(prisma, `Bianchi Impianti ${device}`);
    const { request, quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(4, "10:00"), end: wallDay(4, "12:00"), description: `Scaldabagno da sostituire ${device}` });
    expect((await acceptQuote(client.id, quotes[0]!.id)).status).toBe(201);
    const booking = await prisma.booking.findFirstOrThrow({ where: { quoteId: quotes[0]!.id } });
    const items = await prisma.quoteItem.findMany({ where: { quoteId: quotes[0]!.id } });
    const max = items.reduce((sum, item) => sum + (item.priceMaxEurCents ?? item.priceMinEurCents ?? 0), 0);
    // Lavoro finito ieri con un prezzo sopra il massimo, acconto pagato con la carta, segnalazione respinta.
    const final = max + 4000;
    const yesterday = new Date(Date.now() - 26 * 60 * 60 * 1000);
    await prisma.booking.update({
      where: { id: booking.id },
      data: { scheduledAt: yesterday, scheduledEndAt: new Date(yesterday.getTime() + 2 * 60 * 60 * 1000), status: "COMPLETED", professionalCompletedAt: new Date(), finalAmountEurCents: final },
    });
    await prisma.jobPayment.update({
      where: { bookingId: booking.id },
      data: { paymentMethod: "MANOVIA", paidEurCents: 3000, depositEurCents: 3000, grossAmountEurCents: final, onlineStage: "AWAITING_BALANCE", status: "CONFIRMED", savedPaymentMethodId: "pm_prova", balanceAutoChargeAt: null, releaseDueAt: new Date(Date.now() + 26 * 60 * 60 * 1000) },
    });
    await prisma.jobIssue.create({ data: { bookingId: booking.id, type: "BAD_WORK", description: "Il prezzo è più alto del preventivo.", status: "REJECTED", resolvedAt: new Date(), resolutionNote: "Le voci in più erano state concordate in chat." } });
    await prisma.notification.create({
      data: {
        userId: client.id,
        channel: "PUSH",
        type: "JOB_BALANCE_DUE",
        payload: { bookingId: booking.id, guidedRequestId: request.id, audience: "CLIENT", amountEurCents: final - 3000, finalAmountEurCents: final, paidEurCents: 3000, afterIssue: true, issueOutcome: "REJECTED", aboveQuote: true },
        sentAt: new Date(),
      },
    });

    const page = await pageAsClient(browser, client.id, size);
    await page.goto("/professionisti-salvati");
    await page.getByRole("button", { name: /^Notifiche/ }).first().click();
    const panel = page.getByRole("dialog", { name: "Notifiche" });
    // Com'è finita la segnalazione, come nell'email: "è chiusa" da solo non lo diceva.
    await expect(panel).toContainText(/La tua segnalazione non è stata accolta.*: il resto rimane da pagare\. Non lo prendiamo da soli dalla tua carta: pagalo dalla scheda del lavoro\./);
    // Mai la promessa di un addebito, e mai "controlla il conto" come se la segnalazione non ci fosse stata.
    await expect(panel).not.toContainText(/domani prendiamo|controlla il conto/);
    expect(await noSideScroll(page)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`nono-giro-campanella-${device}.png`), animations: "disabled" });

    // La scheda: il saldo si paga con il pulsante, nessuna data di addebito.
    await page.goto(`/le-mie-richieste?open=${request.id}`);
    const pay = page.getByRole("button", { name: /Paga il saldo/ }).first();
    await expect(pay).toBeVisible();
    await expect(page.locator("main")).not.toContainText(/lo prendiamo dalla (stessa )?carta (domani|il|lunedì|martedì|mercoledì|giovedì|venerdì|sabato|domenica)/);
    await pay.scrollIntoViewIfNeeded();
    expect(await noSideScroll(page)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`nono-giro-scheda-saldo-${device}.png`), animations: "disabled" });
    await page.context().close();
  });
}
