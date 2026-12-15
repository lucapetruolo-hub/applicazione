import AxeBuilder from "@axe-core/playwright";
import { devices, expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { COMPUTER, acceptQuote, createClient, createProfessional, createRequestWithQuotes, pageAsClient, testToken, wallDay } from "../fixtures/preventivi";

/**
 * "Dal telefono" nel "+" della chat e video dal codice QR
 * (docs/changelog/2026-12-15-video-dal-telefono.md, Luca 15/12/2026): da
 * computer la chat offre il codice QR come la richiesta di preventivo; il
 * telefono può mandare foto e video. Qui la foto fa tutto il giro; il video
 * arriva fino al permesso di Cloudinary, che in prova non c'è (il giro del
 * video è coperto dalle prove dell'API).
 */
const prisma = new PrismaClient();

test.afterAll(async () => {
  await prisma.$disconnect();
});

test("chat da computer: Foto o video apre la scelta della richiesta, dal telefono la foto arriva e si offre anche il video", async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name !== "computer-tokyo", "Una sola volta: la prova apre da sé computer e telefono");
  const pro = await createProfessional(prisma, "Idraulica Dal Telefono");
  const client = await createClient(prisma, "Sara");
  const { quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(3, "09:00") });
  expect((await acceptQuote(client.id, quotes[0]!.id)).status).toBe(201);

  const page = await pageAsClient(browser, client.id, COMPUTER);
  await page.goto("/chat");
  await page.getByRole("button", { name: "Allega foto, video o documento" }).click();
  // Due voci sole (docs/changelog/2026-12-15-menu-allega-chat.md): la scelta è la stessa della richiesta.
  await expect(page.getByRole("button", { name: /^Foto o video/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^File/ })).toBeVisible();
  await expect(page.getByText("Fotocamera", { exact: true })).toHaveCount(0);
  await page.screenshot({ path: "test-results/chat-menu-allega-computer.png" });
  await page.getByRole("button", { name: /^Foto o video/ }).click();
  await expect(page.getByRole("button", { name: "Scegli foto o video dal computer" })).toBeVisible();
  await page.screenshot({ path: "test-results/chat-scelta-foto-computer.png" });
  await page.getByRole("button", { name: "Scatta dal telefono" }).click();
  const dialog = page.getByRole("dialog", { name: "Scatta dal telefono" });
  const qr = dialog.getByRole("img", { name: "Codice QR da inquadrare con il telefono" });
  await expect(qr).toBeVisible();
  await expect(dialog.getByText("scatta una foto, fai un video o sceglili dalla galleria", { exact: false })).toBeVisible();
  await page.screenshot({ path: "test-results/chat-dal-telefono-qr-computer.png" });
  const axe = await new AxeBuilder({ page }).include(".photo-sheet").analyze();
  expect(axe.violations.filter((v) => v.impact === "critical" || v.impact === "serious")).toEqual([]);
  const url = (await qr.getAttribute("data-link")) ?? "";

  const phone = await browser.newContext({ ...devices["Pixel 7"], storageState: { cookies: [], origins: [] } });
  const tel = await phone.newPage();
  await tel.goto(new URL(new URL(url).pathname, page.url()).toString());
  await expect(tel.getByRole("button", { name: "Fai un video" })).toBeEnabled({ timeout: 20_000 });
  await expect(tel.getByRole("heading", { name: "Foto o video del problema" })).toBeVisible();
  // Dalla chat un documento è normale: niente "Niente persone o documenti".
  await expect(tel.getByText("Niente persone o documenti", { exact: false })).toHaveCount(0);
  await expect(tel.locator('input[accept="video/*"]')).toHaveCount(1);
  await tel.screenshot({ path: "test-results/scatta-con-video-telefono.png" });
  const axeTel = await new AxeBuilder({ page: tel }).analyze();
  expect(axeTel.violations.filter((v) => v.impact === "critical" || v.impact === "serious")).toEqual([]);

  // Un video: anteprima e poi il permesso, che in prova manca (niente Cloudinary): si spiega.
  await tel.locator('input[accept="video/*"]').setInputFiles({ name: "perdita.mp4", mimeType: "video/mp4", buffer: Buffer.from("finto video") });
  await expect(tel.getByRole("heading", { name: "Va bene questo video?" })).toBeVisible();
  await tel.getByRole("button", { name: "Manda al computer" }).click();
  await expect(tel.getByText("Per ora i video dal telefono non si possono mandare", { exact: false })).toBeVisible();
  await tel.getByRole("button", { name: "Togli il video 1" }).click();

  // Una foto fa tutto il giro fino al computer.
  await tel.locator('input[accept="image/*"]').setInputFiles({ name: "guasto.png", mimeType: "image/png", buffer: PNG });
  await tel.getByRole("button", { name: "Manda al computer" }).click();
  await expect(tel.getByText("1 su 5 già sul computer", { exact: false })).toBeVisible();
  await expect(dialog.getByText("1 foto arrivata")).toBeVisible({ timeout: 10_000 });
  await expect(dialog.getByRole("button", { name: "Aggiungi la foto" })).toBeVisible();
  await page.screenshot({ path: "test-results/chat-dal-telefono-arrivata-computer.png" });
  await phone.close();

  // Esc chiude solo la finestra del codice, non la chat.
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Scrivi un messaggio" })).toBeVisible();
  await page.context().close();
});

test("chat da telefono: Foto o video apre fotocamera, video e galleria", async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Una sola volta");
  const pro = await createProfessional(prisma, "Idraulica Solo Telefono");
  const client = await createClient(prisma, "Sara");
  const { quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(3, "09:00") });
  expect((await acceptQuote(client.id, quotes[0]!.id)).status).toBe(201);
  const context = await browser.newContext({
    ...devices["Pixel 7"],
    storageState: {
      cookies: [],
      origins: [{ origin: new URL(testInfo.project.use.baseURL ?? "http://localhost:3000").origin, localStorage: [{ name: "cookie-consent-v1", value: "denied" }, { name: "professionisti_token", value: testToken(client.id) }] }],
    },
  });
  const page = await context.newPage();
  await page.goto(`${testInfo.project.use.baseURL ?? "http://localhost:3000"}/chat`);
  await page.getByText("Idraulica Solo Telefono").first().click();
  await page.getByRole("button", { name: "Allega foto, video o documento" }).click();
  await page.getByText("Foto o video", { exact: true }).click();
  await expect(page.getByRole("button", { name: "Scatta una foto" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Fai un video/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Scegli dalla galleria" })).toBeVisible();
  await expect(page.getByText("Scatta dal telefono")).toHaveCount(0);
  await page.screenshot({ path: "test-results/chat-scelta-foto-telefono.png" });
  // Esc chiude solo la scelta, la chat resta aperta.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Scatta una foto" })).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Scrivi un messaggio" })).toBeVisible();
  await context.close();
});

/** Un quadrato 8×8 col verde di marca, in PNG. */
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGOQy87DihiGlgQADTA9wRfymtEAAAAASUVORK5CYII=", "base64");
