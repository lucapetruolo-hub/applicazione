import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { COMPUTER, PHONE, acceptQuote, createClient, createProfessional, createRequestWithQuotes, pageAsClient, wallDay } from "../fixtures/preventivi";

/**
 * "Lavoro terminato" in un lavoro su più giorni
 * (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md): nei giorni prima
 * dell'ultimo si chiede se è finito tutto o solo per oggi; "No, solo per oggi"
 * avvisa il cliente, "Sì" libera i giorni dopo. Il cliente conferma solo
 * dall'ultimo giorno. Durante il lavoro il professionista può chiedere altri giorni (da 1 a 5).
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: telefono e computer si provano qui dentro.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

/**
 * Stesso calcolo di `addWorkDays` (packages/shared): giorni in più dopo l'ultimo,
 * saltando sabato e domenica solo se finora non si è lavorato nel fine settimana.
 */
/** Feste nazionali italiane (Pasquetta compresa), come le salta il sito. */
function italianHoliday(iso: string): boolean {
  if (["01-01", "01-06", "04-25", "05-01", "06-02", "08-15", "11-01", "12-08", "12-25", "12-26"].includes(iso.slice(5))) return true;
  const y = Number(iso.slice(0, 4));
  // Pasqua (calcolo gregoriano anonimo), poi il giorno dopo.
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  const pasquetta = new Date(Date.UTC(y, month - 1, day + 1)).toISOString().slice(0, 10);
  return iso === pasquetta;
}

/**
 * Come calcola il sito: sabato, domenica e feste si saltano ognuno per conto
 * suo, solo se finora non si è lavorato in un giorno così (a Natale il test
 * falliva perché qui le feste non c'erano).
 */
function addWorkDays(start: Date, end: Date, extra: number): { lastDate: string; skipped: string[] } {
  const day = (iso: string) => new Date(`${iso}T12:00:00.000Z`).getUTCDay();
  const next = (iso: string) => new Date(Date.parse(`${iso}T12:00:00.000Z`) + 86_400_000).toISOString().slice(0, 10);
  let current = start.toISOString().slice(0, 10);
  const last = new Date(end.getTime() - 1).toISOString().slice(0, 10);
  let saturday = false, sunday = false, holiday = false;
  for (; current <= last; current = next(current)) {
    if (day(current) === 6) saturday = true;
    if (day(current) === 0) sunday = true;
    if (italianHoliday(current)) holiday = true;
  }
  const skip = (iso: string) => (day(iso) === 6 && !saturday) || (day(iso) === 0 && !sunday) || (italianHoliday(iso) && !holiday);
  const skipped: string[] = [];
  let lastDate = last;
  let added = 0;
  for (let date = next(last); added < extra; date = next(date)) {
    if (skip(date)) skipped.push(date);
    else {
      lastDate = date;
      added++;
    }
  }
  return { lastDate, skipped };
}

