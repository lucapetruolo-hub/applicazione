import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { COMPUTER, PHONE, acceptQuote, createClient, createProfessional, createRequestWithQuotes, pageAsClient, wallDay } from "../fixtures/preventivi";

/**
 * "Tocca a te" in cima a Le mie richieste (docs/changelog/2026-12-01-tocca-a-te-cliente.md):
 * le cose da fare del cliente, una per richiesta, dalla più urgente; il
 * pulsante apre la finestra giusta; "Non serve risposta" toglie la chat; il
 * prossimo appuntamento sotto; pallino su "Richieste" nelle altre pagine.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: telefono e computer si provano qui dentro.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

const box = (page: import("@playwright/test").Page) => page.getByRole("region", { name: "Tocca a te" });

for (const [device, size] of [
  ["telefono", PHONE],
  ["computer", COMPUTER],
] as const) {
  test(`cliente: Tocca a te con le cose da fare e il prossimo appuntamento (${device})`, async ({ browser }) => {
    const client = await createClient(prisma, "Laura");
    const proA = await createProfessional(prisma, `Tocca A ${device}`);
    const proB = await createProfessional(prisma, `Tocca B ${device}`);
    const proC = await createProfessional(prisma, `Tocca C ${device}`);

    // Due preventivi da guardare.
    await createRequestWithQuotes(prisma, client.id, [proA.id, proB.id], { start: wallDay(5, "10:00"), description: "Scarico del bagno lento" });
    // Lavoro di ieri da confermare.
    const done = await createRequestWithQuotes(prisma, client.id, [proB.id], { start: wallDay(-1, "09:00"), end: wallDay(-1, "11:00"), description: "Rubinetto della cucina" });
    expect((await acceptQuote(client.id, done.quotes[0]!.id)).ok).toBe(true);
    // Pagato online (acconto già versato): si può chiedere un rimborso, e la voce dice fino a quando.
    await prisma.jobPayment.updateMany({ where: { booking: { quoteId: done.quotes[0]!.id } }, data: { paymentMethod: "MANOVIA", onlineStage: "DEPOSIT_PAID", depositEurCents: 2000 } });
    // Lavoro fissato con una nuova data proposta dal professionista.
    const moved = await createRequestWithQuotes(prisma, client.id, [proA.id], { start: wallDay(4, "09:00"), end: wallDay(4, "11:00"), description: "Caldaia da controllare" });
    expect((await acceptQuote(client.id, moved.quotes[0]!.id)).ok).toBe(true);
    await prisma.quote.update({ where: { id: moved.quotes[0]!.id }, data: { clientProposedDate: wallDay(6, "15:00"), clientProposedEndDate: wallDay(6, "17:00") } });
    await prisma.booking.updateMany({ where: { quoteId: moved.quotes[0]!.id }, data: { rescheduleRequestedAt: new Date(), rescheduleProposedBy: "PROFESSIONAL", rescheduleRounds: 1 } });
    // Appuntamento tra due giorni: il prossimo.
    const next = await createRequestWithQuotes(prisma, client.id, [proC.id], { start: wallDay(2, "14:00"), end: wallDay(2, "15:00"), description: "Lavandino da montare" });
    expect((await acceptQuote(client.id, next.quotes[0]!.id)).ok).toBe(true);
    // Un professionista ha scritto e aspetta una risposta.
    const chat = await createRequestWithQuotes(prisma, client.id, [], { start: wallDay(7, "10:00"), description: "Doccia che gocciola" });
    await prisma.lead.create({ data: { guidedRequestId: chat.request.id, professionalProfileId: proC.id, priceEurCents: 0 } });
    await prisma.conversationEvent.create({ data: { guidedRequestId: chat.request.id, professionalProfileId: proC.id, actor: "PROFESSIONAL", message: "A che piano abita?", automatic: false } });
    // Un secondo professionista sulla stessa richiesta: ha la sua voce.
    await prisma.lead.create({ data: { guidedRequestId: chat.request.id, professionalProfileId: proB.id, priceEurCents: 0 } });
    await prisma.conversationEvent.create({ data: { guidedRequestId: chat.request.id, professionalProfileId: proB.id, actor: "PROFESSIONAL", message: "Posso passare a vedere?", automatic: false } });

    const page = await pageAsClient(browser, client.id, size);
    // Contatori anonimi: solo tipo di voce ed evento.
    const counted: string[] = [];
    page.on("request", (req) => {
      if (req.url().endsWith("/site/todo")) {
        const body = req.postDataJSON() as { kind: string; event: string };
        counted.push(`${body.kind}:${body.event}`);
      }
    });
    await page.goto("/le-mie-richieste");
    const todo = box(page);
    await expect(todo.getByRole("heading", { name: "Tocca a te" })).toBeVisible();
    await expect(todo.getByLabel("5 da fare")).toBeVisible();
    // Dalla più urgente: nuova data, preventivi, lavoro da confermare, messaggio.
    const rows = todo.locator(".today-item");
    await expect(rows.nth(0)).toContainText("Nuova data proposta");
    await expect(rows.nth(1)).toContainText("2 preventivi");
    await expect(rows.nth(1)).toContainText("Il primo è arrivato oggi");
    await expect(rows.nth(2)).toContainText("Lavoro da confermare");
    await expect(rows.nth(2)).toContainText(/puoi chiedere un rimborso fino a \S+ \d+ \S+\./);
    await expect(rows.nth(3)).toContainText("Messaggio");
    await expect(rows.nth(4)).toContainText("Messaggio");
    await expect(todo).toContainText(`Tocca B ${device}`);
    if (device === "telefono") {
      await expect(rows.nth(3)).toBeHidden();
      await todo.getByRole("button", { name: "Mostra le altre 2" }).click();
    }
    await expect(rows.nth(4)).toBeVisible();
    await expect(todo).toContainText("Prossimo appuntamento");
    await expect(todo).toContainText(`Tocca C ${device}`);
    // Un solo numero rosso: "Da rispondere" mostra il suo numero come le altre schede.
    await expect(page.getByRole("button", { name: /^Da rispondere\s*1$/ })).toBeVisible();
    await page.screenshot({ path: `test-results/tocca-a-te-${device}.png`, fullPage: true });

    const axe = await new AxeBuilder({ page }).include(".today-list").analyze();
    expect(axe.violations.map((v) => v.id)).toEqual([]);

    // "Non serve risposta": la chat esce da Tocca a te.
    await todo.getByRole("button", { name: "Non serve risposta" }).first().click();
    await expect(todo.getByLabel("4 da fare")).toBeVisible();
    await expect.poll(() => counted).toEqual(expect.arrayContaining(["DATE_CHANGE:MOSTRATA", "CHAT:MOSTRATA", "CHAT:TOCCATA", "CHAT:FATTA"]));

    // "Com'è andata?": "Tutto bene" apre subito la conferma nella scheda.
    await todo.getByRole("link", { name: /Tutto bene/ }).click();
    await expect(page.getByRole("dialog", { name: "Lavoro terminato" })).toBeVisible();
    await page.screenshot({ path: `test-results/tocca-a-te-${device}-terminato.png` });
    await page.keyboard.press("Escape");

    // "C'è stato un problema" apre la segnalazione.
    await page.goto("/le-mie-richieste");
    await box(page).getByRole("link", { name: "C'è stato un problema" }).click();
    const report = page.getByRole("dialog", { name: "Segnala un problema" });
    await expect(report).toBeVisible();
    // La stessa data di "Com'è andata?".
    await expect(report).toContainText(/Puoi chiedere un rimborso fino a \S+ \d+ \S+\./);
    await page.screenshot({ path: `test-results/tocca-a-te-${device}-segnala.png` });
    await page.keyboard.press("Escape");

    // Sulla home la barra "Hai 4 cose da fare", che si può nascondere.
    await page.goto("/");
    const homeBar = page.getByRole("region", { name: "Le tue cose da fare" });
    await expect(homeBar).toContainText("Hai 4 cose da fare");
    await page.screenshot({ path: `test-results/tocca-a-te-${device}-home.png` });
    await homeBar.getByRole("button", { name: "Nascondi" }).click();
    await expect(homeBar).toBeHidden();

    // Nelle altre pagine il pallino su "Le mie richieste".
    await page.goto("/professionisti-salvati");
    await expect(page.locator(".acct-nav-dot").first()).toBeAttached();
    await expect(page.getByRole("img", { name: "Da fare" }).first()).toBeAttached();
    await page.context().close();
  });
}

test("cliente: niente da fare, una riga verde e il prossimo appuntamento", async ({ browser }) => {
  const client = await createClient(prisma, "Paola");
  const pro = await createProfessional(prisma, "Tocca Niente");
  // Giorni diversi: lo stesso professionista non può avere due lavori alla stessa ora.
  for (const [days, description] of [[3, "Tapparella bloccata"], [4, "Presa da cambiare"]] as const) {
    const job = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(days, "09:00"), end: wallDay(days, "10:00"), description });
    expect((await acceptQuote(client.id, job.quotes[0]!.id)).ok).toBe(true);
  }
  const page = await pageAsClient(browser, client.id, PHONE);
  await page.goto("/le-mie-richieste");
  await expect(page.getByText("Niente da fare per ora")).toBeVisible();
  await expect(page.getByText("Prossimo appuntamento")).toBeVisible();
  await page.screenshot({ path: "test-results/tocca-a-te-niente.png", fullPage: true });
  await page.context().close();
});
