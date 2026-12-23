import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { WEB_URL } from "../fixtures/env";
import { COMPUTER, PHONE, acceptQuote, createClient, createProfessional, createRequestWithQuotes, pageAsClient, testToken, wallDay } from "../fixtures/preventivi";

/**
 * La conseguenza di una segnalazione accolta da sola parte solo quando una
 * persona la conferma in Admin
 * (docs/changelog/2026-12-23-misure-confermate-da-una-persona.md).
 */
const prisma = new PrismaClient();
const SHOTS = process.env.E2E_SHOTS_DIR;

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Un giro solo, che apre telefono e computer.");
});
test.afterAll(async () => {
  await prisma.$disconnect();
});

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`accolta da sola: il profilo non cambia finché l'Admin non applica la conseguenza (${device})`, async ({ browser }) => {
    const stamp = `${device}-${Date.now()}`;
    const pro = await createProfessional(prisma, `Impianti ${stamp}`);
    const client = await createClient(prisma);
    const { request, quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(3, "10:00"), description: `Presa che non funziona ${stamp}.` });
    await acceptQuote(client.id, quotes[0]!.id);
    const booking = await prisma.booking.findFirstOrThrow({ where: { quoteId: quotes[0]!.id } });
    await prisma.booking.update({ where: { id: booking.id }, data: { scheduledAt: wallDay(-5, "10:00"), scheduledEndAt: wallDay(-5, "11:00"), professionalCompletedAt: wallDay(-5, "11:00") } });
    const base = { type: "BAD_WORK" as const, status: "UPHELD" as const, autoDecision: "NO_EVIDENCE", resolutionNote: "Il professionista non ha inviato la sua versione entro 72 ore." };
    const issue = await prisma.jobIssue.create({
      data: { ...base, bookingId: booking.id, description: `La presa scalda ancora ${stamp}.`, resolvedAt: new Date(), escalatedAt: new Date(Date.now() - 4 * 86_400_000), sanctionPendingAt: new Date() },
    });
    // Una segnalazione di prima, già confermata: questa è la seconda in 30 giorni.
    const before = await prisma.booking.create({ data: { clientId: client.id, professionalProfileId: pro.id, scheduledAt: new Date(Date.now() - 12 * 86_400_000), status: "COMPLETED" } });
    await prisma.jobIssue.create({ data: { ...base, bookingId: before.id, description: "Quadro montato storto.", resolvedAt: new Date(Date.now() - 9 * 86_400_000), sanction: "WARNING" } });

    // Il professionista sa che per ora non cambia nulla.
    const proPage = await pageAsClient(browser, pro.userId, size);
    await proPage.goto(`/dashboard/richieste?open=${request.id}`);
    const waiting = proPage.getByText("Per ora sul tuo profilo non cambia nulla");
    await expect(waiting.first()).toBeVisible();
    if (SHOTS) {
      await waiting.first().scrollIntoViewIfNeeded();
      await proPage.waitForTimeout(600);
      await proPage.screenshot({ path: `${SHOTS}/conseguenza-professionista-${device}.png` });
    }
    await proPage.context().close();

    const admin = await prisma.user.create({
      data: { role: "ADMIN", email: `admin-${stamp}@test.it`, name: "Admin", surname: "Prova", emailVerifiedAt: new Date(), legalConsentAt: new Date(), adminRoles: ["SUPER"], adminTotpEnabledAt: new Date(Date.now() - 60_000) },
    });
    const context = await browser.newContext({
      baseURL: WEB_URL,
      locale: "it-IT",
      viewport: size.viewport,
      isMobile: size.isMobile,
      deviceScaleFactor: 2,
      storageState: {
        cookies: [],
        origins: [{ origin: WEB_URL, localStorage: [{ name: "cookie-consent-v1", value: "denied" }, { name: "professionisti_token", value: testToken(admin.id, { amfa: Math.floor(Date.now() / 1000) }) }] }],
      },
    });
    const page = await context.newPage();
    await page.goto("/admin/problemi?vista=sanctions");
    await page.getByLabel("Cerca nelle segnalazioni").fill(`scalda ancora ${stamp}`);
    await expect(page.getByText(`La presa scalda ancora ${stamp}.`)).toHaveCount(1);
    await expect(page.getByText("Conseguenza prevista: «")).toHaveCount(1);
    await expect(page.getByText("È la 2ª in 30 giorni.", { exact: false })).toBeVisible();
    const save = page.getByRole("button", { name: "Salva la decisione" });
    // Niente è già scelto: senza una scelta non si salva.
    await page.getByLabel("Perché decidi così").fill("Foto chiare e nessuna risposta.");
    await save.click();
    await expect(page.getByText("Scegli se applicare la conseguenza al professionista.")).toBeVisible();
    expect((await prisma.professionalProfile.findUniqueOrThrow({ where: { id: pro.id } })).demotedUntil).toBeNull();
    if (SHOTS) {
      await save.scrollIntoViewIfNeeded();
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${SHOTS}/conseguenza-admin-${device}.png`, fullPage: true });
    }
    await page.getByRole("radio", { name: "Applica", exact: true }).click();
    await save.click();
    await expect.poll(async () => (await prisma.professionalProfile.findUniqueOrThrow({ where: { id: pro.id } })).demotedUntil).not.toBeNull();
    const after = await prisma.jobIssue.findUniqueOrThrow({ where: { id: issue.id } });
    expect(after).toMatchObject({ sanction: "DEMOTED", sanctionPendingAt: null, sanctionReviewedByUserId: admin.id });
    await context.close();
  });
}