/** Lavoro di 4 giorni: da `firstDay` (giorni da oggi) per 4 giorni, 08:00-17:00. */
async function multiDayJob(name: string, description: string, firstDay: number) {
  const pro = await createProfessional(prisma, name);
  const client = await createClient(prisma);
  const { quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(5, "08:00"), end: wallDay(8, "17:00"), description });
  expect((await acceptQuote(client.id, quotes[0]!.id)).status).toBe(201);
  const accepted = await prisma.booking.findFirstOrThrow({ where: { quoteId: quotes[0]!.id } });
  const booking = await prisma.booking.update({
    where: { id: accepted.id },
    data: { scheduledAt: wallDay(firstDay, "08:00"), scheduledEndAt: wallDay(firstDay + 3, "17:00") },
  });
  await prisma.quote.update({ where: { id: quotes[0]!.id }, data: { estimatedStartDate: booking.scheduledAt, estimatedEndDate: booking.scheduledEndAt } });
  const owner = await prisma.professionalProfile.findUniqueOrThrow({ where: { id: pro.id } });
  return { owner, client, booking };
}

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`giorno a metà: prima la domanda, "solo per oggi" avvisa il cliente, "tutto finito" libera i giorni dopo (${device})`, async ({ browser }) => {
    // Iniziato ieri: oggi è il giorno 2 di 4.
    const { owner, client, booking } = await multiDayJob(`Piu Giorni ${device}`, `Tinteggiatura di casa (${device}).`, -1);

    // "Sto arrivando" premuto ieri: oggi il pulsante torna e avvisa di nuovo.
    await prisma.booking.update({ where: { id: booking.id }, data: { onTheWayAt: new Date(Date.now() - 24 * 60 * 60 * 1000) } });

    const page = await pageAsClient(browser, owner.userId, size);
    await page.goto(`/dashboard/agenda?booking=${booking.id}`);
    await expect(page.getByTestId("job-day-of")).toHaveText("Oggi: giorno 2 di 4");
    const sheet = page.getByRole("dialog", { name: /^Appuntamento con/ });
    await sheet.getByRole("button", { name: "Sto arrivando" }).click();
    await expect(sheet.getByText(/Avvisato alle/)).toBeVisible();
    expect(await prisma.notification.count({ where: { userId: client.id, type: "PROFESSIONAL_ON_THE_WAY" } })).toBe(1);
    await page.waitForTimeout(600); // finestre e schede finiscono di comparire
    await page.screenshot({ path: `test-results/piu-giorni-scheda-${device}.png` });
    await page.getByRole("button", { name: "Lavoro terminato" }).click();
    await expect(page.getByRole("dialog", { name: "Hai finito tutto il lavoro?" })).toBeVisible();
    await expect(page.getByTestId("complete-job-day")).toContainText("oggi è il giorno 2 di 4");
    await page.waitForTimeout(600); // finestre e schede finiscono di comparire
    await page.screenshot({ path: `test-results/piu-giorni-domanda-${device}.png` });
    await page.getByRole("button", { name: "No, solo per oggi" }).click();
    // Diario del giorno facoltativo (docs/changelog/2026-12-10-lavori-diario-del-giorno.md): senza riga si avvisa e basta.
    await page.getByRole("button", { name: "Avvisa il cliente" }).click();
    await expect(page.getByText("A domani")).toBeVisible();
    await page.waitForTimeout(600); // finestre e schede finiscono di comparire
    await page.screenshot({ path: `test-results/piu-giorni-a-domani-${device}.png` });
    await page.getByRole("button", { name: "Chiudi" }).click();
    await expect.poll(async () => (await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).dayDoneAt).not.toBeNull();
    expect(await prisma.notification.count({ where: { userId: client.id, type: "JOB_DAY_DONE" } })).toBe(1);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe("CONFIRMED");

    // Il cliente vede il lavoro in corso e non può ancora confermarlo.
    const clientPage = await pageAsClient(browser, client.id, size);
    await clientPage.goto(`/le-mie-richieste?open=${booking.guidedRequestId}`);
    await expect(clientPage.getByTestId("client-mid-job")).toContainText("giorno 2 di 4");
    await expect(clientPage.getByRole("button", { name: "Lavoro terminato" })).toHaveCount(0);
    await clientPage.getByTestId("client-mid-job").scrollIntoViewIfNeeded();
    await clientPage.waitForTimeout(600); // finestre e schede finiscono di comparire
    await clientPage.screenshot({ path: `test-results/piu-giorni-cliente-in-corso-${device}.png` });
    await clientPage.context().close();

    // Poi finisce tutto oggi: la fine passa a oggi.
    await page.getByRole("button", { name: "Lavoro terminato" }).click();
    await page.getByRole("button", { name: "Sì, è tutto finito" }).click();
    await expect(page.getByTestId("complete-freed-days")).toBeVisible();
    // In cima il giorno di oggi, non il primo giorno del lavoro.
    const today = new Intl.DateTimeFormat("it-IT", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(wallDay(0, "08:00"));
    await expect(page.getByRole("dialog").getByText(today, { exact: false }).first()).toBeVisible();
    await page.waitForTimeout(600); // finestre e schede finiscono di comparire
    await page.screenshot({ path: `test-results/piu-giorni-cifra-${device}.png` });
    // Cifre dentro il preventivo: niente motivo da scrivere.
    const items = await prisma.quoteItem.findMany({ where: { quoteId: booking.quoteId! }, orderBy: { position: "asc" } });
    for (const item of items) {
      const box = page.getByLabel(`Importo di ${item.name} in euro`);
      if ((await box.inputValue()) === "") await box.fill(String((item.priceMinEurCents ?? 10000) / 100));
    }
    await page.getByRole("button", { name: /^Conferma/ }).click();
    await expect.poll(async () => (await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe("COMPLETED");
    const closed = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
    expect(closed.scheduledEndAt?.toISOString()).toBe(wallDay(0, "17:00").toISOString());
    expect(closed.scheduledAt.toISOString()).toBe(booking.scheduledAt.toISOString());
    await expect.poll(() => prisma.notification.count({ where: { userId: client.id, type: "JOB_COMPLETED" } })).toBe(1);
    const completed = await prisma.notification.findFirstOrThrow({ where: { userId: client.id, type: "JOB_COMPLETED" } });
    expect(completed.payload).toMatchObject({ freedDays: expect.stringContaining("giorni") });
    await page.context().close();
  });

  test(`ultimo giorno: niente domanda e "Servono altri giorni?" che il cliente accetta (${device})`, async ({ browser }) => {
    // Iniziato 3 giorni fa: oggi è l'ultimo giorno.
    const { owner, client, booking } = await multiDayJob(`Giorno Piu ${device}`, `Pavimento del soggiorno (${device}).`, -3);

    const page = await pageAsClient(browser, owner.userId, size);
    await page.goto(`/dashboard/agenda?booking=${booking.id}`);
    await expect(page.getByTestId("job-day-of")).toHaveText("Oggi: giorno 4 di 4");
    await page.getByRole("button", { name: "Servono altri giorni?" }).click();
    await expect(page.getByRole("button", { name: "Chiedi al cliente" })).toBeVisible();
    await page.getByRole("radio", { name: "2 giorni" }).click();
    await page.getByTestId("extra-day").scrollIntoViewIfNeeded();
    await page.waitForTimeout(600); // finestre e schede finiscono di comparire
    await page.screenshot({ path: `test-results/giorno-in-piu-chiedi-${device}.png` });
    await page.getByRole("button", { name: "Chiedi al cliente" }).click();
    await expect(page.getByTestId("extra-day-pending")).toBeVisible();
    await page.getByTestId("extra-day-pending").scrollIntoViewIfNeeded();
    await page.waitForTimeout(600); // finestre e schede finiscono di comparire
    await page.screenshot({ path: `test-results/giorno-in-piu-in-attesa-${device}.png` });
    // L'ultimo giorno "Lavoro terminato" apre subito la cifra.
    await page.getByRole("button", { name: "Lavoro terminato" }).click();
    await expect(page.getByRole("dialog", { name: "Segnala lavoro terminato" })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.context().close();

    const clientPage = await pageAsClient(browser, client.id, size);
    await clientPage.goto(`/le-mie-richieste?open=${booking.guidedRequestId}`);
    await expect(clientPage.getByText("Il professionista chiede 2 giorni in più")).toBeVisible();
    await expect(clientPage.getByRole("button", { name: "Proponi un'altra data" })).toHaveCount(0);
    await clientPage.getByText("Il professionista chiede 2 giorni in più").scrollIntoViewIfNeeded();
    await clientPage.waitForTimeout(600); // finestre e schede finiscono di comparire
    await clientPage.screenshot({ path: `test-results/giorno-in-piu-cliente-${device}.png` });
    await clientPage.getByRole("button", { name: "Accetta i giorni in più" }).click();
    // Come calcola il sito: sabato, domenica e feste si saltano solo se finora non si è lavorato in un giorno così.
    const longer = addWorkDays(booking.scheduledAt, booking.scheduledEndAt!, 2);
    await expect
      .poll(async () => (await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).scheduledEndAt?.toISOString())
      .toBe(`${longer.lastDate}T${booking.scheduledEndAt!.toISOString().slice(11)}`);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).skippedDays).toEqual(longer.skipped);
    const row = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
    expect(row.scheduledAt.toISOString()).toBe(booking.scheduledAt.toISOString());
    expect(row.rescheduleRequestedAt).toBeNull();
    await clientPage.context().close();
  });

  test(`ultimo giorno, cliente: "Lavoro in corso · giorno 4 di 4" (${device})`, async ({ browser }) => {
    const { client, booking } = await multiDayJob(`Ultimo Giorno ${device}`, `Cucina da montare (${device}).`, -3);
    // Fine a tarda sera, così oggi il lavoro è ancora in corso a qualunque ora parta la prova.
    await prisma.booking.update({ where: { id: booking.id }, data: { scheduledAt: wallDay(-3, "00:01"), scheduledEndAt: wallDay(0, "23:59") } });
    const clientPage = await pageAsClient(browser, client.id, size);
    await clientPage.goto(`/le-mie-richieste?open=${booking.guidedRequestId}`);
    const title = clientPage.getByText("Lavoro in corso · giorno 4 di 4");
    await expect(title).toBeVisible();
    await expect(clientPage.getByTestId("client-mid-job")).toHaveCount(0);
    await title.scrollIntoViewIfNeeded();
    await clientPage.waitForTimeout(600); // finestre e schede finiscono di comparire
    await clientPage.screenshot({ path: `test-results/piu-giorni-cliente-ultimo-${device}.png` });
    await clientPage.context().close();
  });

  test(`campanella: il riepilogo della sera elenca i lavori di domani (${device})`, async ({ browser }) => {
    const owner = await createProfessional(prisma, `Riepilogo ${device}`);
    await prisma.notification.create({
      data: {
        userId: owner.userId,
        channel: "PUSH",
        type: "AGENDA_TOMORROW_SUMMARY",
        payload: {
          date: wallDay(1, "00:00").toISOString().slice(0, 10),
          items: [
            { time: "08:00–17:00", name: "Sara Bianchi", place: "Roma", jobDay: "giorno 3 di 4" },
            { time: "18:00", name: "Anna", place: "online" },
          ],
        },
      },
    });
    const page = await pageAsClient(browser, owner.userId, size);
    await page.goto("/dashboard");
    await page.getByRole("button", { name: /^Notifiche/ }).first().click();
    const panel = page.getByRole("dialog", { name: "Notifiche" });
    await expect(panel.getByText("Domani hai 2 lavori in agenda.")).toBeVisible();
    await expect(panel.getByText("08:00–17:00 · Sara Bianchi, Roma · giorno 3 di 4")).toBeVisible();
    await expect(panel.getByText("18:00 · Anna, online")).toBeVisible();
    await page.waitForTimeout(600); // finestre e schede finiscono di comparire
    await page.screenshot({ path: `test-results/riepilogo-campanella-${device}.png` });
    await page.context().close();
  });
}
