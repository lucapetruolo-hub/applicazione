import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { COMPUTER, PHONE, acceptQuote, createClient, createProfessional, createRequestWithQuotes, pageAsClient, wallDay, worksAs } from "../fixtures/preventivi";

/**
 * Spostamento chiesto dal professionista e lavoro terminato in anticipo
 * (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md): il
 * professionista propone un'altra data sul lavoro fissato con lo stesso modulo
 * di "Modifica", il cliente la accetta o la rifiuta e intanto annulla gratis;
 * "Lavoro terminato" prima del giorno fissato chiede la conferma del cliente,
 * e solo dopo il lavoro si chiude.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: telefono e computer si provano qui dentro.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

async function bookedJob(name: string, description: string, days = 4, isPrivate = false) {
  const pro = await createProfessional(prisma, name);
  if (isPrivate) await worksAs(prisma, pro.id, "PRIVATE_INDIVIDUAL");
  const client = await createClient(prisma);
  const { quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(days, "10:00"), end: wallDay(days, "12:00"), description });
  expect((await acceptQuote(client.id, quotes[0]!.id)).status).toBe(201);
  const booking = await prisma.booking.findFirstOrThrow({ where: { quoteId: quotes[0]!.id } });
  const owner = await prisma.professionalProfile.findUniqueOrThrow({ where: { id: pro.id } });
  return { pro, owner, client, quote: quotes[0]!, booking };
}

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`il professionista propone un'altra data, il cliente la vede e può annullare gratis (${device})`, async ({ browser }) => {
    const description = `Perdita dal rubinetto del bagno (${device}).`;
    const { owner, client, booking } = await bookedJob(`Sposta Data ${device}`, description, 4, device === "computer");

    const page = await pageAsClient(browser, owner.userId, size);
    await page.goto("/dashboard/richieste");
    await page.getByText(description, { exact: false }).first().click();
    await page.getByRole("button", { name: "Proponi un'altra data" }).first().click();
    await expect(page.getByText(/fino ad allora resta l'appuntamento di adesso/)).toBeVisible();
    // Avviso in vista prima di inviare (Luca sì il 20/12, docs/changelog/2026-12-20-meno-di-48-ore-e-recensione.md).
    // "Chiudi senza inviare", non "Annulla" (Luca sì il 21/12, docs/changelog/2026-12-21-annulla-date-prezzo-motivo.md).
    await expect(page.getByRole("button", { name: "Chiudi senza inviare" })).toBeVisible();
    await expect(page.getByTestId("counter-close-hint")).toContainText("quello che hai scritto non si salva");
    await expect(page.getByTestId("pro-reschedule-warning")).toContainText("Prima di inviare: se al cliente non va bene né la data di adesso né la nuova, finché non risponde può annullare");
    if (await page.getByText("Inserisci data e orario manualmente").count()) await page.getByText("Inserisci data e orario manualmente").click();
    const day = wallDay(6, "15:00").toISOString().slice(0, 10);
    await page.getByLabel("Nuova data").fill(`${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`);
    await page.getByLabel("Ora di inizio").fill("15:00");
    await page.getByLabel("Ora di fine").fill("17:00");
    await page.getByLabel("Nota per il cliente").fill("Mi è saltato un intervento urgente, possiamo fare martedì pomeriggio?");
    await page.getByText(/fino ad allora resta l'appuntamento di adesso/).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/sposta-modulo-professionista-${device}.png` });
    await page.getByRole("button", { name: "Invia nuova proposta" }).click();
    await expect(page.getByText("Hai proposto un'altra data: in attesa del cliente")).toBeVisible();
    await page.getByText("Hai proposto un'altra data: in attesa del cliente").scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/sposta-in-attesa-professionista-${device}.png` });
    await page.context().close();

    const row = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
    expect(row.rescheduleProposedBy).toBe("PROFESSIONAL");
    expect(row.scheduledAt.toISOString()).toBe(booking.scheduledAt.toISOString());
    expect(await prisma.bookingReschedule.count({ where: { bookingId: booking.id, proposedBy: "PROFESSIONAL" } })).toBe(1);

    const clientPage = await pageAsClient(browser, client.id, size);
    await clientPage.goto(`/le-mie-richieste?open=${booking.guidedRequestId}`);
    await expect(clientPage.getByText("Il professionista propone un'altra data")).toBeVisible();
    await expect(clientPage.getByTestId("reschedule-free-cancel")).toBeVisible();
    // "regole di sempre per annullare" porta alle regole (Luca sì il 18/12, docs/changelog/2026-12-18-migliorie-prova-alla-cieca.md).
    // Nei 14 giorni per ripensarci, pagando in diretto, basta dire che non si paga; con chi lavora da
    // privato restano le regole (docs/changelog/2026-12-23-ripensamento-14-giorni-accettazione.md).
    if (device === "telefono") await expect(clientPage.getByTestId("reschedule-free-cancel")).toContainText("prima che inizi non paghi niente");
    else await expect(clientPage.getByTestId("reschedule-free-cancel").getByRole("link", { name: "regole di sempre per annullare" })).toHaveAttribute("href", "/problemi-e-rimborsi#prima-del-lavoro");
    // Lettura a freddo del 17/12: cosa fa "Rifiuta", e un solo "Proponi un'altra data".
    await expect(clientPage.getByTestId("reject-keeps-date")).toContainText("Se rifiuti resta");
    // La data di adesso vale finché non rispondi: non barrata (Luca sì il 20/12, docs/changelog/2026-12-20-lavoro-interrotto-pagamento.md).
    await expect(clientPage.getByTestId("schedule-before")).toHaveCSS("text-decoration-line", "none");
    await expect(clientPage.getByRole("button", { name: "Proponi un'altra data" })).toHaveCount(1);
    await clientPage.getByText("Il professionista propone un'altra data").scrollIntoViewIfNeeded();
    await clientPage.screenshot({ path: `test-results/sposta-cliente-${device}.png` });
    await clientPage.getByRole("button", { name: "Accetta nuova data" }).click();
    await expect.poll(async () => (await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).scheduledAt.toISOString().slice(0, 10)).toBe(day);
    await clientPage.context().close();
  });
}

test("annullare mentre aspetta una proposta del professionista non costa l'acconto, anche dentro il preavviso", async ({ browser }) => {
  const { owner, client, booking, quote } = await bookedJob("Sposta Gratis", "Caldaia in blocco.", 0);
  // Appuntamento tra poche ore: si è dentro il preavviso di 24 ore.
  await prisma.booking.update({ where: { id: booking.id }, data: { scheduledAt: wallDay(0, "23:00"), scheduledEndAt: wallDay(0, "23:30") } });
  const { testToken } = await import("../fixtures/preventivi");
  const { API_URL } = await import("../fixtures/env");
  const day = wallDay(3, "09:00").toISOString().slice(0, 10);
  const proposed = await fetch(`${API_URL}/quotes/${quote.id}/counter-propose-date`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${testToken(owner.userId)}` },
    body: JSON.stringify({ date: day, startTime: "09:00", endTime: "11:00", isManual: true }),
  });
  expect(proposed.status).toBe(201);
  expect((await prisma.bookingReschedule.findFirstOrThrow({ where: { bookingId: booking.id } })).late).toBe(true);
  const canceled = await fetch(`${API_URL}/bookings/${booking.id}/cancel`, { method: "PATCH", headers: { Authorization: `Bearer ${testToken(client.id)}` } });
  expect(canceled.status).toBeLessThan(300);
  const row = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
  expect(row.status).toBe("CANCELED");
  expect(row.canceledLate).toBe(false);

  // In Statistiche: "Spostamenti chiesti da te all'ultimo momento" conta la proposta dentro il preavviso.
  for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
    const page = await pageAsClient(browser, owner.userId, size);
    await page.goto("/dashboard/statistiche");
    const tile = page.locator(".pstats-ratio", { hasText: "Spostamenti chiesti da te all'ultimo momento" });
    await expect(tile.locator(".pstats-ratio-value")).toHaveText("1");
    await tile.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/statistiche-spostati-${device}.png` });
    await page.context().close();
  }
});

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`lavoro terminato prima del giorno: si chiede al cliente, poi si chiude con la data di oggi (${device})`, async ({ browser }) => {
    const description = `Sostituzione del miscelatore della doccia (${device}).`;
    const { owner, client, booking } = await bookedJob(`Finito Prima ${device}`, description);

    const page = await pageAsClient(browser, owner.userId, size);
    await page.goto("/dashboard/richieste");
    await page.getByText(description, { exact: false }).first().click();
    await page.getByRole("button", { name: "Azioni sulla richiesta" }).first().click();
    await page.getByRole("menuitem", { name: "Lavoro terminato" }).or(page.getByRole("button", { name: "Lavoro terminato" })).first().click();
    await expect(page.getByRole("button", { name: "Chiedi conferma al cliente" })).toBeVisible();
    await page.getByRole("button", { name: "Chiedi conferma al cliente" }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/terminato-prima-chiedi-${device}.png` });
    await page.getByRole("button", { name: "Chiedi conferma al cliente" }).click();
    await expect(page.getByText(/Hai chiesto al cliente di confermare/)).toBeVisible();
    await page.getByText(/Hai chiesto al cliente di confermare/).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/terminato-prima-in-attesa-${device}.png` });
    // La voce resta nel menu, grigia e non premibile (docs/changelog/2026-11-20-lavoro-terminato-in-attesa.md).
    // Prima si torna al pulsante e solo dopo si preme: il menu si chiude quando la pagina
    // scorre, e lo scorrimento fatto dal clic stesso lo richiudeva appena aperto.
    const menuButton = page.getByRole("button", { name: "Azioni sulla richiesta" }).first();
    await menuButton.scrollIntoViewIfNeeded();
    await menuButton.click();
    await expect(menuButton).toHaveAttribute("aria-expanded", "true");
    const waiting = page.getByRole("menuitem", { name: /Lavoro terminato.*In attesa del cliente/s });
    await expect(waiting).toBeVisible();
    await expect(waiting).toHaveAttribute("aria-disabled", "true");
    await page.keyboard.press("Escape");
    await page.context().close();

    const clientPage = await pageAsClient(browser, client.id, size);
    await clientPage.goto(`/le-mie-richieste?open=${booking.guidedRequestId}`);
    await expect(clientPage.getByText("Il lavoro è già finito?")).toBeVisible();
    await clientPage.getByText("Il lavoro è già finito?").scrollIntoViewIfNeeded();
    await clientPage.screenshot({ path: `test-results/terminato-prima-cliente-${device}.png` });
    await clientPage.getByRole("button", { name: "Lavoro terminato" }).first().click();
    // Pagamento diretto: il sito non ha i soldi, quindi niente "non può più rimborsare" (che vale solo online,
    // docs/changelog/2026-12-20-spiegazioni-nella-i-gruppo-2.md).
    await expect(clientPage.locator("[data-riga-breve]", { hasText: "Confermando accetti il lavoro come lo vedi." })).toBeVisible();
    await expect(clientPage.getByText("non può più rimborsare", { exact: false })).toHaveCount(0);
    // Prima dell'orario la scheda non offre "C'è un problema": nella finestra solo il sì e "Non ora" (Luca 22/12/2026).
    await expect(clientPage.getByRole("dialog", { name: "Lavoro terminato" }).getByRole("button", { name: "C'è un problema" })).toHaveCount(0);
    await expect(clientPage.getByRole("button", { name: "Non ora" })).toBeVisible();
    // Al suo posto "Scrivi al professionista", che apre la chat (Luca 22/12/2026, docs/changelog/2026-12-22-conferma-lavoro-resto-e-chat.md).
    await expect(clientPage.getByRole("dialog", { name: "Lavoro terminato" }).getByRole("button", { name: "Scrivi al professionista" })).toBeVisible();
    await clientPage.getByRole("button", { name: "Più informazioni: cosa fare se qualcosa non va" }).click();
    await expect(clientPage.getByRole("dialog", { name: "Se qualcosa non va" })).toContainText(/premi “Scrivi al professionista” qui sotto\. Dopo l’orario del lavoro sulla scheda trovi anche “C'è un problema”, da usare entro \S+ \d+ \S+; poi il lavoro conta come terminato\./);
    await clientPage.waitForTimeout(400); // la foto dopo la breve comparsa del fumetto
    await clientPage.screenshot({ path: `test-results/conferma-lavoro-aperta-${device}.png` });
    await clientPage.keyboard.press("Escape");
    await clientPage.screenshot({ path: `test-results/conferma-lavoro-${device}.png` });
    await clientPage.getByRole("button", { name: "Sì, è tutto a posto" }).click();
    await expect.poll(async () => (await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).clientConfirmedCompletedAt).not.toBeNull();
    await clientPage.context().close();

    const again = await pageAsClient(browser, owner.userId, size);
    await again.goto("/dashboard/richieste");
    await again.getByText(description, { exact: false }).first().click();
    await expect(again.getByRole("button", { name: "Lavoro terminato" }).first()).toBeVisible();
    await again.getByRole("button", { name: "Lavoro terminato" }).first().scrollIntoViewIfNeeded();
    await again.screenshot({ path: `test-results/terminato-prima-chiudi-${device}.png` });
    await again.context().close();
  });
}

/**
 * Seconda parte (stesso changelog): una sola visita di un lavoro ricorrente
 * si sposta con "Sposta", sullo stesso percorso della proposta di data, e dal
 * terzo giro senza accordo compare l'invito a scriversi in chat.
 */
