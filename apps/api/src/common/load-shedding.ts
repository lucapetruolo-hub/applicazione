import type { NextFunction, Request, Response } from "express";

/**
 * Risposta "riprova tra poco" quando questa copia dell'API è piena
 * (docs/changelog/2026-12-14-mille-persone-insieme.md). Senza, in un picco
 * le richieste si mettevano tutte in coda: dopo pochi secondi ognuna
 * aspettava 30 s e la copia restava ferma per più di un minuto anche dopo il
 * picco. Con un tetto alle richieste in corso le altre ricevono subito 503 con
 * `Retry-After`: il sito riprova da solo le letture (`packages/api-client`) e
 * la copia continua a servire le richieste che ha già preso.
 *
 * Restano sempre fuori: lo stato del servizio (Render lo usa per decidere se
 * la copia è viva), il canale in tempo reale (resta aperto per minuti, non è
 * lavoro in corso) e i webhook (Stripe, Didit, Meta: non vanno mai persi).
 */
export const DEFAULT_MAX_IN_FLIGHT = 150;
export const LOAD_SHED_RETRY_AFTER_SECONDS = 5;
export const LOAD_SHED_MESSAGE = "Il sito è molto richiesto in questo momento. Riprova tra qualche secondo.";

export function maxInFlightFromEnv(value: string | undefined): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : DEFAULT_MAX_IN_FLIGHT;
}

export function isLoadSheddingExempt(path: string): boolean {
  return path === "/health" || path.startsWith("/health/") || path.startsWith("/realtime/stream") || path.includes("/webhook");
}

export function createLoadShedder(maxInFlight: number) {
  let inFlight = 0;
  const middleware = (req: Request, res: Response, next: NextFunction): void => {
    if (req.method === "OPTIONS" || isLoadSheddingExempt(req.path)) {
      next();
      return;
    }
    if (inFlight >= maxInFlight) {
      res.setHeader("Retry-After", String(LOAD_SHED_RETRY_AFTER_SECONDS));
      res.status(503).json({ statusCode: 503, message: LOAD_SHED_MESSAGE });
      return;
    }
    inFlight++;
    let done = false;
    const release = () => {
      if (done) return;
      done = true;
      inFlight--;
    };
    // `finish` a risposta mandata, `close` anche se il visitatore chiude prima.
    res.once("finish", release);
    res.once("close", release);
    next();
  };
  return { middleware, inFlight: () => inFlight };
}
