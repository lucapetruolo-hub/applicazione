import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { acceptQuote, askEarlyStart, COMPUTER, createClient, createProfessional, createRequestWithQuotes, pageAsClient, PHONE, wallDay, wallFromNow, worksAs } from "../fixtures/preventivi";

/**
 * Prima di accettare (docs/changelog/2026-12-23-ripensamento-14-giorni-accettazione.md):
 * i 14 giorni in vista, i contatti di chi lavora, la casella per iniziare
 * prima. Con chi lavora da privato niente di tutto questo.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Regole uguali ovunque: basta un progetto, le misure sono due.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

async function setup(isPrivate: boolean, days = 3) {
  const client = await createClient(prisma);
  const pro = await createProfessional(prisma, isPrivate ? "Marco Rossi" : "Marco Rossi Idraulica");
  await worksAs(prisma, pro.id, isPrivate ? "PRIVATE_INDIVIDUAL" : "SOLE_PROPRIETOR");
  await prisma.professionalFiscalProfile.update({
    where: { professionalProfileId: pro.id },
    data: { businessName: "Marco Rossi Idraulica", vatNumber: "01234567897", registeredStreet: "Via Roma", registeredHouseNumber: "1", registeredPostalCode: "04100", registeredCity: "Latina", registeredProvince: "LT" },
  });
  const { request, quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(days, "10:00") });
  return { client, pro, request, quote: quotes[0] };
}

async function shot(target: import("@playwright/test").Page | import("@playwright/test").Locator, name: string) {
  if (process.env.E2E_SHOTS_DIR) await target.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/${name}.png` });
}

for (const [size, viewport] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`partita IVA, ${size}: 14 giorni e contatti in vista, senza casella non si accetta`, async ({ browser }) => {
    const { client, pro, request, quote } = await setup(false);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: pro.userId } });
    const page = await pageAsClient(browser, client.id, viewport);
    const sellerCalls: string[] = [];
    page.on("request", (r) => r.url().includes("/seller") && sellerCalls.push(r.url()));
    await page.goto(`/le-mie-richieste?open=${request.id}`);
    const card = page.locator(`#quote-${quote.id}`);
    await expect(card).toBeVisible();
    // I contatti si leggono solo aprendo la finestra.
    expect(sellerCalls).toEqual([]);
    await expect(page.getByText(user.email ?? "")).toHaveCount(0);

    await card.getByText("Accetta preventivo", { exact: true }).click();
    const withdrawal = page.getByTestId("quote-accept-withdrawal");
    await expect(withdrawal).toContainText("Hai 14 giorni per ripensarci, fino a");
    await expect(page.getByTestId("quote-accept-seller")).toContainText(`Contatti di Marco Rossi Idraulica: telefono`);
    await expect(page.getByTestId("quote-accept-seller")).toContainText(`email ${user.email}`);
    // L'indirizzo di casa di una ditta individuale non si vede.
    await expect(page.getByText("Via Roma 1", { exact: false })).toHaveCount(0);
    const checkbox = page.getByTestId("early-start").getByRole("checkbox");
    await expect(checkbox).not.toBeChecked();
    await withdrawal.scrollIntoViewIfNeeded();
    await shot(page, `accetta-1-${size}`);
    await page.getByTestId("info-ripensamento").first().click();
    await expect(page.getByText("paghi solo la parte già fatta", { exact: false })).toBeVisible();
    if (process.env.E2E_SHOTS_DIR) await page.waitForTimeout(500);
    await shot(page, `accetta-i-${size}`);
    await page.keyboard.press("Escape");

    const accept = page.getByText("Accetta con obbligo di pagare", { exact: true });
    await accept.click();
    await expect(page.getByText("Spunta la casella per confermare questa data", { exact: false })).toBeVisible();
    expect(await prisma.booking.count({ where: { quoteId: quote.id } })).toBe(0);
    await accept.scrollIntoViewIfNeeded();
    await shot(page, `accetta-2-${size}`);

    await askEarlyStart(page);
    await accept.click();
    await expect.poll(() => prisma.booking.count({ where: { quoteId: quote.id } })).toBe(1);
    const booking = await prisma.booking.findUniqueOrThrow({ where: { quoteId: quote.id } });
    expect(booking.earlyStartRequestedAt).not.toBeNull();
    expect((booking.acceptedTerms as { earlyStartRequest?: string }).earlyStartRequest).toContain("Chiedo di iniziare prima che finiscano i 14 giorni");
    await page.context().close();
  });
}

test("con chi lavora da privato, o oltre i 14 giorni, niente casella", async ({ browser }) => {
  for (const [isPrivate, days] of [[true, 3], [false, 30]] as const) {
    const { client, request, quote } = await setup(isPrivate, days);
    const page = await pageAsClient(browser, client.id, PHONE);
    await page.goto(`/le-mie-richieste?open=${request.id}`);
    await page.locator(`#quote-${quote.id}`).getByText("Accetta preventivo", { exact: true }).click();
    await expect(page.getByText("Accetta con obbligo di pagare", { exact: true })).toBeVisible();
    await expect(page.getByTestId("quote-accept-withdrawal")).toHaveCount(isPrivate ? 0 : 1);
    await expect(page.getByTestId("quote-accept-seller")).toHaveCount(isPrivate ? 0 : 1);
    await expect(page.getByTestId("early-start")).toHaveCount(0);
    await page.context().close();
  }
});

test("voce aggiunta a lavoro iniziato: si accetta solo con la casella", async ({ browser }) => {
  const { client, request, quote } = await setup(false, 1);
  expect((await acceptQuote(client.id, quote.id)).ok).toBe(true);
  const booking = await prisma.booking.update({ where: { quoteId: quote.id }, data: { scheduledAt: wallFromNow(-60), scheduledEndAt: wallFromNow(120) } });
  await prisma.bookingExtraItem.create({ data: { bookingId: booking.id, name: "Rubinetto nuovo del bagno", priceEurCents: 4500 } });
  const page = await pageAsClient(browser, client.id, PHONE);
  await page.goto(`/le-mie-richieste?open=${request.id}`);
  const extra = page.getByTestId("extra-item-early-start");
  await extra.scrollIntoViewIfNeeded();
  await shot(page, "voce-telefono");
  const accept = page.getByRole("button", { name: "Accetta", exact: true });
  await accept.click();
  await expect(page.getByText("Per accettare questa voce spunta la casella.")).toBeVisible();
  await extra.getByRole("checkbox").check();
  await accept.click();
  await expect.poll(async () => (await prisma.bookingExtraItem.findFirstOrThrow({ where: { bookingId: booking.id } })).earlyStartRequestedAt).not.toBeNull();
  await page.context().close();
});

test("data anticipata dal professionista: si accetta solo con la casella", async ({ browser }) => {
  // Lavoro fra 30 giorni: accettato senza casella, poi anticipato dal professionista.
  const { client, request, quote } = await setup(false, 30);
  expect((await acceptQuote(client.id, quote.id)).ok).toBe(true);
  const booking = await prisma.booking.findUniqueOrThrow({ where: { quoteId: quote.id } });
  await prisma.booking.update({ where: { id: booking.id }, data: { earlyStartRequestedAt: null, rescheduleRequestedAt: new Date(), rescheduleProposedBy: "PROFESSIONAL", rescheduleRounds: 1 } });
  await prisma.quote.update({ where: { id: quote.id }, data: { clientProposedDate: wallDay(4, "09:00"), clientProposedEndDate: wallDay(4, "10:00") } });

  const page = await pageAsClient(browser, client.id, PHONE);
  await page.goto(`/le-mie-richieste?open=${request.id}`);
  const early = page.getByTestId("early-start");
  await early.evaluate((element) => element.scrollIntoView({ block: "end" }));
  await shot(page.locator(`#request-${request.id}`), "data-telefono");
  await page.getByRole("button", { name: /Accetta (la )?nuova data/ }).first().click();
  await expect(page.getByText("Spunta la casella per confermare questa data", { exact: false })).toBeVisible();
  await askEarlyStart(page);
  await page.getByRole("button", { name: /Accetta (la )?nuova data/ }).first().click();
  await expect.poll(async () => (await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).scheduledAt.toISOString()).toBe(wallDay(4, "09:00").toISOString());
  await page.context().close();
});