async function weeklySeries(name: string) {
  const pro = await createProfessional(prisma, name, "pulizie");
  const client = await createClient(prisma);
  const description = `Pulizie di casa ogni settimana (${name}).`;
  const { request, quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(2, "09:00"), end: wallDay(2, "12:00"), description });
  const pulizie = await prisma.category.findFirstOrThrow({ where: { slug: "pulizie" } });
  await prisma.guidedRequest.update({ where: { id: request.id }, data: { categoryId: pulizie.id } });
  await prisma.quote.update({ where: { id: quotes[0]!.id }, data: { repeatEvery: "WEEKLY" } });
  expect((await acceptQuote(client.id, quotes[0]!.id)).status).toBe(201);
  const series = await prisma.recurringJob.findUniqueOrThrow({ where: { quoteId: quotes[0]!.id }, include: { bookings: { orderBy: { recurringNumber: "asc" } } } });
  const owner = await prisma.professionalProfile.findUniqueOrThrow({ where: { id: pro.id } });
  return { owner, client, request, quote: quotes[0]!, series, description };
}

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`si sposta una sola visita del lavoro ricorrente, il cliente accetta (${device})`, async ({ browser }) => {
    const { owner, client, request, quote, series, description } = await weeklySeries(`Pulizie Sposta ${device}`);
    const third = series.bookings[2]!;

    const page = await pageAsClient(browser, owner.userId, size);
    await page.goto("/dashboard/richieste");
    await page.getByText(description, { exact: false }).first().click();
    const box = page.getByRole("region", { name: "Lavoro ricorrente" }).first();
    await box.getByRole("listitem").nth(2).getByRole("button", { name: /^Sposta questa visita/ }).click();
    await expect(page.getByText(/^Sposta la visita di/)).toBeVisible();
    if (await page.getByText("Inserisci data e orario manualmente").count()) await page.getByText("Inserisci data e orario manualmente").first().click();
    const day = new Date(third.scheduledAt.getTime() + 86_400_000).toISOString().slice(0, 10);
    await page.getByLabel("Nuova data").fill(`${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`);
    await page.getByLabel("Ora di inizio").fill("14:00");
    await page.getByLabel("Ora di fine").fill("17:00");
    await page.getByText(/^Sposta la visita di/).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/sposta-visita-modulo-${device}.png` });
    await page.getByRole("button", { name: "Invia nuova proposta" }).click();
    await expect(box.getByTestId("recurring-visit-date-change")).toBeVisible();
    await box.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/sposta-visita-in-attesa-${device}.png` });
    await page.context().close();

    const row = await prisma.booking.findUniqueOrThrow({ where: { id: third.id } });
    expect(row.rescheduleProposedBy).toBe("PROFESSIONAL");
    expect(row.scheduledAt.toISOString()).toBe(third.scheduledAt.toISOString());

    const clientPage = await pageAsClient(browser, client.id, size);
    await clientPage.goto(`/le-mie-richieste?tab=lavori&open=${request.id}`);
    await expect(clientPage.getByText("Il professionista propone un'altra data")).toBeVisible();
    await clientPage.getByText("Il professionista propone un'altra data").scrollIntoViewIfNeeded();
    await clientPage.screenshot({ path: `test-results/sposta-visita-cliente-${device}.png` });
    await clientPage.getByRole("button", { name: "Accetta nuova data" }).click();
    await expect.poll(async () => (await prisma.booking.findUniqueOrThrow({ where: { id: third.id } })).scheduledAt.toISOString()).toBe(`${day}T14:00:00.000Z`);
    await clientPage.context().close();
    // Le altre visite e il preventivo restano com'erano.
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: series.bookings[0]!.id } })).scheduledAt.toISOString()).toBe(series.bookings[0]!.scheduledAt.toISOString());
    expect((await prisma.quote.findUniqueOrThrow({ where: { id: quote.id } })).estimatedStartDate.toISOString()).toBe(series.bookings[0]!.scheduledAt.toISOString());
  });
}

