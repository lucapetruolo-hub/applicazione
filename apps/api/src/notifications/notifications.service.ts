import { ForbiddenException, Inject, Injectable, Logger, NotFoundException, Optional } from "@nestjs/common";
import type { Prisma, PrismaClient } from "@professionisti/database";
import { PRISMA } from "../prisma/prisma.module";
import { RealtimeService } from "../realtime/realtime.service";
import { EmailService } from "../email/email.service";
import { WhatsAppService } from "../whatsapp/whatsapp.service";
import {
  CONTENT_REPORT_TARGET_LABEL,
  NOTIFICATION_ITEMS,
  NOTIFICATION_MORNING_TYPES,
  NOTIFICATION_TOPIC_INFO,
  notificationChannelEnabled,
  notificationItemChannelOn,
  notificationItemOf,
  notificationJobLabel,
  notificationMuteTarget,
  resolveNotificationPreferences,
  type ContentReportTargetType,
  type NotificationPreferences,
  wallClockNow,
  withNotificationItemChannel,
  clientReminderKind,
  clientHeldEmailKind,
  type ClientToDo,
  SERIOUS_INCIDENT_HOLD_DAYS,
  SERIOUS_INCIDENT_REVIEW_HOURS,
} from "@professionisti/shared";
import { renderEmail, type EmailContent } from "../email/email-layout";
import { BOOKING_CALENDAR_INCLUDE, bookingCalendar, withCalendar, type BookingCalendar } from "../email/booking-calendar";
import { adminNewReportEmail, contactReportReceivedEmail, requestSentEmail, seriousIncidentHoldEmail } from "../email/templates/job-emails";
import { frontendUrl } from "../email/email-brand";
import {
  EMPTY_EMAIL_CONTEXT,
  NOTIFICATION_EMAIL_TYPES,
  chatMessageEmail,
  heldEmailsSummary,
  notificationEmail,
  type NotificationEmailContext,
} from "../email/templates/notification-emails";
import { emailOffUrl, readEmailOffToken } from "./email-off";
import { emailHoldUntil, type HeldEmailRow } from "./email-hold";

function isChatMessageType(type: string): type is "TIMELINE_MESSAGE_FROM_CLIENT" | "TIMELINE_MESSAGE_FROM_PROFESSIONAL" {
  return type === "TIMELINE_MESSAGE_FROM_CLIENT" || type === "TIMELINE_MESSAGE_FROM_PROFESSIONAL";
}

function payloadThread(payload: Prisma.InputJsonValue): { guidedRequestId: string; professionalProfileId: string } | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const { guidedRequestId, professionalProfileId } = payload as Record<string, unknown>;
  return typeof guidedRequestId === "string" && typeof professionalProfileId === "string" ? { guidedRequestId, professionalProfileId } : null;
}

function payloadGuidedRequestId(payload: Prisma.InputJsonValue): string | null {
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    const value = (payload as Record<string, unknown>).guidedRequestId;
    if (typeof value === "string") return value;
  }
  return null;
}

const EMAIL_USER_SELECT = { email: true, name: true, deletedAt: true, role: true, professionalProfile: { select: { id: true } } } as const;

/**
 * "Non ricevere più email come questa" in fondo all'email
 * (docs/changelog/2026-10-29-notifiche-email-riassunto-e-notte.md): spegne
 * solo l'email di quell'avviso, senza accedere. Niente link per gli avvisi
 * sempre attivi.
 */
function emailOffFor(
  userId: string,
  type: string,
  user: { role: string; professionalProfile: { id: string } | null },
): { label: string; url: string } | undefined {
  const target = notificationMuteTarget(type, user.professionalProfile ? "professional" : "client", user.role === "ADMIN");
  return target ? { label: target.label, url: emailOffUrl(userId, target) } : undefined;
}

/** Le caselle di posta mostrano "Annulla iscrizione" accanto al mittente. */
function unsubscribeHeaders(emailOff: { url: string } | undefined): { headers?: Record<string, string> } {
  return emailOff ? { headers: { "List-Unsubscribe": `<${emailOff.url}>` } } : {};
}

function chatUrl(type: "TIMELINE_MESSAGE_FROM_CLIENT" | "TIMELINE_MESSAGE_FROM_PROFESSIONAL", thread: { guidedRequestId: string; professionalProfileId: string }): string {
  const query = `open=${thread.guidedRequestId}&chat=${thread.professionalProfileId}`;
  return type === "TIMELINE_MESSAGE_FROM_CLIENT" ? `${frontendUrl()}/dashboard/richieste?${query}` : `${frontendUrl()}/le-mie-richieste?tab=richieste&${query}`;
}

