import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { PrismaClient } from "@professionisti/database";
import { COMPUTER, PHONE, acceptQuote, createClient, createProfessional, createRequestWithQuotes, pageAsClient, wallFromNow, worksAs } from "../fixtures/preventivi";

/**
 * "Recedi dal contratto qui" a lavoro iniziato
 * (docs/changelog/2026-12-23-ripensamento-14-giorni-recedi.md): il cliente ferma
 * il lavoro senza chiedere il permesso, il professionista scrive la parte fatta
 * anche in un lavoro di un giorno solo, il cliente paga quella. Prima
 * dell'inizio: `ripensamento-14-giorni.spec.ts`.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: telefono e computer si provano qui dentro.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`a lavoro iniziato il cliente recede e paga solo la parte già fatta (${device})`, async ({ browser }) => {
    const shot = async (target: import("@playwright/test").Page, name: string) => {
      if (!process.env.E2E_SHOTS_DIR) return;
      await target.waitForTimeout(600);
      await target.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/${name}-${device}.png` });
    };
    const client = await createClient(prisma);
    const pro = await createProfessional(prisma, `Rossi Idraulica ${device}`);
    await worksAs(prisma, pro.id, "SOLE_PROPRIETOR");
    const { request, quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallFromNow(60) });
    const quote = quotes[0]!;
    expect((await acceptQuote(client.id, quote.id)).ok).toBe(true);
    const booking = await prisma.booking.update({ where: { quoteId: quote.id }, data: { scheduledAt: wallFromNow(-60), scheduledEndAt: wallFromNow(120) } });
    const owner = await prisma.professionalProfile.findUniqueOrThrow({ where: { id: pro.id } });

    const page = await pageAsClient(browser, client.id, size);
    await page.goto(`/le-mie-richieste?open=${request.id}`);
    const box = page.getByTestId("client-withdraw-started");
    await expect(box).toContainText("Paghi solo la parte già fatta");
    await box.scrollIntoViewIfNeeded();
    await shot(page, "recesso-1-cliente");
    await box.getByRole("button", { name: "Recedi dal contratto qui" }).click();
    const dialog = page.getByRole("dialog", { name: "Recedi dal contratto qui" });
    await expect(dialog.getByTestId("withdraw-money")).toContainText("mai più del preventivo");
    await expect(dialog.getByTestId("withdraw-details")).toContainText(`Rossi Idraulica ${device}`);
    expect((await new AxeBuilder({ page }).include('[role="dialog"]').analyze()).violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
    await shot(page, "recesso-2-finestra");
    await dialog.getByRole("button", { name: "Conferma recesso" }).click();
    await expect(page.getByTestId("client-withdrawn")).toContainText("mai più del preventivo");
    // Lo stato non dice più "Fissato": il lavoro è fermo.
    await expect(page.getByText("Fermo", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Fissato", { exact: true })).toHaveCount(0);
    // Aspettando la cifra non c'è niente da confermare né da annullare.
    await expect(page.getByRole("button", { name: "Tutto bene" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Recedi dal contratto qui" })).toHaveCount(0);
    await page.getByTestId("client-withdrawn").scrollIntoViewIfNeeded();
    await shot(page, "recesso-3-attesa");
    expect(await prisma.notification.count({ where: { userId: client.id, type: "JOB_WITHDRAWAL_RECEIVED" } })).toBe(1);

    const proPage = await pageAsClient(browser, owner.userId, size);
    await proPage.goto("/dashboard");
    await expect(proPage.getByTestId("today-job-ask")).toContainText("scrivi quanto vale la parte fatta");
    await shot(proPage, "recesso-4-pro-oggi");
    await proPage.goto(`/dashboard/agenda?booking=${booking.id}`);
    const sheet = proPage.getByRole("dialog", { name: /^Appuntamento con/ });
    await expect(sheet.getByTestId("withdrawn")).toContainText("Il cliente ci ha ripensato");
    await expect(sheet.getByText("Fermo", { exact: true })).toBeVisible();
    await expect(sheet.getByText("Naviga")).toHaveCount(0);
    // Nemmeno nel riquadro "In corso" di fianco al calendario.
    await expect(proPage.getByText("Naviga", { exact: true })).toHaveCount(0);
    await expect(proPage.getByText("Sto arrivando", { exact: true })).toHaveCount(0);
    await expect(sheet).not.toContainText("a fine lavoro");
    await expect(sheet.getByRole("button", { name: "Annulla", exact: true })).toHaveCount(0);
    await sheet.getByTestId("withdrawn").scrollIntoViewIfNeeded();
    await shot(proPage, "recesso-5-pro-agenda");
    // Fermo: non si aggiungono voci né giorni.
    await expect(sheet.getByText("Aggiungi al lavoro")).toHaveCount(0);
    await expect(sheet.getByText("Servono altri giorni?")).toHaveCount(0);
    await sheet.getByRole("button", { name: "Scrivi la parte fatta" }).click();
    const form = proPage.getByRole("dialog", { name: "Scrivi la parte fatta" });
    const items = await prisma.quoteItem.findMany({ where: { quoteId: quote.id } });
    for (const item of items) await form.getByLabel(`Importo di ${item.name} in euro`).fill("50");
    await expect(form.getByRole("button", { name: "+ Aggiungi voce" })).toHaveCount(0);
    await form.getByLabel("Cosa hai fatto finora").fill("Smontato il vecchio sifone, il nuovo non è ancora montato");
    await shot(proPage, "recesso-6-pro-cifra");
    await form.getByRole("button", { name: /^Conferma/ }).click();
    await expect.poll(async () => (await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe("COMPLETED");
    await proPage.context().close();

    await page.goto(`/le-mie-richieste?open=${request.id}`);
    await expect(page.getByTestId("interrupted-info")).toContainText("Ci hai ripensato");
    await expect(page.getByTestId("interrupted-info")).toContainText("Smontato il vecchio sifone, il nuovo non è ancora montato");
    await page.getByTestId("interrupted-info").scrollIntoViewIfNeeded();
    await shot(page, "recesso-7-cliente-cifra");
    await page.context().close();
  });
}
