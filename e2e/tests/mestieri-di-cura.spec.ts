import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { API_URL } from "../fixtures/env";
import { COMPUTER, PHONE, createClient, createProfessional, pageAsClient, testToken } from "../fixtures/preventivi";

/**
 * Babysitter e Dogsitter, prima parte
 * (docs/changelog/2026-12-17-babysitter-casellario-in-regola.md): riga sotto
 * "Verificato" e casellario dichiarato sul profilo della babysitter, pagina
 * "Come pagare in regola la babysitter", punto 14 dei Termini e pensione per
 * cani solo con la dichiarazione delle autorizzazioni.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: telefono e computer si provano qui dentro.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

const seriousOnly = (violations: { impact?: string | null }[]) => violations.filter((v) => v.impact === "critical" || v.impact === "serious");

async function careWorker(name: string, slug: "babysitter" | "dogsitter", installerQualifications: string[] = []) {
  const pro = await createProfessional(prisma, name, slug);
  await prisma.professionalProfile.update({ where: { id: pro.id }, data: { installerQualifications } });
  await prisma.professionalFiscalProfile.create({ data: { professionalProfileId: pro.id, entityType: "PRIVATE_INDIVIDUAL", fiscalFirstName: "Giulia", fiscalLastName: "Prova" } });
  return pro;
}

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`profilo della babysitter: casellario dichiarato e riga sul controllo (${device})`, async ({ browser }, testInfo) => {
    const client = await createClient(prisma);
    const sitter = await careWorker(`Giulia Bimbi ${device}`, "babysitter", ["casellario", "primo-soccorso-pediatrico"]);
    const page = await pageAsClient(browser, client.id, size);
    await page.goto(`/professionista/${sitter.id}`);
    const note = page.getByTestId("babysitter-verificato");
    await expect(note).toContainText("Il certificato del casellario giudiziale chiedilo tu al primo incontro.");
    await expect(note.getByRole("link", { name: "Come pagare in regola la babysitter" })).toHaveAttribute("href", "/babysitter-in-regola");
    await expect(page.getByText("Dichiara di avere il certificato del casellario giudiziale, fatto da meno di 6 mesi", { exact: false })).toBeVisible();
    await expect(page.getByText("Corso di primo soccorso pediatrico (dichiarato)", { exact: false })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await note.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`profilo-babysitter-${device}.png`) });
    const axe = await new AxeBuilder({ page }).analyze();
    expect(seriousOnly(axe.violations)).toEqual([]);

    // Un dogsitter non ha la riga.
    const dogs = await careWorker(`Marco Cani ${device}`, "dogsitter");
    await page.goto(`/professionista/${dogs.id}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByTestId("babysitter-verificato")).toHaveCount(0);
    await page.context().close();
  });

  test(`pagina "Come pagare in regola la babysitter" (${device})`, async ({ browser }, testInfo) => {
    const client = await createClient(prisma);
    const page = await pageAsClient(browser, client.id, size);
    await page.goto("/babysitter-in-regola");
    await expect(page.getByRole("heading", { level: 1, name: "Come pagare in regola la babysitter" })).toBeVisible();
    for (const heading of ["1. Per poche ore: Libretto Famiglia", "2. Se lavora per te in modo stabile: contratto di lavoro domestico", "3. Se ha la partita IVA: la fattura"]) {
      await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    }
    await expect(page.getByText("2500 €", { exact: false }).first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`babysitter-in-regola-${device}.png`), fullPage: true });
    const axe = await new AxeBuilder({ page }).analyze();
    expect(seriousOnly(axe.violations)).toEqual([]);
    await page.context().close();
  });
}

test("Termini: punto 14 sulla cura di bambini e animali", async ({ browser }) => {
  const client = await createClient(prisma);
  const page = await pageAsClient(browser, client.id, PHONE);
  await page.goto("/termini#cura");
  const section = page.locator("#cura");
  await expect(section.getByText("non controlliamo i precedenti penali", { exact: false })).toBeVisible();
  await expect(section.getByRole("link", { name: "come pagare in regola la babysitter" })).toHaveAttribute("href", "/babysitter-in-regola");
  await expect(page.locator("#versioni").getByText("Dal 17 dicembre 2026", { exact: false })).toBeVisible();
  await page.context().close();
});

test("pensione per cani: il profilo non si salva senza la dichiarazione delle autorizzazioni", async () => {
  const dogs = await careWorker("Marco Pensione", "dogsitter");
  const save = (installerQualifications: string[]) =>
    fetch(`${API_URL}/professionals/me`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${testToken(dogs.userId)}` },
      body: JSON.stringify({
        categorySlugs: ["dogsitter"],
        businessName: "Marco Pensione",
        city: "Latina",
        latitude: 41.4677,
        longitude: 12.9036,
        subTags: ["pensione-cani"],
        installerQualifications,
        profileDeclarationAccepted: true,
      }),
    });
  const refused = await save([]);
  expect(refused.status).toBe(400);
  expect(await refused.text()).toContain("Per offrire la pensione per cani");
  const saved = await save(["pensione-autorizzata"]);
  expect(saved.status, await saved.clone().text()).toBeLessThan(300);
  const profile = await prisma.professionalProfile.findUniqueOrThrow({ where: { id: dogs.id } });
  expect(profile.subTags).toEqual(["pensione-cani"]);
  expect(profile.installerQualifications).toEqual(["pensione-autorizzata"]);
});

test("il mio profilo da dogsitter: con \"Pensione per cani\" la riga sta sotto la casella delle autorizzazioni", async ({ browser }, testInfo) => {
  const dogs = await careWorker("Marco Cuccia", "dogsitter");
  await prisma.professionalProfile.update({ where: { id: dogs.id }, data: { subTags: ["pensione-cani"] } });
  const page = await pageAsClient(browser, dogs.userId, PHONE);
  await page.goto("/dashboard/profilo");
  const hint = page.getByTestId("pensione-serve-dichiarazione");
  await expect(hint).toHaveText(/Hai scelto "Pensione per cani": per salvare il profilo spunta questa casella/);
  // Niente esempio da impiantista nel campo libero.
  await expect(page.getByRole("textbox", { name: "Certificazioni e qualifiche" })).toHaveAttribute("placeholder", /primo soccorso veterinario/);
  await hint.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("pensione-riga-sotto-casella-telefono.png") });
  await page.getByRole("checkbox", { name: /Per ospitare cani a casa mia/ }).click();
  await expect(hint).toHaveCount(0);
  await page.context().close();
});
