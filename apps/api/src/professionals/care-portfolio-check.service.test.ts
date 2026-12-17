import { describe, expect, it, vi } from "vitest";
import { CarePortfolioCheckService, carePortfolioOutcome, isPortfolioVideo, pendingPortfolioUrls, publicPortfolio } from "./care-portfolio-check.service";
import { CARE_PORTFOLIO_CHECK_INSTRUCTIONS } from "./cover-image-check";

/**
 * Portfolio di Babysitter e Dogsitter: in pubblico solo le foto guardate,
 * quelle con bambini si tolgono con l'avviso
 * (docs/changelog/2026-12-17-mestieri-di-cura-migliorie.md).
 */
const A = "https://res.cloudinary.com/x/image/upload/v1/professionisti-portfolio/u-1/a.jpg";
const B = "https://res.cloudinary.com/x/image/upload/v1/professionisti-portfolio/u-1/b.jpg";
const C = "https://res.cloudinary.com/x/image/upload/v1/professionisti-portfolio/u-1/c.jpg";
const VIDEO = "https://res.cloudinary.com/x/video/upload/v1/professionisti-portfolio/u-1/d.mp4";
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);

function build(profile: { portfolioUrls: string[]; portfolioCheckedUrls: string[] } | null, saved = 1) {
  const prisma = {
    professionalProfile: {
      findUnique: vi.fn().mockResolvedValue(profile ? { userId: "u-1", ...profile } : null),
      updateMany: vi.fn().mockResolvedValue({ count: saved }),
      update: vi.fn().mockResolvedValue({}),
    },
  };
  const coverCheck = { check: vi.fn() };
  const notifications = { notify: vi.fn().mockResolvedValue(undefined) };
  const cloudinary = { deleteOwnMedia: vi.fn().mockResolvedValue(1) };
  const service = new CarePortfolioCheckService(prisma as never, coverCheck as never, notifications as never, cloudinary as never);
  service.download = vi.fn().mockResolvedValue(JPEG);
  return { service, prisma, coverCheck, notifications, cloudinary };
}

describe("isPortfolioVideo", () => {
  it("riconosce i video di Cloudinary e per estensione", () => {
    expect(isPortfolioVideo(VIDEO)).toBe(true);
    expect(isPortfolioVideo("https://x.test/a.MOV?x=1")).toBe(true);
    expect(isPortfolioVideo(A)).toBe(false);
  });
});

describe("publicPortfolio", () => {
  it("babysitter e dogsitter: solo le foto guardate, anche come secondo mestiere", () => {
    expect(publicPortfolio(["babysitter"], [A, B], [A])).toEqual({ urls: [A], pending: true });
    expect(publicPortfolio(["idraulico", "dogsitter"], [A, B], [A, B])).toEqual({ urls: [A, B], pending: false });
  });

  it("gli altri mestieri mostrano tutto, come prima", () => {
    expect(publicPortfolio(["idraulico"], [A, VIDEO], [])).toEqual({ urls: [A, VIDEO], pending: false });
  });
});

describe("pendingPortfolioUrls", () => {
  it("dice al professionista quali foto i clienti non vedono ancora", () => {
    expect(pendingPortfolioUrls(["dogsitter"], [A, B, C], [B])).toEqual([A, C]);
    expect(pendingPortfolioUrls(["idraulico"], [A, B], [])).toEqual([]);
  });
});

describe("carePortfolioOutcome", () => {
  it("tiene le buone, toglie bambini, contatti e video, lascia nascoste quelle non guardate", () => {
    const verdicts = new Map([
      [B, "non-adatta" as const],
      [C, "non-controllata" as const],
      [VIDEO, "video" as const],
    ]);
    expect(carePortfolioOutcome([A, B, C, VIDEO], [A], verdicts)).toEqual({ portfolioUrls: [A, C], checkedUrls: [A], removed: [B, VIDEO] });
  });

  it("dimentica le foto guardate che non sono più nel Portfolio", () => {
    expect(carePortfolioOutcome([A], [A, B], new Map())).toEqual({ portfolioUrls: [A], checkedUrls: [A], removed: [] });
  });
});

