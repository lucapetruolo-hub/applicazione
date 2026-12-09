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
