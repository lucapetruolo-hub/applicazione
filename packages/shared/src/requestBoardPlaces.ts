import { findComuneByName, italianComuni } from "./data/comuni";
import { PROVINCE_NAMES } from "./requestBoard";

// Funzioni della bacheca che usano l'elenco dei comuni (~276 KB), in un file
// loro: così chi usa solo etichette e tipi di `requestBoard.ts` (la pagina
// Oggi del professionista) non scarica l'elenco
// (docs/changelog/2026-12-10-comuni-dopo-la-pagina.md).

/** Sigla della provincia di un comune scritto dal cliente, o null se non è un comune. */
export function provinceOfCity(city: string | null | undefined): string | null {
  const comune = city ? findComuneByName(city) : undefined;
  return comune && PROVINCE_NAMES[comune.province] ? comune.province : null;
}

let capoluogoByProvince: Map<string, { lat: number; lon: number }> | null = null;

/**
 * Punto sulla mappa del luogo anonimo di una scheda: il centro del comune se
 * la scheda mostra il comune, il capoluogo se mostra solo la provincia. Si
 * parte sempre dal luogo già anonimo, mai dalla città vera del cliente.
 */
export function boardPlacePoint(place: string, province: string): { lat: number; lon: number } | null {
  if (!PROVINCE_NAMES[province]) return null;
  if (!place.startsWith("Provincia di ")) {
    const name = place.trim().toLowerCase();
    const comune = italianComuni().find((c) => c.province === province && c.name.toLowerCase() === name);
    if (comune) return { lat: comune.lat, lon: comune.lon };
  }
  if (!capoluogoByProvince) {
    capoluogoByProvince = new Map();
    for (const c of italianComuni()) if (c.capoluogo && !capoluogoByProvince.has(c.province)) capoluogoByProvince.set(c.province, { lat: c.lat, lon: c.lon });
  }
  return capoluogoByProvince.get(province) ?? null;
}

/**
 * "Invita un professionista" da "Dove mancano professionisti": il modulo
 * dell'Admin con il mestiere e, se il nome della provincia è anche un comune
 * (Latina, Padova), la città già scritta; "Monza e Brianza" resta da scegliere.
 */
export function boardUncoveredInviteHref(row: { provinceName: string; tradeLabel: string }): string {
  const params = new URLSearchParams({ mestiere: row.tradeLabel });
  const comune = findComuneByName(row.provinceName);
  if (comune) params.set("citta", comune.name);
  return `/admin/professionisti?${params.toString()}`;
}
