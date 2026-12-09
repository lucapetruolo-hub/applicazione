import { calculateDistanceKm } from "./geo.util";

/** Posizione e zona di lavoro scelta dal professionista ("Zona di lavoro" nel profilo). */
export type WorkAreaProfile = {
  latitude: number;
  longitude: number;
  engagementRadiusKm: number;
  urgentEngagementRadiusKm?: number;
};

/**
 * Il professionista lavora in quel punto? Una regola sola per la lista dei
 * risultati, i conteggi, "Arriva a N professionisti" e lo smistamento delle
 * richieste: prima la lista guardava 25 km fissi e le richieste il raggio del
 * professionista, così cercando a Roma si vedevano tre professionisti a cui la
 * richiesta non arrivava (docs/changelog/2026-12-02-zona-di-lavoro-nella-ricerca.md).
 * Posizione esatta, come nello smistamento: il risultato non esce mai come
 * numero (le distanze mostrate usano publicPosition). null = senza coordinate
 * (0,0), mai dentro una zona.
 */
export function workAreaMatch(
  profile: WorkAreaProfile,
  point: { lat: number; lon: number },
  urgent = false,
): { distanceKm: number; radiusKm: number; covers: boolean } | null {
  if (profile.latitude === 0 && profile.longitude === 0) return null;
  const radiusKm = urgent ? (profile.urgentEngagementRadiusKm ?? profile.engagementRadiusKm) : profile.engagementRadiusKm;
  const distanceKm = calculateDistanceKm(point.lat, point.lon, profile.latitude, profile.longitude);
  return { distanceKm, radiusKm, covers: distanceKm <= radiusKm };
}

/** Un indirizzo più lontano di così dal centro del suo comune è un errore: si misura dal centro. */
const MATCH_POINT_MAX_KM = 30;

/**
 * Il punto da cui misurare una richiesta: l'indirizzo del cliente quando
 * Google l'ha trovato (e non è assurdamente lontano dal comune), altrimenti
 * il centro del comune (docs/changelog/2026-12-09-ricerca-migliorie.md).
 */
export function requestMatchPoint(
  comune: { lat: number; lon: number },
  point: { matchLatitude?: number | null; matchLongitude?: number | null } | null | undefined,
): { lat: number; lon: number } {
  const lat = point?.matchLatitude;
  const lon = point?.matchLongitude;
  if (typeof lat !== "number" || typeof lon !== "number") return comune;
  return calculateDistanceKm(comune.lat, comune.lon, lat, lon) <= MATCH_POINT_MAX_KM ? { lat, lon } : comune;
}
