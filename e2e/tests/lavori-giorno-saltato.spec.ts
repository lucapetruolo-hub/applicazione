import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { COMPUTER, PHONE, acceptQuote, createClient, createProfessional, createRequestWithQuotes, pageAsClient, wallDay } from "../fixtures/preventivi";

/**
 * "Un giorno non ci sei?" in un lavoro su più giorni
 * (docs/changelog/2026-12-09-lavori-piu-giorni-promemoria-ogni-giorno.md): il
 * cliente sceglie il giorno, il professionista lo sposta in fondo e il lavoro
 * finisce un giorno dopo, stesso orario.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: telefono e computer si provano qui dentro.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`il cliente non c'è domani e il professionista sposta il giorno in fondo (${device})`, async ({ browser }) => {
    const pro = await createProfessional(prisma, `Giorno Saltato ${device}`);
    const client = await createClient(prisma);
    const { quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(5, "08:00"), end: wallDay(8, "17:00"), description: `Parquet di tutta la casa (${device}).` });
    expect((await acceptQuote(client.id, quotes[0]!.id)).status).toBe(201);
    const accepted = await prisma.booking.findFirstOrThrow({ where: { quoteId: quotes[0]!.id } });
    // Iniziato ieri, 4 giorni: oggi è il giorno 2 di 4. Fine a tarda sera, così è in corso a ogni ora.
    const booking = await prisma.booking.update({ where: { id: accepted.id }, data: { scheduledAt: wallDay(-1, "00:01"), scheduledEndAt: wallDay(2, "23:59") } });
    const tomorrow = wallDay(1, "12:00").toISOString().slice(0, 10);
    const owner = await prisma.professionalProfile.findUniqueOrThrow({ where: { id: pro.id } });

    const clientPage = await pageAsClient(browser, client.id, size);
    await clientPage.goto(`/le-mie-richieste?open=${booking.guidedRequestId}`);
    await clientPage.getByTestId("client-skip-open").click();
    const form = clientPage.getByTestId("client-skip-form");
    await expect(form.getByRole("radio")).toHaveCount(2);
    await expect(form.getByRole("radio").first()).toHaveAttribute("aria-checked", "true");
    await form.getByLabel("Una riga per il professionista").fill("Domani ho un impegno");
    await form.scrollIntoViewIfNeeded();
    await clientPage.waitForTimeout(600); // finestre e schede finiscono di comparire
    await clientPage.screenshot({ path: `test-results/giorno-saltato-cliente-${device}.png` });
    await form.getByRole("button", { name: "Avvisa il professionista" }).click();
    await expect(clientPage.getByTestId("client-skip-pending")).toBeVisible();
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).skipDayRequestedFor).toBe(tomorrow);

    const page = await pageAsClient(browser, owner.userId, size);
    // In Oggi la pillola ambra dice che il cliente aspetta una risposta.
    await page.goto("/dashboard");
    await expect(page.getByText("Un giorno il cliente non c'è").first()).toBeVisible();
    await expect(page.getByTestId("today-job-ask")).toContainText("chiede di spostare quel giorno alla fine del lavoro");
    if (device === "telefono") await page.screenshot({ path: "test-results/giorno-saltato-oggi.png" });
    await page.goto(`/dashboard/agenda?booking=${booking.id}`);
    const section = page.getByTestId("skip-day-requested");
    await expect(section).toContainText("Domani ho un impegno");
    await section.scrollIntoViewIfNeeded();
    await page.waitForTimeout(600); // finestre e schede finiscono di comparire
    await page.screenshot({ path: `test-results/giorno-saltato-pro-${device}.png` });
    await section.getByRole("button", { name: "Va bene, sposto il giorno" }).click();
    await expect(section).toHaveCount(0);
    const moved = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
    expect(moved.skippedDays).toContain(tomorrow);
    expect(moved.scheduledEndAt!.getTime()).toBeGreaterThan(booking.scheduledEndAt!.getTime());
    expect(moved.skipDayRequestedFor).toBeNull();
    expect(await prisma.notification.count({ where: { userId: client.id, type: "JOB_DAY_SKIP_ANSWERED" } })).toBe(1);
    await page.context().close();

    await clientPage.reload();
    await expect(clientPage.getByText(/tranne/).first()).toBeVisible();
    await clientPage.context().close();
  });
}

test("\"Domani non ci sono\" dall'email della sera apre il modulo con quel giorno già scelto", async ({ browser }) => {
  const pro = await createProfessional(prisma, "Giorno Saltato Email");
  const client = await createClient(prisma);
  const { quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(5, "08:00"), end: wallDay(8, "17:00"), description: "Parquet della camera." });
  expect((await acceptQuote(client.id, quotes[0]!.id)).status).toBe(201);
  const accepted = await prisma.booking.findFirstOrThrow({ where: { quoteId: quotes[0]!.id } });
  const booking = await prisma.booking.update({ where: { id: accepted.id }, data: { scheduledAt: wallDay(-1, "00:01"), scheduledEndAt: wallDay(2, "23:59") } });
  // Il secondo dei prossimi giorni, così si vede che non è la scelta di partenza.
  const later = wallDay(2, "12:00").toISOString().slice(0, 10);

  const clientPage = await pageAsClient(browser, client.id, PHONE);
  await clientPage.goto(`/le-mie-richieste?tab=lavori&open=${booking.guidedRequestId}&nonCiSono=${booking.id}&giorno=${later}`);
  const form = clientPage.getByTestId("client-skip-form");
  await expect(form).toBeVisible();
  await expect(form.getByRole("radio").nth(1)).toHaveAttribute("aria-checked", "true");
  await expect(form.getByRole("radio").first()).toHaveAttribute("aria-checked", "false");
  // Il link si usa una volta: tolto dall'indirizzo, un ricarica non riapre il modulo.
  await expect(clientPage).not.toHaveURL(/nonCiSono=/);
  await form.scrollIntoViewIfNeeded();
  await clientPage.waitForTimeout(600); // finestre e schede finiscono di comparire
  await clientPage.screenshot({ path: "test-results/giorno-saltato-da-email.png" });
  await clientPage.context().close();
});
