/**
 * "Restringi la zona" in Oggi (decisione di Luca del 15/12/2026,
 * docs/changelog/2026-12-15-zona-di-lavoro-35-km.md): con la zona di partenza
 * a 35 km e il massimo a 50, un professionista può ricevere richieste troppo
 * lontane per lui. Se lascia senza risposta quasi tutte quelle lontane ma
 * risponde a quelle vicine, gli si suggerisce di restringere la zona. Chi non
 * risponde a nessuna, vicina o lontana, non riceve questo suggerimento: il
 * problema non è la distanza.
 */

/** Una richiesta standard arrivata in automatico e ormai chiusa per lui. */
export type ClosedLeadDistance = {
  /** Distanza dalla sua posizione al punto della richiesta, in km. */
  distanceKm: number;
  /** Ha mandato un preventivo (o la richiesta è diventata un lavoro). */
  answered: boolean;
};

export type FarRequestsHint = {
  /** Richieste oltre `beyondKm` chiuse negli ultimi giorni. */
  far: number;
  /** Di queste, quante senza risposta (scadute o rifiutate). */
  unanswered: number;
  /** Da qui in là una richiesta conta come lontana: è anche la zona suggerita. */
  beyondKm: number;
};

/** Sotto questo raggio non si suggerisce di stringere. */
const MIN_RADIUS_FOR_HINT_KM = 20;
/** "Lontana" = negli ultimi 10 km della sua zona. */
const FAR_RING_KM = 10;
/** Almeno tante richieste lontane chiuse, per non decidere su due casi. */
const MIN_FAR_CLOSED = 5;
/** Quota di lontane lasciate senza risposta oltre cui si suggerisce. */
const MIN_FAR_UNANSWERED_SHARE = 0.8;
/** Con le vicine invece risponde: almeno tante chiuse e questa quota con risposta. */
const MIN_NEAR_CLOSED = 3;
const MIN_NEAR_ANSWERED_SHARE = 0.4;

export function farRequestsHint(radiusKm: number, leads: readonly ClosedLeadDistance[]): FarRequestsHint | null {
  if (radiusKm < MIN_RADIUS_FOR_HINT_KM) return null;
  const beyondKm = Math.round(radiusKm - FAR_RING_KM);
  const far = leads.filter((lead) => lead.distanceKm > beyondKm);
  const near = leads.filter((lead) => lead.distanceKm <= beyondKm);
  if (far.length < MIN_FAR_CLOSED || near.length < MIN_NEAR_CLOSED) return null;
  const unanswered = far.filter((lead) => !lead.answered).length;
  const nearAnswered = near.filter((lead) => lead.answered).length;
  if (unanswered / far.length < MIN_FAR_UNANSWERED_SHARE) return null;
  if (nearAnswered / near.length < MIN_NEAR_ANSWERED_SHARE) return null;
  return { far: far.length, unanswered, beyondKm };
}