describe("CarePortfolioCheckService.check", () => {
  it("guarda solo le foto nuove, toglie quelle con bambini, le cancella e avvisa con il numero", async () => {
    const { service, prisma, coverCheck, notifications, cloudinary } = build({ portfolioUrls: [A, B, C, VIDEO], portfolioCheckedUrls: [A] });
    coverCheck.check.mockResolvedValueOnce("non-adatta").mockResolvedValueOnce("ok");
    await expect(service.check("p-1")).resolves.toEqual({ removed: [B, VIDEO] });
    expect(coverCheck.check).toHaveBeenCalledTimes(2);
    expect(coverCheck.check).toHaveBeenCalledWith(JPEG, "image/jpeg", CARE_PORTFOLIO_CHECK_INSTRUCTIONS);
    expect(prisma.professionalProfile.updateMany).toHaveBeenCalledWith({
      where: { id: "p-1", portfolioUrls: { equals: [A, B, C, VIDEO] } },
      data: { portfolioUrls: [A, C], portfolioCheckedUrls: [A, C] },
    });
    expect(cloudinary.deleteOwnMedia).toHaveBeenCalledWith("u-1", [B, VIDEO]);
    expect(notifications.notify).toHaveBeenCalledWith("u-1", "PORTFOLIO_PHOTOS_REMOVED", { count: 2 });
  });

  it("tutto a posto: segna le foto come guardate, nessun avviso", async () => {
    const { service, prisma, coverCheck, notifications } = build({ portfolioUrls: [A, B], portfolioCheckedUrls: [] });
    coverCheck.check.mockResolvedValue("ok");
    await expect(service.check("p-1")).resolves.toEqual({ removed: [] });
    expect(prisma.professionalProfile.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { portfolioUrls: [A, B], portfolioCheckedUrls: [A, B] } }));
    expect(notifications.notify).not.toHaveBeenCalled();
  });

  it("una foto che non si scarica resta nascosta, non si toglie", async () => {
    const { service, prisma, coverCheck, notifications } = build({ portfolioUrls: [A], portfolioCheckedUrls: [] });
    service.download = vi.fn().mockResolvedValue(null);
    await expect(service.check("p-1")).resolves.toEqual({ removed: [] });
    expect(coverCheck.check).not.toHaveBeenCalled();
    expect(prisma.professionalProfile.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { portfolioUrls: [A], portfolioCheckedUrls: [] } }));
    expect(notifications.notify).not.toHaveBeenCalled();
  });

  it("se nel frattempo il Portfolio è cambiato non tocca niente e non avvisa", async () => {
    const { service, coverCheck, notifications, cloudinary } = build({ portfolioUrls: [A], portfolioCheckedUrls: [] }, 0);
    coverCheck.check.mockResolvedValue("non-adatta");
    await expect(service.check("p-1")).resolves.toBeNull();
    expect(cloudinary.deleteOwnMedia).not.toHaveBeenCalled();
    expect(notifications.notify).not.toHaveBeenCalled();
  });

  it("niente da guardare: nessuna chiamata all'IA né al database", async () => {
    const { service, prisma, coverCheck } = build({ portfolioUrls: [A], portfolioCheckedUrls: [A] });
    await expect(service.check("p-1")).resolves.toEqual({ removed: [] });
    expect(coverCheck.check).not.toHaveBeenCalled();
    expect(prisma.professionalProfile.updateMany).not.toHaveBeenCalled();
  });
});

describe("CarePortfolioCheckService.markChecked", () => {
  it("segna la foto appena caricata e guardata, una volta sola", async () => {
    const { service, prisma } = build(null);
    prisma.professionalProfile.findUnique.mockResolvedValueOnce({ id: "p-1", portfolioCheckedUrls: [] }).mockResolvedValueOnce({ id: "p-1", portfolioCheckedUrls: [A] });
    await service.markChecked("u-1", A);
    await service.markChecked("u-1", A);
    expect(prisma.professionalProfile.update).toHaveBeenCalledTimes(1);
    expect(prisma.professionalProfile.update).toHaveBeenCalledWith({ where: { id: "p-1" }, data: { portfolioCheckedUrls: { push: A } } });
  });
});
