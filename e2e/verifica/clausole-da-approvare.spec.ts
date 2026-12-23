import { createHash } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { API_URL, WEB_URL } from "../fixtures/env";
import { codiceFiscale, partitaIva } from "../fixtures/codici";
import { createClient, testToken } from "../fixtures/preventivi";

/**
 * Clausole pesanti dei Termini approvate a parte
 * (docs/changelog/2026-12-23-clausole-da-approvare.md): con la partita IVA il
 * preventivo nuovo è fermo finché non si leggono, si spunta la casella e si
 * scrive il codice arrivato per email. Sta qui e non tra le prove dell'agenda
 * perché il passo si accende con la conferma dell'email obbligatoria.
 */
const prisma = new PrismaClient();
test.afterAll(() => prisma.$disconnect());

async function professional(entityType: "SOLE_PROPRIETOR" | "PRIVATE_INDIVIDUAL") {
  const stamp = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const category = await prisma.category.findFirstOrThrow({ where: { slug: "idraulico" } });
  const user = await prisma.user.create({
    data: { role: "PROFESSIONAL", email: `clausole-${stamp}@test.it`, name: "Mario", surname: "Rossi", emailVerifiedAt: new Date(), legalConsentAt: new Date() },
  });
  const withVat = entityType === "SOLE_PROPRIETOR";
  const profile = await prisma.professionalProfile.create({
    data: {
      userId: user.id,
      categoryId: category.id,
      businessName: "Rossi Idraulica",
      city: "Latina",
      latitude: 41.4677,
      longitude: 12.9036,
      fiscalProfile: {
        create: {
          entityType,
          fiscalFirstName: "Mario",
          fiscalLastName: "Rossi",
          vatNumber: withVat ? partitaIva() : null,
          chargesVat: withVat ? false : null,
          taxResidenceCountry: "IT",
          fiscalIdIssuingCountry: "IT",
          registeredCountry: "IT",
          registeredStreet: "Via Roma",
          registeredHouseNumber: "12",
          registeredCity: "Latina",
          registeredPostalCode: "04100",
          registeredProvince: "LT",
          fiscalDeclarationAcceptedAt: new Date(),
          fiscalDataCompleteAt: new Date(),
        },
      },
    },
  });
  const token = testToken(user.id);
  const cf = codiceFiscale();
  const saved = await fetch(`${API_URL}/professionals/me/fiscal-profile`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ fiscalCodiceFiscale: cf, dateOfBirth: `19${cf.slice(6, 8)}-01-${cf.slice(9, 11)}` }),
  });
  if (!saved.ok) throw new Error(`Dati fiscali di prova: ${saved.status} ${await saved.text()}`);
  await prisma.professionalProfile.update({ where: { id: profile.id }, data: { verified: true, verifiedAt: new Date() } });

  const client = await createClient(prisma);
  const request = await prisma.guidedRequest.create({
    data: { clientId: client.id, categoryId: category.id, description: "Perdita sotto il lavandino della cucina.", city: "Latina", serviceMode: "HOME", address: "Via Emanuele Filiberto", houseNumber: "12", postalCode: "04100", province: "LT" },
  });
  await prisma.lead.create({ data: { guidedRequestId: request.id, professionalProfileId: profile.id, priceEurCents: 0 } });
  return { userId: user.id, profileId: profile.id, requestId: request.id, token };
}

async function pageAs(browser: Browser, token: string, computer = false): Promise<Page> {
  const context = await browser.newContext({
    baseURL: WEB_URL,
    locale: "it-IT",
    timezoneId: "Europe/Rome",
    viewport: computer ? { width: 1280, height: 900 } : { width: 412, height: 915 },
    deviceScaleFactor: 2,
    isMobile: !computer,
    hasTouch: !computer,
    storageState: {
      cookies: [],
      origins: [{ origin: WEB_URL, localStorage: [{ name: "cookie-consent-v1", value: "denied" }, { name: "professionisti_token", value: token }] }],
    },
  });
  return context.newPage();
}

