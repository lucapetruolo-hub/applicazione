import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { API_URL, WEB_URL } from "../fixtures/env";
import { testToken } from "../fixtures/preventivi";

/**
 * Pagine dell'Admin che si rileggono da sole
 * (docs/changelog/2026-12-15-pagine-che-si-aggiornano.md): tornando sulla
 * scheda ogni pagina chiede di nuovo la sua lista all'API, come con una
 * notifica o ogni due minuti.
 */
const prisma = new PrismaClient();
let adminId = "";

const PAGES: { path: string; api: string }[] = [
  { path: "/admin", api: "/admin/queue" },
  { path: "/admin/verifiche", api: "/admin/professional-verifications" },
  { path: "/admin/problemi", api: "/admin/job-issues" },
  { path: "/admin/segnalazioni", api: "/admin/reports" },
  { path: "/admin/pagamenti", api: "/admin/unpaid-balances" },
];

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un dispositivo: si prova la rilettura dei dati, non l'aspetto.");
});

test.beforeAll(async () => {
  const admin = await prisma.user.create({
    data: {
      role: "ADMIN",
      adminRoles: ["SUPER"],
      adminTotpEnabledAt: new Date(Date.now() - 60_000),
      email: `admin-si-aggiorna-${Date.now()}@test.it`,
      name: "Admin",
      surname: "Aggiorna",
      emailVerifiedAt: new Date(),
      legalConsentAt: new Date(),
    },
  });
  adminId = admin.id;
});

test.afterAll(() => prisma.$disconnect());

for (const { path, api } of PAGES) {
  test(`${path} si rilegge tornando sulla scheda`, async ({ browser }) => {
    const context = await browser.newContext({
      baseURL: WEB_URL,
      locale: "it-IT",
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
    const page = await context.newPage();
    let calls = 0;
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (request.method() === "GET" && `${url.origin}${url.pathname}` === `${API_URL}${api}`) calls += 1;
    });
    await page.goto(path);
    await expect.poll(() => calls).toBeGreaterThan(0);
    await page.waitForLoadState("networkidle");
    const before = calls;
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect.poll(() => calls).toBeGreaterThan(before);
    await context.close();
  });
}
