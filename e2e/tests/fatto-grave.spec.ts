import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { COMPUTER, PHONE, acceptQuote, createClient, createProfessional, createRequestWithQuotes, pageAsClient, testToken, wallDay } from "../fixtures/preventivi";
import { WEB_URL } from "../fixtures/env";

/**
 * "Segnala un fatto grave" (docs/changelog/2026-12-17-segnala-un-fatto-grave.md):
 * prima il 112, poi la segnalazione al nostro team; se segnala il cliente le
 * richieste nuove del professionista si fermano fino alla decisione.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: telefono e computer si provano qui dentro.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

const serious = (violations: { impact?: string | null }[]) => violations.filter((v) => v.impact === "critical" || v.impact === "serious");

async function careJob(slug: "babysitter" | "idraulico", name: string) {
  const client = await createClient(prisma);
  const pro = await createProfessional(prisma, name, slug);
  const category = await prisma.category.findFirstOrThrow({ where: { slug } });
  const { request, quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(-1, "18:00"), description: "Serve qualcuno per due bambini, martedì sera." });
  await prisma.guidedRequest.update({ where: { id: request.id }, data: { categoryId: category.id } });
  expect((await acceptQuote(client.id, quotes[0]!.id)).status).toBe(201);
  return { client, pro, request };
}

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`cliente di una babysitter: fatto grave in vista, prima il 112, poi richieste ferme (${device})`, async ({ browser }, testInfo) => {
    const { client, pro, request } = await careJob("babysitter", `Giulia Grave ${device}`);
    const page = await pageAsClient(browser, client.id, size);
    await page.goto(`/le-mie-richieste?tab=lavori&open=${request.id}`);
    await page.getByRole("button", { name: "Segnala un fatto grave" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Segnala un fatto grave" });
    await expect(dialog.getByTestId("fatto-grave-112")).toContainText("chiama subito il 112");
    await expect(dialog.getByRole("link", { name: "Chiama il 112" })).toHaveAttribute("href", "tel:112");
    await expect(dialog).toContainText(`Giulia Grave ${device} saprà per email che c'è una segnalazione su questo lavoro, ma non leggerà quello che scrivi.`);
    await page.waitForTimeout(300);
    await page.screenshot({ path: testInfo.outputPath(`fatto-grave-cliente-${device}.png`) });
    expect(serious((await new AxeBuilder({ page }).include("[role=dialog]").analyze()).violations)).toEqual([]);

    // Senza la dichiarazione non parte.
    await dialog.getByRole("combobox", { name: "Cosa è successo" }).selectOption("HURT");
    await dialog.getByRole("textbox", { name: "Racconta i fatti" }).fill("Il bambino è caduto dalle scale mentre lei era al telefono.");
    await dialog.getByRole("button", { name: "Invia segnalazione" }).click();
    await expect(dialog.getByRole("alert")).toHaveText("Conferma che racconti i fatti come li ricordi.");
    await dialog.getByRole("checkbox", { name: /Confermo che racconto i fatti come li ricordo/ }).click();
    await dialog.getByRole("button", { name: "Invia segnalazione" }).click();
    await expect(dialog.getByText("Segnalazione inviata")).toBeVisible();
    await expect(dialog).toContainText("entro 24 ore");

    const report = await prisma.contentReport.findFirstOrThrow({ where: { reporterId: client.id } });
    expect(report.reason).toBe("Fatto grave: Una persona si è fatta male");
    expect(report.targetType).toBe("PROFESSIONAL_PROFILE");
    expect(report.requestsHeldUntil).not.toBeNull();
    const profile = await prisma.professionalProfile.findUniqueOrThrow({ where: { id: pro.id } });
    expect(profile.requestsBlockedUntil?.getTime()).toBe(report.requestsHeldUntil?.getTime());
    await page.context().close();
  });
}

test("professionista: fatto grave dal menu del lavoro, nessuna fermata per nessuno", async ({ browser }, testInfo) => {
  const { pro, request } = await careJob("idraulico", "Idraulica Grave");
  const page = await pageAsClient(browser, pro.userId, PHONE);
  await page.goto(`/dashboard/richieste?open=${request.id}`);
  await expect(page.getByText("Serve qualcuno per due bambini", { exact: false }).first()).toBeVisible();
  await expect(async () => {
    await page.getByRole("button", { name: "Azioni sulla richiesta" }).first().click();
    await page.getByRole("menuitem", { name: /Segnala un fatto grave/ }).click({ timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
  const dialog = page.getByRole("dialog", { name: "Segnala un fatto grave" });
  await expect(dialog).toContainText("non riceve nessun avviso");
  await dialog.getByRole("combobox", { name: "Cosa è successo" }).selectOption("VIOLENCE");
  await dialog.getByRole("textbox", { name: "Racconta i fatti" }).fill("Il cliente mi ha spinto fuori di casa gridando.");
  await dialog.getByRole("checkbox", { name: /Confermo che racconto i fatti come li ricordo/ }).click();
  await page.screenshot({ path: testInfo.outputPath("fatto-grave-professionista-telefono.png") });
  await dialog.getByRole("button", { name: "Invia segnalazione" }).click();
  await expect(dialog.getByText("Segnalazione inviata")).toBeVisible();
  const report = await prisma.contentReport.findFirstOrThrow({ where: { reporterId: pro.userId } });
  expect(report.targetType).toBe("GUIDED_REQUEST");
  expect(report.requestsHeldUntil).toBeNull();
  expect((await prisma.professionalProfile.findUniqueOrThrow({ where: { id: pro.id } })).requestsBlockedUntil).toBeNull();
  await page.context().close();
});

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`babysitter: anche lei ha il fatto grave in vista nel lavoro (${device})`, async ({ browser }, testInfo) => {
    const { pro, request } = await careJob("babysitter", `Giulia Pulsante ${device}`);
    const page = await pageAsClient(browser, pro.userId, size);
    await page.goto(`/dashboard/richieste?open=${request.id}`);
    const button = page.getByRole("button", { name: "Segnala un fatto grave" }).first();
    await button.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`fatto-grave-babysitter-pulsante-${device}.png`) });
    await button.click();
    const dialog = page.getByRole("dialog", { name: "Segnala un fatto grave" });
    await expect(dialog).toContainText("non riceve nessun avviso");
    await page.context().close();
  });
}

test("lavoro dell'idraulico: il fatto grave sta nel menu, non in vista", async ({ browser }) => {
  const { client, request } = await careJob("idraulico", "Idraulica Menu");
  const page = await pageAsClient(browser, client.id, PHONE);
  await page.goto(`/le-mie-richieste?tab=lavori&open=${request.id}`);
  await expect(page.getByRole("button", { name: "Azioni sulla richiesta" }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Segnala un fatto grave" })).toHaveCount(0);
  await expect(async () => {
    await page.getByRole("button", { name: "Azioni sulla richiesta" }).first().click();
    await expect(page.getByRole("menuitem", { name: /Segnala un fatto grave/ })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
  await page.context().close();
});

test("admin da telefono: il fatto grave è in cima, con le etichette dentro lo schermo", async ({ browser }, testInfo) => {
  const { client, pro } = await careJob("babysitter", "Giulia Admin");
  const booking = await prisma.booking.findFirstOrThrow({ where: { professionalProfileId: pro.id } });
  const held = new Date(Date.now() + 7 * 86_400_000);
  await prisma.contentReport.create({
    data: {
      reporterId: client.id, targetType: "PROFESSIONAL_PROFILE", targetId: pro.id, reason: "Fatto grave: Violenza, molestie o minacce",
      details: `Mi ha urlato contro davanti ai bambini. Lavoro (prenotazione ${booking.id}).`, claimsIllegal: true, goodFaithAt: new Date(), requestsHeldUntil: held,
    },
  });
  await prisma.professionalProfile.update({ where: { id: pro.id }, data: { requestsBlockedUntil: held } });
  const admin = await prisma.user.create({
    data: { role: "ADMIN", email: `admin-grave-${Date.now()}@test.it`, name: "Admin", emailVerifiedAt: new Date(), legalConsentAt: new Date(), adminRoles: ["SUPER"], adminTotpEnabledAt: new Date() },
  });
  const context = await browser.newContext({
    baseURL: WEB_URL, locale: "it-IT", viewport: PHONE.viewport, isMobile: true, hasTouch: true,
    storageState: { cookies: [], origins: [{ origin: WEB_URL, localStorage: [{ name: "cookie-consent-v1", value: "denied" }, { name: "professionisti_token", value: testToken(admin.id, { amfa: Math.floor(Date.now() / 1000) }) }] }] },
  });
  const page = await context.newPage();
  await page.goto("/admin/segnalazioni");
  await expect(page.getByText("Fatto grave: decidi entro 24 ore").first()).toBeVisible();
  await expect(page.getByText("Richieste del professionista ferme fino alla decisione").first()).toBeVisible();
  // Con più etichette la riga usciva dallo schermo e copriva "Risolvi" (pagina larga 870 px su 412).
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE.viewport.width);
  await page.screenshot({ path: testInfo.outputPath("fatto-grave-admin-telefono.png") });
  await context.close();
});

test("admin: un fatto grave fermo da più di 24 ore è in rosso in Da fare", async ({ browser }, testInfo) => {
  const { client, pro } = await careJob("babysitter", "Giulia Ritardo");
  await prisma.contentReport.create({
    data: {
      reporterId: client.id, targetType: "PROFESSIONAL_PROFILE", targetId: pro.id, reason: "Fatto grave: Una persona si è fatta male",
      details: "Il bambino è caduto e nessuno mi ha avvisato.", claimsIllegal: true, goodFaithAt: new Date(), createdAt: new Date(Date.now() - 25 * 3_600_000),
    },
  });
  const admin = await prisma.user.create({
    data: { role: "ADMIN", email: `admin-ritardo-${Date.now()}@test.it`, name: "Admin", emailVerifiedAt: new Date(), legalConsentAt: new Date(), adminRoles: ["SUPER"], adminTotpEnabledAt: new Date() },
  });
  const context = await browser.newContext({
    baseURL: WEB_URL, locale: "it-IT", viewport: COMPUTER.viewport,
    storageState: { cookies: [], origins: [{ origin: WEB_URL, localStorage: [{ name: "cookie-consent-v1", value: "denied" }, { name: "professionisti_token", value: testToken(admin.id, { amfa: Math.floor(Date.now() / 1000) }) }] }] },
  });
  const page = await context.newPage();
  await page.goto("/admin");
  await expect(page.getByText("Fatto grave: oltre 24 ore").first()).toBeVisible();
  await expect(page.getByText("fatto grave: da decidere entro 24 ore").first()).toBeVisible();
  // Titolo senza "Segnalazione:" davanti (prima: "Segnalazione: Fatto grave: …").
  await expect(page.getByText("Fatto grave: Una persona si è fatta male", { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/^Segnalazione: Fatto grave/)).toHaveCount(0);
  await page.getByText("Fatto grave: oltre 24 ore").first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("fatto-grave-admin-oltre-24-ore.png") });
  await context.close();
});
