import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { COMPUTER, PHONE, acceptQuote, createClient, createProfessional, createRequestWithQuotes, pageAsClient, wallDay } from "../fixtures/preventivi";

/**
 * Scelte di Luca del 17/12/2026 dal confronto dei moduli degli altri siti
 * (docs/changelog/2026-12-17-cosa-ti-serve-e-altre-scelte.md): "Cosa ti serve
 * per iscriverti", la promessa del badge senza "selfie", il suggerimento sul
 * materiale, l'invito a confermare il telefono dopo l'invio e i lavori
 * terminati per mestiere sul profilo.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: telefono e computer si provano qui dentro.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

const seriousOnly = (violations: { impact?: string | null }[]) => violations.filter((v) => v.impact === "critical" || v.impact === "serious");
const whatsAppStatus = (verified: boolean) => ({
  available: true,
  phone: "+39 3331234567",
  phoneIsMobile: true,
  verified,
  enabled: verified,
  codeSentTo: null,
  codeValidForSeconds: 0,
  codeResendInSeconds: 0,
});

/** Un lavoro terminato del professionista nel mestiere indicato, nato da una richiesta del sito. */
let day = 2;
async function completedJob(clientId: string, professionalProfileId: string, slug: string) {
  // Un giorno diverso per ogni lavoro: due lavori alla stessa ora non si accettano.
  const { request, quotes } = await createRequestWithQuotes(prisma, clientId, [professionalProfileId], { start: wallDay(day++, "10:00") });
  const category = await prisma.category.findFirstOrThrow({ where: { slug } });
  await prisma.guidedRequest.update({ where: { id: request.id }, data: { categoryId: category.id } });
  const accepted = await acceptQuote(clientId, quotes[0]!.id);
  expect(accepted.ok, await accepted.clone().text()).toBe(true);
  await prisma.booking.updateMany({ where: { quoteId: quotes[0]!.id }, data: { status: "COMPLETED" } });
  await prisma.professionalMetrics.upsert({
    where: { professionalProfileId },
    create: { professionalProfileId, completedJobs: 1 },
    update: { completedJobs: { increment: 1 } },
  });
}

