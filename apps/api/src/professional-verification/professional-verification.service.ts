import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { Prisma, PrismaClient } from "@professionisti/database";
import { PROFESSIONAL_ENTITY_TYPE_LABEL, entityTypeChangeNeedsNewStripeAccount, addItalianWorkingDays, jobIssueWorkingDeadline, type ProfessionalEntityTypeValue, type ProfessionalVerificationFilter, type ProfessionalVerificationRow } from "@professionisti/shared";
import { PRISMA } from "../prisma/prisma.module";
import { AuditLogService } from "../audit-log/audit-log.service";
import { NotificationsService } from "../notifications/notifications.service";
import { verificationValidUntil } from "../identity-verification/validity";
import { closedPeriod } from "../professional-fiscal/entity-history";
import { identityProviderFromEnv } from "../identity-verification/identity-provider-env";

/**
 * Badge "Verificato" dei professionisti. Da docs/CHANGELOG.md §253 lo assegna
 * solo la verifica di documento e selfie (Didit, `markVerifiedByProvider`);
 * all'admin resta "Togli verifica" (la verifica manuale, §200, è stata tolta nel §338).
 * Ogni cambio finisce nel registro azioni e il professionista riceve un avviso.
 */
@Injectable()
export class ProfessionalVerificationService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly auditLogService: AuditLogService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async list(filter: ProfessionalVerificationFilter, q: string): Promise<ProfessionalVerificationRow[]> {
    const search = q.trim();
    const where: Prisma.ProfessionalProfileWhereInput = {
      deletedAt: null,
      invitePendingAt: null,
      isDemo: false,
      verified: filter === "verified",
      ...(search
        ? {
            OR: [
              { businessName: { contains: search, mode: "insensitive" } },
              { city: { contains: search, mode: "insensitive" } },
              { user: { email: { contains: search, mode: "insensitive" } } },
            ],
          }
        : {}),
    };
    const profiles = await this.prisma.professionalProfile.findMany({
      where,
      orderBy:
        filter === "verified"
          ? [{ verifiedAt: "desc" }]
          : // Prima chi ha chiesto la verifica (docs/CHANGELOG.md §201), poi i più vecchi.
            [{ verificationRequestedAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
      take: 200,
      include: {
        category: { select: { label: true } },
        user: { select: { id: true, email: true, name: true, surname: true, phone: true, signupEntityType: true } },
        fiscalProfile: {
          select: { vatNumber: true, fiscalCodiceFiscale: true, entityType: true, stripeConnectAccountId: true, taxIdChecks: { orderBy: { kind: "asc" } } },
        },
        identityVerifications: { orderBy: { createdAt: "desc" }, take: 1 },
      },
    });
    const verifierIds = [...new Set(profiles.map((p) => p.verifiedByUserId).filter((id): id is string => !!id))];
    const verifiers = verifierIds.length
      ? await this.prisma.user.findMany({ where: { id: { in: verifierIds } }, select: { id: true, name: true, surname: true, email: true } })
      : [];
    const verifierName = new Map(verifiers.map((u) => [u.id, [u.name, u.surname].filter(Boolean).join(" ") || u.email || "Admin"]));

    // Stesso documento su altri account (impronta del numero, docs/changelog/2026-12-15-controllo-a-mano-dati-documento.md).
    const hashes = [...new Set(profiles.map((p) => p.identityVerifications[0]?.documentNumberHash).filter((h): h is string => !!h))];
    const sameDocument = hashes.length
      ? await this.prisma.identityVerification.findMany({
          where: { documentNumberHash: { in: hashes } },
          distinct: ["documentNumberHash", "professionalProfileId"],
          select: { documentNumberHash: true, professionalProfileId: true, professionalProfile: { select: { userId: true, businessName: true, deletedAt: true } } },
        })
      : [];
    const otherProfiles = (hash: string | null | undefined, profileId: string) =>
      hash ? sameDocument.filter((v) => v.documentNumberHash === hash && v.professionalProfileId !== profileId) : [];
    const otherAccounts = (hash: string | null | undefined, profileId: string) => otherProfiles(hash, profileId).length;

    const provider = identityProviderFromEnv();
    // Prima i documenti da controllare a mano: hanno una scadenza promessa al professionista.
    const toCheck = (p: (typeof profiles)[number]) => (p.identityVerifications[0]?.status === "NEEDS_REVIEW" ? 0 : 1);
    if (filter !== "verified") profiles.sort((a, b) => toCheck(a) - toCheck(b));

    return profiles.map((profile) => ({
      professionalProfileId: profile.id,
      userId: profile.user.id,
      businessName: profile.businessName,
      ownerName: [profile.user.name, profile.user.surname].filter(Boolean).join(" "),
      email: profile.user.email ?? "",
      phone: profile.user.phone,
      categoryLabel: profile.category.label,
      city: profile.city,
      createdAt: profile.createdAt.toISOString(),
      vatNumber: profile.fiscalProfile?.vatNumber ?? null,
      codiceFiscale: profile.fiscalProfile?.fiscalCodiceFiscale ?? null,
      hasLiabilityInsurance: profile.hasLiabilityInsurance,
      entityType: profile.fiscalProfile?.entityType ?? profile.user.signupEntityType ?? null,
      stripeConnected: !!profile.fiscalProfile?.stripeConnectAccountId,
      verified: profile.verified,
      verificationRequestedAt: profile.verificationRequestedAt?.toISOString() ?? null,
      verifiedAt: profile.verifiedAt?.toISOString() ?? null,
      verifiedByName: profile.verifiedByUserId ? (verifierName.get(profile.verifiedByUserId) ?? null) : null,
      verificationNote: profile.verificationNote,
      identity: profile.identityVerifications[0]
        ? {
            id: profile.identityVerifications[0].id,
            status: profile.identityVerifications[0].status,
            reason: profile.identityVerifications[0].reviewNote ?? profile.identityVerifications[0].reason,
            provider: profile.identityVerifications[0].provider,
            providerSessionId: profile.identityVerifications[0].providerSessionId,
            updatedAt: profile.identityVerifications[0].updatedAt.toISOString(),
            sandbox: profile.identityVerifications[0].sandbox,
            documentExpiresAt: profile.identityVerifications[0].documentExpiresAt?.toISOString() ?? null,
            validUntil: profile.identityVerifications[0].status === "APPROVED" ? verificationValidUntil(profile.identityVerifications[0]).toISOString() : null,
            manualReview: profile.identityVerifications[0].manualReview,
            consoleUrl: provider?.consoleUrl(profile.identityVerifications[0].providerSessionId) ?? null,
            sameDocumentAccounts: otherAccounts(profile.identityVerifications[0].documentNumberHash, profile.id),
            // Gli altri account, per aprirli dalla scheda "Da decidere" (al massimo 5).
            sameDocumentProfiles: otherProfiles(profile.identityVerifications[0].documentNumberHash, profile.id)
              .slice(0, 5)
              .map((v) => ({ professionalProfileId: v.professionalProfileId, userId: v.professionalProfile.userId, businessName: v.professionalProfile.businessName, closed: !!v.professionalProfile.deletedAt })),
            duplicateHeld: profile.identityVerifications[0].status === "NEEDS_REVIEW" && !!profile.identityVerifications[0].duplicateHeldAt,
            // Stessa scadenza dei "Da fare" (admin-queue.service.ts): 2 giorni lavorativi promessi al professionista.
            decideBy:
              profile.identityVerifications[0].status === "NEEDS_REVIEW"
                ? jobIssueWorkingDeadline(addItalianWorkingDays(profile.identityVerifications[0].updatedAt, 2)).toISOString()
                : null,
          }
        : null,
      taxIdChecks: (profile.fiscalProfile?.taxIdChecks ?? []).map((c) => ({ kind: c.kind, status: c.status, detail: c.detail, officialName: c.officialName })),
    }));
  }

  /**
   * Documento e selfie approvati dal fornitore e intestati alla persona dei
   * dati fiscali (docs/CHANGELOG.md §253): badge "Verificato" senza admin.
   */
  async markVerifiedByProvider(professionalProfileId: string, provider: string, reviewedByUserId: string | null = null): Promise<void> {
    const profile = await this.prisma.professionalProfile.findUnique({ where: { id: professionalProfileId }, select: { id: true, userId: true, verified: true } });
    if (!profile || profile.verified) return;
    await this.prisma.professionalProfile.update({
      where: { id: profile.id },
      data: { verified: true, verifiedAt: new Date(), verifiedByUserId: reviewedByUserId, verificationNote: null, verificationRequestedAt: null, identityExpiredAt: null },
    });
    await this.auditLogService.record({
      entityType: "ProfessionalProfile",
      entityId: profile.id,
      fieldName: "verified",
      oldValue: false,
      newValue: true,
      changedByUserId: reviewedByUserId,
      reason: reviewedByUserId
        ? `Documento controllato a mano in Admin (fornitore ${provider})`
        : `Documento e selfie verificati da ${provider}, intestati alla persona dei dati fiscali`,
    });
    await this.notificationsService.notify(profile.userId, "PROFILE_VERIFIED", {});
  }

  async unverify(adminUserId: string, professionalProfileId: string, note: string) {
    const profile = await this.findActive(professionalProfileId);
    if (!profile.verified) throw new BadRequestException("Il profilo non è verificato.");
    await this.prisma.professionalProfile.update({
      where: { id: profile.id },
      data: { verified: false, verifiedAt: null, verifiedByUserId: null, verificationNote: note, identityExpiredAt: null },
    });
    await this.auditLogService.record({
      entityType: "ProfessionalProfile",
      entityId: profile.id,
      fieldName: "verified",
      oldValue: true,
      newValue: false,
      changedByUserId: adminUserId,
      reason: note,
    });
    await this.notificationsService.notify(profile.userId, "PROFILE_VERIFICATION_REMOVED", { note });
    return { professionalProfileId: profile.id, verified: false, verifiedAt: null };
  }

  /**
   * "Cambia tipo" dell'admin (migliorie del collaudo, gruppo 8), per chi si
   * è iscritto col tipo sbagliato: da solo il professionista lo cambia in
   * Dati fiscali, con i blocchi di `entityTypeChange.ts`. Il tipo nuovo vale
   * da subito; i dati che servono per quel tipo li completa lui (finché
   * mancano il profilo esce dalla ricerca, come per chiunque,
   * `publicVisibilityMissing`). Tra privato e partita IVA la persona è la
   * stessa e il badge "Verificato" resta; da o verso un'azienda si toglie, e
   * documento e selfie vanno rifatti
   * (docs/changelog/2026-12-22-cambio-tipo-privato-partita-iva.md).
   */
  async changeEntityType(adminUserId: string, professionalProfileId: string, entityType: ProfessionalEntityTypeValue, note: string) {
    const profile = await this.findActive(professionalProfileId);
    const [user, fiscal] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: profile.userId }, select: { signupEntityType: true } }),
      this.prisma.professionalFiscalProfile.findUnique({
        where: { professionalProfileId: profile.id },
      }),
    ]);
    const current = fiscal?.entityType ?? user?.signupEntityType ?? null;
    if (current === entityType) throw new BadRequestException(`È già "${PROFESSIONAL_ENTITY_TYPE_LABEL[entityType]}".`);
    // Su Stripe il conto è di una persona o di una società: tra le due si
    // passa solo a mano (docs/ops/cambio-tipo-azienda.md).
    const companyChange = entityTypeChangeNeedsNewStripeAccount(current, entityType);
    if (fiscal?.stripeConnectAccountId && companyChange) {
      throw new BadRequestException("Ha già collegato i pagamenti online: il conto Stripe di una persona non può diventare quello di un'azienda, né il contrario. Si fa a mano: la procedura è in docs/ops/cambio-tipo-azienda.md.");
    }
    // Il tipo di prima resta per i lavori già fatti (ricevute, estratti).
    const period = fiscal ? closedPeriod(this.prisma, fiscal, profile.businessName) : null;
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: profile.userId }, data: { signupEntityType: entityType } }),
      ...(period ? [period] : []),
      ...(fiscal
        ? [
            this.prisma.professionalFiscalProfile.update({
              where: { id: fiscal.id },
              // La dichiarazione valeva per i dati di prima: si riconferma con quelli nuovi.
              data: { entityType, fiscalDeclarationAcceptedAt: null },
            }),
          ]
        : []),
    ]);
    await this.auditLogService.record({
      entityType: "ProfessionalFiscalProfile",
      entityId: fiscal?.id ?? profile.id,
      fieldName: "entityType",
      oldValue: current,
      newValue: entityType,
      changedByUserId: adminUserId,
      reason: note,
    });
    if (profile.verified && companyChange) await this.revokeAfterOwnChange(profile.id, adminUserId, `Tipo cambiato in "${PROFESSIONAL_ENTITY_TYPE_LABEL[entityType]}": ${note}`);
    await this.notificationsService.notify(profile.userId, "FISCAL_ENTITY_TYPE_CHANGED", { entityType, label: PROFESSIONAL_ENTITY_TYPE_LABEL[entityType], note });
    return { professionalProfileId: profile.id, entityType };
  }

  /** Richieste di verifica in attesa, per il numero nel menu admin. */
  countPendingRequests(): Promise<number> {
    return this.prisma.professionalProfile.count({
      // Nessun caso dubbio passa all'admin (docs/CHANGELOG.md §255): restano
      // solo le vecchie richieste manuali.
      where: { verificationRequestedAt: { not: null }, verified: false, deletedAt: null, invitePendingAt: null },
    });
  }

  /**
   * Il professionista ha cambiato un dato controllato (partita IVA, codice
   * fiscale, nome dell'attività): la verifica valeva per il dato vecchio,
   * quindi il badge si toglie da solo e il profilo torna "Da verificare".
   */
  async revokeAfterOwnChange(professionalProfileId: string, changedByUserId: string, reason: string): Promise<void> {
    const profile = await this.prisma.professionalProfile.findUnique({
      where: { id: professionalProfileId },
      select: { id: true, userId: true, verified: true, identityExpiredAt: true },
    });
    if (!profile) return;
    // Badge già tolto per documento scaduto: con la persona cambiata non vale più
    // nemmeno la verifica vecchia, servono di nuovo documento e selfie per i preventivi.
    if (!profile.verified) {
      if (profile.identityExpiredAt) await this.prisma.professionalProfile.update({ where: { id: profile.id }, data: { identityExpiredAt: null } });
      return;
    }
    await this.prisma.professionalProfile.update({
      where: { id: profile.id },
      data: { verified: false, verifiedAt: null, verifiedByUserId: null, verificationNote: reason, identityExpiredAt: null },
    });
    await this.auditLogService.record({
      entityType: "ProfessionalProfile",
      entityId: profile.id,
      fieldName: "verified",
      oldValue: true,
      newValue: false,
      changedByUserId,
      reason,
    });
    await this.notificationsService.notify(profile.userId, "PROFILE_VERIFICATION_REMOVED", { note: reason });
  }

  /**
   * Badge nel tempo (decisione dell'utente, docs/CHANGELOG.md §338): tolto
   * quando il documento della verifica scade (`expired`, il professionista
   * continua a inviare preventivi mentre la rifà) o quando l'unica verifica
   * approvata era una prova (`DIDIT_SANDBOX`).
   */
  async revokeOverTime(professionalProfileId: string, reason: string, expired: boolean): Promise<void> {
    const profile = await this.prisma.professionalProfile.findUnique({ where: { id: professionalProfileId }, select: { id: true, userId: true, verified: true } });
    if (!profile?.verified) return;
    await this.prisma.professionalProfile.update({
      where: { id: profile.id },
      data: { verified: false, verifiedAt: null, verifiedByUserId: null, verificationNote: reason, identityExpiredAt: expired ? new Date() : null },
    });
    await this.auditLogService.record({
      entityType: "ProfessionalProfile",
      entityId: profile.id,
      fieldName: "verified",
      oldValue: true,
      newValue: false,
      reason,
    });
    await this.notificationsService.notify(profile.userId, "PROFILE_VERIFICATION_REMOVED", { note: reason });
  }

  private async findActive(professionalProfileId: string) {
    const profile = await this.prisma.professionalProfile.findUnique({
      where: { id: professionalProfileId },
      select: { id: true, userId: true, businessName: true, verified: true, deletedAt: true, invitePendingAt: true },
    });
    if (!profile || profile.deletedAt) throw new NotFoundException("Profilo non trovato.");
    if (profile.invitePendingAt) throw new BadRequestException("Il professionista non ha ancora confermato il profilo.");
    return profile;
  }
}
