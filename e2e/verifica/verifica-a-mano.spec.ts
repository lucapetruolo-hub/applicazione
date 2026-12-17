import { expect, test, type Browser, type Page } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { WEB_URL } from "../fixtures/env";
import { testToken } from "../fixtures/preventivi";
import { FINTO_DIDIT_URL, diditOutcome, diditSession } from "./finto-didit";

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

test("controllo a mano: Da fare dell'Admin, Rifiuta con il motivo, poi Approva", async ({ browser }) => {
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
  // Scheda "Da decidere" in Verifica profili: i tre passi, con i dati confrontati da soli
  // (docs/changelog/2026-12-15-controllo-a-mano-dati-documento.md).
  await admin.goto("/admin/verifiche");
  const card = admin.getByRole("region", { name: `Rossi Idraulica ${stamp}` });
  await expect(admin.getByRole("heading", { name: /Da decidere/ })).toBeVisible();
  await expect(card).toContainText("Ha scelto il controllo a mano, senza selfie");
  await expect(card).toContainText("Da decidere entro");
  const suggestion = card.getByRole("status").filter({ hasText: "Non coincide: cognome" });
  await expect(suggestion).toBeVisible();
  await expect(card.getByRole("table", { name: "Scritto dal professionista e letto dal documento" })).toContainText("Russo");
  await expect(card.getByRole("link", { name: "Apri le foto del documento ↗" })).toBeVisible();
  await card.scrollIntoViewIfNeeded();
  await card.screenshot({ path: "test-results/verifica-a-mano-scheda-telefono.png" });
  const desktop = await pageAs(browser, testToken(adminId, { amfa: Math.floor(Date.now() / 1000) }), true);
  await desktop.goto("/admin/verifiche");
  const cardDesktop = desktop.getByRole("region", { name: `Rossi Idraulica ${stamp}` });
  await expect(cardDesktop.getByRole("status").filter({ hasText: "Non coincide: cognome" })).toBeVisible();
  await cardDesktop.screenshot({ path: "test-results/verifica-a-mano-scheda-computer.png" });
  await desktop.context().close();

  // 4. Rifiutato in Admin con un motivo pronto: il professionista legge quello, il fornitore lo sa.
  await card.getByRole("button", { name: "Rifiuta" }).click();
  await card.getByRole("button", { name: "Foto sfocata" }).click();
  await expect(card).toContainText("Leggerà: «La foto del documento non si legge bene");
  await card.getByRole("textbox", { name: "Motivo del rifiuto" }).scrollIntoViewIfNeeded();
  await admin.screenshot({ path: "test-results/verifica-a-mano-rifiuto-telefono.png" });
  await card.getByRole("button", { name: "Rifiuta e avvisa" }).click();
  await expect(admin.getByText(`Documento di Rossi Idraulica ${stamp} rifiutato`)).toBeVisible();
  await expect(card).toHaveCount(0);
  expect((await diditSession(first)).status).toBe("Declined");
  await pro.goto("/dashboard/verifica-identita");
  await expect(pro.getByRole("button", { name: "Riprova la verifica" })).toBeVisible();
  await expect(pro.getByText("Chi ha controllato il documento ha scritto: «La foto del documento non si legge bene: rifalla con più luce e senza riflessi.»")).toBeVisible();
  await pro.screenshot({ path: "test-results/verifica-a-mano-rifiutata.png" });
  // Il webhook del fornitore che arriva dopo non cambia la decisione.
  await diditOutcome(first, { status: "Declined" });
  expect((await prisma.identityVerification.findUniqueOrThrow({ where: { providerSessionId: first } })).status).toBe("DECLINED");
  // Fuori dalla coda dell'Admin.
  await admin.goto("/admin");
  await expect(admin.locator("table.admin-queue tbody tr").filter({ hasText: `Rossi Idraulica ${stamp}` })).toHaveCount(0);

  // 5. Secondo giro: dati uguali a quelli scritti, "Approva" in Admin → badge subito.
  const second = await startManual(pro);
  expect(second).not.toBe(first);
  await diditOutcome(second, {
    status: "In Review",
    id_verifications: [{ first_name: "Mario", last_name: "Rossi", date_of_birth: "1980-01-01", document_number: `CB${String(stamp).slice(-7)}`, expiration_date: "2031-01-01" }],
  });
  await expect(pro.getByText("Stiamo controllando a mano")).toBeVisible({ timeout: 30_000 });
  await admin.goto("/admin/verifiche");
  const card2 = admin.getByRole("region", { name: `Rossi Idraulica ${stamp}` });
  await expect(card2.getByRole("status")).toContainText("I dati coincidono");
  await card2.getByRole("button", { name: "Approva" }).click();
  // Sempre una conferma prima del badge.
  await expect(card2).toContainText("Il professionista riceve subito il bollino Verificato");
  await card2.getByRole("button", { name: "Sì, approva" }).click();
  await expect(admin.getByText(`Rossi Idraulica ${stamp} ora è verificato`)).toBeVisible();
  expect((await diditSession(second)).status).toBe("Approved");
  await pro.goto("/dashboard/verifica-identita");
  await expect(pro.getByText("Identità verificata")).toBeVisible({ timeout: 30_000 });
  const profile = await prisma.professionalProfile.findUniqueOrThrow({ where: { id: profileId } });
  expect(profile.verified).toBe(true);
  expect(profile.verifiedByUserId).toBe(adminId);

  // 6. In Andamento del sito: quanti scelgono il controllo a mano e se teniamo i tempi.
  await admin.goto("/admin/andamento");
  await admin.getByText("Vedi tutti i numeri").click();
  await expect(admin.getByText("Verifica dell'identità: selfie o a mano", { exact: true })).toBeVisible();
  const stats = admin
    .locator("div")
    .filter({ has: admin.getByText("Verifica dell'identità: selfie o a mano", { exact: true }) })
    .filter({ hasText: "A mano: approvate / rifiutate" })
    .last();
  await expect(stats).toContainText("Hanno scelto il controllo a mano");
  await expect(stats).toContainText("A mano: approvate / rifiutate");
  await admin.getByText("Verifica dell'identità: selfie o a mano", { exact: true }).scrollIntoViewIfNeeded();
  await admin.screenshot({ path: "test-results/verifica-a-mano-andamento.png" });
});

