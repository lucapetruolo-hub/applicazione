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
