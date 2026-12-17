import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { COMPUTER, PHONE, createClient, createProfessional, createRequestWithQuotes, pageAsClient, wallDay } from "../fixtures/preventivi";

/**
 * "Telefono confermato" (docs/changelog/2026-12-16-telefono-confermato.md): il
 * professionista lo vede sulla richiesta di chi ha confermato il numero con il
 * codice su WhatsApp, senza vedere il numero; il cliente con una richiesta
 * aperta è invitato a confermarlo, solo con WhatsApp acceso sul sito.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: telefono e computer si provano qui dentro.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

const whatsAppStatus = (verified: boolean) => ({
  available: true,
  phone: "+39 3331234567",
  phoneIsMobile: true,
  verified,
  enabled: verified,
  codeSentTo: null,
  codeValidForSeconds: 0,
  codeResendInSeconds: 0,
});

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`il professionista vede "Telefono confermato" solo per chi l'ha confermato, mai il numero (${device})`, async ({ browser }, testInfo) => {
    const pro = await createProfessional(prisma, `Idraulica Telefono ${device}`);
    const confirmed = await createClient(prisma, "Carla");
    await prisma.user.update({ where: { id: confirmed.id }, data: { phoneVerifiedNumber: confirmed.phone, phoneVerifiedAt: new Date() } });
    const other = await createClient(prisma, "Dario");
    const first = await createRequestWithQuotes(prisma, confirmed.id, [pro.id], { start: wallDay(3, "10:00"), description: "Rubinetto del bagno che perde." });
    // Stesso numero dell'account nella richiesta: l'etichetta parla del numero che il professionista chiamerà.
    await prisma.guidedRequest.update({ where: { id: first.request.id }, data: { recipientPhone: confirmed.phone } });
    await createRequestWithQuotes(prisma, other.id, [pro.id], { start: wallDay(4, "10:00"), description: "Scarico della doccia lento." });

    const page = await pageAsClient(browser, pro.userId, size);
    await page.goto("/dashboard/richieste");
    await expect(page.getByText("Rubinetto del bagno che perde.", { exact: false }).first()).toBeVisible();
    await expect(page.getByTestId("client-phone-confirmed")).toHaveCount(1);
    await expect(page.getByTestId("client-phone-confirmed")).toHaveText("Telefono confermato");
    // Il numero non compare prima dell'accettazione.
    const digits = (confirmed.phone ?? "").replace(/\D/g, "").slice(-8);
    expect(await page.locator("body").innerText()).not.toContain(digits);
    await expect(page.getByText("Scarico della doccia lento.", { exact: false }).first()).toBeVisible();
    await page.getByTestId("client-phone-confirmed").scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`telefono-confermato-professionista-${device}.png`) });
    await page.context().close();
  });

  test(`il cliente con una richiesta aperta è invitato a confermare il telefono, solo con WhatsApp acceso (${device})`, async ({ browser }, testInfo) => {
    const pro = await createProfessional(prisma, `Idraulica Invito ${device}`);
    const client = await createClient(prisma, "Elena");
    await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(3, "10:00") });

    // WhatsApp spento sul sito (come oggi): nessun invito.
    const page = await pageAsClient(browser, client.id, size);
    await page.goto("/le-mie-richieste");
    await expect(page.getByText("Perdita sotto il lavandino della cucina.", { exact: false }).first()).toBeVisible();
    await expect(page.getByTestId("phone-confirm-invite")).toHaveCount(0);
    await page.context().close();

    // WhatsApp acceso e numero non confermato: l'invito porta a Notifiche.
    const invited = await pageAsClient(browser, client.id, size);
    await invited.route("**/whatsapp/me", (route) => route.fulfill({ json: whatsAppStatus(false) }));
    await invited.goto("/le-mie-richieste");
    const invite = invited.getByTestId("phone-confirm-invite");
    await expect(invite).toHaveText('Conferma il tuo numero: sulla richiesta i professionisti leggono "Telefono confermato", non il numero.');
    await expect(invite).toHaveAttribute("href", "/account/notifiche#whatsapp");
    expect(await invited.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await invited.screenshot({ path: testInfo.outputPath(`invito-conferma-telefono-${device}.png`) });
    await invited.context().close();

    // Numero già confermato: nessun invito.
    const done = await pageAsClient(browser, client.id, size);
    await done.route("**/whatsapp/me", (route) => route.fulfill({ json: whatsAppStatus(true) }));
    await done.goto("/le-mie-richieste");
    await expect(done.getByText("Perdita sotto il lavandino della cucina.", { exact: false }).first()).toBeVisible();
    await expect(done.getByTestId("phone-confirm-invite")).toHaveCount(0);
    await done.context().close();
  });
}
