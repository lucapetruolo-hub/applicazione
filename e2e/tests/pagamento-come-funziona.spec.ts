import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { COMPUTER, PHONE, createClient, createProfessional, createRequestWithQuotes, pageAsClient, wallDay } from "../fixtures/preventivi";

/**
 * "Come funziona" accanto ai modi di pagare con la carta (Luca, 17/12/2026:
 * prima il nome "Pagamento protetto", docs/changelog/2026-12-17-pagamento-protetto.md,
 * tolto lo stesso giorno da tutto il sito,
 * docs/changelog/2026-12-17-percentuali-e-sette-giorni.md): nei preventivi,
 * anche nel confronto, porta alla spiegazione completa; al professionista è
 * detto quando riceve i soldi dove sceglie come farsi pagare e in "Per i
 * professionisti". Mai "protetto", mai "garanzia", mai una cifra.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: telefono e computer si provano qui dentro.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

const seriousOnly = (violations: { impact?: string | null }[]) => violations.filter((v) => v.impact === "critical" || v.impact === "serious");
/** Pagamento online acceso, come sul sito pubblicato (in locale manca la chiave di Stripe). */
const onlineOn = (page: Page) => page.route("**/health/features", (route) => route.fulfill({ json: { onlinePayments: true } }));
/**
 * Senza la chiave di Stripe il server toglie i modi online dai preventivi
 * (`clientPaymentOffer`): qui il preventivo torna com'è sul sito pubblicato
 * per un professionista con i pagamenti online attivi.
 */
