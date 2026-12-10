import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { COMPUTER, PHONE, acceptQuote, createClient, createProfessional, createRequestWithQuotes, pageAsClient, wallDay } from "../fixtures/preventivi";

/**
 * Pagamento a tappe (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md):
 * il professionista preme "Tappa finita" in Agenda, il cliente dice "Non
 * ancora" con il motivo, poi "Va bene". Senza Stripe in questa prova la carta
 * non paga: la tappa resta da pagare con il link, come quando la banca rifiuta.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: telefono e computer si provano qui dentro.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`Tappa finita, Non ancora, Va bene (${device})`, async ({ browser }) => {
    const pro = await createProfessional(prisma, `Tappe ${device}`);
    const client = await createClient(prisma);
    const { quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(5, "08:00"), end: wallDay(12, "17:00"), description: `Ristrutturazione del bagno (${device}).` });
    expect((await acceptQuote(client.id, quotes[0]!.id)).status).toBe(201);
    const accepted = await prisma.booking.findFirstOrThrow({ where: { quoteId: quotes[0]!.id } });
    const booking = await prisma.booking.update({ where: { id: accepted.id }, data: { scheduledAt: wallDay(-1, "00:01"), scheduledEndAt: wallDay(5, "23:59") } });
    const jp = await prisma.jobPayment.upsert({
      where: { bookingId: booking.id },
      create: { bookingId: booking.id, paymentMethod: "MANOVIA", onlineStage: "DEPOSIT_PAID", grossAmountEurCents: 300000, netAmountEurCents: 300000, depositEurCents: 90000, paidEurCents: 90000 },
      update: { paymentMethod: "MANOVIA", onlineStage: "DEPOSIT_PAID", depositEurCents: 90000, paidEurCents: 90000 },
    });
    await prisma.jobPaymentStage.createMany({
      data: [
        { jobPaymentId: jp.id, number: 1, percent: 40, amountEurCents: 120000 },
        { jobPaymentId: jp.id, number: 2, percent: 20, amountEurCents: 60000 },
      ],
    });
    const owner = await prisma.professionalProfile.findUniqueOrThrow({ where: { id: pro.id } });

    const page = await pageAsClient(browser, owner.userId, size);
    await page.goto(`/dashboard/agenda?booking=${booking.id}`);
    const section = page.getByTestId("job-stages");
    await expect(section).toContainText("Tappa 1 · 40%");
    await section.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `test-results/tappe-pro-${device}.png` });
    await page.getByRole("button", { name: "Tappa 1 finita" }).click();
    await expect(section).toContainText("Aspetta il cliente");
    await expect.poll(() => prisma.notification.count({ where: { userId: client.id, type: "JOB_STAGE_DONE" } })).toBe(1);
    await page.context().close();

    const clientPage = await pageAsClient(browser, client.id, size);
    await clientPage.goto(`/le-mie-richieste?tab=lavori&open=${booking.guidedRequestId}`);
    const card = clientPage.getByTestId("client-stage");
    await expect(card).toContainText("Tappa 1 finita");
    await card.scrollIntoViewIfNeeded();
    await clientPage.waitForTimeout(600);
    await clientPage.screenshot({ path: `test-results/tappe-cliente-${device}.png` });
    await card.getByRole("button", { name: "Non ancora" }).click();
    await clientPage.getByLabel("Cosa manca?").fill("Manca ancora la doccia");
    await card.getByRole("button", { name: "Manda al professionista" }).click();
    await expect(card).toBeHidden();
    await expect.poll(async () => (await prisma.jobPaymentStage.findFirstOrThrow({ where: { jobPaymentId: jp.id, number: 1 } })).rejectNote).toBe("Manca ancora la doccia");
    await expect.poll(() => prisma.notification.count({ where: { userId: owner.userId, type: "JOB_STAGE_REJECTED" } })).toBe(1);

    // Di nuovo "Tappa finita", poi "Va bene": senza Stripe la tappa resta da pagare con il link.
    await prisma.jobPaymentStage.updateMany({ where: { jobPaymentId: jp.id, number: 1 }, data: { status: "DONE", doneAt: new Date(), autoConfirmAt: new Date(Date.now() + 48 * 3600_000) } });
    await clientPage.reload();
    await card.getByRole("button", { name: "Va bene, paga la tappa" }).click();
    await expect(card).toContainText("Paga la tappa 1");
    await expect(card.getByRole("button", { name: "Paga la tappa" })).toBeVisible();
    await expect(clientPage.getByTestId("client-stages")).toContainText("Da pagare");
    await clientPage.context().close();
  });
}
