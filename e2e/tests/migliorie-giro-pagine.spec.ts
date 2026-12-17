import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { WEB_URL } from "../fixtures/env";
import { testToken } from "../fixtures/preventivi";

/**
 * Migliorie del giro di tutte le pagine del 16/12/2026 (sì di Luca,
 * docs/changelog/2026-12-16-migliorie-giro-pagine.md): un solo titolo di
 * pagina della stessa misura, "Lavori cercati" che parte dalla provincia e dai
 * mestieri del professionista, la frase delle urgenti in positivo, il pulsante
 * nelle recensioni vuote e il titolo con il numero nei risultati.
 */
const prisma = new PrismaClient();
const ids = { user: "" };

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name === "telefono-new-york", "Il fuso non cambia queste pagine: bastano un telefono e un computer.");
});

test.beforeAll(async () => {
  const stamp = Date.now();
  const category = await prisma.category.findFirstOrThrow({ where: { slug: "idraulico" } });
  const user = await prisma.user.create({
    data: {
      role: "PROFESSIONAL",
      email: `pro-giro-${stamp}@test.it`,
      name: "Sara",
      surname: "Prova",
      phone: `+3936${String(stamp).slice(-8)}`,
      province: "LT",
      emailVerifiedAt: new Date(),
      legalConsentAt: new Date(),
    },
  });
  await prisma.professionalProfile.create({
    data: {
      userId: user.id,
      categoryId: category.id,
      businessName: "Idraulica Sara",
      city: "Latina",
      latitude: 41.4677,
      longitude: 12.9036,
      bio: "Perdite e scarichi.",
      services: { create: [{ name: "Riparazione perdita", priceMinEurCents: 6000 }] },
      fiscalProfile: { create: { entityType: "PRIVATE_INDIVIDUAL", fiscalFirstName: "Sara", fiscalLastName: "Prova" } },
    },
  });
  ids.user = user.id;
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

async function signIn(page: Page) {
  await page.addInitScript(
    ([origin, value]) => {
      if (window.location.origin !== origin) return;
      localStorage.setItem("cookie-consent-v1", "denied");
      localStorage.setItem("professionisti_token", value);
    },
    [new URL(WEB_URL).origin, testToken(ids.user)] as const,
  );
}

test("un solo titolo per pagina, stessa misura e stesso colore", async ({ page }, testInfo) => {
  await signIn(page);
  const phone = testInfo.project.name.startsWith("telefono");
  for (const [path, name] of [
    ["/dashboard/abbonamento", "Abbonamento"],
    ["/account", "Impostazioni dell'account"],
    ["/dashboard/recensioni", null],
    ["/dashboard/profilo", null],
  ] as const) {
    await page.goto(path);
    const h1 = page.locator("h1:not(.sr-only)");
    await expect(h1).toHaveCount(1);
    if (name) await expect(h1).toHaveText(name);
    // toHaveCSS riprova: la pagina può ridisegnare il titolo dopo il caricamento.
    await expect(h1, path).toHaveCSS("font-size", phone ? "26px" : "30px");
    await expect(h1, path).toHaveCSS("color", "rgb(15, 59, 59)");
  }
});

test("recensioni vuote: si va ai lavori terminati", async ({ page }) => {
  await signIn(page);
  await page.goto("/dashboard/recensioni");
  await expect(page.getByText("Nessuna recensione ancora")).toBeVisible();
  await expect(page.getByRole("link", { name: "Vedi i lavori terminati →" })).toHaveAttribute("href", "/dashboard/richieste?stage=completata");
});

test("notifiche: la spunta delle urgenti si legge in positivo", async ({ page }) => {
  await signIn(page);
  await page.goto("/account/notifiche");
  await expect(page.getByText("Anche le richieste urgenti aspettano il mattino")).toBeVisible();
  await expect(page.getByText("Senza la spunta le urgenti ti arrivano subito, anche di notte.")).toBeVisible();
});

test("Lavori cercati parte dalla provincia e dai mestieri del professionista", async ({ page }, testInfo) => {
  await signIn(page);
  await page.goto("/lavora-con-noi");
  await expect(page).toHaveURL(/\/lavora-con-noi\?provincia=latina$/);
  await expect(page.getByLabel("La tua zona")).toHaveValue("latina");
  const mine = page.getByRole("list", { name: "I tuoi mestieri" });
  await expect(mine.getByRole("link", { name: "Idraulico" })).toHaveAttribute("href", "/lavora-con-noi/idraulico/latina");
  await page.screenshot({ path: testInfo.outputPath(`lavori-cercati-${testInfo.project.name}.png`) });

  // "Tutta Italia" scelta a mano resta, anche tornando sulla pagina.
  await page.getByLabel("La tua zona").selectOption("");
  await expect(page).toHaveURL(/\/lavora-con-noi$/);
  await page.goto("/lavora-con-noi");
  await page.waitForTimeout(800);
  await expect(page).toHaveURL(/\/lavora-con-noi$/);
});

test("risultati: il titolo si vede anche da computer, con quanti sono", async ({ page }, testInfo) => {
  await page.goto("/cerca/idraulico/latina");
  const title = page.locator("h1.results-title");
  await expect(title).toBeVisible();
  await expect(title.locator(".results-count")).toHaveText(/ · \d+ professionist[ai]$/);
  await page.screenshot({ path: testInfo.outputPath(`risultati-${testInfo.project.name}.png`) });
});

test("pagina di un mestiere: i tuoi mestieri portano alla tua provincia", async ({ page }) => {
  // Sì di Luca del 17/12 (docs/changelog/2026-12-17-tuoi-mestieri-e-date-passate.md).
  await signIn(page);
  await page.goto("/lavora-con-noi/elettricista");
  const mine = page.getByRole("list", { name: "I tuoi mestieri" });
  await expect(mine.getByRole("link", { name: "Idraulico" })).toHaveAttribute("href", "/lavora-con-noi/idraulico/latina");
});
