import { Inject, Injectable, Logger, Optional } from "@nestjs/common";
import type { PrismaClient } from "@professionisti/database";
import { isCareCategory } from "@professionisti/shared";
import { PRISMA } from "../prisma/prisma.module";
import { CloudinaryService } from "../cloudinary/cloudinary.service";
import { fetchCloudinaryPhoto } from "../common/cloudinary-photo";
import { NotificationsService } from "../notifications/notifications.service";
import { photoMediaType } from "../problem-match/problem-match.service";
import { CARE_PORTFOLIO_CHECK_INSTRUCTIONS, CoverImageCheckService, type CoverCheckVerdict } from "./cover-image-check";

/**
 * Il Portfolio sul profilo pubblico: per chi fa Babysitter o Dogsitter solo le
 * foto già guardate dall'IA; per gli altri tutte. `pending`: ce ne sono da guardare.
 */
export function publicPortfolio(
  categorySlugs: readonly string[],
  portfolioUrls: readonly string[],
  checkedUrls: readonly string[],
): { urls: string[]; pending: boolean } {
  if (!categorySlugs.some(isCareCategory)) return { urls: [...portfolioUrls], pending: false };
  const urls = portfolioUrls.filter((url) => checkedUrls.includes(url));
  return { urls, pending: urls.length < portfolioUrls.length };
}

/** Per il professionista: le foto che i clienti non vedono ancora perché il controllo non è finito. */
export function pendingPortfolioUrls(categorySlugs: readonly string[], portfolioUrls: readonly string[], checkedUrls: readonly string[]): string[] {
  const shown = publicPortfolio(categorySlugs, portfolioUrls, checkedUrls).urls;
  return portfolioUrls.filter((url) => !shown.includes(url));
}

/** Un video nei Lavori fatti di cura non si può guardare: si toglie. */
export function isPortfolioVideo(url: string): boolean {
  const clean = (url.split("?")[0] ?? "").toLowerCase();
  return clean.includes("/video/upload/") || [".mp4", ".mov", ".webm", ".m4v", ".3gp"].some((ext) => clean.endsWith(ext));
}

/**
 * Cosa fare dei Lavori fatti di cura dopo il controllo: quelle buone si
 * segnano come guardate, quelle con bambini (o video) si tolgono, quelle che
 * non si sono potute guardare restano nascoste e si riprova più tardi.
 */
export function carePortfolioOutcome(
  portfolioUrls: readonly string[],
  checkedUrls: readonly string[],
  verdicts: ReadonlyMap<string, CoverCheckVerdict | "video">,
): { portfolioUrls: string[]; checkedUrls: string[]; removed: string[] } {
  const removed = portfolioUrls.filter((url) => {
    const verdict = verdicts.get(url);
    return verdict === "video" || verdict === "non-adatta" || verdict === "contatti";
  });
  const kept = portfolioUrls.filter((url) => !removed.includes(url));
  const checked = kept.filter((url) => checkedUrls.includes(url) || verdicts.get(url) === "ok");
  return { portfolioUrls: kept, checkedUrls: checked, removed };
}

/**
 * Lavori fatti di Babysitter e Dogsitter (Luca 17/12/2026,
 * docs/changelog/2026-12-17-mestieri-di-cura-migliorie.md): sul profilo
 * pubblico solo le foto già guardate dall'IA. Quelle caricate prima di
 * scegliere il mestiere si guardano adesso; con bambini si tolgono e il
 * professionista riceve un'email con il motivo (DSA art. 17: decisione
 * automatica, si può chiedere a una persona di rivederla).
 */
@Injectable()
export class CarePortfolioCheckService {
  private readonly logger = new Logger(CarePortfolioCheckService.name);
  private readonly inFlight = new Set<string>();

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly coverCheck: CoverImageCheckService,
    @Optional() private readonly notificationsService?: NotificationsService,
    @Optional() private readonly cloudinaryService?: CloudinaryService,
  ) {}

  /** Sostituibile nelle prove. */
  download: (url: string) => Promise<Buffer | null> = (url) => fetchCloudinaryPhoto(url, (message) => this.logger.warn(`Foto dei Lavori fatti non scaricata: ${message}`));

  /** Senza far aspettare chi salva il profilo o apre la pagina. */
  checkInBackground(professionalProfileId: string): void {
    if (this.inFlight.has(professionalProfileId)) return;
    this.inFlight.add(professionalProfileId);
    void this.check(professionalProfileId)
      .catch((error: unknown) => this.logger.warn(`Controllo dei Lavori fatti non riuscito: ${error instanceof Error ? error.message : String(error)}`))
      .finally(() => this.inFlight.delete(professionalProfileId));
  }

  /** Foto appena caricata e già guardata dall'IA: si segna, così non si guarda due volte. */
  async markChecked(userId: string, url: string): Promise<void> {
    const profile = await this.prisma.professionalProfile.findUnique({ where: { userId }, select: { id: true, portfolioCheckedUrls: true } });
    if (!profile || profile.portfolioCheckedUrls.includes(url)) return;
    await this.prisma.professionalProfile.update({ where: { id: profile.id }, data: { portfolioCheckedUrls: { push: url } } });
  }

  async check(professionalProfileId: string): Promise<{ removed: string[] } | null> {
    const profile = await this.prisma.professionalProfile.findUnique({
      where: { id: professionalProfileId },
      select: { userId: true, portfolioUrls: true, portfolioCheckedUrls: true },
    });
    if (!profile) return null;
    const toCheck = profile.portfolioUrls.filter((url) => !profile.portfolioCheckedUrls.includes(url));
    if (toCheck.length === 0) return { removed: [] };
    const verdicts = new Map<string, CoverCheckVerdict | "video">();
    for (const url of toCheck) {
      if (isPortfolioVideo(url)) {
        verdicts.set(url, "video");
        continue;
      }
      const image = await this.download(url);
      const mediaType = image ? photoMediaType(image) : null;
      verdicts.set(url, image && mediaType ? await this.coverCheck.check(image, mediaType, CARE_PORTFOLIO_CHECK_INSTRUCTIONS) : "non-controllata");
    }
    const outcome = carePortfolioOutcome(profile.portfolioUrls, profile.portfolioCheckedUrls, verdicts);
    // Solo se nel frattempo la galleria non è cambiata: altrimenti si rifà al prossimo giro.
    const saved = await this.prisma.professionalProfile.updateMany({
      where: { id: professionalProfileId, portfolioUrls: { equals: profile.portfolioUrls } },
      data: { portfolioUrls: outcome.portfolioUrls, portfolioCheckedUrls: outcome.checkedUrls },
    });
    if (saved.count === 0) return null;
    if (outcome.removed.length > 0) {
      // Tolte dal profilo e anche dall'archivio delle foto: nessuna copia resta in giro.
      await this.cloudinaryService?.deleteOwnMedia(profile.userId, outcome.removed).catch(() => 0);
      await this.notificationsService?.notify(profile.userId, "PORTFOLIO_PHOTOS_REMOVED", { count: outcome.removed.length });
    }
    return { removed: outcome.removed };
  }
}
