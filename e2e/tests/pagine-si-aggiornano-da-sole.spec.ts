import { expect, test } from "@playwright/test";
import { API_URL } from "../fixtures/env";

/**
 * Pagine che aspettano qualcosa da un'altra persona o da un altro servizio
 * (docs/changelog/2026-12-15-pagine-che-si-aggiornano.md): con una notifica,
 * tornando sulla scheda o ogni due minuti rileggono i loro dati, senza che si
 * debba ricaricare a mano. Qui si torna sulla scheda e si controlla che la
 * pagina chieda di nuovo i dati all'API.
 */
const PAGES: { path: string; api: string }[] = [
  { path: "/dashboard/abbonamento", api: "/professionals/me/subscription" },
  { path: "/dashboard/recensioni", api: "/reviews/received" },
  { path: "/dashboard/documenti", api: "/documents" },
  { path: "/dashboard/clienti", api: "/professional-clients/me" },
  { path: "/dashboard/fiscale", api: "/professionals/me/verification" },
  { path: "/dashboard/fiscale/pagamenti", api: "/professionals/me/verification" },
  { path: "/segnalazioni", api: "/reports/mine" },
];

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un dispositivo: si prova il rilettura dei dati, non l'aspetto.");
});

for (const { path, api } of PAGES) {
  test(`${path} si rilegge tornando sulla scheda`, async ({ page }) => {
    let calls = 0;
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (request.method() === "GET" && `${url.origin}${url.pathname}` === `${API_URL}${api}`) calls += 1;
    });
    await page.goto(path);
    await expect.poll(() => calls).toBeGreaterThan(0);
    await page.waitForLoadState("networkidle");
    const before = calls;
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect.poll(() => calls).toBeGreaterThan(before);
  });
}
