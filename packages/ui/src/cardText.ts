/** A cosa si riferisce un prezzo nelle schede (docs/CHANGELOG.md §398). */
export type ProfessionalCardPriceUnit = "JOB" | "HOUR" | "DAY" | "SQUARE_METER";

// Stesse parole di PRICE_UNIT_LABEL in ProfessionalCard.tsx: "a lavoro" non si scrive.
const UNIT_LABEL: Record<ProfessionalCardPriceUnit, string | undefined> = {
  JOB: undefined,
  HOUR: "all'ora",
  DAY: "al giorno",
  SQUARE_METER: "al m²",
};

/**
 * " all'ora" dopo il prezzo, niente per "a lavoro". Il controllo va fatto
 * sull'etichetta e non sull'unità: con "JOB" l'unità c'è ma l'etichetta no, e
 * nelle schede dei risultati compariva "da 50 € undefined" (collaudo
 * dell'08/11/2026, E6-02).
 */
export function priceUnitSuffix(unit: ProfessionalCardPriceUnit | undefined): string {
  const label = unit ? UNIT_LABEL[unit] : undefined;
  return label ? `\u00A0${label}` : "";
}

/** "a 3,5 km"; sotto il chilometro "a meno di 1 km", mai "a 0 km" (E6-20). */
export function formatDistanceKm(distanceKm: number): string {
  if (distanceKm < 1) return "a meno di 1 km";
  const rounded = distanceKm < 10 ? Math.round(distanceKm * 10) / 10 : Math.round(distanceKm);
  return `a ${rounded.toString().replace(".", ",")} km`;
}


/**
 * Riga del luogo sulla scheda (docs/changelog/2026-12-20-quartiere-sulle-schede.md):
 * "Lido di Ostia · a 24 km dal centro di Roma" invece di "Roma · a 24 km dal
 * centro di Roma" (non si capiva, prova alla cieca del 20/12). Il comune tra
 * parentesi solo quando la riga non lo dice già: "Lido di Ostia (Roma)".
 * "dal centro di Roma" resta intero: con "dal centro" da solo i lettori non
 * sapevano di quale centro.
 */
export function cardPlaceLine(input: { city: string; cityArea?: string; distanceKm?: number; distanceFrom?: string }): string {
  const from = input.distanceKm !== undefined ? input.distanceFrom : undefined;
  const sayscity = from === `dal centro di ${input.city}`;
  const place = input.cityArea ? (sayscity ? input.cityArea : `${input.cityArea} (${input.city})`) : input.city;
  if (input.distanceKm === undefined) return place;
  return `${place} · ${formatDistanceKm(input.distanceKm)}${from ? ` ${from}` : ""}`;
}
