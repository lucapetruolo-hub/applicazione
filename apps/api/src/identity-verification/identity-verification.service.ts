import { randomUUID } from "node:crypto";
import { BadRequestException, Inject, Injectable, Logger, NotFoundException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { CronExpression } from "@nestjs/schedule";
import type { IdentityVerification, Prisma, PrismaClient, TaxIdCheck } from "@professionisti/database";
import {
  BIOMETRIC_CONSENT_VERSION,
  MANUAL_REVIEW_TIME,
  birthDateFromCodiceFiscale,
  fiscalDataMissing,
  type IdentityDocumentCheck,
  type MyVerificationStatus,
  type RepresentativeVerificationView,
  CLAUSES_VERSION,
  displayPersonName,
} from "@professionisti/shared";
import { PRISMA } from "../prisma/prisma.module";
import { AuditLogService } from "../audit-log/audit-log.service";
import { NotificationsService } from "../notifications/notifications.service";
import { ProfessionalVerificationService } from "../professional-verification/professional-verification.service";
import { publicVisibilityMissing } from "../professional-fiscal/public-visibility";
import { onlinePaymentsEnabled } from "../job-payments/online-payments-enabled";
import { toTaxIdCheckView } from "../tax-id-check/tax-id-check.service";
import { IdentityProviderError, type IdentityDecision, type IdentityProvider } from "./identity-provider";
import { clauseApprovalNeeded } from "../clause-approval/clause-approval-needed";
import { identityProviderFromEnv, identityVerificationNeeded } from "./identity-provider-env";
import { matchDocumentToFiscal, type ExpectedPerson } from "./identity-match";
import { buildDocumentCheck, documentFingerprint } from "./document-check";
import { verificationValidUntil } from "./validity";
import { parseRepresentativeLinkToken, representativeLinkToken, representativeLinkTokenUntil, representativeLinkValid } from "./representative-link-token";
import { cardCanBeGiven, hasLaunched, launchDate } from "../subscriptions/subscription-rules";
import { ScheduledJob } from "../common/scheduled-job";

export { VERIFICATION_VALID_YEARS, verificationValidUntil } from "./validity";

/** Tentativi al giorno: ogni verifica ha un costo, e oltre è meglio che ci scriva. */
export const MAX_IDENTITY_ATTEMPTS_PER_DAY = 5;
/** Un link di verifica non ancora usato si riapre per un'ora invece di crearne (e pagarne) un altro. */
const REUSE_SESSION_MS = 50 * 60_000;
/** Mentre si aspetta l'esito, la pagina chiede lo stato al fornitore al massimo ogni 10 secondi. */
const REFRESH_EVERY_MS = 10_000;
/**
 * Fornitore irraggiungibile all'avvio (§256, decisione dell'utente): il
 * tentativo resta "in attesa" con questo stato, senza link. Il controllo
 * periodico riprova e, appena il fornitore risponde, avvisa il professionista.
 */
export const STANDBY_PROVIDER_STATUS = "Standby";
/** Per quanti giorni si riprova un tentativo in attesa o si chiede un esito mai arrivato. */
const FOLLOW_UP_DAYS = 7;
/** Promemoria a chi non ha fatto la verifica: il primo dopo 3 giorni, l'ultimo una settimana dopo. */
const REMINDER_FIRST_AFTER_DAYS = 3;
const REMINDER_AGAIN_AFTER_DAYS = 7;
const MAX_REMINDERS = 2;
const DAY_MS = 24 * 60 * 60_000;
/**
 * Anni dopo l'esito in cui foto, selfie e dati della sessione si cancellano
 * da Didit: il tempo per una contestazione, come Airbnb (decisione di Luca del
 * 15/12/2026, docs/changelog/2026-12-15-documenti-tenuti-3-anni.md; prima 30
 * giorni). Lo dice la Privacy ai punti 5 e 8: cambiarli insieme.
 */
export const PROVIDER_RETENTION_YEARS = 3;
/** Sessione scaduta senza esito: niente da contestare, si cancella dopo 30 giorni. */
const EXPIRED_SESSION_DAYS = 30;
/** Iniziata e mai finita: dopo 60 giorni nessuno la riprende. */
const UNFINISHED_SESSION_DAYS = 60;
/** Sessioni cancellate al massimo per giro: le verifiche vere sono poche. */
const PROVIDER_DELETE_PER_RUN = 100;
/** Email "Completa il profilo": il giorno dopo la creazione del profilo, poi dopo una settimana (finestre di 2 giorni). */
const SETUP_REMINDER_WINDOWS: [number, number][] = [
  [1, 3],
  [7, 9],
];
/**
 * Senza la carta per l'abbonamento lo stesso avviso parte il giorno dopo e
 * dopo 3 giorni (docs/changelog/2026-10-30-iscrizione-carta-solida.md).
 */
/** Avviso della data del lancio solo a chi è iscritto da almeno 5 giorni: prima valgono i promemoria della carta. */
const LAUNCH_NOTICE_MIN_AGE_DAYS = 5;
const CARD_REMINDER_WINDOWS: [number, number][] = [
  [1, 3],
  [3, 5],
];

export type ProfileSetupItem = "CARD" | "SEARCH" | "QUOTES" | "ONLINE_PAYMENTS";

/**
 * Cosa manca ancora, nello stesso ordine di "Completa il profilo" in Oggi
 * (docs/CHANGELOG.md §261). I pagamenti online contano solo dove sono attivi.
 */
export function profileSetupMissing(status: Pick<MyVerificationStatus, "publicVisible" | "canSendQuotes">, stripeVerified: boolean, paymentsOn: boolean): ProfileSetupItem[] {
  const missing: ProfileSetupItem[] = [];
  if (!status.publicVisible) missing.push("SEARCH");
  if (!status.canSendQuotes) missing.push("QUOTES");
  // I pagamenti online si sbloccano solo dopo la verifica dell'identità (§262).
  if (paymentsOn && status.canSendQuotes && !stripeVerified) missing.push("ONLINE_PAYMENTS");
  return missing;
}

/** Va mandata l'email "Completa il profilo"? Una nella prima finestra, una nella seconda, mai due a meno di 5 giorni. */
export function setupReminderDue(input: { profileCreatedAt: Date; sent: number; lastSentAt: Date | null; now: Date; cardMissing?: boolean }): boolean {
  const age = (input.now.getTime() - input.profileCreatedAt.getTime()) / DAY_MS;
  const windows = input.cardMissing ? CARD_REMINDER_WINDOWS : SETUP_REMINDER_WINDOWS;
  const window = windows.findIndex(([from, to]) => age >= from && age < to);
  if (window < 0 || input.sent > window) return false;
  const gapDays = input.cardMissing ? 1.5 : 5;
  return !input.lastSentAt || input.now.getTime() - input.lastSentAt.getTime() >= gapDays * DAY_MS;
}

const ROME_PARTS = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Rome", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", hourCycle: "h23" });

/** Ora di Roma meno ora UTC, in millisecondi, in quell'istante (+1 o +2 ore). */
function romeOffsetMs(at: Date): number {
  const parts = Object.fromEntries(ROME_PARTS.formatToParts(at).map((p) => [p.type, Number(p.value)]));
  return Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour!, parts.minute!, parts.second!) - Math.floor(at.getTime() / 1000) * 1000;
}

/**
 * Mezzanotte di oggi a Roma: i tentativi "di oggi" si contano dal giorno di
 * calendario, non dalle ultime 24 ore (segnalazione dell'utente,
 * docs/CHANGELOG.md §276: 5 tentativi tra ieri e oggi bloccavano già).
 */
