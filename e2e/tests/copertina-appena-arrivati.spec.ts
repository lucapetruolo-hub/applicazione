import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";

/**
 * Copertina in alto nelle schede di "Appena arrivati" della home (richiesta
 * di Luca del 20/12/2026, docs/changelog/2026-12-20-copertina-appena-arrivati.md):
 * chi ha scelto una copertina la vede al posto del colore del mestiere, chi non
 * l'ha scelta tiene il colore di sempre, e le schede dei risultati di ricerca
 * restano senza copertina (PR #363).
 */
const prisma = new PrismaClient();
const stamp = Date.now();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name === "telefono-new-york", "Il fuso orario non cambia la copertina: bastano telefono e computer.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

async function createVisiblePro(businessName: string, slug: string, cover: { coverPreset?: string }, tag: string) {
  const category = await prisma.category.findFirstOrThrow({ where: { slug } });
  const user = await prisma.user.create({
    data: {
      role: "PROFESSIONAL",
      email: `pro-copertina-${tag}-${stamp}@test.it`,
      name: "Carla",
      surname: "Prova",
      emailVerifiedAt: new Date(),
      legalConsentAt: new Date(),
    },
  });
  await prisma.professionalProfile.create({
    data: {
      userId: user.id,
      categoryId: category.id,
      businessName,
      city: "Perugia",
      latitude: 43.1107,
      longitude: 12.3908,
      bio: "Impianti e quadri elettrici.",
      ...cover,
      services: { create: [{ name: "Sostituzione presa", priceMinEurCents: 4000 }] },
      fiscalProfile: { create: { entityType: "PRIVATE_INDIVIDUAL", fiscalFirstName: "Carla", fiscalLastName: "Prova" } },
    },
  });
}

test("Appena arrivati: copertina scelta in alto, colore del mestiere per chi non l'ha", async ({ page }, testInfo) => {
  const tag = testInfo.project.name;
  const withCover = `Con Copertina Falegnameria ${tag} ${stamp}`;
  const withoutCover = `Colore Pieno Elettrica ${tag} ${stamp}`;
  await createVisiblePro(withoutCover, "elettricista", {}, `senza-${tag}`);
  // Falegname: il mestiere ha il nome lungo ("Falegname e parquettista").
  await createVisiblePro(withCover, "falegname", { coverPreset: "falegname-2" }, `con-${tag}`);

  await page.goto("/");
  const card = page.locator("[data-new-profile-card]", { hasText: withCover });
  await card.scrollIntoViewIfNeeded();
  const cover = card.locator("img.npc-cover");
  await expect(cover).toHaveAttribute("src", "/copertine/falegname-2-480.webp");
  // Decorativa: il lettore di schermo non la legge, nome e mestiere sono già scritti.
  await expect(cover).toHaveAttribute("alt", "");
  await expect.poll(() => cover.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  // Il bollino del mestiere resta leggibile sopra la foto e non passa sotto
  // "Da poco sul sito" (prova alla cieca del 20/12: "Falegname e pa…" ci finiva sotto).
  await expect(card.locator(".npc-chip")).toBeVisible();
  const chip = await card.locator(".npc-chip").boundingBox();
  const badge = await card.locator(".npc-new").boundingBox();
  expect(chip!.x + chip!.width).toBeLessThanOrEqual(badge!.x);

  const plain = page.locator("[data-new-profile-card]", { hasText: withoutCover });
  await expect(plain.locator("img.npc-cover")).toHaveCount(0);

  // Risultati di ricerca: nessuna copertina nelle schede (PR #363).
  await page.goto("/cerca/falegname/perugia");
  await expect(page.getByText(withCover).filter({ visible: true }).first()).toBeVisible();
  await expect(page.locator('img[src*="/copertine/"]')).toHaveCount(0);
});
