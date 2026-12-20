import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { COMPUTER, acceptQuote, createClient, createProfessional, createRequestWithQuotes, pageAsClient, wallDay } from "../fixtures/preventivi";

/**
 * Scelte di Luca dopo il controllo della comprensione delle pagine
 * (docs/changelog/2026-12-17-scelte-pagine-chiare.md):
 * - in home il profilo nuovo ha lo stesso bollino del profilo, "Da poco sul sito", non "Nuovo";
 * - le recensioni della pagina città sono "dei professionisti di <città>", non "a <città>";
 * - "Come funziona" sotto il mestiere suggerito dall'IA porta a un riassunto breve nella Privacy;
 * - in cima alla chat resta l'avviso di sempre, anche dopo l'accettazione, e dice che la chat resta salvata.
 */
const prisma = new PrismaClient();
const stamp = Date.now();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Basta un progetto: le scritte sono le stesse da telefono e da computer.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

test("profilo nuovo e recensioni della città con le parole giuste", async ({ page }) => {
  const category = await prisma.category.findFirstOrThrow({ where: { slug: "idraulico" } });
  const businessName = `Scelte Chiare Idraulica ${stamp}`;
  const user = await prisma.user.create({
    data: {
      role: "PROFESSIONAL",
      email: `pro-scelte-${stamp}@test.it`,
      name: "Paolo",
      surname: "Prova",
      phone: `+3937${String(stamp).slice(-8)}`,
      province: "FR",
      emailVerifiedAt: new Date(),
      legalConsentAt: new Date(),
    },
  });
  const profile = await prisma.professionalProfile.create({
    data: {
      userId: user.id,
      categoryId: category.id,
      businessName,
      city: "Frosinone",
      latitude: 41.6396,
      longitude: 13.3511,
      bio: "Perdite e scarichi.",
      services: { create: [{ name: "Riparazione perdita", priceMinEurCents: 6000 }] },
      fiscalProfile: { create: { entityType: "PRIVATE_INDIVIDUAL", fiscalFirstName: "Paolo", fiscalLastName: "Prova" } },
    },
  });
  const client = await prisma.user.create({
    data: { role: "CLIENT", email: `cliente-scelte-${stamp}@test.it`, name: "Rita", surname: "Bianchi", emailVerifiedAt: new Date(), legalConsentAt: new Date() },
  });
  const request = await prisma.guidedRequest.create({
    data: { clientId: client.id, categoryId: category.id, description: "Rubinetto che perde in cucina.", city: "Alatri", serviceMode: "HOME" },
  });
  const quote = await prisma.quote.create({
    data: { guidedRequestId: request.id, professionalProfileId: profile.id, status: "ACCEPTED", estimatedStartDate: new Date(Date.now() - 5 * 86_400_000), items: { create: [{ name: "Riparazione", priceMinEurCents: 8000 }] } },
  });
  const booking = await prisma.booking.create({
    data: { quoteId: quote.id, clientId: client.id, professionalProfileId: profile.id, scheduledAt: new Date(Date.now() - 5 * 86_400_000), status: "COMPLETED", serviceMode: "HOME" },
  });
  await prisma.review.create({ data: { bookingId: booking.id, rating: 5, comment: "Puntuale e preciso, lavoro fatto bene." } });

  // Home: il profilo appena iscritto ha il bollino con lo stesso nome del profilo pubblico.
  await page.goto("/");
  const card = page.locator("[data-new-profile-card]", { hasText: businessName });
  await card.scrollIntoViewIfNeeded();
  await expect(card).toContainText("Da poco sul sito");
  await expect(card).not.toContainText(/\bNuovo\b/);

  // Pagina città: le recensioni sono dei professionisti di quella città (il lavoro era ad Alatri).
  await page.goto("/cerca/idraulico/frosinone");
  await expect(page.getByRole("heading", { name: "Cosa dicono i clienti soddisfatti dei professionisti di Frosinone" })).toBeVisible();
  await expect(page.getByText("Cosa dicono i clienti soddisfatti a Frosinone")).toHaveCount(0);
});

test("Come funziona dell'IA apre un riassunto breve nella Privacy", async ({ page }) => {
  await page.goto("/privacy#intelligenza-artificiale");
  const summary = page.locator("#intelligenza-artificiale");
  await expect(summary.getByRole("heading", { name: "L'intelligenza artificiale, in breve" })).toBeInViewport();
  await expect(summary).toContainText("è solo una proposta");
  await expect(summary).toContainText("decide sempre una persona del nostro team");
  await expect(summary).toContainText("vale il testo completo qui sopra");
  // I punti dei riassunti hanno il pallino dell'elenco (prima un Text in riga senza segno).
  for (const item of await page.locator("ul > li").filter({ hasText: "Non vendiamo i tuoi dati" }).all()) {
    await expect(item).toHaveCSS("display", "list-item");
  }
  await expect(summary.locator("li").first()).toHaveCSS("display", "list-item");
});

test("in cima alla chat: l'avviso di sempre e la chat che resta salvata", async ({ browser }) => {
  const pro = await createProfessional(prisma, `Idraulica Chat Salvata ${stamp}`);
  const client = await createClient(prisma, "Marta");
  const { quotes } = await createRequestWithQuotes(prisma, client.id, [pro.id], { start: wallDay(3, "09:00") });
  expect((await acceptQuote(client.id, quotes[0]!.id)).status).toBe(201);
  const page = await pageAsClient(browser, client.id, COMPUTER);
  await page.goto("/chat");
  const notice = page.getByRole("note").filter({ hasText: "Resta in questa chat" });
  await expect(notice).toContainText("non condividere numeri, dati personali o QR code");
  await expect(notice).toContainText("La chat resta salvata.");
  await expect(notice).not.toContainText(/garanzi/i);
  await page.context().close();
});
