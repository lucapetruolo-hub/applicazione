/**
 * Mappa ed elenco dei risultati. Dal 20/12 (scelta di Luca) come Airbnb:
 * spostata la mappa, l'elenco mostra da solo chi c'è dentro, senza pulsante
 * né puntini grigi (docs/changelog/2026-12-20-mappa-come-airbnb.md; prima
 * docs/changelog/2026-12-17-mappa-ed-elenco-allineati.md).
 */

/** Inquadratura della mappa, in gradi. */
export type MapArea = { north: number; south: number; east: number; west: number };

/** "8 professionisti" / "1 professionista". */
export function professionalsCount(count: number): string {
  return count === 1 ? "1 professionista" : `${count} professionisti`;
}

/**
 * L'inquadratura va ben oltre i `maxKm` attorno al luogo cercato, fin dove
 * arrivano i puntini (SEARCH_FALLBACK_MAX_KM): là la mappa resta vuota, e va
 * detto. Con un margine (`margin` volte `maxKm`), così la scritta non compare
 * a ogni piccolo spostamento, ma quando si allarga la mappa su una regione o
 * su tutta Italia.
 */
export function areaBeyondKm(area: MapArea, center: { lat: number; lon: number }, maxKm: number, margin = 1.5): boolean {
  const latKm = 111.32;
  const lonKm = latKm * Math.cos((center.lat * Math.PI) / 180);
  const km = maxKm * margin;
  return (
    area.north > center.lat + km / latKm ||
    area.south < center.lat - km / latKm ||
    area.east > center.lon + km / lonKm ||
    area.west < center.lon - km / lonKm
  );
}

/**
 * Allargando la mappa oltre i 100 km dal luogo cercato si vedono tutti i
 * professionisti dell'inquadratura (scelta di Luca del 18/12,
 * docs/changelog/2026-12-18-mappa-allargata.md): i puntini in più si chiedono
 * per una zona un po' più grande, così piccoli spostamenti non li richiedono.
 */
export function widenArea(area: MapArea, factor = 0.25): MapArea {
  const lat = (area.north - area.south) * factor;
  const lon = (area.east - area.west) * factor;
  return {
    north: Math.min(90, area.north + lat),
    south: Math.max(-90, area.south - lat),
    east: Math.min(180, area.east + lon),
    west: Math.max(-180, area.west - lon),
  };
}

/** L'inquadratura `inner` sta tutta dentro `outer`. */
export function areaContains(outer: MapArea, inner: MapArea): boolean {
  return inner.north <= outer.north && inner.south >= outer.south && inner.east <= outer.east && inner.west >= outer.west;
}
