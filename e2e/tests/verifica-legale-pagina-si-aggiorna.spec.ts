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
function status(verified: boolean) {
  return {
    isBusiness: true,
    representativeName: "Marco Rossi",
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

async function fakeVerification(page: Page) {
  const state = { verified: false };
  await page.route(`${API_URL}/professionals/me/verification`, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(status(state.verified)) }),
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

  await expect(page.getByText("Il tuo profilo mostra il badge Verificato e puoi inviare preventivi ai clienti.")).toBeVisible();
  await expect(page.getByText("Link pronto: mandalo a Marco Rossi")).toHaveCount(0);
});