test("dal terzo giro senza accordo si invita a scriversi in chat (telefono e computer)", async ({ browser }) => {
  const { owner, client, booking, quote } = await bookedJob("Tre Giri", "Tapparella bloccata in cucina.");
  const { testToken } = await import("../fixtures/preventivi");
  const { API_URL } = await import("../fixtures/env");
  const propose = (who: string, path: string, date: string) =>
    fetch(`${API_URL}/quotes/${quote.id}/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${testToken(who)}` },
      body: JSON.stringify({ date, startTime: "09:00", endTime: "11:00", isManual: true }),
    });
  expect((await propose(owner.userId, "counter-propose-date", wallDay(6, "09:00").toISOString().slice(0, 10))).status).toBe(201);
  expect((await propose(client.id, "propose-date", wallDay(7, "09:00").toISOString().slice(0, 10))).status).toBe(201);
  expect((await propose(owner.userId, "counter-propose-date", wallDay(8, "09:00").toISOString().slice(0, 10))).status).toBe(201);
  expect((await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).rescheduleRounds).toBe(3);

  for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
    const page = await pageAsClient(browser, client.id, size);
    await page.goto(`/le-mie-richieste?open=${booking.guidedRequestId}`);
    const hint = page.getByTestId("date-rounds-hint");
    await expect(hint).toBeVisible();
    await expect(hint.getByRole("button", { name: "Scrivi in chat" })).toBeVisible();
    await hint.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/tre-giri-chat-${device}.png` });
    await page.context().close();
  }
});

// Pagamento online: chi conferma deve sapere, prima, che dopo il sito non può più rimborsare
// (scelta di Luca del 20/12, riga sempre in vista: docs/changelog/2026-12-20-spiegazioni-nella-i-gruppo-2.md).
for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`pagamento online: "il sito non può più rimborsare" resta scritto prima di confermare (${device})`, async ({ browser }) => {
    const description = `Cambio delle guarnizioni del lavello (${device}).`;
    const { owner, client, booking } = await bookedJob(`Conferma Online ${device}`, description);
    await prisma.jobPayment.update({ where: { bookingId: booking.id }, data: { paymentMethod: "MANOVIA", paidEurCents: 3000, depositEurCents: 3000, onlineStage: "DEPOSIT_PAID", status: "CONFIRMED" } });

    const page = await pageAsClient(browser, owner.userId, size);
    await page.goto("/dashboard/richieste");
    await page.getByText(description, { exact: false }).first().click();
    await page.getByRole("button", { name: "Azioni sulla richiesta" }).first().click();
    await page.getByRole("menuitem", { name: "Lavoro terminato" }).or(page.getByRole("button", { name: "Lavoro terminato" })).first().click();
    await page.getByRole("button", { name: "Chiedi conferma al cliente" }).click();
    await expect(page.getByText(/Hai chiesto al cliente di confermare/)).toBeVisible();
    await page.context().close();

    const clientPage = await pageAsClient(browser, client.id, size);
    await clientPage.goto(`/le-mie-richieste?open=${booking.guidedRequestId}`);
    await clientPage.getByRole("button", { name: "Lavoro terminato" }).first().click();
    await expect(clientPage.locator("[data-riga-breve]", { hasText: "Confermando, il professionista riceve quello che hai pagato con la carta. Dopo, il sito non può più rimborsarti." })).toBeVisible();
    // Quanto ha pagato finora con la carta (scelta di Luca del 20/12/2026).
    // E quanto resta, come lo fa davvero la conferma: qui il prezzo finale non c'è ancora (Luca 22/12/2026).
    await expect(clientPage.getByRole("dialog", { name: "Lavoro terminato" })).toContainText("Con la carta finora hai pagato 30,00 €. Il resto, se c'è, lo vedi quando il professionista scrive il prezzo finale.");
    await clientPage.waitForTimeout(400);
    await clientPage.screenshot({ path: `test-results/conferma-lavoro-online-${device}.png` });
    // "Scrivi al professionista" chiude la finestra e apre la chat.
    await clientPage.getByRole("dialog", { name: "Lavoro terminato" }).getByRole("button", { name: "Scrivi al professionista" }).click();
    await expect(clientPage.getByRole("dialog", { name: "Cronologia della richiesta" })).toBeVisible();
    await expect(clientPage.getByRole("dialog", { name: "Lavoro terminato" })).toHaveCount(0);
    await clientPage.context().close();
  });
}

// Dopo l'orario "C'è un problema" sta nella finestra accanto al sì, come "Ho un problema" di Vinted
// (Luca 22/12/2026, docs/changelog/2026-12-22-conferma-lavoro-come-vinted.md).
for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`dopo l'orario: "C'è un problema" nella finestra di conferma apre la segnalazione (${device})`, async ({ browser }) => {
    const description = `Rubinetto della cucina che perde ancora (${device}).`;
    const { client, booking } = await bookedJob(`Problema Dopo ${device}`, description);
    const yesterday = new Date(Date.now() - 26 * 60 * 60 * 1000);
    await prisma.booking.update({
      where: { id: booking.id },
      data: { scheduledAt: yesterday, scheduledEndAt: new Date(yesterday.getTime() + 2 * 60 * 60 * 1000), status: "COMPLETED", professionalCompletedAt: new Date() },
    });
    const clientPage = await pageAsClient(browser, client.id, size);
    await clientPage.goto(`/le-mie-richieste?open=${booking.guidedRequestId}`);
    // Stesso nome sulla scheda e nella finestra (Luca 22/12/2026): prima la scheda diceva "C'è stato un problema".
    await expect(clientPage.getByRole("button", { name: "C'è un problema", exact: true }).first()).toBeVisible();
    await expect(clientPage.getByText("C'è stato un problema")).toHaveCount(0);
    await clientPage.getByRole("button", { name: "Tutto bene" }).first().click();
    const dialog = clientPage.getByRole("dialog", { name: "Lavoro terminato" });
    await expect(dialog.getByRole("button", { name: "Sì, è tutto a posto" })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Non ora" })).toBeVisible();
    await clientPage.waitForTimeout(400);
    await clientPage.screenshot({ path: `test-results/conferma-con-problema-${device}.png` });
    await dialog.getByRole("button", { name: "Più informazioni: cosa fare se qualcosa non va" }).click();
    await expect(clientPage.getByRole("dialog", { name: "Se qualcosa non va" })).toContainText(/premi “C'è un problema” qui sotto entro \S+ \d+ \S+\. Se non confermi e non segnali nulla, dopo quel giorno il lavoro conta come terminato\./);
    await clientPage.waitForTimeout(400);
    await clientPage.screenshot({ path: `test-results/conferma-con-problema-i-${device}.png` });
    await clientPage.keyboard.press("Escape");
    await dialog.getByRole("button", { name: "C'è un problema" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(clientPage.getByRole("dialog", { name: "Segnala un problema" })).toBeVisible();
    await clientPage.waitForTimeout(600);
    await clientPage.screenshot({ path: `test-results/conferma-problema-aperto-${device}.png` });
    await clientPage.context().close();
  });
}

// Con la carta e il prezzo finale scritto: quanto resta e come si paga, come lo fa davvero la conferma
// (Luca 22/12/2026, docs/changelog/2026-12-22-conferma-lavoro-resto-e-chat.md, `confirmJobMoneyLine`).
for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`pagamento online: la finestra di conferma dice quanto resta da pagare (${device})`, async ({ browser }) => {
    const description = `Sostituzione dello scaldabagno (${device}).`;
    const { client, booking } = await bookedJob(`Resto Online ${device}`, description);
    const yesterday = new Date(Date.now() - 26 * 60 * 60 * 1000);
    await prisma.booking.update({
      where: { id: booking.id },
      data: { scheduledAt: yesterday, scheduledEndAt: new Date(yesterday.getTime() + 2 * 60 * 60 * 1000), status: "COMPLETED", professionalCompletedAt: new Date(), finalAmountEurCents: 10000 },
    });
    await prisma.jobPayment.update({
      where: { bookingId: booking.id },
      data: { paymentMethod: "MANOVIA", paidEurCents: 3000, depositEurCents: 3000, grossAmountEurCents: 10000, onlineStage: "AWAITING_BALANCE", status: "CONFIRMED" },
    });
    const clientPage = await pageAsClient(browser, client.id, size);
    await clientPage.goto(`/le-mie-richieste?open=${booking.guidedRequestId}`);
    // "Paga il saldo" c'è davvero sulla scheda: la finestra lo nomina.
    await expect(clientPage.getByRole("button", { name: /Paga il saldo/ }).first()).toBeVisible();
    await clientPage.getByRole("button", { name: "Tutto bene" }).first().click();
    const dialog = clientPage.getByRole("dialog", { name: "Lavoro terminato" });
    await expect(dialog).toContainText("Con la carta finora hai pagato 30,00 € su 100,00 €. Restano 70,00 €: li paghi tu con “Paga il saldo”, più in basso nella scheda, prima o dopo aver confermato.");
    // Il professionista riceve anche il resto: "tutto quello che paghi", non solo il già pagato.
    await expect(dialog.locator("[data-riga-breve]")).toContainText("Confermando, il professionista riceve tutto quello che paghi con la carta. Dopo, il sito non può più rimborsarti.");
    await clientPage.waitForTimeout(400);
    await clientPage.screenshot({ path: `test-results/conferma-resto-${device}.png` });
    await clientPage.keyboard.press("Escape");

    // Prezzo sopra il minimo, saldo in attesa delle 48 ore: confermando parte dalla stessa carta.
    // Come lo fissa l'API (`endOfItalianDayFrom`): le 23 italiane di dopodomani, qui scritte a mano (22:00 UTC d'inverno, 21:00 d'estate).
    const in48 = new Date(Date.now() + 48 * 60 * 60 * 1000);
    const summer = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Rome", timeZoneName: "short" }).format(in48).includes("+2");
    const at23 = new Date(Date.UTC(in48.getUTCFullYear(), in48.getUTCMonth(), in48.getUTCDate(), summer ? 21 : 22));
    await prisma.jobPayment.update({ where: { bookingId: booking.id }, data: { balanceAutoChargeAt: at23 } });
    await clientPage.reload();
    await clientPage.getByRole("button", { name: "Tutto bene" }).first().click();
    await expect(dialog).toContainText(/Con la carta finora hai pagato 30,00\s€ su 100,00\s€\. Il resto, 70,00\s€, parte dalla stessa carta: subito se confermi, se no \S+ \d+ \S+ alle 23, se non segnali un problema\./);
    await clientPage.waitForTimeout(400);
    await clientPage.screenshot({ path: `test-results/conferma-resto-carta-${device}.png` });
    // Sulla scheda il giorno e un'ora tonda: l'addebito parte alle 23 (Luca 22/12/2026,
    // docs/changelog/2026-12-22-addebito-a-fine-giornata.md).
    await clientPage.keyboard.press("Escape");
    await expect(clientPage.getByText(/Se va bene non devi fare nulla: \S+ \d+ \S+ alle 23 prendiamo 70,00\s€ dalla carta dell'acconto/)).toBeVisible();
    await clientPage.getByText(/Se va bene non devi fare nulla/).scrollIntoViewIfNeeded();
    await clientPage.screenshot({ path: `test-results/scheda-addebito-giorno-${device}.png` });
    await clientPage.context().close();
  });

  // Pagamento diretto: la conferma vale come "ho pagato", quindi la cifra si scrive (Luca 22/12/2026,
  // docs/changelog/2026-12-22-dopo-la-conferma-quattro-migliorie.md).
  test(`pagamento diretto: la finestra di conferma dice quanto hai pagato (${device})`, async ({ browser }) => {
    const { client, booking } = await bookedJob(`Diretto Cifra ${device}`, `Cambio del rubinetto (${device}).`);
    const yesterday = new Date(Date.now() - 26 * 60 * 60 * 1000);
    await prisma.booking.update({
      where: { id: booking.id },
      data: { scheduledAt: yesterday, scheduledEndAt: new Date(yesterday.getTime() + 2 * 60 * 60 * 1000), status: "COMPLETED", professionalCompletedAt: new Date(), finalAmountEurCents: 12000 },
    });
    await prisma.jobPayment.update({ where: { bookingId: booking.id }, data: { paymentMethod: "DIRECT" } });
    const clientPage = await pageAsClient(browser, client.id, size);
    await clientPage.goto(`/le-mie-richieste?open=${booking.guidedRequestId}`);
    await clientPage.getByRole("button", { name: "Tutto bene" }).first().click();
    const dialog = clientPage.getByRole("dialog", { name: "Lavoro terminato" });
    await expect(dialog).toContainText(/Confermando dici anche di aver pagato 120,00\s€ al professionista\. Se non l'hai ancora pagato, premi “Non ora”\./);
    await clientPage.waitForTimeout(400);
    await clientPage.screenshot({ path: `test-results/conferma-diretto-cifra-${device}.png` });
    await clientPage.goto("/problemi-e-rimborsi#se-non-sei-d-accordo");
    await expect(clientPage.getByRole("heading", { name: "Se non sei d'accordo con la nostra decisione" })).toBeVisible();
    await clientPage.waitForTimeout(400);
    await clientPage.screenshot({ path: `test-results/problemi-non-d-accordo-${device}.png` });
    await clientPage.context().close();
  });
}
