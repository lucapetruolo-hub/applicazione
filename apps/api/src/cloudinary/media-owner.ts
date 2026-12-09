import { createHmac, randomBytes } from "node:crypto";

/**
 * Di chi è una foto o un video su Cloudinary (Security Review del 30/11,
 * docs/changelog/2026-12-01-correzioni-security-review.md). Prima si cancellava
 * qualunque file del nostro Cloudinary a partire da un indirizzo scritto
 * dall'utente: bastava mettere la foto di un altro come "scontrino" di una
 * spesa, o nel proprio portfolio, e poi cancellare la spesa o chiudere
 * l'account. Ora il nome del file comincia con un'impronta di chi l'ha
 * caricato, e si cancella solo un file con l'impronta di chi chiede.
 * L'impronta non rivela l'id dell'utente (HMAC con il segreto del server).
 */
function ownerTag(userId: string, secret: string): string {
  return createHmac("sha256", `media-owner:${secret}`).update(userId).digest("hex").slice(0, 16);
}

/**
 * Chiave dell'impronta: la chiave dedicata dei dati delicati
 * (`FISCAL_DATA_KEY`, come l'impronta delle email chiuse), non `JWT_SECRET`.
 * Cambiare `JWT_SECRET` (per esempio se esce) fa solo uscire tutti: le foto
 * restano di chi le ha caricate (revisione di sicurezza del 02/12/2026,
 * docs/changelog/2026-12-09-contatti-bloccati-ovunque.md).
 */
function currentSecret(): string {
  return process.env.FISCAL_DATA_KEY?.trim() || legacySecret();
}

/** La chiave di prima (dal 01/12 al 09/12/2026): serve solo a riconoscere le foto caricate allora. */
function legacySecret(): string {
  return process.env.JWT_SECRET ?? "dev-secret-change-me";
}

/** Nome del file su Cloudinary (senza cartella) per un caricamento di questo utente. */
export function ownedPublicId(userId: string): string {
  return `${ownerTag(userId, currentSecret())}-${randomBytes(10).toString("hex")}`;
}

/** `true` solo se il file (public_id con o senza cartella) è stato caricato da questo utente. */
export function isMediaOwnedBy(publicId: string, userId: string): boolean {
  const name = publicId.slice(publicId.lastIndexOf("/") + 1);
  const secrets = new Set([currentSecret(), legacySecret()]);
  return [...secrets].some((secret) => name.startsWith(`${ownerTag(userId, secret)}-`));
}
