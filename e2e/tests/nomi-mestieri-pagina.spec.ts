import { expect, test, type Page } from "@playwright/test";

/**
 * Il nome di un mestiere scritto nella barra di ricerca ("parquettista",
 * "colf", "serramentista") porta alla pagina del mestiere, come "Idraulico";
 * prima andava ai risultati per problema (scelta 8 di Luca del 15/12/2026,
 * docs/changelog/2026-12-17-nomi-dei-mestieri-pagina.md). Un problema scritto
 * e un nome con più mestieri ("termoidraulico") restano ai risultati per problema.
 */
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia" && testInfo.project.name !== "computer-tokyo", "Un giro su telefono e uno su computer.");
});

const field = (page: Page) => page.getByRole("combobox", { name: "Cosa è successo?" });

async function search(page: Page, query: string, city?: string) {
  await page.goto("/");
  await field(page).click();
  await field(page).fill(query);
  if (city) {
    const cityField = page.getByRole("combobox", { name: "Città" }).first();
    await cityField.fill(city);
    await page.getByRole("option", { name: new RegExp(`^${city}`) }).first().click();
  }
  await page.getByRole("button", { name: "Cerca", exact: true }).first().click();
}

test("«parquettista» apre la pagina di Falegname e parquet", async ({ page }) => {
  await search(page, "parquettista");
  await expect(page).toHaveURL(/\/cerca\/falegname(\?|$)/);
});

test("«colf» con la città apre la pagina delle pulizie in quella città", async ({ page }) => {
  await search(page, "colf", "Ancona");
  await expect(page).toHaveURL(/\/cerca\/pulizie\/ancona(\?|$)/);
});

test("mentre si scrive «serramentista» l'elenco propone il mestiere, non «Ti serve»", async ({ page }) => {
  await page.goto("/");
  await field(page).click();
  await field(page).fill("serramentista");
  const option = page.getByRole("option", { name: /Infissi e serramenti/ }).first();
  await expect(option).toBeVisible();
  await expect(page.getByRole("option", { name: /Ti serve/ })).toHaveCount(0);
  await expect(option).toContainText("Fa anche il serramentista");
  await option.click();
  await page.getByRole("button", { name: "Cerca", exact: true }).first().click();
  await expect(page).toHaveURL(/\/cerca\/infissi(\?|$)/);
});

test("un problema scritto e «termoidraulico» restano ai risultati per problema", async ({ page }) => {
  await search(page, "il rubinetto gocciola");
  await expect(page).toHaveURL(/\/cerca\?.*problema=/);
  await search(page, "termoidraulico");
  await expect(page).toHaveURL(/\/cerca\?.*problema=termoidraulico/);
});
