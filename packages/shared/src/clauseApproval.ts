/**
 * Clausole che pesano di più sul professionista, da approvare a parte
 * (art. 1341 c. 2 e 1342 c.c.; decisione di Luca del 23/12/2026,
 * docs/changelog/2026-12-23-clausole-da-approvare.md). Una spunta sola sui
 * Termini interi non basta: si elencano una per una e si confermano con un
 * codice mandato per email. Vale per chi ha la partita IVA e per le aziende;
 * per chi lavora come privato (consumatore) decide il Codice del consumo e
 * una seconda firma non cambierebbe nulla.
 *
 * Le frasi riassumono i punti dei Termini: se cambia una regola qui dentro
 * si cambia anche `CLAUSES_VERSION`, e chi le aveva approvate le riapprova.
 */
export const CLAUSES_VERSION = "2026-12-23";

export type HeavyClause = { point: number; title: string; text: string };

export const HEAVY_CLAUSES: readonly HeavyClause[] = [
  {
    point: 2,
    title: "Sospensione dell'account",
    text: "Possiamo sospendere il tuo account se violi i Termini, dai dati falsi o abusi del servizio. Ti scriviamo il motivo e come contestarlo.",
  },
  {
    point: 4,
    title: "Rinnovo automatico",
    text: "L'abbonamento si rinnova da solo ogni mese finché non lo annulli. Finiti i mesi gratis parte da solo il livello Base, a pagamento. Senza un livello attivo il tuo profilo non compare nelle ricerche.",
  },
  {
    point: 5,
    title: "Soldi dei pagamenti online",
    text: "Quello che il cliente paga con la carta resta bloccato sul tuo conto Stripe finché conferma il lavoro, o fino a 7 giorni dopo la chiusura del lavoro. Con una segnalazione aperta resta bloccato finché non si chiude. I rimborsi al cliente li paghi tu: Stripe li prende dal tuo conto Stripe e, se non basta, dal tuo conto bancario. Se il cliente contesta il pagamento con la sua banca, Stripe ti trattiene 20 €, anche se la banca ti dà ragione. Possiamo prelevare dal tuo conto Stripe quello che ci devi per i lavori, più l'1,4% che chiede Stripe.",
  },
  {
    point: 6,
    title: "Tempi per rispondere alle segnalazioni",
    text: "Se un cliente segnala un problema hai 48 ore per rispondere in chat. Se il lavoro è pagato online e decidiamo noi, hai 72 ore per mandare la tua versione: se non la mandi, la segnalazione è accolta. Una segnalazione accolta può portarti un avvertimento, un profilo più in basso nella ricerca o 14 giorni senza richieste nuove. Per il ricorso hai 30 giorni.",
  },
  {
    point: 9,
    title: "Di cosa non rispondiamo",
    text: "Non rispondiamo di danni, ritardi o lavori fatti male: ne rispondi tu verso il cliente. Non garantiamo che il sito funzioni sempre.",
  },
  {
    point: 10,
    title: "Chiusura dell'account",
    text: "Possiamo chiudere il tuo account con 30 giorni di preavviso e il motivo scritto. Senza preavviso solo per un obbligo di legge, se violi più volte i Termini o se c'è un rischio per i clienti.",
  },
];

/** "2, 4, 5, 6, 9 e 10". */
export const HEAVY_CLAUSE_POINTS = HEAVY_CLAUSES.map((clause) => String(clause.point)).join(", ").replace(/, (\d+)$/, " e $1");

/** La frase accanto alla casella, salvata insieme all'approvazione. */
export const CLAUSES_APPROVAL_TEXT = `Ho letto e approvo in modo specifico i punti ${HEAVY_CLAUSE_POINTS} dei Termini, elencati qui sopra (articoli 1341 e 1342 del Codice civile).`;

/** Messaggio dell'API quando mancano le clausole per inviare un preventivo nuovo. */
export const CLAUSES_REQUIRED_FOR_QUOTES_MESSAGE =
  "Prima di inviare un nuovo preventivo approva le clausole più importanti dei Termini: si leggono in 2 minuti e si confermano con un codice via email. Le trovi in Clausole da approvare.";

/** Le clausole si approvano a parte solo se si lavora con partita IVA o come azienda. */
export function clausesApplyTo(entityType: string | null | undefined): boolean {
  return entityType === "SOLE_PROPRIETOR" || entityType === "BUSINESS";
}

/** Stato della pagina "Clausole da approvare". */
export type ClauseApprovalStatus = {
  /** Vanno approvate adesso, prima del prossimo preventivo nuovo. */
  needed: boolean;
  /** Quando sono state approvate, nella versione di oggi. */
  approvedAt: string | null;
  /** L'indirizzo a cui arriva il codice. */
  email: string | null;
  /** Secondi di validità del codice in corso (0: nessuno). */
  codeValidForSeconds: number;
  /** Secondi prima di poter chiedere un altro codice. */
  resendInSeconds: number;
};
