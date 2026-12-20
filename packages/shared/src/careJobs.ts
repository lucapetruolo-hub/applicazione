/**
 * Mestieri di cura di persone e animali: Babysitter e Dogsitter (studio del
 * 16/12/2026 e scelte di Luca del 17/12, analisi/mestieri-di-cura-babysitter-dogsitter.md,
 * docs/changelog/2026-12-17-babysitter-casellario-in-regola.md). Qui le regole
 * e le scritte che valgono solo per loro, perché il resto del sito è pensato
 * per i lavori alla casa.
 */

import type { ProfessionalCategorySlug } from "./categories";

export const CARE_CATEGORY_SLUGS = ["babysitter", "dogsitter"] as const satisfies readonly ProfessionalCategorySlug[];

export function isCareCategory(slug: string | null | undefined): boolean {
  return !!slug && (CARE_CATEGORY_SLUGS as readonly string[]).includes(slug);
}

/**
 * Riga sotto "Verificato" sul profilo di una babysitter: come Sitly e
 * Babysits, il bollino dice solo che l'identità è controllata, non i
 * precedenti penali.
 */
export const BABYSITTER_VERIFIED_NOTE =
  "\"Verificato\" vuol dire che abbiamo controllato l'identità con documento e selfie, non i precedenti penali. Il certificato del casellario chiedilo tu al primo incontro.";

/** Senza "Verificato" resta solo il consiglio sul casellario. */
export const BABYSITTER_NOT_VERIFIED_NOTE = "Il certificato del casellario giudiziale chiedilo tu al primo incontro.";

/** La riga qui sopra, solo per chi ha Babysitter tra i suoi mestieri. */
export function babysitterVerifiedNote(categorySlugs: readonly string[], verified: boolean): string | null {
  if (!categorySlugs.includes("babysitter")) return null;
  return verified ? BABYSITTER_VERIFIED_NOTE : BABYSITTER_NOT_VERIFIED_NOTE;
}

/** Pagina "Come pagare in regola la babysitter" (Libretto Famiglia, contratto domestico, partita IVA). */
export const BABYSITTER_PAY_GUIDE_PATH = "/babysitter-in-regola";
export const BABYSITTER_PAY_GUIDE_LINK = "Come pagare in regola la babysitter";

/**
 * Regole del Libretto Famiglia dell'INPS (scheda INPS "Prestazioni di lavoro
 * occasionale: Libretto Famiglia", aggiornata il 12/03/2025): una costante sola,
 * così la pagina e le prove dicono gli stessi numeri.
 */
export const LIBRETTO_FAMIGLIA = {
  voucherEur: 10,
  netToWorkerEur: 8,
  maxPerWorkerPerYearEur: 5000,
  maxSameFamilyPerYearEur: 2500,
  maxPerFamilyPerYearEur: 10000,
  infoUrl:
    "https://www.inps.it/it/it/dettaglio-scheda.it.schede-servizio-strumento.schede-aree-tematiche.prestazioni-di-lavoro-occasionale-libretto-famiglia-51098.prestazioni-di-lavoro-occasionale-libretto-famiglia.html",
} as const;

/** Scheda INPS sui lavoratori domestici (assunzione, contributi). */
export const INPS_DOMESTIC_WORK_URL =
  "https://www.inps.it/it/it/dettaglio-scheda.it.schede-servizio-strumento.schede-servizi.formalizzare-l-assunzione-di-un-lavoratore-domestico.html";

/**
 * Richieste di Babysitter senza foto (proposta 4, Luca 17/12/2026,
 * docs/changelog/2026-12-17-mestieri-di-cura-bacheca-foto.md): le foto
 * sarebbero quasi sempre di bambini. Se servono, si mandano in chat dopo.
 */
export const NO_REQUEST_PHOTOS_CATEGORY_SLUGS = ["babysitter"] as const satisfies readonly ProfessionalCategorySlug[];

export function requestPhotosAllowed(categorySlugs: readonly string[]): boolean {
  return !categorySlugs.some((slug) => (NO_REQUEST_PHOTOS_CATEGORY_SLUGS as readonly string[]).includes(slug));
}

