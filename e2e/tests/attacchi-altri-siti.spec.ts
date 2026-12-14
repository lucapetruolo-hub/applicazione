import { createHash, createHmac } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import * as bcrypt from "bcryptjs";
import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { COMPUTER, PHONE, acceptQuote, createClient, createProfessional, createRequestWithQuotes, pageAsClient, wallDay } from "../fixtures/preventivi";

/**
 * Difese dagli attacchi subiti da siti simili (docs/changelog/2026-12-11-attacchi-altri-siti.md):
 * avviso sotto i messaggi che chiedono di pagare fuori dal sito, email
 * dell'account che si cambia solo con la password, "Blocca l'account" dal
 * vecchio indirizzo.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: telefono e computer si provano qui dentro.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`chat: avviso sotto un link di pagamento dopo l'accettazione (${device})`, async ({ browser }) => {
    const pro = await createProfessional(prisma, `Idraulica Avviso ${device}`);
    const client = await createClient(prisma, "Sara");
    const { request, quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(3, "09:00") });
    expect((await acceptQuote(client.id, quotes[0]!.id)).status).toBe(201);
    await prisma.conversationEvent.createMany({
      data: [
        { guidedRequestId: request.id, professionalProfileId: pro.id, actor: "PROFESSIONAL", message: "Il pagamento dell'acconto non è andato, rifallo qui entro oggi: https://paga-acconto.com/x" },
        { guidedRequestId: request.id, professionalProfileId: pro.id, actor: "PROFESSIONAL", message: "Ci vediamo giovedì alle 9." },
      ],
    });

    const page = await pageAsClient(browser, client.id, size);
    await page.goto("/chat");
    if (size.isMobile) await page.getByText(`Idraulica Avviso ${device}`).first().click();
    await expect(page.getByText("https://paga-acconto.com/x", { exact: false }).last()).toBeVisible();
    const notes = page.getByRole("note").filter({ hasText: "Non pagare mai da un link" });
    await expect(notes).toHaveCount(1);
    await expect(notes.getByRole("link", { name: "Scopri di più" })).toHaveAttribute("href", "/sicurezza");
    await page.screenshot({ path: `test-results/avviso-pagamento-chat-${device}.png` });
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.filter((v) => v.impact === "critical" || v.impact === "serious")).toEqual([]);
    await page.context().close();
  });
}

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`chat: lavoro annullato, il professionista non vede più le foto del cliente (${device})`, async ({ browser }) => {
    const pro = await createProfessional(prisma, `Elettrica Annullo ${device}`);
    const client = await createClient(prisma, "Rita");
    const { request, quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(3, "09:00") });
    expect((await acceptQuote(client.id, quotes[0]!.id)).status).toBe(201);
    const photo = "https://res.cloudinary.com/demo/image/upload/v1/portone.jpg";
    await prisma.conversationEvent.create({
      data: { guidedRequestId: request.id, professionalProfileId: pro.id, actor: "CLIENT", message: "Questo è il portone di casa", mediaUrls: [photo] },
    });
    await prisma.booking.updateMany({ where: { guidedRequestId: request.id, professionalProfileId: pro.id }, data: { status: "CANCELED", canceledAt: new Date(Date.now() + 1000), canceledBy: "CLIENT" } });

    const page = await pageAsClient(browser, pro.userId, size);
    await page.goto("/chat");
    if (size.isMobile) await page.getByText("Rita").first().click();
    const log = page.getByRole("log", { name: "Messaggi" });
    await expect(log.getByText("Questo è il portone di casa")).toBeVisible();
    await expect(log.getByText("Allegato non più visibile: il lavoro è stato annullato.")).toBeVisible();
    await expect(page.locator(`img[src*="portone"]`)).toHaveCount(0);
    await page.screenshot({ path: `test-results/foto-annullato-chat-${device}.png` });
    // Tutta la chat, intestazione compresa (prima foto e nome del profilo avevano un nome diverso dal testo, WCAG 2.5.3).
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.filter((v) => v.impact === "critical" || v.impact === "serious").map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" | ")}`)).toEqual([]);
    await page.context().close();
  });
}

test("account: l'email confermata si cambia solo con la password attuale", async ({ browser }) => {
  const client = await createClient(prisma, "Marta");
  await prisma.user.update({ where: { id: client.id }, data: { passwordHash: await bcrypt.hash("Password-Giusta1", 4) } });
  const page = await pageAsClient(browser, client.id, PHONE);
  await page.goto("/account");
  const email = page.getByRole("textbox", { name: "Email" });
  await expect(email).toHaveValue(client.email!);
  await email.fill(`nuova-${Date.now()}@test.it`);
  const password = page.getByLabel("Password attuale").first();
  await expect(password).toBeVisible();
  await expect(page.getByText("Per sicurezza serve la password. Avvisiamo anche l'email di prima.")).toBeVisible();
  await page.screenshot({ path: "test-results/cambio-email-password-telefono.png" });
  await password.fill("Sbagliata-123");
  await page.getByRole("button", { name: "Salva", exact: true }).click();
  await expect(page.getByText("La password attuale non è giusta.")).toBeVisible();
  expect((await prisma.user.findUniqueOrThrow({ where: { id: client.id } })).email).toBe(client.email);
  await password.fill("Password-Giusta1");
  await page.getByRole("button", { name: "Salva", exact: true }).click();
  await expect.poll(async () => (await prisma.user.findUniqueOrThrow({ where: { id: client.id } })).email).not.toBe(client.email);
  await page.context().close();
});

/** Stesso link firmato dell'API (`apps/api/src/auth/email-change.ts`). */
function undoToken(userId: string, oldEmail: string, newEmail: string): string {
  const body = Buffer.from(JSON.stringify({ userId, oldEmail, newEmail, expiresAt: Date.now() + 86_400_000 })).toString("base64url");
  const key = createHash("sha256").update(`email-change-undo:${process.env.JWT_SECRET ?? "e2e-secret"}`).digest();
  return `${body}.${createHmac("sha256", key).update(body).digest("base64url")}`;
}

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`Blocca l'account rimette l'email di prima (${device})`, async ({ browser }) => {
    const client = await createClient(prisma, "Bruno");
    const oldEmail = client.email!;
    const stolen = `ladro-${Date.now()}@test.it`;
    await prisma.user.update({ where: { id: client.id }, data: { email: stolen, passwordHash: await bcrypt.hash("Del-Ladro-123", 4) } });
    const page = await browser.newPage({ viewport: size.viewport, isMobile: size.isMobile });
    await page.goto(`/blocca-account?token=${encodeURIComponent(undoToken(client.id, oldEmail, stolen))}`);
    await expect(page.getByRole("heading", { name: "Non hai cambiato tu l'email?" })).toBeVisible();
    await page.screenshot({ path: `test-results/blocca-account-${device}.png` });
    await page.getByRole("button", { name: "Blocca l'account" }).click();
    await expect(page.getByRole("heading", { name: "Account bloccato" })).toBeVisible();
    await expect(page.getByText(oldEmail)).toBeVisible();
    await page.screenshot({ path: `test-results/blocca-account-fatto-${device}.png` });
    const after = await prisma.user.findUniqueOrThrow({ where: { id: client.id } });
    expect(after.email).toBe(oldEmail);
    expect(after.passwordHash).toBeNull();
    expect(after.sessionVersion).toBe(client.sessionVersion + 1);
    await page.close();
  });
}

