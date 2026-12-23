import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { API_URL } from "../fixtures/env";
import { COMPUTER, PHONE, acceptQuote, createClient, createProfessional, createRequestWithQuotes, pageAsClient, testToken, wallDay } from "../fixtures/preventivi";

/**
 * Cosa abbiamo preso dal confronto con i siti simili
 * (docs/changelog/2026-12-16-imparato-dai-siti-simili.md): la fascia "Non
 * paghi per rispondere" prima dei prezzi, "Nessun costo in più per te" accanto
 * al prezzo quando il cliente accetta, la riga sugli accordi scritti in chat
 * dopo l'accettazione e tre frasi nuove nei Termini. In più, chi lavora in
 * modo occasionale non può indicare le abilitazioni del DM 37/2008 e, nei
 * mestieri di impianti, il suo profilo dice al cliente cosa può fare.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: telefono e computer si provano qui dentro.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

const seriousOnly = (violations: { impact?: string | null }[]) => violations.filter((v) => v.impact === "critical" || v.impact === "serious");

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`per i professionisti: "Non paghi per rispondere" prima dei prezzi (${device})`, async ({ browser }, testInfo) => {
    const client = await createClient(prisma);
    const page = await pageAsClient(browser, client.id, size);
    await page.goto("/per-professionisti");
    const band = page.locator("#nessun-costo-per-contatto");
    await expect(band.getByRole("heading", { level: 2, name: "Non paghi per rispondere" })).toBeVisible();
    for (const title of ["Niente crediti", "Niente contatti a pagamento", "Disdici online"]) {
      await expect(band.getByText(title, { exact: true })).toBeVisible();
    }
    // "Non paghi" non lascia fuori un costo vero: l'abbonamento è detto nella stessa fascia.
    await expect(band.getByText("Paghi l'abbonamento", { exact: false })).toBeVisible();
    // Con il pagamento online acceso (come sul sito pubblicato) la trattenuta è detta lì, non taciuta.
    await page.route("**/health/features", (route) => route.fulfill({ json: { onlinePayments: true } }));
    await page.reload();
    await expect(band.getByText("solo se incassi online, la trattenuta del 7% + IVA", { exact: false })).toBeVisible();
    // Subito prima dei prezzi.
    const bandBox = (await band.boundingBox())!;
    const pricesBox = (await page.locator("#prezzi").boundingBox())!;
    expect(bandBox.y).toBeLessThan(pricesBox.y);
    // Niente che sporge di lato sul telefono.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await band.scrollIntoViewIfNeeded();
    await band.screenshot({ path: testInfo.outputPath(`non-paghi-per-rispondere-${device}.png`) });
    const axe = await new AxeBuilder({ page }).include("#nessun-costo-per-contatto").analyze();
    expect(seriousOnly(axe.violations)).toEqual([]);
    await page.context().close();
  });

  test(`accettare un preventivo: "Nessun costo in più per te" accanto al prezzo (${device})`, async ({ browser }, testInfo) => {
    const client = await createClient(prisma);
    const pro = await createProfessional(prisma, `Idraulica Costi ${device}`);
    const { request, quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(3, "10:00") });
    const page = await pageAsClient(browser, client.id, size);
    await page.goto(`/le-mie-richieste?open=${request.id}`);
    await page.locator(`#request-${request.id}`).locator(`#quote-${quotes[0]!.id}`).getByText("Accetta preventivo", { exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Accetta il preventivo" });
    const amounts = dialog.getByTestId("quote-accept-amounts");
    await expect(amounts.getByTestId("quote-accept-no-fees")).toHaveText("Nessun costo in più per te: al sito non paghi nulla.");
    await dialog.getByTestId("quote-accept-dialog").screenshot({ path: testInfo.outputPath(`nessun-costo-in-piu-${device}.png`) });
    await page.context().close();
  });

  test(`chat: dopo l'accettazione una riga sola sugli accordi scritti (${device})`, async ({ browser }, testInfo) => {
    const client = await createClient(prisma, "Sara");
    const pro = await createProfessional(prisma, `Idraulica Accordi ${device}`);
    const { request, quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(3, "09:00") });
    // Prima dell'accettazione la riga non c'è, anche se qualcuno scrive a mano la stessa frase.
    await prisma.conversationEvent.create({
      data: { guidedRequestId: request.id, professionalProfileId: pro.id, actor: "CLIENT", message: "Il cliente ha accettato il preventivo? Non ancora, ci penso." },
    });
    const page = await pageAsClient(browser, client.id, size);
    await page.goto("/chat");
    if (size.isMobile) await page.getByText(`Idraulica Accordi ${device}`).first().click();
    await expect(page.getByText("Non ancora, ci penso.", { exact: false }).last()).toBeVisible();
    await expect(page.getByTestId("chat-agreements-note")).toHaveCount(0);

    expect((await acceptQuote(client.id, quotes[0]!.id)).status).toBe(201);
    await page.reload();
    if (size.isMobile) await page.getByText(`Idraulica Accordi ${device}`).first().click();
    const note = page.getByTestId("chat-agreements-note");
    await expect(note).toHaveCount(1);
    await expect(note).toHaveText("Scrivete qui ogni accordo (prezzo, data, lavori in più): resta salvato e fa da prova se nasce un problema.");
    await page.screenshot({ path: testInfo.outputPath(`accordi-in-chat-${device}.png`) });
    const axe = await new AxeBuilder({ page }).analyze();
    expect(seriousOnly(axe.violations)).toEqual([]);
    await page.context().close();

    // La stessa riga la vede il professionista.
    const proPage = await pageAsClient(browser, pro.userId, size);
    await proPage.goto("/chat");
    if (size.isMobile) await proPage.getByText("Sara", { exact: false }).first().click();
    await expect(proPage.getByTestId("chat-agreements-note")).toHaveCount(1);
    await proPage.context().close();
  });
}

