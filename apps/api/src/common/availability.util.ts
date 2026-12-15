/**
 * Una fascia (`AvailabilitySlot`) vale per una data esatta se `date` è
 * valorizzato (nuovo comportamento di default — richiesta esplicita
 * dell'utente: aggiungere una fascia la lega a quella data specifica, non
 * più a "ogni <dayOfWeek> per sempre"), altrimenti ricorre ogni settimana
 * per `dayOfWeek` (comportamento storico, ancora supportato per le fasce
 * create prima di questa funzionalità). Unico punto di verità per questo
 * confronto, riusato da tutte le proiezioni dell'agenda (getMyAvailableSlots,
 * getMyAvailability, getPublicAgenda, buildAvailabilityPreviews) invece di
 * ripetere la stessa logica in ognuna.
 */
export function slotAppliesOnDate(slot: { dayOfWeek: number; date: Date | null }, date: Date): boolean {
  if (slot.date) {
    return slot.date.toISOString().slice(0, 10) === date.toISOString().slice(0, 10);
  }
  return slot.dayOfWeek === date.getUTCDay();
}

/**
 * Quanti lavori di una modalità accetta una fascia, o null se quella modalità
 * non è offerta. Regola unica per l'agenda mostrata al cliente e per i
 * controlli del server: la modalità è offerta se la casella è spuntata
 * (`allowsHome`/`allowsOnline`), e una capienza non scritta vale 1
 * (packages/database/prisma/schema.prisma, AvailabilitySlot). Prima il server
 * guardava solo la capienza e rifiutava come "non offerta" una fascia che il
 * cliente aveva appena scelto dall'agenda
 * (docs/changelog/2026-12-15-fascia-scelta-poi-rifiutata.md).
 */
export function slotCapacity(
  slot: { allowsHome: boolean; allowsOnline: boolean; homeMaxBookings: number | null; onlineMaxBookings: number | null },
  mode: "HOME" | "ONLINE",
): number | null {
  if (mode === "ONLINE") return slot.allowsOnline ? (slot.onlineMaxBookings ?? 1) : null;
  return slot.allowsHome ? (slot.homeMaxBookings ?? 1) : null;
}