export function startOfRomeDay(now: Date): Date {
  const local = new Date(now.getTime() + romeOffsetMs(now));
  const midnightWall = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  // Lo scarto di mezzanotte può differire da quello di adesso nei giorni del cambio d'ora.
  return new Date(midnightWall - romeOffsetMs(new Date(midnightWall - romeOffsetMs(now))));
}

export const isStandby = (row: Pick<IdentityVerification, "status" | "providerStatus" | "sessionUrl"> | null): boolean =>
  !!row && row.status === "STARTED" && row.providerStatus === STANDBY_PROVIDER_STATUS && !row.sessionUrl;

/** Va mandato un promemoria? Al massimo due: dopo 3 giorni dall'iscrizione, poi dopo un'altra settimana. */
export function reminderDue(input: { profileCreatedAt: Date; sent: number; lastSentAt: Date | null; now: Date }): boolean {
  if (input.sent >= MAX_REMINDERS) return false;
  if (input.now.getTime() - input.profileCreatedAt.getTime() < REMINDER_FIRST_AFTER_DAYS * DAY_MS) return false;
  if (input.sent === 0 || !input.lastSentAt) return true;
  return input.now.getTime() - input.lastSentAt.getTime() >= REMINDER_AGAIN_AFTER_DAYS * DAY_MS;
}

const UNCLEAR_REASON =
  "Non siamo riusciti a confermare il documento. Rifai la verifica con un documento valido, inquadrato per intero, con buona luce e senza riflessi.";

export const SANDBOX_BADGE_REASON = "Il bollino era stato dato con una verifica di prova: rifai la verifica con documento e selfie.";
export const EXPIRED_BADGE_REASON = "Il documento della tua verifica è scaduto: rifalla con un documento valido. Intanto puoi continuare a inviare preventivi.";
/** Esito positivo fermato: lo legge il professionista mentre aspetta. */
const DUPLICATE_DOCUMENT_REASON = `Questo documento risulta già su un altro account: lo controlla una persona del nostro team prima di darti il bollino, ${MANUAL_REVIEW_TIME}.`;
const DECLINED_REASON =
  "Il documento o il selfie non sono stati accettati. Usa un documento valido e non scaduto, con buona luce e senza riflessi, e riprova.";

/** Avviso "il documento sta per scadere" (§338). */
export const EXPIRY_REMINDER_DAYS = 30;

export type BadgeOverTime = "KEEP" | "REMIND" | "REVOKE_SANDBOX" | "REVOKE_EXPIRED";

/**
 * Badge "Verificato" nel tempo (decisione dell'utente, docs/CHANGELOG.md
 * §338), con le chiavi vere del fornitore: senza una verifica approvata non
 * di prova il bollino cade; alla scadenza del documento (o dopo 5 anni senza
 * data) cade anche lui, con un avviso 30 giorni prima.
 */
export function badgeOverTime(
  approved: Pick<IdentityVerification, "decidedAt" | "createdAt" | "documentExpiresAt" | "expiryRemindedAt"> | null,
  now: Date,
): BadgeOverTime {
  if (!approved) return "REVOKE_SANDBOX";
  const validUntil = verificationValidUntil(approved);
  if (now.getTime() >= validUntil.getTime()) return "REVOKE_EXPIRED";
  if (!approved.expiryRemindedAt && validUntil.getTime() - now.getTime() <= EXPIRY_REMINDER_DAYS * DAY_MS) return "REMIND";
  return "KEEP";
}

