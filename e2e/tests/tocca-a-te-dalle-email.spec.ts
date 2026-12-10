import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { PHONE, acceptQuote, createClient, createProfessional, createRequestWithQuotes, pageAsClient, wallDay } from "../fixtures/preventivi";

/**
 * I link delle email e della campanella aprono la stessa finestra di "Tocca a te"
 * (docs/changelog/2026-12-10-tralasciate-email.md): "Tutto bene" la conferma,
 * "C'è stato un problema" la segnalazione; il tocco dall'email si conta una volta
 * sola, anche ricaricando la pagina, e il link si ripulisce.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

test("cliente: dai pulsanti dell'email e dalla campanella a Com'è andata?", async ({ browser }) => {
  const client = await createClient(prisma, "Marta");
  const pro = await createProfessional(prisma, "Dalle Email");
  const done = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(-1, "09:00"), end: wallDay(-1, "11:00"), description: "Lavatrice che perde" });
  expect((await acceptQuote(client.id, done.quotes[0]!.id)).ok).toBe(true);
  // Pagato online: si può ancora segnalare un problema.
  await prisma.jobPayment.updateMany({ where: { booking: { quoteId: done.quotes[0]!.id } }, data: { paymentMethod: "MANOVIA", onlineStage: "DEPOSIT_PAID", depositEurCents: 2000 } });
  const booking = await prisma.booking.findFirstOrThrow({ where: { quoteId: done.quotes[0]!.id }, select: { id: true } });
  const requestId = done.request.id;

  const page = await pageAsClient(browser, client.id, PHONE);
  const counted: string[] = [];
  page.on("request", (req) => {
    if (req.url().endsWith("/site/todo")) {
      const body = req.postDataJSON() as { kind: string; event: string };
      counted.push(`${body.kind}:${body.event}`);
    }
  });

  // "Tutto bene" dall'email (stesso link di toDoLink nelle email).
  await page.goto(`/le-mie-richieste?open=${requestId}&da=email&voce=CONFIRM_DONE&terminato=${booking.id}`);
  await expect(page.getByRole("dialog", { name: "Lavoro terminato" })).toBeVisible();
  await expect.poll(() => counted.filter((c) => c === "CONFIRM_DONE:EMAIL").length).toBe(1);
  await expect(page).not.toHaveURL(/da=email/);
  await page.screenshot({ path: "test-results/dalle-email-tutto-bene.png" });
  await page.keyboard.press("Escape");
  // Ricaricando non si conta di nuovo.
  await page.reload();
  // Con una sola richiesta il riquadro non c'è: basta che la pagina sia tornata.
  await expect(page.getByText("Lavatrice che perde").first()).toBeVisible();
  await page.waitForTimeout(500);
  expect(counted.filter((c) => c.endsWith(":EMAIL")).length).toBe(1);

  // "C'è stato un problema" dall'email.
  await page.goto(`/le-mie-richieste?open=${requestId}&da=email&voce=CONFIRM_DONE&problema=${booking.id}`);
  await expect(page.getByRole("dialog", { name: "Segnala un problema" })).toBeVisible();
  await expect.poll(() => counted.filter((c) => c === "CONFIRM_DONE:EMAIL_PROBLEMA").length).toBe(1);
  await page.screenshot({ path: "test-results/dalle-email-problema.png" });
  await page.keyboard.press("Escape");

  // Campanella: "Il lavoro è terminato" con "Com'è andata?" ancora aperta apre la conferma.
  await prisma.notification.create({
    data: { userId: client.id, channel: "PUSH", type: "JOB_COMPLETED", payload: { guidedRequestId: requestId, bookingId: booking.id, confirmAsked: true, finalAmountEurCents: 8000 } },
  });
  await page.goto("/professionisti-salvati");
  await page.getByRole("button", { name: /^Notifiche/ }).first().click();
  const panel = page.getByRole("dialog", { name: "Notifiche" });
  await panel.getByText(/terminato/).first().click();
  await expect(page.getByRole("dialog", { name: "Lavoro terminato" })).toBeVisible();
  await page.screenshot({ path: "test-results/dalle-email-campanella.png" });
  await page.context().close();
});
