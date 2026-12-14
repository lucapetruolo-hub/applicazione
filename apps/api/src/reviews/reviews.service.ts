import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { Prisma, PrismaClient } from "@professionisti/database";
import { clientCanReview, clientCanUpdateReview, type ReviewInput, type ReviewUpdateInput } from "@professionisti/shared";
import { PRISMA } from "../prisma/prisma.module";
import { publicVisibilityWhere } from "../professional-fiscal/public-visibility";
import { ProfessionalMetricsService } from "../professional-metrics/professional-metrics.service";
import { NotificationsService } from "../notifications/notifications.service";
import { publicClientName } from "../common/client-name.util";
import { loadReviewHoldReasons } from "./review-hold";
import { notifyReviewHeldAdmins } from "./review-hold-notices.service";
import { ReviewPhotoCheckService } from "./review-photo-check";

// Le recensioni del cliente sono pubbliche subito: il professionista non
// recensisce più il cliente e il "doppio cieco" non esiste più
// (docs/CHANGELOG.md §215).

// Stelle minime di una recensione mostrata in home e nelle pagine città
// (getRecentPublic): la sezione si chiama "Cosa dicono i clienti soddisfatti",
// e una recensione da 3 stelle non è di un cliente soddisfatto
// (docs/changelog/2026-12-02-casi-ia-un-anno.md, decisione di Luca; prima 3, §232).
export const HOME_MIN_RATING = 4;
// Recensioni da cui scegliere le 6 della home: a parità di stelle prima
// quelle con le foto del cliente (docs/changelog/2026-11-19-foto-recensioni-in-home.md).
const HOME_POOL = 20;
const HOME_LIMIT = 6;

/** Può andare in home: le foto si controllano solo per queste. */
function homeEligible(rating: number, comment: string | null | undefined): boolean {
  return rating >= HOME_MIN_RATING && !!comment?.trim();
}

