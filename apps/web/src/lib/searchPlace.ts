import { findComuneByName } from "@professionisti/shared";
import { apiClient } from "./apiClient";

/**
 * Il comune da cercare per il testo del campo città (docs/changelog/2026-12-02-nomi-dei-comuni.md):
 * il nome ufficiale se è un comune scritto in un altro modo ("Forli" →
 * Forlì), il comune di un quartiere o di una frazione ("Ostia" → Roma, con
 * `place`), `null` se è già il nome giusto o non si riconosce. L'API che non
 * risponde non rompe la pagina.
 */
export async function searchCityFix(city: unknown): Promise<{ comune: string; place: string | null } | null> {
  // `?citta=a&citta=b` arriva come elenco: si guarda solo un testo.
  const text = typeof city === "string" ? city.trim() : "";
  if (!text) return null;
  const comune = findComuneByName(text);
  if (comune) return comune.name === text ? null : { comune: comune.name, place: null };
  const found = await apiClient.placeComune(text).catch(() => null);
  return found?.comune ? { comune: found.comune, place: text } : null;
}

/** I parametri dell'indirizzo come testo, senza quelli da togliere. */
export function queryWithout(searchParams: Record<string, string | string[] | undefined>, drop: string[]): URLSearchParams {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(searchParams)) {
    if (drop.includes(name)) continue;
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) query.append(name, item);
  }
  return query;
}

/** Nome di quartiere o frazione accettato in `?luogo=` (docs/changelog/2026-12-02-nomi-dei-comuni.md). */
export const PLACE_NAME = /^[\p{L}' .-]{2,40}$/u;

/** Il quartiere di `?luogo=`, solo se è un nome di luogo: la ricerca misura da lì (docs/changelog/2026-12-09-ricerca-migliorie.md). */
export function placeParam(value: unknown): string | undefined {
  const text = typeof value === "string" ? value.trim() : "";
  return PLACE_NAME.test(text) ? text : undefined;
}

/**
 * Centro di partenza della mappa: il quartiere cercato quando l'API lo
 * conosce ("Ostia"), altrimenti il centro del comune
 * (docs/changelog/2026-12-09-ricerca-migliorie.md).
 */
export function mapStartCenter(
  center: { lat: number; lon: number } | undefined,
  comune: { lat: number; lon: number } | undefined,
): [number, number] | undefined {
  if (center) return [center.lat, center.lon];
  return comune ? [comune.lat, comune.lon] : undefined;
}
