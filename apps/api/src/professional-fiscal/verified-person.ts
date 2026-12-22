/**
 * La persona che ha fatto documento e selfie: il titolare, o il legale
 * rappresentante di un'azienda. Serve a capire se, cambiando i dati fiscali o
 * il tipo, la verifica vale ancora (Luca, 22/12/2026,
 * docs/changelog/2026-12-22-cambio-tipo-privato-partita-iva.md).
 */
export type VerifiedPerson = { company: boolean; name: string; codiceFiscale: string | null; birthTime: number | null };

type FiscalPerson = { entityType: string | null; fiscalFirstName: string | null; fiscalLastName: string | null; fiscalCodiceFiscale: string | null; dateOfBirth: Date | null };
type Representative = { firstName: string; lastName: string; codiceFiscale?: string | null } | null | undefined;

const nameKey = (first: string | null | undefined, last: string | null | undefined) => [first, last].map((part) => (part ?? "").trim().replace(/\s+/g, " ").toLowerCase()).join("|");
const cfKey = (value: string | null | undefined) => value?.trim().toUpperCase() || null;

export function verifiedPersonOf(fiscal: FiscalPerson, representative: Representative): VerifiedPerson {
  if (fiscal.entityType === "BUSINESS") {
    return { company: true, name: nameKey(representative?.firstName, representative?.lastName), codiceFiscale: cfKey(representative?.codiceFiscale), birthTime: null };
  }
  return {
    company: false,
    name: nameKey(fiscal.fiscalFirstName, fiscal.fiscalLastName),
    codiceFiscale: cfKey(fiscal.fiscalCodiceFiscale),
    birthTime: fiscal.dateOfBirth?.getTime() ?? null,
  };
}

/** Tra persona e azienda serve lo stesso codice fiscale scritto in tutti e due: col solo nome può essere un omonimo. */
export function sameVerifiedPerson(before: VerifiedPerson, after: VerifiedPerson): boolean {
  if (before.name !== after.name || before.codiceFiscale !== after.codiceFiscale) return false;
  if (before.company !== after.company) return before.codiceFiscale !== null;
  return before.birthTime === after.birthTime;
}
