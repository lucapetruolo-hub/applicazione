/**
 * Fino a quando un professionista può rispondere a una richiesta (scelta di
 * Luca del 17/12/2026, docs/changelog/2026-12-17-scadenze-richieste.md):
 * - urgente: una settimana dall'invio;
 * - con un giorno scelto dal cliente: fino a 15 giorni dopo quel giorno
 *   (compreso), anche se è lontano;
 * - senza giorno: "In settimana" 15 giorni dall'invio, altrimenti 30 (prima 60);
 * - per un mestiere che nessuno fa ancora: i 60 giorni promessi al cliente.
 * Prima: 30 giorni le urgenti e 60 le normali, anche a giorno passato
 * ("fino al 13 febbraio" per un lavoro del 15/12). Si calcola alla lettura,
 * così vale anche per le richieste già inviate e segue la data se il cliente
 * la sposta. Una richiesta mai arrivata a nessuno (`expiresAt` nullo) resta
 * com'è.
 */
export const URGENT_REQUEST_OPEN_DAYS = 7;
export const AFTER_PREFERRED_DATE_DAYS = 15;
export const UNDATED_REQUEST_OPEN_DAYS = 30;
export const WEEK_REQUEST_OPEN_DAYS = 15;

const DAY_MS = 24 * 60 * 60 * 1000;

/** `waitingTrade`: richiesta per un mestiere che nessuno fa ancora, resta 60 giorni come promesso al cliente. */
export type RequestOpenInput = { expiresAt: Date | null; preferredDate?: Date | null; isUrgent?: boolean; createdAt?: Date | null; waitingTrade?: string | null; timing?: string | null };

/** Mezzanotte alla fine del quindicesimo giorno dopo quello scelto. */
export function preferredDateCloseAt(preferredDate: Date): Date {
  return new Date(preferredDate.getTime() + (AFTER_PREFERRED_DATE_DAYS + 1) * DAY_MS);
}

export function requestOpenUntil(request: RequestOpenInput): Date | null {
  if (!request.expiresAt) return null;
  if (request.waitingTrade) return request.expiresAt;
  if (request.isUrgent && request.createdAt) {
    const week = new Date(request.createdAt.getTime() + URGENT_REQUEST_OPEN_DAYS * DAY_MS);
    return week.getTime() < request.expiresAt.getTime() ? week : request.expiresAt;
  }
  if (!request.isUrgent && request.preferredDate) return preferredDateCloseAt(request.preferredDate);
  if (request.createdAt) {
    const days = request.timing === "WEEK" ? WEEK_REQUEST_OPEN_DAYS : UNDATED_REQUEST_OPEN_DAYS;
    const month = new Date(request.createdAt.getTime() + days * DAY_MS);
    return month.getTime() < request.expiresAt.getTime() ? month : request.expiresAt;
  }
  return request.expiresAt;
}

/** Condizioni (Prisma) delle richieste da chiudere adesso, oltre a `expiresAt` superato. */
export function requestCloseLimits(now: Date): { preferredDateBefore: Date; urgentCreatedBefore: Date; undatedCreatedBefore: Date; weekCreatedBefore: Date } {
  return {
    weekCreatedBefore: new Date(now.getTime() - WEEK_REQUEST_OPEN_DAYS * DAY_MS),
    undatedCreatedBefore: new Date(now.getTime() - UNDATED_REQUEST_OPEN_DAYS * DAY_MS),
    preferredDateBefore: new Date(now.getTime() - (AFTER_PREFERRED_DATE_DAYS + 1) * DAY_MS),
    urgentCreatedBefore: new Date(now.getTime() - URGENT_REQUEST_OPEN_DAYS * DAY_MS),
  };
}

/**
 * "Hai trovato qualcuno?": a metà del tempo della richiesta il cliente che ha
 * ricevuto preventivi ma non ne ha accettato nessuno riceve un avviso, una
 * volta sola (scelta di Luca del 17/12/2026,
 * docs/changelog/2026-12-17-scadenze-richieste.md). `null` se la richiesta non
 * ha una scadenza calcolabile o è per un mestiere che nessuno fa ancora.
 */
export function requestChoiceReminderAt(request: RequestOpenInput): Date | null {
  if (!request.createdAt || request.waitingTrade) return null;
  const until = requestOpenUntil(request);
  if (!until || until.getTime() <= request.createdAt.getTime()) return null;
  return new Date(request.createdAt.getTime() + (until.getTime() - request.createdAt.getTime()) / 2);
}

/** Le richieste inviate prima di questo momento possono essere già a metà (la più corta: urgente, 3 giorni e mezzo). */
export function choiceReminderCreatedBefore(now: Date): Date {
  return new Date(now.getTime() - (URGENT_REQUEST_OPEN_DAYS / 2) * DAY_MS);
}
