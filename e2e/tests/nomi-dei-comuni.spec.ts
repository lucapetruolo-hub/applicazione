import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { createProfessional } from "../fixtures/preventivi";

/**
 * Il campo città come lo scrive la gente (docs/changelog/2026-12-02-nomi-dei-comuni.md):
 * un comune senza accento porta alla sua pagina, un quartiere o una frazione
 * al suo comune, con una riga che lo dice. Il quartiere è già salvato come se
 * Google l'avesse trovato: nelle prove Google è spento.
 */
test.use({ storageState: { cookies: [], origins: [] } });

const prisma = new PrismaClient();
// Solo lettere: un nome con cifre non è un nome di luogo e non si cerca.
const PLACE = `Lido di Prova ${[...String(Date.now() % 100000)].map((digit) => "abcdefghij"[Number(digit)]).join("")}`;
const KEY = PLACE.toLowerCase();

test.beforeAll(async () => {
  await createProfessional(prisma, `Idraulica Nomi ${Date.now()}`);
  await prisma.placeLookup.upsert({ where: { key: KEY }, create: { key: KEY, comune: "Latina" }, update: { comune: "Latina" } });
});

test.afterAll(async () => {
  await prisma.placeLookup.deleteMany({ where: { key: KEY } });
  await prisma.$disconnect();
});

test("un comune scritto senza accento o con la provincia porta alla sua pagina", async ({ page }) => {
  await page.goto("/cerca/idraulico?citta=Forli");
  await expect(page).toHaveURL(/\/cerca\/idraulico\/forli$/);
  await page.goto("/cerca?citta=latina%20(LT)");
  await expect(page).toHaveURL(/\/cerca\?citta=Latina$/);
});

test("un quartiere porta al suo comune e la pagina lo dice", async ({ page }) => {
  await page.goto(`/cerca/idraulico?citta=${encodeURIComponent(PLACE)}`);
  await expect(page).toHaveURL(/\/cerca\/idraulico\/latina\?luogo=/);
  await expect(page.getByText(`${PLACE} è nel comune di Latina: ti mostriamo chi lavora a Latina.`)).toBeVisible();
});
