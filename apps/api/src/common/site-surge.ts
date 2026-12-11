import { HttpException, HttpStatus } from "@nestjs/common";
import { prisma } from "@professionisti/database";
import { HUMAN_CHECK_REQUIRED_MESSAGE } from "@professionisti/shared";
import { verifyTurnstileToken } from "../auth/turnstile";
import { usesSharedHitStore } from "./shared-throttler-storage";

/**
 * Picchi su tutto il sito (docs/changelog/2026-12-11-attacchi-altri-siti.md).
 * I limiti al minuto contano per indirizzo: chi attacca da migliaia di
 * indirizzi (credenziali rubate provate in massa, liste di email come Trello e
 * Authy nel 2024) resta sotto. Qui si conta tutto il sito insieme in una
 * finestra di un'ora, nella tabella `rate_limit_hits` (vale per tutte le
 * copie dell'API). Oltre la soglia si chiede Turnstile: le persone vere di
 * solito non vedono nulla, i programmi si fermano.
 */

const WINDOW_MS = 60 * 60 * 1000;

/** "Questa email è registrata?" a cui si risponde in un'ora senza Turnstile. */
export const EMAIL_STATUS_HOURLY_FREE = 300;
/** Password sbagliate (o email inesistenti) in un'ora oltre le quali l'accesso chiede Turnstile. */
export const LOGIN_FAILURES_HOURLY_ALERT = 100;

const memory = new Map<string, { hits: number; expiresAt: number }>();

function memoryHit(key: string, add: number): number {
  const now = Date.now();
  const row = memory.get(key);
  const current = row && row.expiresAt > now ? row : { hits: 0, expiresAt: now + WINDOW_MS };
  current.hits += add;
  memory.set(key, current);
  return current.hits;
}

/** Solo per le prove. */
export function resetSiteSurgeMemory(): void {
  memory.clear();
}

/** Conta un evento e restituisce quanti ce ne sono stati nell'ultima ora (circa). */
export async function countSiteWide(name: string): Promise<number> {
  const key = `site:${name}`;
  if (!usesSharedHitStore()) return memoryHit(key, 1);
  try {
    const rows = await prisma.$queryRaw<{ hits: number }[]>`
      INSERT INTO rate_limit_hits (key, hits, "expiresAt") VALUES (${key}, 1, now() + (${WINDOW_MS}::int * interval '1 millisecond'))
      ON CONFLICT (key) DO UPDATE SET
        hits = CASE WHEN rate_limit_hits."expiresAt" <= now() THEN 1 ELSE rate_limit_hits.hits + 1 END,
        "expiresAt" = CASE WHEN rate_limit_hits."expiresAt" <= now() THEN now() + (${WINDOW_MS}::int * interval '1 millisecond') ELSE rate_limit_hits."expiresAt" END
      RETURNING hits`;
    return rows[0]?.hits ?? 1;
  } catch {
    return memoryHit(key, 1);
  }
}

/** Quanti eventi nell'ultima ora, senza contarne uno nuovo. */
export async function siteWideCount(name: string): Promise<number> {
  const key = `site:${name}`;
  if (!usesSharedHitStore()) return memoryHit(key, 0);
  try {
    const rows = await prisma.$queryRaw<{ hits: number }[]>`SELECT hits FROM rate_limit_hits WHERE key = ${key} AND "expiresAt" > now()`;
    return rows[0]?.hits ?? 0;
  } catch {
    return memoryHit(key, 0);
  }
}

/**
 * Durante un picco serve un Turnstile valido. Risponde 428 con un messaggio
 * che il sito riconosce: mostra il controllo e fa premere di nuovo.
 */
export async function requireHumanDuringSurge(surge: boolean, turnstileToken: string | undefined, remoteIp: string | undefined): Promise<void> {
  if (!surge) return;
  if (!turnstileToken || !(await verifyTurnstileToken(turnstileToken, remoteIp))) {
    // Senza chiave Turnstile su Render il controllo è spento (come altrove): si lascia passare.
    if (!process.env.TURNSTILE_SECRET_KEY) return;
    throw new HttpException(HUMAN_CHECK_REQUIRED_MESSAGE, HttpStatus.PRECONDITION_REQUIRED);
  }
}
