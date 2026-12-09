/**
 * Testo scritto dagli utenti pronto per il prompt dell'IA: senza `<` e `>`,
 * così non può chiudere il tag che lo contiene (`</caso>`) e scrivere
 * istruzioni fuori (revisione di sicurezza del 02/12/2026, decisione di Luca
 * del 09/12, docs/changelog/2026-12-09-contatti-bloccati-ovunque.md). La
 * regola Semgrep `testo-utente-nel-prompt-senza-pulizia` lo controlla.
 */
export function promptSafe(text: string | null | undefined): string {
  return (text ?? "").replace(/[<>]/g, " ");
}
