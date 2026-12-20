import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@professionisti/database";
import { testToken } from "../fixtures/preventivi";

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
const ids = { privato: "", privatoUtente: "" };
const PRIVATE_NOTE = "Lavora come privato, non come professionista: lo ha dichiarato al momento dell'iscrizione. Per i lavori con questa persona non valgono i diritti del consumatore, come quello di ripensarci (recesso) entro 14 giorni: valgono le regole del Codice civile.";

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
  ids.privatoUtente = user.id;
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
  if (process.env.E2E_SHOTS_DIR) {
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/privato-aperta-${testInfo.project.name}.png` });
  }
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

// Primo gruppo della scelta 4 (docs/changelog/2026-12-18-spiegazioni-sul-posto-nella-i.md): le spiegazioni
// che si aprivano sotto la riga con "Scopri di più" ora sono la stessa "i".
for (const caso of [
  { url: "/dashboard/fiscale/dac7", nome: "cosa comunichiamo al fisco", titolo: "Dati DAC7", testo: "entro il 31 gennaio comunichiamo i compensi" },
  { url: "/dashboard/il-tuo-link", nome: "come funziona il tuo link", titolo: "Come funziona il tuo link", testo: "Vale per i clienti nuovi sul sito." },
  { url: "/dashboard/documenti", nome: "fatture ed estratto", titolo: "Fatture ed estratto", testo: "l'abbonamento lo paghi con la carta" },
]) {
  test(`area del professionista, ${caso.titolo}: la spiegazione è nella i, non sotto la riga`, async ({ page }) => {
    await page.addInitScript((value) => {
      localStorage.setItem("professionisti_token", value);
      localStorage.setItem("cookie-consent-v1", "denied");
    }, testToken(ids.privatoUtente));
    await page.goto(caso.url);
    const trigger = page.getByRole("button", { name: `Più informazioni: ${caso.nome}` });
    await expect(trigger).toBeVisible();
    await righeBrevi(page);
    await expect(page.getByText(caso.testo, { exact: false })).toHaveCount(0);
    await trigger.click();
    const pop = page.getByRole("dialog", { name: caso.titolo });
    await expect(pop).toContainText(caso.testo);
    await page.keyboard.press("Escape");
    await expect(pop).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });
}

// Secondo gruppo (docs/changelog/2026-12-20-spiegazioni-nella-i-gruppo-2.md): la stima dell'imposta del forfettario.
test("entrate e uscite, forfettario: come è calcolata la stima è nella i", async ({ page }, testInfo) => {
  const stamp = Date.now();
  const passwordHash = await bcrypt.hash("Password123!", 10);
  const category = await prisma.category.findFirstOrThrow({ where: { slug: "idraulico" } });
  const user = await prisma.user.create({
    data: { role: "PROFESSIONAL", email: `info-forfettario-${stamp}@test.it`, passwordHash, name: "Bruno Neri", emailVerifiedAt: new Date(), legalConsentAt: new Date() },
  });
  await prisma.professionalProfile.create({
    data: {
      userId: user.id,
      categoryId: category.id,
      businessName: "Bruno Neri Idraulica",
      city: "Latina",
      latitude: 41.4677,
      longitude: 12.9036,
      fiscalProfile: { create: { entityType: "SOLE_PROPRIETOR", chargesVat: false, fiscalFirstName: "Bruno", fiscalLastName: "Neri", fiscalDataCompleteAt: new Date() } },
      cashbookSettings: { create: { taxCoefficient: "COSTRUZIONI", taxRatePercent: 15 } },
    },
  });
  await page.addInitScript((value) => {
    localStorage.setItem("professionisti_token", value);
    localStorage.setItem("cookie-consent-v1", "denied");
  }, testToken(user.id));
  await page.goto("/dashboard/statistiche/entrate-uscite");
  await expect(page.getByRole("heading", { name: /Imposta stimata/ })).toBeVisible();
  await expect(page.getByText("Nel forfettario le spese non abbassano le tasse", { exact: false })).toHaveCount(0);
  // Soldi: i contributi da pagare esclusi dalla stima restano scritti, non nella "i".
  await expect(page.getByText("Non comprende i contributi INPS da pagare.", { exact: false })).toBeVisible();
  // Al posto della formula, quanto mettere da parte ogni 100 € (86% × 15% = 12,90 €, circa 13 €).
  await expect(page.getByText("circa 13 € ogni 100 € incassati.", { exact: false })).toBeVisible();
  const trigger = page.getByRole("button", { name: "Più informazioni: come è calcolata la stima" });
  await trigger.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("stima-imposta.png") });
  await trigger.click();
  const pop = page.getByRole("dialog", { name: "Come è calcolata la stima" });
  await expect(pop).toContainText("li cambi in Impostazioni");
  await page.waitForTimeout(400); // la foto dopo la breve comparsa del fumetto
  await page.screenshot({ path: testInfo.outputPath("stima-imposta-aperta.png") });
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
});