/** "AAAA-MM-GG" del fornitore → fine di quel giorno in Italia (il documento vale tutto il giorno). */
export function documentExpiry(value: string | null | undefined): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T23:59:59.000Z`);
  return Number.isNaN(date.getTime()) ? null : new Date(date.getTime() - 2 * 60 * 60_000);
}

const FISCAL_INCLUDE = { taxIdChecks: true, representative: true } satisfies Prisma.ProfessionalFiscalProfileInclude;
type FiscalWithChecks = Prisma.ProfessionalFiscalProfileGetPayload<{ include: typeof FISCAL_INCLUDE }>;
const PROFILE_SELECT = {
  id: true,
  userId: true,
  businessName: true,
  isDemo: true,
  verified: true,
  identityExpiredAt: true,
  clausesApprovedVersion: true,
  clausesApprovedAt: true,
  deletedAt: true,
  fiscalProfile: { include: FISCAL_INCLUDE },
} satisfies Prisma.ProfessionalProfileSelect;
type LoadedProfile = Prisma.ProfessionalProfileGetPayload<{ select: typeof PROFILE_SELECT }>;

/**
 * Verifica di documento e selfie (docs/CHANGELOG.md §253, decisioni
 * dell'utente del 14/10/2026): obbligatoria prima di inviare preventivi,
 * sostituisce la verifica manuale di /admin/verifiche (nessun caso passa
 * all'admin, §255). Il confronto è con il codice fiscale e i dati fiscali (per le
 * aziende con il legale rappresentante). Foto e selfie restano al fornitore.
 */
/** Quello che serve a "Completa il profilo" per dire cosa manca. */
const SETUP_PROFILE_SELECT = {
  id: true,
  userId: true,
  createdAt: true,
  isDemo: true,
  verified: true,
  identityExpiredAt: true,
  clausesApprovedVersion: true,
  clausesApprovedAt: true,
  fiscalProfile: { include: FISCAL_INCLUDE },
  subscription: { select: { status: true, stripeSubscriptionId: true } },
} satisfies Prisma.ProfessionalProfileSelect;
type SetupProfile = Prisma.ProfessionalProfileGetPayload<{ select: typeof SETUP_PROFILE_SELECT }>;

/** Mesi gratis senza la carta, quando si può già dare. */
const setupCardMissing = (profile: Pick<SetupProfile, "subscription">): boolean =>
  cardCanBeGiven() && profile.subscription?.status === "TRIALING" && !profile.subscription.stripeSubscriptionId;

@Injectable()
export class IdentityVerificationService {
  private readonly logger = new Logger(IdentityVerificationService.name);
  private readonly provider: IdentityProvider | null;

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly auditLogService: AuditLogService,
    private readonly notificationsService: NotificationsService,
    private readonly professionalVerificationService: ProfessionalVerificationService,
  ) {
    this.provider = identityProviderFromEnv();
  }

  private frontendUrl(): string {
    return process.env.FRONTEND_URL ?? "http://localhost:3000";
  }

  private async loadMine(userId: string) {
    const profile = await this.prisma.professionalProfile.findUnique({ where: { userId }, select: PROFILE_SELECT });
    if (!profile || profile.deletedAt) throw new NotFoundException("Completa prima il tuo profilo professionista.");
    return profile;
  }

  /**
   * Profilo dal link del legale rappresentante (collaudo E-03, M-07): solo
   * per un'azienda, con la firma giusta per il legale rappresentante di oggi.
   */
  private async loadForRepresentative(token: string) {
    const parsed = parseRepresentativeLinkToken(token);
    const invalid = new NotFoundException("Questo link non vale più: chiedi all'azienda di mandartene uno nuovo.");
    if (!parsed) throw invalid;
    const profile = await this.prisma.professionalProfile.findUnique({ where: { id: parsed.profileId }, select: PROFILE_SELECT });
    const rep = profile?.fiscalProfile?.entityType === "BUSINESS" ? profile.fiscalProfile.representative : null;
    if (!profile || profile.deletedAt || !rep || !representativeLinkValid(parsed, rep)) throw invalid;
    return profile;
  }

  private latest(professionalProfileId: string): Promise<IdentityVerification | null> {
    return this.prisma.identityVerification.findFirst({ where: { professionalProfileId }, orderBy: { createdAt: "desc" } });
  }

  async myStatus(userId: string): Promise<MyVerificationStatus> {
    return this.statusFor(await this.loadMine(userId));
  }

  private async statusFor(profile: LoadedProfile): Promise<MyVerificationStatus> {
    let latest = await this.latest(profile.id);
    // Di ritorno dalla pagina del fornitore il webhook può non essere ancora arrivato.
    if (latest && this.provider && !isStandby(latest) && (latest.status === "STARTED" || latest.status === "PROCESSING") && Date.now() - latest.updatedAt.getTime() > REFRESH_EVERY_MS) {
      latest = await this.refresh(latest).catch((error) => {
        this.logger.warn(`Stato della verifica non aggiornato: ${String(error)}`);
        return latest;
      });
    }
    const fresh =
      latest && latest.status === "APPROVED" ? ((await this.prisma.professionalProfile.findUnique({ where: { id: profile.id }, select: PROFILE_SELECT })) ?? profile) : profile;
    return this.buildStatus(fresh, latest);
  }

  /**
   * Link da mandare al legale rappresentante (collaudo E-03, M-07): la
   * verifica la fa lui dal suo telefono e il consenso al volto lo dà lui.
   */
  async representativeLink(userId: string): Promise<{ url: string; expiresAt: string; name: string }> {
    const profile = await this.loadMine(userId);
    const rep = profile.fiscalProfile?.entityType === "BUSINESS" ? profile.fiscalProfile.representative : null;
    if (!rep) throw new BadRequestException("Il link serve solo alle aziende: indica prima il legale rappresentante nei dati fiscali.");
    const status = this.buildStatus(profile, await this.latest(profile.id));
    if (status.verified) throw new BadRequestException("Il tuo profilo è già verificato.");
    if (!status.identity.available || (!status.identity.canStart && !status.identity.standby)) {
      throw new BadRequestException(status.identity.blockedReason ?? "La verifica non si può ancora fare.");
    }
    const createdAt = new Date();
    const { token, expiresAt } = representativeLinkToken(profile.id, rep, createdAt);
    // Si rimostra dopo un ricaricamento finché vale (docs/changelog/2026-12-15-verifica-legale-pagina-ferma.md).
    await this.prisma.fiscalRepresentative.update({ where: { id: rep.id }, data: { linkCreatedAt: createdAt, linkExpiresAt: expiresAt } });
    await this.auditLogService.record({
      entityType: "IdentityVerification",
      entityId: profile.id,
      fieldName: "representativeLink",
      newValue: expiresAt.toISOString(),
      changedByUserId: userId,
      reason: "Link per la verifica dell'identità creato per il legale rappresentante.",
    });
    return { url: this.representativeLinkUrl(token), expiresAt: expiresAt.toISOString(), name: displayPersonName(`${rep.firstName} ${rep.lastName}`) };
  }

  private representativeLinkUrl(token: string): string {
    return `${this.frontendUrl()}/verifica-legale/${token}`;
  }

  /** Cosa vede il legale rappresentante aprendo il link: chi è, per quale azienda e a che punto è la verifica. */
  async representativeStatus(token: string): Promise<RepresentativeVerificationView> {
    const profile = await this.loadForRepresentative(token);
    const status = await this.statusFor(profile);
    const rep = profile.fiscalProfile!.representative!;
    return {
      businessName: profile.fiscalProfile?.businessName || profile.businessName,
      representativeName: displayPersonName(`${rep.firstName} ${rep.lastName}`),
      verified: status.verified,
      identity: {
        available: status.identity.available,
        status: status.identity.status,
        reason: status.identity.reason,
        standby: status.identity.standby,
        canStart: status.identity.canStart,
        blockedReason: status.identity.blockedReason,
        manualAvailable: status.identity.manualAvailable,
        manualReview: status.identity.manualReview,
      },
    };
  }

  /** Il legale rappresentante spunta il consenso sul suo telefono e inizia. */
  async representativeStart(token: string, manualReview = false): Promise<{ url: string | null; standby: boolean }> {
    const profile = await this.loadForRepresentative(token);
    const rep = profile.fiscalProfile!.representative!;
    return this.startFor(profile, {
      actorUserId: null,
      callbackPath: `/verifica-legale/${token}?ritorno=1`,
      consentReason: manualReview
        ? `Controllo a mano chiesto da ${rep.firstName} ${rep.lastName}, legale rappresentante, dal link ricevuto dall'azienda.`
        : `Consenso al confronto del selfie dato da ${rep.firstName} ${rep.lastName}, legale rappresentante, dal link ricevuto dall'azienda.`,
      manualReview,
    });
  }

  private buildStatus(
    profile: {
      id: string;
      isDemo: boolean;
      verified: boolean;
      identityExpiredAt: Date | null;
      clausesApprovedVersion: string | null;
      clausesApprovedAt: Date | null;
      fiscalProfile: FiscalWithChecks | null;
    },
    latest: IdentityVerification | null,
  ): MyVerificationStatus {
    const representative = profile.fiscalProfile?.entityType === "BUSINESS" ? profile.fiscalProfile.representative : null;
    const fiscal = profile.fiscalProfile;
    const fiscalMissing = fiscalDataMissing(fiscal);
    const fiscalDataComplete = fiscalMissing.length === 0;
    const checks: TaxIdCheck[] = fiscal?.taxIdChecks ?? [];
    const taxIdState: MyVerificationStatus["taxIdState"] = checks.some((c) => c.status === "INVALID")
      ? "TO_FIX"
      : checks.length === 0
        ? "NOT_NEEDED"
        : checks.some((c) => c.status === "PENDING")
          ? "CHECKING"
          : "OK";
    // Badge tolto dopo una verifica approvata (dati cambiati, documento scaduto, prova): si ricomincia.
    const status = profile.verified ? "APPROVED" : latest?.status === "APPROVED" ? "NOT_STARTED" : (latest?.status ?? "NOT_STARTED");
    const available = this.provider !== null;
    const blockedReason = profile.verified
      ? null
      : !available
        ? "La verifica dell'identità non è ancora attiva: ti avvisiamo noi quando puoi farla."
        : !fiscalDataComplete
          ? "Completa prima i dati fiscali: li confrontiamo con il tuo documento."
          : taxIdState === "TO_FIX"
            ? "Correggi prima il codice fiscale o la partita IVA nei dati fiscali."
            : status === "PROCESSING"
              ? "Stiamo aspettando l'esito della verifica che hai appena fatto."
              : status === "NEEDS_REVIEW"
                ? `Stiamo controllando a mano il tuo documento: ti avvisiamo noi, ${MANUAL_REVIEW_TIME}.`
                : null;
    return {
      isBusiness: fiscal?.entityType === "BUSINESS",
      representativeName: representative ? displayPersonName(`${representative.firstName} ${representative.lastName}`) || null : null,
      // Un link già usato per una verifica approvata non si rimostra: dopo il
      // bollino tolto restava "Link creato il 15 dicembre" invece di uno nuovo
      // (docs/changelog/2026-12-22-bollino-tolto-nome-maiuscole.md).
      representativeLink:
        representative?.linkCreatedAt &&
        representative.linkExpiresAt &&
        representative.linkExpiresAt.getTime() > Date.now() &&
        !profile.verified &&
        !(latest?.status === "APPROVED" && latest.createdAt >= representative.linkCreatedAt)
          ? {
              url: this.representativeLinkUrl(representativeLinkTokenUntil(profile.id, representative, representative.linkExpiresAt)),
              createdAt: representative.linkCreatedAt.toISOString(),
              expiresAt: representative.linkExpiresAt.toISOString(),
            }
          : null,
      fiscalDataComplete,
      fiscalMissing,
      taxIdState,
      taxIdChecks: checks.map(toTaxIdCheckView),
      identity: {
        available,
        status,
        reason: profile.verified ? null : (latest?.reason ?? null),
        updatedAt: latest?.updatedAt.toISOString() ?? null,
        standby: !profile.verified && isStandby(latest),
        canStart: !profile.verified && blockedReason === null,
        blockedReason,
        renewal: !profile.verified && !!profile.identityExpiredAt,
        manualAvailable: available && this.provider!.manualAvailable,
        manualReview: !profile.verified && !!latest?.manualReview,
      },
      verified: profile.verified,
      publicVisible: !publicVisibilityMissing({
        isDemo: profile.isDemo,
        fiscalProfile: fiscal ? { fiscalDataCompleteAt: fiscal.fiscalDataCompleteAt, taxIdChecks: checks.filter((c) => c.status === "INVALID") } : null,
      }),
      canSendQuotes: !identityVerificationNeeded(profile),
      // Clausole pesanti dei Termini (docs/changelog/2026-12-23-clausole-da-approvare.md).
      clauses: {
        needed: clauseApprovalNeeded(profile, fiscal?.entityType),
        approvedAt: profile.clausesApprovedVersion === CLAUSES_VERSION ? (profile.clausesApprovedAt?.toISOString() ?? null) : null,
      },
    };
  }

  /**
   * Avvia (o riprende) la verifica. Se il fornitore non risponde il tentativo
   * resta in attesa (`standby`): niente errore, il professionista viene
   * avvisato con una notifica e un'email appena può continuare.
   */
  async start(userId: string, manualReview = false): Promise<{ url: string | null; standby: boolean }> {
    return this.startFor(await this.loadMine(userId), {
      actorUserId: userId,
      callbackPath: "/dashboard/verifica-identita?ritorno=1",
      consentReason: manualReview ? "Controllo a mano chiesto, senza confronto del volto." : null,
      manualReview,
    });
  }

  /**
   * `manualReview`: controllo a mano senza riconoscimento del volto, come
   * Airbnb (docs/changelog/2026-12-10-verifica-a-mano.md): nessun consenso
   * biometrico, flusso Didit a parte che finisce sempre a una persona.
   */
  private async startFor(
    profile: LoadedProfile,
    options: { actorUserId: string | null; callbackPath: string; consentReason: string | null; manualReview?: boolean },
  ): Promise<{ url: string | null; standby: boolean }> {
    const manualReview = options.manualReview === true;
    const latest = await this.latest(profile.id);
    const status = this.buildStatus(profile, latest);
    if (!status.identity.canStart || !this.provider) {
      throw new BadRequestException(status.identity.blockedReason ?? "Il tuo profilo è già verificato.");
    }
    if (manualReview && !this.provider.manualAvailable) {
      throw new BadRequestException("Il controllo a mano non è ancora attivo: fai la verifica con il selfie oppure scrivici dalla pagina Contatti.");
    }
    // Si riprende un tentativo solo se è della stessa strada (selfie o a mano).
    if (latest && isStandby(latest) && latest.manualReview === manualReview) {
      const url = await this.resumeStandby(latest, options.callbackPath);
      return { url, standby: url === null };
    }
    if (latest?.status === "STARTED" && latest.manualReview === manualReview && latest.sessionUrl && Date.now() - latest.updatedAt.getTime() < REUSE_SESSION_MS) {
      return { url: latest.sessionUrl, standby: false };
    }
    const attemptsToday = await this.prisma.identityVerification.count({ where: { professionalProfileId: profile.id, createdAt: { gte: startOfRomeDay(new Date()) } } });
    // Nelle prove con Didit le verifiche non costano: nessun limite (docs/CHANGELOG.md §276).
    if (!this.provider.sandbox && attemptsToday >= MAX_IDENTITY_ATTEMPTS_PER_DAY) {
      throw new BadRequestException(`Hai già fatto ${MAX_IDENTITY_ATTEMPTS_PER_DAY} tentativi oggi: riprova domani, oppure scrivici dalla pagina Contatti e ti aiutiamo.`);
    }
    const { session, error: sessionError } = await this.createSessionWithError(profile.id, options.callbackPath, manualReview);
    const row = await this.prisma.identityVerification.create({
      data: {
        professionalProfileId: profile.id,
        provider: this.provider.name,
        // In attesa: un id provvisorio, sostituito da quello vero appena il fornitore risponde.
        providerSessionId: session?.sessionId ?? `standby-${randomUUID()}`,
        sessionUrl: session?.url ?? null,
        providerStatus: session ? null : STANDBY_PROVIDER_STATUS,
        biometricConsentAt: manualReview ? null : new Date(),
        biometricConsentVersion: manualReview ? null : BIOMETRIC_CONSENT_VERSION,
        manualReview,
        sandbox: this.provider.sandbox,
      },
    });
    await this.auditLogService.record({
      entityType: "IdentityVerification",
      entityId: row.id,
      fieldName: manualReview ? "manualReview" : "biometricConsent",
      newValue: manualReview ? "sì" : BIOMETRIC_CONSENT_VERSION,
      changedByUserId: options.actorUserId,
      reason:
        (options.consentReason ?? "Consenso al confronto del selfie.") +
        // Il motivo del fornitore, per capirlo dall'Admin senza aprire i log
        // (docs/changelog/2026-12-15-motivo-didit-e-controllo-flussi.md).
        (session ? " Verifica avviata." : ` Verifica in attesa, il servizio non risponde${sessionError ? `: ${sessionError}` : ""}.`),
    });
    return { url: session?.url ?? null, standby: !session };
  }

  private async createSession(professionalProfileId: string, callbackPath = "/dashboard/verifica-identita?ritorno=1", manualReview = false): Promise<{ sessionId: string; url: string } | null> {
    return (await this.createSessionWithError(professionalProfileId, callbackPath, manualReview)).session;
  }

  /** Come `createSession`, con il motivo del fornitore se non va (per il registro azioni). */
  private async createSessionWithError(
    professionalProfileId: string,
    callbackPath = "/dashboard/verifica-identita?ritorno=1",
    manualReview = false,
  ): Promise<{ session: { sessionId: string; url: string } | null; error: string | null }> {
    if (!this.provider) return { session: null, error: null };
    const fiscal = await this.prisma.professionalFiscalProfile.findUnique({ where: { professionalProfileId }, include: FISCAL_INCLUDE });
    const expected = expectedPerson(fiscal);
    try {
      const session = await this.provider.createSession({
        reference: professionalProfileId,
        expected: { firstName: expected.firstName, lastName: expected.lastName, dateOfBirth: expected.dateOfBirth },
        callbackUrl: `${this.frontendUrl()}${callbackPath}`,
        manualReview,
      });
      return { session, error: null };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Sessione di verifica non creata${manualReview ? " (controllo a mano)" : ""}, resta in attesa: ${message}`);
      return { session: null, error: message };
    }
  }

  /** Riprova un tentativo in attesa: torna il link se il fornitore ora risponde, altrimenti null. */
  private async resumeStandby(row: IdentityVerification, callbackPath?: string): Promise<string | null> {
    const session = await this.createSession(row.professionalProfileId, callbackPath, row.manualReview);
    if (!session) return null;
    await this.prisma.identityVerification.update({
      where: { id: row.id },
      data: { providerSessionId: session.sessionId, sessionUrl: session.url, providerStatus: null },
    });
    return session.url;
  }

  /**
   * Controllo periodico (§256): riprende i tentativi in attesa quando il
   * fornitore torna e avvisa il professionista; chiede l'esito delle
   * verifiche finite il cui webhook non è arrivato (l'esito, positivo o no,
   * arriva comunque con una notifica e un'email).
   */
  @ScheduledJob(CronExpression.EVERY_10_MINUTES)
  async followUp(now: Date = new Date()): Promise<void> {
    if (!this.provider) return;
    const since = new Date(now.getTime() - FOLLOW_UP_DAYS * DAY_MS);
    const waiting = await this.prisma.identityVerification.findMany({
      where: { status: "STARTED", providerStatus: STANDBY_PROVIDER_STATUS, sessionUrl: null, createdAt: { gte: since } },
      orderBy: { createdAt: "asc" },
      take: 20,
      include: { professionalProfile: { select: { userId: true, verified: true, deletedAt: true } } },
    });
    for (const row of waiting) {
      if (row.professionalProfile.verified || row.professionalProfile.deletedAt) continue;
      const url = await this.resumeStandby(row);
      // Il fornitore non risponde ancora: inutile insistere con gli altri.
      if (!url) break;
      await this.notificationsService.notify(row.professionalProfile.userId, "IDENTITY_VERIFICATION_READY", {});
    }

    // Finite ma senza esito, e iniziate nelle ultime 24 ore (il professionista
    // può aver finito sul telefono senza tornare alla pagina).
    const quietSince = new Date(now.getTime() - 10 * 60_000);
    const processing = await this.prisma.identityVerification.findMany({
      // Anche i controlli a mano in corso: se il webhook della decisione si perde, l'esito arriva lo stesso.
      where: { status: { in: ["PROCESSING", "NEEDS_REVIEW"] }, createdAt: { gte: since }, updatedAt: { lte: quietSince } },
      orderBy: { updatedAt: "asc" },
      take: 50,
    });
    const started = await this.prisma.identityVerification.findMany({
      where: { status: "STARTED", sessionUrl: { not: null }, createdAt: { gte: new Date(now.getTime() - DAY_MS) }, updatedAt: { lte: quietSince } },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    for (const row of [...processing, ...started]) {
      await this.refresh(row).catch((error) => this.logger.warn(`Esito della verifica non ancora disponibile: ${String(error)}`));
    }
  }

  /**
   * Cancella da Didit foto, selfie e dati delle sessioni con un esito da più
   * di 3 anni (PROVIDER_RETENTION_YEARS), quelle senza esito dopo 30 o 60
   * giorni, e subito quelle degli account chiusi
   * (come richiesta di cancellazione della persona). Da noi resta solo
   * l'esito. Una sessione non cancellata (Didit fermo) si riprova il giorno dopo.
   */
  @ScheduledJob("30 4 * * *", { timeZone: "Europe/Rome" })
  async deleteFromProvider(now: Date = new Date()): Promise<number> {
    if (!this.provider) return 0;
    const before = new Date(now);
    before.setUTCFullYear(before.getUTCFullYear() - PROVIDER_RETENTION_YEARS);
    const expiredBefore = new Date(now.getTime() - EXPIRED_SESSION_DAYS * DAY_MS);
    const unfinishedBefore = new Date(now.getTime() - UNFINISHED_SESSION_DAYS * DAY_MS);
    const rows = await this.prisma.identityVerification.findMany({
      where: {
        providerDeletedAt: null,
        provider: this.provider.name,
        OR: [
          { professionalProfile: { OR: [{ deletedAt: { not: null } }, { user: { deletedAt: { not: null } } }] } },
          { status: { in: ["APPROVED", "DECLINED"] }, OR: [{ decidedAt: { lte: before } }, { decidedAt: null, updatedAt: { lte: before } }] },
          { status: "EXPIRED", updatedAt: { lte: expiredBefore } },
          { status: { in: ["STARTED", "PROCESSING"] }, updatedAt: { lte: unfinishedBefore } },
        ],
      },
      orderBy: { createdAt: "asc" },
      take: PROVIDER_DELETE_PER_RUN,
      select: { id: true, providerSessionId: true, professionalProfile: { select: { deletedAt: true, user: { select: { deletedAt: true } } } } },
    });
    let deleted = 0;
    for (const row of rows) {
      const closed = !!row.professionalProfile.deletedAt || !!row.professionalProfile.user.deletedAt;
      try {
        // In attesa del servizio: la sessione da Didit non è mai nata.
        if (!row.providerSessionId.startsWith("standby-")) await this.provider.deleteSession(row.providerSessionId, closed);
      } catch (error) {
        this.logger.warn(`Verifica ${row.id} non cancellata dal fornitore: ${String(error)}`);
        // Il fornitore non risponde: inutile insistere con le altre.
        break;
      }
      await this.prisma.identityVerification.update({ where: { id: row.id }, data: { providerDeletedAt: now } });
      deleted += 1;
    }
    return deleted;
  }

  /** Promemoria a chi non ha ancora fatto la verifica (§256): notifica ed email, al massimo due. */
  @ScheduledJob("0 10 * * *", { timeZone: "Europe/Rome" })
  async remindUnverified(now: Date = new Date()): Promise<void> {
    if (!this.provider) return;
    const profiles = await this.prisma.professionalProfile.findMany({
      where: {
        verified: false,
        // Documento scaduto: ha già il suo avviso, e può continuare a lavorare (§338).
        identityExpiredAt: null,
        isDemo: false,
        deletedAt: null,
        invitePendingAt: null,
        suspendedAt: null,
        user: { suspendedAt: null },
        createdAt: { lte: new Date(now.getTime() - REMINDER_FIRST_AFTER_DAYS * DAY_MS) },
      },
      select: { id: true, userId: true, createdAt: true },
      take: 200,
    });
    for (const profile of profiles) {
      const latest = await this.latest(profile.id);
      // Esito in arrivo o in attesa del servizio: c'è già chi lo avvisa.
      if (latest && (latest.status === "PROCESSING" || isStandby(latest))) continue;
      const sent = await this.prisma.notification.findMany({
        where: { userId: profile.userId, type: "IDENTITY_VERIFICATION_REMINDER" },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true },
      });
      if (!reminderDue({ profileCreatedAt: profile.createdAt, sent: sent.length, lastSentAt: sent[0]?.createdAt ?? null, now })) continue;
      await this.notificationsService.notify(profile.userId, "IDENTITY_VERIFICATION_REMINDER", {});
    }
  }

  /**
   * Badge nel tempo (§338), ogni mattina e solo con le chiavi vere del
   * fornitore: in prova le verifiche sono tutte di prova e il bollino resta.
   */
  @ScheduledJob("0 9 * * *", { timeZone: "Europe/Rome" })
  async checkBadgesOverTime(now: Date = new Date()): Promise<void> {
    if (!this.provider || this.provider.sandbox) return;
    const profiles = await this.prisma.professionalProfile.findMany({
      where: { verified: true, isDemo: false, deletedAt: null },
      select: { id: true, userId: true },
      take: 500,
    });
    for (const profile of profiles) {
      const approved = await this.prisma.identityVerification.findFirst({
        where: { professionalProfileId: profile.id, status: "APPROVED", sandbox: false },
        orderBy: { decidedAt: "desc" },
      });
      const outcome = badgeOverTime(approved, now);
      if (outcome === "REVOKE_SANDBOX") {
        await this.professionalVerificationService.revokeOverTime(profile.id, SANDBOX_BADGE_REASON, false);
      } else if (outcome === "REVOKE_EXPIRED") {
        await this.professionalVerificationService.revokeOverTime(profile.id, EXPIRED_BADGE_REASON, true);
      } else if (outcome === "REMIND" && approved) {
        const claimed = await this.prisma.identityVerification.updateMany({ where: { id: approved.id, expiryRemindedAt: null }, data: { expiryRemindedAt: now } });
        if (claimed.count === 1) {
          await this.notificationsService.notify(profile.userId, "IDENTITY_VERIFICATION_EXPIRING", { expiresOn: verificationValidUntil(approved).toISOString() });
        }
      }
    }
  }

  /**
   * Email "Completa il profilo" il giorno dopo l'iscrizione (decisione
   * dell'utente, docs/CHANGELOG.md §261-§262) e di nuovo dopo una settimana,
   * solo se manca ancora qualcosa.
   */
  @ScheduledJob("0 11 * * *", { timeZone: "Europe/Rome" })
  async remindProfileSetup(now: Date = new Date()): Promise<void> {
    const profiles = await this.prisma.professionalProfile.findMany({
      where: {
        isDemo: false,
        deletedAt: null,
        invitePendingAt: null,
        suspendedAt: null,
        user: { suspendedAt: null },
        createdAt: { lte: new Date(now.getTime() - SETUP_REMINDER_WINDOWS[0]![0] * DAY_MS), gt: new Date(now.getTime() - SETUP_REMINDER_WINDOWS[SETUP_REMINDER_WINDOWS.length - 1]![1] * DAY_MS) },
      },
      select: SETUP_PROFILE_SELECT,
      take: 200,
    });
    for (const profile of profiles) {
      const sent = await this.prisma.notification.findMany({
        where: { userId: profile.userId, type: "PROFILE_SETUP_REMINDER" },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true },
      });
      const cardMissing = setupCardMissing(profile);
      if (!setupReminderDue({ profileCreatedAt: profile.createdAt, sent: sent.length, lastSentAt: sent[0]?.createdAt ?? null, now, cardMissing })) continue;
      const missing = await this.missingFor(profile);
      if (missing.length === 0) continue;
      await this.notificationsService.notify(profile.userId, "PROFILE_SETUP_REMINDER", { missing });
    }
  }

  /**
   * Il giorno in cui si fissa `LAUNCH_DATE` (scelta di Luca dell'11/12/2026,
   * docs/changelog/2026-12-11-avviso-data-del-lancio.md): ai professionisti già
   * iscritti senza carta un solo avviso "Completa il profilo" con la data di
   * apertura. I promemoria normali contano dai giorni dall'iscrizione, quindi
   * chi si è iscritto prima che la carta si potesse dare non ne riceveva più
   * nessuno, e senza carta non può compilare i dati fiscali (checklist 5bis).
   * Uno per data: se la data cambia, arriva di nuovo. Solo prima del lancio:
   * dopo c'è la pausa "Aggiungi la carta".
   */
  @ScheduledJob("5 11 * * *", { timeZone: "Europe/Rome" })
  async remindCardAtLaunchDate(now: Date = new Date()): Promise<number> {
    const launch = launchDate();
    if (!cardCanBeGiven() || !launch || hasLaunched(now, launch)) return 0;
    // Il giorno di Roma: `LAUNCH_DATE` è la mezzanotte italiana, in UTC sarebbe il giorno prima.
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" }).format(launch);
    const profiles = await this.prisma.professionalProfile.findMany({
      where: {
        isDemo: false,
        deletedAt: null,
        invitePendingAt: null,
        suspendedAt: null,
        user: { suspendedAt: null, deletedAt: null },
        // I nuovi hanno già i loro promemoria della carta (giorno 1 e 3).
        createdAt: { lte: new Date(now.getTime() - LAUNCH_NOTICE_MIN_AGE_DAYS * DAY_MS) },
        subscription: { status: "TRIALING", stripeSubscriptionId: null },
      },
      select: SETUP_PROFILE_SELECT,
      take: 500,
    });
    let sent = 0;
    for (const profile of profiles) {
      const already = await this.prisma.notification.count({
        where: { userId: profile.userId, type: "PROFILE_SETUP_REMINDER", payload: { path: ["launchDate"], equals: day } },
      });
      if (already > 0) continue;
      const missing = await this.missingFor(profile);
      if (!missing.includes("CARD")) continue;
      await this.notificationsService.notify(profile.userId, "PROFILE_SETUP_REMINDER", { missing, launchDate: day });
      sent++;
    }
    return sent;
  }

  /** Cosa manca, come nell'email "Completa il profilo": la carta dei mesi gratis prima di tutto il resto. */
  private async missingFor(profile: SetupProfile): Promise<ProfileSetupItem[]> {
    const status = this.buildStatus(profile, await this.latest(profile.id));
    return [...(setupCardMissing(profile) ? (["CARD"] as const) : []), ...profileSetupMissing(status, !!profile.fiscalProfile?.stripePayoutsEnabled, onlinePaymentsEnabled())];
  }

  /**
   * Cosa manca ai profili indicati (vuoto: niente). Per la proposta "Profilo
   * da completare" in Admin (docs/changelog/2026-11-03-automazioni-admin.md).
   */
  async setupMissing(profileIds: string[]): Promise<Map<string, ProfileSetupItem[]>> {
    const result = new Map<string, ProfileSetupItem[]>();
    if (profileIds.length === 0) return result;
    const profiles = await this.prisma.professionalProfile.findMany({ where: { id: { in: profileIds } }, select: SETUP_PROFILE_SELECT });
    for (const profile of profiles) result.set(profile.id, await this.missingFor(profile));
    return result;
  }

  /**
   * La stessa email "Completa il profilo" dell'invio automatico, mandata dopo
   * l'ok di un admin. Non parte se nel frattempo il profilo è completo o non
   * c'è più. Restituisce se è partita.
   */
  async sendSetupReminder(profileId: string): Promise<boolean> {
    const profile = await this.prisma.professionalProfile.findFirst({
      where: { id: profileId, deletedAt: null, suspendedAt: null, invitePendingAt: null, user: { suspendedAt: null, deletedAt: null } },
      select: SETUP_PROFILE_SELECT,
    });
    if (!profile) return false;
    const missing = await this.missingFor(profile);
    if (missing.length === 0) return false;
    await this.notificationsService.notify(profile.userId, "PROFILE_SETUP_REMINDER", { missing });
    return true;
  }

  /**
   * Confronto per il controllo a mano in /admin/verifiche: dati letti dal
   * documento accanto a quelli scritti, avvisi e suggerimento. Si chiede al
   * fornitore ogni volta e non si salva nulla (docs/changelog/2026-12-15-controllo-a-mano-dati-documento.md).
   */
  async documentCheck(professionalProfileId: string): Promise<IdentityDocumentCheck> {
    const row = await this.prisma.identityVerification.findFirst({ where: { professionalProfileId }, orderBy: { createdAt: "desc" } });
    if (!row || row.providerSessionId.startsWith("standby-")) throw new NotFoundException("Nessuna verifica del documento per questo professionista.");
    if (!this.provider || row.providerDeletedAt) throw new BadRequestException("Le foto e i dati di questa verifica non sono più disponibili.");
    const profile = await this.prisma.professionalProfile.findUnique({ where: { id: professionalProfileId }, select: { fiscalProfile: { include: FISCAL_INCLUDE } } });
    let decision: IdentityDecision;
    try {
      decision = await this.provider.getDecision(row.providerSessionId);
    } catch (error) {
      if (error instanceof IdentityProviderError) throw new ServiceUnavailableException("Il servizio di verifica non risponde: riprova tra poco.");
      throw error;
    }
    const hash = this.provider.sandbox ? null : (documentFingerprint(decision.person?.documentNumber) ?? row.documentNumberHash);
    if (hash && hash !== row.documentNumberHash) await this.prisma.identityVerification.update({ where: { id: row.id }, data: { documentNumberHash: hash } });
    const sameDocumentAccounts = hash ? await countOtherAccountsWithDocument(this.prisma, hash, professionalProfileId) : 0;
    return buildDocumentCheck({ decision, expected: expectedPerson(profile?.fiscalProfile ?? null), sameDocumentAccounts, sandbox: this.provider.sandbox });
  }

  /**
   * "Approva" o "Rifiuta" in /admin/verifiche per un documento da controllare
   * a mano: controllo chiesto dal professionista o esito fermato per lo stesso
   * documento su un altro account. La decisione vale subito sul sito e si
   * scrive anche nel fornitore, con il motivo
   * (docs/changelog/2026-12-15-controllo-a-mano-dati-documento.md).
   */
  async adminDecide(adminUserId: string, professionalProfileId: string, input: { decision: "APPROVE" } | { decision: "DECLINE"; reason: string }): Promise<{ status: "APPROVED" | "DECLINED" }> {
    const row = await this.prisma.identityVerification.findFirst({ where: { professionalProfileId }, orderBy: { createdAt: "desc" } });
    if (!row || row.status !== "NEEDS_REVIEW" || row.reviewedByUserId) throw new BadRequestException("Non c'è un documento da decidere per questo professionista: aggiorna la pagina.");
    const owner = await this.prisma.professionalProfile.findUnique({ where: { id: professionalProfileId }, select: { id: true, userId: true, verified: true, deletedAt: true } });
    if (!owner || owner.deletedAt) throw new NotFoundException("Professionista non trovato.");
    const approve = input.decision === "APPROVE";
    const reason = approve ? null : `Chi ha controllato il documento ha scritto: «${input.reason.trim()}»`;
    // Nel fornitore: il controllo a mano è fermo "In Review" e senza questa
    // chiamata resterebbe aperto nella sua console. Se non risponde, la
    // decisione non parte e l'admin riprova (meglio che due esiti diversi).
    const comment = approve ? "Approvato in Admin dopo il controllo a mano." : input.reason.trim();
    const mustSync = row.manualReview;
    // Prima si "prende" il documento, poi si scrive nel fornitore: la sua
    // notizia (webhook) può arrivare prima della fine di questa chiamata e,
    // con il documento già preso, apply() non decide al posto dell'admin
    // (prova dal vivo del 16/12/2026, docs/changelog/2026-12-16-decisione-admin-prima-del-webhook.md).
    // Vale anche per due admin insieme: vince il primo che lo prende.
    const claimed = await this.prisma.identityVerification.updateMany({
      where: { id: row.id, status: "NEEDS_REVIEW", reviewedByUserId: null },
      data: { reviewedByUserId: adminUserId },
    });
    if (claimed.count === 0) throw new BadRequestException("Un altro admin ha appena deciso questo documento: aggiorna la pagina.");
    if (this.provider && !row.providerDeletedAt) {
      try {
        await this.provider.updateStatus(row.providerSessionId, approve ? "Approved" : "Declined", comment);
      } catch (error) {
        const release = () => this.prisma.identityVerification.updateMany({ where: { id: row.id, status: "NEEDS_REVIEW", reviewedByUserId: adminUserId }, data: { reviewedByUserId: null } });
        if (!(error instanceof IdentityProviderError)) {
          await release();
          throw error;
        }
        this.logger.warn(`Decisione in Admin sulla verifica ${row.id} non scritta nel fornitore: ${error.message}`);
        if (mustSync) {
          await release();
          throw new ServiceUnavailableException("Il servizio di verifica non risponde: riprova tra poco.");
        }
      }
    }
    // Scadenza del documento per il badge: già salvata se l'esito era stato fermato, altrimenti si legge ora.
    let documentExpiresAt = row.documentExpiresAt;
    if (approve && !documentExpiresAt && this.provider && !row.providerDeletedAt) {
      documentExpiresAt = await this.provider
        .getDecision(row.providerSessionId)
        .then((d) => documentExpiry(d.documentExpiresAt))
        .catch(() => null);
    }
    const status = approve ? "APPROVED" : "DECLINED";
    const done = await this.prisma.identityVerification.updateMany({
      where: { id: row.id, status: "NEEDS_REVIEW", reviewedByUserId: adminUserId },
      data: {
        status,
        reason,
        reviewNote: reason,
        reviewedByUserId: adminUserId,
        decidedAt: new Date(),
        ...(approve ? { documentExpiresAt, expiryRemindedAt: null } : {}),
      },
    });
    // Due admin insieme: vale la prima decisione.
    if (done.count === 0) throw new BadRequestException("Un altro admin ha appena deciso questo documento: aggiorna la pagina.");
    await this.auditLogService.record({
      entityType: "IdentityVerification",
      entityId: row.id,
      fieldName: "status",
      oldValue: row.status,
      newValue: status,
      changedByUserId: adminUserId,
      reason: approve ? `Approvato in Admin dopo il controllo a mano${row.duplicateHeldAt ? " (stesso documento su un altro account)" : ""}` : reason,
    });
    if (approve) {
      if (!owner.verified) await this.professionalVerificationService.markVerifiedByProvider(owner.id, row.provider, adminUserId);
    } else {
      await this.notificationsService.notify(owner.userId, "IDENTITY_VERIFICATION_DECLINED", { reason });
    }
    return { status };
  }

  /** Webhook del fornitore: firma verificata, poi l'esito si rilegge dalla sua API (mai fidarsi del solo contenuto). */
  async handleWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): Promise<{ received: true }> {
    if (!this.provider) return { received: true };
    const sessionId = this.provider.verifyWebhook(rawBody, headers);
    if (!sessionId) throw new UnauthorizedException("Firma non valida.");
    const row = await this.prisma.identityVerification.findUnique({ where: { providerSessionId: sessionId } });
    if (row) await this.refresh(row);
    return { received: true };
  }

  private async refresh(row: IdentityVerification): Promise<IdentityVerification> {
    if (!this.provider) return row;
    let decision: IdentityDecision;
    try {
      decision = await this.provider.getDecision(row.providerSessionId);
    } catch (error) {
      if (error instanceof IdentityProviderError) this.logger.warn(error.message);
      throw error;
    }
    return this.apply(row, decision);
  }

  /** Esito del fornitore → stato del tentativo e, se tutto torna, badge "Verificato". */
  async apply(row: IdentityVerification, decision: IdentityDecision): Promise<IdentityVerification> {
    const owner = await this.prisma.professionalProfile.findUnique({
      where: { id: row.professionalProfileId },
      select: { id: true, userId: true, verified: true, businessName: true, fiscalProfile: { include: FISCAL_INCLUDE } },
    });
    if (!owner) return row;
    // Deciso in Admin: l'esito è quello, il fornitore ci arriva dopo con la stessa decisione.
    if (row.reviewedByUserId) {
      return decision.providerStatus !== row.providerStatus ? this.prisma.identityVerification.update({ where: { id: row.id }, data: { providerStatus: decision.providerStatus } }) : row;
    }

    let next: { status: IdentityVerification["status"]; reason: string | null };
    switch (decision.outcome) {
      case "IN_PROGRESS":
        next = { status: "STARTED", reason: null };
        break;
      case "PROCESSING":
        next = { status: "PROCESSING", reason: null };
        break;
      case "EXPIRED":
        next = { status: "EXPIRED", reason: "La verifica non è stata completata in tempo: puoi ricominciarla." };
        break;
      case "DECLINED":
        // Rifiuto a mano con un commento: il professionista legge quello (docs/changelog/2026-12-11-motivo-e-coda-verifica-a-mano.md).
        next = { status: "DECLINED", reason: decision.reviewerNote ? `Chi ha controllato il documento ha scritto: «${decision.reviewerNote}»` : (decision.reason ?? DECLINED_REASON) };
        break;
      // Nessun caso del selfie passa all'admin (decisione dell'utente, §255):
      // se il controllo automatico non conferma, il professionista sa cosa
      // correggere e rifà la verifica da solo. Il controllo a mano invece
      // finisce sempre a una persona (docs/changelog/2026-12-10-verifica-a-mano.md).
      case "REVIEW":
        next = row.manualReview ? { status: "NEEDS_REVIEW", reason: null } : { status: "DECLINED", reason: decision.reason ?? UNCLEAR_REASON };
        break;
      case "APPROVED": {
        // Ambiente di prova di Didit: i dati del documento sono finti, il confronto non avrebbe senso.
        if (this.provider?.sandbox) {
          this.logger.warn(`Verifica ${row.id} approvata in prova (DIDIT_SANDBOX): confronto con i dati fiscali saltato.`);
          next = { status: "APPROVED", reason: null };
          break;
        }
        const match = matchDocumentToFiscal(decision.person, expectedPerson(owner.fiscalProfile));
        // Controllo a mano senza dati letti dal documento (flusso senza il passo
        // di lettura): ha deciso una persona del team guardando il documento, e
        // non c'è nulla da confrontare. Se i dati ci sono, il confronto resta e
        // ferma anche un "Approva" dato per sbaglio
        // (docs/changelog/2026-12-15-controllo-a-mano-dati-documento.md).
        if (row.manualReview && !decision.person) {
          this.logger.warn(`Verifica ${row.id} approvata a mano senza dati letti dal documento: confronto con i dati fiscali fatto dalla persona.`);
          next = { status: "APPROVED", reason: null };
          break;
        }
        next = match.matched ? { status: "APPROVED", reason: null } : { status: "DECLINED", reason: match.reason };
        break;
      }
    }
    // Impronta del numero del documento (mai il numero): serve a trovare lo stesso documento su più account.
    const documentNumberHash = this.provider?.sandbox ? null : documentFingerprint(decision.person?.documentNumber);
    const newHash = documentNumberHash && documentNumberHash !== row.documentNumberHash ? documentNumberHash : null;
    // Stesso documento già su un altro account: niente badge da solo, decide una
    // persona in Admin (decisione di Luca del 15/12/2026, unica eccezione a
    // "niente admin sui casi dubbi"; docs/changelog/2026-12-15-controllo-a-mano-dati-documento.md).
    let duplicateHeld = false;
    if (next.status === "APPROVED" && documentNumberHash && (await countOtherAccountsWithDocument(this.prisma, documentNumberHash, row.professionalProfileId)) > 0) {
      next = { status: "NEEDS_REVIEW", reason: DUPLICATE_DOCUMENT_REASON };
      duplicateHeld = true;
    }
    if (next.status === row.status && decision.providerStatus === row.providerStatus) {
      return newHash ? this.prisma.identityVerification.update({ where: { id: row.id }, data: { documentNumberHash: newHash } }) : row;
    }
    // Perché non è andata: i codici degli avvisi del fornitore (mai i dati della persona), per capirlo dai log.
    const why = decision.warnings.length > 0 ? ` (avvisi: ${decision.warnings.join(", ")})` : "";
    if (next.status === "DECLINED" && next.status !== row.status) {
      this.logger.warn(`Verifica ${row.id} non confermata: ${row.provider} ${decision.providerStatus}${why}${decision.outcome === "APPROVED" ? `, ${next.reason}` : ""}`);
    }
    const decided = next.status === "APPROVED" || next.status === "DECLINED";
    const updated = await this.prisma.identityVerification.update({
      where: { id: row.id },
      data: {
        status: next.status,
        reason: next.reason,
        providerStatus: decision.providerStatus,
        decidedAt: decided ? new Date() : row.decidedAt,
        ...(newHash ? { documentNumberHash: newHash } : {}),
        ...(duplicateHeld && !row.duplicateHeldAt ? { duplicateHeldAt: new Date() } : {}),
        // Dal documento si conserva solo la scadenza (§338), anche se l'esito aspetta una persona.
        ...(next.status === "APPROVED" || duplicateHeld ? { documentExpiresAt: documentExpiry(decision.documentExpiresAt), expiryRemindedAt: null } : {}),
      },
    });
    if (next.status !== row.status) {
      await this.auditLogService.record({
        entityType: "IdentityVerification",
        entityId: row.id,
        fieldName: "status",
        oldValue: row.status,
        newValue: next.status,
        reason: `${next.reason ?? `Esito ${row.provider}: ${decision.providerStatus}`}${next.status === "DECLINED" ? ` [${row.provider}: ${decision.providerStatus}${why}]` : ""}`,
      });
      if (next.status === "APPROVED" && !owner.verified) {
        await this.professionalVerificationService.markVerifiedByProvider(owner.id, row.provider);
      } else if (next.status === "DECLINED") {
        await this.notificationsService.notify(owner.userId, "IDENTITY_VERIFICATION_DECLINED", { reason: next.reason });
      } else if (next.status === "NEEDS_REVIEW") {
        // Controllo a mano da fare in Admin, Verifica profili: lo sanno tutti gli admin.
        const admins = await this.prisma.user.findMany({ where: { role: "ADMIN", deletedAt: null }, select: { id: true } });
        for (const admin of admins) {
          await this.notificationsService.notify(admin.id, "ADMIN_IDENTITY_MANUAL_REVIEW", { businessName: owner.businessName, duplicate: duplicateHeld });
        }
        // Il professionista sa perché il bollino non arriva ancora.
        if (duplicateHeld) await this.notificationsService.notify(owner.userId, "IDENTITY_VERIFICATION_HELD", {});
      }
    }
    return updated;
  }
}

/** La persona attesa sul documento: il titolare, o il legale rappresentante per un'azienda. */
export function expectedPerson(fiscal: FiscalWithChecks | null): ExpectedPerson {
  if (!fiscal) return { firstName: null, lastName: null, dateOfBirth: null, codiceFiscale: null };
  if (fiscal.entityType === "BUSINESS") {
    const rep = fiscal.representative;
    const cf = rep?.codiceFiscale?.trim().toUpperCase() || null;
    return { firstName: rep?.firstName ?? null, lastName: rep?.lastName ?? null, dateOfBirth: cf ? birthDateFromCodiceFiscale(cf) : null, codiceFiscale: cf };
  }
  return {
    firstName: fiscal.fiscalFirstName,
    lastName: fiscal.fiscalLastName,
    dateOfBirth: fiscal.dateOfBirth ? fiscal.dateOfBirth.toISOString().slice(0, 10) : null,
    codiceFiscale: fiscal.fiscalCodiceFiscale?.trim().toUpperCase() || null,
  };
}

/** Altri account (anche chiusi) con una verifica dello stesso documento. */
export async function countOtherAccountsWithDocument(prisma: Pick<PrismaClient, "identityVerification">, hash: string, professionalProfileId: string): Promise<number> {
  const others = await prisma.identityVerification.findMany({
    where: { documentNumberHash: hash, professionalProfileId: { not: professionalProfileId } },
    distinct: ["professionalProfileId"],
    select: { professionalProfileId: true },
  });
  return others.length;
}
