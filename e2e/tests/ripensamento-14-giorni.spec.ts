import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { acceptQuote, createClient, createProfessional, createRequestWithQuotes, pageAsClient, PHONE, wallFromNow, worksAs } from "../fixtures/preventivi";

/**
 * Ripensamento di 14 giorni e acconto (docs/changelog/2026-12-23-ripensamento-14-giorni-soldi.md):
 * stesso preventivo "acconto non rimborsabile" (50% di 80 €), stesso lavoro fra
 * poche ore. Con chi ha la partita IVA torna tutto; con chi lavora da privato
 * a lui resta al massimo il 30% del prezzo.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Regole uguali ovunque: basta un telefono.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

async function jobInAFewHours(isPrivate: boolean) {
  const client = await createClient(prisma);
  const pro = await createProfessional(prisma, isPrivate ? "Marco Rossi" : "Marco Rossi Idraulica");
  await worksAs(prisma, pro.id, isPrivate ? "PRIVATE_INDIVIDUAL" : "SOLE_PROPRIETOR");
  const { request, quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallFromNow(10 * 60), paymentOptions: ["ONLINE"] });
  await prisma.quote.update({ where: { id: quotes[0].id }, data: { lateCancelKeepsDeposit: true, depositPercent: 50, cancellationNoticeHours: 24 } });
  return { client, request, quote: quotes[0] };
}

/** Accettato e con i 40 € di acconto già pagati con la carta (senza Stripe nelle prove). */
async function paidDeposit(clientId: string, quoteId: string) {
  // Senza la chiave Stripe il pagamento online non si può scegliere: si accetta
  // in diretto e l'acconto con la carta si scrive a mano.
  await prisma.quote.update({ where: { id: quoteId }, data: { paymentOptions: ["ONLINE", "DIRECT"] } });
  expect((await acceptQuote(clientId, quoteId)).ok).toBe(true);
  const booking = await prisma.booking.findUniqueOrThrow({ where: { quoteId } });
  await prisma.jobPayment.update({
    where: { bookingId: booking.id },
    data: { paymentMethod: "MANOVIA", onlineStage: "DEPOSIT_PAID", depositEurCents: 4000, paidEurCents: 4000, depositPaidAt: new Date() },
  });
  return booking;
}

async function shot(page: import("@playwright/test").Page, name: string) {
  if (!process.env.E2E_SHOTS_DIR) return;
  await page.waitForTimeout(600); // la finestra finisce di comparire
  await page.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/${name}.png` });
}

for (const isPrivate of [false, true]) {
  test(isPrivate ? "con chi lavora da privato, annullando tardi, a lui restano 24 € e gli altri 16 € tornano" : "con la partita IVA, entro 14 giorni, l'acconto torna tutto anche poche ore prima", async ({ browser }) => {
    const { client, request, quote } = await jobInAFewHours(isPrivate);
    const page = await pageAsClient(browser, client.id, PHONE);
    await page.route("**/health/features", (route) => route.fulfill({ json: { onlinePayments: true } }));

    await page.goto(`/le-mie-richieste?open=${request.id}`);
    const card = page.locator(`#quote-${quote.id}`);
    await expect(card).toBeVisible();
    if (isPrivate) await expect(card.getByText("al professionista resta al massimo il 30% del prezzo", { exact: false })).toBeVisible();
    else await expect(card.getByText("non è rimborsabile", { exact: false })).toHaveCount(0);
    await shot(page, `preventivo-${isPrivate ? "privato" : "iva"}`);

    const booking = await paidDeposit(client.id, quote.id);
    expect(booking.withdrawalUntil === null).toBe(isPrivate);
    await page.reload();
    const line = page.getByTestId(isPrivate ? "booking-cancel-money" : "withdraw-note").first();
    await line.scrollIntoViewIfNeeded();
    await expect(line).toContainText(isPrivate ? /al professionista restano 24,00\s€, il 30% del prezzo: il resto ti torna sulla carta/ : /Prima che il lavoro inizi lo annulli senza spese e ti torna quello che hai pagato/);
    await shot(page, `lavoro-${isPrivate ? "privato" : "iva"}`);

    // Con la partita IVA il pulsante è quello di legge (docs/changelog/2026-12-23-ripensamento-14-giorni-recedi.md).
    await page.getByRole("button", { name: isPrivate ? "Annulla il lavoro" : "Recedi dal contratto qui" }).first().click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText(isPrivate ? /a lui restano 24,00\s€\. Gli altri 16,00\s€ ti tornano sulla carta/ : /I 40,00\s€ che hai pagato online ti tornano tutti sulla carta entro 14 giorni/);
    await shot(page, `annulla-${isPrivate ? "privato" : "iva"}`);
    await dialog.getByRole("button", { name: isPrivate ? "Sì, annulla il lavoro" : "Conferma recesso" }).click();
    await expect.poll(async () => (await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe("CANCELED");

    // Senza Stripe il rimborso passa alla Finanza: la cifra è quella che torna al cliente.
    await expect.poll(async () => (await prisma.refund.findFirst({ where: { jobPayment: { bookingId: booking.id } } }))?.amountEurCents).toBe(isPrivate ? 1600 : 4000);
    const [after, payment] = await Promise.all([
      prisma.booking.findUniqueOrThrow({ where: { id: booking.id } }),
      prisma.jobPayment.findUniqueOrThrow({ where: { bookingId: booking.id } }),
    ]);
    expect(after.canceledLate).toBe(isPrivate);
    expect(after.withdrawnAt === null).toBe(isPrivate);
    expect(await prisma.notification.count({ where: { userId: client.id, type: "JOB_WITHDRAWAL_RECEIVED" } })).toBe(isPrivate ? 0 : 1);
    expect(payment.depositKeptAt !== null).toBe(isPrivate);
    if (isPrivate) expect(payment.grossAmountEurCents).toBe(2400);
    await page.context().close();
  });
}