test("Termini: recensioni in cambio di qualcosa, bollino Verificato, lavoro in autonomia", async ({ browser }) => {
  const client = await createClient(prisma);
  const page = await pageAsClient(browser, client.id, PHONE);
  await page.goto("/termini");
  for (const sentence of [
    "È vietato offrire o chiedere soldi, sconti o regali in cambio di una recensione",
    "indica solo che abbiamo controllato l'identità del professionista con un documento: non è un giudizio né una garanzia sul suo lavoro",
    "non crea tra la piattaforma e il professionista un rapporto di lavoro, di agenzia o di collaborazione",
  ]) {
    await expect(page.getByText(sentence, { exact: false }).first()).toBeVisible();
  }
  // La versione nuova è in cima alla cronologia, con cosa cambia.
  await expect(page.locator("#versioni").getByText("Dal 16 dicembre 2026", { exact: false })).toBeVisible();
  await page.context().close();
});

/** Un elettricista con la lettera A già salvata, privato oppure con partita IVA. */
async function electrician(name: string, entityType: "PRIVATE_INDIVIDUAL" | "SOLE_PROPRIETOR", slug = "elettricista") {
  const pro = await createProfessional(prisma, name, slug);
  await prisma.professionalProfile.update({ where: { id: pro.id }, data: { installerQualifications: ["a"] } });
  await prisma.professionalFiscalProfile.create({ data: { professionalProfileId: pro.id, entityType, fiscalFirstName: "Marco", fiscalLastName: "Prova" } });
  return pro;
}

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`profilo di chi lavora in modo occasionale: niente abilitazioni, una riga su cosa può fare (${device})`, async ({ browser }, testInfo) => {
    const client = await createClient(prisma);
    const occasional = await electrician(`Marco Luce ${device}`, "PRIVATE_INDIVIDUAL");
    const page = await pageAsClient(browser, client.id, size);
    await page.goto(`/professionista/${occasional.id}`);
    await expect(page.getByTestId("privato-impianti")).toHaveText("Solo piccola manutenzione. Per installare, modificare o riparare in modo importante un impianto la legge vuole un'impresa abilitata.");
    // La lettera A salvata prima di diventare "Lavoro occasionale" non si mostra.
    await expect(page.getByText("Abilitazioni impianti (DM 37/08)", { exact: false })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`profilo-occasionale-impianti-${device}.png`) });

    // Con partita IVA: l'abilitazione si vede e la riga non c'è.
    const company = await electrician(`Elettrica Bianchi ${device}`, "SOLE_PROPRIETOR");
    await page.goto(`/professionista/${company.id}`);
    await expect(page.getByText("Abilitazioni impianti (DM 37/08): elettrici", { exact: false })).toBeVisible();
    await expect(page.getByTestId("privato-impianti")).toHaveCount(0);

    // Privato in un mestiere senza impianti: nessuna riga.
    const painter = await electrician(`Paolo Colori ${device}`, "PRIVATE_INDIVIDUAL", "imbianchino");
    await page.goto(`/professionista/${painter.id}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByTestId("privato-impianti")).toHaveCount(0);
    await page.context().close();
  });

  test(`il mio profilo, lavoro occasionale: le abilitazioni non si possono spuntare (${device})`, async ({ browser }, testInfo) => {
    const occasional = await electrician(`Marco Filo ${device}`, "PRIVATE_INDIVIDUAL");
    const page = await pageAsClient(browser, occasional.userId, size);
    await page.goto("/dashboard/profilo");
    const note = page.getByTestId("abilitazioni-solo-imprese");
    await expect(note).toBeVisible();
    await expect(page.getByRole("checkbox", { name: /Impianti elettrici, lettera A/ })).toHaveCount(0);
    await note.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`abilitazioni-solo-imprese-${device}.png`) });
    await page.context().close();
  });
}

test("salvando il profilo da lavoro occasionale le abilitazioni non restano, anche se inviate a mano", async () => {
  const occasional = await electrician("Marco Cavo", "PRIVATE_INDIVIDUAL");
  const company = await electrician("Elettrica Rossi", "SOLE_PROPRIETOR");
  const save = (userId: string, businessName: string) =>
    fetch(`${API_URL}/professionals/me`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${testToken(userId)}` },
      body: JSON.stringify({ categorySlugs: ["elettricista"], businessName, city: "Latina", latitude: 41.4677, longitude: 12.9036, installerQualifications: ["a", "b"], profileDeclarationAccepted: true }),
    });
  const saved = await save(occasional.userId, "Marco Cavo");
  expect(saved.status, await saved.clone().text()).toBeLessThan(300);
  expect((await prisma.professionalProfile.findUniqueOrThrow({ where: { id: occasional.id } })).installerQualifications).toEqual([]);
  expect((await save(company.userId, "Elettrica Rossi")).ok).toBe(true);
  expect((await prisma.professionalProfile.findUniqueOrThrow({ where: { id: company.id } })).installerQualifications).toEqual(["a", "b"]);
});
