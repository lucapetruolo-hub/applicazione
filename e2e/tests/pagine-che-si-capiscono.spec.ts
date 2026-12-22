import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { COMPUTER, acceptQuote, createClient, createProfessional, createRequestWithQuotes, pageAsClient, wallDay } from "../fixtures/preventivi";

/**
 * Controllo della comprensione delle pagine (docs/changelog/2026-12-17-pagine-che-si-capiscono.md):
 * - la data proposta dal cliente: "Altra data dal cliente" per il professionista,
 *   "Hai proposto un'altra data" per il cliente, tra le richieste "In attesa"
 *   (tocca al professionista), non tra quelle "Da rispondere";
 * - "Serve entro 7 giorni" solo finché la richiesta aspetta, mai su un lavoro terminato;
 * - un lavoro terminato il mese scorso e modificato oggi non conta "in questo mese".
 */
const prisma = new PrismaClient();
const group = (page: Page, title: string) => page.getByRole("region", { name: title, exact: true });

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: le scritte sono le stesse da telefono e da computer.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

test("etichette delle richieste: a chi tocca, quando serve, lavori del mese", async ({ browser }) => {
  const pro = await createProfessional(prisma, "Etichette Chiare Idraulica");
  const client = await createClient(prisma, "Ilaria");

  // 1. Il cliente ha proposto un'altra data per il preventivo.
  const changed = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(4, "08:00"), description: "Rubinetto che perde in bagno." });
  await prisma.guidedRequest.update({ where: { id: changed.request.id }, data: { timing: "WEEK" } });
  await prisma.quote.update({
    where: { id: changed.quotes[0]!.id },
    data: { status: "MODIFICATION_REQUESTED", clientProposedDate: wallDay(6, "14:00"), clientProposedEndDate: wallDay(6, "16:00") },
  });

  // 2. Un lavoro terminato il mese scorso, toccato oggi (updatedAt di adesso).
  const lastMonth = new Date();
  lastMonth.setUTCDate(1);
  lastMonth.setUTCMonth(lastMonth.getUTCMonth() - 1);
  lastMonth.setUTCDate(10);
  lastMonth.setUTCHours(9, 0, 0, 0);
  const done = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: lastMonth, description: "Scarico della doccia lento." });
  await prisma.guidedRequest.update({ where: { id: done.request.id }, data: { timing: "WEEK" } });
  expect((await acceptQuote(client.id, done.quotes[0]!.id)).ok).toBe(true);
  await prisma.booking.updateMany({
    where: { quoteId: done.quotes[0]!.id },
    data: { status: "COMPLETED", professionalCompletedAt: new Date(lastMonth.getTime() + 3 * 3_600_000), clientConfirmedCompletedAt: new Date(lastMonth.getTime() + 4 * 3_600_000), finalAmountEurCents: 9000 },
  });

  // Cliente: la data proposta aspetta il professionista.
  const clientPage = await pageAsClient(browser, client.id, COMPUTER);
  await clientPage.goto("/le-mie-richieste");
  await clientPage.getByRole("button", { name: "Elenco", exact: true }).click();
  await expect(group(clientPage, "In attesa del professionista")).toContainText("Hai proposto un'altra data");
  await expect(group(clientPage, "Da rispondere")).toHaveCount(0);
  await clientPage.getByRole("button", { name: "Schede", exact: true }).click();
  const changedCard = clientPage.locator(`#request-${changed.request.id}`);
  await expect(changedCard).toContainText("Serve entro 7 giorni");
  const doneCard = clientPage.locator(`#request-${done.request.id}`);
  await expect(doneCard).toContainText("Terminato");
  await expect(doneCard).not.toContainText("Entro 7 giorni");
  await expect(doneCard).not.toContainText("Serve entro 7 giorni");

  // Professionista: stato detto con le sue parole, niente "Modifica richiesta".
  const owner = await prisma.professionalProfile.findUniqueOrThrow({ where: { id: pro.id } });
  const proPage = await pageAsClient(browser, owner.userId, COMPUTER);
  await proPage.goto("/dashboard/richieste");
  await expect(proPage.getByText("Altra data dal cliente").first()).toBeVisible();
  await expect(proPage.getByText("Modifica richiesta", { exact: true })).toHaveCount(0);
  // Il riquadro "Terminati" non dice "1 in questo mese" per un lavoro del mese scorso.
  const finishedTile = proPage.getByRole("button", { name: /Terminati/ }).first();
  await expect(finishedTile).toBeVisible();
  await expect(finishedTile).not.toContainText("in questo mese");

  // Profilo pubblico: niente "Ha terminato 1 lavoro questo mese".
  const publicPage = await browser.newPage();
  await publicPage.goto(`${new URL(proPage.url()).origin}/professionista/${pro.id}`);
  await expect(publicPage.getByRole("heading", { name: "Etichette Chiare Idraulica" }).first()).toBeVisible();
  await expect(publicPage.getByText(/questo mese/)).toHaveCount(0);

  await clientPage.context().close();
  await proPage.context().close();
  await publicPage.close();
});
