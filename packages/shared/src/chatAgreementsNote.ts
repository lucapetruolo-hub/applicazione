/**
 * Riga sotto "Il cliente ha accettato il preventivo" in chat
 * (docs/changelog/2026-12-16-imparato-dai-siti-simili.md): da quel momento
 * telefono e contatti sono visibili e gli accordi tendono a spostarsi su
 * telefonate e altre chat, dove non resta nulla di scritto. I siti simili lo
 * mettono nei termini ("le comunicazioni restano sulla piattaforma"); qui è un
 * consiglio, nel momento in cui serve. Non blocca nulla.
 */

/** Inizio del passo che l'API scrive quando il cliente accetta (`BookingsService.createFromQuote`). */
export const QUOTE_ACCEPTED_EVENT_START = "Il cliente ha accettato il preventivo";

export const CHAT_AGREEMENTS_NOTE = "Scrivete qui ogni accordo (prezzo, data, lavori in più): resta salvato e fa da prova se nasce un problema.";

/** Solo il passo scritto dal sistema: la stessa frase scritta a mano da una persona non conta. */
export function isQuoteAcceptedEvent(event: { automatic?: boolean; hidden?: boolean; message: string }): boolean {
  return event.automatic === true && !event.hidden && event.message.startsWith(QUOTE_ACCEPTED_EVENT_START);
}
