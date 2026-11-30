import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { COMPUTER, acceptQuote, createClient, createProfessional, createRequestWithQuotes, pageAsClient, wallDay } from "../fixtures/preventivi";

/**
 * Storico a pezzi di Richieste e lavori (docs/changelog/2026-11-30-storico-a-pezzi.md):
 * i lavori finiti e fermi da più di 3 mesi non arrivano con la pagina, si
 * caricano dalla riga in fondo, da una ricerca o da un link diretto. Un lavoro
 * con la fattura chiesta e non ancora fatta resta tra i recenti.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

async function ageRequest(requestId: string, professionalProfileId: string) {
  const old = new Date(Date.now() - 200 * 24 * 60 * 60_000);
  await prisma.$executeRaw`UPDATE guided_requests SET "updatedAt" = ${old} WHERE id = ${requestId}`;
  await prisma.$executeRaw`UPDATE leads SET "updatedAt" = ${old} WHERE "guidedRequestId" = ${requestId} AND "professionalProfileId" = ${professionalProfileId}`;
  await prisma.$executeRaw`UPDATE quotes SET "updatedAt" = ${old} WHERE "guidedRequestId" = ${requestId}`;
  await prisma.$executeRaw`UPDATE bookings SET "updatedAt" = ${old} WHERE "guidedRequestId" = ${requestId}`;
}

test("professionista: lo storico si carica a pezzi, dalla ricerca e da un link", async ({ browser }) => {
  const pro = await createProfessional(prisma, "Storico Idraulica");
  const owner = await prisma.professionalProfile.findUniqueOrThrow({ where: { id: pro.id } });

  // Un lavoro recente fissato.
  const recent = await createClient(prisma, "Recente");
  const live = await createRequestWithQuotes(prisma, recent.id, [pro.id], { start: wallDay(2, "10:00"), description: "Caldaia da controllare" });
  expect((await acceptQuote(recent.id, live.quotes[0]!.id)).ok).toBe(true);

  // Tre lavori terminati da mesi: uno con la fattura chiesta e non fatta resta tra i recenti.
  const old: Record<string, string> = {};
  for (const [name, description] of [
    ["Vecchio", "Tubo del bagno sostituito"],
    ["Antico", "Lavandino sturato in cucina"],
    ["Fattura", "Boiler cambiato in cantina"],
  ] as const) {
    const client = await createClient(prisma, name);
    const { request, quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(-150, "09:00"), description });
    expect((await acceptQuote(client.id, quotes[0]!.id)).ok).toBe(true);
    await prisma.booking.updateMany({ where: { guidedRequestId: request.id }, data: { status: "COMPLETED", finalAmountEurCents: 9000 } });
    if (name === "Fattura") {
      await prisma.clientInvoiceRequest.create({
        data: { quoteId: quotes[0]!.id, clientId: client.id, kind: "PERSON", name: "Fattura Rossi", taxCode: "RSSFTT80A01H501X", street: "Via Po", houseNumber: "2", postalCode: "10121", city: "Torino", province: "TO" },
      });
    }
    await ageRequest(request.id, pro.id);
    old[name] = request.id;
  }

  const page = await pageAsClient(browser, owner.userId, COMPUTER);
  await page.goto("/dashboard/richieste");
  const tiles = page.getByRole("group", { name: "Lavori per stato" });
  // Solo il lavoro con la fattura da fare arriva con la pagina.
  await expect(tiles.getByRole("button", { name: /^1 Terminati/ })).toBeVisible();
  await expect(page.getByText("2 lavori finiti da più di 3 mesi")).toBeVisible();
  await expect(page.locator('[id^="request-"]')).toHaveCount(2);

  // "Mostra" li porta nella pagina, con i numeri dei riquadri.
  await page.getByRole("button", { name: "Mostra 2" }).click();
  await expect(tiles.getByRole("button", { name: /^3 Terminati/ })).toBeVisible();
  await expect(page.getByText(/lavori? finit[io] da più di 3 mesi/)).toHaveCount(0);
  await page.screenshot({ path: "test-results/richieste-storico-caricato.png" });

  // Una ricerca su un lavoro vecchio propone di cercare anche nello storico.
  await page.goto("/dashboard/richieste");
  await page.getByPlaceholder("Cerca in ogni campo della richiesta...").fill("sturato");
  await expect(page.locator('[id^="request-"]')).toHaveCount(0);
  await page.getByRole("button", { name: "Cerca anche lì" }).click();
  await expect(page.locator('[id^="request-"]')).toHaveCount(1);
  await expect(page.getByText("Lavandino sturato in cucina").first()).toBeVisible();

  // Un link diretto (email, notifica) apre anche un lavoro dello storico.
  const lead = await prisma.lead.findFirstOrThrow({ where: { guidedRequestId: old.Vecchio, professionalProfileId: pro.id } });
  await page.goto(`/dashboard/richieste?open=${old.Vecchio}`);
  await expect(page.locator(`#request-${lead.id}`)).toBeVisible();
  await expect(page.getByText("Tubo del bagno sostituito").first()).toBeVisible();
  await page.context().close();
});
