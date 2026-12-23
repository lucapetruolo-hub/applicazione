import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { TERMS_CHANGES, formatTermsDate } from "@professionisti/shared";
import { COMPUTER, PHONE, acceptQuote, createClient, createProfessional, createRequestWithQuotes, pageAsClient, wallDay } from "../fixtures/preventivi";

/**
 * Scritte dei pagamenti, decimo giro (scelte 99-104 di Luca del 22/12/2026,
 * docs/changelog/2026-12-22-scritte-pagamenti-decimo-giro.md). Qui: pagina e
 * Termini chiamano il pulsante con il suo nome e dicono le 48 ore; con il
 * saldo da pagare la barra dice "In attesa del saldo" e "Ti servirà di
 * nuovo?" aspetta; la campanella della visita saltata dice che l'acconto
 * torna. Le email sono provate in email-pagamenti-chiare.test.ts.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: telefono e computer si provano qui dentro.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

test("Problemi e rimborsi e Termini: il nome del pulsante, \"ti scrive il nostro team\" e le 48 ore", async ({ browser }, testInfo) => {
  for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, ...size });
    const page = await context.newPage();
    await page.goto("/problemi-e-rimborsi#pagamento-online");
    const main = page.locator("main");
    // 100: dove il pulsante è in vista sulla scheda, la pagina lo chiama con il suo nome.
    await expect(main).toContainText('entro le 48 ore scegli "C\'è un problema" e non prendiamo nulla finché la segnalazione è aperta.');
    await expect(main).toContainText('Se non lo sei, scegli "C\'è un problema".');
    await expect(main).toContainText('Apri la scheda del lavoro, in Le mie richieste, e scegli "C\'è un problema".');
    await expect(main).toContainText('apri la scheda del lavoro e scegli "C\'è un problema".');
    // Dopo la conferma resta solo la voce del menu, che si chiama ancora così: la pagina dice dov'è.
    await expect(main).toContainText('Per 2 anni, da "Segnala un problema", nel menu della scheda del lavoro');
    expect(await main.getByText('"Segnala un problema"', { exact: false }).count()).toBe(1);
    // 103: "ti contatta" era letto come un recupero crediti.
    const team = page.getByText("te lo ricordiamo per email e ti scrive il nostro team.", { exact: false }).first();
    await expect(team).toBeVisible();
    await expect(main).not.toContainText("ti contatta il nostro team");
    await team.scrollIntoViewIfNeeded();
    expect(await noSideScroll(page)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`decimo-giro-problemi-e-rimborsi-${device}.png`), animations: "disabled" });

    // 104: le 48 ore sopra il prezzo più basso, che il sito faceva già e i Termini non dicevano.
    await page.goto("/termini#pagamenti");
    const terms = page.locator("#pagamenti");
    await expect(terms).toContainText(
      "il saldo viene addebitato in automatico sulla carta usata per l'acconto: subito se l'importo finale non supera il prezzo più basso del preventivo, altrimenti non prima di 48 ore da quando l'importo finale è comunicato al cliente, che in quel tempo può segnalare un problema e fermare l'addebito; sopra il massimo, o se l'addebito non riesce, il cliente lo paga con il link che riceve.",
    );
    await expect(page.locator("main")).toContainText(`Ultimo aggiornamento: ${formatTermsDate(TERMS_CHANGES.at(-1)!.version)}`);
    // Il punto 5 è un paragrafo lungo: la foto parte dalla frase, non dall'inizio del paragrafo.
    await page.evaluate((words) => {
      const walker = document.createTreeWalker(document.querySelector("#pagamenti")!, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const at = node.textContent?.indexOf(words) ?? -1;
        if (at < 0) continue;
        const range = document.createRange();
        range.setStart(node, at);
        range.setEnd(node, at + words.length);
        window.scrollBy(0, range.getBoundingClientRect().top - window.innerHeight / 3);
        return;
      }
    }, "se l'importo finale non supera il massimo del preventivo, il saldo viene addebitato");
    expect(await noSideScroll(page)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`decimo-giro-termini-${device}.png`), animations: "disabled" });
    await context.close();
  }
});

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`saldo da pagare: la barra dice "In attesa del saldo" e "Ti servirà di nuovo?" aspetta (${device})`, async ({ browser }, testInfo) => {
    const client = await createClient(prisma);
    const pro = await createProfessional(prisma, `Rossi Impianti ${device}`);
    const { request, quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(4, "10:00"), end: wallDay(4, "12:00"), description: `Scaldabagno da sostituire ${device}` });
    expect((await acceptQuote(client.id, quotes[0]!.id)).status).toBe(201);
    const booking = await prisma.booking.findFirstOrThrow({ where: { quoteId: quotes[0]!.id } });
    const items = await prisma.quoteItem.findMany({ where: { quoteId: quotes[0]!.id } });
    const max = items.reduce((sum, item) => sum + (item.priceMaxEurCents ?? item.priceMinEurCents ?? 0), 0);
    // Lavoro finito ieri sopra il massimo, acconto pagato con la carta, segnalazione respinta: il saldo lo paga il cliente.
    const final = max + 4000;
    const yesterday = new Date(Date.now() - 26 * 60 * 60 * 1000);
    await prisma.booking.update({
      where: { id: booking.id },
      data: { scheduledAt: yesterday, scheduledEndAt: new Date(yesterday.getTime() + 2 * 60 * 60 * 1000), status: "COMPLETED", professionalCompletedAt: new Date(), finalAmountEurCents: final },
    });
    await prisma.jobPayment.update({
      where: { bookingId: booking.id },
      data: { paymentMethod: "MANOVIA", paidEurCents: 3000, depositEurCents: 3000, grossAmountEurCents: final, onlineStage: "AWAITING_BALANCE", status: "CONFIRMED", savedPaymentMethodId: "pm_prova", balanceAutoChargeAt: null, releaseDueAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000) },
    });
    await prisma.jobIssue.create({ data: { bookingId: booking.id, type: "BAD_WORK", description: "Il prezzo è più alto del preventivo.", status: "REJECTED", resolvedAt: new Date(), resolutionNote: "Le voci in più erano state concordate in chat." } });

    const page = await pageAsClient(browser, client.id, size);
    await page.goto(`/le-mie-richieste?open=${request.id}`);
    const main = page.locator("main");
    const pay = page.getByRole("button", { name: /Paga il saldo/ }).first();
    await expect(pay).toBeVisible();
    // 101: non c'è nulla da confermare, c'è da pagare; e "Pagato" accanto a "Saldo da pagare" confondeva.
    await expect(main.getByText("In attesa del saldo", { exact: true })).toBeVisible();
    // "Acconto pagato" è anche la riga del conto qui sotto: le stesse parole.
    await expect(main.getByText("Acconto pagato", { exact: true }).first()).toBeVisible();
    expect(await main.getByText("Pagato", { exact: true }).count()).toBe(0);
    await expect(main.getByText("In attesa della tua conferma", { exact: true })).toHaveCount(0);
    // 102: con un conto aperto la domanda "Ti servirà di nuovo?" aspetta.
    await expect(page.getByRole("group", { name: "Ti servirà di nuovo?" })).toHaveCount(0);
    // La barra a metà schermo: in alto resta sotto la testata fissa.
    await main.getByText("In attesa del saldo", { exact: true }).evaluate((element) => element.scrollIntoView({ block: "center" }));
    expect(await noSideScroll(page)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`decimo-giro-scheda-saldo-${device}.png`), animations: "disabled" });

    // Pagato il saldo tornano la barra di sempre e la domanda.
    await prisma.jobPayment.update({ where: { bookingId: booking.id }, data: { paidEurCents: final, onlineStage: "PAID" } });
    await page.reload();
    await expect(main.getByText("In attesa della tua conferma", { exact: true })).toBeVisible();
    await expect(main.getByText("In attesa del saldo", { exact: true })).toHaveCount(0);
    await expect(page.getByRole("group", { name: "Ti servirà di nuovo?" })).toBeVisible();
    await page.context().close();
  });

  test(`visita saltata con l'acconto pagato: la campanella dice che l'acconto torna (${device})`, async ({ browser }, testInfo) => {
    const client = await createClient(prisma);
    const pro = await createProfessional(prisma, `Verde Giardini ${device}`);
    const { request, quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(4, "10:00"), end: wallDay(4, "12:00"), description: `Taglio della siepe ${device}` });
    expect((await acceptQuote(client.id, quotes[0]!.id)).status).toBe(201);
    const booking = await prisma.booking.findFirstOrThrow({ where: { quoteId: quotes[0]!.id } });
    for (const refund of [3000, 0]) {
      // `who` lo aggiunge il server alle notifiche vere: qui lo scriviamo noi.
      await prisma.notification.create({
        data: {
          userId: client.id,
          channel: "PUSH",
          type: "BOOKING_CANCELED_BY_PROFESSIONAL",
          payload: { bookingId: booking.id, guidedRequestId: request.id, who: "Verde Giardini", recurringSkip: true, scheduledAt: booking.scheduledAt.toISOString(), ...(refund > 0 ? { onlineRefundEurCents: refund } : {}) },
          sentAt: new Date(Date.now() - (refund > 0 ? 0 : 60_000)),
        },
      });
    }
    const page = await pageAsClient(browser, client.id, size);
    await page.goto("/professionisti-salvati");
    await page.getByRole("button", { name: /^Notifiche/ }).first().click();
    const panel = page.getByRole("dialog", { name: "Notifiche" });
    // 99: l'acconto torna, e prima non lo diceva nessuno.
    await expect(panel).toContainText(/salta una visita.*: le altre restano in programma\. L'acconto di (€\s?30|30\s?€) ti torna sulla carta\. Per le prossime visite non serve un altro acconto\./);
    // Senza un acconto pagato online la riga non c'è: una sola delle due notifiche parla dell'acconto.
    expect(await panel.getByText("ti torna sulla carta", { exact: false }).count()).toBe(1);
    expect(await panel.getByText("le altre restano in programma", { exact: false }).count()).toBe(2);
    expect(await noSideScroll(page)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`decimo-giro-campanella-${device}.png`), animations: "disabled" });
    await page.context().close();
  });
}
