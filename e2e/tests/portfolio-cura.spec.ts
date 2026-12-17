import { expect, test } from "@playwright/test";
import { PrismaClient } from "@professionisti/database";
import { COMPUTER, PHONE, createProfessional, pageAsClient, testToken } from "../fixtures/preventivi";
import { API_URL, WEB_URL } from "../fixtures/env";

/**
 * Portfolio di Babysitter e Dogsitter (docs/changelog/2026-12-17-mestieri-di-cura-migliorie.md):
 * sul profilo pubblico solo le foto già guardate dall'IA; le altre si guardano
 * in sottofondo, i video si tolgono e il professionista riceve l'avviso.
 */
const prisma = new PrismaClient();

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "telefono-italia", "Prova dell'API: basta un progetto.");
});

test.afterAll(async () => {
  await prisma.$disconnect();
});

const CHECKED = "https://res.cloudinary.com/e2e/image/upload/v1/professionisti-portfolio/guardata.jpg";
const UNCHECKED = "https://res.cloudinary.com/e2e/image/upload/v1/professionisti-portfolio/da-guardare.jpg";
const VIDEO = "https://res.cloudinary.com/e2e/video/upload/v1/professionisti-portfolio/video.mp4";

async function preview(userId: string): Promise<string[]> {
  const response = await fetch(`${API_URL}/professionals/me/preview`, { headers: { Authorization: `Bearer ${testToken(userId)}` } });
  expect(response.status).toBe(200);
  return ((await response.json()) as { profile: { portfolioUrls: string[] } }).profile.portfolioUrls;
}

test("babysitter: in pubblico solo le foto guardate, il video si toglie con l'avviso", async () => {
  const pro = await createProfessional(prisma, "Giulia Portfolio", "babysitter");
  await prisma.professionalProfile.update({ where: { id: pro.id }, data: { portfolioUrls: [CHECKED, UNCHECKED, VIDEO], portfolioCheckedUrls: [CHECKED] } });

  expect(await preview(pro.userId)).toEqual([CHECKED]);

  // Il controllo parte in sottofondo: il video sparisce, la foto che non si scarica resta nascosta.
  await expect(async () => {
    const profile = await prisma.professionalProfile.findUniqueOrThrow({ where: { id: pro.id } });
    expect(profile.portfolioUrls).toEqual([CHECKED, UNCHECKED]);
  }).toPass({ timeout: 15_000 });
  await expect(async () => {
    const notice = await prisma.notification.findFirstOrThrow({ where: { userId: pro.userId, type: "PORTFOLIO_PHOTOS_REMOVED" } });
    expect(notice.payload).toEqual({ count: 1 });
  }).toPass({ timeout: 10_000 });
  expect(await preview(pro.userId)).toEqual([CHECKED]);
});

test("idraulico: il Portfolio si vede tutto, come prima, senza controlli", async () => {
  const pro = await createProfessional(prisma, "Idraulica Portfolio", "idraulico");
  await prisma.professionalProfile.update({ where: { id: pro.id }, data: { portfolioUrls: [UNCHECKED, VIDEO] } });
  expect(await preview(pro.userId)).toEqual([UNCHECKED, VIDEO]);
  await new Promise((resolve) => setTimeout(resolve, 1_000));
  expect((await prisma.professionalProfile.findUniqueOrThrow({ where: { id: pro.id } })).portfolioUrls).toEqual([UNCHECKED, VIDEO]);
});

for (const [device, size] of [["telefono", PHONE], ["computer", COMPUTER]] as const) {
  test(`babysitter: nel suo profilo vede quali foto sono ancora "In controllo" (${device})`, async ({ browser }, testInfo) => {
    const pro = await createProfessional(prisma, `Giulia Controllo ${device}`, "babysitter");
    // Una foto che il controllo non riesce a guardare resta "In controllo" (fuori da Cloudinary non si scarica).
    const shown = `${WEB_URL}/category-photos/antennista-480.webp`;
    const pending = `${WEB_URL}/category-photos/antennista-600.webp`;
    await prisma.professionalProfile.update({ where: { id: pro.id }, data: { portfolioUrls: [shown, pending], portfolioCheckedUrls: [shown] } });
    const page = await pageAsClient(browser, pro.userId, size);
    await page.goto("/dashboard/profilo#profilo-portfolio");
    const section = page.locator("#profilo-portfolio");
    await expect(section.getByText("In controllo", { exact: true })).toHaveCount(1);
    await expect(section.getByRole("status").filter({ hasText: 'Le foto "In controllo" i clienti le vedranno appena finisce il controllo automatico' })).toBeVisible();
    await section.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`portfolio-in-controllo-${device}.png`) });
    await page.context().close();
  });
}
