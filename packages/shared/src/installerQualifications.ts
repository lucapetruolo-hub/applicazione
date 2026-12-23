/**
 * Abilitazioni degli impianti del DM 37/2008, art. 1 comma 2 (richiesta di
 * Luca, docs/changelog/2026-11-23-termoidraulico.md): il professionista spunta
 * le lettere scritte nella sua visura camerale, il cliente le vede sul profilo
 * come dichiarate da lui (mai "verificate"). Solo le lettere dei mestieri del
 * sito: f (ascensori) e g (antincendio) non riguardano nessuna categoria.
 */

import type { ProfessionalCategorySlug } from "./categories";

export const INSTALLER_QUALIFICATIONS = [
  { letter: "a", label: "Impianti elettrici", short: "elettrici" },
  { letter: "b", label: "Antenne, citofoni ed elettronica", short: "antenne ed elettronica" },
  { letter: "c", label: "Riscaldamento, clima e canne fumarie", short: "riscaldamento e clima" },
  { letter: "d", label: "Impianti dell'acqua e sanitari", short: "acqua e sanitari" },
  { letter: "e", label: "Impianti del gas", short: "gas" },
] as const;

export type InstallerQualification = (typeof INSTALLER_QUALIFICATIONS)[number]["letter"];

/**
 * Certificazioni di mestiere che non sono lettere del DM 37/2008 (miglioria 6
 * scelta da Luca, docs/changelog/2026-12-15-mestiere-infissi.md): il posatore
 * qualificato di serramenti (norma UNI 11673-2). Si salvano nella stessa lista
 * delle abilitazioni, ma sul profilo hanno una riga loro, sempre "dichiarata".
 */
export const TRADE_CERTIFICATIONS = [
  {
    code: "uni-11673",
    category: "infissi",
    label: "Posatore qualificato di serramenti (UNI 11673-2)",
    profileText: "Posatore qualificato di serramenti, norma UNI 11673-2 (dichiarato)",
  },
  // Camini, canne fumarie e stufe in Climatizzazione (scelta di Luca del
  // 16/12/2026, docs/changelog/2026-12-16-camino-uni-10847-campo-corto.md):
  // la norma UNI 10847:2017 dice come si puliscono e controllano i sistemi
  // fumari di stufe e camini a legna, pellet e gasolio.
  {
    code: "uni-10847",
    category: "climatizzazione",
    label: "Pulizia e controllo di camini e canne fumarie (UNI 10847)",
    profileText: "Pulizia e controllo di camini e canne fumarie secondo la norma UNI 10847 (dichiarato)",
  },
  // Casellario giudiziale della babysitter come su Sitly (scelta di Luca del
  // 17/12/2026, docs/changelog/2026-12-17-babysitter-casellario-in-regola.md):
  // solo una dichiarazione, il certificato non lo carichiamo e non lo vediamo
  // (dati sulle condanne: art. 10 GDPR). La famiglia lo guarda al primo incontro.
  {
    code: "casellario",
    category: "babysitter",
    label: "Ho il certificato del casellario giudiziale, di meno di 6 mesi, e lo mostro al primo incontro",
    profileText: "Dichiara di avere il certificato del casellario giudiziale, fatto da meno di 6 mesi: chiedi di vederlo al primo incontro",
  },
  // Certificati facoltativi dei mestieri di cura (proposta 15, Luca 17/12/2026).
  {
    code: "primo-soccorso-pediatrico",
    category: "babysitter",
    label: "Corso di primo soccorso pediatrico",
    profileText: "Corso di primo soccorso pediatrico (dichiarato)",
  },
  {
    code: "educatore-cinofilo",
    category: "dogsitter",
    label: "Corso di educatore o istruttore cinofilo",
    profileText: "Corso di educatore o istruttore cinofilo (dichiarato)",
  },
  // Pensione per cani a casa propria (proposta 12, Luca 17/12/2026, come
  // Rover e Pawshake): chi la offre può dichiarare le autorizzazioni che il
  // suo Comune e la sua ASL chiedono. Facoltativa (Luca 17/12: non siamo
  // obbligati a bloccare il profilo, l'obbligo è del dogsitter e lo dicono i Termini).
  {
    code: "pensione-autorizzata",
    category: "dogsitter",
    label: "Per ospitare cani a casa mia ho le autorizzazioni richieste dal mio Comune e dall'ASL",
    profileText: "Pensione per cani: dichiara di avere le autorizzazioni di Comune e ASL",
  },
] as const satisfies readonly { code: string; category: ProfessionalCategorySlug; label: string; profileText: string }[];

export type TradeCertification = (typeof TRADE_CERTIFICATIONS)[number]["code"];

