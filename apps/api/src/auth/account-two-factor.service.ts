import { BadRequestException, ConflictException, ForbiddenException, HttpException, HttpStatus, Inject, Injectable, Logger } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import type { PrismaClient } from "@professionisti/database";
import qrcode from "qrcode-generator";
import { PRISMA } from "../prisma/prisma.module";
import { EmailService } from "../email/email.service";
import { EMAIL_BRAND } from "../email/email-brand";
import { accountCodeLockedEmail, accountTwoFactorCodeEmail, accountTwoFactorEmail } from "../email/templates/account-emails";
import { encryptFiscal, readFiscal } from "../common/fiscal-crypto";
import {
  ADMIN_RESET_CODE_MINUTES,
  ADMIN_RESET_CODE_RESEND_SECONDS,
  groupedSecret,
  hashResetCode,
  matchTotp,
  newResetCode,
  newTotpSecret,
  otpauthUrl,
} from "../admin/admin-two-factor";
import { sessionExpiresIn, sessionTokenPayload } from "./jwt-auth.guard";
import { loginDeviceLabel } from "./login-device";
import { maskEmail } from "./email-change";

/** Come l'area admin: il codice ha solo 6 cifre, dopo 5 sbagliati di fila l'account si ferma 15 minuti. */
export const ACCOUNT_2FA_MAX_FAILURES = 5;
export const ACCOUNT_2FA_LOCK_MINUTES = 15;
export const ACCOUNT_2FA_WRONG_CODE_MESSAGE = "Codice non corretto. Controlla l'app e scrivi il codice che vedi adesso.";

type TwoFactorUser = {
  id: string;
  email: string | null;
  name: string | null;
  role: string;
  sessionVersion: number;
  loginLockedUntil: Date | null;
  adminTotpSecret: string | null;
  adminTotpEnabledAt: Date | null;
  adminTotpLastStep: number | null;
  adminResetCodeHash: string | null;
  adminResetCodeExpiresAt: Date | null;
  adminResetCodeSentAt: Date | null;
};

const TWO_FACTOR_SELECT = {
  id: true,
  email: true,
  name: true,
  role: true,
  sessionVersion: true,
  loginLockedUntil: true,
  adminTotpSecret: true,
  adminTotpEnabledAt: true,
  adminTotpLastStep: true,
  adminResetCodeHash: true,
  adminResetCodeExpiresAt: true,
  adminResetCodeSentAt: true,
} as const;

/** Campi azzerati quando la verifica si toglie (con il codice dell'app o con quello via email). */
const CLEARED_TWO_FACTOR = {
  adminTotpSecret: null,
  adminTotpEnabledAt: null,
  adminTotpLastStep: null,
  adminResetCodeHash: null,
  adminResetCodeExpiresAt: null,
  failedLoginCount: 0,
  loginLockedUntil: null,
} as const;

/**
 * Verifica in due passaggi a scelta per chi lavora sul sito
 * (docs/changelog/2026-12-11-attacchi-altri-siti.md, punto 9): stessi codici
 * a 6 cifre dell'area admin (§359) e stessi campi `adminTotp*`, perché un
 * account ne ha una sola. Gli admin restano sulla loro (area admin ogni 8
 * ore), qui non entrano. Attivata, dopo la password o Google il sito chiede
 * il codice dell'app; telefono perso: codice via email, la verifica si toglie.
 */
