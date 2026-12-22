import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { COMPUTER, PHONE, acceptQuote, createClient, createProfessional, pageAsClient, wallDay } from "../fixtures/preventivi";

/**
 * Babysitter e Dogsitter, PR 5 (docs/changelog/2026-12-17-mestieri-di-cura-incontro-emergenze.md):
 * incontro di conoscenza, dichiarazione del proprietario, contatto di emergenza
 * e veterinario, "Quanti giorni?" e "Orario diverso da quello che hai chiesto".
 * Dal 20/12/2026 il contatto di emergenza anche per la babysitter, senza
 * veterinario (docs/changelog/2026-12-20-emergenze-babysitter.md).
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: telefono e computer si provano qui dentro.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

const seriousOnly = <T extends { impact?: string | null }>(violations: T[]) => violations.filter((v) => v.impact === "critical" || v.impact === "serious");

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`richiesta di dogsitter: incontro di conoscenza e dichiarazione obbligatoria (${device})`, async ({ browser }, testInfo) => {
    await createProfessional(prisma, `Zampa Amica ${device}`, "dogsitter");
    const client = await createClient(prisma);
    const page = await pageAsClient(browser, client.id, size);
    const description = `Passeggiata per un labrador di 3 anni, la mattina (${device} ${Date.now()}).`;
    await page.goto(`/preventivo?categoria=dogsitter&citta=Latina&modalita=ONLINE&descrizione=${encodeURIComponent(description)}`);
    await page.getByRole("radio", { name: "Entro 7 giorni" }).click();
    await page.getByText("Avanti", { exact: true }).click();
    await page.getByText("Avanti", { exact: true }).click();

    const options = page.getByTestId("care-request-options");
    await expect(options).toContainText("Incontro di conoscenza");
    const meeting = options.getByRole("radiogroup", { name: /Incontro di conoscenza/ });
    await expect(meeting.getByRole("radio", { name: "Non serve" })).toHaveAttribute("aria-checked", "true");
    await meeting.getByRole("radio", { name: "In videochiamata" }).click();
    await expect(meeting.getByRole("radio", { name: "In videochiamata" })).toHaveAttribute("aria-checked", "true");

    // Senza la casella la richiesta non parte.
    await page.getByRole("button", { name: /^Invia richiesta/ }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Conferma quello che dichiari sul tuo animale." })).toBeVisible();
    await expect(page.getByTestId("pet-declaration")).toBeFocused();
    expect(await prisma.guidedRequest.count({ where: { description } })).toBe(0);

    await page.getByTestId("pet-declaration").check();
    await expect(page.getByText("Conferma quello che dichiari sul tuo animale.")).toHaveCount(0);
    await options.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await page.screenshot({ path: testInfo.outputPath(`richiesta-incontro-${device}.png`) });
    expect(seriousOnly((await new AxeBuilder({ page }).include("[data-testid=care-request-options]").analyze()).violations)).toEqual([]);

    await page.getByRole("button", { name: /^Invia richiesta/ }).click();
    await expect.poll(() => prisma.guidedRequest.count({ where: { description } }), { timeout: 15_000 }).toBe(1);
    const saved = await prisma.guidedRequest.findFirstOrThrow({ where: { description } });
    expect(saved.meetingMode).toBe("VIDEO");
    expect(saved.petDeclarationAt).not.toBeNull();
    await page.context().close();
  });

  test(`incontro, emergenze e orario diverso dal preventivo al lavoro (${device})`, async ({ browser }, testInfo) => {
    const pro = await createProfessional(prisma, `Coda Felice ${device}`, "dogsitter");
    const owner = await prisma.professionalProfile.findUniqueOrThrow({ where: { id: pro.id } });
    const client = await createClient(prisma);
    const category = await prisma.category.findFirstOrThrow({ where: { slug: "dogsitter" } });
    const day = wallDay(5, "00:00");
    const description = `Due passeggiate al giorno per un beagle (${device} ${Date.now()}).`;
    const request = await prisma.guidedRequest.create({
      data: {
        clientId: client.id,
        categoryId: category.id,
        description,
        city: "Latina",
        serviceMode: "HOME",
        address: "Via Emanuele Filiberto",
        houseNumber: "12",
        postalCode: "04100",
        province: "LT",
        recipientName: "Giulia",
        recipientSurname: "Bianchi",
        recipientPhone: "+393334445555",
        preferredDate: day,
        preferredTimeSlot: "08:00-12:00",
        professionalProfileId: pro.id,
        meetingMode: "IN_PERSON",
        petDeclarationAt: new Date(),
      },
    });
    await prisma.lead.create({ data: { guidedRequestId: request.id, professionalProfileId: pro.id, priceEurCents: 0 } });

    // Il dogsitter vede l'incontro e la dichiarazione; "Quanti giorni?" al posto di "Durata".
    const proPage = await pageAsClient(browser, owner.userId, size);
    await proPage.goto("/dashboard/richieste");
    await proPage.getByText(description, { exact: false }).first().click();
    await expect(proPage.getByTestId("care-meeting-pro")).toContainText("Incontro di conoscenza di persona");
    await expect(proPage.getByTestId("care-meeting-pro")).toContainText("Se dopo l'incontro non vuole andare avanti, può annullare senza pagare nulla.");
    await expect(proPage.getByTestId("pet-declared-pro")).toContainText("microchip e vaccini in regola");
    await proPage.getByTestId("care-meeting-pro").scrollIntoViewIfNeeded();
    await proPage.waitForTimeout(300);
    await proPage.screenshot({ path: testInfo.outputPath(`pro-richiesta-incontro-${device}.png`) });
    await proPage.getByRole("button", { name: "Prepara il preventivo" }).first().click();
    await expect(proPage.getByText("Quanti giorni?", { exact: true })).toBeVisible();
    await expect(proPage.getByText("Durata", { exact: true })).toHaveCount(0);

    // Preventivo dentro la mattina chiesta, ma non tutta: 9-10.
    const start = new Date(day.getTime() + 9 * 3_600_000);
    const quote = await prisma.quote.create({
      data: {
        guidedRequestId: request.id,
        professionalProfileId: pro.id,
        estimatedStartDate: start,
        estimatedEndDate: new Date(start.getTime() + 3_600_000),
        status: "SENT",
        paymentOptions: ["DIRECT"],
        items: { create: [{ name: "Passeggiata", priceMinEurCents: 1500, priceMaxEurCents: 1500 }] },
      },
    });

    const clientPage = await pageAsClient(browser, client.id, size);
    await clientPage.goto(`/le-mie-richieste?open=${request.id}`);
    const facts = clientPage.getByTestId("quote-facts").first();
    await expect(facts.getByTestId("care-time-differs")).toHaveText("Orario diverso da quello che hai chiesto (08:00–12:00)");
    await expect(facts.getByTestId("care-meeting-quote")).toHaveText("Incontro di conoscenza di persona");
    await expect(facts).toContainText("Prima accetti il preventivo, così vi scambiate i contatti; se l'incontro non va, annulli e non paghi nulla.");
    await facts.scrollIntoViewIfNeeded();
    await clientPage.waitForTimeout(300);
    await clientPage.screenshot({ path: testInfo.outputPath(`cliente-preventivo-incontro-${device}.png`) });

    expect((await acceptQuote(client.id, quote.id)).ok).toBe(true);
    const booking = await prisma.booking.findFirstOrThrow({ where: { quoteId: quote.id } });
    await clientPage.reload();
    await expect(clientPage.getByTestId("care-meeting-client")).toContainText("Accordatevi su giorno e ora in chat o al telefono");
    const emergency = clientPage.getByTestId("emergency-client");
    await expect(emergency).toContainText("Per le emergenze");
    await emergency.getByRole("textbox", { name: "Chi chiamare se tu non rispondi: nome" }).fill("Marta");
    await emergency.locator('input[type="tel"]').first().fill("333 765 4321");
    await emergency.getByTestId("vet-consent").check();
    await emergency.scrollIntoViewIfNeeded();
    await clientPage.waitForTimeout(300);
    await clientPage.screenshot({ path: testInfo.outputPath(`cliente-emergenze-${device}.png`) });
    expect(seriousOnly((await new AxeBuilder({ page: clientPage }).include("[data-testid=emergency-client]").analyze()).violations)).toEqual([]);
    await emergency.getByRole("button", { name: "Salva" }).click();
    await expect(emergency).toContainText("Salvato: il dogsitter vede questi numeri con i tuoi contatti.");
    const savedBooking = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
    expect(savedBooking.emergencyContactName).toBe("Marta");
    expect(savedBooking.emergencyContactPhone).toMatch(/3337654321$/);
    expect(savedBooking.vetConsentAt).not.toBeNull();

    // Il dogsitter lo vede con gli altri contatti.
    await proPage.reload();
    await proPage.getByText(description, { exact: false }).first().click();
    const proEmergency = proPage.getByTestId("emergency-pro");
    await expect(proEmergency).toContainText("Se il proprietario non risponde, chiama: Marta");
    await expect(proEmergency).toContainText("puoi portarlo dal veterinario");
    await expect(proEmergency).toContainText("se le anticipi tu, te le restituisce");
    await expect(proEmergency).toContainText("tieni la ricevuta. Prima di spese grosse, prova a chiamare anche il contatto di emergenza, se c'è.");
    await expect(proEmergency.getByTestId("emergency-112")).toHaveCount(0);
    await proEmergency.scrollIntoViewIfNeeded();
    await proPage.waitForTimeout(300);
    await proPage.screenshot({ path: testInfo.outputPath(`pro-emergenze-${device}.png`) });

    // Annullato: non si vede più.
    await prisma.booking.update({ where: { id: booking.id }, data: { status: "CANCELED", canceledBy: "CLIENT" } });
    await proPage.reload();
    await proPage.getByText(description, { exact: false }).first().click();
    await expect(proPage.getByText("Marta", { exact: false })).toHaveCount(0);
    await clientPage.context().close();
    await proPage.context().close();
  });
}

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`babysitter: contatto di emergenza senza veterinario (${device})`, async ({ browser }, testInfo) => {
    const pro = await createProfessional(prisma, `Tata Serena ${device}`, "babysitter");
    const owner = await prisma.professionalProfile.findUniqueOrThrow({ where: { id: pro.id } });
    const client = await createClient(prisma);
    const category = await prisma.category.findFirstOrThrow({ where: { slug: "babysitter" } });
    const day = wallDay(5, "00:00");
    const description = `Babysitter per due bambini il pomeriggio (${device} ${Date.now()}).`;
    const request = await prisma.guidedRequest.create({
      data: {
        clientId: client.id,
        categoryId: category.id,
        description,
        city: "Latina",
        serviceMode: "HOME",
        address: "Via Emanuele Filiberto",
        houseNumber: "12",
        postalCode: "04100",
        province: "LT",
        recipientName: "Giulia",
        recipientSurname: "Bianchi",
        recipientPhone: "+393334445555",
        preferredDate: day,
        professionalProfileId: pro.id,
      },
    });
    await prisma.lead.create({ data: { guidedRequestId: request.id, professionalProfileId: pro.id, priceEurCents: 0 } });
    const start = new Date(day.getTime() + 15 * 3_600_000);
    const quote = await prisma.quote.create({
      data: {
        guidedRequestId: request.id,
        professionalProfileId: pro.id,
        estimatedStartDate: start,
        estimatedEndDate: new Date(start.getTime() + 3 * 3_600_000),
        status: "SENT",
        paymentOptions: ["DIRECT"],
        items: { create: [{ name: "Pomeriggio con i bambini", priceMinEurCents: 3000, priceMaxEurCents: 3000 }] },
      },
    });
    expect((await acceptQuote(client.id, quote.id)).ok).toBe(true);
    const booking = await prisma.booking.findFirstOrThrow({ where: { quoteId: quote.id } });

    const clientPage = await pageAsClient(browser, client.id, size);
    await clientPage.goto(`/le-mie-richieste?open=${request.id}`);
    const emergency = clientPage.getByTestId("emergency-client");
    await expect(emergency).toContainText("Per le emergenze");
    await expect(emergency).toContainText("La babysitter vede questi numeri solo per questo lavoro.");
    await expect(emergency).not.toContainText("Veterinario");
    await expect(emergency.getByTestId("vet-consent")).toHaveCount(0);
    await emergency.getByRole("textbox", { name: "Chi chiamare se tu non rispondi: nome" }).fill("Nonna Rita");
    await emergency.locator('input[type="tel"]').first().fill("333 765 4321");
    await emergency.scrollIntoViewIfNeeded();
    await clientPage.waitForTimeout(300);
    await clientPage.screenshot({ path: testInfo.outputPath(`babysitter-cliente-emergenze-${device}.png`) });
    expect(seriousOnly((await new AxeBuilder({ page: clientPage }).include("[data-testid=emergency-client]").analyze()).violations)).toEqual([]);
    await emergency.getByRole("button", { name: "Salva" }).click();
    await expect(emergency).toContainText("Salvato: la babysitter vede questi numeri con i tuoi contatti.");
    const saved = await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } });
    expect(saved.emergencyContactName).toBe("Nonna Rita");
    expect(saved.vetName).toBeNull();
    expect(saved.vetConsentAt).toBeNull();

    const proPage = await pageAsClient(browser, owner.userId, size);
    await proPage.goto("/dashboard/richieste");
    await proPage.getByText(description, { exact: false }).first().click();
    const proEmergency = proPage.getByTestId("emergency-pro");
    await expect(proEmergency).toContainText("Se la famiglia non risponde, chiama: Nonna Rita");
    await expect(proEmergency.getByTestId("emergency-112")).toContainText("Se qualcuno è in pericolo, chiama subito il 112.");
    await expect(proEmergency).not.toContainText("veterinario");
    await proEmergency.scrollIntoViewIfNeeded();
    await proPage.waitForTimeout(300);
    await proPage.screenshot({ path: testInfo.outputPath(`babysitter-pro-emergenze-${device}.png`) });
    await clientPage.context().close();
    await proPage.context().close();
  });
}
