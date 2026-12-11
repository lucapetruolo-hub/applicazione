import { CanActivate, ExecutionContext, ForbiddenException, Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { randomBytes } from "node:crypto";
import type { PrismaClient } from "@professionisti/database";
import type { Request } from "express";
import { PRISMA } from "../prisma/prisma.module";

/**
 * `adminVerifiedAt`: quando (secondi) è stato dato il codice della verifica in
 * due passaggi dell'area admin, se il token lo porta (docs/CHANGELOG.md §359).
 */
export type AuthenticatedRequest = Request & {
  user: {
    userId: string;
    adminVerifiedAt?: number;
    /** Codice e scadenza (secondi) di questo token, per "Esci" (`POST /auth/logout`). */
    session?: { jti?: string; exp?: number };
    /** Quando (secondi) è stato emesso il token: il cambio email chiede un accesso recente a chi entra solo con Google. */
    issuedAt?: number;
    /** Password (o Google) giusta ma manca ancora il codice della verifica in due passaggi (ACCOUNT_2FA_PENDING_ROUTES). */
    secondStepPending?: boolean;
  };
};

/**
 * Contenuto del token di accesso: l'utente e la versione delle sessioni di
 * quando è stato emesso (controllo sicurezza, docs/CHANGELOG.md §292). I token
 * emessi prima non hanno `sv` e valgono come versione 0.
 */
export type SessionTokenPayload = { sub: string; sv?: number; amfa?: number; jti?: string; exp?: number; iat?: number; mfa?: "pending" };

/**
 * Verifica in due passaggi a scelta di chi lavora sul sito
 * (docs/changelog/2026-12-11-attacchi-altri-siti.md): dopo la password o
 * Google il token porta `mfa: "pending"`, dura pochi minuti e apre solo
 * queste rotte, quelle che servono a dare il codice o a uscire.
 */
export const ACCOUNT_2FA_PENDING_ROUTES = new Set([
  "GET /auth/2fa/login",
  "POST /auth/2fa/login",
  "POST /auth/2fa/login/email-code",
  "POST /auth/2fa/login/email-code/confirm",
  "POST /auth/logout",
]);
export const SECOND_STEP_PENDING_MESSAGE = "Per entrare scrivi prima il codice dell'app sul telefono.";
export const SECOND_STEP_TOKEN_MINUTES = 10;

/**
 * `jti`: codice casuale di questo accesso, che "Esci" mette tra gli accessi
 * chiusi (`revoked_sessions`, controllo dell'08/11). I token emessi prima non
 * lo hanno: per quelli "Esci" chiude tutti gli accessi dell'account.
 */
export function sessionTokenPayload(user: { id: string; sessionVersion: number }): SessionTokenPayload {
  return { sub: user.id, sv: user.sessionVersion, jti: randomBytes(16).toString("base64url") };
}

/**
 * Durata del login: 30 giorni, 7 per gli admin (docs/CHANGELOG.md §359). Un
 * account admin rubato resta aperto meno a lungo; l'area admin chiede in più
 * il codice della verifica in due passaggi ogni ADMIN_2FA_VALID_HOURS ore.
 */
export function sessionExpiresIn(role: string): "7d" | "30d" {
  return role === "ADMIN" ? "7d" : "30d";
}

/** Il token è stato emesso prima dell'ultimo cambio o recupero della password. */
export function isRevokedSession(payload: SessionTokenPayload, sessionVersion: number): boolean {
  return (payload.sv ?? 0) !== sessionVersion;
}

/** Messaggio unico per un account sospeso, anche al login (AuthService). */
export const SUSPENDED_ACCOUNT_MESSAGE =
  "Il tuo account è stato sospeso dopo una segnalazione. Se ritieni sia un errore, scrivici dal modulo Contatti.";

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    @Inject(PRISMA) private readonly prisma: PrismaClient,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const authHeader = request.headers.authorization;
    const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : undefined;

    if (!token) {
      throw new UnauthorizedException("Token mancante.");
    }

    let payload: SessionTokenPayload;
    try {
      payload = this.jwt.verify<SessionTokenPayload>(token);
    } catch {
      throw new UnauthorizedException("Token non valido o scaduto.");
    }
    const userId = payload.sub;

    // Sospensione decisa da un admin (docs/CHANGELOG.md §144): letta dal
    // database a ogni richiesta, perché un token già emesso resta valido per
    // 30 giorni e una sospensione che vale solo al prossimo login non
    // sospenderebbe nulla. Stesso principio di AdminGuard (ruolo riletto).
    const [user, closed] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: userId }, select: { suspendedAt: true, sessionVersion: true } }),
      payload.jti ? this.prisma.revokedSession.findUnique({ where: { jti: payload.jti }, select: { jti: true } }) : null,
    ]);
    // Password cambiata o reimpostata dopo l'emissione: l'accesso è chiuso.
    // Anche per un account che non esiste più (E2-04 del controllo
    // dell'08/11): prima la richiesta proseguiva e finiva in 404 o 500. E per
    // un accesso chiuso con "Esci" (stesso controllo).
    if (!user || closed || isRevokedSession(payload, user.sessionVersion)) {
      throw new UnauthorizedException("Token non valido o scaduto.");
    }
    if (user.suspendedAt) {
      throw new ForbiddenException(SUSPENDED_ACCOUNT_MESSAGE);
    }
    const secondStepPending = payload.mfa === "pending";
    if (secondStepPending && !ACCOUNT_2FA_PENDING_ROUTES.has(`${request.method} ${request.path}`)) {
      throw new UnauthorizedException(SECOND_STEP_PENDING_MESSAGE);
    }

    (request as AuthenticatedRequest).user = {
      userId,
      ...(typeof payload.amfa === "number" ? { adminVerifiedAt: payload.amfa } : {}),
      ...(payload.jti ? { session: { jti: payload.jti, exp: payload.exp } } : {}),
      ...(typeof payload.iat === "number" ? { issuedAt: payload.iat } : {}),
      ...(secondStepPending ? { secondStepPending: true } : {}),
    };
    return true;
  }
}
