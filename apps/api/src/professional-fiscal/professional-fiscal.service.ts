import { BadRequestException, ForbiddenException, Inject, Injectable, Logger, NotFoundException, Optional } from "@nestjs/common";
import Stripe from "stripe";
import type { Prisma, PrismaClient } from "@professionisti/database";
import {
  BRAND,
  FISCAL_DECLARATION_VERSION,
  fiscalDataMissing,
  fiscalFieldErrors,
  COMPANY_NAME_FOR_PRIVATE_MESSAGE,
  looksLikeCompanyName,
  normalizePartitaIva,
  normalizeReaNumber,
  parseInvoiceRecipient,
  type ProfessionalFiscalProfileInput,
  type SetFiscalVerificationInput,
  FISCAL_RESIDENCE_ABROAD_MESSAGE,
  fiscalResidenceAbroad,
  STRIPE_COMPANY_CHANGE_MESSAGE,
  VAT_CLOSED_REQUIRED_MESSAGE,
  entityTypeChangeBlockedMessage,
  entityTypeChangeClosesVat,
  entityTypeChangeNeedsClosure,
  entityTypeChangeNeedsNewStripeAccount,
  MOVING_CATEGORY,
  allowedMovingServices,
  isMovingService,
} from "@professionisti/shared";
import { PRISMA } from "../prisma/prisma.module";
import { AuditLogService } from "../audit-log/audit-log.service";
import { NotificationsService } from "../notifications/notifications.service";
import { ProfessionalVerificationService } from "../professional-verification/professional-verification.service";
import { TaxIdCheckService } from "../tax-id-check/tax-id-check.service";
import { readStripeConnectStatus } from "./stripe-connect-status";
import { stripeAccountPrefill } from "./stripe-account-prefill";
import { identityVerificationNeeded } from "../identity-verification/identity-provider-env";
import { PayoutAccountService } from "./payout-account.service";
import { closedPeriod } from "./entity-history";
import { typeChangeBlockers } from "./type-change-blockers";
import { sameVerifiedPerson, verifiedPersonOf } from "./verified-person";
import { GuidedRequestsService } from "../guided-requests/guided-requests.service";
import { normalizeTaxId } from "../admin/user-signals";
import { SubscriptionsService } from "../subscriptions/subscriptions.service";

/** Solo le ultime 4 cifre di un codice fiscale, per il registro delle modifiche. */
export function maskTaxId(value: unknown): unknown {
  return typeof value === "string" && value ? `••••${value.slice(-4)}` : value;
}

const FISCAL_FIELDS = [
  "entityType",
  "fiscalFirstName",
  "fiscalLastName",
  "fiscalCodiceFiscale",
  "dateOfBirth",
  "placeOfBirth",
  "countryOfBirth",
  "businessName",
  "legalForm",
  "vatNumber",
  "businessRegistrationNumber",
  "leiCode",
  "additionalEuStates",
  "taxResidenceCountry",
  "foreignTin",
  "fiscalIdIssuingCountry",
  "registeredStreet",
  "registeredHouseNumber",
  "registeredCity",
  "registeredPostalCode",
  "registeredProvince",
  "registeredCountry",
] as const;

/** Campi per i documenti (§378): nel registro delle modifiche, ma senza toccare la verifica. */
const DOCUMENT_FIELDS = ["chargesVat", "sdiRecipientCode", "pecEmail"] as const;

/**
 * Dati fiscali del professionista (persona fisica/impresa) — CLAUDE.md §88.
 * Modello separato da ProfessionalsService (che gestisce il profilo
 * pubblico): mai esposto in alcun endpoint pubblico/di ricerca, coerente
 * con la separazione rigorosa dati pubblici/dati fiscali richiesta dalla
 * specifica. Ogni modifica a un campo produce un AuditLog per-campo (mai
 * un solo evento "profilo aggiornato" generico) — richiesta esplicita
 * della specifica: "mai sovrascrivere un dato fiscale senza uno storico
 * versionato".
 */
/** Dati fiscali prima della carta (checklist del lancio punto 5bis). */
export const FISCAL_DATA_AFTER_CARD = "Prima attiva i mesi gratis con la carta dalla pagina Abbonamento: poi compili i dati fiscali.";

@Injectable()
export class ProfessionalFiscalService {
  private readonly stripe: Stripe | null;

