// Limiti numerici usati sia dagli schemi (schemas.ts) sia dalle pagine
// pubbliche del sito. Stanno qui e non in schemas.ts perché importare anche
// solo una costante da schemas.ts porta nel browser tutto zod e gli schemi
// (circa 40 KB compressi su pagina città e profilo,
// docs/changelog/2026-11-09-meno-javascript-comune.md).

/**
 * Categorie di un professionista (docs/CHANGELOG.md §217, richiesta
 * dell'utente): da 1 a 3, scelte in registrazione e modificabili dal
 * profilo. La prima è la principale.
 */
export const MAX_PROFESSIONAL_CATEGORIES = 3;

/** Categorie scelte insieme in una richiesta di preventivo generale (docs/CHANGELOG.md §259). */
export const MAX_REQUEST_CATEGORIES = 3;

/** Professionisti scelti dai risultati per una sola richiesta (docs/CHANGELOG.md §393, decisione di Luca: fino a 5). */
export const MAX_CHOSEN_PROFESSIONALS = 5;

/** Lunghezza massima della descrizione del problema scritta dal cliente. */
export const PROBLEM_DESCRIPTION_MAX = 1000;

/**
 * Ricerca con foto (docs/changelog/2026-11-13-ricerca-con-foto.md): la foto si
 * rimpicciolisce nel browser (lato lungo 1280 px); sopra questo peso è un errore.
 */
export const PROBLEM_PHOTO_MAX_BYTES = 3 * 1024 * 1024;
export const PROBLEM_PHOTO_MAX_EDGE = 1280;

/**
 * Peso massimo di una foto o di un video caricato (stesso limite dell'API,
 * `MAX_MEDIA_SIZE_BYTES` dei controller): il sito lo controlla subito, così chi
 * sceglie un video troppo pesante lo sa prima di aspettare il caricamento
 * (docs/changelog/2026-11-18-video-che-carica-ancora.md).
 */
export const MEDIA_UPLOAD_MAX_BYTES = 50 * 1024 * 1024;

/**
 * Durata massima di un video (richiesta di preventivo e chat): al professionista
 * basta un minuto per vedere il guasto, e il caricamento resta veloce anche in
 * 4G (decisione di Luca del 18/11/2026,
 * docs/changelog/2026-11-18-video-che-carica-ancora.md). Cloudinary taglia
 * comunque oltre i 5 secondi in più.
 */
export const MEDIA_VIDEO_MAX_SECONDS = 60;

/**
 * Codice del rifiuto "hai già mandato questa richiesta pochi minuti fa": il
 * sito lo riconosce dopo una rete caduta, quando il primo invio era arrivato
 * (docs/changelog/2026-11-19-errore-di-rete-in-italiano.md).
 */
export const DUPLICATE_REQUEST_CODE = "DUPLICATE_REQUEST";

/*
 * Costanti e funzioni leggere usate anche dal sito: stanno qui e non in
 * schemas.ts perché importarle da lì porterebbe zod in pagine che non lo
 * usano (docs/changelog/2026-12-10-dizionario-al-primo-tocco.md).
 */

/** Messaggio quando il professionista non sceglie nessuna categoria. */
export const NO_CATEGORY_MESSAGE = "Scegli almeno una categoria.";

/**
 * Prima lettera maiuscola nel nome di una voce ("manodopera" → "Manodopera"),
 * il resto come l'ha scritto il professionista (richiesta di Luca,
 * docs/changelog/2026-11-13-annullare-data-passata.md).
 */
export function capitalizeItemName(name: string): string {
  const trimmed = name.trim();
  return trimmed.charAt(0).toLocaleUpperCase("it-IT") + trimmed.slice(1);
}

/** Voci in attesa del cliente alla volta: oltre, si parla in chat. */
export const MAX_PENDING_EXTRA_ITEMS = 5;

/** Raggio massimo di intervento (standard e urgente), vedi updateEngagementRadiusSchema in schemas.ts. */
export const MAX_ENGAGEMENT_RADIUS_KM = 50;
export const MAX_URGENT_ENGAGEMENT_RADIUS_KM = 25;
/**
 * Raggio di partenza di un profilo nuovo, uguale al `@default` di
 * `ProfessionalProfile.engagementRadiusKm` nello schema Prisma (una prova lo
 * controlla): 35 km per le standard dal 15/12/2026 (massimo 50), le urgenti
 * restano 25
 * (docs/changelog/2026-12-15-zona-di-lavoro-35-km.md).
 */
export const DEFAULT_ENGAGEMENT_RADIUS_KM = 35;
export const DEFAULT_URGENT_ENGAGEMENT_RADIUS_KM = 25;

/** Testo della dichiarazione del profilo, versione PROFILE_DECLARATION_VERSION in schemas.ts. */
export const PROFILE_DECLARATION_TEXT =
  "Dichiaro che i dati del mio profilo (qualifiche, certificazioni, assicurazione RC, prezzi) sono veri e aggiornati e che ho i requisiti di legge per i lavori che offro. Sono l'unico responsabile dei lavori che svolgo e mi impegno ad aggiornare i dati. Contenuti falsi possono essere rimossi e il profilo sospeso, come previsto dai Termini di servizio.";
