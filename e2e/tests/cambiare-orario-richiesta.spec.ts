import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { API_URL } from "../fixtures/env";
import { COMPUTER, PHONE, createClient, createProfessional, pageAsClient, testToken, wallDay } from "../fixtures/preventivi";

/**
 * Cambiare data e ora con "Modifica" finché non c'è il preventivo
 * (docs/changelog/2026-12-01-cambiare-orario-richiesta.md, scelte di Luca):
 * stessa scheda con "Cambia" della richiesta, il professionista vede
 * "Orario cambiato" e la riga da→a in cronologia, un orario passato si
 * cambia dalla scheda, e il modulo del preventivo aperto lo dice subito.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: telefono e computer si provano qui dentro.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

// Stesse scritte dell'agenda del profilo: "Gio 3 dic" (mese in minuscolo dal 16/12).
const WEEKDAYS = ["Dom", "Lun", "Mar", "Mer", "Gio", "Ven", "Sab"];
const MONTHS = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
const dayLabel = (day: Date) => `${WEEKDAYS[day.getUTCDay()]} ${day.getUTCDate()} ${MONTHS[day.getUTCMonth()]}`;

/** Mattina e pomeriggio tutti i giorni, un posto a domicilio per fascia. */
async function setup(description: string, preferredDate: Date, preferredTimeSlot = "08:00-13:00") {
  const pro = await createProfessional(prisma, `Orari ${Date.now()}`);
  await prisma.availabilitySlot.createMany({
    data: [0, 1, 2, 3, 4, 5, 6].flatMap((dayOfWeek) =>
      [["08:00", "13:00"], ["14:00", "20:00"]].map(([startTime, endTime]) => ({ professionalProfileId: pro.id, dayOfWeek, startTime: startTime!, endTime: endTime!, allowsHome: true, homeMaxBookings: 1 })),
    ),
  });
  const client = await createClient(prisma);
  const category = await prisma.category.findFirstOrThrow({ where: { slug: "idraulico" } });
  const request = await prisma.guidedRequest.create({
    data: {
      clientId: client.id,
      categoryId: category.id,
      professionalProfileId: pro.id,
      description,
      city: "Latina",
      address: "Via Roma",
      houseNumber: "5",
      postalCode: "04100",
      province: "LT",
      recipientName: "Giulia",
      recipientSurname: "Verdi",
      recipientPhone: "3331234567",
      serviceMode: "HOME",
      preferredDate,
      preferredTimeSlot,
    },
  });
  await prisma.lead.create({ data: { guidedRequestId: request.id, professionalProfileId: pro.id, priceEurCents: 0 } });
  const owner = await prisma.professionalProfile.findUniqueOrThrow({ where: { id: pro.id } });
  return { client, request, proUserId: owner.userId };
}

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`il cliente cambia l'orario con Modifica e il professionista lo vede (${device})`, async ({ browser }) => {
    const day = wallDay(2, "00:00");
    const { client, proUserId } = await setup(`Il rubinetto del bagno perde acqua (${device}).`, day);
    const page = await pageAsClient(browser, client.id, size);
    await page.goto("/le-mie-richieste");
    // Una sola richiesta: la scheda si apre da sola.
    await expect(page.getByText(/Orario chiesto/)).toBeVisible();
    await page.getByRole("button", { name: "Modifica", exact: true }).click();

    // Stessa scheda della richiesta, con "Cambia".
    const card = page.getByRole("group", { name: "Data e orario scelti" });
    await expect(card).toBeVisible();
    await expect(card).toContainText("08:00–13:00");
    await card.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/cambiare-orario-scheda-${device}.png` });
    await card.getByRole("button", { name: "Cambia" }).click();

    // L'orario già scelto resta sceglibile anche se occupa l'unico posto.
    const dayGroup = page.getByRole("radiogroup", { name: `Orari di ${dayLabel(day)}` });
    const current = dayGroup.getByRole("radio", { name: "08:00–13:00, scelto prima" });
    await expect(current).toHaveAttribute("aria-checked", "true");
    const afternoon = dayGroup.getByRole("radio", { name: /14:00–20:00/ });
    await afternoon.click();
    await expect(page.getByText("Il professionista vedrà il cambio nella richiesta.")).toBeVisible();
    await page.locator(".week-slots").scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/cambiare-orario-elenco-${device}.png` });
    const axe = await new AxeBuilder({ page }).include(".slot-picker").analyze();
    expect(axe.violations.filter((v) => v.impact === "critical" || v.impact === "serious")).toEqual([]);

    await page.getByRole("button", { name: "Salva modifiche" }).click();
    await expect(page.getByText(/Orario chiesto: .* · 14:00–20:00/)).toBeVisible();
    await page.context().close();

    // Il professionista: "Orario cambiato" sulla scheda e la riga da→a in cronologia.
    const proPage = await pageAsClient(browser, proUserId, size);
    await proPage.goto("/dashboard/richieste");
    await expect(proPage.getByText("Orario cambiato").filter({ visible: true }).first()).toBeVisible();
    await proPage.screenshot({ path: `test-results/cambiare-orario-pro-${device}.png` });
    const events = await prisma.conversationEvent.findMany({ where: { guidedRequest: { clientId: client.id } } });
    expect(events.map((event) => event.message)).toContainEqual(expect.stringMatching(/^Il cliente ha cambiato l'orario: da .*08:00–13:00 a .*14:00–20:00\.$/));
    await proPage.context().close();
  });
}

