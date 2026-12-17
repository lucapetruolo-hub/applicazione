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
 * Pensione per cani (proposta 12): la specializzazione "pensione-cani" si
 * salva solo con la dichiarazione "pensione-autorizzata" nelle certificazioni.
 */
export const DOG_BOARDING_SUB_TAG = "pensione-cani";
export const DOG_BOARDING_DECLARATION = "pensione-autorizzata";
export const DOG_BOARDING_DECLARATION_MISSING =
  "Per offrire la pensione per cani spunta, in \"Certificazioni\", che hai le autorizzazioni richieste dal tuo Comune e dall'ASL. Se non le hai, togli la specializzazione \"Pensione per cani\".";

/** Riga sotto la casella delle autorizzazioni, quando "Pensione per cani" è scelta e la casella no. */
export const DOG_BOARDING_DECLARATION_HINT =
  "Hai scelto \"Pensione per cani\": per salvare il profilo spunta questa casella. Se non hai le autorizzazioni, togli quella specializzazione.";

export function dogBoardingProblem(subTags: readonly string[], qualifications: readonly string[]): string | null {
  return subTags.includes(DOG_BOARDING_SUB_TAG) && !qualifications.includes(DOG_BOARDING_DECLARATION) ? DOG_BOARDING_DECLARATION_MISSING : null;
}
