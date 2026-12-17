import { expect, test, type Page } from "@playwright/test";
import { API_URL } from "../fixtures/env";

/**
 * Verifica fatta dal legale rappresentante con il link
 * (docs/changelog/2026-12-15-verifica-legale-pagina-ferma.md): quando lui
 * finisce dal suo telefono, la pagina "Verifica identità" dell'azienda,
 * rimasta aperta sul "Link pronto", passa da sola a "Identità verificata".
 * Prima arrivava il popup ma la pagina restava ferma fino a un ricaricamento.
 * Lo stato dell'API è finto: qui conta solo che la pagina lo rilegga.
 */
type SavedLink = { url: string; createdAt: string; expiresAt: string } | null;

function status(verified: boolean, representativeLink: SavedLink = null) {
  return {
    isBusiness: true,
    representativeName: "Marco Rossi",
    representativeLink,
    fiscalDataComplete: true,
    fiscalMissing: [],
    taxIdState: "OK",
    taxIdChecks: [],
    identity: {
      available: true,
      status: verified ? "APPROVED" : "NOT_STARTED",
      reason: null,
      updatedAt: null,
      standby: false,
      canStart: !verified,
      blockedReason: null,
      renewal: false,
      manualAvailable: false,
      manualReview: false,
    },
    verified,
    publicVisible: true,
    canSendQuotes: verified,
  };
}

async function fakeVerification(page: Page, saved: SavedLink = null) {
  const state = { verified: false };
  await page.route(`${API_URL}/professionals/me/verification`, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(status(state.verified, saved)) }),
  );
  await page.route(`${API_URL}/professionals/me/verification/representative-link`, (route) =>
    route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({ url: "http://localhost:3000/verifica-legale/prova", expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(), name: "Marco Rossi" }),
    }),
  );
  return state;
}

test("finita la verifica del legale rappresentante, la pagina mostra l'esito senza ricaricarla", async ({ page }) => {
  const state = await fakeVerification(page);
  await page.goto("/dashboard/verifica-identita");
  await page.getByRole("button", { name: "Manda il link a Marco" }).click();
  await expect(page.getByText("Link pronto: mandalo a Marco Rossi")).toBeVisible();

  // Marco finisce dal suo telefono; qui si torna sulla scheda (come dopo aver mandato il link su WhatsApp).
  state.verified = true;
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

  await expect(page.getByText("Il tuo profilo mostra il bollino Verificato e puoi inviare preventivi ai clienti.")).toBeVisible();
  await expect(page.getByText("Link pronto: mandalo a Marco Rossi")).toHaveCount(0);
});

test("il link già creato si rivede dopo un ricaricamento, con la data e Copia di nuovo", async ({ page }) => {
  await fakeVerification(page, {
    url: "http://localhost:3000/verifica-legale/link-di-prima",
    createdAt: "2026-12-15T12:00:00Z",
    expiresAt: "2026-12-22T12:00:00Z",
  });
  await page.goto("/dashboard/verifica-identita");
  await expect(page.getByText("Link per Marco Rossi creato il 15 dicembre")).toBeVisible();
  await expect(page.getByText("http://localhost:3000/verifica-legale/link-di-prima")).toBeVisible();
  await expect(page.getByText("Vale fino al 22 dicembre.", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Copia di nuovo" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Manda il link a Marco" })).toHaveCount(0);
});
