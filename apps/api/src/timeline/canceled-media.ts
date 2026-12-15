/**
 * Foto e video del cliente che il professionista non vede più quando il
 * lavoro è annullato (scelta di Luca del 14/12/2026,
 * docs/changelog/2026-12-14-migliorie-attacchi.md; stesso principio di
 * CLAUDE.md §5 punto 9 per telefono e indirizzo).
 */
/** Anteprima nell'elenco delle chat quando l'ultimo messaggio era solo un allegato nascosto. */
export const WITHHELD_MEDIA_PREVIEW = "Allegato non più visibile";

export type MediaWithheldWindow = { from: Date; until: Date };

type BookingTimes = { status: string; createdAt: Date; canceledAt: Date | null; updatedAt: Date };

/**
 * Da quando il cliente ha accettato (prima prenotazione) a quando il lavoro è
 * stato annullato (ultimo annullamento; per le prenotazioni vecchie senza
 * `canceledAt` vale l'ultima modifica). null se non c'è un lavoro o se almeno
 * uno non è annullato: allora si vede tutto, come prima.
 */
export function canceledMediaWindowOf(bookings: readonly BookingTimes[]): MediaWithheldWindow | null {
  if (bookings.length === 0 || bookings.some((booking) => booking.status !== "CANCELED")) return null;
  const from = Math.min(...bookings.map((booking) => booking.createdAt.getTime()));
  const until = Math.max(...bookings.map((booking) => (booking.canceledAt ?? booking.updatedAt).getTime()));
  return { from: new Date(from), until: new Date(until) };
}

/** Un messaggio del cliente scritto mentre il lavoro era preso (dentro la finestra, estremi compresi). */
export function isInWithheldWindow(event: { actor: string; createdAt: Date }, window: MediaWithheldWindow | null): boolean {
  if (!window || event.actor !== "CLIENT") return false;
  const at = event.createdAt.getTime();
  return at >= window.from.getTime() && at <= window.until.getTime();
}
