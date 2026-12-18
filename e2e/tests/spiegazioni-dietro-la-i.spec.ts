import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@professionisti/database";

/**
 * Spiegazioni dietro la "i" (docs/changelog/2026-12-17-spiegazioni-dietro-la-i.md,
 * scelta di Luca del 17/12/2026): sotto una voce resta una riga breve, il "come
 * funziona" si apre toccando la "i" o con la tastiera, mai passando col mouse.
 * Il fumetto prende il fuoco (il lettore di schermo lo legge), Esc lo chiude e
 * il fuoco torna sulla "i". Ogni riga segnata come breve sta nel limite di
 * parole del glossario (docs/glossario.md, "Righe sempre visibili").
 */
const RIGA_BREVE_MAX_PAROLE = 20;
const prisma = new PrismaClient();
const ids = { privato: "" };
const PRIVATE_NOTE = "Lavora come privato, non come professionista: i diritti del consumatore (per esempio il recesso) non si applicano ai lavori fatti con questa persona.";

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name === "telefono-new-york", "Il fuso non cambia le spiegazioni: bastano un telefono e un computer.");
});

test.beforeAll(async () => {
  const stamp = Date.now();
  const passwordHash = await bcrypt.hash("Password123!", 10);
  const category = await prisma.category.findFirstOrThrow({ where: { slug: "idraulico" } });
  const user = await prisma.user.create({
    data: { role: "PROFESSIONAL", email: `info-privato-${stamp}@test.it`, passwordHash, name: "Anna Verdi", emailVerifiedAt: new Date(), legalConsentAt: new Date() },
  });
  const profile = await prisma.professionalProfile.create({
    data: {
      userId: user.id,
      categoryId: category.id,
      businessName: "Anna Verdi Idraulica",
      city: "Latina",
      latitude: 41.4677,
      longitude: 12.9036,
      verified: false,
      // Dati fiscali compilati: il profilo resta pubblico anche dove i pagamenti online sono accesi (publicVisibilityWhere).
      fiscalProfile: { create: { entityType: "PRIVATE_INDIVIDUAL", fiscalFirstName: "Anna", fiscalLastName: "Verdi", fiscalDataCompleteAt: new Date() } },
    },
  });
  ids.privato = profile.id;
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

const parole = (text: string) => (text.match(/[\p{L}\p{N}€%']+/gu) ?? []).length;

/** Ogni riga breve della pagina sta nel limite (il testo della "i" non conta: è nascosto finché non si apre). */
async function righeBrevi(page: Page) {
  const righe = await page.locator("[data-riga-breve]").evaluateAll((els) => els.map((el) => (el as HTMLElement).innerText));
  expect(righe.length).toBeGreaterThan(0);
  for (const riga of righe) expect(parole(riga), riga).toBeLessThanOrEqual(RIGA_BREVE_MAX_PAROLE);
}

test("profilo di un privato: riga breve sempre scritta, il resto nella i", async ({ page }, testInfo) => {
  await page.goto(`/professionista/${ids.privato}`);
  await expect(page.locator("[data-riga-breve]", { hasText: "Lavora da privato: i diritti del consumatore non valgono." })).toBeVisible();
  await righeBrevi(page);
  const info = page.getByRole("button", { name: "Più informazioni: cosa vuol dire lavorare da privato" });
  await expect(info).toHaveAttribute("aria-expanded", "false");
  // Il testo intero non è nella pagina finché non si apre.
  await expect(page.getByText(PRIVATE_NOTE)).toHaveCount(0);

  if (testInfo.project.name === "computer-tokyo") {
    // Passare col mouse non apre niente: si apre solo col clic.
    await info.hover();
    await page.waitForTimeout(400);
    await expect(page.getByRole("dialog", { name: "Privato" })).toHaveCount(0);
  }

  await info.click();
  const pop = page.getByRole("dialog", { name: "Privato" });
  await expect(pop).toContainText(PRIVATE_NOTE);
  await expect(pop).toBeFocused();
  await expect(info).toHaveAttribute("aria-expanded", "true");
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe.violations.filter((v) => v.impact === "critical" || v.impact === "serious")).toEqual([]);

  // Esc chiude e il fuoco torna sulla "i".
  await page.keyboard.press("Escape");
  await expect(pop).toHaveCount(0);
  await expect(info).toBeFocused();

  // Da tastiera: Invio apre, Tab porta a "Scopri di più" e poi a "Chiudi", Tab dopo l'ultimo chiude e torna alla "i".
  await page.keyboard.press("Enter");
  await expect(pop).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(pop.getByRole("link", { name: "Scopri di più" })).toBeFocused();
  await expect(pop.getByRole("link", { name: "Scopri di più" })).toHaveAttribute("href", "/termini#recesso");
  await page.keyboard.press("Tab");
  await expect(pop.getByRole("button", { name: "Chiudi" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(pop).toHaveCount(0);
  await expect(info).toBeFocused();

  // La x "Chiudi" si vede e chiude (senza, chi usa VoiceOver non sapeva come uscire: prova alla cieca).
  await info.click();
  await pop.getByRole("button", { name: "Chiudi" }).click();
  await expect(pop).toHaveCount(0);
  await expect(info).toBeFocused();

  // Toccare fuori chiude.
  await info.click();
  await expect(pop).toBeVisible();
  await page.getByRole("heading", { name: "Anna Verdi Idraulica" }).click();
  await expect(pop).toHaveCount(0);
});

test("richiesta di preventivo: chi vede le foto resta scritto, come caricarle nella i", async ({ page }) => {
  await page.goto("/preventivo?categoria=idraulico");
  await expect(page.locator("[data-riga-breve]", { hasText: "Non fotografare numeri di telefono, documenti o persone: le foto le vedono i professionisti che ricevono la richiesta." })).toBeVisible();
  await righeBrevi(page);
  const info = page.getByRole("button", { name: "Più informazioni: come fare foto e video" });
  await info.click();
  const pop = page.getByRole("dialog", { name: "Foto e video" });
  await expect(pop).toContainText("I video al massimo 1 minuto.");
  // Il tocco sulla "i" non fa partire la scelta delle foto né altro del modulo.
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(pop).toHaveCount(0);
});
