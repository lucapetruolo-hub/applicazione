import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { API_URL, WEB_URL } from "../fixtures/env";
import { testToken } from "../fixtures/preventivi";

/**
 * Passaggio tra privato, partita IVA e azienda
 * (docs/changelog/2026-12-22-cambio-tipo-privato-partita-iva.md): avviso
 * prima di salvare, partita IVA aperta anche con lavori in corso e Stripe
 * collegato, chiusa solo con la conferma e senza lavori aperti, e le ricevute
 * dei lavori fatti da privato restano ricevute.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia" && testInfo.project.name !== "computer-tokyo", "Un giro su telefono e uno su computer.");
});
test.afterAll(async () => prisma.$disconnect());

const LETTERS = "ABCDEFGHILMNOPQRSTUVZ";
/** Codice fiscale valido e diverso a ogni giro (uno per account): stessa persona, comune a caso. */
function codiceFiscale(): string {
  const n = Date.now() % 900;
  const base = `RSSMRA${String(60 + (n % 40)).padStart(2, "0")}A${String(1 + (n % 28)).padStart(2, "0")}${LETTERS[n % 12]}${String(100 + n).slice(0, 3)}`;
  const odd: Record<string, number> = { "0": 1, "1": 0, "2": 5, "3": 7, "4": 9, "5": 13, "6": 15, "7": 17, "8": 19, "9": 21 };
  const oddLetters = [1, 0, 5, 7, 9, 13, 15, 17, 19, 21, 2, 4, 18, 20, 11, 3, 6, 8, 12, 14, 16, 10, 22, 25, 24, 23];
  const sum = [...base].reduce((total, char, i) => {
    const even = /\d/.test(char) ? Number(char) : char.charCodeAt(0) - 65;
    return total + (i % 2 === 1 ? even : /\d/.test(char) ? odd[char]! : oddLetters[even]!);
  }, 0);
  return base + String.fromCharCode(65 + (sum % 26));
}

/** Partita IVA valida nella forma, diversa a ogni giro. */
function partitaIva(): string {
  const base = String(Date.now()).slice(-10);
  const sum = [...base].reduce((total, char, i) => {
    const digit = Number(char) * (i % 2 === 1 ? 2 : 1);
    return total + (digit > 9 ? digit - 9 : digit);
  }, 0);
  return base + String((10 - (sum % 10)) % 10);
}

async function professional(entityType: "PRIVATE_INDIVIDUAL" | "SOLE_PROPRIETOR", stripe = false) {
  const stamp = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const category = await prisma.category.findFirstOrThrow({ where: { slug: "idraulico" } });
  const user = (role: "CLIENT" | "PROFESSIONAL", name: string, surname: string) =>
    prisma.user.create({ data: { role, email: `tipo-${role}-${stamp}@test.it`, name, surname, emailVerifiedAt: new Date(), legalConsentAt: new Date() } });
  const pro = await user("PROFESSIONAL", "Mario", "Rossi");
  const client = await user("CLIENT", "Anna", "Bianchi");
  const profile = await prisma.professionalProfile.create({
    data: {
      userId: pro.id,
      categoryId: category.id,
      businessName: "Mario Rossi",
      city: "Pisa",
      latitude: 43.71,
      longitude: 10.4,
      verified: true,
      verifiedAt: new Date(),
      fiscalProfile: {
        create: {
          entityType,
          fiscalFirstName: "Mario",
          fiscalLastName: "Rossi",
          vatNumber: entityType === "SOLE_PROPRIETOR" ? partitaIva() : null,
          chargesVat: entityType === "SOLE_PROPRIETOR" ? false : null,
          taxResidenceCountry: "IT",
          fiscalIdIssuingCountry: "IT",
          registeredCountry: "IT",
          registeredStreet: "Via Roma",
          registeredHouseNumber: "12",
          registeredCity: "Pisa",
          registeredPostalCode: "56125",
          registeredProvince: "PI",
          fiscalDeclarationAcceptedAt: new Date(),
          fiscalDataCompleteAt: new Date(),
          ...(stripe ? { stripeConnectAccountId: `acct_prova_${stamp}`, stripeChargesEnabled: true, stripePayoutsEnabled: true } : {}),
        },
      },
    },
  });
  const token = testToken(pro.id);
  // Il codice fiscale passa dall'API, che lo cifra.
  const cf = codiceFiscale();
  const saved = await fetch(`${API_URL}/professionals/me/fiscal-profile`, { method: "PUT", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ fiscalCodiceFiscale: cf, dateOfBirth: `19${cf.slice(6, 8)}-01-${cf.slice(9, 11)}` }) });
  if (!saved.ok) throw new Error(`Dati fiscali di prova: ${saved.status} ${await saved.text()}`);
  // Il controllo della persona parte da qui: verificata coi dati di adesso.
  await prisma.professionalProfile.update({ where: { id: profile.id }, data: { verified: true, verifiedAt: new Date() } });
  const job = (status: "COMPLETED" | "CONFIRMED", daysFromNow: number) =>
    prisma.booking.create({
      data: {
        clientId: client.id,
        professionalProfileId: profile.id,
        scheduledAt: new Date(Date.now() + daysFromNow * 24 * 3600_000),
        status,
        ...(status === "COMPLETED" ? { professionalCompletedAt: new Date(Date.now() + daysFromNow * 24 * 3600_000), finalAmountEurCents: 10000 } : {}),
      },
    });
  return { token, profileId: profile.id, job };
}

