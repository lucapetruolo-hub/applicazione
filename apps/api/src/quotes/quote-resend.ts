import { requestOpenUntil } from "@professionisti/shared";

/**
 * Nuovo preventivo dopo un rifiuto del cliente (docs/CHANGELOG.md §188,
 * richiesta esplicita dell'utente). Il tempo a disposizione si conta sempre
 * dall'invio della richiesta, mai dal rifiuto: la finestra è la scadenza
 * della richiesta (`GuidedRequest.expiresAt`, fissata al suo invio), non una
 * nuova scadenza che riparte. Non usa la scadenza del singolo Lead (poche
 * ore dall'arrivo della richiesta): quando il cliente rifiuta è quasi
 * sempre già passata e il nuovo preventivo non sarebbe mai possibile.
 */
export type QuoteResendInput = {
  quoteStatus: string;
  hasBooking: boolean;
  request: { status: string; expiresAt: Date | null; hiddenAt: Date | null; preferredDate?: Date | null; isUrgent?: boolean; createdAt?: Date | null };
  clientDeleted: boolean;
};

export function quoteResendWindow(input: QuoteResendInput, now: Date = new Date()): { canResend: boolean; resendUntil: Date | null } {
  const { request } = input;
  // Stessa scadenza mostrata al professionista (docs/changelog/2026-12-17-scadenze-richieste.md).
  const until = requestOpenUntil(request);
  const canResend =
    input.quoteStatus === "REJECTED" &&
    !input.hasBooking &&
    !input.clientDeleted &&
    request.status !== "CLOSED" &&
    request.hiddenAt === null &&
    (until === null || until.getTime() > now.getTime());
  return { canResend, resendUntil: canResend ? until : null };
}
