import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { COMPUTER, PHONE, acceptQuote, createClient, createProfessional, createRequestWithQuotes, pageAsClient, wallDay } from "../fixtures/preventivi";

/**
 * Scritte dei pagamenti, giro "meno parole" (scelte 105-107 di Luca del
 * 22/12/2026, docs/changelog/2026-12-22-scritte-pagamenti-meno-parole.md).
 * Qui: nel riquadro del pagamento ogni riga in vista sta in 20 parole e dice
 * ancora quanto, entro quando e cosa succede se non fai nulla; il resto si
 * apre con la "i"; la pagina "Problemi e rimborsi" è a punti corti con un
 * titoletto. Le email sono provate in email-pagamenti-chiare.test.ts.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: telefono e computer si provano qui dentro.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

const RIGA_BREVE_MAX_PAROLE = 20;
const parole = (text: string) => (text.match(/[\p{L}\p{N}€%']+/gu) ?? []).length;
const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
/** Pagamento online acceso, come sul sito pubblicato (in locale manca la chiave di Stripe). */
const onlineOn = (page: Page) => page.route("**/health/features", (route) => route.fulfill({ json: { onlinePayments: true } }));

/** Le righe in vista del riquadro del pagamento: almeno una, tutte dentro il limite. */
async function righeBrevi(page: Page): Promise<string[]> {
  const righe = await page.locator("main [data-riga-breve]").evaluateAll((els) => els.map((el) => (el as HTMLElement).innerText.replace(/\u00a0/g, " ").trim()));
  expect(righe.length).toBeGreaterThan(0);
  for (const riga of righe) expect(parole(riga), riga).toBeLessThanOrEqual(RIGA_BREVE_MAX_PAROLE);
  return righe;
}

/** Apre la "i" del riquadro, controlla il testo e la richiude con Esc. */
async function apriLaI(page: Page, title: string, words: string[], moreHref: string) {
  const info = page.getByRole("button", { name: `Più informazioni: ${title.toLowerCase()}` }).last();
  await info.scrollIntoViewIfNeeded();
  // La "i" sta in fondo alla riga, attaccata all'ultima parola: mai da sola a capo.
  const alone = await info.evaluate((button) => {
    const row = button.closest("[data-riga-breve]")!;
    return button.getBoundingClientRect().left - row.getBoundingClientRect().left < 16;
  });
  expect(alone, 'la "i" è finita da sola a capo').toBe(false);
  await info.click();
  const tip = page.getByRole("dialog", { name: title });
  await expect(tip).toBeVisible();
  for (const text of words) await expect(tip).toContainText(text);
  await expect(tip.getByRole("link", { name: "Scopri di più" })).toHaveAttribute("href", moreHref);
  return tip;
}

/** Un lavoro accettato con l'acconto pagato con la carta. */
async function jobWithDeposit(device: string, proName: string, description: string) {
  const client = await createClient(prisma);
  const pro = await createProfessional(prisma, `${proName} ${device}`);
  const { request, quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(4, "10:00"), end: wallDay(4, "12:00"), description: `${description} ${device}` });
  expect((await acceptQuote(client.id, quotes[0]!.id)).status).toBe(201);
  const booking = await prisma.booking.findFirstOrThrow({ where: { quoteId: quotes[0]!.id } });
  const items = await prisma.quoteItem.findMany({ where: { quoteId: quotes[0]!.id } });
  const min = items.reduce((sum, item) => sum + (item.priceMinEurCents ?? 0), 0);
  await prisma.jobPayment.update({
    where: { bookingId: booking.id },
    data: { paymentMethod: "MANOVIA", onlineStage: "DEPOSIT_PAID", status: "CONFIRMED", depositEurCents: 3000, depositPaidAt: new Date(), paidEurCents: 3000, savedPaymentMethodId: "pm_prova" },
  });
  return { client, pro, request, booking, min };
}

