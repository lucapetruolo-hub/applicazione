import { expect, test, type Browser, type Page } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { WEB_URL } from "../fixtures/env";
import { testToken } from "../fixtures/preventivi";
import { diditOutcome } from "./finto-didit";

/**
 * Verifica fatta dal legale rappresentante con il link, dall'inizio alla
 * fine, con un finto Didit
 * (docs/changelog/2026-12-15-verifica-legale-pagina-ferma.md): l'azienda
 * crea il link (nome con le maiuscole anche se scritto minuscolo), il link
 * resta dopo un ricaricamento, il legale rappresentante fa la verifica dal
 * suo telefono, e la pagina dell'azienda rimasta aperta passa da sola a
 * "Identità verificata" con la notifica, senza ricaricare né cambiare scheda.
 */
const prisma = new PrismaClient();
const stamp = Date.now();
let proUserId = "";
let profileId = "";

test.beforeAll(async () => {
  const category = await prisma.category.findFirstOrThrow({ where: { slug: "idraulico" } });
  const pro = await prisma.user.create({
    data: { role: "PROFESSIONAL", email: `verifica-legale-${stamp}@test.it`, name: "Anna", surname: "Bianchi", emailVerifiedAt: new Date(), legalConsentAt: new Date() },
  });
  proUserId = pro.id;
  const profile = await prisma.professionalProfile.create({
    data: { userId: pro.id, categoryId: category.id, businessName: `Rossi Impianti ${stamp}`, city: "Latina", latitude: 41.4677, longitude: 12.9036 },
  });
  profileId = profile.id;
  await prisma.professionalFiscalProfile.create({
    data: {
      professionalProfileId: profile.id,
      entityType: "BUSINESS",
      businessName: `Rossi Impianti ${stamp} Srl`,
      vatNumber: "12485671007",
      businessRegistrationNumber: "LT-123456",
      registeredStreet: "Via Roma 1",
      registeredCity: "Latina",
      registeredPostalCode: "04100",
      fiscalDeclarationAcceptedAt: new Date(),
      // Scritto tutto minuscolo, come nella foto di Luca.
      representative: { create: { firstName: "marco", lastName: "rossi", codiceFiscale: "RSSMRC80A01H501Z" } },
    },
  });
});

test.afterAll(() => prisma.$disconnect());

async function newPage(browser: Browser, token: string | null): Promise<Page> {
  const localStorage = [{ name: "cookie-consent-v1", value: "denied" }];
  if (token) localStorage.push({ name: "professionisti_token", value: token });
  const context = await browser.newContext({
    baseURL: WEB_URL,
    locale: "it-IT",
    timezoneId: "Europe/Rome",
    viewport: { width: 1280, height: 900 },
    storageState: { cookies: [], origins: [{ origin: WEB_URL, localStorage }] },
  });
  return context.newPage();
}

test("il legale rappresentante finisce dal suo telefono e la pagina dell'azienda cambia da sola", async ({ browser }) => {
  // 1. L'azienda, dal computer: nome con le maiuscole, crea il link.
  const company = await newPage(browser, testToken(proUserId));
  await company.goto("/dashboard/verifica-identita");
  await expect(company.getByText("Verifica dell'identità di Marco Rossi")).toBeVisible();
  await company.getByRole("button", { name: "Manda il link a Marco" }).click();
  await expect(company.getByText("Link pronto: mandalo a Marco Rossi")).toBeVisible();
  const url = (await company.getByText(/\/verifica-legale\//).textContent())!.trim();

  // 2. Ricaricando, lo stesso link resta, con "Copia di nuovo".
  await company.reload();
  await expect(company.getByText(/Link per Marco Rossi creato il/)).toBeVisible();
  await expect(company.getByText(url)).toBeVisible();
  await expect(company.getByRole("button", { name: "Copia di nuovo" })).toBeVisible();

  // 3. Marco, dal suo telefono e senza account, apre il link e inizia.
  const marco = await newPage(browser, null);
  await marco.goto(url.replace(/^https?:\/\/[^/]+/, ""));
  await marco.getByRole("checkbox").check();
  await marco.getByRole("button", { name: "Inizia la verifica" }).click();
  await expect(marco.getByRole("heading", { name: "Finto Didit" })).toBeVisible();
  const session = await prisma.identityVerification.findFirstOrThrow({ where: { professionalProfileId: profileId }, orderBy: { createdAt: "desc" } });

  // 4. Didit approva il documento di Marco Rossi.
  await diditOutcome(session.providerSessionId, {
    status: "Approved",
    id_verifications: [{ first_name: "Marco", last_name: "Rossi", date_of_birth: "1980-01-01", expiration_date: "2031-01-01" }],
  });

  // 5. La pagina dell'azienda, mai ricaricata e sempre in primo piano, cambia da sola.
  await company.bringToFront();
  await expect(company.getByText("Il tuo profilo mostra il bollino Verificato e puoi inviare preventivi ai clienti.")).toBeVisible({ timeout: 30_000 });
  await expect(company.getByText(/Link per Marco Rossi/)).toHaveCount(0);
  await company.screenshot({ path: "test-results/verifica-legale-fatta.png" });
  expect((await prisma.professionalProfile.findUniqueOrThrow({ where: { id: profileId } })).verified).toBe(true);
});