/** Valori accettati nella lista delle abilitazioni: lettere del DM 37/08 e certificazioni di mestiere. */
export const INSTALLER_QUALIFICATION_LETTERS = [
  ...INSTALLER_QUALIFICATIONS.map((item) => item.letter),
  ...TRADE_CERTIFICATIONS.map((item) => item.code),
] as [InstallerQualification | TradeCertification, ...(InstallerQualification | TradeCertification)[]];

/** Certificazioni di mestiere da proporre per i mestieri scelti. */
export function tradeCertificationsFor(categorySlugs: readonly ProfessionalCategorySlug[]): (typeof TRADE_CERTIFICATIONS)[number][] {
  return TRADE_CERTIFICATIONS.filter((item) => categorySlugs.includes(item.category));
}

/** Righe del profilo pubblico per le certificazioni dichiarate. */
export function tradeCertificationTexts(values: readonly string[]): string[] {
  return TRADE_CERTIFICATIONS.filter((item) => values.includes(item.code)).map((item) => item.profileText);
}

/**
 * Lettere che hanno senso per ciascun mestiere: il termoidraulico (Idraulico +
 * Climatizzazione e caldaie) vede c, d, e. Stessi confini del dizionario dei
 * problemi (`problemMatch.ts`): tubi del gas all'idraulico, caldaia a gas a
 * Climatizzazione, quindi la lettera e sta in tutti e due.
 */
const LETTERS_BY_CATEGORY: Partial<Record<ProfessionalCategorySlug, readonly InstallerQualification[]>> = {
  elettricista: ["a", "b"],
  // Impianti elettronici: antenne, antifurto, videosorveglianza (docs/changelog/2026-12-16-mestiere-antennista.md).
  antennista: ["b"],
  climatizzazione: ["c", "e"],
  idraulico: ["d", "e"],
};

/**
 * Prestazioni da suggerire per prime a chi spunta un'abilitazione (richiesta
 * di Luca, docs/changelog/2026-11-23-termoidraulico.md): con la lettera A
 * l'elettricista può rilasciare la dichiarazione di conformità.
 */
export const SERVICES_BY_QUALIFICATION: Partial<Record<InstallerQualification, { category: ProfessionalCategorySlug; services: readonly string[] }>> = {
  a: { category: "elettricista", services: ["Certificazione impianto"] },
};

/** Prestazioni suggerite dalle abilitazioni spuntate per un mestiere. */
export function qualificationServicesFor(letters: readonly string[], categorySlug: ProfessionalCategorySlug): string[] {
  return letters.flatMap((letter) => {
    const entry = SERVICES_BY_QUALIFICATION[letter as InstallerQualification];
    return entry && entry.category === categorySlug ? [...entry.services] : [];
  });
}

/** Abilitazioni da proporre per i mestieri scelti, in ordine di lettera. */
export function installerQualificationsFor(categorySlugs: readonly ProfessionalCategorySlug[]): (typeof INSTALLER_QUALIFICATIONS)[number][] {
  const allowed = new Set(categorySlugs.flatMap((slug) => LETTERS_BY_CATEGORY[slug] ?? []));
  return INSTALLER_QUALIFICATIONS.filter((item) => allowed.has(item.letter));
}

/**
 * Chi lavora in modo occasionale, senza partita IVA, non può avere le
 * abilitazioni del DM 37/2008: l'art. 3 le dà solo alle imprese iscritte al
 * registro delle imprese o all'albo degli artigiani. Prima un privato poteva
 * spuntarle e il profilo le mostrava (decisione di Luca del 16/12/2026,
 * docs/changelog/2026-12-16-imparato-dai-siti-simili.md). Le certificazioni
 * della persona (posa UNI 11673) e il patentino F-gas restano.
 */
export const PRIVATE_NO_QUALIFICATIONS_NOTE =
  "Le abilitazioni degli impianti (DM 37/08) sono solo delle imprese iscritte alla Camera di commercio: con \"Lavoro occasionale\" non si possono indicare.";

/**
 * Riga per il cliente sul profilo di chi lavora in modo occasionale in un
 * mestiere di impianti: l'art. 8 del DM 37/2008 chiede al cliente di affidare a
 * un'impresa abilitata installazione, trasformazione, ampliamento e
 * manutenzione straordinaria. Non è un obbligo di legge per il sito: è
 * un'informazione (domanda A44 per l'avvocato).
 */
export const PRIVATE_INSTALLER_CLIENT_NOTE = "Solo piccola manutenzione. Per installare, modificare o riparare in modo importante un impianto la legge vuole un'impresa abilitata.";

/** La riga qui sopra, solo per un privato con almeno un mestiere di impianti. */
export function privateInstallerClientNote(isPrivate: boolean, categorySlugs: readonly ProfessionalCategorySlug[]): string | null {
  return isPrivate && installerQualificationsFor(categorySlugs).length > 0 ? PRIVATE_INSTALLER_CLIENT_NOTE : null;
}

