import { Inject, Injectable, Logger } from "@nestjs/common";
import type { Prisma, PrismaClient } from "@professionisti/database";
import { BANK_DISPUTE_OPEN_STATUSES, BANK_DISPUTE_REVIEW_STATUSES, JOB_CONTENT_RETENTION_MONTHS } from "@professionisti/shared";
import { CloudinaryService } from "../cloudinary/cloudinary.service";
import { ScheduledJob } from "../common/scheduled-job";
import { PRISMA } from "../prisma/prisma.module";

/** Richieste e lavori guardati a ogni giro: quelli rimasti si fanno la notte dopo. */
const BATCH = 200;

const OPEN_ISSUE = ["CHAT", "OPEN"] as const;
const OPEN_DISPUTE: string[] = [...BANK_DISPUTE_OPEN_STATUSES, ...BANK_DISPUTE_REVIEW_STATUSES];

/**
 * Chat, foto e video dei lavori vecchi (Privacy punto 5, domanda A40;
 * docs/changelog/2026-12-23-scadenze-chat-foto.md): prima restavano per
 * sempre. JOB_CONTENT_RETENTION_MONTHS mesi dopo la fine del lavoro, o dopo
 * l'ultimo messaggio di una richiesta senza lavoro, si cancellano dal database
 * e da Cloudinary. Restano richiesta, preventivo, importi e recensione.
 *
 * Mai con una segnalazione, un reclamo o una contestazione in banca aperti.
 * L'età non si legge da `updatedAt`: la cambia anche la pulizia dei contatti.
 */
@Injectable()
export class JobContentRetentionService {
  private readonly logger = new Logger(JobContentRetentionService.name);

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly cloudinary: CloudinaryService,
  ) {}

  @ScheduledJob("45 5 * * *")
  async nightly(now: Date = new Date()): Promise<{ chats: number; jobs: number }> {
    const cutoff = new Date(now);
    cutoff.setUTCMonth(cutoff.getUTCMonth() - JOB_CONTENT_RETENTION_MONTHS);
    const chats = await this.clearOldChats(cutoff);
    const jobs = await this.clearOldJobPhotos(cutoff);
    if (chats || jobs) this.logger.log(`Chat e foto scadute: ${chats} richieste, ${jobs} lavori`);
    return { chats, jobs };
  }

  /** Messaggi, foto e video della chat, foto della richiesta. */
  private async clearOldChats(cutoff: Date): Promise<number> {
    const requests = await this.prisma.guidedRequest.findMany({
      where: {
        createdAt: { lt: cutoff },
        OR: [{ NOT: { photoUrls: { isEmpty: true } } }, { timelineEvents: { some: {} } }],
        timelineEvents: { none: { createdAt: { gte: cutoff } } },
        quotes: { none: { booking: { OR: stillNeeded(cutoff) } } },
      },
      select: {
        id: true,
        clientId: true,
        photoUrls: true,
        timelineEvents: { select: { id: true, mediaUrls: true, professionalProfile: { select: { userId: true } } } },
      },
      orderBy: { createdAt: "asc" },
      take: BATCH,
    });
    if (requests.length === 0) return 0;
    // Con un reclamo aperto la chat è la prova: si aspetta la decisione.
    const reported = await this.prisma.contentReport.findMany({
      where: { ...OPEN_REPORT, targetId: { in: requests.flatMap((r) => [r.id, ...r.timelineEvents.map((e) => e.id)]) } },
      select: { targetId: true },
    });
    const held = new Set(reported.map((r) => r.targetId));
    let cleared = 0;
    for (const request of requests) {
      if (held.has(request.id) || request.timelineEvents.some((event) => held.has(event.id))) continue;
      const urls = [...request.photoUrls, ...request.timelineEvents.flatMap((event) => event.mediaUrls)];
      const owners = [request.clientId, ...request.timelineEvents.map((event) => event.professionalProfile.userId)];
      if (!(await this.deleteFiles(owners, urls))) continue;
      await this.prisma.$transaction([
        this.prisma.conversationEvent.deleteMany({ where: { guidedRequestId: request.id } }),
        this.prisma.guidedRequest.update({ where: { id: request.id }, data: { photoUrls: [] } }),
      ]);
      cleared += 1;
    }
    return cleared;
  }

  /** Foto del lavoro finito, delle voci aggiunte, dei giorni e delle segnalazioni chiuse. */
  private async clearOldJobPhotos(cutoff: Date): Promise<number> {
    const bookings = await this.prisma.booking.findMany({
      where: {
        AND: noLongerNeeded(cutoff),
        OR: [
          { NOT: { professionalCompletionPhotoUrls: { isEmpty: true } } },
          { NOT: { clientCompletionPhotoUrls: { isEmpty: true } } },
          { extraItems: { some: { NOT: { photoUrls: { isEmpty: true } } } } },
          { dayLogs: { some: { NOT: { photoUrls: { isEmpty: true } } } } },
          { issue: { OR: [{ NOT: { photoUrls: { isEmpty: true } } }, { NOT: { clientInfoPhotoUrls: { isEmpty: true } } }] } },
        ],
      },
      select: {
        id: true,
        clientId: true,
        professionalProfile: { select: { userId: true } },
        professionalCompletionPhotoUrls: true,
        clientCompletionPhotoUrls: true,
        extraItems: { select: { photoUrls: true } },
        dayLogs: { select: { photoUrls: true } },
        issue: { select: { photoUrls: true, clientInfoPhotoUrls: true } },
      },
      orderBy: { scheduledAt: "asc" },
      take: BATCH,
    });
    let cleared = 0;
    for (const booking of bookings) {
      const urls = [
        ...booking.professionalCompletionPhotoUrls,
        ...booking.clientCompletionPhotoUrls,
        ...booking.extraItems.flatMap((item) => item.photoUrls),
        ...booking.dayLogs.flatMap((log) => log.photoUrls),
        ...(booking.issue ? [...booking.issue.photoUrls, ...booking.issue.clientInfoPhotoUrls] : []),
      ];
      if (!(await this.deleteFiles([booking.clientId, booking.professionalProfile.userId], urls))) continue;
      await this.prisma.$transaction([
        this.prisma.booking.update({ where: { id: booking.id }, data: { professionalCompletionPhotoUrls: [], clientCompletionPhotoUrls: [] } }),
        this.prisma.bookingExtraItem.updateMany({ where: { bookingId: booking.id }, data: { photoUrls: [] } }),
        this.prisma.bookingDayLog.updateMany({ where: { bookingId: booking.id }, data: { photoUrls: [] } }),
        this.prisma.jobIssue.updateMany({ where: { bookingId: booking.id }, data: { photoUrls: [], clientInfoPhotoUrls: [] } }),
      ]);
      cleared += 1;
    }
    return cleared;
  }

  /**
   * `false` se Cloudinary non ha risposto: gli indirizzi restano nel database e
   * si riprova la notte dopo, altrimenti il file resterebbe per sempre senza
   * che nessuno lo sappia.
   */
  private async deleteFiles(ownerIds: readonly string[], urls: readonly string[]): Promise<boolean> {
    if (urls.length === 0) return true;
    for (const ownerId of new Set(ownerIds)) {
      const expected = this.cloudinary.countOwnMedia(ownerId, urls);
      if (expected > 0 && (await this.cloudinary.deleteOwnMedia(ownerId, urls)) < expected) return false;
    }
    return true;
  }
}