/** Un professionista con i dati fiscali di Mario Rossi (stessa persona su due account). */
async function createPro(label: string): Promise<{ userId: string; profileId: string }> {
  const category = await prisma.category.findFirstOrThrow({ where: { slug: "idraulico" } });
  const user = await prisma.user.create({
    data: { role: "PROFESSIONAL", email: `${label}-${stamp}@test.it`, name: "Mario", surname: "Rossi", emailVerifiedAt: new Date(), legalConsentAt: new Date() },
  });
  const profile = await prisma.professionalProfile.create({
    data: { userId: user.id, categoryId: category.id, businessName: `${label} ${stamp}`, city: "Latina", latitude: 41.4677, longitude: 12.9036 },
  });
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
  return { userId: user.id, profileId: profile.id };
}

/** Verifica automatica (documento e selfie) riuscita sul finto Didit, con il webhook firmato. */
async function automaticApproved(profileId: string, documentNumber: string): Promise<string> {
  const created = await fetch(`${FINTO_DIDIT_URL}/v3/session/`, {
    method: "POST",
    headers: { "x-api-key": "prova", "Content-Type": "application/json" },
    body: JSON.stringify({ workflow_id: "flusso-selfie", vendor_data: profileId, callback: `${WEB_URL}/dashboard/verifica-identita` }),
  });
  const { session_id: sessionId } = (await created.json()) as { session_id: string };
  await prisma.identityVerification.create({ data: { professionalProfileId: profileId, provider: "didit", providerSessionId: sessionId, status: "PROCESSING", biometricConsentAt: new Date() } });
  await diditOutcome(sessionId, {
    status: "Approved",
    id_verifications: [{ first_name: "Mario", last_name: "Rossi", date_of_birth: "1980-01-01", document_number: documentNumber, expiration_date: "2031-01-01" }],
  });
  return sessionId;
}

test("stesso documento su due account: il secondo non prende il badge, decide una persona", async ({ browser }) => {
  const documentNumber = `CD${String(stamp).slice(-7)}`;
  const first = await createPro("Primo account");
  const second = await createPro("Secondo account");

  // Il primo account: badge come sempre.
  await automaticApproved(first.profileId, documentNumber);
  expect((await prisma.professionalProfile.findUniqueOrThrow({ where: { id: first.profileId } })).verified).toBe(true);

  // Il secondo, con lo stesso documento: niente badge, avviso con il motivo.
  await automaticApproved(second.profileId, documentNumber);
  const held = await prisma.identityVerification.findFirstOrThrow({ where: { professionalProfileId: second.profileId }, orderBy: { createdAt: "desc" } });
  expect(held.status).toBe("NEEDS_REVIEW");
  expect(held.duplicateHeldAt).not.toBeNull();
  expect((await prisma.professionalProfile.findUniqueOrThrow({ where: { id: second.profileId } })).verified).toBe(false);
  expect(await prisma.notification.count({ where: { userId: second.userId, type: "IDENTITY_VERIFICATION_HELD" } })).toBeGreaterThan(0);
  const pro = await pageAs(browser, testToken(second.userId));
  await pro.goto("/dashboard/verifica-identita");
  await expect(pro.getByText("risulta già su un altro account").first()).toBeVisible();
  await pro.screenshot({ path: "test-results/documento-doppio-professionista.png" });

  // Admin: voce rossa nei Da fare e scheda con il link all'altro account.
  const admin = await pageAs(browser, testToken(adminId, { amfa: Math.floor(Date.now() / 1000) }));
  await admin.goto("/admin");
  const row = admin.locator("table.admin-queue tbody tr").filter({ hasText: `Secondo account ${stamp}` });
  await expect(row).toContainText("Documento già usato da un altro account");
  await admin.goto("/admin/verifiche");
  const card = admin.getByRole("region", { name: `Secondo account ${stamp}` });
  await expect(card).toContainText("Verifica riuscita, ma il documento è già su un altro account");
  await expect(card.getByRole("link", { name: `Primo account ${stamp}` })).toHaveAttribute("href", `/admin/utenti/${first.userId}`);
  await expect(card.getByRole("status")).toContainText("già stato usato");
  await card.scrollIntoViewIfNeeded();
  await admin.screenshot({ path: "test-results/documento-doppio-scheda-telefono.png" });

  // Approva con la conferma: badge e "Verificato da" l'admin.
  await card.getByRole("button", { name: "Approva" }).click();
  await expect(card).toContainText("Approvi solo se sei sicuro che sia della stessa persona");
  await card.getByRole("button", { name: "Sì, approva" }).click();
  await expect(admin.getByText(`Secondo account ${stamp} ora è verificato`)).toBeVisible();
  const profile = await prisma.professionalProfile.findUniqueOrThrow({ where: { id: second.profileId } });
  expect(profile.verified).toBe(true);
  expect(profile.verifiedByUserId).toBe(adminId);
});
