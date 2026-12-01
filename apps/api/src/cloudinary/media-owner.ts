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
function ownerTag(userId: string): string {
  const secret = process.env.JWT_SECRET ?? "dev-secret-change-me";
  return createHmac("sha256", `media-owner:${secret}`).update(userId).digest("hex").slice(0, 16);
}

/** Nome del file su Cloudinary (senza cartella) per un caricamento di questo utente. */
export function ownedPublicId(userId: string): string {
  return `${ownerTag(userId)}-${randomBytes(10).toString("hex")}`;
}

/** `true` solo se il file (public_id con o senza cartella) è stato caricato da questo utente. */
export function isMediaOwnedBy(publicId: string, userId: string): boolean {
  const name = publicId.slice(publicId.lastIndexOf("/") + 1);
  return name.startsWith(`${ownerTag(userId)}-`);
}
