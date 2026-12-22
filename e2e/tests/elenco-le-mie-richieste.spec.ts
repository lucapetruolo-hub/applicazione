import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { COMPUTER, PHONE, acceptQuote, createClient, createProfessional, createRequestWithQuotes, pageAsClient, wallDay } from "../fixtures/preventivi";

/**
 * Vista Elenco di Le mie richieste (docs/changelog/2026-11-30-elenco-le-mie-richieste.md):
 * interruttore Schede/Elenco, gruppi con le parole del cliente, Terminati
 * chiuso di serie, la riga apre la scheda di sempre, scelta ricordata.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: telefono e computer si provano qui dentro.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

const group = (page: Page, title: string) => page.getByRole("region", { name: title, exact: true });

for (const [device, size] of [
  ["telefono", PHONE],
  ["computer", COMPUTER],
] as const) {
  test(`cliente: Elenco per stato e scelta ricordata (${device})`, async ({ browser }) => {
    const client = await createClient(prisma, "Laura");
    const proA = await createProfessional(prisma, "Elenco Cliente A");
    const proB = await createProfessional(prisma, "Elenco Cliente B");
    const category = await prisma.category.findFirstOrThrow({ where: { slug: "idraulico" } });

    // Due preventivi da guardare sulla stessa richiesta.
    await createRequestWithQuotes(prisma, client.id, [proA.id, proB.id], { start: wallDay(5, "10:00"), description: "Scarico del bagno lento" });
    // Un lavoro fissato e uno terminato.
    const fixed = await createRequestWithQuotes(prisma, client.id, [proA.id], { start: wallDay(3, "09:00"), description: "Rubinetto che perde" });
    expect((await acceptQuote(client.id, fixed.quotes[0]!.id)).ok).toBe(true);
    const done = await createRequestWithQuotes(prisma, client.id, [proB.id], { start: wallDay(-6, "15:00"), description: "Caldaia revisionata" });
    expect((await acceptQuote(client.id, done.quotes[0]!.id)).ok).toBe(true);
    await prisma.booking.updateMany({ where: { guidedRequestId: done.request.id }, data: { status: "COMPLETED", finalAmountEurCents: 12000 } });
    // Il professionista ha già scaricato la ricevuta: per il cliente è un documento nuovo.
    const doneBooking = await prisma.booking.findFirstOrThrow({ where: { guidedRequestId: done.request.id } });
    await prisma.courtesyDocument.create({ data: { bookingId: doneBooking.id, professionalProfileId: proB.id, kind: "RECEIPT", year: new Date().getFullYear(), receiptNumber: "7", pdfDownloadedAt: new Date() } });
    // Una richiesta ancora senza preventivi.
    await prisma.guidedRequest.create({ data: { clientId: client.id, categoryId: category.id, description: "Lavandino da montare", city: "Bologna", serviceMode: "HOME" } });

    const page = await pageAsClient(browser, client.id, size);
    await page.goto("/le-mie-richieste");
    const listView = page.getByRole("button", { name: "Elenco", exact: true });
    await expect(page.getByRole("button", { name: "Schede", exact: true })).toHaveAttribute("aria-pressed", "true");
    await listView.click();
    await expect(listView).toHaveAttribute("aria-pressed", "true");

    for (const title of ["Da rispondere", "Fissati", "In attesa del professionista"]) {
      await expect(group(page, title).getByRole("button", { name: new RegExp(`^${title}`) }).first()).toHaveAttribute("aria-expanded", "true");
    }
    const finishedHead = group(page, "Terminati").getByRole("button", { name: /^Terminati/ }).first();
    await expect(finishedHead).toHaveAttribute("aria-expanded", "false");
    await expect(group(page, "Da rispondere")).toContainText("2 preventivi");
    await expect(group(page, "Fissati")).toContainText("Elenco Cliente A");
    await page.screenshot({ path: `test-results/elenco-cliente-${device}.png`, fullPage: true });

    if (device === "computer") {
      // Prezzo e orario interi, anche a quattro cifre: vanno a capo, non si tagliano
      // (docs/changelog/2026-12-22-da-chiudere-annullato-prezzo.md).
      const fixedRow = page.locator(`#request-${fixed.request.id}`);
      const cut = () => fixedRow.locator("td").evaluateAll((cells) => [cells.at(-1)!, cells[3]!].some((cell) => [cell, ...cell.querySelectorAll("*")].some((node) => node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1)));
      expect(await cut()).toBe(false);
      await fixedRow.locator("td").last().evaluate((cell) => { cell.textContent = (cell.textContent ?? "").replace(/80.120/, "1.250–1.480"); });
      await expect(fixedRow.locator("td").last()).toContainText("1.250–1.480");
      expect(await cut()).toBe(false);
      await fixedRow.locator("td").last().evaluate((cell) => { cell.textContent = (cell.textContent ?? "").replace("1.250–1.480", "80–120"); });
      // Lo stato si legge intero, anche quello più lungo
      // (docs/changelog/2026-12-22-annullato-prezzo-non-finito-stato.md).
      for (const label of ["Preventivo ricevuto", "In attesa di preventivo"]) {
        const pill = page.locator("td").getByText(label, { exact: true });
        await expect(pill).toBeVisible();
        expect(await pill.evaluate((node) => node.scrollWidth <= node.clientWidth + 1 && node.getBoundingClientRect().right <= node.closest("td")!.getBoundingClientRect().right)).toBe(true);
      }
      // "Ultimo aggiornamento": l'accettazione del preventivo, con data e ora.
      await expect(page.locator(`#request-${fixed.request.id}`)).toContainText(/accettato/);
      // "Documenti": il preventivo del lavoro fissato si scarica dalla riga.
      // Prima si porta la riga in vista: la tendina si chiude se la pagina scorre, e con
      // "Tocca a te" in cima la riga sta più in basso (docs/changelog/2026-12-01-tocca-a-te-cliente.md).
      const documents = page.locator(`#request-${fixed.request.id}`).getByRole("button", { name: "Documenti" });
      await documents.scrollIntoViewIfNeeded();
      await documents.click();
      const docs = page.getByRole("group", { name: "Documenti da scaricare" });
      await expect(docs.getByRole("button", { name: /Preventivo per/ })).toBeVisible();
      await page.screenshot({ path: `test-results/elenco-cliente-${device}-documenti.png` });
      await page.keyboard.press("Escape");
    }

    await finishedHead.click();
    await expect(group(page, "Terminati")).toContainText(/120/);

    if (device === "computer") {
      // Pallino sul documento nuovo; scaricata la copia, se ne va (anche dopo aver ricaricato la pagina).
      const doneRow = page.locator(`#request-${done.request.id}`);
      const freshDocuments = doneRow.getByRole("button", { name: "Documenti, nuovo documento da scaricare" });
      await freshDocuments.scrollIntoViewIfNeeded();
      await freshDocuments.click();
      const copy = page.getByRole("group", { name: "Documenti da scaricare" }).getByRole("button", { name: /^Copia:/ });
      await expect(copy).toContainText("Nuovo");
      await page.screenshot({ path: `test-results/elenco-cliente-${device}-documento-nuovo.png` });
      const download = page.waitForEvent("download");
      await copy.click();
      expect((await download).suggestedFilename()).toMatch(/\.pdf$/);
      await expect(doneRow.getByRole("button", { name: "Documenti", exact: true })).toBeVisible();
      await page.keyboard.press("Escape");
      expect((await prisma.courtesyDocument.findUniqueOrThrow({ where: { bookingId: doneBooking.id } })).clientDownloadedAt).not.toBeNull();
    }

    // La riga apre sotto la scheda di sempre.
    const row = page.locator(`#request-${fixed.request.id}`);
    await row.getByRole("button").first().click();
    await expect(page.getByText("Rubinetto che perde").first()).toBeVisible();
    await page.screenshot({ path: `test-results/elenco-cliente-${device}-aperta.png` });

    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.filter((v) => v.impact === "critical" || v.impact === "serious")).toEqual([]);

    await page.reload();
    await expect(page.getByRole("button", { name: "Elenco", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(group(page, "Fissati")).toBeVisible();
    await page.context().close();
  });
}
