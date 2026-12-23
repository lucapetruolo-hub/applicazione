import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { COMPUTER, createClient, PHONE, testToken } from "../fixtures/preventivi";
import { API_URL, WEB_URL } from "../fixtures/env";

/**
 * "Traslochi e sgomberi" (docs/changelog/2026-12-23-traslochi-senza-partita-iva.md):
 * da privato si scelgono solo i lavori senza trasporto e arrivano solo quelle
 * richieste; con partita IVA gli sgomberi si sbloccano con il numero dell'Albo.
 */
const prisma = new PrismaClient();
const stamp = String(Date.now()).slice(-6);
const SHOTS = process.env.E2E_SHOTS_DIR;
const created: string[] = [];

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Un giro solo: telefono e computer sono nella stessa prova.");
});
test.afterAll(async () => {
  await prisma.professionalProfile.updateMany({ where: { id: { in: created } }, data: { deletedAt: new Date() } });
  await prisma.$disconnect();
});

async function createMover(entityType: "PRIVATE_INDIVIDUAL" | "SOLE_PROPRIETOR", services: string[]) {
  const category = await prisma.category.findFirstOrThrow({ where: { slug: "traslochi" } });
  const user = await prisma.user.create({
    data: { role: "PROFESSIONAL", email: `traslochi-${entityType}-${stamp}@test.it`, name: "Prova", surname: "Traslochi", emailVerifiedAt: new Date(), legalConsentAt: new Date() },
  });
  const pro = await prisma.professionalProfile.create({
    data: {
      userId: user.id,
      categoryId: category.id,
      businessName: `Traslochi ${entityType === "SOLE_PROPRIETOR" ? "Bianchi" : "Carlo"} ${stamp}`,
      city: "Macerata",
      latitude: 43.2984,
      longitude: 13.4531,
      services: { create: services.map((name) => ({ name, categorySlug: "traslochi" })) },
      fiscalProfile: { create: { entityType, fiscalFirstName: "Prova", fiscalLastName: "Traslochi" } },
    },
  });
  created.push(pro.id);
  return { user, pro };
}

for (const [name, device] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`profilo: lavori che si possono scegliere e lavori spenti (${name})`, async ({ browser }) => {
    for (const entityType of ["PRIVATE_INDIVIDUAL", "SOLE_PROPRIETOR"] as const) {
      const email = `traslochi-${entityType}-${stamp}@test.it`;
      const user = (await prisma.user.findUnique({ where: { email } })) ?? (await createMover(entityType, ["Imballaggio oggetti"])).user;
      const context = await browser.newContext({
        baseURL: WEB_URL,
        locale: "it-IT",
        viewport: device.viewport,
        isMobile: device.isMobile,
        hasTouch: device.isMobile,
        deviceScaleFactor: 2,
        storageState: { cookies: [], origins: [{ origin: WEB_URL, localStorage: [{ name: "cookie-consent-v1", value: "denied" }, { name: "professionisti_token", value: testToken(user.id) }] }] },
      });
      const page = await context.newPage();
      await page.goto("/dashboard/profilo?modifica=1#profilo-prestazioni");
      const edit = page.getByRole("button", { name: /Modifica( il)? profilo/ }).first();
      const section = page.locator("#profilo-prestazioni");
      await expect(section.or(edit).first()).toBeVisible();
      if (!(await section.isVisible())) await edit.click();
      await expect(section).toBeVisible();
      if (entityType === "PRIVATE_INDIVIDUAL") {
        await expect(section.getByRole("button", { name: "Aggiungi Smontaggio e montaggio mobili" })).toBeVisible();
        await expect(section.getByRole("button", { name: "Aggiungi Carico e scarico, senza trasporto" })).toBeVisible();
        await expect(section.getByRole("button", { name: "Aggiungi Trasloco locale" })).toHaveCount(0);
        await expect(section.getByText("Solo con partita IVA")).toBeVisible();
        await expect(section.getByRole("listitem").filter({ hasText: "Trasloco locale" })).toBeVisible();
      } else {
        await expect(section.getByRole("button", { name: "Aggiungi Trasloco locale" })).toBeVisible();
        await expect(section.getByText("Solo con il numero dell'Albo")).toBeVisible();
      }
      if (SHOTS) await section.screenshot({ path: `${SHOTS}/traslochi-${entityType === "SOLE_PROPRIETOR" ? "iva" : "privato"}-${name}.png` });
      if (entityType === "SOLE_PROPRIETOR") {
        await section.getByLabel("Numero di iscrizione all'Albo gestori ambientali").fill("MC/012345");
        await expect(section.getByText("Solo con il numero dell'Albo")).toHaveCount(0);
      }
      await context.close();
    }
  });
}

test("la richiesta arriva solo a chi può fare quel lavoro", async ({ request }) => {
  const privato = await prisma.professionalProfile.findFirstOrThrow({ where: { user: { email: `traslochi-PRIVATE_INDIVIDUAL-${stamp}@test.it` } } });
  const iva = await prisma.professionalProfile.findFirstOrThrow({ where: { user: { email: `traslochi-SOLE_PROPRIETOR-${stamp}@test.it` } } });
  const client = await createClient(prisma, "Marta");
  const send = async (description: string) => {
    const response = await request.post(`${API_URL}/guided-requests`, {
      headers: { Authorization: `Bearer ${testToken(client.id)}` },
      data: { categorySlug: "traslochi", description, city: "Macerata", address: "Via Roma", houseNumber: "1", postalCode: "62100", province: "MC", recipientName: "Marta", recipientSurname: "Prova", recipientPhone: "3331234567", serviceMode: "HOME", isUrgent: false, timing: "CALM", photoUrls: [] },
    });
    expect(response.status(), await response.text()).toBe(201);
    const saved = await prisma.guidedRequest.findFirstOrThrow({ where: { clientId: client.id, description }, include: { leads: true } });
    return saved.leads.map((lead) => lead.professionalProfileId);
  };
  const packing = await send(`Imballare i piatti della cucina ${stamp}`);
  expect(packing).toContain(privato.id);
  expect(packing).toContain(iva.id);
  const moving = await send(`Trasloco di un bilocale, secondo piano ${stamp}`);
  expect(moving).not.toContain(privato.id);
  expect(moving).toContain(iva.id);
  const waste = await send(`Svuotare la cantina e portare tutto in discarica ${stamp}`);
  expect(waste).not.toContain(privato.id);
  expect(waste).not.toContain(iva.id);
});
