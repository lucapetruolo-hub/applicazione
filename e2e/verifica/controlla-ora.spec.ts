import { expect, test, type Browser, type Page } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { WEB_URL } from "../fixtures/env";
import { testToken } from "../fixtures/preventivi";

/**
 * "Controlla ora" in Admin › Sito (docs/changelog/2026-12-16-controlla-ora.md):
 * un super admin rifà subito i controlli della notte; con i flussi del finto
 * Didit pubblicati la riga della verifica dell'identità dice "Va bene".
 * Con SCREENSHOT_DIR le foto da telefono e computer finiscono lì.
 */
const prisma = new PrismaClient();
const stamp = Date.now();
let adminId = "";

test.beforeAll(async () => {
  const admin = await prisma.user.create({
    data: {
      role: "ADMIN",
      adminRoles: ["SUPER"],
      adminTotpEnabledAt: new Date(Date.now() - 60_000),
      email: `admin-controlla-${stamp}@test.it`,
      name: "Admin",
      surname: "Sito",
      emailVerifiedAt: new Date(),
      legalConsentAt: new Date(),
    },
  });
  adminId = admin.id;
});

test.afterAll(() => prisma.$disconnect());

async function adminPage(browser: Browser, computer: boolean): Promise<Page> {
  const context = await browser.newContext({
    baseURL: WEB_URL,
    locale: "it-IT",
    timezoneId: "Europe/Rome",
    viewport: computer ? { width: 1280, height: 900 } : { width: 412, height: 915 },
    isMobile: !computer,
    hasTouch: !computer,
    deviceScaleFactor: process.env.SCREENSHOT_DIR ? 2 : 1,
    storageState: {
      cookies: [],
      origins: [
        {
          origin: WEB_URL,
          localStorage: [
            { name: "cookie-consent-v1", value: "denied" },
            { name: "professionisti_token", value: testToken(adminId, { amfa: Math.floor(Date.now() / 1000) }) },
          ],
        },
      ],
    },
  });
  return context.newPage();
}

// Un solo "Controlla ora" (si può premere al massimo 3 volte al minuto): dal
// telefono si preme, dal computer si guarda l'esito salvato.
test("Controlla ora rifà i controlli e dice com'è andata", async ({ browser }) => {
  const page = await adminPage(browser, false);
  await page.goto("/admin/sito");
  await page.getByText("Scopri di più").click();
  await expect(page.getByText("Legge soltanto: non cambia niente sul sito")).toBeVisible();
  await page.getByRole("button", { name: "Controlla ora" }).click();
  await expect(page.locator("#main-content").getByRole("status")).toContainText("Controllo fatto alle");
  await expect(page.locator("tr").filter({ hasText: "La verifica dell'identità si può avviare" })).toContainText("Va bene");
  if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: `${process.env.SCREENSHOT_DIR}/admin-sito-telefono.png`, fullPage: true });
  await page.context().close();

  const computer = await adminPage(browser, true);
  await computer.goto("/admin/sito");
  await expect(computer.locator("tr").filter({ hasText: "La verifica dell'identità si può avviare" })).toContainText("Va bene");
  await expect(computer.getByRole("button", { name: "Controlla ora" })).toBeEnabled();
  if (process.env.SCREENSHOT_DIR) await computer.screenshot({ path: `${process.env.SCREENSHOT_DIR}/admin-sito-computer.png`, fullPage: true });
  await computer.context().close();
});
