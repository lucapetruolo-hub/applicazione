import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { WEB_URL } from "../fixtures/env";
import { testToken } from "../fixtures/preventivi";

/**
 * Primo profilo salvato a metà (docs/changelog/2026-12-15-profilo-resta-sulla-pagina.md,
 * segnalazione di Luca): la barra in fondo invita a salvare anche a metà, il
 * popup degli orari dice cosa manca e né "Continua il profilo", né "Più
 * tardi", né il tocco fuori portano via dalla pagina. Prima "Più tardi"
 * portava su Oggi con il profilo ancora da finire.
 */
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name === "telefono-new-york", "Basta un telefono e un computer.");
});

const prisma = new PrismaClient();
test.afterAll(() => prisma.$disconnect());

async function newProfessional(page: Page, suffix: string, imageUrl?: string) {
  const stamp = `${Date.now()}${suffix}`;
  const user = await prisma.user.create({
    data: {
      role: "PROFESSIONAL",
      email: `pro-meta-${stamp}@test.it`,
      name: "Sara",
      surname: "Prova",
      phone: `+3934${stamp.slice(-8)}`,
      emailVerifiedAt: new Date(),
      legalConsentAt: new Date(),
      signupCategorySlugs: ["elettricista"],
      // Come la foto di Google: il primo profilo parte da quella dell'account.
      imageUrl,
    },
  });
  const token = testToken(user.id);
  await page.addInitScript(
    ([origin, value]) => {
      if (window.location.origin !== origin) return;
      localStorage.setItem("cookie-consent-v1", "denied");
      localStorage.setItem("professionisti_token", value);
    },
    [new URL(WEB_URL).origin, token] as const,
  );
  await page.goto("/dashboard/profilo");
  await expect(page.getByRole("heading", { name: "Ora il tuo profilo pubblico" })).toBeVisible();
  await page.getByLabel("Nome attività").fill(`Elettrica Meta ${stamp.slice(-4)}`);
  const city = page.getByRole("combobox", { name: "Città" }).or(page.getByLabel("Città", { exact: true })).first();
  await city.fill("Bari");
  await city.press("Escape");
}

test("il primo profilo salvato a metà resta aperto e dice cosa manca", async ({ page }) => {
  await newProfessional(page, "1");
  // Mentre si crea il profilo la barra non suona come un allarme.
  await expect(page.getByText("Puoi salvare anche a metà e continuare dopo")).toBeVisible();
  await expect(page.getByText("Modifiche non salvate")).toHaveCount(0);
  await page.getByRole("button", { name: "Salva profilo" }).last().click();

  const saved = page.getByRole("dialog", { name: "Profilo salvato" });
  await expect(saved).toBeVisible();
  await expect(saved).toContainText("Ti mancano ancora: foto, presentazione e prestazioni.");
  await saved.getByRole("button", { name: "Continua il profilo" }).click();

  await expect(saved).toBeHidden();
  await expect(page).toHaveURL(/\/dashboard\/profilo/);
  await expect(page.getByRole("status").filter({ hasText: "Profilo salvato, puoi continuare a completarlo" })).toBeVisible();
  // Il modulo è ancora aperto, con quello che si era scritto: si continua da lì.
  await expect(page.getByLabel("Nome attività")).toHaveValue(/Elettrica Meta/);
  await expect(page.getByLabel("Presentazione")).toBeVisible();
});

for (const way of ["tocco fuori", "Esc"] as const) {
  test(`${way} sul popup lascia sul profilo`, async ({ page }) => {
    await newProfessional(page, way === "Esc" ? "2" : "3");
    await page.getByLabel("Presentazione").fill("Impianti elettrici civili, quadri e prese, interventi rapidi in giornata.");
    await page.getByRole("button", { name: "Salva profilo" }).last().click();

    const saved = page.getByRole("dialog", { name: "Profilo salvato" });
    await expect(saved).toBeVisible();
    await expect(saved).toContainText("Ti mancano ancora: foto e prestazioni.");
    if (way === "Esc") await page.keyboard.press("Escape");
    // Tocco sullo sfondo scuro, fuori dalla finestra.
    else await page.mouse.click(5, 5);
    await expect(saved).toBeHidden();
    await expect(page).toHaveURL(/\/dashboard\/profilo/);
    await expect(page.getByLabel("Presentazione")).toHaveValue(/Impianti elettrici/);
  });
}

test("con il profilo completo resta Più tardi, e lascia sul profilo", async ({ page }) => {
  await newProfessional(page, "4", "https://res.cloudinary.com/demo/image/upload/sample.jpg");
  await page.getByLabel("Presentazione").fill("Impianti elettrici civili, quadri e prese, interventi rapidi in giornata.");
  await page.locator("#profilo-prestazioni").getByRole("button", { name: /^Aggiungi / }).first().click();
  await page.getByRole("button", { name: "Salva profilo" }).last().click();

  const saved = page.getByRole("dialog", { name: "Profilo salvato" });
  await expect(saved).toBeVisible();
  await expect(saved).not.toContainText("Ti mancano");
  await expect(saved.getByRole("button", { name: "Controlla gli orari" })).toBeVisible();
  await saved.getByRole("button", { name: "Più tardi" }).click();
  await expect(saved).toBeHidden();
  await expect(page).toHaveURL(/\/dashboard\/profilo/);
  await expect(page.getByRole("status").filter({ hasText: "Profilo salvato, puoi continuare a completarlo" })).toBeVisible();
});