async function open(browser: Browser, token: string): Promise<Page> {
  const context = await browser.newContext({
    ...test.info().project.use,
    storageState: { cookies: [], origins: [{ origin: WEB_URL, localStorage: [{ name: "professionisti_token", value: token }, { name: "cookie-consent-v1", value: "denied" }] }] },
  });
  const page = await context.newPage();
  await page.goto("/dashboard/fiscale");
  await page.getByRole("button", { name: "Modifica" }).click();
  await page.getByRole("button", { name: "Cambia", exact: true }).click();
  return page;
}

async function photo(page: Page, name: string) {
  if (!process.env.ANTEPRIME_DIR) return;
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${process.env.ANTEPRIME_DIR}/${name}-${test.info().project.name}.png`, fullPage: true });
}

async function noAxeErrors(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations).toEqual([]);
}

async function saveAddress(page: Page) {
  await page.getByRole("button", { name: "Avanti" }).click();
  await page.getByRole("button", { name: "Salva", exact: true }).click();
  await expect(page.getByText("Salvati")).toBeVisible({ timeout: 20_000 });
}

test("da privato a partita IVA, con un lavoro in corso e Stripe collegato", async ({ browser }) => {
  const pro = await professional("PRIVATE_INDIVIDUAL", true);
  const done = await pro.job("COMPLETED", -10);
  await pro.job("CONFIRMED", 3);
  const page = await open(browser, pro.token);
  await page.getByRole("button", { name: "Con Partita IVA" }).click();
  await expect(page.getByText("Cosa cambia quando salvi")).toBeVisible();
  await expect(page.getByText("I lavori già finiti restano con la ricevuta.")).toBeVisible();
  await page.getByLabel("Partita IVA", { exact: true }).fill(partitaIva());
  await page.getByRole("button", { name: "No", exact: true }).first().click();
  await photo(page, "privato-a-partita-iva");
  await noAxeErrors(page);
  await saveAddress(page);

  const profile = await prisma.professionalProfile.findUniqueOrThrow({ where: { id: pro.profileId }, include: { fiscalProfile: { include: { entityPeriods: true } } } });
  expect(profile.fiscalProfile?.entityType).toBe("SOLE_PROPRIETOR");
  expect(profile.fiscalProfile?.entityPeriods.map((period) => period.entityType)).toEqual(["PRIVATE_INDIVIDUAL"]);
  expect(profile.verified).toBe(true);
  // Il lavoro fatto da privato ha ancora la sua ricevuta, senza la partita IVA di oggi.
  const receipt = await fetch(`${API_URL}/documents/courtesy/${done.id}`, { headers: { Authorization: `Bearer ${pro.token}` } });
  expect(receipt.status).toBe(200);
  expect(JSON.stringify(((await receipt.json()) as { issuer: unknown }).issuer)).not.toContain("P.IVA");
  await page.context().close();
});

test("da partita IVA a privato: fermo con un lavoro aperto, poi con la conferma", async ({ browser }) => {
  const pro = await professional("SOLE_PROPRIETOR");
  const job = await pro.job("CONFIRMED", 3);
  let page = await open(browser, pro.token);
  await page.getByRole("button", { name: "Privato, senza Partita IVA" }).click();
  await expect(page.getByText("c'è ancora: 1 lavoro accettato da finire.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Vai a Richieste e lavori" })).toBeVisible();
  await photo(page, "partita-iva-a-privato-fermo");
  await noAxeErrors(page);
  await page.context().close();

  await prisma.booking.update({ where: { id: job.id }, data: { status: "COMPLETED", professionalCompletedAt: new Date() } });
  page = await open(browser, pro.token);
  await page.getByRole("button", { name: "Privato, senza Partita IVA" }).click();
  await expect(page.getByRole("button", { name: "Avanti" })).toBeDisabled();
  await photo(page, "partita-iva-a-privato");
  await page.getByRole("checkbox", { name: "Ho chiuso la partita IVA" }).press("Space");
  await noAxeErrors(page);
  await saveAddress(page);
  const fiscal = await prisma.professionalFiscalProfile.findUniqueOrThrow({ where: { professionalProfileId: pro.profileId } });
  expect(fiscal).toMatchObject({ entityType: "PRIVATE_INDIVIDUAL", vatNumber: null });
  await page.context().close();
});

test("verso un'azienda con Stripe collegato: si scrive a noi", async ({ browser }) => {
  const pro = await professional("SOLE_PROPRIETOR", true);
  const page = await open(browser, pro.token);
  await page.getByRole("button", { name: "Azienda" }).click();
  await expect(page.getByText(/il conto di una persona non può diventare quello di un'azienda/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Scrivici" }).first()).toBeVisible();
  await photo(page, "azienda-con-stripe");
  await noAxeErrors(page);
  await page.context().close();
});

test("verso un'azienda senza Stripe: cosa cambia prima di salvare", async ({ browser }) => {
  const pro = await professional("PRIVATE_INDIVIDUAL");
  const page = await open(browser, pro.token);
  await page.getByRole("button", { name: "Azienda" }).click();
  await expect(page.getByText("Per i lavori che finisci da ora la fattura la fa l'azienda.")).toBeVisible();
  await photo(page, "privato-ad-azienda");
  await page.getByRole("button", { name: "Non cambiare" }).click();
  await expect(page.getByText("Cosa cambia quando salvi")).toHaveCount(0);
  await page.context().close();
});
