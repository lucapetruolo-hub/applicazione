import { isExtraDayProposal, type BookingDateChange } from "@professionisti/shared";

/**
 * Altra data in sospeso per un appuntamento già fissato: sta sul preventivo
 * accettato come ogni proposta (docs/changelog/2026-10-28-promemoria-whatsapp.md).
 * La nota è di chi l'ha proposta.
 */
export function bookingDateChange(
  booking: { status: string; scheduledAt?: Date; scheduledEndAt?: Date | null; rescheduleRequestedAt: Date | null; rescheduleProposedBy: string | null; clientCantComeAt: Date | null; rescheduleRounds?: number },
  quote: { clientProposedDate: Date | null; clientProposedEndDate: Date | null; clientProposedNote: string | null; professionalCounterNote: string | null; clientProposedSkippedDays?: string[] } | null,
): BookingDateChange | null {
  if (booking.status !== "CONFIRMED" || !booking.rescheduleRequestedAt || !quote?.clientProposedDate) return null;
  const proposedBy = booking.rescheduleProposedBy === "PROFESSIONAL" ? "PROFESSIONAL" : "CLIENT";
  // "Serve un giorno in più" (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md): il lavoro è già iniziato, annullare gratis non vale.
  const extraDay =
    proposedBy === "PROFESSIONAL" && !!booking.scheduledAt && isExtraDayProposal({ start: booking.scheduledAt, end: booking.scheduledEndAt }, { start: quote.clientProposedDate, end: quote.clientProposedEndDate });
  return {
    start: quote.clientProposedDate.toISOString(),
    end: quote.clientProposedEndDate?.toISOString() ?? null,
    note: proposedBy === "PROFESSIONAL" ? quote.professionalCounterNote : quote.clientProposedNote,
    proposedBy,
    requestedAt: booking.rescheduleRequestedAt.toISOString(),
    clientCancelsFree: !extraDay && proposedByProfessionalFirst(booking),
    ...(extraDay ? { extraDay: true } : {}),
    // Giorni saltati con la data proposta (docs/changelog/2026-12-09-lavori-piu-giorni-giorni-a-scelta.md).
    ...(quote.clientProposedSkippedDays?.length ? { skippedDays: quote.clientProposedSkippedDays } : {}),
    rounds: booking.rescheduleRounds ?? 1,
  };
}

/**
 * Lo spostamento l'ha chiesto per primo il professionista, non è la sua
 * risposta a una proposta del cliente: il cliente che chiede un'altra data
 * segna sempre "non posso" (clientCantComeAt), il professionista no
 * (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md).
 */
export function proposedByProfessionalFirst(booking: { rescheduleRequestedAt: Date | null; rescheduleProposedBy: string | null; clientCantComeAt: Date | null }): boolean {
  return !!booking.rescheduleRequestedAt && booking.rescheduleProposedBy === "PROFESSIONAL" && !booking.clientCantComeAt;
}
