import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { COMPUTER, createClient, createProfessional, pageAsClient } from "../fixtures/preventivi";

/**
 * Prova alla cieca del 17/12/2026 (docs/changelog/2026-12-17-prova-alla-cieca.md):
 * scritte che due lettori senza contesto hanno capito diverse da quello che il
 * sito fa.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: le scritte sono le stesse da telefono e da computer.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

test("Privacy in breve: non promette più del punto 5", async ({ page }) => {
  await page.goto("/privacy");
  await expect(page.getByText("indirizzo e telefono dati per un lavoro restano per il tempo scritto lì")).toBeVisible();
  await expect(page.getByText("Puoi vedere, scaricare e correggere i tuoi dati quando vuoi, e chiederci di cancellarli.")).toBeVisible();
  await expect(page.getByText("correggere o cancellare i tuoi dati quando vuoi")).toHaveCount(0);
});

test("cliente: richiesta in attesa con l'orologio, non il fulmine, e avvisi uno per uno", async ({ browser }) => {
  const client = await createClient(prisma, "Ada");
  const category = await prisma.category.findFirstOrThrow({ where: { slug: "idraulico" } });
  await prisma.guidedRequest.create({
    data: { clientId: client.id, categoryId: category.id, description: "Scarico del bagno lento da una settimana.", city: "Latina", serviceMode: "HOME" },
  });
  const page = await pageAsClient(browser, client.id, COMPUTER);
  await page.goto("/le-mie-richieste");
  const pill = page.getByText("In attesa di preventivo").first().locator("..");
  await expect(pill.locator("svg.lucide-clock")).toHaveCount(1);
  await expect(pill.locator("svg.lucide-zap")).toHaveCount(0);

  await page.goto("/account/notifiche");
  await expect(page.getByRole("button", { name: /Scegli avviso per avviso/ }).first()).toBeVisible();
  await expect(page.getByText(/tutti e \d+ attivi/)).toHaveCount(0);
  await expect(page.getByText(/ricordamelo" scelto dal menu/)).toHaveCount(0);
  await page.context().close();
});

test("professionista: in Statistiche il voto medio non sembra un numero di recensioni", async ({ browser }) => {
  const pro = await createProfessional(prisma, `Idraulica Voto Medio ${Date.now()}`);
  // Le stelle di sempre del profilo, quelle che vede il cliente (Luca sì il 20/12).
  await prisma.professionalProfile.update({ where: { id: pro.id }, data: { reviewCount: 12, reviewRating: 4.6, city: "Ussita" } });
  const page = await pageAsClient(browser, pro.userId, COMPUTER);
  await page.goto("/dashboard/statistiche");
  await expect(page.getByText("Voto medio nel periodo")).toBeVisible();
  // Il totale di sempre accanto a quelle del periodo (migliorie del 20/12).
  await expect(page.getByText("0 recensioni nel periodo", { exact: true })).toBeVisible();
  await expect(page.getByText("Da sempre: 4,6 ★ su 12 recensioni", { exact: true })).toBeVisible();
  await expect(page.getByText("Recensioni ricevute", { exact: true })).toHaveCount(0);
  // Niente trattino "—" che sembra un errore: si dice che manca il voto (Luca sì il 20/12).
  const voto = page.locator(".pstats-ratio").filter({ hasText: "Voto medio nel periodo" });
  await expect(voto.locator(".pstats-ratio-value")).toHaveText("Nessun voto");
  await expect(page.locator(".pstats-ratios")).not.toContainText("—");
  // Il periodo nel riquadro e il preavviso detto in ore (Luca sì il 22/12).
  await expect(page.locator(".pstats-ratios-period")).toContainText("confronto con il periodo precedente");
  await expect(page.getByText("Quando mancava meno del preavviso per annullare scritto nel preventivo: di solito 24 ore, come nel tuo profilo.", { exact: true })).toBeVisible();
  await expect(page.getByText("Periodo precedente: 0 chiesti da te", { exact: true })).toBeVisible();
  await expect(page.getByText("Chiesti dai clienti all'ultimo momento: 0", { exact: true })).toBeVisible();
  await expect(page.getByText("dentro il preavviso")).toHaveCount(0);
  // Richieste "arrivate" e la "i" su spostare e annullare (Luca sì il 22/12).
  await expect(page.locator(".pstats-ratio").filter({ hasText: "Risposte alle richieste" }).locator(".pstats-ratio-value")).toHaveText("Nessuna richiesta arrivata");
  await expect(page.locator(".pstats-ratio").filter({ hasText: "Preventivi accettati" }).locator(".pstats-ratio-value")).toHaveText("Nessun preventivo mandato");
  await expect(page.getByText(/professionist[ai] della categoria Idraulico a Ussita/)).toBeVisible();
  await expect(page.getByText(/professionist[ai] di Idraulico/)).toHaveCount(0);
  // Nessun collega nella zona: niente colonna "Media della zona" tutta vuota.
  await expect(page.getByRole("columnheader", { name: "Media della zona" })).toHaveCount(0);
  await page.getByTestId("info-spostamenti").click();
  await expect(page.getByText(/Spostare vuol dire proporre un'altra data/)).toBeVisible();
  await page.context().close();
});

test("Fisco: fatti i passi obbligatori, il percorso lo dice e nomina quello facoltativo", async ({ browser }) => {
  const pro = await createProfessional(prisma, `Idraulica Passi Fatti ${Date.now()}`);
  await prisma.professionalProfile.update({
    where: { id: pro.id },
    data: {
      verified: true,
      verifiedAt: new Date(),
      fiscalProfile: {
        create: {
          entityType: "PRIVATE_INDIVIDUAL",
          fiscalFirstName: "Paolo",
          fiscalLastName: "Prova",
          fiscalCodiceFiscale: "PRVPLA80A01E472X",
          dateOfBirth: new Date("1980-01-01"),
          registeredStreet: "Via Roma 1",
          registeredCity: "Latina",
          registeredPostalCode: "04100",
          fiscalDeclarationAcceptedAt: new Date(),
          fiscalDataCompleteAt: new Date(),
        },
      },
    },
  });
  const page = await pageAsClient(browser, pro.userId, COMPUTER);
  await page.goto("/dashboard/fiscale");
  const journey = page.getByRole("navigation", { name: "Percorso per completare il profilo" });
  await expect(journey).toContainText("Passi obbligatori fatti. Pagamenti online: facoltativo");
  await expect(journey).not.toContainText(/Passo \d di \d/);
  await page.context().close();
});
