import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { COMPUTER, PHONE, acceptQuote, createClient, createProfessional, createRequestWithQuotes, pageAsClient, wallDay } from "../fixtures/preventivi";

/**
 * Scritte dei pagamenti, settimo giro (scelte 74-83 di Luca del 22/12/2026 e
 * "anche per le notifiche nel sito e su WhatsApp",
 * docs/changelog/2026-12-22-scritte-pagamenti-settimo-giro.md). Qui: la scheda
 * del lavoro del professionista dice "Acconto pagato dal cliente", la
 * campanella usa le stesse parole di pagine ed email, le pagine per i
 * professionisti dicono "del prezzo più basso" e "costi della carta e del
 * bonifico compresi". Le email sono provate in email-pagamenti-chiare.test.ts,
 * WhatsApp in whatsapp.service.test.ts, le frasi del saldo che parte da solo
 * in pagamento-come-funziona.spec.ts e onlinePaymentHow.test.ts.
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
const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

async function openBell(page: Page) {
  await page.getByRole("button", { name: /^Notifiche/ }).first().click();
  const panel = page.getByRole("dialog", { name: "Notifiche" });
  await expect(panel).toBeVisible();
  return panel;
}

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`scheda del lavoro del professionista: "Acconto pagato dal cliente" (${device})`, async ({ browser }, testInfo) => {
    const client = await createClient(prisma);
    const pro = await createProfessional(prisma, `Bianchi Idraulica ${device}`);
    const { request, quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(4, "11:00"), description: `Sifone da cambiare ${device}` });
    expect((await acceptQuote(client.id, quotes[0]!.id)).status).toBe(201);
    await prisma.jobPayment.updateMany({
      where: { booking: { quoteId: quotes[0]!.id } },
      data: { paymentMethod: "MANOVIA", onlineStage: "DEPOSIT_PAID", depositEurCents: 2400, depositPaidAt: new Date(), paidEurCents: 2400 },
    });
    const page = await pageAsClient(browser, pro.userId, size);
    await onlineOn(page);
    await page.goto(`/dashboard/richieste?open=${request.id}`);
    // 74: "Acconto ricevuto" si leggeva "già incassato", ma i soldi si sbloccano dopo.
    const title = page.getByText("Acconto pagato dal cliente", { exact: true }).last();
    await expect(title).toBeVisible();
    await expect(page.getByText("Acconto ricevuto", { exact: false })).toHaveCount(0);
    // 82: niente "addebito" nella scheda.
    await expect(page.locator("main")).not.toContainText(/addebit/i);
    expect(await noSideScroll(page)).toBe(true);
    await title.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`settimo-giro-scheda-lavoro-pro-${device}.png`) });
    await page.context().close();
  });

  test(`campanella del professionista: quando si sbloccano i soldi e quando arriva il bonifico (${device})`, async ({ browser }, testInfo) => {
    const client = await createClient(prisma);
    const pro = await createProfessional(prisma, `Verdi Idraulica ${device}`);
    const { request, quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(4, "11:00"), description: `Lavandino che perde ${device}` });
    expect((await acceptQuote(client.id, quotes[0]!.id)).status).toBe(201);
    const booking = await prisma.booking.findFirstOrThrow({ where: { quoteId: quotes[0]!.id } });
    const base = { guidedRequestId: request.id, bookingId: booking.id };
    for (const [type, payload] of [
      ["JOB_DEPOSIT_PAID", { ...base, amountEurCents: 2400 }],
      ["JOB_PAYOUT_SENT", base],
    ] as const) {
      await prisma.notification.create({ data: { userId: pro.userId, channel: "PUSH", type, payload, sentAt: new Date() } });
    }
    const page = await pageAsClient(browser, pro.userId, size);
    await page.goto("/dashboard/richieste");
    const panel = await openBell(page);
    // Prima "riceverai l'accredito alla sua conferma o entro 7 giorni": non diceva da quando.
    await expect(panel).toContainText("Il cliente ha pagato l'acconto online. Si sblocca quando conferma che il lavoro è terminato, o 7 giorni dopo che l'hai segnato come terminato, se non segnala problemi.");
    // Prima "il bonifico è in arrivo": ora i giorni, come nell'email.
    await expect(panel).toContainText("Pagamento sbloccato: il bonifico arriva sulla tua banca in 1-4 giorni lavorativi.");
    expect(await noSideScroll(page)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`settimo-giro-campanella-pro-${device}.png`), animations: "disabled" });
    await page.context().close();
  });

  test(`campanella del cliente: conto finale, saldo pagato, annullamento e rimborso (${device})`, async ({ browser }, testInfo) => {
    const client = await createClient(prisma);
    const pro = await createProfessional(prisma, `Neri Idraulica ${device}`);
    const { request, quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(4, "11:00"), description: `Scarico lento ${device}` });
    expect((await acceptQuote(client.id, quotes[0]!.id)).status).toBe(201);
    const booking = await prisma.booking.findFirstOrThrow({ where: { quoteId: quotes[0]!.id } });
    const base = { guidedRequestId: request.id, bookingId: booking.id };
    for (const [type, payload] of [
      ["JOB_BALANCE_DUE", { ...base, amountEurCents: 12600, aboveQuote: true }],
      ["JOB_BALANCE_DUE", { ...base, amountEurCents: 5000 }],
      ["JOB_BALANCE_AUTO_CHARGED", { ...base, amountEurCents: 5000 }],
      ["BOOKING_CANCELED_BY_PROFESSIONAL", { ...base, onlineRefundEurCents: 2400 }],
      ["JOB_REFUND_COMPLETED", { ...base, amountEurCents: 2400 }],
    ] as const) {
      await prisma.notification.create({ data: { userId: client.id, channel: "PUSH", type, payload, sentAt: new Date() } });
    }
    const page = await pageAsClient(browser, client.id, size);
    await page.goto("/professionisti-salvati");
    const panel = await openBell(page);
    // 75: sopra il preventivo non è un ordine di pagare.
    await expect(panel).toContainText("Il prezzo finale supera il preventivo che hai accettato");
    await expect(panel).toContainText("apri il lavoro e controlla il conto. Non prendiamo nulla da soli dalla tua carta.");
    // 77: "ha segnato il lavoro come terminato", mai "il lavoro è chiuso".
    await expect(panel).toContainText("Il professionista ha segnato il lavoro come terminato");
    await expect(panel).not.toContainText("Il lavoro è chiuso");
    // 82: mai "addebito".
    await expect(panel).toContainText(/abbiamo preso il saldo di 50\s€ dalla carta che hai usato per l'acconto/);
    await expect(panel).not.toContainText("hai pagato il saldo");
    await expect(panel).not.toContainText(/addebit/i);
    // Annullato dal professionista: i soldi prima di tutto.
    await expect(panel).toContainText(/l'acconto di 24\s€ ti torna per intero sulla carta/);
    // 83: i giorni di Stripe, non "pochi giorni".
    await expect(panel).toContainText("lo rivedi sulla carta di solito in 5-10 giorni lavorativi.");
    await expect(panel).not.toContainText("pochi giorni");
    expect(await noSideScroll(page)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`settimo-giro-campanella-cliente-${device}.png`), animations: "disabled" });
    await page.context().close();
  });

  test(`pagine per i professionisti: "del prezzo più basso" e una formula sola per i costi (${device})`, async ({ browser }, testInfo) => {
    const context = await browser.newContext(size);
    const page = await context.newPage();
    await onlineOn(page);
    await page.goto("/per-professionisti");
    // 80: "del minimo" era un'altra parola per la stessa cosa del modulo del preventivo.
    const basis = page.getByText("del prezzo più basso, se scrivi un prezzo da-a", { exact: false }).first();
    await expect(basis).toBeVisible();
    await expect(page.locator("main")).not.toContainText("del minimo");
    await basis.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`settimo-giro-per-professionisti-${device}.png`) });

    // 81: "costi della carta e del bonifico compresi", mai più "commissioni Stripe comprese".
    await page.goto("/per-professionisti/pagamenti");
    const cost = page.getByText("costi della carta e del bonifico compresi", { exact: false }).first();
    await expect(cost).toBeVisible();
    await expect(page.locator("main")).not.toContainText("commissioni Stripe comprese");
    // Stesse parole del modulo e delle altre pagine: "prezzo più basso", "segni il lavoro come terminato".
    await expect(page.locator("main")).toContainText("da 1 a 100% del prezzo più basso del preventivo");
    await expect(page.locator("main")).toContainText("Quando segni il lavoro come terminato indichi");
    await expect(page.locator("main")).not.toContainText(/lavoro chiuso|chiudi il lavoro|prezzo minimo/);
    expect(await noSideScroll(page)).toBe(true);
    await cost.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`settimo-giro-costi-${device}.png`) });
    await context.close();
  });
}

test("Problemi e rimborsi: il resto lo prendiamo dalla stessa carta, e cosa succede se il resto non si paga", async ({ browser }, testInfo) => {
  for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
    const context = await browser.newContext(size);
    const page = await context.newPage();
    await page.goto("/problemi-e-rimborsi#pagamento-online");
    const main = page.locator("main");
    // 82: parole di tutti i giorni al posto di "si addebita".
    await expect(main).toContainText("A lavoro finito il resto lo prendiamo dalla stessa carta");
    await expect(main).not.toContainText(/si paga da sol|pagamento parte/);
    await expect(main).toContainText("non prendiamo nulla da soli dalla tua carta");
    await expect(main).not.toContainText(/addebit/i);
    // 78: non finisce più su "il resto rimane da pagare": dice cosa succede dopo, come nei Termini.
    const rest = page.getByText("e il resto rimane da pagare: te lo ricordiamo per email e ti contatta il nostro team.", { exact: false }).first();
    await expect(rest).toBeVisible();
    await expect(main).toContainText("22 dicembre 2026");
    await rest.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`settimo-giro-problemi-e-rimborsi-${device}.png`) });
    await context.close();
  }
});