async function shot(page: Page, name: string) {
  if (process.env.E2E_SHOTS_DIR) await page.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/clausole-${name}.png`, fullPage: true });
}

for (const computer of [false, true]) {
  const device = computer ? "computer" : "telefono";
  test(`con partita IVA il preventivo aspetta le clausole, poi si sblocca (${device})`, async ({ browser }) => {
    const pro = await professional("SOLE_PROPRIETOR");
    const page = await pageAs(browser, pro.token, computer);

    await page.goto("/dashboard");
    await expect(page.getByRole("link", { name: "Leggi le clausole" }).first()).toBeVisible();
    await shot(page, `oggi-${device}`);

    // Il preventivo è fermo, con il motivo e dove andare.
    await page.goto(`/dashboard/richieste?open=${pro.requestId}`);
    await page.getByRole("button", { name: "Prepara il preventivo" }).first().click();
    await expect(page.getByText("Approva le clausole per inviare il preventivo")).toBeVisible();
    await shot(page, `preventivo-${device}`);
    await page.getByRole("button", { name: "Leggi le clausole" }).click();
    await expect(page).toHaveURL(/\/dashboard\/clausole/);

    // Senza la casella non parte nessun codice.
    const send = page.getByRole("button", { name: "Mandami il codice per approvare" });
    await expect(page.getByText("Stripe ti trattiene 20 €")).toBeVisible();
    await shot(page, `pagina-${device}`);
    await send.click();
    await expect(page.getByText("Spunta la casella per continuare.")).toBeVisible();
    expect(await prisma.clauseApproval.count({ where: { professionalProfileId: pro.profileId } })).toBe(0);

    await page.getByRole("checkbox", { name: /approvo in modo specifico i punti 2, 4, 5, 6, 9 e 10/ }).click();
    await send.click();
    const code = page.getByLabel("Codice di 6 cifre");
    await expect(code).toBeVisible();
    await shot(page, `codice-${device}`);

    // Nel database c'è solo l'impronta: la prova la cambia con quella di un codice noto.
    await prisma.clauseApproval.updateMany({
      where: { professionalProfileId: pro.profileId },
      data: { codeHash: createHash("sha256").update(`${pro.userId}:123456`).digest("hex") },
    });
    await code.fill("654321");
    await expect(page.getByText("Codice non corretto")).toBeVisible();
    await code.fill("123456");
    await expect(page.getByText("Le hai approvate il")).toBeVisible();
    await shot(page, `fatto-${device}`);
    const saved = await prisma.clauseApproval.findFirstOrThrow({ where: { professionalProfileId: pro.profileId } });
    expect(saved.approvedAt).not.toBeNull();
    expect(saved.text).toContain("20 €");

    // Il modulo del preventivo ora si apre.
    await page.goto(`/dashboard/richieste?open=${pro.requestId}`);
    await page.getByRole("button", { name: "Prepara il preventivo" }).first().click();
    await expect(page.getByRole("button", { name: "Invia preventivo" })).toBeVisible();
    await expect(page.getByText("Approva le clausole per inviare il preventivo")).toHaveCount(0);
    await page.context().close();
  });
}

test("chi lavora come privato non ha clausole da approvare", async ({ browser }) => {
  const pro = await professional("PRIVATE_INDIVIDUAL");
  const page = await pageAs(browser, pro.token);
  await page.goto(`/dashboard/richieste?open=${pro.requestId}`);
  await page.getByRole("button", { name: "Prepara il preventivo" }).first().click();
  await expect(page.getByRole("button", { name: "Invia preventivo" })).toBeVisible();
  await page.goto("/dashboard/clausole");
  await expect(page.getByText("Adesso non devi approvarli")).toBeVisible();
  await expect(page.getByRole("button", { name: "Mandami il codice per approvare" })).toHaveCount(0);
  await page.context().close();
});
