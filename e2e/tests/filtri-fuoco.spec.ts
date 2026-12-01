import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { COMPUTER, PHONE, createClient, createProfessional, pageAsClient } from "../fixtures/preventivi";

/**
 * Aprendo "Filtri" nessuna tendina riceve il fuoco da sola: da telefono il
 * fuoco su una tendina la apre (su iPhone si apriva "A domicilio / Online"
 * senza tocco, docs/changelog/2026-12-01-filtri-senza-tendina-aperta.md).
 * Il fuoco resta sulla finestra, un Tab porta al primo comando ed Esc chiude.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: telefono e computer si provano qui dentro.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

async function setup() {
  const pro = await createProfessional(prisma, "Fuoco Idraulica");
  const client = await createClient(prisma);
  const category = await prisma.category.findFirstOrThrow({ where: { slug: "idraulico" } });
  // Due richieste: con una sola il cliente la vede già aperta, senza la riga dei Filtri.
  for (const description of ["Perdita sotto il lavello", "Scaldabagno da sostituire"]) {
    const request = await prisma.guidedRequest.create({
      data: { clientId: client.id, categoryId: category.id, description, city: "Latina", serviceMode: "HOME", professionalProfileId: pro.id },
    });
    await prisma.lead.create({ data: { guidedRequestId: request.id, professionalProfileId: pro.id, priceEurCents: 0 } });
  }
  return { proUserId: pro.userId, clientId: client.id };
}

for (const [name, device] of [
  ["telefono", PHONE],
  ["computer", COMPUTER],
] as const) {
  for (const [who, path] of [
    ["professionista", "/dashboard/richieste"],
    ["cliente", "/le-mie-richieste"],
  ] as const) {
    test(`${name}, ${who}: aprendo Filtri nessuna tendina si apre da sola`, async ({ browser }) => {
      const ids = await setup();
      const page = await pageAsClient(browser, who === "cliente" ? ids.clientId : ids.proUserId, device);
      await page.goto(path);
      const opener = page.getByRole("button", { name: /^Filtri( \(\d+\))?$/ }).filter({ visible: true });
      await opener.click();

      const dialog = page.getByRole("dialog", { name: "Filtri" });
      await expect(dialog).toBeVisible();
      await expect(dialog).toBeFocused();
      expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe("SELECT");

      // Con la tastiera un Tab porta dentro la finestra, sul primo comando.
      await page.keyboard.press("Tab");
      expect(await dialog.evaluate((node) => node.contains(document.activeElement) && document.activeElement !== node)).toBe(true);

      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(opener).toBeFocused();
    });
  }
}