@Injectable()
export class ReviewsService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly professionalMetricsService: ProfessionalMetricsService,
    private readonly notificationsService: NotificationsService,
    private readonly reviewPhotoCheck: ReviewPhotoCheckService,
  ) {}

  /**
   * Recensioni scritte dal cliente ai professionisti, per la scheda
   * /le-mie-recensioni (docs/CHANGELOG.md §180). `hidden` dice se un admin
   * le ha nascoste.
   */
  async listMine(clientId: string) {
    const reviews = await this.prisma.review.findMany({
      where: { booking: { clientId } },
      include: {
        booking: {
          select: {
            professionalProfile: { select: { id: true, businessName: true, deletedAt: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });
    return reviews.map((review) => ({
      id: review.id,
      rating: review.rating,
      comment: review.comment,
      mediaUrls: review.photoUrls,
      createdAt: review.createdAt.toISOString(),
      // In controllo (collaudo P-01) non è "nascosta da un admin".
      hidden: review.hiddenAt !== null && review.heldAt === null,
      held: review.heldAt !== null,
      professionalProfileId: review.booking.professionalProfile.deletedAt ? null : review.booking.professionalProfile.id,
      businessName: review.booking.professionalProfile.businessName,
      professionalReply: review.professionalReply,
      updatedAfterIssueAt: review.updatedAfterIssueAt?.toISOString() ?? null,
    }));
  }

  /**
   * Recensioni ricevute dal professionista, per la pagina "Recensioni" della
   * sua area (decisione di Luca del 30/10/2026): tutte, con quelle da
   * rispondere in evidenza; quelle nascoste da un admin restano visibili solo
   * a lui, segnate come nascoste.
   */
  async listReceived(professionalUserId: string) {
    const profile = await this.prisma.professionalProfile.findUnique({ where: { userId: professionalUserId }, select: { id: true } });
    if (!profile) throw new ForbiddenException("Solo i professionisti ricevono recensioni.");
    const reviews = await this.prisma.review.findMany({
      // Quelle in controllo il professionista le vede solo dopo la pubblicazione (collaudo P-01).
      where: { booking: { professionalProfileId: profile.id }, heldAt: null },
      include: {
        booking: {
          select: {
            client: { select: { name: true, surname: true } },
            quote: { select: { guidedRequestId: true, guidedRequest: { select: { category: { select: { label: true } } } } } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });
    return reviews.map((review) => ({
      id: review.id,
      rating: review.rating,
      comment: review.comment,
      photoUrls: review.photoUrls,
      createdAt: review.createdAt.toISOString(),
      clientName: publicClientName(review.booking.client) ?? "Cliente",
      jobLabel: review.booking.quote?.guidedRequest.category.label ?? null,
      guidedRequestId: review.booking.quote?.guidedRequestId ?? null,
      professionalReply: review.professionalReply,
      professionalRepliedAt: review.professionalRepliedAt?.toISOString() ?? null,
      updatedAfterIssueAt: review.updatedAfterIssueAt?.toISOString() ?? null,
      hidden: review.hiddenAt !== null,
    }));
  }

  /**
   * Ultime recensioni pubbliche della piattaforma (sezione riprova sociale
   * in home). Demo esclusi
   * (come le statistiche pubbliche, StatsService). Nessun dato inventato:
   * se non ce ne sono, la home non mostra proprio la sezione.
   * Solo da 4 stelle in su (HOME_MIN_RATING), con un testo e di
   * professionisti non in pausa (decisioni dell'utente, docs/CHANGELOG.md
   * §232 e docs/changelog/2026-12-02-casi-ia-un-anno.md): le altre restano sul
   * profilo. Il titolo della sezione lo dice ("clienti soddisfatti") e
   * accanto c'è la media di tutte le recensioni (linee guida AGCM n. 32067).
   */
  async getRecentPublic(limit = HOME_LIMIT, place?: { category: string; city: string }) {
    const profileWhere: Prisma.ProfessionalProfileWhereInput = {
      isDemo: false,
      deletedAt: null,
      suspendedAt: null,
      pausedAt: null,
      invitePendingAt: null,
      // In un AND: publicVisibilityWhere può portare un suo OR.
      AND: [
        publicVisibilityWhere(),
        place
          ? {
              city: { equals: place.city, mode: "insensitive" },
              OR: [{ category: { slug: place.category } }, { extraCategories: { some: { slug: place.category } } }],
            }
          : {},
      ],
    };
    // Mestiere e città: prima i professionisti (pochi, con gli indici su
    // mestiere e città), poi le loro recensioni. Partire dalle recensioni
    // più recenti di tutta Italia e scartare quelle di altre città costava
    // mezzo secondo di database a ogni pagina città
    // (docs/changelog/2026-12-14-mille-persone-insieme.md).
    const placeProfileIds = place
      ? (await this.prisma.professionalProfile.findMany({ where: profileWhere, select: { id: true } })).map((p) => p.id)
      : null;
    if (placeProfileIds && placeProfileIds.length === 0) return [];
    const reviews = await this.prisma.review.findMany({
      where: {
        hiddenAt: null,
        rating: { gte: HOME_MIN_RATING },
        comment: { not: null },
        NOT: { comment: "" },
        booking: placeProfileIds ? { professionalProfileId: { in: placeProfileIds } } : { professionalProfile: profileWhere },
      },
      include: {
        booking: {
          include: {
            professionalProfile: { include: { category: true } },
            client: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
      // In home se ne leggono di più per preferire quelle con le foto.
      take: place ? limit : HOME_POOL,
    });

    // Le foto non ancora guardate da Haiku si controllano dietro le quinte:
    // compaiono dalla visita dopo, mai prima del controllo.
    if (!place) this.reviewPhotoCheck.checkInBackground(reviews.filter((r) => r.homePhotosCheckedAt === null).map((r) => ({ id: r.id, hasPhotos: r.photoUrls.length > 0 })));
    const chosen = place
      ? reviews
      : [...reviews]
          .sort((a, b) => b.rating - a.rating || Number(b.homePhotoUrls.length > 0) - Number(a.homePhotoUrls.length > 0) || b.createdAt.getTime() - a.createdAt.getTime())
          .slice(0, limit);

    return chosen.map((review) => ({
      id: review.id,
      rating: review.rating,
      comment: review.comment,
      createdAt: review.createdAt.toISOString(),
      // Solo le foto controllate da Haiku, mai i video (review-photo-check.ts).
      photoUrls: review.homePhotoUrls,
      // Nome di chi ha scritto la recensione (richiesta esplicita
      // dell'utente: "il nome da chi è stata fatta la recensione a mò di
      // firma in basso a destra") — stesso pattern `[name, surname].
      // filter(Boolean).join(" ")` già in uso ovunque nel progetto,
      // fallback "Cliente" sia per un nome mai compilato sia per un
      // account eliminato (name/surname già azzerati dal soft-delete,
      // CLAUDE.md §16 — nessuna logica di privacy aggiuntiva necessaria
      // qui, il fallback neutro copre già entrambi i casi).
      // Pagina pubblica: solo nome e iniziale del cognome (§216).
      clientName: publicClientName(review.booking.client) ?? "Cliente",
      professional: {
        // Richiesta esplicita dell'utente: le card devono essere cliccabili
        // verso la recensione in questione sul profilo pubblico — serve
        // l'id del professionista per costruire il link, mancava del tutto.
        id: review.booking.professionalProfile.id,
        businessName: review.booking.professionalProfile.businessName,
        categoryLabel: review.booking.professionalProfile.category.label,
        // Slug categoria (non solo l'etichetta) per il fallback visivo lato
        // home quando il professionista non ha un'immagine profilo —
        // richiesta esplicita dell'utente: "fai comparire anche la foto
        // del professionista... grande quanto tutto il riquadro".
        categorySlug: review.booking.professionalProfile.category.slug,
        city: review.booking.professionalProfile.city,
        imageUrl: review.booking.professionalProfile.imageUrl,
      },
    }));
  }

  async create(clientId: string, input: ReviewInput) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: input.bookingId },
      include: {
        review: true,
        issue: { select: { status: true } },
        professionalProfile: { select: { userId: true } },
        quote: { select: { guidedRequestId: true } },
      },
    });
    if (!booking) {
      throw new NotFoundException("Lavoro non trovato.");
    }
    if (booking.clientId !== clientId) {
      throw new ForbiddenException("Questo lavoro non è tuo.");
    }
    // Recensione solo da prenotazione confermata/completata (CLAUDE.md §8),
    // dopo la conferma del cliente ("servono i completed da entrambi"),
    // oppure dopo la decisione dell'admin su una segnalazione del cliente
    // (docs/CHANGELOG.md §164). Mai mentre la segnalazione è in esame.
    if (booking.review) {
      throw new ConflictException("Hai già recensito questo lavoro.");
    }
    // Lavoro ricorrente: una recensione per tutta la serie, non una a visita
    // (docs/changelog/2026-11-09-lavori-ricorrenti.md).
    if (booking.recurringJobId && (await this.prisma.review.count({ where: { booking: { recurringJobId: booking.recurringJobId } } })) > 0) {
      throw new ConflictException("Hai già recensito questo lavoro ricorrente: puoi aggiornare la recensione che hai lasciato.");
    }
    const allowed = clientCanReview({
      status: booking.status,
      clientConfirmedCompletedAt: booking.clientConfirmedCompletedAt,
      hasReview: false,
      issueStatus: booking.issue?.status ?? null,
    });
    if (!allowed) {
      if (booking.issue?.status === "OPEN" || booking.issue?.status === "CHAT") {
        throw new ForbiddenException("Potrai recensire quando la tua segnalazione sarà chiusa.");
      }
      if (!booking.clientConfirmedCompletedAt) throw new ForbiddenException("Conferma prima che il lavoro è terminato dal tuo lato.");
      throw new ForbiddenException("Puoi recensire solo un lavoro terminato.");
    }

    // Con un segnale di recensione finta resta in controllo, nascosta, finché
    // un admin non decide (collaudo P-01).
    const now = new Date();
    const heldReasons = await loadReviewHoldReasons(this.prisma, booking.id, now);
    const held = heldReasons.length > 0;
    const review = await this.prisma.review.create({
      data: {
        bookingId: input.bookingId,
        rating: input.rating,
        comment: input.comment,
        photoUrls: input.photoUrls,
        // "Lavori fatti": l'ok vale solo se ci sono foto di fine lavoro del professionista.
        ...(input.showcase && booking.professionalCompletionPhotoUrls.length > 0 ? { showcaseConsentAt: now } : {}),
        ...(held ? { hiddenAt: now, heldAt: now, heldReasons } : {}),
      },
    });
    if (held) {
      // Prima lo sapeva solo la coda "Da fare": ora gli admin ricevono l'avviso
      // (docs/changelog/2026-11-20-recensioni-in-controllo-avvisi.md).
      await notifyReviewHeldAdmins(this.prisma, this.notificationsService, { reviewId: review.id, clientId: booking.clientId });
      return { id: review.id, held: true };
    }
    if (homeEligible(input.rating, input.comment)) this.reviewPhotoCheck.checkInBackground([{ id: review.id, hasPhotos: input.photoUrls.length > 0 }]);

    await this.afterPublished(booking.professionalProfileId, input.rating, {
      userId: booking.professionalProfile.userId,
      bookingId: booking.id,
      reviewId: review.id,
      guidedRequestId: booking.quote?.guidedRequestId ?? null,
      professionalCompleted: booking.status === "COMPLETED",
    });
    return { id: review.id, held: false };
  }

  /** Media dei voti e avviso al professionista quando la recensione diventa pubblica. */
  private async afterPublished(
    professionalProfileId: string,
    rating: number,
    notice: { userId: string; bookingId: string; reviewId: string; guidedRequestId: string | null; professionalCompleted: boolean },
  ) {
    // Metriche di affidabilità (CLAUDE.md §15, evento 5).
    await this.professionalMetricsService.recordReview(professionalProfileId, rating);
    // Avviso al professionista (docs/CHANGELOG.md §185): la recensione è già
    // pubblica sul suo profilo.
    await this.notificationsService.notify(notice.userId, "NEW_REVIEW", {
      bookingId: notice.bookingId,
      reviewId: notice.reviewId,
      // Le stelle nel testo dell'avviso (collaudo F-16).
      rating,
      guidedRequestId: notice.guidedRequestId,
      // Il cliente può recensire prima che il professionista segni il lavoro
      // come terminato (§189): l'email gli ricorda di farlo.
      professionalCompleted: notice.professionalCompleted,
    });
  }

  /**
   * Il cliente toglie (o rimette) le foto del lavoro da "Lavori fatti" sul
   * profilo del professionista (docs/changelog/2026-11-08-lavori-fatti.md):
   * un consenso si ritira quando si vuole, con lo stesso tocco.
   */
  async setShowcase(clientId: string, reviewId: string, showcase: boolean): Promise<{ showcase: boolean }> {
    const review = await this.prisma.review.findUnique({
      where: { id: reviewId },
      select: { booking: { select: { clientId: true, professionalCompletionPhotoUrls: true } } },
    });
    if (!review) throw new NotFoundException("Recensione non trovata.");
    if (review.booking.clientId !== clientId) throw new ForbiddenException("Questa recensione non è tua.");
    if (showcase && review.booking.professionalCompletionPhotoUrls.length === 0) throw new BadRequestException("Il professionista non ha foto di questo lavoro.");
    await this.prisma.review.update({ where: { id: reviewId }, data: { showcaseConsentAt: showcase ? new Date() : null } });
    return { showcase };
  }

  /**
   * Aggiornamento della recensione, una volta sola, dopo una segnalazione a
   * lavoro chiuso finita senza accordo (decisione di Luca del 30/10/2026):
   * l'unico modo per far sapere agli altri di un difetto scoperto dopo.
   */
  async update(clientId: string, reviewId: string, input: ReviewUpdateInput) {
    const review = await this.prisma.review.findUnique({
      where: { id: reviewId },
      include: {
        booking: {
          select: {
            id: true,
            clientId: true,
            professionalProfileId: true,
            professionalProfile: { select: { userId: true } },
            quote: { select: { guidedRequestId: true } },
            issue: { select: { late: true, status: true } },
          },
        },
      },
    });
    if (!review) throw new NotFoundException("Recensione non trovata.");
    if (review.booking.clientId !== clientId) throw new ForbiddenException("Questa recensione non è tua.");
    if (!clientCanUpdateReview({ hasReview: true, reviewUpdatedAt: review.updatedAfterIssueAt, issue: review.booking.issue, correctionRequestedAt: review.correctionRequestedAt })) {
      throw new BadRequestException("La recensione si può aggiornare una volta sola, dopo una segnalazione a lavoro chiuso senza accordo.");
    }
    // Una sola volta anche con due tocchi insieme. Dopo "Chiedi all'autore di
    // correggere" (docs/changelog/2026-11-13-admin-ia-propone.md) la correzione
    // chiesta toglie la richiesta, e non consuma l'aggiornamento dopo un problema.
    // Foto cambiate: in home tornano solo dopo un nuovo controllo.
    const content = { rating: input.rating, comment: input.comment ?? null, photoUrls: input.photoUrls, homePhotoUrls: [], homePhotosCheckedAt: null };
    const updated = review.correctionRequestedAt
      ? await this.prisma.review.updateMany({ where: { id: reviewId, correctionRequestedAt: { not: null } }, data: { ...content, correctionRequestedAt: null } })
      : await this.prisma.review.updateMany({ where: { id: reviewId, updatedAfterIssueAt: null }, data: { ...content, updatedAfterIssueAt: new Date() } });
    if (updated.count === 0) throw new ConflictException("Hai già aggiornato questa recensione.");
    await this.professionalMetricsService.recomputeReviews(review.booking.professionalProfileId);
    if (review.heldAt === null && homeEligible(input.rating, input.comment)) this.reviewPhotoCheck.checkInBackground([{ id: reviewId, hasPhotos: input.photoUrls.length > 0 }]);
    await this.notificationsService.notify(review.booking.professionalProfile.userId, "NEW_REVIEW", {
      bookingId: review.booking.id,
      guidedRequestId: review.booking.quote?.guidedRequestId ?? null,
      updated: true,
      reviewId,
      professionalProfileId: review.booking.professionalProfileId,
    });
    return { id: reviewId };
  }

  /** Risposta pubblica del professionista alla recensione di un suo lavoro, modificabile (decisione di Luca del 30/10/2026). */
  async reply(professionalUserId: string, reviewId: string, reply: string) {
    const review = await this.prisma.review.findUnique({
      where: { id: reviewId },
      select: {
        id: true,
        professionalReply: true,
        booking: { select: { id: true, clientId: true, professionalProfileId: true, professionalProfile: { select: { userId: true } }, quote: { select: { guidedRequestId: true } } } },
      },
    });
    if (!review) throw new NotFoundException("Recensione non trovata.");
    if (review.booking.professionalProfile.userId !== professionalUserId) throw new ForbiddenException("Puoi rispondere solo alle recensioni dei tuoi lavori.");
    await this.prisma.review.update({ where: { id: reviewId }, data: { professionalReply: reply.trim(), professionalRepliedAt: new Date() } });
    // Avviso al cliente solo alla prima risposta: una correzione non lo disturba di nuovo.
    if (!review.professionalReply) {
      await this.notificationsService.notify(review.booking.clientId, "REVIEW_REPLIED", {
        bookingId: review.booking.id,
        guidedRequestId: review.booking.quote?.guidedRequestId ?? null,
        professionalProfileId: review.booking.professionalProfileId,
        reviewId,
      });
    }
    return { id: reviewId };
  }
}
