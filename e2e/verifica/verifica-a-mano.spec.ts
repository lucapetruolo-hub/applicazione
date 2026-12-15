import { expect, test, type Browser, type Page } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { WEB_URL } from "../fixtures/env";
import { testToken } from "../fixtures/preventivi";
import { diditOutcome, diditSession } from "./finto-didit";

/**
 * Controllo a mano dell'identità, dal pulsante all'esito, con un finto Didit
 * (docs/changelog/2026-12-10-verifica-a-mano.md e
 * docs/changelog/2026-12-11-motivo-e-coda-verifica-a-mano.md): parte il
 * flusso senza volto, il caso compare nei "Da fare" dell'Admin, il rifiuto
 * mostra al professionista il commento di chi ha controllato, e al secondo
 * giro l'approvazione dà il badge; in Andamento si contano le due strade.
 */
const prisma = new PrismaClient();
const stamp = Date.now();
let proUserId = "";
let profileId = "";
let adminId = "";

test.beforeAll(async () => {
  const category = await prisma.category.findFirstOrThrow({ where: { slug: "idraulico" } });
  const pro = await prisma.user.create({
    data: {
      role: "PROFESSIONAL",
      email: `verifica-mano-${stamp}@test.it`,
      name: "Mario",
      surname: "Rossi",
      phone: `+3936${String(stamp).slice(-8)}`,
      emailVerifiedAt: new Date(),
      legalConsentAt: new Date(),
    },
  });
  proUserId = pro.id;
  const profile = await prisma.professionalProfile.create({
    data: { userId: pro.id, categoryId: category.id, businessName: `Rossi Idraulica ${stamp}`, city: "Latina", latitude: 41.4677, longitude: 12.9036 },
  });
  profileId = profile.id;
  await prisma.professionalFiscalProfile.create({
    data: {
      professionalProfileId: profile.id,
      entityType: "PRIVATE_INDIVIDUAL",
      fiscalFirstName: "Mario",
      fiscalLastName: "Rossi",
      fiscalCodiceFiscale: "RSSMRA80A01H501U",
      dateOfBirth: new Date("1980-01-01T00:00:00Z"),
      registeredStreet: "Via Roma 1",
      registeredCity: "Latina",
      registeredPostalCode: "04100",
      fiscalDeclarationAcceptedAt: new Date(),
    },
  });
  const admin = await prisma.user.create({
    data: {
      role: "ADMIN",
      adminRoles: ["SUPER"],
      adminTotpEnabledAt: new Date(Date.now() - 60_000),
      email: `admin-verifica-${stamp}@test.it`,
      name: "Admin",
      surname: "Verifiche",
      emailVerifiedAt: new Date(),
      legalConsentAt: new Date(),
    },
  });
  adminId = admin.id;
});

test.afterAll(() => prisma.$disconnect());

async function pageAs(browser: Browser, token: string, computer = false): Promise<Page> {
  const context = await browser.newContext({
    baseURL: WEB_URL,
    locale: "it-IT",
    timezoneId: "Europe/Rome",
    viewport: computer ? { width: 1280, height: 900 } : { width: 412, height: 915 },
    isMobile: !computer,
    hasTouch: !computer,
    storageState: {
      cookies: [],
      origins: [{ origin: WEB_URL, localStorage: [{ name: "cookie-consent-v1", value: "denied" }, { name: "professionisti_token", value: token }] }],
    },
  });
  return context.newPage();
}

async function latestSession(): Promise<string> {
  const row = await prisma.identityVerification.findFirstOrThrow({ where: { professionalProfileId: profileId }, orderBy: { createdAt: "desc" } });
  return row.providerSessionId;
}

/** Dal pulsante "Preferisco un controllo a mano" fino al ritorno dal fornitore. */
async function startManual(page: Page): Promise<string> {
  await page.goto("/dashboard/verifica-identita");
  await page.getByRole("button", { name: "Preferisco un controllo a mano, senza riconoscimento del volto" }).click();
  const box = page.getByRole("region", { name: "Controllo a mano" });
  // Prima di scegliere si legge che ci vuole più tempo.
  await expect(box).toContainText("Ci vuole più tempo");
  await expect(box).toContainText("2 giorni lavorativi");
  await box.getByRole("button", { name: "Continua con il controllo a mano" }).click();
  await expect(page.getByRole("heading", { name: "Finto Didit" })).toBeVisible();
  const sessionId = await latestSession();
  // Il flusso senza confronto del volto, e nessun consenso biometrico salvato.
  expect((await diditSession(sessionId)).workflow_id).toBe("flusso-a-mano");
  const row = await prisma.identityVerification.findUniqueOrThrow({ where: { providerSessionId: sessionId } });
  expect(row.manualReview).toBe(true);
  expect(row.biometricConsentAt).toBeNull();
  await page.getByRole("link", { name: "Torna al sito" }).click();
  await expect(page).toHaveURL(/\/dashboard\/verifica-identita\?ritorno=1/);
  await expect(page.getByText("Stiamo ricevendo il tuo documento")).toBeVisible();
  return sessionId;
}