/** Il professionista ha segnato il lavoro come terminato ieri, sopra il prezzo più basso: partono le 48 ore. */
async function finishedAboveMinimum(bookingId: string, min: number) {
  const final = min + 2000;
  const yesterday = new Date(Date.now() - 26 * 60 * 60 * 1000);
  await prisma.booking.update({
    where: { id: bookingId },
    data: { scheduledAt: yesterday, scheduledEndAt: new Date(yesterday.getTime() + 2 * 60 * 60 * 1000), status: "COMPLETED", professionalCompletedAt: new Date(), finalAmountEurCents: final },
  });
  // Come sul sito: il saldo parte alle 23 italiane (le 22 UTC d'inverno) del giorno scritto.
  const autoChargeAt = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
  autoChargeAt.setUTCHours(22, 0, 0, 0);
  await prisma.jobPayment.update({
    where: { bookingId },
    data: { grossAmountEurCents: final, onlineStage: "AWAITING_BALANCE", balanceAutoChargeAt: autoChargeAt, releaseDueAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) },
  });
  return final;
}

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`cliente: acconto pagato, una riga in vista e la regola dei 7 giorni nella "i" (${device})`, async ({ browser }, testInfo) => {
    const { client, request } = await jobWithDeposit(device, "Rossi Impianti", "Scaldabagno da sostituire");
    const page = await pageAsClient(browser, client.id, size);
    await page.goto(`/le-mie-richieste?open=${request.id}`);
    const main = page.locator("main");
    const row = main.getByText("Arriva al professionista quando confermi che il lavoro è terminato.", { exact: false }).first();
    await expect(row).toBeVisible();
    await righeBrevi(page);
    // La regola intera non è più in vista: sta dietro la "i", con le parole di tutto il sito.
    await expect(main.getByText("giorni dopo che ha segnato il lavoro come terminato", { exact: false })).toHaveCount(0);
    const tip = await apriLaI(page, "Acconto pagato", ["Se non confermi, i soldi passano al professionista 7 giorni dopo che ha segnato il lavoro come terminato, se non segnali problemi."], "/termini#pagamenti");
    expect(await noSideScroll(page)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`meno-parole-cliente-acconto-${device}.png`), animations: "disabled" });
    // Da tastiera: Esc chiude e il fuoco torna alla "i".
    await page.keyboard.press("Escape");
    await expect(tip).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Più informazioni: acconto pagato" }).last()).toBeFocused();
    await page.context().close();
  });

  test(`cliente: prezzo finale da controllare, in vista quanto, entro quando e cosa succede se non fai nulla (${device})`, async ({ browser }, testInfo) => {
    const { client, request, booking, min } = await jobWithDeposit(device, "Bianchi Idraulica", "Rubinetto che perde");
    const final = await finishedAboveMinimum(booking.id, min);
    const page = await pageAsClient(browser, client.id, size);
    await page.goto(`/le-mie-richieste?open=${request.id}`);
    const main = page.locator("main");
    await expect(main.getByText("Controlla il prezzo finale", { exact: true }).first()).toBeVisible();
    const righe = await righeBrevi(page);
    const due = new Intl.NumberFormat("it-IT", { minimumFractionDigits: 2 }).format((final - 3000) / 100);
    // Le tre cose che restano sempre in vista: quanto, entro quando, cosa succede se non fai nulla.
    const nothing = righe.find((riga) => riga.startsWith("Se va bene non devi fare nulla:"));
    expect(nothing, righe.join(" | ")).toBeTruthy();
    expect(nothing).toContain(`prendiamo ${due} € dalla carta dell'acconto.`);
    expect(nothing).toMatch(/: (lunedì|martedì|mercoledì|giovedì|venerdì|sabato|domenica) \d{1,2} \p{L}+ alle \d{1,2} prendiamo/u);
    // E cosa fare se non si è d'accordo, con il nome del pulsante della scheda.
    expect(righe.some((riga) => riga.startsWith('Se non sei d\'accordo, prima di allora tocca "C\'è un problema": non prendiamo nulla.'))).toBe(true);
    await expect(page.getByRole("button", { name: "C'è un problema" }).first()).toBeVisible();
    // Il perché dell'attesa non è più in vista: sta dietro la "i".
    await expect(main.getByText("ti lasciamo il tempo di controllarlo", { exact: false })).toHaveCount(0);
    await main.getByText("Controlla il prezzo finale", { exact: true }).first().evaluate((element) => element.scrollIntoView({ block: "center" }));
    expect(await noSideScroll(page)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`meno-parole-cliente-prezzo-finale-${device}.png`), animations: "disabled" });
    await apriLaI(
      page,
      "Controlla il prezzo finale",
      // "Sopra il prezzo più basso" si leggeva come un rimprovero, e mancava cosa succede dopo la segnalazione (prova alla cieca).
      ["Il prezzo finale è dentro il preventivo che hai accettato: prima di prendere il resto ti lasciamo il tempo di controllarlo.", "Se segnali un problema non prendiamo nulla finché la segnalazione è aperta: quando si chiude ti scriviamo com'è finita e cosa succede al resto."],
      "/termini#pagamenti",
    );
    await page.screenshot({ path: testInfo.outputPath(`meno-parole-cliente-prezzo-finale-i-${device}.png`), animations: "disabled" });
    await page.context().close();
  });

  test(`professionista: in attesa del saldo, una riga in vista e il perché nella "i" (${device})`, async ({ browser }, testInfo) => {
    const { pro, request, booking, min } = await jobWithDeposit(device, "Verdi Elettricista", "Presa da spostare");
    await finishedAboveMinimum(booking.id, min);
    const page = await pageAsClient(browser, pro.userId, size);
    await onlineOn(page);
    await page.goto(`/dashboard/richieste?open=${request.id}`);
    const main = page.locator("main");
    const row = main.getByText("Il cliente può controllare il prezzo fino a", { exact: false }).last();
    await expect(row).toBeVisible();
    await expect(row).toContainText("poi prendiamo il saldo dalla sua carta.");
    await righeBrevi(page);
    await expect(main.getByText("lasciamo al cliente il tempo di controllarlo", { exact: false })).toHaveCount(0);
    await row.evaluate((element) => element.scrollIntoView({ block: "center" }));
    await apriLaI(
      page,
      "In attesa del saldo",
      [
        "Il prezzo finale è dentro il preventivo accettato: prima di prendere il saldo lasciamo al cliente il tempo di controllarlo.",
        "quando si chiude scriviamo a tutti e due com'è finita.",
        "Dopo lo sblocco il bonifico arriva sulla tua banca in 1-4 giorni lavorativi.",
      ],
      "/per-professionisti/pagamenti",
    );
    expect(await noSideScroll(page)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`meno-parole-professionista-saldo-${device}.png`), animations: "disabled" });
    await page.context().close();
  });

  test(`Problemi e rimborsi: punti corti con un titoletto, stesse regole (${device})`, async ({ browser }, testInfo) => {
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, ...size });
    const page = await context.newPage();
    await page.goto("/problemi-e-rimborsi#pagamento-online");
    const section = page.locator("#pagamento-online");
    // I tre gruppi del pagamento online, ognuno con il suo titoletto.
    for (const title of ["Cosa succede ai soldi", "Il resto, a lavoro finito (esempio: preventivo da 120 a 160 €)", "Se qualcosa va storto", "I limiti"]) {
      await expect(section.getByText(title, { exact: true })).toBeVisible();
    }
    // I tre casi del prezzo finale staccati, con le cifre dell'esempio (li avevano chiesti i lettori della prova alla cieca).
    for (const label of ["Prezzo finale di 120 €, il più basso", "Prezzo finale di 150 €, sotto il massimo", "Prezzo finale di 200 €, sopra il massimo, o voci che nel preventivo non c'erano", "Se non paghi e non segnali nulla"]) {
      await expect(section.getByText(label, { exact: false }).first()).toBeVisible();
    }
    // Le regole sono le stesse di prima, con le stesse parole.
    await expect(section).toContainText("A lavoro finito il resto lo prendiamo dalla stessa carta");
    await expect(section).toContainText("Prima ti scriviamo il prezzo e aspettiamo 48 ore.");
    await expect(section).toContainText("Non prendiamo nulla da soli dalla tua carta");
    // Nessuna riga è più un muro: ognuna sta sotto le 60 parole, titoletto compreso.
    const longest = await section.locator("li > *").evaluateAll((rows) => Math.max(...rows.map((row) => ((row as HTMLElement).innerText.match(/[\p{L}\p{N}€%']+/gu) ?? []).length)));
    expect(longest).toBeLessThanOrEqual(60);
    // Le ancore usate da email e schede restano al loro posto.
    for (const id of ["pagamento-online", "cambiare-data", "lavoro-fatto-male", "se-non-sei-d-accordo", "dopo-i-7-giorni"]) await expect(page.locator(`#${id}`)).toHaveCount(1);
    for (const title of ["Come funziona", "Dopo la segnalazione", "Cosa puoi fare ancora"]) await expect(page.locator("main").getByText(title, { exact: true }).first()).toBeVisible();
    expect(await noSideScroll(page)).toBe(true);
    await section.getByText("Il resto, a lavoro finito (esempio: preventivo da 120 a 160 €)", { exact: true }).evaluate((element) => element.scrollIntoView({ block: "start" }));
    await page.evaluate(() => window.scrollBy(0, -90));
    await page.screenshot({ path: testInfo.outputPath(`meno-parole-problemi-e-rimborsi-${device}.png`), animations: "disabled" });
    // Tutta la sezione in una foto, per la prova alla cieca.
    await section.screenshot({ path: testInfo.outputPath(`meno-parole-problemi-e-rimborsi-sezione-${device}.png`), animations: "disabled" });
    await context.close();
  });
}
