import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { WEB_URL } from "../fixtures/env";
import { testToken } from "../fixtures/preventivi";

/**
 * Zona di lavoro di partenza 35 km, massimo 50, e "Restringi la zona" in Oggi
 * (decisione di Luca del 15/12/2026, docs/changelog/2026-12-15-zona-di-lavoro-35-km.md).
 * Il profilo nasce dal valore di partenza del database (la migrazione), non da
 * un numero scritto nella prova.
 */
const prisma = new PrismaClient();
const ids = { user: "", profile: "" };

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name === "telefono-new-york", "Il fuso non cambia la zona: bastano un telefono e un computer.");
});

test.beforeAll(async () => {
  const stamp = Date.now();
  const category = await prisma.category.findFirstOrThrow({ where: { slug: "idraulico" } });
  const user = await prisma.user.create({
    data: { role: "PROFESSIONAL", email: `pro-zona-${stamp}@test.it`, name: "Marta", surname: "Prova", phone: `+3935${String(stamp).slice(-8)}`, emailVerifiedAt: new Date(), legalConsentAt: new Date() },
  });
  const profile = await prisma.professionalProfile.create({
    data: {
      userId: user.id,
      categoryId: category.id,
      businessName: "Idraulica Marta",
      city: "Latina",
      latitude: 41.4677,
      longitude: 12.9036,
      bio: "Perdite, scarichi e caldaie.",
      services: { create: [{ name: "Riparazione perdita", priceMinEurCents: 6000 }] },
      fiscalProfile: { create: { entityType: "PRIVATE_INDIVIDUAL", fiscalFirstName: "Marta", fiscalLastName: "Prova" } },
    },
  });
  ids.user = user.id;
  ids.profile = profile.id;

  // Richieste chiuse degli ultimi giorni: le lontane (Terracina, Colleferro:
  // oltre 25 km) scadute senza risposta, le vicine (Sezze) diventate lavori.
  const client = await prisma.user.create({
    data: { role: "CLIENT", email: `cliente-zona-${stamp}@test.it`, name: "Giulia", surname: "Bianchi", emailVerifiedAt: new Date(), legalConsentAt: new Date() },
  });
  const request = async (city: string, status: "EXPIRED" | "CONVERTED" | "PENDING") => {
    const created = await prisma.guidedRequest.create({
      data: { clientId: client.id, categoryId: category.id, description: "Perdita sotto il lavandino.", city, serviceMode: "HOME" },
    });
    await prisma.lead.create({ data: { guidedRequestId: created.id, professionalProfileId: profile.id, priceEurCents: 0, status } });
  };
  for (const city of ["Terracina", "Terracina", "Colleferro", "Colleferro", "Terracina"]) await request(city, "EXPIRED");
  for (const city of ["Sezze", "Sezze", "Sezze"]) await request(city, "CONVERTED");
  // Una ancora da rispondere, vicina: Oggi non è "vuota".
  await request("Sezze", "PENDING");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

async function signIn(page: import("@playwright/test").Page) {
  await page.addInitScript(
    ([origin, value]) => {
      if (window.location.origin !== origin) return;
      localStorage.setItem("cookie-consent-v1", "denied");
      localStorage.setItem("professionisti_token", value);
    },
    [new URL(WEB_URL).origin, testToken(ids.user)] as const,
  );
}

test("profilo nuovo: 35 km di partenza, si vede sotto la città e si arriva fino a 50", async ({ page }, testInfo) => {
  const saved = await prisma.professionalProfile.findUniqueOrThrow({ where: { id: ids.profile }, select: { engagementRadiusKm: true, urgentEngagementRadiusKm: true } });
  expect(saved).toEqual({ engagementRadiusKm: 35, urgentEngagementRadiusKm: 25 });

  await signIn(page);
  await page.goto("/dashboard/profilo");
  const line = page.getByText("Ricevi le richieste dei clienti fino a 35 km da Latina.");
  await expect(line).toBeVisible();
  await line.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.screenshot({ path: testInfo.outputPath(`citta-${testInfo.project.name}.png`) });
  const standard = page.getByLabel("Raggio di ingaggio per le richieste standard, in chilometri");
  await expect(standard).toHaveAttribute("max", "50");
  await expect(standard).toHaveValue("35");

  await page.getByRole("link", { name: "Puoi cambiarlo" }).click();
  await expect(page.getByText("Raggio di ingaggio", { exact: true })).toBeInViewport();
  // Il titolo non resta sotto le barre in alto.
  await page.waitForTimeout(800);
  const titleTop = await page.getByText("Raggio di ingaggio", { exact: true }).evaluate((el) => el.getBoundingClientRect().top);
  expect(titleTop).toBeGreaterThan(60);
  await page.screenshot({ path: testInfo.outputPath(`zona-${testInfo.project.name}.png`) });
});

test("Oggi: le richieste lontane lasciate senza risposta portano a restringere la zona", async ({ page }, testInfo) => {
  await signIn(page);
  await page.goto("/dashboard");
  const hint = page.getByText("Non hai risposto a nessuna delle ultime 5 richieste arrivate da oltre 25 km");
  await expect(hint).toBeVisible();
  await hint.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath(`oggi-${testInfo.project.name}.png`) });
  await page.getByRole("link", { name: "Cambia la zona" }).click();
  await expect(page).toHaveURL(/\/dashboard\/profilo#raggio-di-ingaggio$/);
  await expect(page.getByLabel("Raggio di ingaggio per le richieste standard, in chilometri")).toBeInViewport();
});
