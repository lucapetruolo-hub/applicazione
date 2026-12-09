import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { Prisma, type PrismaClient } from "@professionisti/database";

/**
 * `nonce` dell'accesso con Google emesso dal server (controllo pre-lancio
 * dell'08/11, miglioria di E2-01, docs/changelog/2026-11-08-sicurezza-controllo-lancio.md).
 *
 * Prima lo creava il browser e lo controllava solo il browser: un `id_token`
 * rubato (vale un'ora) portato direttamente a `POST /auth/google/verify`
 * entrava. Ora il sito chiede il `nonce` al server (`POST /auth/google/nonce`),
 * Google lo scrive nel token e il server accetta solo un `nonce` firmato da
 * lui, non scaduto e mai usato prima.
 *
 * Firmato con una chiave legata a `JWT_SECRET` ma distinta dalle sessioni
 * (come i link dei promemoria): emetterlo non occupa spazio. Quelli usati
 * stanno nella tabella `used_google_nonces` fino alla scadenza: dal 09/12/2026
 * non più in memoria, così valgono anche dopo un riavvio e tra più copie
 * dell'API (docs/changelog/2026-12-09-database-free-scaduto.md).
 */

/** Quanto vale un `nonce`: il sito ne chiede uno nuovo ogni 20 minuti. */
export const GOOGLE_NONCE_TTL_MS = 30 * 60_000;

export type GoogleNonceStore = Pick<PrismaClient, "usedGoogleNonce">;

function key(): Buffer {
  return createHash("sha256").update(`google-nonce:${process.env.JWT_SECRET ?? "dev-secret-change-me"}`).digest();
}

function sign(body: string): string {
  return createHmac("sha256", key()).update(body).digest("base64url");
}

export function issueGoogleNonce(now = Date.now()): string {
  const body = `${(now + GOOGLE_NONCE_TTL_MS).toString(36)}.${randomBytes(16).toString("base64url")}`;
  return `${body}.${sign(body)}`;
}

/** La parte casuale e la scadenza, se il `nonce` è firmato da noi e non scaduto. */
export function parseGoogleNonce(nonce: string | undefined, now = Date.now()): { random: string; expiresAt: Date } | null {
  if (!nonce || nonce.length > 200) return null;
  const parts = nonce.split(".");
  if (parts.length !== 3) return null;
  const [expires, random, signature] = parts as [string, string, string];
  const expected = Buffer.from(sign(`${expires}.${random}`));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  const expiresAt = parseInt(expires, 36);
  if (!Number.isFinite(expiresAt) || expiresAt <= now) return null;
  return { random, expiresAt: new Date(expiresAt) };
}

/**
 * Il `nonce` è nostro, non scaduto e mai usato? Non lo consuma: serve a
 * rifiutare subito un token estraneo senza bruciare il `nonce` quando la
 * richiesta torna indietro solo per farsi ripetere con lo stesso token
 * (consenso mancante, 09/12/2026).
 */
export async function checkGoogleNonce(store: GoogleNonceStore, nonce: string | undefined, now = Date.now()): Promise<boolean> {
  const parsed = parseGoogleNonce(nonce, now);
  if (!parsed) return false;
  return !(await store.usedGoogleNonce.findUnique({ where: { random: parsed.random } }));
}

/**
 * `true` se il `nonce` è nostro, non scaduto e mai usato; da qui in poi non
 * vale più. L'uso è un solo `INSERT` sulla chiave: due richieste con lo stesso
 * `nonce`, anche su copie diverse dell'API, non passano entrambe.
 */
export async function redeemGoogleNonce(store: GoogleNonceStore, nonce: string | undefined, now = Date.now()): Promise<boolean> {
  const parsed = parseGoogleNonce(nonce, now);
  if (!parsed) return false;
  // Quelli scaduti si tolgono man mano, senza attività a orario.
  await store.usedGoogleNonce.deleteMany({ where: { expiresAt: { lte: new Date(now) } } });
  try {
    await store.usedGoogleNonce.create({ data: parsed });
    return true;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return false;
    throw error;
  }
}
