import { expect, test } from "@playwright/test";

/**
 * Numero REA solo per l'azienda italiana
 * (docs/changelog/2026-12-15-rea-solo-aziende-italiane.md): Privato e
 * Professionista con P.IVA non lo vedono, l'azienda lo vede con la riga
 * "Lo trovi nella visura camerale, es. LT-123456", un'azienda con la sede
 * all'estero lo vede facoltativo, senza la sigla di una provincia italiana.
 */
test("il numero REA si chiede solo all'azienda, obbligatorio solo in Italia", async ({ page }) => {
  await page.goto("/dashboard/fiscale");
  const cambia = page.getByRole("button", { name: "Cambia" });
  if (await cambia.isVisible().catch(() => false)) await cambia.click();

  await page.getByRole("button", { name: "Privato, senza Partita IVA" }).click();
  await expect(page.getByLabel("Numero REA")).toHaveCount(0);
  await page.getByRole("button", { name: "Con Partita IVA" }).click();
  await expect(page.getByLabel("Numero REA")).toHaveCount(0);

  await page.getByRole("button", { name: "Azienda" }).click();
  const rea = page.getByLabel("Numero REA");
  await expect(rea).toBeVisible();
  await expect(page.getByText("Lo trovi nella visura camerale, es. LT-123456.")).toBeVisible();
  await rea.fill("XX-123");
  await expect(page.getByText("XX non è la sigla di una provincia: controlla la visura camerale.")).toBeVisible();
  await rea.fill("LT-123456");
  await expect(page.getByText("Lo trovi nella visura camerale, es. LT-123456.")).toBeVisible();
  if (process.env.ANTEPRIME_DIR) await page.screenshot({ path: `${process.env.ANTEPRIME_DIR}/rea-italia-${test.info().project.name}.png`, fullPage: true });

  await page.getByRole("button", { name: "La sede è fuori dall'Italia?" }).click();
  await expect(page.getByLabel("Numero REA")).toHaveCount(0);
  await expect(page.getByText("Numero nel registro delle imprese (se ce l'hai)")).toBeVisible();
  await expect(page.getByText("Lo trovi nella visura camerale, es. LT-123456.")).toHaveCount(0);
  if (process.env.ANTEPRIME_DIR) await page.screenshot({ path: `${process.env.ANTEPRIME_DIR}/rea-estero-${test.info().project.name}.png`, fullPage: true });
});
