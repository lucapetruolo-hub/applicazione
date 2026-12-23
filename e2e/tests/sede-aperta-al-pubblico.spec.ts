import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { WEB_URL } from "../fixtures/env";
import { testToken } from "../fixtures/preventivi";

/**
 * Sede aperta al pubblico (docs/changelog/2026-12-01-correzioni-security-review.md):
 * l'indirizzo si vede nel profilo pubblico solo se il professionista spunta
 * la casella. Chi lavora da casa resta con la sola città, e l'indirizzo non
 * finisce neanche nel sorgente della pagina.
 */
const prisma = new PrismaClient();
const ids = { office: "", home: "", officeUser: "" };
const OFFICE_ADDRESS = "Via Indipendenza 12";
const HOME_ADDRESS = "Via delle Camelie 38";

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name === "telefono-new-york", "Il fuso non cambia la sede: bastano un telefono e un computer.");
});

test.beforeAll(async () => {
  const stamp = Date.now();
  const category = await prisma.category.findFirstOrThrow({ where: { slug: "idraulico" } });
  const profile = async (key: string, businessName: string, address: string, publicOffice: boolean) => {
    const user = await prisma.user.create({
      data: { role: "PROFESSIONAL", email: `sede-${key}-${stamp}@test.it`, name: businessName, emailVerifiedAt: new Date(), legalConsentAt: new Date() },
    });
    const created = await prisma.professionalProfile.create({
      data: {
        userId: user.id,
        categoryId: category.id,
        businessName,
        city: "Bologna",
        address,
        publicOffice,
        latitude: 44.4991,
        longitude: 11.3428,
        bio: "Perdite, scarichi e caldaie.",
        services: { create: [{ name: "Riparazione perdita", priceMinEurCents: 6000 }] },
        fiscalProfile: { create: { entityType: "PRIVATE_INDIVIDUAL", fiscalFirstName: "Marco", fiscalLastName: "Bianchi" } },
      },
    });
    return { profileId: created.id, userId: user.id };
  };
  const office = await profile("negozio", "Bottega Idraulica Bianchi", OFFICE_ADDRESS, true);
  ids.office = office.profileId;
  ids.officeUser = office.userId;
  ids.home = (await profile("casa", "Luisa Neri Idraulica", HOME_ADDRESS, false)).profileId;
});

test.afterAll(() => prisma.$disconnect());

test.describe("profilo pubblico", () => {
  test.use({ storageState: { cookies: [], origins: [{ origin: WEB_URL, localStorage: [{ name: "cookie-consent-v1", value: "denied" }] }] } });

  test("con la sede aperta al pubblico mostra l'indirizzo, che apre le mappe", async ({ page }, testInfo) => {
    await page.goto(`/professionista/${ids.office}`);
    const office = page.getByRole("link", { name: `Sede aperta al pubblico: ${OFFICE_ADDRESS}` });
    await expect(office).toBeVisible();
    await expect(office).toHaveAttribute("href", /google\.com\/maps\/search/);
    // Anche nei dati per Google (scheda "attività locale").
    const jsonLd = await page.locator('script[type="application/ld+json"]').allTextContents();
    expect(jsonLd.join("")).toContain(`"streetAddress":"${OFFICE_ADDRESS}"`);
    await page.screenshot({ path: testInfo.outputPath("sede-profilo.png") });
  });

  test("senza, l'indirizzo non si vede e non è nel sorgente della pagina", async ({ page }) => {
    await page.goto(`/professionista/${ids.home}`);
    await expect(page.getByRole("heading", { name: "Luisa Neri Idraulica" })).toBeVisible();
    await expect(page.getByText("Sede aperta al pubblico")).toHaveCount(0);
    expect(await page.content()).not.toContain(HOME_ADDRESS);
  });
});

test("nel profilo la casella compare con un indirizzo e cambia la riga sotto", async ({ page }, testInfo) => {
  await page.addInitScript(
    ([origin, value]) => {
      if (window.location.origin !== origin) return;
      localStorage.setItem("cookie-consent-v1", "denied");
      localStorage.setItem("professionisti_token", value);
    },
    [new URL(WEB_URL).origin, testToken(ids.officeUser)] as const,
  );
  await page.goto("/dashboard/profilo");
  const box = page.getByRole("checkbox", { name: /sede aperta al pubblico/ });
  await expect(box).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("Si vede nel tuo profilo pubblico")).toBeVisible();
  await box.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("sede-casella-spuntata.png") });
  await box.click();
  await expect(box).toHaveAttribute("aria-checked", "false");
  await expect(page.getByText("Nessuno vede l'indirizzo: sulla mappa compari a circa 1 km da lì.")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("sede-casella-vuota.png") });
});
