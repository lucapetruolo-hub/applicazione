import { randomInt, timingSafeEqual } from "node:crypto";
import { BadRequestException, HttpException, HttpStatus, Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { PrismaClient } from "@professionisti/database";
import { CLAUSES_APPROVAL_TEXT, CLAUSES_VERSION, HEAVY_CLAUSES, clausesApplyTo, type ApproveClausesInput, type ClauseApprovalStatus } from "@professionisti/shared";
import { EMAIL_CODE_MAX_ATTEMPTS, EMAIL_CODE_MINUTES, emailCodeResendWait, emailCodeValidFor, hashEmailCode } from "../auth/auth.service";
import { EmailService } from "../email/email.service";
import { clauseApprovalCodeEmail } from "../email/templates/account-emails";
import { PRISMA } from "../prisma/prisma.module";
import { clauseApprovalNeeded } from "./clause-approval-needed";

/** Il testo letto sulla pagina, salvato come prova: una riga per clausola e la frase della casella. */
export function clausesTextForRecord(): string {
  return [...HEAVY_CLAUSES.map((c) => `Punto ${c.point} dei Termini, ${c.title}: ${c.lines.join(" ")}`), CLAUSES_APPROVAL_TEXT].join("\n");
}

/**
 * Approvazione a parte delle clausole pesanti dei Termini (artt. 1341-1342
 * c.c., docs/changelog/2026-12-23-clausole-da-approvare.md): casella con
 * l'elenco dei punti, poi un codice di 6 cifre mandato all'email
 * dell'account. Resta salvato il testo letto, la versione, la data e l'ora.
 */
@Injectable()
export class ClauseApprovalService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly emailService: EmailService,
  ) {}

  private async loadMine(userId: string) {
    const profile = await this.prisma.professionalProfile.findUnique({
      where: { userId },
      select: {
        id: true,
        isDemo: true,
        deletedAt: true,
        clausesApprovedVersion: true,
        clausesApprovedAt: true,
        fiscalProfile: { select: { entityType: true } },
        clauseApprovals: { where: { version: CLAUSES_VERSION } },
        user: { select: { email: true, name: true } },
      },
    });
    if (!profile || profile.deletedAt) throw new NotFoundException("Completa prima il tuo profilo professionista.");
    return profile;
  }

  async status(userId: string): Promise<ClauseApprovalStatus> {
    const profile = await this.loadMine(userId);
    const row = profile.clauseApprovals[0] ?? null;
    return {
      needed: clauseApprovalNeeded(profile, profile.fiscalProfile?.entityType),
      approvedAt: profile.clausesApprovedVersion === CLAUSES_VERSION ? (profile.clausesApprovedAt?.toISOString() ?? null) : null,
      email: profile.user.email,
      codeValidForSeconds: row ? emailCodeValidFor({ emailCodeHash: row.codeHash, emailCodeExpiresAt: row.codeExpiresAt, emailCodeAttempts: row.codeAttempts }) : 0,
      resendInSeconds: emailCodeResendWait(row?.codeSentAt ?? null),
    };
  }

  /** Manda (o rimanda) il codice, al massimo uno ogni 60 secondi. */
  async sendCode(userId: string): Promise<ClauseApprovalStatus> {
    const profile = await this.loadMine(userId);
    const entityType = profile.fiscalProfile?.entityType ?? null;
    if (!entityType || !clausesApplyTo(entityType)) {
      throw new BadRequestException("Le clausole si approvano solo con partita IVA o come azienda: compila prima i dati fiscali.");
    }
    if (profile.clausesApprovedVersion === CLAUSES_VERSION) throw new BadRequestException("Hai già approvato queste clausole.");
    if (!profile.user.email) throw new BadRequestException("Aggiungi prima un'email al tuo account.");
    const wait = emailCodeResendWait(profile.clauseApprovals[0]?.codeSentAt ?? null);
    if (wait > 0) throw new HttpException(`Ti abbiamo appena mandato un codice. Puoi chiederne un altro tra ${wait} secondi.`, HttpStatus.TOO_MANY_REQUESTS);

    const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
    const now = Date.now();
    const data = {
      text: clausesTextForRecord(),
      entityType,
      codeHash: hashEmailCode(userId, code),
      codeExpiresAt: new Date(now + EMAIL_CODE_MINUTES * 60_000),
      codeAttempts: 0,
      codeSentAt: new Date(now),
    };
    await this.prisma.clauseApproval.upsert({
      where: { professionalProfileId_version: { professionalProfileId: profile.id, version: CLAUSES_VERSION } },
      create: { professionalProfileId: profile.id, version: CLAUSES_VERSION, ...data },
      update: data,
    });
    await this.emailService.send({ to: profile.user.email, ...clauseApprovalCodeEmail(profile.user.name, { code, minutes: EMAIL_CODE_MINUTES }) });
    return this.status(userId);
  }

  /** Stesse regole del codice di conferma dell'email: 5 tentativi, contati prima del confronto. */
  async approve(userId: string, input: ApproveClausesInput): Promise<ClauseApprovalStatus> {
    if (input.version !== CLAUSES_VERSION) {
      throw new BadRequestException("Le clausole sono cambiate mentre la pagina era aperta: ricarica la pagina e rileggile.");
    }
    const profile = await this.loadMine(userId);
    if (profile.clausesApprovedVersion === CLAUSES_VERSION) return this.status(userId);
    const row = profile.clauseApprovals[0];
    if (!row?.codeHash || !row.codeExpiresAt || row.codeExpiresAt < new Date()) {
      throw new BadRequestException("Il codice è scaduto. Chiedine uno nuovo: arriva in pochi secondi.");
    }
    const counted = await this.prisma.clauseApproval.updateMany({
      where: { id: row.id, codeAttempts: { lt: EMAIL_CODE_MAX_ATTEMPTS } },
      data: { codeAttempts: { increment: 1 } },
    });
    if (counted.count === 0) throw new BadRequestException("Hai sbagliato il codice troppe volte. Chiedine uno nuovo.");
    if (!timingSafeEqual(Buffer.from(row.codeHash, "hex"), Buffer.from(hashEmailCode(userId, input.code), "hex"))) {
      const left = EMAIL_CODE_MAX_ATTEMPTS - (row.codeAttempts + 1);
      throw new BadRequestException(
        left > 0
          ? `Codice non corretto. Controlla l'ultima email ricevuta: ${left === 1 ? "ti resta 1 tentativo" : `ti restano ${left} tentativi`}.`
          : "Codice non corretto. Hai finito i tentativi: chiedi un codice nuovo.",
      );
    }
    const approvedAt = new Date();
    await this.prisma.$transaction([
      this.prisma.clauseApproval.update({ where: { id: row.id }, data: { approvedAt, codeHash: null, codeExpiresAt: null } }),
      this.prisma.professionalProfile.update({ where: { id: profile.id }, data: { clausesApprovedVersion: CLAUSES_VERSION, clausesApprovedAt: approvedAt } }),
    ]);
    return this.status(userId);
  }
}
