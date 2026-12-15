import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { WEB_URL } from "../fixtures/env";
import { testToken } from "../fixtures/preventivi";

/**
 * "Profilo a metà" in Oggi (docs/changelog/2026-12-15-oggi-profilo-a-meta.md,
 * richiesta di Luca): finché mancano foto, presentazione o prestazioni Oggi lo
 * dice, e il pulsante porta alla prima parte che manca. Prima chi usciva dal
 * profilo a metà non lo ritrovava da nessuna parte.
 */
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name === "telefono-new-york", "Basta un telefono e un computer.");
});

const prisma = new PrismaClient();
test.afterAll(() => prisma.$disconnect());

async function professionalWithProfile(page: Page, suffix: string, extra: { imageUrl?: string; bio?: string; service?: boolean } = {}) {
  const stamp = `${Date.now()}${suffix}`;
  const user = await prisma.user.create({
    data: {
      role: "PROFESSIONAL",
      email: `pro-oggi-meta-${stamp}@test.it`,
      name: "Gino",
      surname: "Prova",
      phone: `+3935${stamp.slice(-8)}`,
      emailVerifiedAt: new Date(),
      legalConsentAt: new Date(),
      signupCategorySlugs: ["idraulico"],
      imageUrl: extra.imageUrl,
    },
  });
  await page.addInitScript(
    ([origin, value]) => {
      if (window.location.origin !== origin) return;
      localStorage.setItem("cookie-consent-v1", "denied");
      localStorage.setItem("professionisti_token", value);
    },
    [new URL(WEB_URL).origin, testToken(user.id)] as const,
  );
  // Il profilo si crea come lo crea la persona: dal modulo, salvato a metà.
  await page.goto("/dashboard/profilo");
  await expect(page.getByRole("heading", { name: "Ora il tuo profilo pubblico" })).toBeVisible();
  await page.getByLabel("Nome attività").fill(`Idraulica Meta ${stamp.slice(-4)}`);
  const city = page.getByRole("combobox", { name: "Città" }).or(page.getByLabel("Città", { exact: true })).first();
  await city.fill("Torino");
  await city.press("Escape");
  if (extra.bio) await page.getByLabel("Presentazione").fill(extra.bio);
  if (extra.service) await page.locator("#profilo-prestazioni").getByRole("button", { name: /^Aggiungi / }).first().click();
  await page.getByRole("button", { name: "Salva profilo" }).last().click();
  await expect(page.getByRole("dialog", { name: "Profilo salvato" })).toBeVisible();
  await page.goto("/dashboard");
}

/** La parte giusta si vede intera, sotto l'indice del profilo che resta fermo in alto. */
async function expectBelowIndex(page: Page, target: ReturnType<Page["locator"]>) {
  await page.waitForTimeout(400);
  const indexBottom = await page.locator("[data-barra-ferma]").first().evaluate((el) => el.getBoundingClientRect().bottom);
  const box = await target.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.y).toBeGreaterThanOrEqual(indexBottom - 1);
  expect(box!.y + box!.height).toBeLessThanOrEqual(page.viewportSize()!.height);
}

test("Oggi dice cosa manca del profilo e porta alla prima parte", async ({ page }) => {
  await professionalWithProfile(page, "1");
  const notice = page.getByRole("region", { name: "Profilo a metà" });
  await expect(notice).toContainText("Ti mancano foto, presentazione e prestazioni");
  await notice.getByRole("link", { name: "Continua il profilo" }).click();
  await expect(page).toHaveURL(/\/dashboard\/profilo\?campo=foto/);
  await expect(page.getByRole("heading", { name: "Modifica profilo" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Carica immagine" })).toBeInViewport();
  await expectBelowIndex(page, page.getByRole("button", { name: "Carica immagine" }));
});

test("con la foto il pulsante porta alla presentazione, con il cursore dentro", async ({ page }) => {
  await professionalWithProfile(page, "2", { imageUrl: "https://res.cloudinary.com/demo/image/upload/sample.jpg" });
  const notice = page.getByRole("region", { name: "Profilo a metà" });
  await expect(notice).toContainText("Ti mancano presentazione e prestazioni");
  await notice.getByRole("link", { name: "Continua il profilo" }).click();
  await expect(page).toHaveURL(/campo=presentazione/);
  await expect(page.getByLabel("Presentazione")).toBeFocused();
  // Luca (iPhone): si apriva su "Esperienza e affidabilità", con la scritta
  // "Presentazione" nascosta sotto l'indice fisso in alto.
  await expectBelowIndex(page, page.getByText("Presentazione", { exact: true }).first());
});

test("con foto, presentazione e una prestazione il riquadro non c'è", async ({ page }) => {
  await professionalWithProfile(page, "3", {
    imageUrl: "https://res.cloudinary.com/demo/image/upload/sample.jpg",
    bio: "Riparazioni idrauliche, caldaie e perdite, interventi in giornata.",
    service: true,
  });
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("region", { name: "Profilo a metà" })).toHaveCount(0);
});
