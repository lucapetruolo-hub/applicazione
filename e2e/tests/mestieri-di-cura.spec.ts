import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { API_URL } from "../fixtures/env";
import { COMPUTER, PHONE, acceptQuote, createClient, createProfessional, createRequestWithQuotes, pageAsClient, testToken, wallDay } from "../fixtures/preventivi";

/**
 * Babysitter e Dogsitter, prima parte
 * (docs/changelog/2026-12-17-babysitter-casellario-in-regola.md): riga sotto
 * "Verificato" e casellario dichiarato sul profilo della babysitter, pagina
 * "Come pagare in regola la babysitter", punto 14 dei Termini, certificazioni facoltative ed esempio per mestiere nel profilo.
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
    // Niente link alla pagina "in regola" sul profilo (Luca 17/12): la pagina si trova dai Termini e dalle domande frequenti.
    await expect(note.getByRole("link")).toHaveCount(0);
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

test("il mio profilo da dogsitter: la dichiarazione della pensione è facoltativa e l'esempio è da dogsitter", async ({ browser }) => {
  const dogs = await careWorker("Marco Cuccia", "dogsitter");
  const page = await pageAsClient(browser, dogs.userId, PHONE);
  await page.goto("/dashboard/profilo");
  await expect(page.getByRole("checkbox", { name: /Per ospitare cani a casa mia/ })).toBeVisible();
  // Niente esempio da impiantista nel campo libero.
  await expect(page.getByRole("textbox", { name: "Certificazioni e qualifiche" })).toHaveAttribute("placeholder", /primo soccorso veterinario/);
  await page.context().close();
  // "Pensione per cani" si salva anche senza la casella.
  const saved = await fetch(`${API_URL}/professionals/me`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${testToken(dogs.userId)}` },
    body: JSON.stringify({ categorySlugs: ["dogsitter"], businessName: "Marco Cuccia", city: "Latina", latitude: 41.4677, longitude: 12.9036, subTags: ["pensione-cani"], installerQualifications: [], profileDeclarationAccepted: true }),
  });
  expect(saved.status, await saved.clone().text()).toBeLessThan(300);
});

/*
 * Seconda parte (docs/changelog/2026-12-17-mestieri-di-cura-bacheca-foto.md):
 * richiesta della babysitter senza foto, "Foto del cane" facoltative, foto delle
 * recensioni e "Lavori fatti tramite il sito" per i lavori di cura, niente video
 * nei Lavori fatti, segnalazione senza foto.
 */
const DESCRIPTION = "Serve qualcuno per due bambini di 4 e 7 anni, il martedì pomeriggio.";

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`richiesta per la babysitter: niente foto, per il dogsitter "Foto del cane" (${device})`, async ({ browser }, testInfo) => {
    const client = await createClient(prisma);
    const page = await pageAsClient(browser, client.id, size);
    await page.goto(`/preventivo?categoria=babysitter&citta=Latina&modalita=HOME&descrizione=${encodeURIComponent(DESCRIPTION)}`);
    const note = page.getByTestId("richiesta-senza-foto");
    await expect(note).toContainText("Per la babysitter non si caricano foto");
    await expect(page.getByRole("group", { name: /Foto e video per il professionista/ })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await note.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`richiesta-babysitter-${device}.png`) });
    const axe = await new AxeBuilder({ page }).include("[data-testid=richiesta-senza-foto]").analyze();
    expect(seriousOnly(axe.violations)).toEqual([]);

    await page.goto(`/preventivo?categoria=dogsitter&citta=Latina&modalita=HOME&descrizione=${encodeURIComponent("Passeggiata per un labrador di 3 anni, la mattina.")}`);
    const dog = page.getByText("Foto del cane (facoltative)", { exact: true });
    await expect(dog).toBeVisible();
    // Chi vede le foto resta scritto; il perché delle foto del cane sta nella "i"
    // (docs/changelog/2026-12-17-spiegazioni-dietro-la-i.md).
    await expect(page.getByText("le foto le vedono i dogsitter che ricevono la richiesta", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: "Più informazioni: come fare le foto del cane" }).click();
    await expect(page.getByRole("dialog", { name: "Foto del cane" })).toContainText("così il dogsitter capisce taglia e carattere");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("richiesta-senza-foto")).toHaveCount(0);
    await dog.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`richiesta-dogsitter-${device}.png`) });
    await page.context().close();
  });
}