/** Codice a 6 cifre dell'app (RFC 6238), come `apps/api/src/admin/admin-two-factor.ts`. */
function appCode(groupedKey: string, stepOffset = 0): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of groupedKey.replace(/\s/g, "")) {
    value = (value << 5) | alphabet.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + stepOffset));
  const hmac = createHmac("sha1", Buffer.from(bytes)).update(counter).digest();
  const offset = hmac.readUInt8(hmac.length - 1) & 15;
  return String((hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`verifica in due passaggi a scelta del professionista (${device})`, async ({ browser }) => {
    const pro = await createProfessional(prisma, `Elettricista Codice ${device}`);
    const user = await prisma.user.update({ where: { id: pro.userId }, data: { passwordHash: await bcrypt.hash("Password-Giusta1", 4) } });

    // Attivazione dal profilo: codice QR, chiave a mano, primo codice.
    const page = await pageAsClient(browser, pro.userId, size);
    await page.goto("/account");
    await page.getByRole("button", { name: "Attiva la verifica in due passaggi" }).click();
    await expect(page.getByRole("img", { name: "Codice QR da inquadrare con l'app per i codici" })).toBeVisible();
    await page.getByRole("button", { name: "Non riesci a inquadrarlo? Scrivi la chiave" }).click();
    const key = (await page.locator("code.admin-2fa-key").textContent()) ?? "";
    await page.screenshot({ path: `test-results/due-passaggi-attiva-${device}.png`, fullPage: false });
    await page.getByLabel("Codice di 6 cifre dell'app").fill(appCode(key));
    await expect(page.getByText("Attiva", { exact: true })).toBeVisible();
    await expect.poll(async () => (await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).adminTotpEnabledAt).not.toBeNull();
    await page.context().close();

    // Accesso con la password: la pagina chiede il codice dell'app.
    const context = await browser.newContext({
      baseURL: process.env.E2E_WEB_URL ?? "http://localhost:3000",
      locale: "it-IT",
      viewport: size.viewport,
      isMobile: size.isMobile,
      hasTouch: size.isMobile,
      deviceScaleFactor: 2,
      storageState: { cookies: [], origins: [{ origin: process.env.E2E_WEB_URL ?? "http://localhost:3000", localStorage: [{ name: "cookie-consent-v1", value: "denied" }] }] },
    });
    const login = await context.newPage();
    await login.goto("/accedi");
    await login.getByRole("textbox", { name: "Email" }).fill(user.email!);
    await login.getByRole("textbox", { name: "Password" }).fill("Password-Giusta1");
    await login.getByRole("button", { name: "Accedi", exact: true }).click();
    const gate = login.getByRole("dialog", { name: "Scrivi il codice dell'app" });
    await expect(gate).toBeVisible();
    await expect(gate.getByLabel("Codice di 6 cifre dell'app")).toBeFocused();
    await login.waitForTimeout(600);
    await login.screenshot({ path: `test-results/due-passaggi-accesso-${device}.png` });
    const axe = await new AxeBuilder({ page: login }).include(".second-step-gate").analyze();
    expect(axe.violations.filter((v) => v.impact === "critical" || v.impact === "serious")).toEqual([]);
    // Con il token a metà nessun'altra pagina risponde.
    expect(await login.evaluate(() => window.localStorage.getItem("professionisti_token"))).toBeNull();
    // Codice sbagliato una volta sola: la rotta accetta 5 codici al minuto dallo stesso indirizzo.
    if (device === "telefono") {
      await gate.getByLabel("Codice di 6 cifre dell'app").fill("000000");
      await expect(gate.getByText("Codice non corretto.", { exact: false })).toBeVisible();
    }
    await gate.getByLabel("Codice di 6 cifre dell'app").fill(appCode(key, 1));
    await expect(gate).toBeHidden();
    await expect(login).toHaveURL(/\/dashboard/);
    expect(await login.evaluate(() => window.localStorage.getItem("professionisti_token"))).not.toBeNull();
    await context.close();
  });
}
