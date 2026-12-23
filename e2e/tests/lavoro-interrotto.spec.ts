import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { COMPUTER, PHONE, acceptQuote, createClient, createProfessional, createRequestWithQuotes, pageAsClient, wallDay } from "../fixtures/preventivi";

/**
 * Lavoro su più giorni interrotto a metà
 * (docs/changelog/2026-12-09-lavori-piu-giorni-interrompere.md): il cliente
 * chiede di interrompere, il professionista vede la richiesta e chiude con
 * "Interrompi il lavoro" scrivendo quanto vale il lavoro fatto e il motivo.
 * Dal secondo giorno "Annulla" non c'è più.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: telefono e computer si provano qui dentro.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

/** Lavoro di 4 giorni iniziato ieri (oggi è il giorno 2), tutto il giorno, così è in corso a qualunque ora. */
async function runningJob(name: string, description: string) {
  const pro = await createProfessional(prisma, name);
  const client = await createClient(prisma);
  const { quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(5, "08:00"), end: wallDay(8, "17:00"), description });
  expect((await acceptQuote(client.id, quotes[0]!.id)).status).toBe(201);
  const accepted = await prisma.booking.findFirstOrThrow({ where: { quoteId: quotes[0]!.id } });
  const booking = await prisma.booking.update({
    where: { id: accepted.id },
    // Passati i 14 giorni: prima, al posto di chiedere, c'è "Recedi dal contratto qui" (e2e recesso-lavoro.spec.ts).
    data: { scheduledAt: wallDay(-1, "00:01"), scheduledEndAt: wallDay(2, "23:59"), withdrawalUntil: null },
  });
  await prisma.quote.update({ where: { id: quotes[0]!.id }, data: { estimatedStartDate: booking.scheduledAt, estimatedEndDate: booking.scheduledEndAt } });
  const owner = await prisma.professionalProfile.findUniqueOrThrow({ where: { id: pro.id } });
  return { owner, client, booking };
}

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`il cliente chiede di interrompere e il professionista chiude con il lavoro fatto (${device})`, async ({ browser }) => {
    const { owner, client, booking } = await runningJob(`Interrompi ${device}`, `Tinteggiatura di tre stanze (${device}).`);

    // Cliente: link sotto "Lavoro in corso", una riga facoltativa, poi l'attesa.
    const clientPage = await pageAsClient(browser, client.id, size);
    await clientPage.goto(`/le-mie-richieste?open=${booking.guidedRequestId}`);
    await expect(clientPage.getByTestId("client-mid-job")).toContainText("giorno 2 di 4");
    await clientPage.getByTestId("client-interrupt-open").click();
    // "Chiude il lavoro" non è il nome di nessun pulsante: il professionista lo "interrompe" (Luca, 22/12/2026, docs/changelog/2026-12-22-scritte-pagamenti-ottavo-giro.md).
    await expect(clientPage.getByTestId("client-interrupt-form")).toContainText("se è d'accordo, lo interrompe e scrive quanto vale il lavoro fatto finora.");
    await expect(clientPage.getByTestId("client-interrupt-form")).not.toContainText("chiude il lavoro");
    await clientPage.getByLabel("Perché vuoi interrompere il lavoro").fill("Le altre due stanze le faremo più avanti");
    await clientPage.getByTestId("client-mid-job").scrollIntoViewIfNeeded();
    await clientPage.waitForTimeout(600); // finestre e schede finiscono di comparire
    await clientPage.screenshot({ path: `test-results/interrompi-cliente-chiede-${device}.png` });
    await clientPage.getByRole("button", { name: "Chiedi di interrompere" }).click();
    await expect(clientPage.getByTestId("client-interrupt-pending")).toBeVisible();
    await clientPage.waitForTimeout(600);
    await clientPage.screenshot({ path: `test-results/interrompi-cliente-in-attesa-${device}.png` });
    const notice = await prisma.notification.findFirstOrThrow({ where: { userId: owner.userId, type: "JOB_INTERRUPT_REQUESTED" } });
    expect(notice.payload).toMatchObject({ note: "Le altre due stanze le faremo più avanti" });

    // Professionista: la richiesta in Agenda, niente "Annulla" dal secondo giorno.
    const page = await pageAsClient(browser, owner.userId, size);
    // In Oggi: "Ti stanno aspettando" e la pillola sull'appuntamento.
    await page.goto("/dashboard");
    await expect(page.getByTestId("today-job-ask")).toContainText("Chiede di interrompere il lavoro");
    await expect(page.getByText("Il cliente chiede di interrompere").first()).toBeVisible();
    await page.goto(`/dashboard/agenda?booking=${booking.id}`);
    const sheet = page.getByRole("dialog", { name: /^Appuntamento con/ });
    await expect(sheet.getByTestId("interrupt-requested")).toContainText("Le altre due stanze le faremo più avanti");
    await expect(sheet.getByRole("button", { name: "Annulla", exact: true })).toHaveCount(0);
    await sheet.getByTestId("interrupt-requested").scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    await page.screenshot({ path: `test-results/interrompi-agenda-richiesta-${device}.png` });
    await sheet.getByTestId("interrupt-requested").getByRole("button", { name: "Interrompi il lavoro" }).click();

    const dialog = page.getByRole("dialog", { name: "Interrompi il lavoro" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId("complete-interrupt-note")).toContainText("Le altre due stanze");
    await expect(dialog.getByTestId("complete-freed-days")).toContainText("si ferma oggi");
    const items = await prisma.quoteItem.findMany({ where: { quoteId: booking.quoteId! }, orderBy: { position: "asc" } });
    for (const item of items) await dialog.getByLabel(`Importo di ${item.name} in euro`).fill("50");
    // Tutte le caselle in fila, allo stesso margine (Luca sì il 22/12, docs/changelog/2026-12-22-caselle-in-fila.md).
    const rowXs = await dialog.getByTestId("complete-price-row").evaluateAll((rows) => rows.map((r) => Math.round(r.getBoundingClientRect().left)));
    expect(rowXs.length).toBe(items.length);
    expect(new Set(rowXs).size).toBe(1);
    // "Torna indietro" (non "Annulla", sembrava annullare il lavoro) e "dopo non puoi più cambiarlo"
    // (Luca sì il 22/12, docs/changelog/2026-12-22-chiusura-lavoro-chiara.md). Senza acconto online, niente riga sull'acconto.
    await expect(dialog.getByRole("button", { name: "Torna indietro" })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Annulla", exact: true })).toHaveCount(0);
    await expect(dialog).toContainText("Dopo non puoi più cambiarlo: se il cliente non è d'accordo, può segnalare un problema.");
    await expect(dialog.getByTestId("complete-deposit-included")).toHaveCount(0);
    // Niente "0" grigio nelle caselle: sembrava un importo già scritto (Luca sì il 22/12, docs/changelog/2026-12-22-importo-sbagliato.md).
    await expect(dialog.getByLabel(`Importo di ${items[0]!.name} in euro`)).not.toHaveAttribute("placeholder", /.+/);
    // Senza motivo non parte.
    await dialog.getByRole("button", { name: /^Conferma/ }).click();
    await expect(dialog.getByRole("alert")).toContainText("perché il lavoro si ferma");
    await dialog.getByLabel("Perché il lavoro si ferma").fill("D'accordo con il cliente, fatta una stanza su tre.");
    await expect(dialog.getByRole("alert")).toHaveCount(0);
    await page.waitForTimeout(600);
    await page.screenshot({ path: `test-results/interrompi-cifra-${device}.png` });
    await dialog.getByRole("button", { name: /^Conferma/ }).click();

    await expect.poll(async () => (await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe("COMPLETED");
    const closed = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
    expect(closed.interruptedAt).not.toBeNull();
    expect(closed.completionChangeReason).toBe("D'accordo con il cliente, fatta una stanza su tre.");
    expect(closed.scheduledEndAt?.toISOString()).toBe(wallDay(0, "23:59").toISOString());
    // L'avviso parte subito dopo il cambio di stato: si aspetta che ci sia.
    await expect.poll(() => prisma.notification.count({ where: { userId: client.id, type: "JOB_COMPLETED" } })).toBe(1);
    const completed = await prisma.notification.findFirstOrThrow({ where: { userId: client.id, type: "JOB_COMPLETED" } });
    expect(completed.payload).toMatchObject({ interrupted: true, freedDays: expect.stringContaining("giorni") });
    // Anche il professionista legge "Interrotto", in Agenda e in Richieste.
    await page.goto(`/dashboard/agenda?booking=${booking.id}`);
    await expect(page.getByRole("dialog", { name: /^Appuntamento con/ }).getByText("Interrotto", { exact: true })).toBeVisible();
    await page.waitForTimeout(600); // finestre e schede finiscono di comparire
    await page.screenshot({ path: `test-results/interrompi-pro-agenda-${device}.png` });
    await page.goto("/dashboard/richieste");
    await expect(page.getByText("Interrotto", { exact: true }).first()).toBeVisible();
    // Importo sbagliato dopo la conferma: la strada è scriverlo al cliente (Luca sì il 22/12, docs/changelog/2026-12-22-importo-sbagliato.md).
    await page.getByText(`Tinteggiatura di tre stanze (${device}).`, { exact: false }).first().click();
    const mistake = page.getByTestId("final-amount-mistake");
    // Puntini tra voce e importo: da telefono no, da computer sì (Luca sì il 22/12, docs/changelog/2026-12-22-caselle-in-fila.md).
    if (items.length > 1) await expect(page.getByTestId("price-leader").first()).toBeVisible({ visible: device === "computer" });
    await expect(mistake).toHaveText("Hai sbagliato l'importo? Non si cambia più: scrivilo al cliente in Messaggi.");
    await mistake.getByRole("button", { name: "scrivilo al cliente in Messaggi" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog", { name: "Cronologia della richiesta" })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.context().close();

    // La scheda chiusa dice "Interrotto", non "Terminato" (docs/changelog/2026-12-09-lavori-piu-giorni-giorni-a-scelta.md).
    await clientPage.goto(`/le-mie-richieste?open=${booking.guidedRequestId}`);
    await expect(clientPage.getByText("Interrotto", { exact: true }).first()).toBeVisible();
    await expect(clientPage.getByText("Terminato", { exact: true })).toHaveCount(0);
    // Grigio e senza spunta: il verde con la spunta sembrava "finito bene"
    // (prova alla cieca del 17/12/2026, docs/changelog/2026-12-17-dubbi-prova-alla-cieca.md).
    // Chi, come avevi chiesto, perché e quanto (Luca sì il 18/12, docs/changelog/2026-12-18-migliorie-prova-alla-cieca.md).
    const info = clientPage.getByTestId("interrupted-info");
    await expect(info).toContainText("ha interrotto il lavoro");
    await expect(info).toContainText("come avevi chiesto");
    await expect(info).toContainText('Il motivo, con le sue parole: "D\'accordo con il cliente, fatta una stanza su tre"');
    await expect(info).toContainText("Per il lavoro fatto chiede");
    // Come si paga e "Non sei d'accordo?" (Luca sì il 20/12, docs/changelog/2026-12-20-lavoro-interrotto-pagamento.md).
    await expect(clientPage.getByTestId("interrupted-payment")).toContainText("lo paghi direttamente a");
    // Il preventivo sotto il totale, solo per confronto (Luca sì il 21/12, docs/changelog/2026-12-21-annulla-date-prezzo-motivo.md).
    await expect(clientPage.getByTestId("quote-price-compare")).toContainText("Per confronto, il preventivo era");
    await expect(clientPage.getByText("Prezzo del preventivo", { exact: true })).toHaveCount(0);
    // "Lavoro interrotto" accanto all'importo (Luca sì il 22/12, docs/changelog/2026-12-22-chiusura-lavoro-chiara.md).
    await expect(clientPage.getByTestId("final-amount-title")).toHaveText("Importo finale · lavoro interrotto prima della fine");
    // Il motivo una volta sola (Luca sì il 22/12, docs/changelog/2026-12-22-motivo-voce-aggiunta-importo.md).
    await expect(clientPage.getByText(/Perché è diverso dal preventivo/)).toHaveCount(0);
    await clientPage.getByTestId("interrupted-disagree").click();
    await expect(clientPage.getByRole("dialog", { name: "Segnala un problema" })).toBeVisible();
    await clientPage.keyboard.press("Escape");
    await expect(clientPage.getByRole("dialog", { name: "Segnala un problema" })).toHaveCount(0);
    const pill = clientPage.getByText("Interrotto", { exact: true }).last();
    await expect(pill).toHaveCSS("color", "rgb(94, 90, 84)");
    await expect(pill.locator("xpath=..").locator("svg")).toHaveCount(0);
    // Il riquadro per confermare dice che è stato interrotto.
    await expect(clientPage.getByText("Lavoro interrotto", { exact: true })).toBeVisible();
    await expect(clientPage.getByRole("button", { name: "Conferma", exact: true })).toBeVisible();
    await clientPage.getByText("Interrotto", { exact: true }).first().scrollIntoViewIfNeeded();
    await clientPage.waitForTimeout(600); // finestre e schede finiscono di comparire
    await clientPage.screenshot({ path: `test-results/interrompi-cliente-scheda-chiusa-${device}.png` });
    await clientPage.context().close();
  });
}

// Acconto già pagato online: si scrive il prezzo intero, l'acconto si toglie da solo
// (Luca sì il 22/12, docs/changelog/2026-12-22-chiusura-lavoro-chiara.md).
test("con l'acconto pagato online la chiusura dice di scrivere il prezzo intero", async ({ browser }) => {
  const { owner, booking } = await runningJob("Interrompi acconto", "Tinteggiatura del corridoio (acconto).");
  await prisma.jobPayment.update({ where: { bookingId: booking.id }, data: { paymentMethod: "MANOVIA", onlineStage: "DEPOSIT_PAID", paidEurCents: 3000, depositEurCents: 3000 } });
  const page = await pageAsClient(browser, owner.userId, COMPUTER);
  await page.goto(`/dashboard/agenda?booking=${booking.id}`);
  const sheet = page.getByRole("dialog", { name: /^Appuntamento con/ });
  await sheet.getByRole("button", { name: "Interrompi il lavoro" }).click();
  const dialog = page.getByRole("dialog", { name: "Interrompi il lavoro" });
  await expect(dialog.getByTestId("complete-deposit-included")).toHaveText("Scrivi il prezzo intero di ogni voce: i 30,00 € che il cliente ha già pagato online si tolgono da soli.");
  await page.context().close();
});

// Più voci, una con il nome lungo: caselle in fila e, da telefono, niente puntini schiacciati
// (Luca sì il 22/12, docs/changelog/2026-12-22-caselle-in-fila.md).
for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`più voci: caselle in fila e puntini solo da computer (${device})`, async ({ browser }) => {
    const { owner, booking } = await runningJob(`Voci in fila ${device}`, `Tinteggiatura con più voci (${device}).`);
    await prisma.quoteItem.createMany({
      data: [
        { quoteId: booking.quoteId!, name: "Stuccatura crepe e preparazione delle pareti del soggiorno", priceMinEurCents: 25000, priceMaxEurCents: 35000, position: 1 },
        { quoteId: booking.quoteId!, name: "Pittura", priceMinEurCents: 20000, priceMaxEurCents: 20000, position: 2 },
      ],
    });
    const page = await pageAsClient(browser, owner.userId, size);
    await page.goto(`/dashboard/richieste`);
    await page.getByText(`Tinteggiatura con più voci (${device}).`, { exact: false }).first().click();
    await expect(page.getByTestId("price-leader").first()).toBeVisible({ visible: device === "computer" });
    await page.goto(`/dashboard/agenda?booking=${booking.id}`);
    await page.getByRole("dialog", { name: /^Appuntamento con/ }).getByRole("button", { name: "Interrompi il lavoro" }).click();
    const dialog = page.getByRole("dialog", { name: "Interrompi il lavoro" });
    const rowXs = await dialog.getByTestId("complete-price-row").evaluateAll((rows) => rows.map((r) => Math.round(r.getBoundingClientRect().left)));
    expect(rowXs.length).toBe(3);
    expect(new Set(rowXs).size).toBe(1);
    await page.context().close();
  });
}