export const NO_REQUEST_PHOTOS_NOTE = "Per la babysitter non si caricano foto. Dei bambini basta scrivere età, orari e abitudini.";
export const NO_REQUEST_PHOTOS_ERROR = "Nelle richieste per la babysitter non si caricano foto. Togli le foto e invia di nuovo.";

/** Dogsitter: le foto sono del cane e sono facoltative, non "del problema". */
export const DOG_PHOTO_CATEGORY_SLUG = "dogsitter";

/**
 * Segnalazione "lavoro non andato bene" (proposta 5, Luca 17/12/2026): per
 * i mestieri di cura la foto non serve (un pomeriggio con i bambini non si
 * fotografa), basta la descrizione. Per gli altri mestieri resta obbligatoria.
 */
export function jobIssuePhotoRequired(type: string, categorySlug: string | null | undefined): boolean {
  return type === "BAD_WORK" && !isCareCategory(categorySlug);
}
export const JOB_ISSUE_PHOTO_MISSING = "Aggiungi almeno una foto del lavoro: ci serve per valutare la segnalazione.";

/**
 * Ora esatta di inizio e di fine (proposta 8, Luca 17/12/2026,
 * docs/changelog/2026-12-17-babysitter-orari-esatti.md): una famiglia deve
 * sapere "dalle 19:00 alle 23:00", non "arrivo tra le 19 e le 20". Per
 * Babysitter e Dogsitter il preventivo ha sempre inizio e fine precisi e
 * niente ora di arrivo indicativa.
 */
export const CARE_EXACT_TIMES_ERROR = "Per babysitter e dogsitter indica l'ora esatta di inizio e di fine.";
export const CARE_NO_ARRIVAL_ERROR = "Per babysitter e dogsitter non si indica l'ora di arrivo: l'orario del preventivo è già quello esatto.";

/** Passo delle ore esatte nel preventivo: mezz'ora. */
export const CARE_TIME_STEP_MIN = 30;

const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const toTime = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** Ore di inizio possibili dentro la fascia "HH:MM"-"HH:MM": ogni mezz'ora, prima della fine. */
export function careStartChoices(slotStart: string, slotEnd: string): string[] {
  const choices: string[] = [];
  for (let minutes = toMinutes(slotStart); minutes < toMinutes(slotEnd); minutes += CARE_TIME_STEP_MIN) choices.push(toTime(minutes));
  return choices;
}

/** Ore di fine possibili dopo `start`: ogni mezz'ora, fino alla fine della fascia compresa (anche 23:59). */
export function careEndChoices(start: string, slotEnd: string): string[] {
  const choices: string[] = [];
  const end = toMinutes(slotEnd);
  for (let minutes = toMinutes(start) + CARE_TIME_STEP_MIN; minutes < end; minutes += CARE_TIME_STEP_MIN) choices.push(toTime(minutes));
  if (end > toMinutes(start)) choices.push(slotEnd);
  return choices;
}

/** 23:59 si mostra come "24:00": è la fine della sera, mezzanotte (Luca 17/12/2026). */
export function careTimeLabel(time: string): string {
  return time === "23:59" ? "24:00" : time;
}

/** Fascia "19:00-23:59" da mostrare: "19:00–24:00" (prova alla cieca del 17/12: "23:59 sembra un errore"). */
export function timeSlotLabel(timeSlot: string): string {
  return timeSlot.split("-").map(careTimeLabel).join("–");
}

/**
 * Riga per il cliente sotto "Quando" di un preventivo Babysitter o Dogsitter
 * (prova alla cieca del 17/12/2026, scelta di Luca): l'orario esatto dentro la
 * fascia chiesta non è un "cambio di data", ma il cliente deve accorgersi che
 * non è tutta la fascia. `null` per gli altri mestieri, senza fascia chiesta o
 * con l'orario uguale alla fascia.
 */
