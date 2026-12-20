import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { COMPUTER, createClient, pageAsClient, PHONE, testToken } from "../fixtures/preventivi";
import { WEB_URL } from "../fixtures/env";

/**
 * Percorso completo dei due mestieri nuovi (docs/changelog/2026-12-15-mestiere-infissi.md,
 * docs/changelog/2026-12-16-mestiere-antennista.md, prova chiesta da Luca il
 * 15/12 e il 20/12, docs/changelog/2026-12-20-confini-tra-mestieri.md): il
 * cliente scrive il problema, trova il professionista del mestiere giusto,
 * manda la richiesta, e il professionista la vede tra le sue richieste.
 */
const prisma = new PrismaClient();
const stamp = String(Date.now()).slice(-6);
const SHOTS = process.env.E2E_SHOTS_DIR;

const TRADES = [
  { slug: "infissi", label: "Infissi e serramenti", problem: "Cambiare le finestre in PVC", city: "Ancona", cap: "60121", province: "AN", latitude: 43.6158, longitude: 13.5189, service: "Sostituzione finestre e infissi", device: PHONE, name: "telefono" },
  { slug: "antennista", label: "Antennista", problem: "Installare l'antifurto in casa", city: "Pesaro", cap: "61121", province: "PU", latitude: 43.9098, longitude: 12.9131, service: "Installazione impianto antifurto", device: COMPUTER, name: "computer" },
] as const;

const created: string[] = [];

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Un giro solo: telefono e computer sono nella stessa prova.");
});

test.afterAll(async () => {
  await prisma.professionalProfile.updateMany({ where: { id: { in: created } }, data: { deletedAt: new Date() } });
  await prisma.$disconnect();
});

for (const trade of TRADES) {
  test(`${trade.label}: dal problema scritto al professionista, che riceve la richiesta (${trade.name})`, async ({ browser }) => {
    const category = await prisma.category.findFirstOrThrow({ where: { slug: trade.slug } });
    const businessName = `${trade.label} ${trade.city} ${stamp}`;
    const user = await prisma.user.create({
      data: { role: "PROFESSIONAL", email: `percorso-${trade.slug}-${stamp}@test.it`, name: "Prova", surname: trade.city, emailVerifiedAt: new Date(), legalConsentAt: new Date() },
    });
    const pro = await prisma.professionalProfile.create({
      data: {
        userId: user.id,
        categoryId: category.id,
        businessName,
        city: trade.city,
        latitude: trade.latitude,
        longitude: trade.longitude,
        services: { create: [{ name: trade.service, priceMinEurCents: 10000 }] },
        fiscalProfile: { create: { entityType: "PRIVATE_INDIVIDUAL", fiscalFirstName: "Prova", fiscalLastName: trade.city } },
      },
    });
    created.push(pro.id);

    // 1. Il cliente scrive il problema in home: il mestiere giusto e il professionista.
    const client = await createClient(prisma, "Marta");
    const page = await pageAsClient(browser, client.id, trade.device);
    await page.goto(`/cerca?problema=${encodeURIComponent(trade.problem)}&citta=${trade.city}`);
    await expect(page.getByText(trade.label).filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByText(businessName).filter({ visible: true }).first()).toBeVisible();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/1-risultati-${trade.slug}.png` });

    // 2. La richiesta al mestiere.
    const description = `${trade.problem}, prova del percorso ${stamp}`;
    await page.goto(`/preventivo?categoria=${trade.slug}&citta=${trade.city}&modalita=HOME&descrizione=${encodeURIComponent(description)}`);
    await expect(page.getByRole("group", { name: "Chi ti serve" })).toContainText(trade.label);
    await page.getByRole("group", { name: "Quando ti serve?" }).getByRole("radio", { name: "Con calma" }).check();
    await page.getByText("Avanti", { exact: true }).click();
    // A domicilio serve l'indirizzo (lo vede solo chi ha il preventivo accettato).
    await page.getByRole("textbox", { name: "Via o piazza" }).fill("Via Roma");
    await page.getByRole("textbox", { name: "Numero civico" }).fill("1");
    await page.getByRole("textbox", { name: "CAP" }).fill(trade.cap);
    await page.getByRole("textbox", { name: "Provincia" }).fill(trade.province);
    await page.getByRole("textbox", { name: "Numero civico" }).fill("1");
    await page.getByText("Avanti", { exact: true }).click();
    await page.getByRole("button", { name: /^Invia richiesta/ }).click();
    await expect(page.getByText("Cosa succede adesso")).toBeVisible();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/2-inviata-${trade.slug}.png` });
    const saved = await prisma.guidedRequest.findFirstOrThrow({ where: { clientId: client.id }, include: { leads: true, category: true } });
    expect(saved.category.slug).toBe(trade.slug);
    expect(saved.leads.map((lead) => lead.professionalProfileId)).toContain(pro.id);
    await page.context().close();

    // 3. Il professionista la vede tra le sue richieste.
    const context = await browser.newContext({
      baseURL: WEB_URL,
      locale: "it-IT",
      viewport: trade.device.viewport,
      isMobile: trade.device.isMobile,
      hasTouch: trade.device.isMobile,
      storageState: { cookies: [], origins: [{ origin: WEB_URL, localStorage: [{ name: "cookie-consent-v1", value: "denied" }, { name: "professionisti_token", value: testToken(user.id) }] }] },
    });
    const proPage = await context.newPage();
    await proPage.goto("/dashboard/richieste");
    await expect(proPage.getByText(description.slice(0, 30)).filter({ visible: true }).first()).toBeVisible();
    if (SHOTS) await proPage.screenshot({ path: `${SHOTS}/3-richiesta-pro-${trade.slug}.png` });
    await context.close();
  });
}
