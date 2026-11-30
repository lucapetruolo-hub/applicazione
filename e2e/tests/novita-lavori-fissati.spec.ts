import { expect, test, type Locator, type Page } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { acceptQuote, COMPUTER, createClient, createProfessional, createRequestWithQuotes, pageAsClient, PHONE, wallDay } from "../fixtures/preventivi";

/**
 * Etichetta della scheda in "Richieste e lavori": "Nuovo" solo su una
 * richiesta da preventivare; su un lavoro fissato dice cosa è successo e,
 * se è solo un messaggio, sparisce a scheda aperta (il numero è già su
 * "Messaggi"). docs/changelog/2026-11-30-nuovo-sui-lavori-fissati.md e
 * docs/changelog/2026-11-30-etichetta-cosa-e-successo.md.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: l'etichetta non dipende dal fuso.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

/** Finestra alta quanto serve: niente barra fissa sopra le schede nella foto. */
async function photo(page: Page, target: Locator, file: string) {
  const width = page.viewportSize()!.width;
  await page.setViewportSize({ width, height: 3200 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  await target.screenshot({ path: `${process.env.FOTO_DIR}/${file}` });
}

const label = (card: Locator, text: string) => card.getByText(text, { exact: true }).filter({ visible: true });

for (const [name, device] of [
  ["telefono", PHONE],
  ["computer", COMPUTER],
] as const) {
  test(`etichetta che dice cosa è successo (${name})`, async ({ browser }) => {
    const pro = await createProfessional(prisma, "Marco Idraulica");

    // Lavoro appena accettato: la notifica "preventivo accettato" la crea l'API.
    const acceptedClient = await createClient(prisma, "Ornella");
    const { quotes: acceptedQuotes } = await createRequestWithQuotes(prisma, acceptedClient.id, [pro.id], { start: wallDay(3, "09:00"), end: wallDay(3, "12:00") });
    expect((await acceptQuote(acceptedClient.id, acceptedQuotes[0].id)).status).toBe(201);

    // Lavoro fissato già letto, poi un messaggio del cliente.
    const chatClient = await createClient(prisma, "Paola");
    const { request: chatRequest, quotes: chatQuotes } = await createRequestWithQuotes(prisma, chatClient.id, [pro.id], { start: wallDay(5, "14:00"), end: wallDay(5, "16:00") });
    expect((await acceptQuote(chatClient.id, chatQuotes[0].id)).status).toBe(201);
    const chatNotifications = await prisma.notification.findMany({ where: { userId: pro.userId, readAt: null } });
    await prisma.notification.updateMany({
      where: { id: { in: chatNotifications.filter((n) => (n.payload as { guidedRequestId?: string }).guidedRequestId === chatRequest.id).map((n) => n.id) } },
      data: { readAt: new Date() },
    });
    await prisma.notification.create({
      data: { userId: pro.userId, channel: "PUSH", type: "TIMELINE_MESSAGE_FROM_CLIENT", payload: { guidedRequestId: chatRequest.id, professionalProfileId: pro.id }, sentAt: new Date() },
    });

    // Richiesta ancora da preventivare, segnata "da leggere".
    const newClient = await createClient(prisma, "Teresa");
    const { request: fresh, quotes: freshQuotes } = await createRequestWithQuotes(prisma, newClient.id, [pro.id], { start: wallDay(4, "09:00") });
    await prisma.quoteItem.deleteMany({ where: { quoteId: freshQuotes[0].id } });
    await prisma.quote.delete({ where: { id: freshQuotes[0].id } });
    await prisma.guidedRequestUserState.create({ data: { userId: pro.userId, guidedRequestId: fresh.id, markedUnreadAt: new Date() } });

    const page = await pageAsClient(browser, pro.userId, device);
    await page.goto("/dashboard/richieste");

    const card = (client: string) => page.locator('[id^="request-"]').filter({ has: page.getByText(client, { exact: true }) });
    const acceptedCard = card("Ornella Bianchi");
    const chatCard = card("Paola Bianchi");
    const freshCard = card("Teresa");

    await expect(label(acceptedCard, "Preventivo accettato")).toBeVisible();
    await expect(label(chatCard, "Nuovo messaggio")).toBeVisible();
    // Da leggere e basta: fondo delle notizie, non quello ocra di "c'è da fare".
    await expect(label(acceptedCard, "Preventivo accettato").locator("..")).not.toHaveCSS("background-color", "rgb(255, 243, 214)");
    await expect(label(freshCard, "Nuovo")).toBeVisible();
    for (const fixed of [acceptedCard, chatCard]) {
      await expect(fixed.getByText("Nuovo", { exact: true })).toHaveCount(0);
      await expect(fixed.getByText("Novità", { exact: true })).toHaveCount(0);
    }
    // Foto per la PR, solo se richieste (FOTO_DIR).
    if (process.env.FOTO_DIR) await photo(page, acceptedCard.locator(".."), `${name}.png`);

    // A scheda aperta il messaggio si vede già sul pulsante "Messaggi": niente etichetta.
    await chatCard.getByRole("button", { name: "Apri la richiesta" }).click();
    await expect(chatCard.getByRole("button", { name: /Messaggi/ })).toBeVisible();
    await expect(chatCard.getByText("Nuovo messaggio", { exact: true })).toHaveCount(0);
    if (process.env.FOTO_DIR) await photo(page, chatCard, `${name}-aperta.png`);

    await page.context().close();
  });
}

test("cliente: l'etichetta dice cosa è successo, col colore delle scadenze se c'è da fare qualcosa, e non ripete la fase", async ({ browser }) => {
  const pro = await createProfessional(prisma, "Sara Impianti");
  const client = await createClient(prisma, "Lucia");
  const { request: first, quotes: firstQuotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(6, "10:00"), description: "Scarico del bagno lento." });
  const { request: second, quotes: secondQuotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(7, "10:00"), description: "Rubinetto che gocciola." });
  for (const [request, quote, type] of [
    [first, firstQuotes[0], "NEW_QUOTE"],
    [second, secondQuotes[0], "QUOTE_UPDATED"],
  ] as const) {
    await prisma.notification.create({ data: { userId: client.id, channel: "PUSH", type, payload: { guidedRequestId: request.id, quoteId: quote.id }, sentAt: new Date() } });
  }

  const page = await pageAsClient(browser, client.id, PHONE);
  await page.goto("/le-mie-richieste");
  // Due richieste: con una sola la scheda si apre da sola, e aperta mostra "Da leggere" sul preventivo.
  const firstCard = page.locator(`#request-${first.id}`);
  const secondCard = page.locator(`#request-${second.id}`);

  // "Nuovo preventivo" ripeterebbe la pillola "Preventivo ricevuto": niente etichetta.
  await expect(label(firstCard, "Preventivo ricevuto")).toBeVisible();
  await expect(firstCard.getByText("Nuovo preventivo", { exact: true })).toHaveCount(0);
  await expect(firstCard.getByText("Novità", { exact: true })).toHaveCount(0);

  // Chiede di fare qualcosa: fondo ocra delle scadenze, non quello delle notizie.
  const badge = label(secondCard, "Preventivo aggiornato");
  await expect(badge).toBeVisible();
  await expect(badge.locator("..")).toHaveCSS("background-color", "rgb(255, 243, 214)");
  if (process.env.FOTO_DIR) await photo(page, secondCard.locator(".."), "cliente-telefono.png");
  await page.context().close();
});