test("controllo a mano: Da fare dell'Admin, rifiuto con il motivo, poi approvato", async ({ browser }) => {
  const pro = await pageAs(browser, testToken(proUserId));

  // 1. Il professionista sceglie il controllo a mano.
  const first = await startManual(pro);

  // 2. Il fornitore lo mette "In Review": il professionista aspetta una persona.
  // Il documento letto ha un cognome diverso da quello scritto: lo deve vedere chi controlla.
  await diditOutcome(first, {
    status: "In Review",
    id_verifications: [{ first_name: "Mario", last_name: "Russo", date_of_birth: "1980-01-01", document_number: `CA${String(stamp).slice(-7)}`, expiration_date: "2031-01-01" }],
  });
  await expect(pro.getByText("Stiamo controllando a mano")).toBeVisible({ timeout: 30_000 });
  await pro.screenshot({ path: "test-results/verifica-a-mano-in-controllo.png" });

  // 3. L'Admin lo vede nei "Da fare", con la scadenza promessa, e in Verifiche con il link alla console.
  const admin = await pageAs(browser, testToken(adminId, { amfa: Math.floor(Date.now() / 1000) }));
  await admin.goto("/admin");
  const row = admin.locator("table.admin-queue tbody tr").filter({ hasText: `Rossi Idraulica ${stamp}` });
  await expect(row).toContainText("Documento da controllare a mano");
  await expect(row).toContainText("Promesso entro 2 giorni lavorativi");
  await row.scrollIntoViewIfNeeded();
  await row.screenshot({ path: "test-results/verifica-a-mano-da-fare.png" });
  await admin.goto("/admin/verifiche");
  await expect(admin.getByText("Controllo a mano: da fare").first()).toBeVisible();
  await expect(admin.getByRole("link", { name: "Apri la console della verifica" }).first()).toBeVisible();
  // Dati scritti accanto a quelli letti, con il suggerimento (docs/changelog/2026-12-15-controllo-a-mano-dati-documento.md).
  const mine = admin.getByRole("row").filter({ hasText: `Rossi Idraulica ${stamp}` });
  await mine.getByRole("button", { name: "Confronta i dati del documento" }).click();
  const suggestion = mine.getByRole("status").filter({ hasText: "Non coincide: cognome" });
  await expect(suggestion).toBeVisible();
  await expect(mine.getByRole("table", { name: "Scritto dal professionista e letto dal documento" })).toContainText("Russo");
  await suggestion.scrollIntoViewIfNeeded();
  await admin.screenshot({ path: "test-results/verifica-a-mano-confronto-telefono.png" });
  const desktop = await pageAs(browser, testToken(adminId, { amfa: Math.floor(Date.now() / 1000) }), true);
  await desktop.goto("/admin/verifiche");
  const mineDesktop = desktop.getByRole("row").filter({ hasText: `Rossi Idraulica ${stamp}` });
  await mineDesktop.getByRole("button", { name: "Confronta i dati del documento" }).click();
  await expect(mineDesktop.getByRole("status").filter({ hasText: "Non coincide: cognome" })).toBeVisible();
  await mineDesktop.getByRole("status").scrollIntoViewIfNeeded();
  await desktop.screenshot({ path: "test-results/verifica-a-mano-confronto-computer.png" });
  await desktop.context().close();

  // 4. Rifiutato a mano con un commento: il professionista legge quello.
  await diditOutcome(first, {
    status: "Declined",
    reviews: [{ user: "admin@test.it", new_status: "Declined", comment: "La foto con il documento in mano è sfocata: rifalla con più luce.", created_at: new Date().toISOString() }],
  });
  await pro.goto("/dashboard/verifica-identita");
  await expect(pro.getByRole("button", { name: "Riprova la verifica" })).toBeVisible();
  await expect(pro.getByText("Chi ha controllato il documento ha scritto: «La foto con il documento in mano è sfocata: rifalla con più luce.»")).toBeVisible();
  await pro.screenshot({ path: "test-results/verifica-a-mano-rifiutata.png" });
  // Fuori dalla coda dell'Admin.
  await admin.goto("/admin");
  await expect(admin.locator("table.admin-queue tbody tr").filter({ hasText: `Rossi Idraulica ${stamp}` })).toHaveCount(0);

  // 5. Secondo giro: approvato, documento intestato alla persona dei dati fiscali → badge.
  const second = await startManual(pro);
  expect(second).not.toBe(first);
  await diditOutcome(second, {
    status: "Approved",
    id_verifications: [{ first_name: "Mario", last_name: "Rossi", date_of_birth: "1980-01-01", expiration_date: "2031-01-01" }],
  });
  await expect(pro.getByText("Identità verificata")).toBeVisible({ timeout: 30_000 });
  expect((await prisma.professionalProfile.findUniqueOrThrow({ where: { id: profileId } })).verified).toBe(true);

  // 6. In Andamento del sito: quanti scelgono il controllo a mano e se teniamo i tempi.
  await admin.goto("/admin/andamento");
  await admin.getByText("Vedi tutti i numeri").click();
  await expect(admin.getByText("Verifica dell'identità: selfie o a mano", { exact: true })).toBeVisible();
  const card = admin
    .locator("div")
    .filter({ has: admin.getByText("Verifica dell'identità: selfie o a mano", { exact: true }) })
    .filter({ hasText: "A mano: approvate / rifiutate" })
    .last();
  await expect(card).toContainText("Hanno scelto il controllo a mano");
  await expect(card).toContainText("A mano: approvate / rifiutate");
  await admin.getByText("Verifica dell'identità: selfie o a mano", { exact: true }).scrollIntoViewIfNeeded();
  await admin.screenshot({ path: "test-results/verifica-a-mano-andamento.png" });
});