export function careTimeDiffersNote(
  categorySlug: string | null | undefined,
  quote: { start: string; end: string | null },
  preferredTimeSlot: string | null | undefined,
): string | null {
  if (!isCareCategory(categorySlug) || !preferredTimeSlot || !quote.end) return null;
  const [slotStart, slotEnd] = preferredTimeSlot.split("-");
  const start = new Date(quote.start).toISOString().slice(11, 16);
  const end = new Date(quote.end).toISOString().slice(11, 16);
  if (start === slotStart && end === slotEnd) return null;
  return `Orario diverso da quello che hai chiesto (${timeSlotLabel(preferredTimeSlot)})`;
}

/**
 * Incontro di conoscenza (proposta 10, Luca 17/12/2026, come il "Meet &
 * Greet" di Pawshake): per Babysitter e Dogsitter il cliente lo chiede nella
 * richiesta, chi manda il preventivo lo comprende sempre, gratis, e se dopo
 * l'incontro il cliente non va avanti annulla senza perdere l'acconto. Si fa
 * dopo l'accettazione, quando i contatti si vedono (CLAUDE.md §5 punto 9).
 */
export const CARE_MEETING_MODES = ["IN_PERSON", "VIDEO", "WHATSAPP"] as const;
export type CareMeetingMode = (typeof CARE_MEETING_MODES)[number];

export const CARE_MEETING_MODE_LABELS: Record<CareMeetingMode, string> = {
  IN_PERSON: "Di persona",
  VIDEO: "In videochiamata",
  WHATSAPP: "Su WhatsApp",
};

export function careMeetingMode(value: string | null | undefined): CareMeetingMode | null {
  return (CARE_MEETING_MODES as readonly string[]).includes(value ?? "") ? (value as CareMeetingMode) : null;
}

export const CARE_MEETING_TITLE = "Incontro di conoscenza";
export const CARE_MEETING_QUESTION = "Vuoi conoscervi prima del lavoro?";
export const CARE_MEETING_NO = "Non serve";
/** Sotto la scelta, per il cliente. */
export const CARE_MEETING_CLIENT_HINT =
  "È gratis. Prima accetti il preventivo, così vi scambiate i contatti e decidete giorno e ora. Se l'incontro non va, annulli e non paghi nulla; se hai già pagato qualcosa online, ti torna tutto.";

/** "Incontro di conoscenza in videochiamata": la riga per il professionista e per il cliente. */
export function careMeetingLine(mode: CareMeetingMode): string {
  return `${CARE_MEETING_TITLE} ${CARE_MEETING_MODE_LABELS[mode].toLowerCase()}`;
}

/** Per il professionista, sulla richiesta e sopra "Invia preventivo". */
export const CARE_MEETING_PRO_NOTE =
  "Il cliente vuole conoscerti prima del lavoro. Il cliente non paga l'incontro. Giorno e ora li decidete insieme dopo che il cliente ha accettato il tuo preventivo. Se dopo l'incontro non vuole andare avanti, può annullare senza pagare nulla.";

/** Per il cliente, nel preventivo. */
export const CARE_MEETING_CANCEL_NOTE = "Se l'incontro non va, annulli e non paghi nulla.";
/** Perché si accetta prima di conoscersi (Luca 20/12/2026, dalla prova alla cieca della PR 718). */
export const CARE_MEETING_QUOTE_NOTE = `Gratis, prima del lavoro. Prima accetti il preventivo, così vi scambiate i contatti; ${CARE_MEETING_CANCEL_NOTE.charAt(0).toLowerCase()}${CARE_MEETING_CANCEL_NOTE.slice(1)}`;

/** Per tutti e due, sul lavoro accettato. */
export const CARE_MEETING_BOOKING_NOTE = "Accordatevi su giorno e ora in chat o al telefono, prima del lavoro.";

/**
 * Dichiarazione del proprietario (proposta 18, Termini punto 14): una casella
 * obbligatoria nelle richieste di Dogsitter, come Rover e Pawshake.
 */
export const PET_DECLARATION_CATEGORY_SLUG = "dogsitter";

export function petDeclarationRequired(categorySlugs: readonly string[]): boolean {
  return categorySlugs.includes(PET_DECLARATION_CATEGORY_SLUG);
}

