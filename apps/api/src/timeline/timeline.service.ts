import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { ConversationEvent as ConversationEventRow, PrismaClient } from "@professionisti/database";
import {
  adminCan,
  CHAT_AWAITING_DAYS,
  chatContactBlockedMessage,
  chatTurnOfClient,
  chatTurnOfProfessional,
  ownClientRequest,
  chatContactKind,
  personalizeEventMessage,
  type ChatAwaitingReply,
  type ClientChatToDo,
  type ChatThreadSummary,
  type ConversationEvent,
  type RealtimeEvent,
} from "@professionisti/shared";
import { PRISMA } from "../prisma/prisma.module";
import { requestThumbnailUrl } from "./request-thumbnail";
import { NotificationsService } from "../notifications/notifications.service";
import { RealtimeService } from "../realtime/realtime.service";
import { clientNameForProfessional } from "../common/client-name.util";
import { JOB_LIMIT_REACHED_MESSAGE } from "../subscriptions/subscription-rules";
import { isAdminVerificationFresh } from "../admin/admin-two-factor";
import { WITHHELD_MEDIA_PREVIEW, canceledMediaWindowOf, isInWithheldWindow, type MediaWithheldWindow } from "./canceled-media";

export type TimelineActor = "CLIENT" | "PROFESSIONAL" | "SYSTEM";

