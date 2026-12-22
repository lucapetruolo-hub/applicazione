import { displayPersonName } from "./identityVerification";

/**
 * Piccole regole di scrittura usate in più pagine
 * (docs/changelog/2026-12-16-migliorie-giro-pagine.md).
 */

/** Solo la prima lettera maiuscola: "14 – 20 dicembre 2026" resta così, "mercoledì 16 dicembre" → "Mercoledì 16 dicembre". */
export function capitalizeFirst(text: string): string {
  return text ? text.charAt(0).toLocaleUpperCase("it-IT") + text.slice(1) : text;
}

/**
 * Titolo di una riga dell'elenco delle richieste da telefono: il lavoro, con
 * il nome del cliente davanti quando si vede (prima diceva solo "Cliente").
 */
export function requestRowTitle(clientName: string | null | undefined, work: string | null | undefined): string {
  const job = (work ?? "").replace(/\s+/g, " ").trim();
  if (clientName && job) return `${clientName} · ${job}`;
  return clientName || job || "Cliente";
}

/** Nome per il saluto ("Ciao Luca"): il primo nome della persona, mai il nome dell'attività. */
export function greetingFirstName(name: string | null | undefined): string {
  const first = (name ?? "").trim().split(/\s+/)[0] ?? "";
  return first ? displayPersonName(first) : "";
}

/**
 * Nome dell'attività come si mostra: scritto tutto in maiuscolo diventa con
 * le iniziali maiuscole ("PETRUOLO MURATORE" → "Petruolo Muratore"); le sigle
 * societarie restano riconoscibili ("SRL" → "Srl"). Scritto già con maiuscole
 * e minuscole resta com'è. Il dato salvato non cambia.
 */
export function displayBusinessName(name: string): string {
  const trimmed = name.trim().replace(/\s+/g, " ");
  const letters = trimmed.replace(/[^\p{L}]/gu, "");
  if (letters.length < 4 || letters !== letters.toLocaleUpperCase("it-IT")) return trimmed;
  return displayPersonName(trimmed).replace(/\b(E)\b(?=\s)/g, (word, _w, offset: number) => (offset === 0 ? word : word.toLocaleLowerCase("it-IT")));
}

/**
 * Stesso nome dell'attività a parte maiuscole e spazi: "ROSSI IMPIANTI" e
 * "Rossi Impianti" sono lo stesso nome. Dal 16/12 `displayBusinessName`
 * riscrive i nomi tutti in maiuscolo al salvataggio, e chi salvava il profilo
 * senza toccare il nome perdeva il bollino Verificato come se l'avesse cambiato
 * (docs/changelog/2026-12-22-bollino-tolto-nome-maiuscole.md).
 */
export function sameBusinessName(before: string, after: string): boolean {
  const key = (name: string) => name.trim().replace(/\s+/g, " ").toLocaleLowerCase("it-IT");
  return key(before) === key(after);
}

/**
 * Articolo davanti a una data: "il 9 ottobre", ma "l'8 ottobre", "l'11
 * ottobre" e "l'1 ottobre" (controllo della comprensione delle pagine,
 * docs/changelog/2026-12-17-pagine-che-si-capiscono.md: "ultimo il 8 ottobre").
 * Con il giorno della settimana davanti resta "il": "il giovedì 8 ottobre"
 * non si scrive, ma "il" va bene per qualunque testo che non inizi con 1, 8 o 11.
 */
export function ilGiorno(dateText: string): string {
  return /^(1|8|11)(?!\d)/.test(dateText.trim()) ? `l'${dateText.trim()}` : `il ${dateText.trim()}`;
}