export const PET_DECLARATION_TEXT =
  "Il mio animale ha il microchip (per i cani è obbligatorio) e i vaccini in regola, e non è un animale pericoloso, esotico o selvatico. Se è aggressivo o ha bisogno di cure particolari lo scrivo nella descrizione.";
export const PET_DECLARATION_ERROR = "Conferma quello che dichiari sul tuo animale.";
/** Per il professionista, sulla richiesta. */
export const PET_DECLARATION_PRO_NOTE =
  "Il proprietario dichiara: microchip e vaccini in regola, nessun animale pericoloso, esotico o selvatico. Se l'animale è aggressivo o ha bisogno di cure deve scriverlo nella descrizione: se non c'è scritto, chiediglielo in chat.";

/**
 * Contatto di emergenza (proposta 17): lo scrive il cliente dopo
 * l'accettazione di un lavoro di Babysitter o Dogsitter (la babysitter dal
 * 20/12/2026, scelta di Luca), il professionista lo vede con gli altri
 * contatti. Veterinario e permesso solo per il Dogsitter.
 */
export function emergencyInfoAsked(categorySlug: string | null | undefined): boolean {
  return isCareCategory(categorySlug);
}

export function vetInfoAsked(categorySlug: string | null | undefined): boolean {
  return categorySlug === "dogsitter";
}

/** "La babysitter" o "Il dogsitter", per le frasi del cliente. */
export function careWorkerName(categorySlug: string | null | undefined): string {
  return categorySlug === "babysitter" ? "La babysitter" : "Il dogsitter";
}

export const EMERGENCY_TITLE = "Per le emergenze";
export function emergencyClientHint(categorySlug: string | null | undefined): string {
  return `${careWorkerName(categorySlug)} vede questi numeri solo per questo lavoro. Tutto facoltativo.`;
}
export function emergencySavedNote(categorySlug: string | null | undefined, justSaved: boolean): string {
  return `${justSaved ? "Salvato: " : ""}${justSaved ? careWorkerName(categorySlug).toLowerCase() : careWorkerName(categorySlug)} vede questi numeri con i tuoi contatti.`;
}
export const EMERGENCY_CONTACT_LABEL = "Chi chiamare se tu non rispondi";
export const EMERGENCY_VET_LABEL = "Veterinario di fiducia";
/** La stessa riga, letta dal professionista. */
export function emergencyContactProLabel(categorySlug: string | null | undefined): string {
  return categorySlug === "babysitter" ? "Se la famiglia non risponde, chiama" : "Se il proprietario non risponde, chiama";
}
export const VET_CONSENT_TEXT =
  "Se l'animale sta male e il dogsitter non riesce a sentirti, può portarlo dal veterinario. Le spese le paghi tu: se le anticipa il dogsitter, gliele restituisci.";
/** Il permesso qui sopra, letto dal professionista (chi anticipa: Luca 20/12/2026). */
export const VET_CONSENT_PRO =
  "Se l'animale sta male e non riesci a sentire il proprietario, puoi portarlo dal veterinario. Le spese le paga il proprietario: se le anticipi tu, te le restituisce: tieni la ricevuta. Prima di spese grosse, prova a chiamare anche il contatto di emergenza, se c'è.";
/** Per il professionista, quando il cliente non l'ha ancora scritto. */
export const EMERGENCY_PRO_EMPTY = "Il cliente non ha ancora scritto un contatto di emergenza. Chiediglielo in chat prima del lavoro.";
/** In cima a "Per le emergenze" per la babysitter (Luca 20/12/2026). */
/** "Se qualcuno è in pericolo," + link "chiama subito il 112" + ".". */
export const EMERGENCY_112_FIRST = "Se qualcuno è in pericolo,";
export const EMERGENCY_112_LINK = "chiama subito il 112";
export function emergency112First(categorySlug: string | null | undefined): boolean {
  return categorySlug === "babysitter";
}

/** Contatto di emergenza e veterinario servono solo per il lavoro: si cancellano 30 giorni dopo la fine (o dopo l'annullamento). */
export const EMERGENCY_INFO_RETENTION_DAYS = 30;