test("l'API rifiuta le foto in una richiesta per la babysitter, anche modificandola", async ({ browser }) => {
  const client = await createClient(prisma);
  const sitters = await prisma.category.findFirstOrThrow({ where: { slug: "babysitter" } });
  const { request } = await createRequestWithQuotes(prisma, client.id, [], { start: wallDay(3, "15:00"), description: DESCRIPTION });
  await prisma.guidedRequest.update({ where: { id: request.id }, data: { categoryId: sitters.id } });
  const response = await fetch(`${API_URL}/guided-requests/${request.id}`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${testToken(client.id)}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      description: DESCRIPTION,
      city: "Latina",
      address: "Via Roma",
      houseNumber: "5",
      postalCode: "04100",
      province: "LT",
      recipientName: "Giulia",
      recipientSurname: "Verdi",
      recipientPhone: "3331234567",
      photoUrls: ["https://res.cloudinary.com/demo/image/upload/v1/bambini.jpg"],
    }),
  });
  expect(response.status).toBe(400);
  expect(JSON.stringify(await response.json())).toContain("non si caricano foto");

  // Modificando la richiesta dal sito il riquadro delle foto non c'è.
  const page = await pageAsClient(browser, client.id, PHONE);
  await page.goto(`/le-mie-richieste?open=${request.id}`);
  await page.getByRole("button", { name: "Modifica", exact: true }).first().click();
  await expect(page.getByText("Per la babysitter non si caricano foto", { exact: false })).toBeVisible();
  await expect(page.getByText("Foto o video (opzionale", { exact: false })).toHaveCount(0);
  await page.context().close();
});

test("Lavori fatti di Babysitter e Dogsitter: niente video", async () => {
  const sitter = await careWorker("Giulia Video", "babysitter");
  const form = new FormData();
  form.append("image", new Blob([new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112])], { type: "video/mp4" }), "giardino.mp4");
  const response = await fetch(`${API_URL}/professionals/me/portfolio-photos`, { method: "POST", headers: { Authorization: `Bearer ${testToken(sitter.userId)}` }, body: form });
  expect(response.status).toBe(400);
  expect(JSON.stringify(await response.json())).toContain("puoi mettere solo foto");
});