async function twoTrades(name: string) {
  const pro = await createProfessional(prisma, name, "idraulico");
  const extra = await prisma.category.findFirstOrThrow({ where: { slug: "climatizzazione" } });
  await prisma.professionalProfile.update({ where: { id: pro.id }, data: { extraCategories: { connect: { id: extra.id } } } });
  return pro;
}

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`per i professionisti: "Cosa ti serve per iscriverti" prima del pulsante (${device})`, async ({ browser }, testInfo) => {
    // Da visitatore, senza accesso: è chi legge "Cosa ti serve" prima di iscriversi (di serie le prove partono da un professionista già entrato).
    const context = await browser.newContext({ viewport: size.viewport, isMobile: size.isMobile, locale: "it-IT", storageState: { cookies: [], origins: [] } });
    const page = await context.newPage();
    await page.goto("/per-professionisti");
    const needs = page.getByTestId("cosa-ti-serve");
    await needs.scrollIntoViewIfNeeded();
    await expect(needs.getByRole("heading", { name: "Cosa ti serve per iscriverti" })).toBeVisible();
    await expect(needs.getByRole("listitem")).toHaveCount(4);
    for (const text of ["Un documento d'identità", "Codice fiscale o partita IVA", "Una carta", "Un conto corrente"]) {
      await expect(needs.getByText(text, { exact: true })).toBeVisible();
    }
    await expect(needs.getByText("Il tuo, in banca o alle Poste: solo se vuoi farti pagare online.")).toBeVisible();
    // Come si fa la verifica e quanto costa l'abbonamento: scritti qui, non da scoprire dopo.
    await expect(needs.getByText("Lo fotografi con il telefono, circa 2 minuti. Serve prima di mandare il primo preventivo.")).toBeVisible();
    await expect(needs.getByText(/19\s€ \+ IVA al mese\.$/)).toBeVisible();
    // Sta sopra il pulsante per iscriversi dell'ultima fascia.
    const cta = page.getByRole("link", { name: "Iscriviti gratis" }).last();
    expect((await needs.boundingBox())!.y).toBeLessThan((await cta.boundingBox())!.y);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`cosa-ti-serve-${device}.png`) });
    const axe = await new AxeBuilder({ page }).include('[data-testid="cosa-ti-serve"]').analyze();
    expect(seriousOnly(axe.violations)).toEqual([]);
    await context.close();
  });

  test(`il bollino Verificato promette un documento, non il selfie (${device})`, async ({ browser }, testInfo) => {
    const context = await browser.newContext({ viewport: size.viewport, isMobile: size.isMobile, locale: "it-IT" });
    const page = await context.newPage();
    await page.goto("/");
    const promise = page.getByText("Bollino Verificato: identità del professionista controllata con un documento");
    await expect(promise).toBeVisible();
    await expect(page.getByText("Bollino Verificato. Identità del professionista controllata con un documento.").first()).toBeVisible();
    // In tutta la home la parola "selfie" non c'è più.
    await expect(page.locator("body")).not.toContainText(/selfie/i);
    await promise.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`badge-promessa-${device}.png`) });
    await context.close();
  });

  test(`richiesta: suggerimento sul materiale nei mestieri con pezzi, e sparisce se ne hai già scritto (${device})`, async ({ browser }, testInfo) => {
    const client = await createClient(prisma);
    const page = await pageAsClient(browser, client.id, size);
    await page.goto(`/preventivo?categoria=idraulico&citta=Latina&modalita=ONLINE&descrizione=${encodeURIComponent("Il rubinetto della cucina perde")}`);
    const hint = page.getByTestId("suggerimento-materiale");
    await expect(hint).toHaveText("Se il materiale ce l'hai già, scrivilo qui.");
    const field = page.getByRole("textbox", { name: "Descrivi il lavoro" });
    await expect(field).toHaveAccessibleDescription("Se il materiale ce l'hai già, scrivilo qui.");
    await field.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`suggerimento-materiale-${device}.png`) });
    await field.fill("Il rubinetto della cucina perde, quello nuovo ce l'ho già");
    await expect(hint).toHaveCount(0);

    // Pulizie: non ci sono pezzi da comprare, niente suggerimento.
    await page.goto(`/preventivo?categoria=pulizie&citta=Latina&modalita=ONLINE&descrizione=${encodeURIComponent("Pulizia di un appartamento di 80 mq")}`);
    await expect(page.getByRole("textbox", { name: "Descrivi il lavoro" })).toBeVisible();
    await expect(page.getByTestId("suggerimento-materiale")).toHaveCount(0);
    await page.context().close();
  });

  test(`richiesta inviata: invito a confermare il telefono, solo con WhatsApp acceso (${device})`, async ({ browser }, testInfo) => {
    const url = `/preventivo?categoria=pulizie&citta=Latina&modalita=ONLINE&descrizione=${encodeURIComponent("Pulizia di un appartamento di 80 mq, vetri compresi")}`;
    const send = async (page: Awaited<ReturnType<typeof pageAsClient>>) => {
      await page.goto(url);
      await page.getByRole("group", { name: "Quando ti serve?" }).getByRole("radio", { name: "Con calma" }).check();
      await page.getByText("Avanti", { exact: true }).click();
      await page.getByText("Avanti", { exact: true }).click();
      await page.getByRole("button", { name: /^Invia richiesta/ }).click();
      await expect(page.getByRole("heading", { level: 1 })).toContainText(/richiesta/i);
      await expect(page.getByText("Cosa succede adesso")).toBeVisible();
    };

    // WhatsApp acceso e numero non confermato: l'invito compare subito dopo l'invio.
    const invited = await pageAsClient(browser, (await createClient(prisma)).id, size);
    await invited.route("**/whatsapp/me", (route) => route.fulfill({ json: whatsAppStatus(false) }));
    await send(invited);
    const invite = invited.getByTestId("phone-confirm-invite");
    await expect(invite).toBeVisible();
    await expect(invite).toHaveText('Conferma il tuo numero: sulla richiesta i professionisti leggono "Telefono confermato", non il numero.');
    await expect(invite).toHaveAttribute("href", "/account/notifiche#whatsapp");
    // Prima del pulsante "Vai alle mie richieste".
    expect((await invite.boundingBox())!.y).toBeLessThan((await invited.getByRole("link", { name: "Vai alle mie richieste" }).boundingBox())!.y);
    expect(await invited.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await invite.scrollIntoViewIfNeeded();
    await invited.screenshot({ path: testInfo.outputPath(`richiesta-inviata-telefono-${device}.png`) });
    await invited.context().close();

    // WhatsApp spento sul sito (come oggi): nessun invito.
    const off = await pageAsClient(browser, (await createClient(prisma)).id, size);
    await send(off);
    await expect(off.getByTestId("phone-confirm-invite")).toHaveCount(0);
    await off.context().close();
  });

  test(`profilo: lavori terminati per mestiere solo con più mestieri e un lavoro in ognuno (${device})`, async ({ browser }, testInfo) => {
    const client = await createClient(prisma);
    const both = await twoTrades(`Tubi e Clima ${device}`);
    await completedJob(client.id, both.id, "idraulico");
    await completedJob(client.id, both.id, "idraulico");
    await completedJob(client.id, both.id, "climatizzazione");
    const page = await pageAsClient(browser, client.id, size);
    await page.goto(`/professionista/${both.id}`);
    await expect(page.getByText("3 lavori terminati", { exact: false }).first()).toBeVisible();
    const line = page.getByTestId("lavori-per-mestiere");
    await expect(line).toHaveText(/^di cui Idraulico:\s2 · Climatizzazione e caldaie:\s1$/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`lavori-per-mestiere-${device}.png`) });

    // Due mestieri ma lavori in uno solo: resta il totale, senza zeri.
    const one = await twoTrades(`Solo Tubi ${device}`);
    await completedJob(client.id, one.id, "idraulico");
    await page.goto(`/professionista/${one.id}`);
    await expect(page.getByText("1 lavoro terminato", { exact: false }).first()).toBeVisible();
    await expect(page.getByTestId("lavori-per-mestiere")).toHaveCount(0);
    await page.context().close();
  });
}
