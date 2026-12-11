import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/**
 * Cambio dell'email dell'account (docs/changelog/2026-12-11-attacchi-altri-siti.md).
 *
 * Il furto di un account passa quasi sempre di qui: chi entra una volta (un
 * telefono lasciato aperto, una sessione rubata) cambia l'email e poi chiede
 * una password nuova al suo indirizzo. Così:
 * - un'email già confermata si cambia solo con la password attuale, o per
 *   chi entra solo con Google subito dopo essere rientrato;
 * - il vecchio indirizzo riceve un avviso con "Blocca l'account", che vale
 *   7 giorni e rimette l'email di prima.
 */

/** Chi entra solo con Google rientra da meno di questi minuti per cambiare email. */
export const EMAIL_CHANGE_RECENT_LOGIN_MINUTES = 10;
/** Quanto vale il link "Blocca l'account" nell'avviso al vecchio indirizzo. */
export const EMAIL_CHANGE_UNDO_DAYS = 7;

export const EMAIL_CHANGE_PASSWORD_MESSAGE = "Per cambiare email scrivi la tua password attuale.";
export const EMAIL_CHANGE_WRONG_PASSWORD_MESSAGE = "La password attuale non è giusta.";
export const EMAIL_CHANGE_GOOGLE_MESSAGE =
  "Per sicurezza esci, rientra con Google e cambia l'email entro 10 minuti.";

export type EmailChangeCheck = "free" | "password" | "recent-login";

/**
 * Cosa serve per cambiare email. Un'email mai confermata (scritta male
 * all'iscrizione) si corregge senza altro: non ha mai provato chi è il
 * titolare, e la nuova va comunque confermata.
 */
export function emailChangeCheck(user: { emailVerifiedAt: Date | null; passwordHash: string | null }): EmailChangeCheck {
  if (!user.emailVerifiedAt) return "free";
  return user.passwordHash ? "password" : "recent-login";
}

/** Il token di accesso è stato emesso da poco (`iat` in secondi). */
export function isRecentLogin(issuedAt: number | undefined, now: number = Date.now()): boolean {
  if (typeof issuedAt !== "number") return false;
  return now - issuedAt * 1000 <= EMAIL_CHANGE_RECENT_LOGIN_MINUTES * 60 * 1000;
}

type UndoPayload = { userId: string; oldEmail: string; newEmail: string; expiresAt: number };

function key(): Buffer {
  return createHash("sha256")
    .update(`email-change-undo:${process.env.JWT_SECRET ?? "dev-secret-change-me"}`)
    .digest();
}

function sign(body: string): string {
  return createHmac("sha256", key()).update(body).digest("base64url");
}

/**
 * Link firmato del pulsante "Blocca l'account". Porta l'email di prima e
 * quella nuova: vale solo finché l'account ha ancora l'email nuova, così non
 * si può usare dopo un cambio successivo fatto dal titolare.
 */
export function emailChangeUndoToken(payload: Omit<UndoPayload, "expiresAt">, now: number = Date.now()): string {
  const full: UndoPayload = { ...payload, expiresAt: now + EMAIL_CHANGE_UNDO_DAYS * 86_400_000 };
  const body = Buffer.from(JSON.stringify(full)).toString("base64url");
  return `${body}.${sign(body)}`;
}

export function readEmailChangeUndoToken(token: string, now: number = Date.now()): UndoPayload | null {
  const dot = token.lastIndexOf(".");
  if (dot <= 0 || token.length > 2000) return null;
  const body = token.slice(0, dot);
  const given = Buffer.from(token.slice(dot + 1));
  const expected = Buffer.from(sign(body));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Partial<UndoPayload>;
    if (typeof parsed.userId !== "string" || typeof parsed.oldEmail !== "string" || typeof parsed.newEmail !== "string" || typeof parsed.expiresAt !== "number") {
      return null;
    }
    if (parsed.expiresAt < now) return null;
    return parsed as UndoPayload;
  } catch {
    return null;
  }
}

/** "mario.rossi@gmail.com" → "ma•••@gmail.com": il vecchio indirizzo vede dove è andato l'account, non tutto. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at <= 0) return "•••";
  const local = email.slice(0, at);
  return `${local.slice(0, Math.min(2, local.length))}•••${email.slice(at)}`;
}