test("lavoro di cura: foto delle recensioni solo dopo il controllo, niente Lavori fatti tramite il sito, segnalazione senza foto", async ({ browser }, testInfo) => {
  const client = await createClient(prisma);
  const sitter = await careWorker("Giulia Cura", "dogsitter");
  const dogs = await prisma.category.findFirstOrThrow({ where: { slug: "dogsitter" } });
  const { request, quotes } = await createRequestWithQuotes(prisma, client.id, [sitter.id], { start: wallDay(-2, "09:00"), description: "Passeggiata per un labrador." });
  await prisma.guidedRequest.update({ where: { id: request.id }, data: { categoryId: dogs.id } });
  expect((await acceptQuote(client.id, quotes[0]!.id)).status).toBe(201);
  const booking = await prisma.booking.findFirstOrThrow({ where: { guidedRequestId: request.id } });

  // Segnalazione "lavoro fatto male" senza foto: per la cura si può.
  const report = await fetch(`${API_URL}/bookings/${booking.id}/issue`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${testToken(client.id)}` },
    body: JSON.stringify({ type: "BAD_WORK", description: "Il cane è tornato senza passeggiata.", photoUrls: [] }),
  });
  expect(report.status, await report.clone().text()).toBeLessThan(300);
  await prisma.jobIssue.deleteMany({ where: { bookingId: booking.id } });

  const photo = "https://res.cloudinary.com/demo/image/upload/v1/cane.jpg";
  await prisma.booking.update({ where: { id: booking.id }, data: { status: "COMPLETED", clientConfirmedCompletedAt: new Date(), professionalCompletionPhotoUrls: [photo] } });
  await prisma.review.create({ data: { bookingId: booking.id, rating: 5, comment: "Bravissima con il cane.", photoUrls: [photo], showcaseConsentAt: new Date() } });

  const profileJson = async () => (await (await fetch(`${API_URL}/professionals/${sitter.id}`)).json()) as { reviews: { photoUrls: string[] }[]; finishedJobs: unknown[] };
  const first = await profileJson();
  expect(first.reviews[0]?.photoUrls).toEqual([]);
  expect(first.finishedJobs).toEqual([]);
  // La prima visita avvia il controllo; senza chiave dell'IA in prova la foto passa.
  await expect.poll(async () => (await profileJson()).reviews[0]?.photoUrls).toEqual([photo]);
  expect((await profileJson()).finishedJobs).toEqual([]);

  const page = await pageAsClient(browser, client.id, PHONE);
  await page.goto(`/professionista/${sitter.id}`);
  await expect(page.getByText("Bravissima con il cane.")).toBeVisible();
  await expect(page.getByText("Lavori fatti tramite il sito", { exact: true })).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("profilo-dogsitter-recensione.png"), fullPage: true });

  // Nella scheda del lavoro niente "Mostra le foto del lavoro nel profilo".
  await page.goto(`/le-mie-richieste?tab=lavori&open=${request.id}`);
  await expect(page.getByText("Recensione inviata")).toBeVisible();
  await expect(page.locator(".review-showcase-toggle")).toHaveCount(0);
  await page.context().close();
});

test("segnalazioni dalla scheda di un lavoro da babysitter: foto facoltativa per il cliente, \"non è rientrato\" per la babysitter", async ({ browser }, testInfo) => {
  const client = await createClient(prisma);
  const sitter = await careWorker("Giulia Sera", "babysitter");
  const sitters = await prisma.category.findFirstOrThrow({ where: { slug: "babysitter" } });
  const { request, quotes } = await createRequestWithQuotes(prisma, client.id, [sitter.id], { start: wallDay(-1, "18:00"), description: DESCRIPTION });
  await prisma.guidedRequest.update({ where: { id: request.id }, data: { categoryId: sitters.id } });
  expect((await acceptQuote(client.id, quotes[0]!.id)).status).toBe(201);

  for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
    const page = await pageAsClient(browser, client.id, size);
    await page.goto(`/le-mie-richieste?tab=lavori&open=${request.id}`);
    await page.getByRole("button", { name: "C'è stato un problema" }).first().click();
    const dialog = page.getByRole("dialog", { name: "Segnala un problema" });
    await dialog.getByRole("radio", { name: /Il lavoro non è andato bene/ }).click();
    await expect(dialog.getByText("Foto o video (opzionale, fino a 5, senza bambini)", { exact: true })).toBeVisible();
    await expect(dialog.getByRole("textbox", { name: /Cosa è successo/ })).toHaveAttribute("placeholder", /un'ora prima dell'orario concordato/);
    await page.screenshot({ path: testInfo.outputPath(`segnala-babysitter-${device}.png`) });
    await page.context().close();
  }

  const proPage = await pageAsClient(browser, sitter.userId, PHONE);
  await proPage.goto(`/dashboard/richieste?open=${request.id}`);
  await expect(proPage.getByText("Serve qualcuno per due bambini", { exact: false }).first()).toBeVisible();
  // Se la lista si ridisegna il menu appena aperto si chiude: si riprova (come in tastiera.spec.ts).
  await expect(async () => {
    await proPage.getByRole("button", { name: "Azioni sulla richiesta" }).first().click();
    await proPage.getByRole("menuitem", { name: "Qualcosa è andato male" }).click({ timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
  const reasons = proPage.getByRole("combobox", { name: "Motivo" });
  await expect(reasons.locator("option", { hasText: "Il cliente non è rientrato all'orario concordato" })).toHaveCount(1);
  await reasons.selectOption("NOT_BACK_ON_TIME");
  // La finestra entra con una dissolvenza: la foto dopo che è ferma.
  await expect(proPage.getByRole("dialog", { name: "Qualcosa è andato male" })).toBeVisible();
  await proPage.waitForTimeout(400);
  await proPage.screenshot({ path: testInfo.outputPath("problema-babysitter-telefono.png") });
  await proPage.context().close();
});
