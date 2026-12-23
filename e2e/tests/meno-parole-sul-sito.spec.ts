import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { WEB_URL } from "../fixtures/env";
import { testToken } from "../fixtures/preventivi";

/**
 * Meno parole sul sito (docs/changelog/2026-12-23-meno-parole-sul-sito.md,
 * scelte 1, 2, 3 e 5 di Luca del 23/12/2026): una riga in vista e il resto
 * dietro la "i" o "Tutte le funzioni". Le frasi qui sotto sono quelle corrette
 * dopo la prova alla cieca: "li mostriamo noi" senza dire quando e "vicino a te"
 * (vicino a chi?) erano capite male.
 */
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name === "telefono-new-york", "Basta un telefono e un computer.");
});

const prisma = new PrismaClient();
test.afterAll(() => prisma.$disconnect());

test("Sicurezza: una riga per consiglio, il quando dei contatti in vista", async ({ page }) => {
  await page.goto("/sicurezza");
  const main = page.locator("main");
  await expect(main.getByText("Telefono e indirizzo li mostriamo noi, a preventivo accettato.")).toBeVisible();
  // Il resto sta nelle "i": la pagina resta corta.
  const words = (await main.innerText()).split(/\s+/).filter(Boolean).length;
  expect(words).toBeLessThan(260);
  await main.getByRole("button", { name: /cos'è il phishing/i }).click();
  await expect(page.getByRole("dialog", { name: "Cos'è il phishing" })).toBeVisible();
});

test("Per i professionisti: cinque funzioni in vista, le altre a tocco", async ({ page }) => {
  await page.goto("/per-professionisti");
  const more = page.locator("details.pro-features-more");
  await expect(more.locator("summary")).toHaveText(/Tutte le funzioni \(\d+\)/);
  await expect(more).not.toHaveAttribute("open", "");
  await more.locator("summary").click();
  await expect(more).toHaveAttribute("open", "");
  // "Nessun vincolo" una sola volta, non in ogni livello.
  await expect(page.getByText(/Nessun vincolo, annulli quando vuoi/)).toHaveCount(1);
});

test("Il tuo profilo: la posizione sulla mappa detta giusta", async ({ page }) => {
  const stamp = `${Date.now()}`;
  const user = await prisma.user.create({
    data: {
      role: "PROFESSIONAL",
      email: `pro-meno-parole-${stamp}@test.it`,
      name: "Sara",
      surname: "Prova",
      phone: `+3935${stamp.slice(-8)}`,
      emailVerifiedAt: new Date(),
      legalConsentAt: new Date(),
      signupCategorySlugs: ["idraulico"],
    },
  });
  await page.addInitScript(
    ([origin, value]) => {
      if (window.location.origin !== origin) return;
      localStorage.setItem("cookie-consent-v1", "denied");
      localStorage.setItem("professionisti_token", value);
    },
    [new URL(WEB_URL).origin, testToken(user.id)] as const,
  );
  await page.goto("/dashboard/profilo");
  await expect(page.getByText("La città è obbligatoria, l'indirizzo è facoltativo.")).toBeVisible();
  await expect(page.getByText("Nessuno vede l'indirizzo: sulla mappa compari a circa 1 km da lì.")).toBeVisible();
  // Mai più "esattamente lì" né "vicino a te": sulla mappa la posizione è spostata di circa 1 km.
  await expect(page.getByText(/esattamente lì|vicino a te, mai/)).toHaveCount(0);
});
