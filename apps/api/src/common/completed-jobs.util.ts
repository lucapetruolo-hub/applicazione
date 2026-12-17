/**
 * "Ha terminato N lavori questo mese" (richiesta esplicita dell'utente,
 * contatore su card di ricerca e profilo pubblico): conta le `Booking` con
 * stato `COMPLETED` chiuse con "Lavoro terminato" nel mese di calendario
 * corrente, cioè con `professionalCompletedAt` nel mese
 * (`BookingsService.completeWithFinalAmount`, l'unico punto che porta un
 * lavoro a `COMPLETED`).
 *
 * Prima contava `updatedAt`: ogni modifica successiva al lavoro (pagamento,
 * fattura, promemoria) lo faceva tornare "di questo mese", e un profilo con
 * lavori di ottobre diceva "Ha terminato 5 lavori questo mese" a dicembre
 * (controllo della comprensione delle pagine,
 * docs/changelog/2026-12-17-pagine-che-si-capiscono.md). `updatedAt` resta
 * solo per i lavori vecchi senza `professionalCompletedAt`.
 *
 * Usato da `ProfessionalsService.getById` e da
 * `SavedProfessionalsService.listForUser`; la ricerca fa lo stesso conto nel
 * database (`completedThisMonthWhere`, `loadReviewStats`).
 */
export function countCompletedThisMonth(bookings: { status: string; updatedAt: Date; professionalCompletedAt?: Date | null }[], now: Date = new Date()): number {
  const monthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const nextMonthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1);
  return bookings.filter((booking) => {
    if (booking.status !== "COMPLETED") return false;
    const doneAt = (booking.professionalCompletedAt ?? booking.updatedAt).getTime();
    return doneAt >= monthStart && doneAt < nextMonthStart;
  }).length;
}

/** Stessa regola di `countCompletedThisMonth`, come filtro Prisma. */
export function completedThisMonthWhere(monthStart: Date, nextMonthStart: Date) {
  return {
    status: "COMPLETED" as const,
    OR: [
      { professionalCompletedAt: { gte: monthStart, lt: nextMonthStart } },
      { professionalCompletedAt: null, updatedAt: { gte: monthStart, lt: nextMonthStart } },
    ],
  };
}