@Injectable()
export class AccountTwoFactorService {
  private readonly logger = new Logger(AccountTwoFactorService.name);

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly jwt: JwtService,
    private readonly emailService: EmailService,
  ) {}

  private async user(userId: string): Promise<TwoFactorUser> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: TWO_FACTOR_SELECT });
    if (!user) throw new ForbiddenException("Account non trovato.");
    return user;
  }

  private async accountUser(userId: string): Promise<TwoFactorUser> {
    const user = await this.user(userId);
    if (user.role === "ADMIN") throw new ForbiddenException("Per gli admin la verifica in due passaggi si gestisce nell'area admin.");
    return user;
  }

  async status(userId: string) {
    const user = await this.accountUser(userId);
    return { enabled: Boolean(user.adminTotpEnabledAt) };
  }

  /** Chiave nuova (non ancora attiva) con il suo codice QR: si può ripetere finché non si conferma. */
  async setup(userId: string) {
    const user = await this.accountUser(userId);
    if (user.adminTotpEnabledAt) throw new ConflictException("La verifica in due passaggi è già attiva.");
    const secret = newTotpSecret();
    await this.prisma.user.update({ where: { id: user.id }, data: { adminTotpSecret: encryptFiscal(secret), adminTotpLastStep: null } });
    const url = otpauthUrl(secret, user.email ?? user.id, EMAIL_BRAND.name);
    return { secret: groupedSecret(secret), otpauthUrl: url, qrCode: qrDataUrl(url) };
  }

  /**
   * Primo codice giusto: la verifica è attiva. Gli altri dispositivi escono
   * (chi aveva già rubato l'accesso resta fuori), questo riceve un token nuovo.
   */
  async enable(userId: string, typed: string, userAgent: string | undefined) {
    const user = await this.accountUser(userId);
    if (user.adminTotpEnabledAt) throw new ConflictException("La verifica in due passaggi è già attiva.");
    this.assertNotLocked(user);
    const secret = readFiscal(user.adminTotpSecret);
    if (!secret) throw new BadRequestException("Ricomincia: premi di nuovo \"Attiva\" per avere un codice QR nuovo.");
    const step = matchTotp(secret, typed, null);
    if (step === null) return this.recordFailure(user);
    const now = new Date();
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: { adminTotpEnabledAt: now, adminTotpLastStep: step, failedLoginCount: 0, loginLockedUntil: null, sessionVersion: { increment: 1 } },
      select: { sessionVersion: true },
    });
    await this.notify(user, { event: "enabled", label: loginDeviceLabel(userAgent), at: now });
    return { token: this.fullToken({ ...user, sessionVersion: updated.sessionVersion }) };
  }

  /** Togliere la verifica chiede il codice dell'app: chi trova il telefono sbloccato con il sito aperto non basta. */
  async disable(userId: string, typed: string, userAgent: string | undefined) {
    const user = await this.accountUser(userId);
    if (!user.adminTotpEnabledAt) throw new BadRequestException("La verifica in due passaggi non è attiva.");
    this.assertNotLocked(user);
    await this.useAppCode(user, typed);
    await this.prisma.user.update({ where: { id: user.id }, data: CLEARED_TWO_FACTOR });
    await this.notify(user, { event: "disabled", label: loginDeviceLabel(userAgent), at: new Date() });
    return { enabled: false };
  }

  /** Schermata del codice all'accesso: l'email mascherata per "Ho perso il telefono". */
  async loginStatus(userId: string, pending: boolean | undefined) {
    this.assertPending(pending);
    const user = await this.user(userId);
    return { email: user.email ? maskEmail(user.email) : null };
  }

  /** Codice dell'app giusto: token completo per questo dispositivo. */
  async completeLogin(userId: string, pending: boolean | undefined, typed: string) {
    this.assertPending(pending);
    const user = await this.user(userId);
    if (!user.adminTotpEnabledAt) return { token: this.fullToken(user) };
    this.assertNotLocked(user);
    await this.useAppCode(user, typed);
    return { token: this.fullToken(user) };
  }

  /** Telefono perso, primo passo: codice di 6 cifre all'email dell'account. Serve quindi la password e l'email. */
  async sendLoginEmailCode(userId: string, pending: boolean | undefined) {
    this.assertPending(pending);
    const user = await this.user(userId);
    if (!user.adminTotpEnabledAt) throw new BadRequestException("La verifica in due passaggi non è attiva.");
    if (!user.email) throw new BadRequestException("Questo account non ha un'email: scrivici dal modulo Contatti.");
    this.assertNotLocked(user);
    const now = new Date();
    if (user.adminResetCodeSentAt && now.getTime() - user.adminResetCodeSentAt.getTime() < ADMIN_RESET_CODE_RESEND_SECONDS * 1000) {
      throw new HttpException("Ti abbiamo appena mandato un codice: aspetta un minuto prima di chiederne un altro.", HttpStatus.TOO_MANY_REQUESTS);
    }
    const code = newResetCode();
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        adminResetCodeHash: hashResetCode(user.id, code),
        adminResetCodeExpiresAt: new Date(now.getTime() + ADMIN_RESET_CODE_MINUTES * 60 * 1000),
        adminResetCodeSentAt: now,
      },
    });
    await this.emailService.send({ to: user.email, ...accountTwoFactorCodeEmail(user.name, code, ADMIN_RESET_CODE_MINUTES) });
    return { email: maskEmail(user.email) };
  }

  /** Telefono perso, secondo passo: si entra, la verifica si toglie e gli altri dispositivi escono. */
  async confirmLoginEmailCode(userId: string, pending: boolean | undefined, typed: string, userAgent: string | undefined) {
    this.assertPending(pending);
    const user = await this.user(userId);
    this.assertNotLocked(user);
    const now = new Date();
    const valid =
      user.adminResetCodeHash !== null &&
      user.adminResetCodeExpiresAt !== null &&
      user.adminResetCodeExpiresAt > now &&
      user.adminResetCodeHash === hashResetCode(user.id, typed);
    if (!valid) {
      if (user.adminResetCodeExpiresAt && user.adminResetCodeExpiresAt <= now) {
        throw new BadRequestException("Il codice è scaduto: chiedine uno nuovo.");
      }
      return this.recordFailure(user);
    }
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: { ...CLEARED_TWO_FACTOR, sessionVersion: { increment: 1 } },
      select: { sessionVersion: true },
    });
    await this.notify(user, { event: "reset-by-email", label: loginDeviceLabel(userAgent), at: now });
    return { token: this.fullToken({ ...user, sessionVersion: updated.sessionVersion }) };
  }

  private assertPending(pending: boolean | undefined): void {
    if (!pending) throw new BadRequestException("Sei già entrato.");
  }

  /** Codice dell'app: un codice già usato (o più vecchio) non vale più, nemmeno da due richieste insieme. */
  private async useAppCode(user: TwoFactorUser, typed: string): Promise<void> {
    const secret = readFiscal(user.adminTotpSecret);
    const step = secret ? matchTotp(secret, typed, user.adminTotpLastStep) : null;
    if (step === null) return this.recordFailure(user);
    const saved = await this.prisma.user.updateMany({
      where: { id: user.id, OR: [{ adminTotpLastStep: null }, { adminTotpLastStep: { lt: step } }] },
      data: { adminTotpLastStep: step, failedLoginCount: 0, loginLockedUntil: null },
    });
    if (saved.count === 0) return this.recordFailure(user);
  }

  private fullToken(user: { id: string; sessionVersion: number; role: string }): string {
    return this.jwt.sign(sessionTokenPayload(user), { expiresIn: sessionExpiresIn(user.role) });
  }

  private assertNotLocked(user: TwoFactorUser): void {
    if (user.loginLockedUntil && user.loginLockedUntil > new Date()) {
      throw new HttpException(lockedMessage(user.loginLockedUntil), HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  /** Codice sbagliato: dopo ACCOUNT_2FA_MAX_FAILURES di fila l'account si ferma (anche la password) e arriva un'email. */
  private async recordFailure(user: TwoFactorUser): Promise<never> {
    const { failedLoginCount } = await this.prisma.user.update({
      where: { id: user.id },
      data: { failedLoginCount: { increment: 1 } },
      select: { failedLoginCount: true },
    });
    if (failedLoginCount >= ACCOUNT_2FA_MAX_FAILURES) {
      const lockedUntil = new Date(Date.now() + ACCOUNT_2FA_LOCK_MINUTES * 60 * 1000);
      const locked = await this.prisma.user.updateMany({
        where: { id: user.id, failedLoginCount: { gte: ACCOUNT_2FA_MAX_FAILURES } },
        data: { failedLoginCount: 0, loginLockedUntil: lockedUntil },
      });
      if (locked.count > 0) {
        if (user.email) await this.emailService.send({ to: user.email, ...accountCodeLockedEmail(user.name, ACCOUNT_2FA_LOCK_MINUTES) });
        throw new HttpException(lockedMessage(lockedUntil), HttpStatus.TOO_MANY_REQUESTS);
      }
    }
    throw new BadRequestException(ACCOUNT_2FA_WRONG_CODE_MESSAGE);
  }

  private async notify(user: TwoFactorUser, change: Parameters<typeof accountTwoFactorEmail>[1]): Promise<void> {
    if (!user.email) return;
    try {
      await this.emailService.send({ to: user.email, ...accountTwoFactorEmail(user.name, change) });
    } catch (error) {
      // L'email non deve mai impedire l'accesso: l'errore resta nei log (e in Sentry).
      this.logger.warn(`Email della verifica in due passaggi non inviata: ${error instanceof Error ? error.message : error}`);
    }
  }
}

function lockedMessage(lockedUntil: Date): string {
  const minutes = Math.max(1, Math.ceil((lockedUntil.getTime() - Date.now()) / 60_000));
  return `Troppi codici sbagliati. Per sicurezza riprova tra ${minutes === 1 ? "1 minuto" : `${minutes} minuti`}.`;
}

/** Codice QR come immagine SVG: il sito lo mostra con un semplice <img>. */
function qrDataUrl(text: string): string {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const svg = qr.createSvgTag({ cellSize: 4, margin: 4, scalable: true });
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}