const quoteOffersOnline = (page: Page, quoteId: string) =>
  page.route("**/guided-requests/me", async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    const response = await route.fetch();
    const body = (await response.json()) as { quotes?: { id: string }[] }[];
    const patched = body.map((request) => ({
      ...request,
      quotes: request.quotes?.map((quote) => (quote.id === quoteId ? { ...quote, paymentOptions: ["ONLINE", "DIRECT"], depositPercent: 30 } : quote)),
    }));
    await route.fulfill({ response, json: patched });
  });

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`preventivi: "Come funziona" solo accanto ai modi con la carta, e porta alla spiegazione (${device})`, async ({ browser }, testInfo) => {
    const client = await createClient(prisma);
    const online = await createProfessional(prisma, `Idraulica Rossi ${device}`);
    const direct = await createProfessional(prisma, `Idraulica Bianchi ${device}`);
    const { request, quotes } = await createRequestWithQuotes(prisma, client.id, [online.id, direct.id], { start: wallDay(4, "10:00") });
    await prisma.quote.update({ where: { id: quotes[0]!.id }, data: { paymentOptions: ["ONLINE", "DIRECT"], depositPercent: 30 } });
    const page = await pageAsClient(browser, client.id, size);
    await onlineOn(page);
    await quoteOffersOnline(page, quotes[0]!.id);
    await page.goto(`/le-mie-richieste?open=${request.id}`);

    const onlineCard = page.locator(`#quote-${quotes[0]!.id}`);
    const directCard = page.locator(`#quote-${quotes[1]!.id}`);
    const label = onlineCard.getByTestId("pagamento-come-funziona");
    await expect(label).toBeVisible();
    await expect(label).toHaveText("Come funziona");
    await expect(label).toHaveAccessibleName("Come funziona il pagamento online, si apre in una nuova scheda");
    // La "i" di informazioni, non lo scudo: faceva pensare a una protezione senza dirla
    // (docs/changelog/2026-12-17-scritte-pagamenti-terzo-giro.md).
    await expect(label.locator("svg.lucide-info")).toHaveCount(1);
    await expect(label.locator("svg.lucide-shield-check")).toHaveCount(0);
    // Il nome di prima non c'è più da nessuna parte.
    await expect(page.getByText(/protett/i)).toHaveCount(0);
    // Il bollino sta accanto a "Con la carta", prima del pagamento diretto: sotto l'elenco dei modi
    // sembrava del pagamento diretto (Luca, 17/12/2026, docs/changelog/2026-12-17-pagamento-protetto-limiti.md).
    const cardTitle = (await onlineCard.getByText("Con la carta, sul sito", { exact: true }).boundingBox())!;
    const directTitle = (await onlineCard.getByText("Direttamente al professionista", { exact: false }).first().boundingBox())!;
    const badge = (await label.boundingBox())!;
    expect(badge.y + badge.height, "il bollino sta sopra il pagamento diretto").toBeLessThanOrEqual(directTitle.y + 1);
    expect(badge.y, "il bollino sta sulla riga di \"Con la carta\" o subito sotto").toBeLessThanOrEqual(cardTitle.y + cardTitle.height + 8);
    // Chi accetta solo il pagamento diretto non ha il bollino.
    await expect(directCard.getByText("Direttamente al professionista", { exact: false }).first()).toBeVisible();
    await expect(directCard.getByTestId("pagamento-come-funziona")).toHaveCount(0);
    // Si può toccare: almeno 24 px.
    expect(badge.height).toBeGreaterThanOrEqual(24);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await label.scrollIntoViewIfNeeded();
    await onlineCard.screenshot({ path: testInfo.outputPath(`come-funziona-preventivo-${device}.png`) });
    const axe = await new AxeBuilder({ page }).include(`#quote-${quotes[0]!.id}`).analyze();
    expect(seriousOnly(axe.violations)).toEqual([]);

    // Confronto: l'etichetta solo nella colonna giusta, e una riga sola di spiegazione.
    await page.getByRole("button", { name: "Confronta i 2 preventivi" }).click();
    const dialog = page.getByRole("dialog", { name: "Confronta i preventivi" });
    // Le colonne dei professionisti, nell'ordine delle celle (la prima intestazione è l'angolo vuoto).
    const proHeaders = dialog.getByRole("columnheader").filter({ hasText: "Idraulica" });
    await expect(proHeaders).toHaveCount(2);
    const headers = await proHeaders.allInnerTexts();
    const column = (name: string) => headers.findIndex((h) => h.includes(name));
    const payRow = dialog.getByRole("row").filter({ has: page.getByRole("rowheader", { name: "Pagamento" }) });
    const onlineCell = payRow.getByRole("cell").nth(column("Idraulica Rossi"));
    // Dentro la voce "Con la carta, sul sito" (lo stesso nome della scheda, prima "Online con carta"), non dopo l'elenco.
    await expect(onlineCell.getByRole("listitem").filter({ hasText: "Con la carta, sul sito" }).getByTestId("pagamento-come-funziona")).toBeVisible();
    await expect(dialog.getByText("Online con carta", { exact: false })).toHaveCount(0);
    // Sotto il nome, quanto si paga subito in euro, come nella scheda.
    await expect(onlineCell.getByRole("listitem").filter({ hasText: "Con la carta, sul sito" }).getByTestId("confronto-acconto")).toHaveText(/^\d+,\d{2}\s€ subito, il resto a lavoro finito$/);
    await expect(payRow.getByRole("cell").nth(column("Idraulica Bianchi")).getByTestId("confronto-acconto")).toHaveCount(0);
    // Da telefono la seconda colonna è tagliata: lo dicono la riga "Scorri di lato" e la sfumatura a destra, finché resta da scorrere.
    const scroller = dialog.getByRole("region", { name: "Tabella dei preventivi" });
    const wide = await scroller.evaluate((el) => el.scrollWidth - el.clientWidth > 8);
    const wrap = dialog.locator(".quote-compare-wrap");
    if (wide) {
      // Con il numero dei preventivi (Luca, 20/12/2026): "tutti" non diceva quanti ce ne sono oltre il bordo.
      await expect(dialog.getByTestId("confronto-scorri")).toHaveText("Scorri di lato per vederli tutti e 2");
      await expect(dialog.getByTestId("confronto-scorri")).toBeVisible();
      await expect(wrap).toHaveClass(/has-more/);
      await scroller.evaluate((el) => el.scrollTo({ left: el.scrollWidth }));
      await expect(wrap).not.toHaveClass(/has-more/);
      await scroller.evaluate((el) => el.scrollTo({ left: 0 }));
      await expect(wrap).toHaveClass(/has-more/);
    } else {
      await expect(dialog.getByTestId("confronto-scorri")).toHaveCount(0);
      await expect(wrap).not.toHaveClass(/has-more/);
    }
    if (device === "telefono") expect(wide).toBe(true);
    await expect(onlineCell.getByRole("listitem").filter({ hasText: "Diretto" }).getByTestId("pagamento-come-funziona")).toHaveCount(0);
    await expect(onlineCell.getByTestId("pagamento-come-funziona")).toHaveCount(1);
    await expect(payRow.getByRole("cell").nth(column("Idraulica Bianchi")).getByTestId("pagamento-come-funziona")).toHaveCount(0);
    await expect(dialog.getByTestId("confronto-pagamento-online-riga")).toHaveText("Con la carta: il professionista riceve quello che paghi online solo quando confermi che il lavoro è terminato, oppure 7 giorni dopo che l'ha segnato come terminato, se non segnali problemi.");
    await payRow.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`come-funziona-confronto-${device}.png`) });
    const axeDialog = await new AxeBuilder({ page }).include(".quote-compare-overlay").analyze();
    expect(seriousOnly(axeDialog.violations)).toEqual([]);

    // Toccandola si apre la spiegazione completa, in una nuova scheda: il preventivo resta aperto.
    const [explain] = await Promise.all([page.context().waitForEvent("page"), payRow.getByTestId("pagamento-come-funziona").click()]);
    await explain.waitForLoadState("domcontentloaded");
    expect(new URL(explain.url()).pathname + new URL(explain.url()).hash).toBe("/problemi-e-rimborsi#pagamento-online");
    const section = explain.locator("#pagamento-online");
    await expect(section).toBeVisible();
    await expect(section.getByRole("heading", { name: "Come funziona il pagamento online" })).toBeVisible();
    await expect(section).not.toContainText(/protett/i);
    // Due elenchi: cosa succede ai soldi e i limiti. Dice in chiaro cosa succede al settimo giorno.
    await expect(section.getByText("Cosa succede ai soldi", { exact: true })).toBeVisible();
    // La riga in cima dice la regola intera: "solo quando confermi" da solo era smentito due righe sotto.
    await expect(section).toContainText("In una riga: paghi con la carta sul sito. Il professionista riceve i soldi solo quando confermi che il lavoro è terminato, oppure 7 giorni dopo che l'ha segnato come terminato, se non segnali problemi. Il sito a te non costa nulla.");
    await expect(section.getByText("I limiti", { exact: true })).toBeVisible();
    await expect(section.getByText("7 giorni dopo che il professionista ha segnato il lavoro come terminato i soldi passano a lui, se nel frattempo non hai segnalato un problema.", { exact: false })).toBeVisible();
    // "confermi il lavoro" si leggeva anche come "accetti il preventivo": sempre "che il lavoro è terminato".
    await expect(section).not.toContainText("lavoro confermato");
    await expect(section).toContainText("solo quando confermi che il lavoro è terminato");
    await expect(section.getByText("Il sito non paga danni e non ti rimborsa più di quello che hai pagato online.", { exact: false })).toBeVisible();
    await expect(section.getByText("vale solo per l'acconto", { exact: false })).toBeVisible();
    await section.scrollIntoViewIfNeeded();
    // Sopra il massimo del preventivo niente addebito automatico: sta qui dentro, non nella finestra "Accetta" (Luca, 20/12/2026).
    // Quale differenza, e cosa succede se dico no o se non faccio nulla (Luca, 21/12/2026, docs/changelog/2026-12-21-scritte-pagamenti-sesto-giro.md).
    await expect(section).toContainText(
      `Se il prezzo finale supera il preventivo: Sopra il prezzo massimo del preventivo che hai accettato, o con voci che nel preventivo non c'erano, non prendiamo nulla da soli dalla tua carta. Ti scriviamo il conto: il prezzo finale meno quello che hai già pagato. Se sei d'accordo, paghi tu il resto dalla scheda del lavoro. Se non lo sei, scegli "Segnala un problema": non prendiamo nulla e i soldi già pagati restano fermi: il professionista non li riceve finché non trovate un accordo o non decide il nostro team, dopo aver sentito entrambi. Se non paghi e non segnali nulla, 7 giorni dopo che il professionista ha segnato il lavoro come terminato i soldi che hai già pagato passano a lui, e il resto rimane da pagare: te lo ricordiamo per email e ti contatta il nostro team.`,
    );
    await expect(section).not.toContainText("decidi tu se pagare la differenza");
    await explain.screenshot({ path: testInfo.outputPath(`come-funziona-spiegazione-${device}.png`) });
    await page.context().close();
  });

  test(`"Accetta il preventivo": la riga dei 7 giorni e "Come funziona" stanno accanto a quello che paghi con la carta (${device})`, async ({ browser }, testInfo) => {
    const client = await createClient(prisma);
    const pro = await createProfessional(prisma, `Accetta Idraulica ${device}`);
    const { request, quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(5, "10:00"), paymentOptions: ["ONLINE", "MIXED", "DIRECT"] });
    const page = await pageAsClient(browser, client.id, size);
    await onlineOn(page);
    await page.route("**/guided-requests/me", async (route) => {
      if (route.request().method() !== "GET") return route.continue();
      const response = await route.fetch();
      const body = (await response.json()) as { quotes?: { id: string }[] }[];
      await route.fulfill({ response, json: body.map((r) => ({ ...r, quotes: r.quotes?.map((q) => (q.id === quotes[0]!.id ? { ...q, paymentOptions: ["ONLINE", "MIXED", "DIRECT"], depositPercent: 30 } : q)) })) });
    });
    await page.goto(`/le-mie-richieste?open=${request.id}`);
    const card = page.locator(`#quote-${quotes[0]!.id}`);
    // Tre modi: "Come funziona" accanto ai due modi con la carta, non accanto al pagamento diretto.
    const links = card.getByTestId("pagamento-come-funziona");
    await expect(links).toHaveCount(2);
    const directTitle = (await card.getByText("Direttamente al professionista", { exact: false }).first().boundingBox())!;
    for (const link of await links.all()) {
      const box = (await link.boundingBox())!;
      expect(box.y + box.height, "sta sopra il pagamento diretto").toBeLessThanOrEqual(directTitle.y + 1);
      expect(box.height).toBeGreaterThanOrEqual(24);
    }
    // Le due misure insieme e ripetute: la pagina si assesta mentre carica. Il link è più alto
    // della riga (area di tocco), quindi si guarda il suo centro.
    await expect(async () => {
      const [mixedTitle, secondLink] = await Promise.all([
        card.getByText("Acconto con la carta, il resto direttamente a lui", { exact: true }).boundingBox(),
        links.nth(1).boundingBox(),
      ]);
      expect(secondLink!.y + secondLink!.height / 2, "il secondo sta sulla riga dell'acconto con la carta o subito sotto").toBeGreaterThanOrEqual(mixedTitle!.y);
    }).toPass({ timeout: 5000 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await links.first().scrollIntoViewIfNeeded();
    await card.screenshot({ path: testInfo.outputPath(`come-funziona-tre-modi-${device}.png`) });
    const axeCard = await new AxeBuilder({ page }).include(`#quote-${quotes[0]!.id}`).analyze();
    expect(seriousOnly(axeCard.violations)).toEqual([]);
    await card.getByText("Accetta preventivo", { exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Accetta il preventivo" });
    const choice = dialog.getByRole("radiogroup", { name: "Come vuoi pagare" });
    await choice.getByRole("radio", { name: /^Con la carta, sul sito/ }).check();
    const amounts = dialog.getByTestId("quote-accept-amounts");
    const protectedBox = amounts.getByTestId("quote-accept-online-note");
    await expect(protectedBox.getByTestId("pagamento-come-funziona")).toHaveText("Come funziona");
    await expect(protectedBox).toContainText("Il professionista riceve quello che paghi online solo quando confermi che il lavoro è terminato, oppure 7 giorni dopo che l'ha segnato come terminato, se non segnali problemi.");
    await expect(dialog.getByText(/protett/i)).toHaveCount(0);
    await protectedBox.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`come-funziona-accetta-carta-${device}.png`) });
    const axe = await new AxeBuilder({ page }).include('[data-testid="quote-accept-amounts"]').analyze();
    expect(seriousOnly(axe.violations)).toEqual([]);
    // Acconto con la carta e resto diretto: la riga e "Come funziona" stanno subito sotto l'acconto,
    // prima della cifra che si paga a lui: in fondo al riquadro sembravano valere per tutto il prezzo.
    await choice.getByRole("radio", { name: /^Acconto con la carta/ }).check();
    const depositNote = amounts.getByTestId("quote-accept-deposit-note");
    await expect(dialog.getByTestId("pagamento-come-funziona")).toHaveCount(1);
    await expect(depositNote.getByTestId("pagamento-come-funziona")).toHaveText("Come funziona");
    await expect(depositNote).toContainText("Il professionista riceve l'acconto solo quando confermi che il lavoro è terminato, oppure 7 giorni dopo che l'ha segnato come terminato, se non segnali problemi. Il resto lo paghi a lui: non passa dal sito.");
    await expect(async () => {
      const [noteBox, restBox] = await Promise.all([depositNote.boundingBox(), amounts.getByText("A lavoro finito", { exact: true }).boundingBox()]);
      expect(noteBox!.y + noteBox!.height).toBeLessThanOrEqual(restBox!.y + 1);
    }).toPass({ timeout: 5000 });
    await depositNote.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`come-funziona-accetta-acconto-${device}.png`) });
    // Pagamento diretto: niente "Come funziona".
    await choice.getByRole("radio", { name: /^Diretto al professionista/ }).check();
    await expect(dialog.getByTestId("pagamento-come-funziona")).toHaveCount(0);
    await expect(dialog.getByTestId("quote-accept-online-note")).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath(`come-funziona-accetta-diretto-${device}.png`) });
    await page.context().close();
  });

  test(`senza pagamento online acceso l'etichetta non c'è (${device})`, async ({ browser }) => {
    const client = await createClient(prisma);
    const pro = await createProfessional(prisma, `Spento Idraulica ${device}`);
    const { request, quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(4, "10:00"), paymentOptions: ["ONLINE", "DIRECT"] });
    const page = await pageAsClient(browser, client.id, size);
    // Il preventivo offre l'online, ma il sito ha i pagamenti online spenti.
    await page.route("**/health/features", (route) => route.fulfill({ json: { onlinePayments: false } }));
    await quoteOffersOnline(page, quotes[0]!.id);
    await page.goto(`/le-mie-richieste?open=${request.id}`);
    const card = page.locator(`#quote-${quotes[0]!.id}`);
    await expect(card.getByText("Direttamente al professionista", { exact: false }).first()).toBeVisible();
    await expect(card.getByText("Il pagamento online con carta sarà disponibile a breve.")).toBeVisible();
    await expect(card.getByTestId("pagamento-come-funziona")).toHaveCount(0);
    await page.context().close();
  });

  test(`professionista: scegliendo un modo online legge quando riceve i soldi, acconto compreso (${device})`, async ({ browser }, testInfo) => {
    const pro = await createProfessional(prisma, `Preventivo Idraulica ${device}`);
    const client = await createClient(prisma);
    const category = await prisma.category.findFirstOrThrow({ where: { slug: "idraulico" } });
    const request = await prisma.guidedRequest.create({
      data: { clientId: client.id, categoryId: category.id, description: `Lo scarico del lavello perde ${device}.`, city: "Latina", serviceMode: "HOME" },
    });
    await prisma.lead.create({ data: { guidedRequestId: request.id, professionalProfileId: pro.id, priceEurCents: 0 } });
    const page = await pageAsClient(browser, pro.userId, size);
    await onlineOn(page);
    // In locale il server non ha la chiave di Stripe: il profilo dice "pagamenti online attivi" come per chi li ha attivati.
    await page.route("**/professionals/me", async (route) => {
      if (route.request().method() !== "GET") return route.continue();
      const response = await route.fetch();
      const body = await response.json();
      await route.fulfill({ response, json: body ? { ...body, stripeVerified: true } : body });
    });
    await page.goto(`/dashboard/richieste?open=${request.id}`);
    await page.getByRole("button", { name: "Prepara il preventivo" }).first().click();
    const group = page.getByRole("group", { name: "Come vuoi essere pagato" });
    await expect(group).toBeVisible();
    const settings = group.getByTestId("quote-online-settings");
    const note = settings.getByTestId("pagamento-online-pro");
    const onlineBox = group.getByLabel("Con la carta, sul sito", { exact: true });
    const mixedBox = group.getByLabel("Acconto con la carta, il resto direttamente a te", { exact: true });
    const directBox = group.getByLabel("Direttamente a te, in contanti o con bonifico", { exact: true });
    await onlineBox.setChecked(true);
    await mixedBox.setChecked(false);
    await directBox.setChecked(true);
    await expect(note).toHaveText("Al cliente lo diciamo prima che paghi: ricevi i soldi, anche l'acconto, solo quando conferma che il lavoro è terminato, o 7 giorni dopo che l'hai segnato come terminato, se non segnala problemi.");
    // Sotto "Con la carta, sul sito" una riga dice cosa vuol dire, e la percentuale dice di che cosa è (Luca, 20/12/2026).
    const hint = group.getByTestId("quote-online-hint");
    // "Si addebita da solo" e "del prezzo più basso del preventivo" (Luca, 21/12/2026, docs/changelog/2026-12-21-scritte-pagamenti-sesto-giro.md).
    await expect(hint).toHaveText("Acconto quando accetta; a lavoro finito il resto lo prendiamo dalla stessa carta del cliente, se resti dentro il preventivo.");
    await expect(settings.getByTestId("quote-deposit-basis")).toHaveText("% del prezzo più basso del preventivo");
    const percentInput = settings.getByLabel("Percentuale dell'acconto online");
    // Le posizioni lette nello stesso istante, e riprovate finché la pagina non ha finito di scorrere.
    await expect(async () => {
      const [hintBox, onlineRect, mixedRect, inputBox, basisBox] = await Promise.all([hint.boundingBox(), onlineBox.boundingBox(), mixedBox.boundingBox(), percentInput.boundingBox(), settings.getByTestId("quote-deposit-basis").boundingBox()]);
      expect(hintBox!.y, "la riga sta sotto la sua casella").toBeGreaterThan(onlineRect!.y);
      expect(hintBox!.y, "e sopra la casella dopo").toBeLessThan(mixedRect!.y);
      // "%" non resta mai solo su una riga: sta accanto al suo campo.
      expect(Math.abs(inputBox!.y + inputBox!.height / 2 - (basisBox!.y + basisBox!.height / 2))).toBeLessThan(12);
    }).toPass({ timeout: 5000 });
    // Al 100% il cliente paga tutto subito: la riga "acconto… il resto" non c'è più.
    await percentInput.fill("100");
    await expect(hint).toHaveCount(0);
    await percentInput.fill("20");
    await expect(hint).toBeVisible();
    // Il blocco dice a quali modi si riferisce: sotto la seconda casella sembrava solo suo.
    await expect(settings.getByText("Per i modi con la carta qui sopra", { exact: true })).toBeVisible();
    // La "i" della riga si tocca come le altre: dice dove stanno i soldi e in quanto arriva il bonifico (Luca, 20/12/2026).
    const tip = note.getByRole("button", { name: "Più informazioni: come arrivano i soldi sulla tua banca" });
    await tip.click();
    const bubble = page.getByRole("dialog", { name: "Dal pagamento alla tua banca" });
    await expect(bubble).toContainText("Quello che il cliente paga con la carta va su un conto a tuo nome presso Stripe, la società che gestisce i pagamenti con carta, e resta in attesa. Quando si sblocca parte il bonifico: arriva sulla tua banca in 1-4 giorni lavorativi.");
    // Nel modulo niente link che cambia pagina: la bozza del preventivo non si perde ("Come vieni pagato" è lì sotto, in un'altra scheda).
    await expect(bubble.getByRole("link")).toHaveCount(0);
    await bubble.getByRole("button", { name: "Chiudi" }).click();
    await expect(bubble).toHaveCount(0);
    // "Proponi questi modi" staccata dalle caselle dei modi: sembrava un quarto modo.
    const remember = group.getByTestId("quote-remember-payment");
    await expect(remember).toHaveCSS("border-top-style", "solid");
    // Sta nel blocco dei modi online, sotto le due caselle online e sopra "Tutto diretto": sotto l'elenco sembrava del diretto.
    // Le posizioni lette nello stesso istante, e riprovate finché la pagina non ha finito di scorrere.
    await expect(async () => {
      const [noteBox, mixedRect, directRect] = await Promise.all([note.boundingBox(), mixedBox.boundingBox(), directBox.boundingBox()]);
      expect(noteBox!.y).toBeGreaterThan(mixedRect!.y);
      expect(noteBox!.y + noteBox!.height).toBeLessThanOrEqual(directRect!.y + 1);
    }).toPass({ timeout: 5000 });
    await expect(group.getByText(/protett/i)).toHaveCount(0);
    await group.scrollIntoViewIfNeeded();
    await group.screenshot({ path: testInfo.outputPath(`come-funziona-professionista-${device}.png`) });
    const axe = await new AxeBuilder({ page }).include('[data-testid="quote-online-settings"]').analyze();
    expect(seriousOnly(axe.violations)).toEqual([]);
    // Vale anche con il solo acconto online: è lì che si pensava di incassarlo prima di cominciare.
    await onlineBox.setChecked(false);
    await mixedBox.setChecked(true);
    await expect(note).toBeVisible();
    // Col solo pagamento diretto il blocco sparisce.
    await mixedBox.setChecked(false);
    await expect(note).toHaveCount(0);
    await page.context().close();
  });

  test(`per i professionisti: la stessa riga nella fascia del pagamento online (${device})`, async ({ browser }, testInfo) => {
    const client = await createClient(prisma);
    const page = await pageAsClient(browser, client.id, size);
    await onlineOn(page);
    await page.goto("/per-professionisti");
    const note = page.getByTestId("pagamento-online-pro");
    await expect(note).toHaveText("Al cliente lo diciamo prima che paghi: ricevi i soldi, anche l'acconto, solo quando conferma che il lavoro è terminato, o 7 giorni dopo che l'hai segnato come terminato, se non segnala problemi.");
    await expect(page.getByText(/protett/i)).toHaveCount(0);
    await expect(page.getByText("garanzia", { exact: false })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await note.scrollIntoViewIfNeeded();
    // La "i" si apre con la tastiera e porta a "Come vieni pagato".
    const tip = note.getByRole("button", { name: "Più informazioni: come arrivano i soldi sulla tua banca" });
    await tip.focus();
    await page.keyboard.press("Enter");
    const bubble = page.getByRole("dialog", { name: "Dal pagamento alla tua banca" });
    await expect(bubble).toContainText("arriva sulla tua banca in 1-4 giorni lavorativi");
    await expect(bubble.getByRole("link", { name: "Come vieni pagato" })).toHaveAttribute("href", "/per-professionisti/pagamenti");
    // Foto a comparsa finita: a metà dissolvenza il fumetto sembrava trasparente.
    await page.screenshot({ path: testInfo.outputPath(`come-funziona-i-professionista-${device}.png`), animations: "disabled" });
    await page.keyboard.press("Escape");
    await expect(bubble).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath(`come-funziona-per-professionisti-${device}.png`) });
    // In "Come vieni pagato" la regola dei 7 giorni è scritta una volta sola, nel punto 3: prima sotto c'era anche
    // la nota, con le stesse parole (Luca, 20/12/2026, docs/changelog/2026-12-20-scritte-pagamenti-quinto-giro.md).
    await page.goto("/per-professionisti/pagamenti");
    await expect(page.getByRole("heading", { name: "Come vieni pagato" })).toBeVisible();
    await expect(page.getByTestId("pagamento-online-pro")).toHaveCount(0);
    // Tra le scritte in vista: la stessa regola resta dentro una domanda frequente, chiusa finché non la si apre.
    const waitPoint = page.getByText("7 giorni dopo che l'hai segnato come terminato", { exact: false }).filter({ visible: true });
    await expect(waitPoint).toHaveCount(1);
    await expect(waitPoint).toContainText("Quello che il cliente paga online, anche l'acconto, va sul conto Stripe a tuo nome");
    await expect(waitPoint).toContainText("se non segnala problemi: allora parte il bonifico, che arriva sulla tua banca in 1-4 giorni lavorativi. Il cliente lo legge prima di pagare.");
    await expect(page.getByText(/protett/i)).toHaveCount(0);
    // "Arriva subito sul tuo conto Stripe" sembrava smentire "ricevi i soldi solo quando conferma".
    await expect(page.getByText("va sul conto Stripe a tuo nome, non lo teniamo noi, ma resta in attesa: non puoi ancora spostarlo sulla tua banca.", { exact: false })).toBeVisible();
    // Senza "né limiti": dal 3/12 nemmeno l'online ne ha.
    await expect(page.getByText("Il pagamento diretto non ha commissioni.", { exact: true })).toBeVisible();
    await expect(page.getByText(/né limiti|nessun limite\./)).toHaveCount(0);
    // "La paghiamo noi" accanto a "tratteniamo il 7%" sembrava un altro costo.
    await expect(page.getByText("Commissione Stripe per il pagamento: compresa nel 7%, non la paghi a parte", { exact: true })).toBeVisible();
    await expect(page.getByText("Commissione Stripe per i bonifici verso la tua banca: compresa nel 7%, non la paghi a parte", { exact: true })).toBeVisible();
    await expect(page.getByText("la paghiamo noi", { exact: false })).toHaveCount(0);
    // La fattura delle trattenute non è da pagare.
    await expect(page.getByText("Ogni mese ti mandiamo la fattura delle trattenute: sono già tolte da quello che ricevi, non devi pagare nulla.", { exact: false })).toBeVisible();
    // Cosa succede all'acconto se il lavoro salta.
    const canceled = page.locator("#annullato");
    await expect(canceled).toContainText("6. Se il lavoro viene annullato");
    await expect(canceled).toContainText("Se annulla il cliente, quello che ha pagato online gli torna per intero. L'acconto resta a te in un solo caso: nel preventivo hai scelto di tenerlo e il cliente annulla con meno preavviso di quello scritto lì. Il cliente lo legge prima di accettare. Se annulli tu, gli torna sempre tutto.");
    await expect(page.getByText("arriva subito sul tuo conto Stripe", { exact: false })).toHaveCount(0);
    // Stripe spiegato la prima volta che compare.
    await expect(page.getByText("su un conto a tuo nome presso Stripe, la società che gestisce i pagamenti con carta.", { exact: false })).toBeVisible();
    // I tre modi con i nomi del modulo del preventivo, non "online con carta, direttamente a te, o tutti e due".
    await expect(page.getByText("con la carta sul sito, con un acconto con la carta e il resto direttamente a te, oppure direttamente a te.", { exact: false })).toBeVisible();
    await expect(page.getByText("o tutti e due", { exact: false })).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath(`come-funziona-come-vieni-pagato-inizio-${device}.png`) });
    await waitPoint.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`come-funziona-come-vieni-pagato-${device}.png`) });
    await canceled.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`come-funziona-come-vieni-pagato-annullato-${device}.png`) });
    // In home: solo "Pagamento online", con i 7 giorni.
    await page.goto("/");
    const quality = page.getByText("Il professionista riceve i soldi solo quando confermi che il lavoro è terminato, oppure 7 giorni dopo che l'ha segnato come terminato, se non segnali problemi.").first();
    await expect(quality).toBeVisible();
    await expect(page.getByText("Pagamento online.", { exact: true })).toBeVisible();
    await expect(page.getByText(/pagamento online protetto/i)).toHaveCount(0);
    await expect(page.getByText("restano bloccati", { exact: false })).toHaveCount(0);
    await quality.scrollIntoViewIfNeeded();
    // La sezione compare con una dissolvenza: si aspetta che sia finita prima della foto.
    await page.waitForTimeout(1200);
    await page.screenshot({ path: testInfo.outputPath(`come-funziona-home-${device}.png`) });
    await page.context().close();
  });
}