/** Reclamo ancora da decidere, o con un ricorso senza risposta. */
export const OPEN_REPORT = {
  OR: [{ status: "OPEN" }, { appealedAt: { not: null }, appealRejectedAt: null, revertedAt: null }],
} satisfies Prisma.ContentReportWhereInput;

/** Lavoro finito da poco, oppure con una segnalazione o una contestazione in banca aperta. */
function stillNeeded(cutoff: Date): Prisma.BookingWhereInput[] {
  return [
    { scheduledAt: { gte: cutoff } },
    { scheduledEndAt: { gte: cutoff } },
    { issue: { status: { in: [...OPEN_ISSUE] } } },
    { jobPayment: { stripeDisputeStatus: { in: OPEN_DISPUTE } } },
  ];
}

/**
 * Il contrario di `stillNeeded`, scritto per esteso: con `NOT` una colonna
 * vuota (nessuna ora di fine, nessuna contestazione) vale "non si sa" e il
 * lavoro non verrebbe mai preso.
 */
function noLongerNeeded(cutoff: Date): Prisma.BookingWhereInput[] {
  return [
    { scheduledAt: { lt: cutoff } },
    { OR: [{ scheduledEndAt: null }, { scheduledEndAt: { lt: cutoff } }] },
    { OR: [{ issue: null }, { issue: { status: { notIn: [...OPEN_ISSUE] } } }] },
    { OR: [{ jobPayment: null }, { jobPayment: { stripeDisputeStatus: null } }, { jobPayment: { stripeDisputeStatus: { notIn: OPEN_DISPUTE } } }] },
  ];
}
