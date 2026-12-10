/** Voce di "Aggiungi al lavoro" come la vedono il professionista e il cliente (docs/changelog/2026-12-10-lavori-aggiungi-al-lavoro.md). */
export function serializeExtraItem(item: { id: string; name: string; priceEurCents: number; photoUrls?: string[] | null; status: string; proposedAt: Date; answeredAt: Date | null }) {
  return {
    id: item.id,
    name: item.name,
    priceEurCents: item.priceEurCents,
    photoUrls: item.photoUrls ?? [],
    status: item.status as "PROPOSED" | "ACCEPTED" | "REJECTED" | "WITHDRAWN",
    proposedAt: item.proposedAt.toISOString(),
    answeredAt: item.answeredAt?.toISOString() ?? null,
  };
}
