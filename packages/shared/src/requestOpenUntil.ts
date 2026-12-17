/**
 * Fino a quando resta aperta una richiesta con un giorno scelto dal cliente
 * (sì di Luca del 17/12/2026, docs/changelog/2026-12-17-tuoi-mestieri-e-date-passate.md):
 * prima una richiesta per il 15/12 diceva "Puoi rispondere fino al 13
 * febbraio" anche a giorno passato. Ora si chiude al più tardi 7 giorni dopo
 * il giorno scelto; le scadenze di sempre (30 giorni urgenti, 60 normali)
 * restano il tetto. Si calcola alla lettura, non si salva: se il cliente
 * sposta la data vale subito quella nuova.
 */
export const PAST_DATE_GRACE_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Fine del periodo dopo il giorno scelto: mezzanotte dell'ottavo giorno dopo. */
export function preferredDateCloseAt(preferredDate: Date): Date {
  return new Date(preferredDate.getTime() + (PAST_DATE_GRACE_DAYS + 1) * DAY_MS);
}

/** Il primo tra la scadenza salvata e i 7 giorni dopo il giorno scelto. */
export function requestOpenUntil(expiresAt: Date | null, preferredDate: Date | null): Date | null {
  if (!preferredDate) return expiresAt;
  const byDate = preferredDateCloseAt(preferredDate);
  return expiresAt && expiresAt.getTime() < byDate.getTime() ? expiresAt : byDate;
}

/** Giorni scelti così vecchi che la richiesta va chiusa adesso: `preferredDate < questa data`. */
export function pastPreferredDateLimit(now: Date): Date {
  return new Date(now.getTime() - (PAST_DATE_GRACE_DAYS + 1) * DAY_MS);
}