@Injectable()
export class TimelineService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly notificationsService: NotificationsService,
    private readonly realtimeService: RealtimeService,
  ) {}

  /**
   * Punto unico di scrittura di un evento AUTOMATICO della cronologia —
   * richiamato esplicitamente da ogni service che compie l'azione (stessa
   * convenzione già in uso per NotificationsService.notify), mai un
   * trigger/middleware Prisma. `message` è testo già pronto per la UI
   * (include eventuali dettagli/note dell'evento), non un `type` da
   * tradurre lato client: a differenza delle notifiche, qui la
   * formulazione varia con i dati reali dell'evento (data proposta, nota
   * scritta, importo finale...). `mediaUrls` solo per gli aggiornamenti
   * scritti a mano (vedi addUpdate) e per le foto della segnalazione del
   * professionista (§197).
   *
   * Pubblica anche un push SSE "chat_message" a entrambe le parti del
   * thread (CTO — real-time): una conversazione già aperta vede comparire
   * l'evento subito, senza aspettare il poll di riserva.
   */
  async log(guidedRequestId: string, professionalProfileId: string, actor: TimelineActor, message: string, mediaUrls: string[] = []): Promise<void> {
    const row = await this.prisma.conversationEvent.create({ data: { guidedRequestId, professionalProfileId, actor, message, mediaUrls, automatic: true } });
    const participants = await this.resolveParticipantIds(guidedRequestId, professionalProfileId);
    if (participants) this.publishChatMessage(guidedRequestId, professionalProfileId, row, participants);
  }

  /**
   * Aggiornamento scritto a mano da cliente o professionista (richiesta
   * esplicita dell'utente), con foto/video facoltativi dell'avanzamento
   * lavori. L'attore è dedotto da chi chiama, mai passato dal client:
   * stessa verifica di accesso di listForUser sotto (cliente proprietario
   * della richiesta o professionista del thread indicato).
   */
  async addUpdate(
    userId: string,
    guidedRequestId: string,
    professionalProfileId: string,
    message: string,
    mediaUrls: string[],
  ): Promise<ConversationEvent> {
    const { actor, clientUserId, professionalUserId } = await this.resolveActorWithParticipants(
      userId,
      guidedRequestId,
      professionalProfileId,
    );
    // Richiesta eliminata dal cliente (docs/CHANGELOG.md §343): la chat resta
    // da leggere, ma nessuno dei due può più scrivere.
    const request = await this.prisma.guidedRequest.findUnique({ where: { id: guidedRequestId }, select: { deletedByClientAt: true, photoUrls: true } });
    if (request?.deletedByClientAt) {
      throw new ForbiddenException("Il cliente ha ritirato questa richiesta: non si possono più inviare messaggi.");
    }
    if (actor === "PROFESSIONAL") await this.assertCanReply(guidedRequestId, professionalProfileId);
    await this.assertNoContactsBeforeAcceptance(guidedRequestId, professionalProfileId, message);
    const event = await this.prisma.conversationEvent.create({
      data: { guidedRequestId, professionalProfileId, actor, message: message.trim(), mediaUrls },
    });
    // Richiesta esplicita dell'utente: un aggiornamento scritto a mano deve
    // avvisare l'altra parte (badge/toast, stesso meccanismo già in uso per
    // ogni altro evento del ciclo di vita, CLAUDE.md §13) — mai chi lo ha
    // appena scritto. Due tipi distinti (non uno solo) per rispettare la
    // stessa convenzione già in uso per ogni altro tipo di notifica: "ogni
    // tipo corrisponde sempre allo stesso ruolo destinatario", necessaria
    // per instradare correttamente il click sul toast (notificationSections.ts).
    const recipientUserId = actor === "CLIENT" ? professionalUserId : clientUserId;
    const notificationType = actor === "CLIENT" ? "TIMELINE_MESSAGE_FROM_CLIENT" : "TIMELINE_MESSAGE_FROM_PROFESSIONAL";
    // Foto del lavoro nel popup del nuovo messaggio
    // (docs/changelog/2026-11-03-foto-richiesta-nei-messaggi.md): la vedono già tutti e due.
    const requestPhotoUrl = requestThumbnailUrl(request?.photoUrls ?? []);
    await this.notificationsService.notify(recipientUserId, notificationType, {
      guidedRequestId,
      professionalProfileId,
      ...(requestPhotoUrl ? { requestPhotoUrl } : {}),
    });
    this.publishChatMessage(guidedRequestId, professionalProfileId, event, { clientUserId, professionalUserId });
    return this.serializeEvent(event);
  }

  /**
   * Contatti in chat solo dopo l'accettazione (decisione di Luca del
   * 02/11/2026, "Bloccare per tutti", docs/changelog/2026-11-02-admin-protezioni.md;
   * stesso principio di CLAUDE.md §5 punto 9): prima che il cliente accetti un
   * preventivo di questo professionista, un messaggio con telefono, email, link
   * o "WhatsApp" non parte, per tutti e due. Anche qui, non solo nel sito, così
   * non si aggira con l'app o con un altro programma.
   */
  /**
   * Stesso blocco per le note scritte fuori dalla chat (nota del preventivo e
   * nomi delle voci, rifiuto, data proposta, controproposta, rifiuto della
   * richiesta, annullamento): finiscono anch'esse nella conversazione e nelle
   * email (Security Review del 30/11, docs/changelog/2026-12-01-correzioni-security-review.md).
   */
  async assertNoContactsInNotes(guidedRequestId: string, professionalProfileId: string, notes: readonly (string | null | undefined)[]): Promise<void> {
    const withContact = notes.find((note) => note && chatContactKind(note));
    if (withContact) await this.assertNoContactsBeforeAcceptance(guidedRequestId, professionalProfileId, withContact);
  }

  async assertNoContactsBeforeAcceptance(guidedRequestId: string, professionalProfileId: string, message: string): Promise<void> {
    const kind = chatContactKind(message);
    if (!kind) return;
    // Un lavoro annullato non vale come impegno: i contatti si fermano di nuovo
    // finché non si riapre (Luca, 24/11/2026, docs/changelog/2026-11-24-annullato-senza-contatti.md).
    const bookings = await this.prisma.booking.findMany({ where: { professionalProfileId, guidedRequestId }, select: { status: true } });
    if (bookings.some((booking) => booking.status !== "CANCELED")) return;
    throw new BadRequestException(chatContactBlockedMessage(kind, bookings.length > 0));
  }

  /**
   * Lavori del periodo esauriti (decisione dell'utente, docs/CHANGELOG.md
   * §362): il professionista non può rispondere per primo a una richiesta.
   * Le conversazioni in cui ha già scritto o mandato un preventivo restano
   * aperte, così come i lavori già presi.
   */
  private async assertCanReply(guidedRequestId: string, professionalProfileId: string): Promise<void> {
    const profile = await this.prisma.professionalProfile.findUnique({ where: { id: professionalProfileId }, select: { jobLimitReachedAt: true } });
    if (!profile?.jobLimitReachedAt) return;
    // Cliente arrivato dal suo link personale: non conta nei lavori
    // (docs/changelog/2026-11-08-canale-del-professionista.md).
    const request = await this.prisma.guidedRequest.findUnique({ where: { id: guidedRequestId }, select: { fromProfessionalLink: true, professionalProfileId: true } });
    if (request && ownClientRequest(request, professionalProfileId)) return;
    const pair = { guidedRequestId, professionalProfileId };
    const [ownMessage, quote] = await Promise.all([
      this.prisma.conversationEvent.findFirst({ where: { ...pair, actor: "PROFESSIONAL", automatic: false }, select: { id: true } }),
      this.prisma.quote.findFirst({ where: pair, select: { id: true } }),
    ]);
    if (!ownMessage && !quote) throw new ForbiddenException(JOB_LIMIT_REACHED_MESSAGE);
  }

  /**
   * Un allegato della chat si scarica solo da chi partecipa a quella chat
   * (cliente o professionista) o da un admin, che la legge per la
   * moderazione (docs/CHANGELOG.md §313). I documenti "raw" non sono
   * consegnati dalla CDN pubblica di Cloudinary: senza questo controllo
   * bastava conoscerne l'indirizzo.
   */
  async canDownloadAttachment(userId: string, url: string, adminVerifiedAt?: number): Promise<boolean> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { role: true, adminRoles: true, adminTotpEnabledAt: true } });
    // L'admin passa solo con le stesse condizioni dell'area admin: verifica in
    // due passaggi recente e ruolo che vede le chat (Security Review del 30/11,
    // docs/changelog/2026-12-01-correzioni-security-review.md).
    const moderator =
      user?.role === "ADMIN" && isAdminVerificationFresh(adminVerifiedAt, user.adminTotpEnabledAt) && adminCan(user.adminRoles, "MODERATION");
    // Un allegato di un messaggio nascosto lo apre solo l'admin.
    const participant = moderator ? {} : { hiddenAt: null, OR: [{ guidedRequest: { clientId: userId } }, { professionalProfile: { userId } }] };
    const event = await this.prisma.conversationEvent.findFirst({
      where: { mediaUrls: { has: url }, ...participant },
      select: { id: true, guidedRequestId: true, professionalProfileId: true, actor: true, createdAt: true, guidedRequest: { select: { clientId: true } } },
    });
    if (!event) return false;
    // Lavoro annullato: il professionista non riapre più gli allegati del cliente (`canceledMediaWindow`).
    if (!moderator && event.guidedRequest.clientId !== userId && (await this.isWithheldFromProfessional(event))) return false;
    return true;
  }

  /**
   * Elenco dei thread (coppie richiesta guidata+professionista) a cui
   * questo utente partecipa, con solo l'ultimo evento come anteprima —
   * richiesta esplicita dell'utente: menu "Chat" che elenca "solo il nome
   * del cliente o professionista con l'ultimo messaggio ricevuto/inviato",
   * la cronologia completa si apre solo al click (stesso TimelineModal già
   * esistente). Un utente può comparire sia come cliente (proprie
   * GuidedRequest) sia come professionista (proprio ProfessionalProfile) —
   * in pratica mai insieme, ma la query copre comunque entrambi i casi con
   * un solo OR invece di due chiamate. Nessuna paginazione: stessa scala di
   * lancio già documentata altrove nel progetto (una città, poche
   * categorie) — il numero di thread per utente resta piccolo.
   */
  async listThreadsForUser(userId: string): Promise<ChatThreadSummary[]> {
    const events = await this.prisma.conversationEvent.findMany({
      // Le richieste eliminate dal cliente non sono più nelle sue chat (§343).
      where: { OR: [{ guidedRequest: { clientId: userId, deletedByClientAt: null } }, { professionalProfile: { userId } }] },
      orderBy: { createdAt: "desc" },
      include: {
        guidedRequest: {
          include: {
            client: true,
            category: true,
            // Preventivi accettati della richiesta: il cognome del cliente
            // e la foto si mostrano al professionista solo con la Booking (§216).
            quotes: { where: { booking: { isNot: null } }, select: { professionalProfileId: true } },
          },
        },
        professionalProfile: true,
      },
    });

    const threads: ChatThreadSummary[] = [];
    // Ultimi messaggi del cliente con allegati letti dal professionista: se il
    // lavoro è annullato l'anteprima non dice "Foto/video allegati"
    // (docs/changelog/2026-12-15-anteprima-allegati-nascosti.md).
    const toCheck: { thread: ChatThreadSummary; event: (typeof events)[number] }[] = [];
    const seen = new Set<string>();
    for (const event of events) {
      const key = `${event.guidedRequestId}:${event.professionalProfileId}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const viewerRole: "CLIENT" | "PROFESSIONAL" = event.guidedRequest.clientId === userId ? "CLIENT" : "PROFESSIONAL";
      const client = event.guidedRequest.client;
      const professionalProfile = event.professionalProfile;
      const clientUnlocked = event.guidedRequest.quotes.some((quote) => quote.professionalProfileId === event.professionalProfileId);
      const otherPartyName =
        viewerRole === "CLIENT"
          ? professionalProfile.businessName
          : client.deletedAt
            ? "Account eliminato"
            : (clientNameForProfessional(client, clientUnlocked) ?? "Cliente");
      // Foto del cliente al professionista solo a preventivo accettato (§216).
      const otherPartyImageUrl =
        viewerRole === "CLIENT" ? professionalProfile.imageUrl : client.deletedAt || !clientUnlocked ? null : client.imageUrl;

      threads.push({
        guidedRequestId: event.guidedRequestId,
        professionalProfileId: event.professionalProfileId,
        viewerRole,
        otherPartyName,
        otherPartyImageUrl,
        categoryLabel: event.guidedRequest.category.label,
        requestDescription: event.guidedRequest.description,
        requestPhotoUrl:
          client.deletedAt || event.guidedRequest.deletedByClientAt ? null : requestThumbnailUrl(event.guidedRequest.photoUrls),
        // I messaggi automatici in seconda persona per chi li ha fatti, come
        // dentro la chat (collaudo dell'8/11, E6-06: il cliente leggeva "Il
        // cliente ha inviato una richiesta… direttamente a te").
        lastMessage: event.hiddenAt
          ? "Messaggio nascosto"
          : (event.automatic && event.message ? personalizeEventMessage(event.message, event.actor, viewerRole) : event.message) || null,
        lastMessageHasMedia: !event.hiddenAt && event.mediaUrls.length > 0,
        lastMessageAt: event.createdAt.toISOString(),
        // Un messaggio automatico non è "tuo" anche se porta il tuo ruolo
        // ("Tu: Il professionista ha annullato…" non si legge bene).
        lastMessageIsMine: !event.automatic && event.actor !== "SYSTEM" && event.actor === viewerRole,
      });
      if (viewerRole === "PROFESSIONAL" && event.actor === "CLIENT" && !event.hiddenAt && event.mediaUrls.length > 0) {
        toCheck.push({ thread: threads[threads.length - 1]!, event });
      }
    }
    await Promise.all(
      toCheck.map(async ({ thread, event }) => {
        if (!isInWithheldWindow(event, await this.canceledMediaWindow(event.guidedRequestId, event.professionalProfileId))) return;
        thread.lastMessageHasMedia = false;
        thread.lastMessage ??= WITHHELD_MEDIA_PREVIEW;
      }),
    );
    return threads;
  }

  /**
   * Chat in cui il cliente aspetta una risposta del professionista, per
   * "Ti stanno aspettando" nella pagina Oggi
   * (docs/changelog/2026-11-18-oggi-ti-stanno-aspettando.md). Per non
   * diventare un elenco rumoroso: una riga per chat anche con più messaggi,
   * solo gli ultimi CHAT_AWAITING_DAYS giorni, solo i lavori ancora vivi
   * (niente richieste eliminate o ritirate, scadute, preventivi ritirati o
   * rifiutati, lavori presi da un altro o annullati), e "Non serve risposta"
   * la toglie finché il cliente non scrive di nuovo.
   */
  async listAwaitingReplyForProfessional(userId: string, now: Date = new Date()): Promise<ChatAwaitingReply[]> {
    const profile = await this.prisma.professionalProfile.findUnique({ where: { userId }, select: { id: true } });
    if (!profile) throw new ForbiddenException("Solo i professionisti possono farlo.");
    const since = new Date(now.getTime() - CHAT_AWAITING_DAYS * 24 * 60 * 60 * 1000);
    const events = await this.prisma.conversationEvent.findMany({
      where: { professionalProfileId: profile.id, createdAt: { gte: since } },
      orderBy: { createdAt: "desc" },
      select: { guidedRequestId: true, actor: true, automatic: true, hiddenAt: true, createdAt: true, message: true, mediaUrls: true },
      // Due settimane di chat di un professionista: ampio margine anche per chi lavora molto.
      take: 3000,
    });
    const byThread = new Map<string, typeof events>();
    for (const event of events) {
      const list = byThread.get(event.guidedRequestId) ?? [];
      list.push(event);
      byThread.set(event.guidedRequestId, list);
    }
    const waiting = new Map<string, { last: (typeof events)[number]; waitingSince: Date; count: number }>();
    for (const [guidedRequestId, list] of byThread) {
      const turn = chatTurnOfProfessional(list.map((event) => ({ ...event, hidden: event.hiddenAt !== null })));
      if (turn) waiting.set(guidedRequestId, turn);
    }
    if (waiting.size === 0) return [];

    const requests = await this.prisma.guidedRequest.findMany({
      where: { id: { in: [...waiting.keys()] } },
      select: {
        id: true,
        deletedByClientAt: true,
        closedReason: true,
        client: { select: { name: true, surname: true, deletedAt: true } },
        category: { select: { label: true } },
        leads: { where: { professionalProfileId: profile.id }, select: { status: true } },
        quotes: { select: { professionalProfileId: true, status: true, createdAt: true, booking: { select: { status: true } } }, orderBy: { createdAt: "desc" } },
        chatReplyDismissals: { where: { professionalProfileId: profile.id }, select: { dismissedAt: true } },
      },
    });

    const rows: ChatAwaitingReply[] = [];
    for (const request of requests) {
      const turn = waiting.get(request.id)!;
      if (request.deletedByClientAt || request.client.deletedAt) continue;
      const dismissedAt = request.chatReplyDismissals[0]?.dismissedAt;
      if (dismissedAt && dismissedAt >= turn.last.createdAt) continue;
      const mine = request.quotes.find((quote) => quote.professionalProfileId === profile.id) ?? null;
      if (mine?.booking) {
        if (mine.booking.status === "CANCELED") continue;
      } else {
        if (request.closedReason === "CANCELED_BY_CLIENT") continue;
        if (request.quotes.some((quote) => quote.professionalProfileId !== profile.id && quote.booking)) continue;
        if (mine && (mine.status === "WITHDRAWN" || mine.status === "REJECTED")) continue;
        const leadStatus = request.leads[0]?.status;
        if (!mine && (leadStatus === "EXPIRED" || leadStatus === "DECLINED")) continue;
      }
      rows.push({
        guidedRequestId: request.id,
        professionalProfileId: profile.id,
        clientName: clientNameForProfessional(request.client, Boolean(mine?.booking)) ?? "Cliente",
        categoryLabel: request.category.label,
        lastMessage: turn.last.message || null,
        lastMessageHasMedia: turn.last.mediaUrls.length > 0,
        lastMessageAt: turn.last.createdAt.toISOString(),
        waitingSince: turn.waitingSince.toISOString(),
        messageCount: turn.count,
      });
    }
    return rows.sort((a, b) => a.waitingSince.localeCompare(b.waitingSince));
  }

  /**
   * Il contrario di `listAwaitingReplyForProfessional`, per "Tocca a te" in
   * Le mie richieste (docs/changelog/2026-12-01-tocca-a-te-cliente.md): chat
   * in cui il professionista ha scritto a mano e il cliente non ha ancora
   * risposto, ultime due settimane, solo con professionisti ancora in gioco.
   * Mai il testo del messaggio: basta chi ha scritto e quanti messaggi.
   */
  async listAwaitingReplyForClient(userId: string, now: Date = new Date()): Promise<ClientChatToDo[]> {
    const since = new Date(now.getTime() - CHAT_AWAITING_DAYS * 24 * 60 * 60 * 1000);
    const events = await this.prisma.conversationEvent.findMany({
      where: { guidedRequest: { clientId: userId, deletedByClientAt: null }, createdAt: { gte: since } },
      orderBy: { createdAt: "desc" },
      select: { guidedRequestId: true, professionalProfileId: true, actor: true, automatic: true, hiddenAt: true, createdAt: true },
      take: 1000,
    });
    const byThread = new Map<string, typeof events>();
    for (const event of events) {
      const key = `${event.guidedRequestId}|${event.professionalProfileId}`;
      byThread.set(key, [...(byThread.get(key) ?? []), event]);
    }
    const waiting = new Map<string, { guidedRequestId: string; professionalProfileId: string; lastAt: Date; count: number }>();
    for (const [key, list] of byThread) {
      const turn = chatTurnOfClient(list.map((event) => ({ ...event, hidden: event.hiddenAt !== null })));
      if (turn) waiting.set(key, { guidedRequestId: list[0]!.guidedRequestId, professionalProfileId: list[0]!.professionalProfileId, lastAt: turn.last.createdAt, count: turn.count });
    }
    if (waiting.size === 0) return [];

    const requestIds = [...new Set([...waiting.values()].map((w) => w.guidedRequestId))];
    const requests = await this.prisma.guidedRequest.findMany({
      where: { id: { in: requestIds }, clientId: userId },
      select: {
        id: true,
        closedReason: true,
        leads: { select: { professionalProfileId: true, status: true } },
        quotes: { select: { professionalProfileId: true, status: true, booking: { select: { status: true } } } },
        clientChatReplyDismissals: { select: { professionalProfileId: true, dismissedAt: true } },
      },
    });
    const profileIds = [...new Set([...waiting.values()].map((w) => w.professionalProfileId))];
    const profiles = await this.prisma.professionalProfile.findMany({
      where: { id: { in: profileIds }, deletedAt: null, user: { deletedAt: null } },
      select: { id: true, businessName: true },
    });
    const nameOf = new Map(profiles.map((profile) => [profile.id, profile.businessName]));
    const requestOf = new Map(requests.map((request) => [request.id, request]));

    const rows: (ClientChatToDo & { lastAt: Date })[] = [];
    for (const turn of waiting.values()) {
      const request = requestOf.get(turn.guidedRequestId);
      const businessName = nameOf.get(turn.professionalProfileId);
      if (!request || !businessName) continue;
      const dismissedAt = request.clientChatReplyDismissals.find((d) => d.professionalProfileId === turn.professionalProfileId)?.dismissedAt;
      if (dismissedAt && dismissedAt >= turn.lastAt) continue;
      const quote = request.quotes.find((q) => q.professionalProfileId === turn.professionalProfileId) ?? null;
      if (quote?.booking) {
        if (quote.booking.status === "CANCELED") continue;
      } else {
        if (request.closedReason === "CANCELED_BY_CLIENT") continue;
        if (request.quotes.some((q) => q.professionalProfileId !== turn.professionalProfileId && q.booking && q.booking.status !== "CANCELED")) continue;
        if (quote && (quote.status === "WITHDRAWN" || quote.status === "REJECTED")) continue;
        const leadStatus = request.leads.find((lead) => lead.professionalProfileId === turn.professionalProfileId)?.status;
        if (!quote && (leadStatus === "EXPIRED" || leadStatus === "DECLINED")) continue;
      }
      rows.push({ guidedRequestId: turn.guidedRequestId, professionalProfileId: turn.professionalProfileId, businessName, messageCount: turn.count, lastAt: turn.lastAt });
    }
    // Il più recente prima: è quello di cui il cliente si ricorda.
    return rows.sort((a, b) => b.lastAt.getTime() - a.lastAt.getTime()).map(({ lastAt: _lastAt, ...row }) => row);
  }

  /** "Non serve risposta" del cliente: la chat esce da "Tocca a te" finché il professionista non scrive di nuovo. */
  async dismissAwaitingReplyForClient(userId: string, guidedRequestId: string, professionalProfileId: string): Promise<void> {
    const request = await this.prisma.guidedRequest.findFirst({ where: { id: guidedRequestId, clientId: userId }, select: { id: true } });
    if (!request) throw new NotFoundException("Chat non trovata.");
    const inThread = await this.prisma.conversationEvent.findFirst({ where: { guidedRequestId, professionalProfileId }, select: { id: true } });
    if (!inThread) throw new NotFoundException("Chat non trovata.");
    const now = new Date();
    await this.prisma.clientChatReplyDismissal.upsert({
      where: { guidedRequestId_professionalProfileId: { guidedRequestId, professionalProfileId } },
      create: { guidedRequestId, professionalProfileId, dismissedAt: now },
      update: { dismissedAt: now },
    });
  }

  /** "Non serve risposta": la chat esce da "Ti stanno aspettando" finché il cliente non scrive di nuovo. */
  async dismissAwaitingReply(userId: string, guidedRequestId: string): Promise<void> {
    const profile = await this.prisma.professionalProfile.findUnique({ where: { userId }, select: { id: true } });
    if (!profile) throw new ForbiddenException("Solo i professionisti possono farlo.");
    const inThread = await this.prisma.conversationEvent.findFirst({ where: { guidedRequestId, professionalProfileId: profile.id }, select: { id: true } });
    if (!inThread) throw new NotFoundException("Chat non trovata.");
    const now = new Date();
    await this.prisma.chatReplyDismissal.upsert({
      where: { guidedRequestId_professionalProfileId: { guidedRequestId, professionalProfileId: profile.id } },
      create: { guidedRequestId, professionalProfileId: profile.id, dismissedAt: now },
      update: { dismissedAt: now },
    });
  }

  /**
   * Cronologia completa di una coppia (richiesta guidata, professionista),
   * in ordine cronologico. Accessibile sia dal cliente proprietario della
   * richiesta sia dal professionista destinatario di quel thread — nessun
   * altro, mai l'identità/i dettagli di altri professionisti coinvolti nello
   * stesso fan-out (coerente con GuidedRequestsService.getStatus, che per lo
   * stesso motivo non espone mai gli altri candidati al cliente).
   */
  async listForUser(userId: string, guidedRequestId: string, professionalProfileId: string): Promise<ConversationEvent[]> {
    const actor = await this.resolveActor(userId, guidedRequestId, professionalProfileId);

    const events = await this.prisma.conversationEvent.findMany({
      where: { guidedRequestId, professionalProfileId },
      orderBy: { createdAt: "asc" },
    });
    const withheld = actor === "PROFESSIONAL" ? await this.canceledMediaWindow(guidedRequestId, professionalProfileId) : null;
    return events.map((event) => this.serializeEvent(event, withheld));
  }

  /**
   * Lavoro annullato: le foto e i video che il cliente ha mandato in chat da
   * quando ha accettato fino all'annullamento non si vedono più dal
   * professionista, come telefono e indirizzo (CLAUDE.md §5 punto 9, scelta di
   * Luca del 14/12/2026, docs/changelog/2026-12-14-migliorie-attacchi.md).
   * Restano le foto della richiesta e quelle mandate prima di accettare (le
   * vede ogni professionista che riceve la richiesta) e quelle mandate dopo
   * l'annullamento (il cliente le manda sapendolo). Se il lavoro si riapre
   * tornano tutte. null = niente da togliere.
   */
  async canceledMediaWindow(guidedRequestId: string, professionalProfileId: string): Promise<MediaWithheldWindow | null> {
    const bookings = await this.prisma.booking.findMany({
      where: { guidedRequestId, professionalProfileId },
      select: { status: true, createdAt: true, canceledAt: true, updatedAt: true },
    });
    return canceledMediaWindowOf(bookings);
  }

  /** Un allegato del cliente che il professionista non vede più (lavoro annullato, vedi `canceledMediaWindow`). */
  private async isWithheldFromProfessional(event: { guidedRequestId: string; professionalProfileId: string; actor: string; createdAt: Date }): Promise<boolean> {
    if (event.actor !== "CLIENT") return false;
    return isInWithheldWindow(event, await this.canceledMediaWindow(event.guidedRequestId, event.professionalProfileId));
  }

  private serializeEvent(event: ConversationEventRow, withheld: MediaWithheldWindow | null = null): ConversationEvent {
    // Messaggio nascosto da una segnalazione accolta: né testo né allegati
    // (docs/changelog/2026-11-02-collaudo-recensioni-abusi.md).
    const hidden = event.hiddenAt !== null;
    const withheldCount = !hidden && event.mediaUrls.length > 0 && isInWithheldWindow(event, withheld) ? event.mediaUrls.length : 0;
    return {
      id: event.id,
      actor: event.actor,
      message: hidden ? "" : event.message,
      mediaUrls: hidden || withheldCount > 0 ? [] : event.mediaUrls,
      automatic: event.automatic,
      ...(hidden ? { hidden: true } : {}),
      ...(withheldCount > 0 ? { mediaWithheld: withheldCount } : {}),
      createdAt: event.createdAt.toISOString(),
    };
  }

  /** Push SSE "chat_message" a entrambe le parti del thread — mai un errore se nessuna delle due ha una connessione aperta in questo momento (vedi RealtimeService.publish). */
  private publishChatMessage(
    guidedRequestId: string,
    professionalProfileId: string,
    event: ConversationEventRow,
    participants: { clientUserId: string; professionalUserId: string },
  ): void {
    const payload: RealtimeEvent = { kind: "chat_message", guidedRequestId, professionalProfileId, event: this.serializeEvent(event) };
    this.realtimeService.publish(participants.clientUserId, payload);
    this.realtimeService.publish(participants.professionalUserId, payload);
  }

  private async resolveActor(userId: string, guidedRequestId: string, professionalProfileId: string): Promise<"CLIENT" | "PROFESSIONAL"> {
    const { actor } = await this.resolveActorWithParticipants(userId, guidedRequestId, professionalProfileId);
    return actor;
  }

  /**
   * Id utente di entrambe le parti di un thread, senza alcun controllo di
   * accesso (a differenza di `resolveActorWithParticipants` sotto) —
   * `null` se la richiesta o il professionista non esistono più. Usato da
   * `log()`, che scrive un evento automatico per conto del sistema (nessun
   * `userId` chiamante da verificare), per sapere a chi pubblicare il push
   * SSE.
   */
  private async resolveParticipantIds(
    guidedRequestId: string,
    professionalProfileId: string,
  ): Promise<{ clientUserId: string; professionalUserId: string } | null> {
    const [guidedRequest, professionalProfile] = await Promise.all([
      this.prisma.guidedRequest.findUnique({ where: { id: guidedRequestId }, select: { clientId: true } }),
      this.prisma.professionalProfile.findUnique({ where: { id: professionalProfileId }, select: { userId: true } }),
    ]);
    if (!guidedRequest || !professionalProfile) return null;
    return { clientUserId: guidedRequest.clientId, professionalUserId: professionalProfile.userId };
  }

  /**
   * Come resolveParticipantIds, ma verifica anche che `userId` sia
   * davvero una delle due parti del thread (cliente proprietario o
   * professionista destinatario) — usato da ogni punto che agisce per
   * conto di un utente autenticato specifico (addUpdate, listForUser),
   * mai da `log()` (evento di sistema, nessun utente chiamante).
   */
  private async resolveActorWithParticipants(
    userId: string,
    guidedRequestId: string,
    professionalProfileId: string,
  ): Promise<{ actor: "CLIENT" | "PROFESSIONAL"; clientUserId: string; professionalUserId: string }> {
    const participants = await this.resolveParticipantIds(guidedRequestId, professionalProfileId);
    if (!participants) {
      throw new NotFoundException("Richiesta o professionista non trovati.");
    }
    const actor = participants.clientUserId === userId ? "CLIENT" : participants.professionalUserId === userId ? "PROFESSIONAL" : null;
    if (!actor || !(await this.isRealThread(guidedRequestId, professionalProfileId))) {
      throw new ForbiddenException("Non hai accesso a questa cronologia.");
    }
    return { actor, ...participants };
  }

  /**
   * La coppia richiesta+professionista è una conversazione vera solo se la
   * richiesta è arrivata a quel professionista (Lead), se lui ha mandato un
   * preventivo o se il sistema ha già scritto un evento per loro (controllo
   * sicurezza, docs/CHANGELOG.md §292). Prima bastava essere un
   * professionista qualsiasi: si poteva scrivere al cliente di una richiesta
   * mai ricevuta, e un cliente a qualunque professionista.
   */
  private async isRealThread(guidedRequestId: string, professionalProfileId: string): Promise<boolean> {
    const pair = { guidedRequestId, professionalProfileId };
    const [lead, quote, systemEvent] = await Promise.all([
      this.prisma.lead.findUnique({ where: { guidedRequestId_professionalProfileId: pair }, select: { id: true } }),
      this.prisma.quote.findFirst({ where: pair, select: { id: true } }),
      this.prisma.conversationEvent.findFirst({ where: { ...pair, automatic: true }, select: { id: true } }),
    ]);
    return Boolean(lead || quote || systemEvent);
  }
}
