import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { createClient, createProfessional, createRequestWithQuotes, pageAsClient, PHONE, wallDay } from "../fixtures/preventivi";

/**
 * Il riquadro "Prima di accettare" su un telefono stretto (collaudo
 * dell'08/11/2026, E6-01, docs/changelog/2026-11-08-collaudo-lancio-testi-rotti.md):
 * la riga sul saldo automatico si leggeva una lettera per riga, schiacciata
 * dall'importo che non va a capo. Qui il pagamento online è acceso con una
 * risposta finta del server, così compaiono le righe con le cifre.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Il difetto era solo sul telefono stretto.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

test("le righe del riquadro si leggono per intero e la cifra resta dentro il riquadro", async ({ browser }) => {
  const client = await createClient(prisma);
  const pro = await createProfessional(prisma, "Marco Rossi Idraulica");
  const { request, quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(3, "10:00"), paymentOptions: ["ONLINE"] });

  const page = await pageAsClient(browser, client.id, PHONE);
  // Pagamento online acceso come sul sito pubblicato (senza Stripe la CI lo tiene spento).
  await page.route("**/health/features", (route) => route.fulfill({ json: { onlinePayments: true } }));
  await page.goto(`/le-mie-richieste?open=${request.id}`);
  const card = page.locator(`#request-${request.id}`);
  await card.locator(`#quote-${quotes[0].id}`).getByText("Accetta preventivo", { exact: true }).click();
  // Si accetta in una finestra a parte (docs/changelog/2026-11-18-accettare-il-preventivo.md).
  const dialog = page.getByRole("dialog", { name: "Accetta il preventivo" });
  await expect(dialog.getByRole("heading", { name: "Accetta il preventivo" })).toBeVisible();

  const amounts = dialog.getByTestId("quote-accept-amounts");
  await expect(amounts.getByText("Paghi ora, con la carta")).toBeVisible();
  // Un nome solo per il modo: mai più "Online con carta" (docs/changelog/2026-12-20-scritte-pagamenti-quarto-giro.md).
  await expect(dialog.getByText("Online con carta", { exact: false })).toHaveCount(0);
  await expect(amounts.getByText("A lavoro finito", { exact: true })).toBeVisible();
  // Chi fissa la cifra e quando parte l'addebito (docs/changelog/2026-12-17-scritte-pagamenti-chiare.md):
  // prima solo "In automatico, sulla stessa carta".
  // \s: tra la cifra e "€" c'è uno spazio non separabile.
  const REST_HINT = /^Il prezzo finale lo scrive il professionista a lavoro finito\. Solo allora, se non supera 80,00\s€ \(il prezzo più basso del preventivo\), il resto lo prendiamo dalla stessa carta\. Se lo supera ti avvisiamo e da quel momento hai 48 ore: se va bene non devi fare nulla e dopo le 48 ore lo prendiamo, se non sei d'accordo segnali un problema e non prendiamo nulla finché la segnalazione è aperta\.$/;
  await expect(amounts.getByText(REST_HINT)).toBeVisible();

  // Foto del riquadro per guardarlo a occhio (in locale: FOTO_PRIMA_DI_ACCETTARE=percorso.png).
  if (process.env.FOTO_PRIMA_DI_ACCETTARE) {
    await dialog.getByTestId("quote-accept-dialog").screenshot({ path: process.env.FOTO_PRIMA_DI_ACCETTARE });
  }
  const box = (await amounts.boundingBox())!;
  // Niente che sporge dal riquadro.
  expect(await amounts.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  for (const wanted of ["Paghi ora, con la carta", REST_HINT]) {
    const label = String(wanted);
    const text = amounts.getByText(wanted, { exact: true });
    const rect = (await text.boundingBox())!;
    // La colonna del testo è larga almeno 150 px: mai una lettera per riga.
    expect(rect.width, label).toBeGreaterThanOrEqual(150);
    // Niente parole spezzate a metà: l'etichetta sta in tre righe; la spiegazione, che ora è una frase
    // intera a tutta larghezza, in otto delle sue righe piccole (dal 17/12/2026 dice anche cosa succede
    // se non sei d'accordo, docs/changelog/2026-12-17-scritte-pagamenti-terzo-giro.md).
    expect(rect.height, label).toBeLessThanOrEqual(wanted === REST_HINT ? 8 * 20 : 3 * 24);
    expect(rect.x + rect.width, label).toBeLessThanOrEqual(box.x + box.width + 1);
  }
  const amountTexts = await amounts.locator("span, div").filter({ hasText: /^(da )?[\d.,–\s\u00A0]+€( a [\d.,\s\u00A0]+€)?$/ }).all();
  expect(amountTexts.length).toBeGreaterThanOrEqual(1);
  for (const amount of amountTexts) {
    const rect = (await amount.boundingBox())!;
    expect(rect.x + rect.width).toBeLessThanOrEqual(box.x + box.width + 1);
    expect(rect.x).toBeGreaterThanOrEqual(box.x - 1);
  }
  // La cifra del resto sta sulla riga di "A lavoro finito", non sotto la spiegazione.
  const restLabel = (await amounts.getByText("A lavoro finito", { exact: true }).boundingBox())!;
  const restHint = (await amounts.getByText(REST_HINT).boundingBox())!;
  const restAmount = (await amounts.getByText(/^(da|fino a) [\d]/).boundingBox())!;
  expect(restAmount.y).toBeLessThan(restHint.y);
  expect(Math.abs(restAmount.y + restAmount.height - (restLabel.y + restLabel.height))).toBeLessThanOrEqual(8);
  await page.context().close();
});