  private readonly logger = new Logger(ProfessionalFiscalService.name);
  /** Ultimo avviso "conto Stripe non leggibile" per conto (un solo processo su Render). */
  private readonly unreadableAlertAt = new Map<string, number>();

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly auditLogService: AuditLogService,
    private readonly professionalVerificationService: ProfessionalVerificationService,
    private readonly notificationsService: NotificationsService,
    private readonly taxIdCheckService: TaxIdCheckService,
    @Optional() private readonly payoutAccountService?: PayoutAccountService,
    @Optional() private readonly subscriptionsService?: SubscriptionsService,
    @Optional() private readonly guidedRequestsService?: GuidedRequestsService,
  ) {
    this.stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;
  }

  private frontendUrl(): string {
    return process.env.FRONTEND_URL ?? "http://localhost:3000";
  }

  private async requireMyProfileId(userId: string): Promise<string> {
    const profile = await this.prisma.professionalProfile.findUnique({ where: { userId }, select: { id: true } });
    if (!profile) throw new NotFoundException("Completa prima il tuo profilo professionista.");
    return profile.id;
  }

  async getMine(userId: string) {
    const professionalProfileId = await this.requireMyProfileId(userId);
    const fiscalProfile = await this.prisma.professionalFiscalProfile.findUnique({ where: { professionalProfileId }, select: { stripeConnectAccountId: true, stripePayoutsEnabled: true } });
    // Di ritorno dalla verifica Stripe il webhook può non essere ancora
    // arrivato: lo stato si rilegge da Stripe finché l'account non è attivo.
    if (fiscalProfile?.stripeConnectAccountId && !fiscalProfile.stripePayoutsEnabled) {
      await this.refreshStripeConnectStatus(fiscalProfile.stripeConnectAccountId).catch((err: unknown) => {
        this.logger.warn(`Stato Stripe non riletto per ${fiscalProfile.stripeConnectAccountId}: ${err instanceof Error ? err.message : String(err)}`);
      });
    }
    return this.withTypeChangeBlockers(professionalProfileId);
  }

  /** Il profilo per la pagina Dati fiscali, con quello che ferma il passaggio a privato o ad azienda. */
  private async withTypeChangeBlockers(professionalProfileId: string) {
    const [row, blockers] = await Promise.all([
      this.prisma.professionalFiscalProfile.findUnique({ where: { professionalProfileId }, include: { representative: true, taxIdChecks: true } }),
      typeChangeBlockers(this.prisma, professionalProfileId),
    ]);
    return row ? { ...row, typeChangeBlockers: blockers } : null;
  }

  async getForAdmin(professionalProfileId: string) {
    const profile = await this.prisma.professionalProfile.findUnique({ where: { id: professionalProfileId } });
    if (!profile) throw new NotFoundException("Professionista non trovato.");
    const fiscalProfile = await this.prisma.professionalFiscalProfile.findUnique({
      where: { professionalProfileId },
      include: { representative: true },
    });
    const auditLog = fiscalProfile ? await this.auditLogService.history("ProfessionalFiscalProfile", fiscalProfile.id) : [];
    return { businessName: profile.businessName, fiscalProfile, auditLog };
  }

  /**
   * Codice fiscale o partita IVA già usati da un altro account attivo
   * (collaudo P-03, docs/changelog/2026-11-02-collaudo-recensioni-abusi.md):
   * un secondo account con gli stessi dati aveva altri mesi gratis e un altro
   * posto tra i primi 100. Restano fuori gli account chiusi, dimostrativi e di
   * prova (che usano gli stessi dati di proposito). Il codice fiscale è
   * cifrato con un vettore casuale: si confronta dopo averlo letto, come i
   * segnali in Admin (user-signals.ts).
   */
  private async taxIdTakenBy(
    userId: string,
    professionalProfileId: string,
    ids: { codiceFiscale: string | null | undefined; vatNumber: string | null | undefined },
  ): Promise<"codiceFiscale" | "vatNumber" | null> {
    return this.sameTaxIdIn(userId, professionalProfileId, ids, {
      deletedAt: null,
      isDemo: false,
      user: { deletedAt: null, testAccountAt: null },
    });
  }

  /**
   * Stessa partita IVA o stesso codice fiscale tra i profili scelti da
   * `where` (altri account, mai il proprio; nulla per un account di prova).
   */
  private async sameTaxIdIn(
    userId: string,
    professionalProfileId: string,
    ids: { codiceFiscale: string | null | undefined; vatNumber: string | null | undefined },
    where: Prisma.ProfessionalProfileWhereInput,
  ): Promise<"codiceFiscale" | "vatNumber" | null> {
    // "IT12345678903" e "12345678903" sono la stessa partita IVA.
    const norm = (v: string | null | undefined) => normalizeTaxId(v)?.replace(/^IT(?=\d{11}$)/, "") ?? null;
    const cf = norm(ids.codiceFiscale);
    const vat = norm(ids.vatNumber);
    if (!cf && !vat) return null;
    const me = await this.prisma.user.findUnique({ where: { id: userId }, select: { testAccountAt: true } });
    if (me?.testAccountAt) return null;
    const others = await this.prisma.professionalFiscalProfile.findMany({
      where: {
        professionalProfileId: { not: professionalProfileId },
        OR: [{ fiscalCodiceFiscale: { not: null } }, { vatNumber: { not: null } }],
        professionalProfile: where,
      },
      select: { fiscalCodiceFiscale: true, vatNumber: true },
    });
    for (const other of others) {
      const theirs = new Set([norm(other.fiscalCodiceFiscale), norm(other.vatNumber)].filter(Boolean));
      if (vat && theirs.has(vat)) return "vatNumber";
      if (cf && theirs.has(cf)) return "codiceFiscale";
    }
    return null;
  }

  /**
   * Mesi gratis una volta per persona o impresa (richiesta di Luca del
   * 2/11/2026): se un account chiuso con la stessa partita IVA o lo stesso
   * codice fiscale li aveva già avuti, a questo si tolgono
   * (`SubscriptionsService.revokeUsedFreeMonths`, con avviso). Non contano gli
   * account dimostrativi e di prova.
   */
  private async revokeFreeMonthsIfUsed(
    userId: string,
    professionalProfileId: string,
    ids: { codiceFiscale: string | null | undefined; vatNumber: string | null | undefined },
  ): Promise<void> {
    if (!this.subscriptionsService) return;
    const mine = await this.prisma.subscription.findUnique({ where: { professionalProfileId }, select: { freeMonthsGranted: true, freeMonthsWaiting: true } });
    // Righe di prima dell'offerta: `freeMonthsGranted` vuoto vale 3 mesi.
    if (!mine || (mine.freeMonthsGranted === 0 && mine.freeMonthsWaiting === 0)) return;
    const used = await this.sameTaxIdIn(userId, professionalProfileId, ids, {
      isDemo: false,
      OR: [{ deletedAt: { not: null } }, { user: { deletedAt: { not: null } } }],
      user: { testAccountAt: null },
      subscription: { OR: [{ freeMonthsGranted: null }, { freeMonthsGranted: { gt: 0 } }] },
    });
    if (used) await this.subscriptionsService.revokeUsedFreeMonths(professionalProfileId);
  }

  async upsertMine(userId: string, rawInput: ProfessionalFiscalProfileInput) {
    const professionalProfileId = await this.requireMyProfileId(userId);
    const existing = await this.prisma.professionalFiscalProfile.findUnique({
      where: { professionalProfileId },
      include: { representative: true },
    });
    // Prima la carta, poi i dati fiscali (checklist del lancio punto 5bis,
    // docs/changelog/2026-12-11-dati-fiscali-dopo-la-carta.md): senza, chi
    // salta la carta comparirebbe nella ricerca. Chi li ha già completi può
    // sempre correggerli.
    if (!existing?.fiscalDataCompleteAt && (await this.subscriptionsService?.fiscalDataWaitsForCard(professionalProfileId))) {
      throw new ForbiddenException(FISCAL_DATA_AFTER_CARD);
    }
    // Partita IVA senza "IT" davanti e numero REA nella forma "LT-123456"
    // (collaudo D-12, E-05, E-07), solo per i dati italiani.
    const italianIds = (rawInput.fiscalIdIssuingCountry ?? existing?.fiscalIdIssuingCountry ?? "IT").trim().toUpperCase() === "IT";
    const normalizedInput: ProfessionalFiscalProfileInput = italianIds
      ? {
          ...rawInput,
          ...(rawInput.vatNumber !== undefined ? { vatNumber: normalizePartitaIva(rawInput.vatNumber) } : {}),
          ...(rawInput.businessRegistrationNumber !== undefined ? { businessRegistrationNumber: normalizeReaNumber(rawInput.businessRegistrationNumber) } : {}),
        }
      : rawInput;
    // Privato senza Partita IVA: Partita IVA, REA e "IVA nelle fatture" del
    // tipo di prima non restano salvati né entrano nei controlli (miglioria
    // scelta da Luca, docs/changelog/2026-11-05-registrazione-colonna-unica.md).
    const becomesPrivate = (normalizedInput.entityType ?? existing?.entityType) === "PRIVATE_INDIVIDUAL";
    const input: ProfessionalFiscalProfileInput = becomesPrivate
      ? { ...normalizedInput, vatNumber: undefined, businessRegistrationNumber: undefined, chargesVat: undefined }
      : normalizedInput;
    const existingVat = becomesPrivate ? null : existing?.vatNumber;

    // Il tipo lo cambia il professionista da Dati fiscali, con le regole di
    // `entityTypeChange.ts` (docs/changelog/2026-12-22-cambio-tipo-privato-partita-iva.md).
    const typeBefore = existing?.entityType ?? null;
    const typeAfter = rawInput.entityType ?? typeBefore;
    const typeChanges = typeBefore !== null && typeAfter !== typeBefore;
    if (typeChanges) {
      // Privato e partita IVA per Stripe sono la stessa persona; un'azienda no.
      if (existing?.stripeConnectAccountId && entityTypeChangeNeedsNewStripeAccount(typeBefore, typeAfter)) {
        throw new BadRequestException(STRIPE_COMPANY_CHANGE_MESSAGE);
      }
      if (entityTypeChangeNeedsClosure(typeBefore, typeAfter)) {
        const blockers = await typeChangeBlockers(this.prisma, professionalProfileId);
        if (blockers.length > 0) throw new BadRequestException(entityTypeChangeBlockedMessage(blockers));
      }
      if (existing?.vatNumber && entityTypeChangeClosesVat(typeBefore, typeAfter) && !rawInput.vatClosedConfirmed) {
        throw new BadRequestException(VAT_CLOSED_REQUIRED_MESSAGE);
      }
    }

    // Stessi controlli del browser anche qui (docs/CHANGELOG.md §253): forma
    // di codice fiscale e P.IVA e coerenza del codice fiscale con nome,
    // cognome e data di nascita. Prima una chiamata diretta all'API li saltava.
    const fieldErrors = fiscalFieldErrors({
      entityType: input.entityType ?? existing?.entityType,
      fiscalIdIssuingCountry: input.fiscalIdIssuingCountry ?? existing?.fiscalIdIssuingCountry,
      fiscalFirstName: input.fiscalFirstName ?? existing?.fiscalFirstName,
      fiscalLastName: input.fiscalLastName ?? existing?.fiscalLastName,
      fiscalCodiceFiscale: input.fiscalCodiceFiscale ?? existing?.fiscalCodiceFiscale,
      dateOfBirth: input.dateOfBirth ?? existing?.dateOfBirth,
      vatNumber: input.vatNumber ?? existingVat,
      businessRegistrationNumber: input.businessRegistrationNumber ?? (becomesPrivate ? null : existing?.businessRegistrationNumber),
      representative: input.representative ?? existing?.representative,
    });
    if (fieldErrors.length > 0) throw new BadRequestException(fieldErrors[0]?.message);
    // Privato senza partita IVA con il nome di una società (collaudo A-11, M-03).
    if ((input.entityType ?? existing?.entityType) === "PRIVATE_INDIVIDUAL") {
      const profile = await this.prisma.professionalProfile.findUnique({ where: { id: professionalProfileId }, select: { businessName: true } });
      if (looksLikeCompanyName(profile?.businessName)) {
        throw new BadRequestException(COMPANY_NAME_FOR_PRIVATE_MESSAGE);
      }
    }

    // Un codice fiscale e una partita IVA per un solo account (collaudo P-03).
    const taken = await this.taxIdTakenBy(userId, professionalProfileId, {
      codiceFiscale: input.fiscalCodiceFiscale ?? existing?.fiscalCodiceFiscale,
      vatNumber: input.vatNumber ?? existingVat,
    });
    if (taken) {
      throw new BadRequestException(
        `${taken === "vatNumber" ? "Questa partita IVA è già legata" : "Questo codice fiscale è già legato"} a un altro account: ogni persona o impresa può averne uno solo. Accedi con quello, oppure scrivici da Contatti se pensi che sia un errore.`,
      );
    }

    const data: Record<string, unknown> = {};
    for (const field of FISCAL_FIELDS) {
      const value = input[field];
      if (value === undefined) continue;
      data[field] = field === "dateOfBirth" ? (value ? new Date(value as string) : null) : value || null;
    }
    if (becomesPrivate) {
      if (existing?.vatNumber) data.vatNumber = null;
      if (existing?.businessRegistrationNumber) data.businessRegistrationNumber = null;
    }
    // Un cambio ai dati fiscali riporta lo stato di verifica a UNVERIFIED —
    // un admin aveva verificato il dato PRECEDENTE, non quello nuovo (mai
    // trattare una verifica come valida a prescindere dal contenuto).
    if (FISCAL_FIELDS.some((field) => field in data) && existing?.verificationStatus === "VERIFIED") {
      data.verificationStatus = "REQUIRES_UPDATE";
      data.verifiedAt = null;
    }
    // Dichiarazione fiscale richiesta esplicitamente al salvataggio (mai un
    // `false` inviato dal client — un salvataggio senza spunta è bloccato
    // già lato UI, qui è solo difensivo): stesso pattern di
    // `User.legalConsentAt`/`legalConsentVersion` per il consenso di
    // registrazione, mai retroattivo su un'accettazione già data a una
    // versione precedente del testo.
    if (input.fiscalDeclarationAccepted) {
      data.fiscalDeclarationAcceptedAt = new Date();
      data.fiscalDeclarationVersion = FISCAL_DECLARATION_VERSION;
    }

    // IVA nelle sue fatture e codice destinatario o PEC (docs/CHANGELOG.md
    // §378): servono ai documenti, non cambiano la persona né la verifica.
    if (input.chargesVat !== undefined) data.chargesVat = input.chargesVat;
    if (becomesPrivate && existing?.chargesVat != null) data.chargesVat = null;
    if (input.invoiceRecipient !== undefined) {
      const recipient = parseInvoiceRecipient(input.invoiceRecipient);
      if (!recipient.ok) throw new BadRequestException(recipient.error);
      data.sdiRecipientCode = recipient.sdiRecipientCode;
      data.pecEmail = recipient.pecEmail;
    }

    if (existing && typeChanges) await this.closePeriod(existing, professionalProfileId);
    let fiscalProfile = existing
      ? await this.prisma.professionalFiscalProfile.update({ where: { professionalProfileId }, data })
      : await this.prisma.professionalFiscalProfile.create({ data: { professionalProfileId, ...data } });
    // Passato a "Privato" con "Traslochi e sgomberi": restano solo le prestazioni
    // senza trasporto (docs/changelog/2026-12-23-traslochi-senza-partita-iva.md).
    if (becomesPrivate && typeBefore !== "PRIVATE_INDIVIDUAL") await this.dropMovingServices(professionalProfileId);
    // Dati minimi per essere pubblici (docs/CHANGELOG.md §241).
    const complete = fiscalDataMissing(fiscalProfile).length === 0;
    if (complete !== !!fiscalProfile.fiscalDataCompleteAt) {
      fiscalProfile = await this.prisma.professionalFiscalProfile.update({
        where: { professionalProfileId },
        data: { fiscalDataCompleteAt: complete ? new Date() : null },
      });
    }

    for (const field of [...FISCAL_FIELDS, ...DOCUMENT_FIELDS]) {
      if (!(field in data)) continue;
      const oldValue = existing ? (existing as unknown as Record<string, unknown>)[field] : undefined;
      const newValue = (fiscalProfile as unknown as Record<string, unknown>)[field];
      if (JSON.stringify(oldValue ?? null) === JSON.stringify(newValue ?? null)) continue;
      // Il codice fiscale nel registro solo con le ultime 4 cifre: nel
      // database è cifrato, una copia in chiaro qui lo vanificherebbe (§292).
      const secret = field === "fiscalCodiceFiscale";
      await this.auditLogService.record({
        entityType: "ProfessionalFiscalProfile",
        entityId: fiscalProfile.id,
        fieldName: field,
        oldValue: secret ? maskTaxId(oldValue) : oldValue,
        newValue: secret ? maskTaxId(newValue) : newValue,
        changedByUserId: userId,
      });
    }

    // Badge "Verificato": documento e selfie valgono per una persona
    // (docs/CHANGELOG.md §253). Se la persona cambia (nome, cognome, data di
    // nascita, codice fiscale o legale rappresentante) la verifica va rifatta;
    // il solo tipo no, se dietro c'è la stessa persona (Luca, 22/12/2026,
    // docs/changelog/2026-12-22-cambio-tipo-privato-partita-iva.md). La P.IVA
    // la ricontrolla Openapi qui sotto.
    const personChanged =
      !!existing &&
      !sameVerifiedPerson(verifiedPersonOf(existing, existing.representative), verifiedPersonOf(fiscalProfile, input.representative ?? existing.representative));
    if (personChanged) {
      await this.professionalVerificationService.revokeAfterOwnChange(
        professionalProfileId,
        userId,
        "Hai cambiato i dati della persona nei dati fiscali: rifai la verifica dell'identità con documento e selfie.",
      );
    }

    if (typeChanges && existing?.vatNumber && rawInput.vatClosedConfirmed) {
      await this.auditLogService.record({
        entityType: "ProfessionalFiscalProfile",
        entityId: fiscalProfile.id,
        fieldName: "vatClosedConfirmed",
        newValue: true,
        changedByUserId: userId,
        reason: "Ha confermato di aver chiuso la partita IVA passando a privato.",
      });
    }

    if (input.fiscalDeclarationAccepted) {
      await this.auditLogService.record({
        entityType: "ProfessionalFiscalProfile",
        entityId: fiscalProfile.id,
        fieldName: "fiscalDeclarationAccepted",
        newValue: FISCAL_DECLARATION_VERSION,
        changedByUserId: userId,
        reason: "Dichiarazione di correttezza dei dati fiscali accettata al salvataggio.",
      });
    }

    if (input.representative) {
      const rep = input.representative;
      await this.prisma.fiscalRepresentative.upsert({
        where: { fiscalProfileId: fiscalProfile.id },
        update: {
          firstName: rep.firstName,
          lastName: rep.lastName,
          codiceFiscale: rep.codiceFiscale || null,
          role: rep.role || null,
          // Un'altra persona: il link di prima non vale più e non si rimostra
          // (docs/changelog/2026-12-15-verifica-legale-pagina-ferma.md).
          ...(samePerson(existing?.representative, rep) ? {} : { linkCreatedAt: null, linkExpiresAt: null }),
        },
        create: {
          fiscalProfileId: fiscalProfile.id,
          firstName: rep.firstName,
          lastName: rep.lastName,
          codiceFiscale: rep.codiceFiscale || null,
          role: rep.role || null,
        },
      });
      await this.auditLogService.record({
        entityType: "FiscalRepresentative",
        entityId: fiscalProfile.id,
        newValue: { ...rep, codiceFiscale: maskTaxId(rep.codiceFiscale) },
        changedByUserId: userId,
      });
    }

    // Codice fiscale e P.IVA all'Agenzia delle Entrate / Registro Imprese
    // (Openapi, §253): subito, e solo per i dati nuovi o cambiati.
    await this.taxIdCheckService.syncForFiscalProfile(fiscalProfile.id, userId);

    // Appena visibile riceve anche le richieste aperte della zona (collaudo
    // 0-01): prima arrivavano già al salvataggio del profilo, senza dati fiscali.
    try {
      await this.guidedRequestsService?.matchWhenVisible(professionalProfileId);
    } catch (err) {
      this.logger.error(`Richieste aperte non inoltrate a ${professionalProfileId}`, err instanceof Error ? err.stack : String(err));
    }
    await this.revokeFreeMonthsIfUsed(userId, professionalProfileId, {
      codiceFiscale: fiscalProfile.fiscalCodiceFiscale,
      vatNumber: fiscalProfile.vatNumber,
    });

    return this.withTypeChangeBlockers(professionalProfileId);
  }

  /** Da privato, in "Traslochi e sgomberi" restano solo le prestazioni senza trasporto. */
  private async dropMovingServices(professionalProfileId: string): Promise<void> {
    const profile = await this.prisma.professionalProfile.findUnique({
      where: { id: professionalProfileId },
      select: { category: { select: { slug: true } }, extraCategories: { select: { slug: true } }, services: { select: { id: true, name: true, categorySlug: true } } },
    });
    const categorySlugs = [profile?.category?.slug, ...(profile?.extraCategories ?? []).map((category) => category.slug)].filter((slug): slug is string => !!slug);
    if (!profile || !categorySlugs.includes(MOVING_CATEGORY)) return;
    const kept = new Set(allowedMovingServices(profile.services, { isPrivate: true, wasteRegisterNumber: null }, (service) => isMovingService(service, categorySlugs)).map((service) => service.id));
    const dropped = profile.services.filter((service) => !kept.has(service.id)).map((service) => service.id);
    await this.prisma.$transaction([
      this.prisma.professionalService.deleteMany({ where: { id: { in: dropped } } }),
      this.prisma.professionalProfile.update({ where: { id: professionalProfileId }, data: { wasteRegisterNumber: null } }),
    ]);
  }

  /** Tiene il tipo e l'intestazione di prima: valgono per i lavori già fatti. */
  private async closePeriod(existing: Parameters<typeof closedPeriod>[1], professionalProfileId: string): Promise<void> {
    const profile = await this.prisma.professionalProfile.findUnique({ where: { id: professionalProfileId }, select: { businessName: true } });
    await closedPeriod(this.prisma, existing, profile?.businessName ?? "");
  }

  async setVerification(professionalProfileId: string, input: SetFiscalVerificationInput, adminUserId: string) {
    const fiscalProfile = await this.prisma.professionalFiscalProfile.findUnique({ where: { professionalProfileId } });
    if (!fiscalProfile) throw new NotFoundException("Il professionista non ha ancora compilato i dati fiscali.");

    const updated = await this.prisma.professionalFiscalProfile.update({
      where: { professionalProfileId },
      data: {
        verificationStatus: input.status,
        verificationNote: input.note || null,
        verifiedAt: input.status === "VERIFIED" ? new Date() : null,
      },
    });
    await this.auditLogService.record({
      entityType: "ProfessionalFiscalProfile",
      entityId: fiscalProfile.id,
      fieldName: "verificationStatus",
      oldValue: fiscalProfile.verificationStatus,
      newValue: input.status,
      changedByUserId: adminUserId,
      reason: input.note,
    });
    return updated;
  }

  /**
   * Onboarding Stripe Connect — gated: senza STRIPE_SECRET_KEY risponde con
   * un errore chiaro invece di un crash, stesso pattern già in uso per
   * Stripe/Cloudinary in tutto il progetto (CLAUDE.md §9). Crea l'account
   * alla prima chiamata, poi genera sempre un nuovo Account Link (scadono
   * dopo pochi minuti, mai riutilizzabile).
   *
   * Account Stripe Accounts v2 (docs/CHANGELOG.md §236), non più il vecchio
   * `type: "express"` che Stripe considera superato: configurazione
   * "destinatario" (riceve i trasferimenti dalla piattaforma, non incassa
   * carte), Dashboard Express, commissioni Stripe e perdite a carico della
   * piattaforma. I pagamenti dei lavori si addebitano "a destinazione" sul
   * suo conto con i bonifici verso la banca in manuale (docs/CHANGELOG.md
   * §249, impostati da OnlineMoneyService al primo pagamento).
   * Prima di creare il primo account va accettata la responsabilità delle
   * perdite nella Dashboard Stripe (Impostazioni Connect → profilo piattaforma).
   */
  /**
   * Accesso alla Dashboard Express di Stripe (docs/CHANGELOG.md §238): il
   * professionista vede accrediti e bonifici sul suo conto e cambia l'IBAN,
   * senza scrivere a noi. Solo con la verifica avviata.
   */
  async createStripeDashboardLink(userId: string): Promise<{ url: string }> {
    if (!this.stripe) throw new BadRequestException(`I pagamenti tramite ${BRAND.name} non sono ancora configurati su questo ambiente.`);
    const professionalProfileId = await this.requireMyProfileId(userId);
    const fiscalProfile = await this.prisma.professionalFiscalProfile.findUnique({ where: { professionalProfileId } });
    if (!fiscalProfile?.stripeConnectAccountId) throw new BadRequestException("Attiva prima i pagamenti con Stripe.");
    const link = await this.stripe.accounts.createLoginLink(fiscalProfile.stripeConnectAccountId);
    return { url: link.url };
  }

  async createStripeConnectOnboardingLink(userId: string) {
    if (!this.stripe) {
      throw new BadRequestException(
        `I pagamenti tramite ${BRAND.name} non sono ancora configurati su questo ambiente. Aggiungi STRIPE_SECRET_KEY per attivarli.`,
      );
    }
    const professionalProfileId = await this.requireMyProfileId(userId);
    const profile = await this.prisma.professionalProfile.findUnique({ where: { id: professionalProfileId }, include: { user: true, category: true } });
    let fiscalProfile = await this.prisma.professionalFiscalProfile.findUnique({ where: { professionalProfileId } });

    let stripeAccountId = fiscalProfile?.stripeConnectAccountId;
    // Pagamenti online solo dopo dati fiscali e verifica dell'identità
    // (richiesta dell'utente, docs/CHANGELOG.md §262). Chi li aveva già
    // iniziati prosegue.
    if (!stripeAccountId) {
      if (fiscalDataMissing(fiscalProfile).length > 0) throw new BadRequestException("Completa prima i dati fiscali.");
      // Residenza fiscale all'estero: per ora niente pagamenti online (collaudo dell'08/11/2026, E5-04).
      if (fiscalResidenceAbroad(fiscalProfile)) throw new BadRequestException(FISCAL_RESIDENCE_ABROAD_MESSAGE);
      if (profile && identityVerificationNeeded(profile)) throw new BadRequestException("Prima verifica la tua identità, poi puoi attivare i pagamenti online.");
    }
    if (!stripeAccountId) {
      // Dati già dati da lui (nome, nascita, indirizzo, codice fiscale,
      // mestiere, profilo): su Stripe li trova scritti
      // (docs/changelog/2026-10-28-stripe-prova.md).
      const prefill = profile && fiscalProfile
        ? stripeAccountPrefill({
            email: profile.user.email,
            phone: profile.user.phone,
            profile: { id: profile.id, businessName: profile.businessName, city: profile.city, category: profile.category },
            fiscal: fiscalProfile,
            frontendUrl: this.frontendUrl(),
          })
        : null;
      const baseParams: Stripe.V2.Core.AccountCreateParams = {
        contact_email: profile?.user.email ?? undefined,
        display_name: profile?.businessName ?? undefined,
        dashboard: "express",
        identity: { country: "IT", entity_type: fiscalProfile?.entityType === "BUSINESS" ? "company" : "individual" },
        // Merchant: i pagamenti dei lavori nascono sul suo conto (addebito
        // diretto, §268); recipient per i pagamenti dei modelli precedenti.
        configuration: {
          merchant: { capabilities: { card_payments: { requested: true } } },
          recipient: { capabilities: { stripe_balance: { stripe_transfers: { requested: true } } } },
        },
        // Perdite a carico di Stripe ("Managed Risk", decisione di Luca del
        // 23/11/2026, docs/changelog/2026-12-03-perdite-a-stripe-senza-tetto.md):
        // se un conto va in negativo e il professionista non rimborsa, paga
        // Stripe, non la piattaforma. Le commissioni restano a noi
        // (trattenuta unica). Si sceglie solo alla creazione del conto.
        defaults: { currency: "eur", locales: ["it-IT"], responsibilities: { fees_collector: "application", losses_collector: "stripe" } },
        metadata: { professionalProfileId },
      };
      let account: Stripe.V2.Core.Account | null = null;
      if (prefill) {
        try {
          account = await this.stripe.v2.core.accounts.create(
            {
              ...baseParams,
              contact_email: prefill.contact_email ?? baseParams.contact_email,
              identity: prefill.identity,
              configuration: { ...baseParams.configuration, merchant: { ...baseParams.configuration?.merchant, ...(prefill.mcc ? { mcc: prefill.mcc } : {}) } },
              defaults: { ...baseParams.defaults, profile: prefill.defaults?.profile },
            },
            { idempotencyKey: `connect-account-prefill-${professionalProfileId}` },
          );
        } catch (err) {
          // Un dato che Stripe non accetta non deve bloccare l'attivazione:
          // si crea il conto senza, e quei dati li chiede Stripe.
          if (!(err instanceof Stripe.errors.StripeInvalidRequestError)) throw err;
          this.logger.warn(`Dati precompilati rifiutati da Stripe per ${professionalProfileId}: ${err.message}`);
        }
      }
      account ??= await this.stripe.v2.core.accounts.create(baseParams, { idempotencyKey: `connect-account-${professionalProfileId}` });
      stripeAccountId = account.id;
      fiscalProfile = fiscalProfile
        ? await this.prisma.professionalFiscalProfile.update({ where: { professionalProfileId }, data: { stripeConnectAccountId: stripeAccountId } })
        : await this.prisma.professionalFiscalProfile.create({ data: { professionalProfileId, stripeConnectAccountId: stripeAccountId } });
      await this.auditLogService.record({
        entityType: "ProfessionalFiscalProfile",
        entityId: fiscalProfile.id,
        fieldName: "stripeConnectAccountId",
        newValue: stripeAccountId,
        changedByUserId: userId,
        reason: "Creazione account Stripe Connect.",
      });
    } else await this.ensureMerchantConfiguration(stripeAccountId);

    // Niente `configurations` (merchant, recipient): dalla versione 2026-09-30
    // Stripe le ricava da quelle già sull'account e rifiuta il parametro
    // (docs/changelog/2026-11-20-stripe-23-nestjs-12.md).
    const accountLink = await this.stripe.v2.core.accountLinks.create({
      account: stripeAccountId,
      use_case: {
        type: "account_onboarding",
        account_onboarding: {
          // Scheda "Pagamenti online" (docs/changelog/2026-10-28-fisco-e-pagamenti-schede.md); il vecchio indirizzo rimanda qui.
          refresh_url: `${this.frontendUrl()}/dashboard/fiscale/pagamenti?stripeConnect=refresh`,
          return_url: `${this.frontendUrl()}/dashboard/fiscale/pagamenti?stripeConnect=completato`,
        },
      },
    });
    return { url: accountLink.url };
  }

  /**
   * Account creato prima dell'addebito diretto (§268), solo per ricevere
   * trasferimenti: gli si aggiunge la configurazione merchant per accettare
   * le carte. Stripe chiede i dati che mancano nella stessa verifica.
   */
  private async ensureMerchantConfiguration(stripeAccountId: string): Promise<void> {
    if (!this.stripe) return;
    // `applied_configurations` e non `include: ["configuration.merchant"]`:
    // con la Dashboard Express Stripe non fa leggere la configurazione alla
    // piattaforma dopo l'iscrizione (vedi readStripeConnectStatus).
    const account = await this.stripe.v2.core.accounts.retrieve(stripeAccountId);
    if (account.applied_configurations?.includes("merchant")) return;
    await this.stripe.v2.core.accounts.update(stripeAccountId, {
      configuration: { merchant: { capabilities: { card_payments: { requested: true } } } },
    });
  }

  /**
   * Rilegge da Stripe lo stato dell'account del professionista (webhook
   * `account.updated`, ritorno dalla verifica) e lo salva.
   */
  async refreshStripeConnectStatus(stripeAccountId: string): Promise<void> {
    if (!this.stripe) return;
    let status: Awaited<ReturnType<typeof readStripeConnectStatus>>;
    try {
      status = await readStripeConnectStatus(this.stripe, stripeAccountId);
    } catch (err) {
      await this.alertUnreadableAccount(stripeAccountId, err).catch(() => undefined);
      throw err;
    }
    // Pagamenti online attivi quando può accettare le carte (addebito diretto, §268).
    await this.syncStripeConnectStatus(stripeAccountId, status.cardPaymentsActive, status.cardPaymentsActive, status.requirements);
    // IBAN per la DAC7 di nuovo confrontato col conto su Stripe (§247): mai bloccante.
    await this.payoutAccountService?.recheckForStripeAccount(stripeAccountId).catch((err: unknown) => {
      this.logger.warn(`IBAN non ricontrollato per ${stripeAccountId}: ${err instanceof Error ? err.message : String(err)}`);
    });
  }

  /**
   * Stato del conto non riletto (docs/changelog/2026-10-28-stripe-prova.md):
   * il professionista vedrebbe i pagamenti spenti senza saperne il motivo.
   * Avviso agli admin di Finanza al massimo una volta al giorno per conto
   * (la rilettura riparte a ogni apertura della pagina e a ogni webhook).
   */
  private async alertUnreadableAccount(stripeAccountId: string, err: unknown): Promise<void> {
    const now = Date.now();
    const last = this.unreadableAlertAt.get(stripeAccountId);
    if (last !== undefined && now - last < 24 * 60 * 60 * 1000) return;
    this.unreadableAlertAt.set(stripeAccountId, now);
    const message = err instanceof Error ? err.message : String(err);
    this.logger.error(`Stato Stripe non leggibile per ${stripeAccountId}: ${message}`);
    const fiscal = await this.prisma.professionalFiscalProfile.findUnique({
      where: { stripeConnectAccountId: stripeAccountId },
      select: { professionalProfile: { select: { businessName: true } } },
    });
    const admins = await this.prisma.user.findMany({ where: { role: "ADMIN", deletedAt: null }, select: { id: true, adminRoles: true } });
    for (const admin of admins) {
      const roles = admin.adminRoles ?? [];
      if (roles.length > 0 && !roles.includes("SUPER") && !roles.includes("FINANCE")) continue;
      await this.notificationsService.notify(admin.id, "ADMIN_STRIPE_ACCOUNT_UNREADABLE", {
        stripeAccountId,
        businessName: fiscal?.professionalProfile.businessName ?? null,
        error: message.slice(0, 300),
      });
    }
  }

  /** Aggiorna lo stato Stripe Connect dal webhook `account.updated`. */
  async syncStripeConnectStatus(stripeAccountId: string, chargesEnabled: boolean, payoutsEnabled: boolean, requirementsStatus: string | null) {
    const fiscalProfile = await this.prisma.professionalFiscalProfile.findUnique({
      where: { stripeConnectAccountId: stripeAccountId },
      include: { professionalProfile: { select: { userId: true } } },
    });
    if (!fiscalProfile) return;
    await this.prisma.professionalFiscalProfile.update({
      where: { id: fiscalProfile.id },
      data: { stripeChargesEnabled: chargesEnabled, stripePayoutsEnabled: payoutsEnabled, stripeRequirementsStatus: requirementsStatus },
    });
    // Avviso al professionista quando l'account diventa attivo (docs/CHANGELOG.md §241)
    // o quando Stripe lo sospende (§242).
    if (payoutsEnabled && !fiscalProfile.stripePayoutsEnabled) {
      await this.notificationsService.notify(fiscalProfile.professionalProfile.userId, "STRIPE_ACCOUNT_ACTIVE", {});
    } else if (!payoutsEnabled && fiscalProfile.stripePayoutsEnabled) {
      await this.notificationsService.notify(fiscalProfile.professionalProfile.userId, "STRIPE_ACCOUNT_RESTRICTED", {});
    }
  }
}

/** Stessa persona per il link del legale rappresentante: nome e cognome uguali, maiuscole a parte (come la firma del link). */
export function samePerson(before: { firstName: string; lastName: string } | null | undefined, after: { firstName: string; lastName: string }): boolean {
  const key = (person: { firstName: string; lastName: string }) => `${person.firstName.trim().toLowerCase()}|${person.lastName.trim().toLowerCase()}`;
  return !!before && key(before) === key(after);
}