/** Toglie le lettere del DM 37/2008 a un privato; il resto (certificazioni di mestiere) resta. */
export function qualificationsAllowedFor<T extends string>(values: readonly T[], isPrivate: boolean): T[] {
  if (!isPrivate) return [...values];
  const letters = new Set<string>(INSTALLER_QUALIFICATIONS.map((item) => item.letter));
  return values.filter((value) => !letters.has(value));
}

/** Tiene solo le lettere (e le certificazioni) dei mestieri scelti, senza doppioni e in ordine; a un privato nessuna lettera. */
export function validInstallerQualifications(
  letters: readonly string[],
  categorySlugs: readonly ProfessionalCategorySlug[],
  isPrivate = false,
): (InstallerQualification | TradeCertification)[] {
  const chosen = new Set(letters);
  return [
    ...(isPrivate ? [] : installerQualificationsFor(categorySlugs))
      .filter((item) => chosen.has(item.letter))
      .map((item) => item.letter),
    ...tradeCertificationsFor(categorySlugs)
      .filter((item) => chosen.has(item.code))
      .map((item) => item.code),
  ];
}

/** "riscaldamento e clima, acqua e sanitari e gas" per il profilo pubblico. */
export function installerQualificationsText(letters: readonly string[]): string {
  const parts = INSTALLER_QUALIFICATIONS.filter((item) => letters.includes(item.letter)).map((item) => item.short);
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} e ${parts[parts.length - 1]}`;
}

/**
 * Registro nazionale F-gas (Camere di Commercio, DPR 146/2018 e regolamento
 * UE 2024/573): chi installa, ricarica o ripara condizionatori, pompe di calore
 * e frigoriferi deve esserci iscritto. Il professionista scrive il numero, il
 * cliente lo controlla da sé sulla ricerca pubblica (richiesta di Luca,
 * docs/changelog/2026-11-23-termoidraulico.md): mai "verificato" da noi.
 */
export const FGAS_REGISTRY_SEARCH_URL = "https://www.fgas.it/Ricerca";
export const FGAS_CATEGORIES: readonly ProfessionalCategorySlug[] = ["climatizzazione", "elettrodomestici"];
export const FGAS_NUMBER_MAX_LENGTH = 40;

export function hasFgasCategory(categorySlugs: readonly ProfessionalCategorySlug[]): boolean {
  return categorySlugs.some((slug) => FGAS_CATEGORIES.includes(slug));
}

/** Il numero da salvare: solo con un mestiere che tocca i gas fluorurati, vuoto = nessuno. */
export function validFgasNumber(value: string | null | undefined, categorySlugs: readonly ProfessionalCategorySlug[]): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed && hasFgasCategory(categorySlugs) ? trimmed : null;
}

/**
 * Esempio nel campo libero "Certificazioni e qualifiche" del profilo, scelto
 * dal primo mestiere: a una babysitter non si propone il patentino F-gas
 * (Luca, 17/12/2026, docs/changelog/2026-12-17-babysitter-casellario-in-regola.md).
 */
const CERTIFICATIONS_EXAMPLES: Partial<Record<ProfessionalCategorySlug, string>> = {
  idraulico: "Es. Corso per installatore di caldaie, patentino da saldatore.",
  elettricista: "Es. Certificazione impianti elettrici CEI 64-8, corso PES/PAV.",
  climatizzazione: "Es. Patentino F-gas, corso sulle pompe di calore.",
  elettrodomestici: "Es. Patentino F-gas, corsi delle marche che ripari.",
  infissi: "Es. Corso di posa in opera dei serramenti.",
  antennista: "Es. Corso sui sistemi satellitari, corso sulla videosorveglianza.",
  pulizie: "Es. Corso di sanificazione, uso sicuro dei prodotti chimici.",
  giardiniere: "Es. Patentino per i prodotti fitosanitari, corso di potatura.",
  muratore: "Es. Corso sicurezza nei cantieri, corso per lavori in quota.",
  babysitter: "Es. Diploma di educatrice, corso di disostruzione pediatrica, lingue che parli con i bambini.",
  dogsitter: "Es. Corso di primo soccorso veterinario, esperienza con cani di grossa taglia.",
};
const DEFAULT_CERTIFICATIONS_EXAMPLE = "Es. Corsi fatti, attestati, diplomi utili al tuo lavoro.";

export function certificationsExample(categorySlugs: readonly ProfessionalCategorySlug[]): string {
  const first = categorySlugs.find((slug) => CERTIFICATIONS_EXAMPLES[slug]);
  return first ? CERTIFICATIONS_EXAMPLES[first]! : DEFAULT_CERTIFICATIONS_EXAMPLE;
}