test("orario passato: la scheda lo dice e Cambia apre già l'elenco (telefono)", async ({ browser }) => {
  const { client } = await setup("Lo scaldabagno non si accende più.", wallDay(-1, "00:00"));
  const page = await pageAsClient(browser, client.id, PHONE);
  await page.goto("/le-mie-richieste");
  const notice = page.getByText("L'orario scelto è passato: scegline un altro.");
  await expect(notice).toBeVisible();
  await notice.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/cambiare-orario-passato-telefono.png" });
  // Anche a scheda chiusa (scelta di Luca), e "Cambia" apre subito l'elenco.
  await page.getByRole("button", { name: "Chiudi dettagli" }).click();
  await expect(notice).toBeVisible();
  await page.screenshot({ path: "test-results/cambiare-orario-passato-chiusa-telefono.png" });
  await page.getByRole("button", { name: "Cambia" }).first().click();
  await expect(page.getByText("L'orario che avevi scelto è passato: scegline un altro qui sotto.")).toBeVisible();
  await expect(page.getByRole("radiogroup", { name: "Preferenza di orario" })).toBeVisible();
  await page.context().close();
});

test("il modulo del preventivo aperto dice subito che il cliente ha cambiato orario (computer)", async ({ browser }) => {
  const day = wallDay(3, "00:00");
  const { client, request, proUserId } = await setup("La caldaia perde pressione ogni giorno.", day);
  const page = await pageAsClient(browser, proUserId, COMPUTER);
  await page.goto("/dashboard/richieste");
  await page.getByText("La caldaia perde pressione", { exact: false }).first().click();
  await page.getByRole("button", { name: "Prepara il preventivo" }).first().click();
  await expect(page.getByRole("radio", { name: "08:00–13:00, chiesto dal cliente" })).toHaveAttribute("aria-checked", "true");

  const date = day.toISOString().slice(0, 10);
  const response = await fetch(`${API_URL}/guided-requests/${request.id}`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${testToken(client.id)}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      description: request.description,
      city: "Latina",
      address: "Via Roma",
      houseNumber: "5",
      postalCode: "04100",
      province: "LT",
      recipientName: "Giulia",
      recipientSurname: "Verdi",
      recipientPhone: "3331234567",
      photoUrls: [],
      preferredDate: date,
      preferredTimeSlot: "14:00-20:00",
    }),
  });
  expect(response.status).toBe(200);

  await expect(page.getByText(/Il cliente ha appena cambiato l'orario: ora chiede .* 14:00–20:00\./)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("radio", { name: "14:00–20:00, chiesto dal cliente" })).toHaveAttribute("aria-checked", "true");
  await page.getByText(/Il cliente ha appena cambiato l'orario/).scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/cambiare-orario-preventivo-computer.png" });
  await page.context().close();
});
