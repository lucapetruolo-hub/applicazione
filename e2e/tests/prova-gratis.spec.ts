import { expect, test } from "@playwright/test";

/**
 * Il pulsante per iscriversi dei professionisti si chiama "Prova gratis", non
 * "Iscriviti gratis" (Luca, 20/12/2026, docs/changelog/2026-12-20-email-pagamenti.md):
 * i primi mesi sono gratis ma serve la carta e poi l'abbonamento si paga,
 * e "gratis" da solo era letto "gratis per sempre".
 */
// Da visitatore: chi ha già l'account vede "Vai al tuo abbonamento".
test.use({ storageState: { cookies: [], origins: [] } });

for (const device of ["telefono", "computer"] as const) {
  test(`il pulsante per iscriversi dice "Prova gratis" (${device})`, async ({ page }, testInfo) => {
    await page.setViewportSize(device === "telefono" ? { width: 390, height: 844 } : { width: 1280, height: 900 });
    await page.goto("/per-professionisti");
    const signup = page.locator('a[href="/registrati?ruolo=professionista"]');
    // In cima alla pagina, in fondo e nel piè di pagina: sempre lo stesso nome.
    await expect(signup.filter({ hasText: "Prova gratis" }).first()).toBeVisible();
    // Il pulsante grande in cima alla pagina.
    await expect(page.getByRole("button", { name: "Prova gratis" }).first()).toBeVisible();
    // L'ultimo link con questo nome è quello del piè di pagina, colonna "Per i professionisti".
    await expect(page.getByRole("link", { name: "Prova gratis", exact: true }).last()).toHaveAttribute("href", "/registrati?ruolo=professionista");
    expect(await page.getByRole("link", { name: "Prova gratis", exact: true }).count()).toBeGreaterThanOrEqual(2);
    await expect(page.getByText("Iscriviti gratis")).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath(`prova-gratis-per-professionisti-${device}.png`) });

    await page.goto("/per-professionisti/pagamenti");
    await expect(page.getByRole("link", { name: "Prova gratis" }).first()).toBeVisible();
    await expect(page.getByText("Iscriviti gratis")).toHaveCount(0);

    // In home, nella fascia per i professionisti.
    await page.goto("/");
    const band = page.locator('a[href="/registrati?ruolo=professionista"][data-glow-boost]');
    await band.scrollIntoViewIfNeeded();
    await expect(band).toHaveText("Prova gratis");
    await expect(page.getByText("Iscriviti gratis")).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath(`prova-gratis-home-${device}.png`) });
  });
}