/** "21:40", ora italiana. */
function formatRomeTime(date: Date): string {
  return date.toLocaleTimeString("it-IT", { timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit" });
}

/** Notifiche che aggiungono o tolgono l'appuntamento dal calendario (docs/CHANGELOG.md §235). */
const CALENDAR_NOTIFICATION_TYPES: Record<string, "add" | "cancel" | "update"> = {
  QUOTE_ACCEPTED: "add",
  BOOKING_CONFIRMED: "add",
  // Il professionista conferma la data proposta dal cliente: nasce il lavoro (§346).
  QUOTE_DATE_CONFIRMED: "add",
  // Appuntamento spostato su una data proposta dal professionista: l'evento si aggiorna.
  QUOTE_DATE_CONFIRMED_BY_CLIENT: "add",
  BOOKING_REOPENED_BY_CLIENT: "add",
  BOOKING_REOPENED_BY_PROFESSIONAL: "add",
  BOOKING_CANCELED_BY_PROFESSIONAL: "cancel",
  BOOKING_CANCELED_BY_CLIENT: "cancel",
  // Lavoro su più giorni allungato: il cliente riceve l'evento con la fine nuova
  // (docs/changelog/2026-12-09-lavori-piu-giorni-interrompere.md).
  JOB_DATES_UPDATED: "add",
  // "Domani non ci sono" accettato: l'evento con i giorni nuovi
  // (docs/changelog/2026-12-09-lavori-piu-giorni-promemoria-ogni-giorno.md).
  JOB_DAY_SKIP_ANSWERED: "add",
  // Finito prima dell'ultimo giorno: l'evento si accorcia ai giorni fatti.
  JOB_COMPLETED: "update",
};

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly realtimeService: RealtimeService,
    private readonly emailService: EmailService,
    // Facoltativo solo per i test che costruiscono il servizio a mano.
    @Optional() private readonly whatsAppService?: WhatsAppService,
  ) {}

  /**
   * Le voci di "Tocca a te" di un lavoro del cliente: le dà BookingsService
   * (che dipende da questo servizio, quindi si registra lui all'avvio).
   */
  private clientToDos: ((clientId: string, bookingId: string, now: Date) => Promise<readonly ClientToDo[]>) | null = null;
  useClientToDos(check: (clientId: string, bookingId: string, now: Date) => Promise<readonly ClientToDo[]>): void {
    this.clientToDos = check;
  }

  /**
   * Un promemoria al cliente ("Conferma il lavoro", "Lascia una recensione",
   * nuova data, lavoro finito prima) parte solo se il riquadro "Tocca a te"
   * chiede ancora la stessa cosa: un solo calcolo, mai un'email per una cosa
   * già fatta, anche quando l'email era rimandata alla sera o al mattino
   * (docs/changelog/2026-12-02-email-e-tocca-a-te.md). Se il controllo non
   * riesce il promemoria parte: perderlo costa più di un doppione.
   */
  async clientReminderStillDue(userId: string, type: string, payload: unknown, now: Date = new Date(), held = false): Promise<boolean> {
    // Rimandata: valgono anche gli avvisi dei soldi da pagare, che nel frattempo il cliente può aver pagato.
    const kind = held ? clientHeldEmailKind(type, payload) : clientReminderKind(type, payload);
    if (!kind || !this.clientToDos) return true;
    const bookingId = String((payload as Record<string, unknown>).bookingId);
    try {
      const todos = await this.clientToDos(userId, bookingId, now);
      return todos.some((todo) => todo.kind === kind && todo.bookingId === bookingId);
    } catch (err) {
      this.logger.error(`Controllo di "Tocca a te" non riuscito per ${type}: ${err instanceof Error ? err.message : String(err)}`);
      return true;
    }
  }

  /**
   * Promemoria al professionista rimandato al mattino (10:05) o a dopo la notte: parte solo se la cosa
   * è ancora da fare, come per il cliente (docs/changelog/2026-12-10-tralasciate-email.md, sì di Luca del 10/12).
   * Lavoro da chiudere: ancora confermato e non chiuso d'ufficio. Proposta di un'altra data: ancora in sospeso.
   * Lavoro che non c'è più: niente email. Se il controllo non riesce, l'email parte.
   */
  async professionalReminderStillDue(type: string, payload: unknown): Promise<boolean> {
    const data = payload && typeof payload === "object" && !Array.isArray(payload) ? (payload as Record<string, unknown>) : {};
    const bookingId = typeof data.bookingId === "string" ? data.bookingId : null;
    const toClose = type === "JOB_TO_CLOSE" || type === "JOB_CLOSE_REMINDER";
    const dateChange = type === "BOOKING_DATE_CHANGE_UNANSWERED" && data.audience === "professional" && data.proposedBy === "CLIENT";
    if (!bookingId || (!toClose && !dateChange)) return true;
    try {
      const booking = await this.prisma.booking.findUnique({
        where: { id: bookingId },
        select: { status: true, completionAutoClosedAt: true, rescheduleRequestedAt: true },
      });
      if (!booking) return false;
      if (toClose) return booking.status === "CONFIRMED" && booking.completionAutoClosedAt === null;
      return booking.status === "CONFIRMED" && booking.rescheduleRequestedAt !== null;
    } catch (err) {
      this.logger.error(`Controllo del promemoria al professionista non riuscito per ${type}: ${err instanceof Error ? err.message : String(err)}`);
      return true;
    }
  }

  /**
   * Punto unico di creazione di una notifica in-app (badge nell'header,
   * CLAUDE.md §13) — usato sia dal fan-out lead (NEW_LEAD) sia dagli eventi
   * del ciclo di vita del preventivo (NEW_QUOTE, QUOTE_DATE_PROPOSED,
   * QUOTE_DATE_CONFIRMED, QUOTE_DATE_REJECTED). Canale sempre PUSH: la riga
   * in tabella alimenta il conteggio non letti; i tipi elencati in
   * `email/templates/notification-emails.ts` partono anche via email
   * (docs/CHANGELOG.md §185). Pochissimi tipi (appuntamento annullato,
   * "sto arrivando") partono anche su WhatsApp a chi l'ha acceso
   * (docs/changelog/2026-10-28-promemoria-whatsapp.md). Expo Push resta rimandato.
   *
   * Pubblica anche un push SSE (CTO — real-time): la riga DB resta l'unica
   * fonte di verità (il push è un acceleratore, mai l'unico modo di sapere
   * di una notifica — un client senza connessione SSE aperta la trova
   * comunque al prossimo poll, invariato) ma dimezza la latenza percepita
   * di badge/toast rispetto al solo poll da 15-45s già esistente.
   */
  async notify(userId: string, type: string, rawPayload: Prisma.InputJsonValue, options: { emailInSummary?: boolean; noEmail?: boolean } = {}): Promise<void> {
    const payload = await this.withJobContext(userId, rawPayload);
    if (!(await this.clientReminderStillDue(userId, type, payload))) {
      this.logger.log(`Promemoria ${type} non mandato: "Tocca a te" non lo chiede più.`);
      return;
    }
    // Richiesta silenziata dall'utente (menu hamburger della scheda,
    // docs/CHANGELOG.md §130): la notifica resta nella cronologia della
    // campanella ma nasce già letta, niente badge/toast/push SSE. Mai per
    // un promemoria, che l'utente stesso ha chiesto (anche "Ricordamelo tra…").
    const requestId = payloadGuidedRequestId(payload);
    const guidedRequestId = type !== "REQUEST_REMINDER" && type !== "REBOOK_REMINDER" ? requestId : null;
    const muted = guidedRequestId
      ? await this.prisma.guidedRequestUserState.findFirst({ where: { userId, guidedRequestId, mutedAt: { not: null } }, select: { id: true } })
      : null;
    if (requestId) await this.bringBackFromArchive(userId, requestId);
    // Argomento spento sul canale "sito" nelle preferenze (docs/CHANGELOG.md
    // §152): stesso trattamento di una richiesta silenziata, la notifica
    // resta nella cronologia ma nasce letta.
    const prefs = await this.preferencesOf(userId);
    let heldEmail: Date | null = null;
    // Email (docs/CHANGELOG.md §185): parte se il tipo ne ha una e il canale
    // email dell'argomento è acceso, anche con il sito spento. Mai per una
    // richiesta silenziata.
    // Riassunto della sera e notte senza email
    // (docs/changelog/2026-10-29-notifiche-email-riassunto-e-notte.md): l'email
    // si segna sulla riga e parte più tardi da HeldEmailsService.
    // `emailInSummary`: tante notifiche nate insieme (le richieste già aperte
    // in zona al primo profilo) non partono una email ciascuna ma in un solo
    // riassunto, al prossimo giro di HeldEmailsService (5 minuti); se nel
    // frattempo le legge sul sito, nessuna email
    // (docs/changelog/2026-11-19-completa-profilo-migliorie.md).
    const emailHold = emailHoldUntil(prefs, type, payload) ?? (options.emailInSummary ? new Date() : null);
    // `noEmail`: solo sul sito questa volta, per esempio un altro cambio della
    // stessa richiesta poco dopo un'email già partita
    // (docs/changelog/2026-12-01-cambiare-orario-richiesta.md).
    if (!muted && !options.noEmail && NOTIFICATION_EMAIL_TYPES.has(type) && notificationChannelEnabled(prefs, type, "email")) {
      if (emailHold) heldEmail = emailHold;
      else this.emailNotification(userId, type, payload);
    }
    // WhatsApp ha un interruttore suo, non per argomento: il servizio sceglie
    // da sé i pochi tipi che partono e non attende l'invio.
    if (!muted) this.whatsAppService?.onNotification(userId, type, payload);
    if (muted || !notificationChannelEnabled(prefs, type, "inApp")) {
      const chatEmail = !muted && isChatMessageType(type) && notificationChannelEnabled(prefs, type, "email");
      if (chatEmail && emailHold) heldEmail = emailHold;
      await this.prisma.notification.create({ data: { userId, channel: "PUSH", type, payload, readAt: new Date(), emailHoldUntil: heldEmail } });
      // Messaggio in chat con il sito spento ma l'email accesa: non c'è
      // nulla da "non leggere" per l'email ritardata (§332), parte subito.
      if (chatEmail && !emailHold) {
        const thread = payloadThread(payload);
        if (thread) {
          void this.emailChatMessages(userId, { type, ...thread, count: 1 }).catch((err: unknown) => {
            this.logger.error(`Email del messaggio in chat non inviata: ${err instanceof Error ? err.message : String(err)}`);
          });
        }
      }
      return;
    }

    const created = await this.prisma.notification.create({ data: { userId, channel: "PUSH", type, payload, emailHoldUntil: heldEmail } });
    this.realtimeService.publish(userId, {
      kind: "notification",
      notification: { id: created.id, type: created.type, payload: created.payload, createdAt: created.createdAt.toISOString() },
    });
  }

  /**
   * Una richiesta archiviata con una novità per questo utente torna in
   * "Tutte", a meno che non l'abbia silenziata (richiesta di Luca,
   * docs/changelog/2026-11-10-archiviate-tornano-con-novita.md): archiviarla
   * non deve far perdere un preventivo nuovo o un messaggio. Vale anche per
   * i promemoria. Mai bloccante: se non riesce, la notifica parte lo stesso.
   */
  private async bringBackFromArchive(userId: string, guidedRequestId: string): Promise<void> {
    try {
      await this.prisma.guidedRequestUserState.updateMany({
        where: { userId, guidedRequestId, archivedAt: { not: null }, mutedAt: null },
        data: { archivedAt: null },
      });
    } catch (err) {
      this.logger.error(`Richiesta non tolta dall'archivio: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /**
   * Quale lavoro e con chi, in ogni avviso di un lavoro (collaudo F-16): con
   * più lavori aperti "Il cliente ha annullato un intervento" non diceva
   * quale. Aggiunge `jobLabel` e `who` (il professionista per il cliente, il
   * nome del cliente per il professionista) a chi porta un `bookingId` e non
   * li ha già. Mai bloccante: senza la prenotazione il payload resta com'era.
   */
  private async withJobContext(userId: string, payload: Prisma.InputJsonValue): Promise<Prisma.InputJsonValue> {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return payload;
    const data = payload as Record<string, unknown>;
    if (typeof data.bookingId !== "string" || (data.jobLabel && data.who)) return payload;
    const booking = await this.prisma.booking
      .findUnique({
        where: { id: data.bookingId },
        select: {
          clientId: true,
          recipientName: true,
          client: { select: { name: true, deletedAt: true } },
          professionalProfile: { select: { businessName: true } },
          quote: { select: { guidedRequest: { select: { description: true, category: { select: { label: true } } } } } },
          // Visita di un lavoro ricorrente: il lavoro è quello del preventivo della serie.
          recurringJob: { select: { quote: { select: { guidedRequest: { select: { description: true, category: { select: { label: true } } } } } } } },
        },
      })
      .catch(() => null);
    if (!booking) return payload;
    const bookingQuote = booking.quote ?? booking.recurringJob?.quote ?? null;
    const forClient = booking.clientId === userId;
    const clientName = booking.client.deletedAt ? null : (booking.recipientName ?? booking.client.name)?.trim() || null;
    const who = forClient ? booking.professionalProfile.businessName : clientName;
    const jobLabel = notificationJobLabel(bookingQuote?.guidedRequest.description) ?? bookingQuote?.guidedRequest.category.label ?? null;
    return { ...data, ...(data.jobLabel ? {} : { jobLabel }), ...(data.who || !who ? {} : { who }) } as Prisma.InputJsonValue;
  }

  /** Preferenze di notifica dell'utente, con i valori predefiniti per ciò che non ha scelto (docs/CHANGELOG.md §152). */
  async preferencesOf(userId: string): Promise<NotificationPreferences> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { notificationPrefs: true } });
    return resolveNotificationPreferences(user?.notificationPrefs ?? null);
  }

  /**
   * Spegne (o riaccende) l'email di un avviso dal link in fondo all'email,
   * senza accedere (docs/changelog/2026-10-29-notifiche-email-riassunto-e-notte.md).
   * Tocca solo l'email: la notifica nel sito resta com'era.
   */
  async setEmailOffFromLink(token: string, off?: boolean): Promise<{ label: string; off: boolean }> {
    const read = readEmailOffToken(token);
    if (!read) throw new NotFoundException("Link non valido.");
    const user = await this.prisma.user.findUnique({ where: { id: read.userId }, select: { deletedAt: true, role: true, professionalProfile: { select: { id: true } } } });
    if (!user || user.deletedAt) throw new NotFoundException("Link non valido.");
    const role = user.professionalProfile ? "professional" : "client";
    const prefs = await this.preferencesOf(read.userId);
    let next: NotificationPreferences;
    let label: string;
    let current: boolean;
    if (read.target.kind === "item") {
      const key = read.target.key;
      const item = NOTIFICATION_ITEMS.find((candidate) => candidate.key === key);
      label = item?.[role]?.label ?? item?.admin?.label ?? NOTIFICATION_TOPIC_INFO[item?.topic ?? "account"][role].label;
      current = !notificationItemChannelOn(prefs, key, "email") || (!!item && !prefs.topics[item.topic].email);
      next = withNotificationItemChannel(prefs, key, "email", !off);
    } else {
      label = NOTIFICATION_TOPIC_INFO[read.target.topic][role].label;
      current = !prefs.topics[read.target.topic].email;
      next = JSON.parse(JSON.stringify(prefs)) as NotificationPreferences;
      next.topics[read.target.topic].email = !off;
    }
    if (off === undefined) return { label, off: current };
    await this.prisma.user.update({ where: { id: read.userId }, data: { notificationPrefs: resolveNotificationPreferences(next) } });
    return { label, off };
  }

  async updatePreferences(userId: string, prefs: NotificationPreferences): Promise<NotificationPreferences> {
    const resolved = resolveNotificationPreferences(prefs);
    await this.prisma.user.update({ where: { id: userId }, data: { notificationPrefs: resolved } });
    return resolved;
  }

  /**
   * Solo l'email, senza notifica nel sito: per confermare qualcosa che la
   * persona ha appena fatto e vede già sullo schermo (docs/CHANGELOG.md §346).
   */
  emailOnly(userId: string, type: string, payload: Prisma.InputJsonValue): void {
    void (async () => {
      if (!notificationChannelEnabled(await this.preferencesOf(userId), type, "email")) return;
      this.emailNotification(userId, type, payload);
    })().catch((err: unknown) => {
      this.logger.error(`Email ${type} non inviata: ${err instanceof Error ? err.message : String(err)}`);
    });
  }

  /**
   * Email di un avviso scritta da chi chiama (il riassunto settimanale di
   * "Lavori cercati", docs/changelog/2026-11-18-bacheca-cliente.md): parte solo
   * con l'email di quell'avviso accesa, con "Non ricevere più email come questa".
   */
  async sendOwnEmail(userId: string, type: string, content: Omit<EmailContent, "kind" | "emailOff">): Promise<boolean> {
    const prefs = await this.preferencesOf(userId);
    // Un avviso che si sceglie in un'altra pagina conta solo la sua scelta (email del lunedì in "Lavori cercati").
    const item = notificationItemOf(type);
    const wanted = item?.elsewhere ? notificationItemChannelOn(prefs, item.key, "email") : notificationChannelEnabled(prefs, type, "email");
    if (!wanted) return false;
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: EMAIL_USER_SELECT });
    if (!user?.email || user.deletedAt) return false;
    const emailOff = emailOffFor(userId, type, user);
    await this.emailService.send({ to: user.email, ...renderEmail({ ...content, kind: "notification", emailOff }), ...unsubscribeHeaders(emailOff) });
    return true;
  }

  /**
   * Email che accompagna una notifica (docs/CHANGELOG.md §185): testi in
   * `email/templates/notification-emails.ts`, dati del lavoro caricati qui.
   * Non attesa dal chiamante (un fan-out a più professionisti non deve
   * rallentare la risposta) e mai bloccante: `EmailService.send` non lancia,
   * e senza RESEND_API_KEY logga e basta.
   */
  private emailNotification(userId: string, type: string, payload: Prisma.InputJsonValue): void {
    void (async () => {
      const user = await this.prisma.user.findUnique({ where: { id: userId }, select: EMAIL_USER_SELECT });
      if (!user?.email || user.deletedAt) return;
      const data = payload && typeof payload === "object" && !Array.isArray(payload) ? (payload as Record<string, unknown>) : {};
      const context = { ...(await this.emailContext(data)), name: user.name };
      const content = notificationEmail(type, data, context);
      if (!content) return;
      const calendar = await this.bookingCalendarFor(userId, type, data);
      const emailOff = emailOffFor(userId, type, user);
      await this.emailService.send({
        to: user.email,
        ...renderEmail({ ...(calendar ? withCalendar(content, calendar) : content), emailOff }),
        ...(calendar ? { attachments: [calendar.attachment] } : {}),
        ...unsubscribeHeaders(emailOff),
      });
    })().catch((err: unknown) => {
      this.logger.error(`Email della notifica ${type} non inviata: ${err instanceof Error ? err.message : String(err)}`);
    });
  }

  /**
   * Calendario nelle email di un appuntamento (docs/CHANGELOG.md §235):
   * aggiunge l'evento quando nasce o torna valido, lo toglie quando viene
   * annullato. Solo per chi è davvero cliente o professionista della prenotazione.
   */
  private async bookingCalendarFor(userId: string, type: string, payload: Record<string, unknown>): Promise<BookingCalendar | null> {
    const action = CALENDAR_NOTIFICATION_TYPES[type];
    const bookingId = typeof payload.bookingId === "string" ? payload.bookingId : null;
    if (!action || !bookingId) return null;
    const booking = await this.prisma.booking.findUnique({ where: { id: bookingId }, include: BOOKING_CALENDAR_INCLUDE });
    if (!booking) return null;
    const role = booking.clientId === userId ? "client" : booking.professionalProfile.userId === userId ? "professional" : null;
    if (!role) return null;
    if (action === "add" && booking.status !== "CONFIRMED" && booking.status !== "PENDING") return null;
    // Al professionista serve quel giorno: nulla cambia, niente calendario.
    if (type === "JOB_DAY_SKIP_ANSWERED" && payload.accepted !== true) return null;
    // "update": solo un lavoro su più giorni chiuso prima, con i giorni liberati.
    if (action === "update" && (booking.status !== "COMPLETED" || typeof payload.freedDays !== "string")) return null;
    return bookingCalendar(booking, role, { canceled: action === "cancel" });
  }

  /** Categoria, città, attività e data del lavoro a cui si riferisce il payload. */
  private async emailContext(payload: Record<string, unknown>): Promise<NotificationEmailContext> {
    const id = (key: string) => (typeof payload[key] === "string" ? (payload[key] as string) : null);
    const bookingId = id("bookingId");
    const quoteId = id("quoteId");
    const guidedRequestId = id("guidedRequestId");
    // Il mestiere chiesto, per una richiesta in attesa di un mestiere (docs/changelog/2026-11-17-richieste-in-attesa.md).
    const request = { select: { city: true, description: true, waitingTrade: true, category: { select: { label: true } } } } as const;
    if (bookingId) {
      const booking = await this.prisma.booking.findUnique({
        where: { id: bookingId },
        select: {
          scheduledAt: true,
          professionalProfile: { select: { businessName: true } },
          quote: { select: { guidedRequest: request } },
          recurringJob: { select: { quote: { select: { guidedRequest: request } } } },
        },
      });
      if (booking) {
        const bookingQuote = booking.quote ?? booking.recurringJob?.quote ?? null;
        return {
          ...EMPTY_EMAIL_CONTEXT,
          category: bookingQuote ? (bookingQuote.guidedRequest.waitingTrade ?? bookingQuote.guidedRequest.category.label) : null,
          city: bookingQuote?.guidedRequest.city ?? null,
          businessName: booking.professionalProfile.businessName,
          description: bookingQuote?.guidedRequest.description ?? null,
          when: booking.scheduledAt,
        };
      }
    }
    if (quoteId) {
      const quote = await this.prisma.quote.findUnique({
        where: { id: quoteId },
        select: { estimatedStartDate: true, clientProposedDate: true, professionalProfile: { select: { businessName: true } }, guidedRequest: request },
      });
      if (quote) {
        return {
          ...EMPTY_EMAIL_CONTEXT,
          category: quote.guidedRequest.waitingTrade ?? quote.guidedRequest.category.label,
          city: quote.guidedRequest.city,
          businessName: quote.professionalProfile.businessName,
          description: quote.guidedRequest.description,
          when: quote.estimatedStartDate,
          proposedWhen: quote.clientProposedDate,
        };
      }
    }
    if (guidedRequestId) {
      const guidedRequest = await this.prisma.guidedRequest.findUnique({ where: { id: guidedRequestId }, ...request });
      const professionalProfileId = id("professionalProfileId");
      const professional = professionalProfileId
        ? await this.prisma.professionalProfile.findUnique({ where: { id: professionalProfileId }, select: { businessName: true } })
        : null;
      if (guidedRequest) {
        return {
          ...EMPTY_EMAIL_CONTEXT,
          category: guidedRequest.waitingTrade ?? guidedRequest.category.label,
          city: guidedRequest.city,
          description: guidedRequest.description,
          businessName: professional?.businessName ?? null,
        };
      }
    }
    return EMPTY_EMAIL_CONTEXT;
  }

  /**
   * Email dei messaggi in chat non letti (docs/CHANGELOG.md §332), una per
   * conversazione: la manda `ChatMessageEmailsService`, che ha già
   * controllato preferenze e notifiche lette. Il link apre la chat giusta.
   */
  async emailChatMessages(
    userId: string,
    input: { type: "TIMELINE_MESSAGE_FROM_CLIENT" | "TIMELINE_MESSAGE_FROM_PROFESSIONAL"; guidedRequestId: string; professionalProfileId: string; count: number },
  ): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: EMAIL_USER_SELECT });
    if (!user?.email || user.deletedAt) return;
    const context = { ...(await this.emailContext({ guidedRequestId: input.guidedRequestId, professionalProfileId: input.professionalProfileId })), name: user.name };
    const emailOff = emailOffFor(userId, input.type, user);
    // Foto del lavoro, come nella lista dei messaggi (docs/changelog/2026-11-03-foto-richiesta-nei-messaggi.md).
    const request = await this.prisma.guidedRequest
      .findUnique({ where: { id: input.guidedRequestId }, select: { photoUrls: true, deletedByClientAt: true, client: { select: { deletedAt: true } } } })
      .catch(() => null);
    const photoUrls = request && !request.deletedByClientAt && !request.client.deletedAt ? request.photoUrls : [];
    await this.emailService.send({
      to: user.email,
      ...renderEmail({ ...chatMessageEmail(input.type, input.count, context, chatUrl(input.type, input), photoUrls), emailOff }),
      ...unsubscribeHeaders(emailOff),
    });
  }

  /**
   * Email rimandate di una persona (docs/changelog/2026-10-29-notifiche-email-riassunto-e-notte.md):
   * con un solo avviso parte la sua email di sempre, con più avvisi un solo
   * riassunto. Si ricontrolla il canale email, che nel frattempo può essere
   * stato spento. Senza avvisi non parte niente.
   */
  async sendHeldEmails(userId: string, rows: HeldEmailRow[], now: Date = new Date()): Promise<void> {
    const prefs = await this.preferencesOf(userId);
    const wanted: HeldEmailRow[] = [];
    for (const row of rows) {
      if (!notificationChannelEnabled(prefs, row.type, "email")) continue;
      // Rimandata alla sera o al mattino: nel frattempo il cliente può aver già fatto la cosa.
      if (!(await this.clientReminderStillDue(userId, row.type, row.payload, now, true))) continue;
      if (!(await this.professionalReminderStillDue(row.type, row.payload))) continue;
      wanted.push(row);
    }
    if (wanted.length === 0) return;
    const [row] = wanted;
    if (row && wanted.length === 1) {
      const thread = isChatMessageType(row.type) ? payloadThread(row.payload as Prisma.InputJsonValue) : null;
      if (isChatMessageType(row.type)) {
        if (thread) await this.emailChatMessages(userId, { type: row.type, ...thread, count: 1 });
      } else {
        this.emailNotification(userId, row.type, row.payload as Prisma.InputJsonValue);
      }
      return;
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: EMAIL_USER_SELECT });
    if (!user?.email || user.deletedAt) return;
    const items: { time: string; subject: string; url?: string }[] = [];
    for (const row of wanted) {
      const data = row.payload && typeof row.payload === "object" && !Array.isArray(row.payload) ? (row.payload as Record<string, unknown>) : {};
      const context = { ...(await this.emailContext(data)), name: user.name };
      const time = formatRomeTime(row.createdAt);
      if (isChatMessageType(row.type)) {
        const thread = payloadThread(row.payload as Prisma.InputJsonValue);
        if (!thread) continue;
        const url = chatUrl(row.type, thread);
        items.push({ time, subject: chatMessageEmail(row.type, 1, context, url).subject, url });
        continue;
      }
      const content = notificationEmail(row.type, data, context);
      if (content) items.push({ time, subject: content.subject, ...(content.cta ? { url: content.cta.url } : {}) });
    }
    if (items.length === 0) return;
    const morning = wallClockNow(now).getUTCHours() < 12;
    const today = wanted.every((r) => NOTIFICATION_MORNING_TYPES.has(r.type));
    // Solo nuove richieste: "Ci sono N richieste nella tua zona" con un pulsante.
    const isUrgent = (r: HeldEmailRow) => Boolean(r.payload && typeof r.payload === "object" && (r.payload as Record<string, unknown>).isUrgent === true);
    const leads = wanted.every((r) => r.type === "NEW_LEAD") ? { urgent: wanted.filter(isUrgent).length } : undefined;
    await this.emailService.send({ to: user.email, ...renderEmail(heldEmailsSummary(items, { name: user.name, morning, today, leads }, frontendUrl())) });
  }

  /**
   * Conferma al cliente che la richiesta è partita (docs/CHANGELOG.md §185),
   * nell'argomento "Le tue richieste" delle preferenze.
   */
  emailRequestSent(clientId: string, input: Omit<Parameters<typeof requestSentEmail>[0], "name">): void {
    void (async () => {
      const user = await this.prisma.user.findUnique({ where: { id: clientId }, select: { email: true, name: true, deletedAt: true } });
      if (!user?.email || user.deletedAt) return;
      if (!notificationChannelEnabled(await this.preferencesOf(clientId), "REQUEST_SENT", "email")) return;
      await this.emailService.send({ to: user.email, ...requestSentEmail({ name: user.name, ...input }) });
    })().catch((err: unknown) => {
      this.logger.error(`Email richiesta inviata non spedita: ${err instanceof Error ? err.message : String(err)}`);
    });
  }

  /**
   * Avviso agli admin che moderano (SUPER e MODERATOR) per ogni nuova
   * segnalazione (docs/CHANGELOG.md §145): per un caso grave (minacce,
   * sicurezza) aspettare che qualcuno apra /admin è troppo.
   */
  emailAdminsNewReport(report: { targetType: ContentReportTargetType | "CONTACT_FORM"; reason: string }): void {
    void (async () => {
      const admins = await this.prisma.user.findMany({
        where: { role: "ADMIN", suspendedAt: null, OR: [{ adminRoles: { isEmpty: true } }, { adminRoles: { hasSome: ["SUPER", "MODERATOR"] } }] },
        select: { email: true },
      });
      const fromContactForm = report.targetType === "CONTACT_FORM";
      const what = report.targetType === "CONTACT_FORM" ? "Contenuto illegale, dal modulo Contatti" : CONTENT_REPORT_TARGET_LABEL[report.targetType];
      const email = adminNewReportEmail({ what, reason: report.reason, fromContactForm });
      await Promise.all(admins.flatMap((admin) => (admin.email ? [this.emailService.send({ to: admin.email, ...email })] : [])));
    })().catch((err: unknown) => {
      this.logger.error(`Email admin nuova segnalazione non inviata: ${err instanceof Error ? err.message : String(err)}`);
    });
  }

  /**
   * Fatto grave segnalato da un cliente: al professionista, subito, perché le sue
   * richieste nuove si fermano (docs/changelog/2026-12-17-segnala-un-fatto-grave.md).
   * "Account e sicurezza": non si spegne (DSA art. 17).
   */
  async emailSeriousIncidentHold(userId: string, input: { kindLabel: string; jobDay: string }): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { email: true, name: true } });
    if (!user?.email) return;
    await this.emailService
      .send({ to: user.email, ...seriousIncidentHoldEmail({ name: user.name, ...input, reviewHours: SERIOUS_INCIDENT_REVIEW_HOURS, holdDays: SERIOUS_INCIDENT_HOLD_DAYS }) })
      .catch((err: unknown) => {
        this.logger.error(`Email fatto grave al professionista non inviata: ${err instanceof Error ? err.message : String(err)}`);
      });
  }

  /**
   * Segnalazione di contenuto illegale dal modulo Contatti, senza account
   * (DSA art. 16 c. 1 e 4, docs/CHANGELOG.md §319): presa in carico a chi
   * scrive e avviso agli admin che moderano.
   */
  emailContactReportReceived(senderEmail: string): void {
    void this.emailService.send({ to: senderEmail, ...contactReportReceivedEmail() }).catch((err: unknown) => {
      this.logger.error(`Email presa in carico segnalazione non inviata: ${err instanceof Error ? err.message : String(err)}`);
    });
    this.emailAdminsNewReport({ targetType: "CONTACT_FORM", reason: "Segnalazione di un contenuto illegale da chi non ha un account" });
  }

  async unreadCount(userId: string): Promise<{ count: number }> {
    const count = await this.prisma.notification.count({ where: { userId, readAt: null } });
    return { count };
  }

  /**
   * Notifiche non lette più recenti, con tipo/payload — a differenza di
   * `unreadCount` (solo il numero per il badge), serve al popup "toast"
   * lato client (richiesta esplicita dell'utente: "Fantastico, hai
   * ricevuto un nuovo preventivo") per sapere COSA è successo, non solo
   * quante cose. Limitate a 20: qui non serve uno storico completo, solo
   * abbastanza per rilevare gli eventi arrivati dall'ultimo controllo.
   */
  async listUnread(userId: string): Promise<{ id: string; type: string; payload: Prisma.JsonValue; createdAt: string }[]> {
    const notifications = await this.prisma.notification.findMany({
      where: { userId, readAt: null },
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    return notifications.map((n) => ({ id: n.id, type: n.type, payload: n.payload, createdAt: n.createdAt.toISOString() }));
  }

  async markAllRead(userId: string): Promise<void> {
    await this.prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
  }

  /**
   * Cronologia completa (lette + non lette), per il pulsante a campanella
   * nell'header — a differenza di `listUnread` (solo non lette, per il
   * popup "toast") qui serve vedere anche gli eventi già letti, come
   * cronologia navigabile. Limitata a 30: stessa scala di lancio già
   * seguita ovunque nel progetto (CLAUDE.md §7), nessuna paginazione.
   */
  async history(userId: string): Promise<{ id: string; type: string; payload: Prisma.JsonValue; createdAt: string; readAt: string | null }[]> {
    const notifications = await this.prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 30,
    });
    return notifications.map((n) => ({
      id: n.id,
      type: n.type,
      payload: n.payload,
      createdAt: n.createdAt.toISOString(),
      readAt: n.readAt ? n.readAt.toISOString() : null,
    }));
  }

  /**
   * Elimina una singola notifica dalla cronologia (richiesta esplicita
   * dell'utente: "dai la possibilità di eliminare quelle notifiche...
   * sia tramite slide sulla notifica che con un piccolo pulsante") — solo
   * la propria, mai quella di un altro utente. Nessuna doppia conferma:
   * a differenza delle azioni distruttive su dati di business (richieste,
   * preventivi), qui si tratta di un record di stato di lettura effimero,
   * non di un dato che documenta un lavoro reale.
   */
  async delete(userId: string, notificationId: string): Promise<void> {
    const notification = await this.prisma.notification.findUnique({ where: { id: notificationId } });
    if (!notification) throw new NotFoundException("Notifica non trovata.");
    if (notification.userId !== userId) throw new ForbiddenException("Questa notifica non è tua.");
    await this.prisma.notification.delete({ where: { id: notificationId } });
  }

  /** Elimina tutte le notifiche dell'utente in un colpo (richiesta esplicita dell'utente). */
  async deleteAll(userId: string): Promise<void> {
    await this.prisma.notification.deleteMany({ where: { userId } });
  }
}
