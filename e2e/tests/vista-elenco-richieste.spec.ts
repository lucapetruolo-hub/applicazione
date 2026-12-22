import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { COMPUTER, PHONE, acceptQuote, createClient, createProfessional, createRequestWithQuotes, pageAsClient, wallDay } from "../fixtures/preventivi";

/**
 * Richieste e lavori del professionista (scelta B di Luca, 30/11/2026,
 * docs/changelog/2026-11-30-vista-elenco-richieste.md): quattro riquadri con
 * i numeri al posto delle pillole e l'interruttore Schede/Elenco. L'Elenco
 * raggruppa per stato (Terminati chiuso di serie), da computer è una tabella
 * con le colonne ordinabili, la riga apre sotto la scheda di sempre e la
 * vista scelta resta ricordata.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: telefono e computer si provano qui dentro.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

async function setup() {
  const pro = await createProfessional(prisma, "Elenco Idraulica");
  const category = await prisma.category.findFirstOrThrow({ where: { slug: "idraulico" } });
  const owner = await prisma.professionalProfile.findUniqueOrThrow({ where: { id: pro.id } });

  // Due da rispondere, una urgente.
  for (const [name, description, city, urgent] of [
    ["Marco", "Scaldabagno che perde acqua", "Milano", true],
    ["Giulia", "Rubinetto della cucina che gocciola", "Torino", false],
  ] as const) {
    const client = await createClient(prisma, name);
    const request = await prisma.guidedRequest.create({
      data: { clientId: client.id, categoryId: category.id, description, city, serviceMode: "HOME", isUrgent: urgent, professionalProfileId: pro.id },
    });
    // La richiesta di Giulia scade tra poco meno di 3 ore: la riga lo dice come la scheda.
    await prisma.lead.create({ data: { guidedRequestId: request.id, professionalProfileId: pro.id, priceEurCents: 0, ...(urgent ? {} : { expiresAt: new Date(Date.now() + (2 * 60 + 50) * 60_000) }) } });
  }

  // In attesa del cliente.
  const waiting = await createClient(prisma, "Davide");
  const sent = await createRequestWithQuotes(prisma, waiting.id, [pro.id], { start: wallDay(6, "10:00"), description: "Sifone del lavello rotto" });
  await prisma.guidedRequest.update({ where: { id: sent.request.id }, data: { city: "Bari" } });

  // Fissato tra qualche giorno, uno già passato (da chiudere) e uno terminato.
  const fixed: Record<string, string> = {};
  const quoteOf: Record<string, string> = {};
  for (const [name, description, city, start] of [
    ["Sara", "Perdita sotto il lavandino", "Roma", wallDay(3, "09:00")],
    ["Anna", "Sostituzione rubinetto bagno", "Napoli", wallDay(-2, "09:00")],
    ["Giorgio", "Spurgo tubo cucina", "Genova", wallDay(-5, "15:00")],
  ] as const) {
    const client = await createClient(prisma, name);
    const { request, quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start, description });
    await prisma.guidedRequest.update({ where: { id: request.id }, data: { city } });
    const response = await acceptQuote(client.id, quotes[0]!.id);
    expect(response.ok).toBe(true);
    fixed[name] = request.id;
    quoteOf[name] = quotes[0]!.id;
  }
  await prisma.booking.updateMany({ where: { guidedRequestId: fixed.Giorgio }, data: { status: "COMPLETED", finalAmountEurCents: 11000 } });
  // Giorgio ha chiesto il documento: la colonna "Fattura o ricevuta" lo dice senza aprire la scheda.
  const giorgio = await prisma.guidedRequest.findUniqueOrThrow({ where: { id: fixed.Giorgio! } });
  await prisma.clientInvoiceRequest.create({
    data: { quoteId: quoteOf.Giorgio!, clientId: giorgio.clientId, kind: "PERSON", name: "Giorgio Bianchi", taxCode: "BNCGRG80A01D969X", street: "Via Roma", houseNumber: "1", postalCode: "16121", city: "Genova", province: "GE" },
  });
  await prisma.lead.updateMany({ where: { guidedRequestId: fixed.Sara, professionalProfileId: pro.id }, data: { professionalNote: "Portare il sifone nuovo" } });
  const lead = (requestId: string) => prisma.lead.findFirstOrThrow({ where: { guidedRequestId: requestId, professionalProfileId: pro.id } });
  return { proUserId: owner.userId, toCloseLeadId: (await lead(fixed.Anna!)).id, nextLeadId: (await lead(fixed.Sara!)).id };
}

const tiles = (page: Page) => page.getByRole("group", { name: "Lavori per stato" });
const tile = (page: Page, label: RegExp) => tiles(page).getByRole("button", { name: label });
const group = (page: Page, title: string) => page.getByRole("region", { name: title, exact: true });

for (const [device, size] of [
  ["telefono", PHONE],
  ["computer", COMPUTER],
] as const) {
  test(`professionista: riquadri, Elenco per stato e scelta ricordata (${device})`, async ({ browser }) => {
    const { proUserId, toCloseLeadId, nextLeadId } = await setup();
    // Un messaggio del cliente: in "Ultimo aggiornamento" si dice chi ha scritto, mai il testo.
    const nextLead = await prisma.lead.findUniqueOrThrow({ where: { id: nextLeadId } });
    await prisma.conversationEvent.create({ data: { guidedRequestId: nextLead.guidedRequestId, professionalProfileId: nextLead.professionalProfileId, actor: "CLIENT", message: "A che ora arrivi domani?" } });
    const page = await pageAsClient(browser, proUserId, size);
    await page.goto("/dashboard/richieste");

    // I quattro riquadri con i numeri; le schede restano la vista di serie.
    await expect(tile(page, /^2 Da rispondere/)).toBeVisible();
    await expect(tile(page, /^1 In attesa/)).toBeVisible();
    await expect(tile(page, /^2 Fissati/)).toBeVisible();
    // Il lavoro da chiudere si conta sul riquadro Fissati, anche per chi usa un lettore di schermo.
    await expect(tile(page, /Fissati/)).toHaveAccessibleName(/1 lavoro da chiudere/);
    await expect(tile(page, /^1 Terminati/)).toBeVisible();
    const cardsView = page.getByRole("button", { name: "Schede", exact: true });
    const listView = page.getByRole("button", { name: "Elenco", exact: true });
    await expect(cardsView).toHaveAttribute("aria-pressed", "true");
    await page.screenshot({ path: `test-results/vista-elenco-${device}-schede.png` });

    // Un riquadro filtra come la pillola di prima; "Tutte" è in vista e riporta a tutte
    // (docs/changelog/2026-12-22-riquadro-tutte.md), e così ritoccarlo.
    const all = tile(page, /^6 Tutte/);
    await expect(all).toBeVisible();
    await expect(all).toHaveAttribute("aria-pressed", "true");
    // Una sola "Tutte": la scelta accanto ad "A domicilio" e "Online" dice "A domicilio e online", come nei Filtri da telefono.
    await expect(page.getByRole("button", { name: /Tutte/ })).toHaveCount(1);
    if (device === "computer") await expect(page.getByRole("button", { name: "A domicilio e online", exact: true })).toHaveAttribute("aria-pressed", "true");
    await tile(page, /Fissati/).click();
    await expect(all).toHaveAttribute("aria-pressed", "false");
    await expect(page.locator('[id^="request-"]')).toHaveCount(2);
    await page.screenshot({ path: `test-results/vista-elenco-${device}-fissati.png` });
    await all.click();
    await expect(all).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator('[id^="request-"]')).toHaveCount(6);
    await tile(page, /Fissati/).click();
    await expect(tile(page, /Fissati/)).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator('[id^="request-"]')).toHaveCount(2);
    await tile(page, /Fissati/).click();
    await expect(page.locator('[id^="request-"]')).toHaveCount(6);

    // Elenco: gruppi per stato, Terminati chiuso di serie.
    await listView.click();
    await expect(listView).toHaveAttribute("aria-pressed", "true");
    for (const title of ["Da rispondere", "Fissati", "In attesa del cliente"]) {
      await expect(group(page, title).getByRole("button", { name: new RegExp(`^${title}`) }).first()).toHaveAttribute("aria-expanded", "true");
    }
    const finishedHead = group(page, "Terminati").getByRole("button", { name: /^Terminati/ }).first();
    await expect(finishedHead).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator('[id^="request-"]')).toHaveCount(5);

    // Nei Fissati quello da chiudere (già passato) è il primo, con la sua etichetta.
    const fixedRows = group(page, "Fissati").locator('[id^="request-"]');
    await expect(fixedRows.first()).toHaveAttribute("id", `request-${toCloseLeadId}`);
    await expect(fixedRows.first()).toContainText("Da chiudere");
    await expect(group(page, "Da rispondere")).toContainText("Urgente");
    // La scadenza della risposta è nella riga, come nella scheda.
    await expect(group(page, "Da rispondere")).toContainText("Rispondi entro 3 ore");
    await page.screenshot({ path: `test-results/vista-elenco-${device}-elenco.png`, fullPage: true });

    // Terminati si apre toccando l'intestazione.
    await finishedHead.click();
    await expect(finishedHead).toHaveAttribute("aria-expanded", "true");
    await expect(group(page, "Terminati")).toContainText(/110/);

    if (device === "computer") {
      // Colonne ordinabili: primo tocco crescente, secondo decrescente, terzo di serie.
      const priceHeader = group(page, "Fissati").getByRole("columnheader", { name: /Prezzo/ });
      await priceHeader.getByRole("button").click();
      await expect(priceHeader).toHaveAttribute("aria-sort", "ascending");
      await priceHeader.getByRole("button").click();
      await expect(priceHeader).toHaveAttribute("aria-sort", "descending");
      await priceHeader.getByRole("button").click();
      await expect(priceHeader).not.toHaveAttribute("aria-sort", /.+/);

      // "Colonne": Pagamento e Note spente di serie, si accendono e restano ricordate.
      const fixedTable = group(page, "Fissati");
      await expect(fixedTable.getByRole("columnheader", { name: "Note" })).toHaveCount(0);
      await page.getByRole("button", { name: "Colonne" }).click();
      const picker = page.getByRole("group", { name: "Colonne da mostrare" });
      await picker.getByRole("checkbox", { name: "Pagamento" }).check();
      await picker.getByRole("checkbox", { name: "Note" }).check();
      await picker.getByRole("checkbox", { name: "Dove" }).uncheck();
      // Colonne in più scelte da Luca (terzo giro): spente di serie.
      await picker.getByRole("checkbox", { name: "Ricevuta il" }).check();
      await picker.getByRole("checkbox", { name: "Mestiere" }).check();
      await picker.getByRole("checkbox", { name: "Fattura o ricevuta" }).check();
      // "Ultimo aggiornamento" (Luca, 01/12/2026): spenta di serie.
      await picker.getByRole("checkbox", { name: "Ultimo aggiornamento" }).check();
      // Ordine con le frecce del menu: Prezzo più a sinistra di Documenti (Luca, 01/12/2026).
      await picker.getByRole("button", { name: "Sposta Prezzo più a sinistra" }).click();
      await expect(picker.getByRole("button", { name: "Sposta Prezzo più a destra" })).toBeEnabled();
      await page.screenshot({ path: `test-results/vista-elenco-${device}-colonne.png` });
      await page.keyboard.press("Escape");
      await expect(picker).toHaveCount(0);
      await expect(fixedTable.getByRole("columnheader", { name: "Dove" })).toHaveCount(0);
      await expect(fixedTable).toContainText("Portare il sifone nuovo");
      await expect(fixedTable).toContainText("Diretto");
      await expect(fixedTable.getByRole("columnheader", { name: /Mestiere/ })).toBeVisible();
      await expect(fixedTable).toContainText("Idraulico");
      await expect(group(page, "Terminati")).toContainText(/(Fattura|Ricevuta) chiesta/);
      const receivedHeader = fixedTable.getByRole("columnheader", { name: /Ricevuta il/ });
      await receivedHeader.getByRole("button").click();
      await expect(receivedHeader).toHaveAttribute("aria-sort", "ascending");
      const nextRow = page.locator(`#request-${nextLeadId}`);
      await expect(nextRow).toContainText("Messaggio del cliente");
      await expect(nextRow).not.toContainText("A che ora arrivi");
      // Primo tocco dal più recente.
      const updatedHeader = fixedTable.getByRole("columnheader", { name: /Ultimo aggiornamento/ });
      await updatedHeader.getByRole("button").click();
      await expect(updatedHeader).toHaveAttribute("aria-sort", "descending");
      await page.screenshot({ path: `test-results/vista-elenco-${device}-aggiornamento.png` });

      // "Scarica in Excel": le colonne che si vedono, senza "Documenti"; i messaggi mai per intero.
      const excel = page.waitForEvent("download");
      await page.getByRole("button", { name: "Scarica in Excel" }).click();
      const file = await excel;
      expect(file.suggestedFilename()).toMatch(/^richieste-e-lavori-\d{4}-\d{2}-\d{2}\.csv$/);
      const csv = await readFile((await file.path())!, "utf8");
      const [head] = csv.replace(/^\uFEFF/, "").split("\r\n");
      expect(head).toContain("Gruppo;Cliente");
      expect(head).toContain("Ultimo aggiornamento");
      expect(head).not.toContain("Documenti");
      expect(head).not.toContain("Dove");
      expect(csv).toContain("Fissati;");
      expect(csv).toContain("Messaggio del cliente");
      expect(csv).not.toContain("A che ora arrivi");

      // "Documenti": un tocco apre la tendina, un altro scarica.
      const docsButton = page.locator(`#request-${nextLeadId}`).getByRole("button", { name: "Documenti" });
      await docsButton.click();
      const docs = page.getByRole("group", { name: "Documenti da scaricare" });
      await expect(docs.getByRole("button", { name: /Il tuo preventivo/ })).toBeVisible();
      // Da tastiera: il cursore va sul primo documento, Esc torna al pulsante, Invio riapre.
      await expect(docs.getByRole("button", { name: /Il tuo preventivo/ })).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(docsButton).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(docs.getByRole("button", { name: /Il tuo preventivo/ })).toBeFocused();
      await page.screenshot({ path: `test-results/vista-elenco-${device}-documenti.png` });
      const download = page.waitForEvent("download");
      await docs.getByRole("button", { name: /Il tuo preventivo/ }).click();
      expect((await download).suggestedFilename()).toMatch(/\.pdf$/);
      await page.keyboard.press("Escape");
      await expect(docs).toHaveCount(0);
    }

    // La riga apre sotto la scheda di sempre, con le sue azioni.
    const row = page.locator(`#request-${nextLeadId}`);
    await row.getByRole("button", { name: /Sara/ }).first().click();
    await expect(page.getByLabel("Azioni sulla richiesta", { exact: true })).toHaveCount(1);
    await expect(page.getByText("Perdita sotto il lavandino").first()).toBeVisible();
    await page.screenshot({ path: `test-results/vista-elenco-${device}-aperta.png` });

    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.filter((v) => v.impact === "critical" || v.impact === "serious")).toEqual([]);

    // La scelta resta ricordata su questo dispositivo.
    await page.reload();
    await expect(page.getByRole("button", { name: "Elenco", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(group(page, "Fissati")).toBeVisible();
    if (device === "computer") await expect(group(page, "Fissati").getByRole("columnheader", { name: "Note" })).toBeVisible();
    if (device === "computer") {
      const fixed = group(page, "Fissati");
      const headers = async () => (await fixed.getByRole("columnheader").allInnerTexts()).map((text) => text.trim());
      // L'ordine scelto resta dopo aver ricaricato.
      expect((await headers()).indexOf("Prezzo")).toBeLessThan((await headers()).indexOf("Documenti"));
      // Larghezza: frecce da tastiera e trascinamento del bordo, ricordate; "Ripristina" torna a tutto di serie.
      const clientEdge = fixed.getByRole("separator", { name: "Larghezza di Cliente" });
      const before = Number(await clientEdge.getAttribute("aria-valuenow"));
      await clientEdge.focus();
      for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
      await expect.poll(async () => Number(await clientEdge.getAttribute("aria-valuenow"))).toBeGreaterThan(before);
      // Trascinando verso sinistra Cliente si stringe (mai sotto gli 80 px) e Lavoro si allarga: il totale resta.
      const widened = Number(await clientEdge.getAttribute("aria-valuenow"));
      const box = (await clientEdge.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x - 40, box.y + box.height / 2, { steps: 5 });
      await page.mouse.up();
      await expect.poll(async () => Number(await clientEdge.getAttribute("aria-valuenow"))).toBeLessThan(widened);
      const dragged = Number(await clientEdge.getAttribute("aria-valuenow"));
      await page.screenshot({ path: `test-results/vista-elenco-${device}-larghezze.png` });
      await page.reload();
      await expect(group(page, "Fissati").getByRole("separator", { name: "Larghezza di Cliente" })).toHaveAttribute("aria-valuenow", String(dragged));
      // Le colonne stanno anche sull'account: su un altro computer (browser vuoto) si ritrovano uguali.
      const savedLayout = async () => (await prisma.user.findUniqueOrThrow({ where: { id: proUserId } })).requestListLayout as { order?: string[]; shown?: Record<string, boolean> } | null;
      await expect.poll(async () => (await savedLayout())?.order?.indexOf("prezzo") ?? 99).toBeLessThan((await savedLayout())?.order?.indexOf("documenti") ?? -1);
      await expect.poll(async () => (await savedLayout())?.shown?.note).toBe(true);
      await page.evaluate(() => ["richieste-colonne", "richieste-colonne-ordine", "richieste-colonne-larghezze"].forEach((key) => localStorage.removeItem(key)));
      await page.reload();
      await expect(group(page, "Fissati").getByRole("columnheader", { name: "Note" })).toBeVisible();
      await expect(group(page, "Fissati").getByRole("separator", { name: "Larghezza di Cliente" })).toHaveAttribute("aria-valuenow", String(dragged));
      expect((await headers()).indexOf("Prezzo")).toBeLessThan((await headers()).indexOf("Documenti"));
      await page.getByRole("button", { name: "Colonne" }).click();
      await page.getByRole("group", { name: "Colonne da mostrare" }).getByRole("button", { name: "Ripristina" }).click();
      await page.keyboard.press("Escape");
      await expect(group(page, "Fissati").getByRole("columnheader", { name: "Note" })).toHaveCount(0);
      expect(await page.evaluate(() => [localStorage.getItem("richieste-colonne-larghezze"), localStorage.getItem("richieste-colonne-ordine")])).toEqual([null, null]);
      await expect.poll(savedLayout).toBeNull();
      expect((await headers()).indexOf("Prezzo")).toBeGreaterThan((await headers()).indexOf("Documenti"));
    }
    await page.context().close();
  });
}

test("professionista: un gruppo lungo mostra le prime righe e poi \"Mostra altri\"", async ({ browser }) => {
  const pro = await createProfessional(prisma, "Elenco Lungo");
  const category = await prisma.category.findFirstOrThrow({ where: { slug: "idraulico" } });
  const owner = await prisma.professionalProfile.findUniqueOrThrow({ where: { id: pro.id } });
  for (let i = 1; i <= 13; i++) {
    const client = await createClient(prisma, `Cliente${i}`);
    const request = await prisma.guidedRequest.create({
      data: { clientId: client.id, categoryId: category.id, description: `Lavoro numero ${i}`, city: "Firenze", serviceMode: "HOME", professionalProfileId: pro.id },
    });
    await prisma.lead.create({ data: { guidedRequestId: request.id, professionalProfileId: pro.id, priceEurCents: 0 } });
  }
  const page = await pageAsClient(browser, owner.userId, PHONE);
  await page.goto("/dashboard/richieste?vista=elenco");
  const rows = group(page, "Da rispondere").locator('[id^="request-"]');
  await expect(rows).toHaveCount(10);
  const more = group(page, "Da rispondere").getByRole("button", { name: /Mostra altri 3/ });
  await page.screenshot({ path: "test-results/vista-elenco-mostra-altri.png", fullPage: true });
  await more.click();
  await expect(rows).toHaveCount(13);
  await expect(more).toHaveCount(0);
  await page.context().close();
});

for (const [device, size] of [
  ["telefono", PHONE],
  ["computer", COMPUTER],
] as const) {
  // docs/changelog/2026-12-22-da-chiudere-annullato-prezzo.md
  test(`professionista: la scheda dice "Da chiudere" e un lavoro annullato non sembra un appuntamento (${device})`, async ({ browser }) => {
    const { proUserId, toCloseLeadId, nextLeadId } = await setup();
    const pro = await prisma.professionalProfile.findUniqueOrThrow({ where: { userId: proUserId } });
    const paolo = await createClient(prisma, "Paolo");
    const gone = await createRequestWithQuotes(prisma, paolo.id, [pro.id], { start: wallDay(4, "10:00"), description: "Lavastoviglie da collegare" });
    expect((await acceptQuote(paolo.id, gone.quotes[0]!.id)).ok).toBe(true);
    await prisma.booking.updateMany({ where: { guidedRequestId: gone.request.id }, data: { status: "CANCELED", canceledBy: "CLIENT", canceledAt: new Date() } });
    const goneLead = await prisma.lead.findFirstOrThrow({ where: { guidedRequestId: gone.request.id } });

    const page = await pageAsClient(browser, proUserId, size);
    await page.goto("/dashboard/richieste");
    const toClose = page.locator(`#request-${toCloseLeadId}`);
    await expect(toClose.getByText("Da chiudere", { exact: true })).toHaveCount(1);
    await expect(toClose.getByText("Fissato", { exact: true })).toHaveCount(0);
    await expect(toClose).toContainText('premi "Lavoro terminato"');
    // Quello dei prossimi giorni resta "Fissato".
    await expect(page.locator(`#request-${nextLeadId}`).getByText("Fissato", { exact: true })).toBeVisible();

    const canceled = page.locator(`#request-${goneLead.id}`);
    await expect(canceled.getByText(/^Era fissato: /)).toBeVisible();
    await expect(canceled.getByText(/^Era fissato: /)).toHaveCSS("font-weight", "400");
    await expect(canceled.getByText(/^Appuntamento:/)).toHaveCount(0);
    // Il prezzo di un annullato non sembra da incassare; quello di un fissato resta in grassetto
    // (docs/changelog/2026-12-22-annullato-prezzo-non-finito-stato.md).
    const price = /^\d+–\d+\s€$/;
    await expect(canceled.getByText(price).filter({ visible: true })).toHaveCSS("font-weight", "400");
    await expect(toClose.getByText(price).filter({ visible: true })).toHaveCSS("font-weight", "800");
    const notFinished = /Non hai ancora finito\? Non premere "Lavoro terminato": apri "Messaggi"/;
    await expect(toClose.getByText(notFinished)).toBeVisible();
    await expect(page.getByText(notFinished)).toHaveCount(1);
    await canceled.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/da-chiudere-${device}-annullato.png` });
    await tile(page, /Fissati/).click();
    await expect(toClose).toBeVisible();
    await page.screenshot({ path: `test-results/da-chiudere-${device}-fissati.png` });

    // Quello che la frase promette: aperta la scheda, il pulsante c'è.
    await toClose.getByRole("button", { name: "Apri la richiesta" }).click();
    await expect(toClose.getByRole("button", { name: "Lavoro terminato", exact: true })).toBeVisible();
    // E chi non ha finito trova la riga e "Messaggi" accanto.
    await expect(toClose.getByText(notFinished)).toBeVisible();
    await expect(toClose.getByRole("button", { name: /^Messaggi/ })).toBeVisible();
    await toClose.getByText(notFinished).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/da-chiudere-${device}-aperta.png` });

    await page.goto("/dashboard/richieste?vista=elenco");
    const closedGroup = page.locator(`#request-${goneLead.id}`);
    if ((await closedGroup.count()) === 0) await page.getByRole("button", { name: /Annullat|chius/i }).last().click();
    await expect(closedGroup.getByText(price).filter({ visible: true })).toHaveCSS("font-weight", "400");
    await page.context().close();
  });
}
