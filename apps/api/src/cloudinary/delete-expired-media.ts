import type { PrismaClient } from "@professionisti/database";
import type { CloudinaryService } from "./cloudinary.service";

/**
 * Cancella da Cloudinary i file scaduti di più persone (cliente e
 * professionisti), docs/changelog/2026-12-23-scadenze-chat-foto.md. `false` se
 * Cloudinary non ha risposto: chi chiama lascia gli indirizzi nel database e
 * riprova la notte dopo, altrimenti il file resterebbe per sempre senza che
 * nessuno lo sappia.
 */
export async function deleteExpiredMedia(
  cloudinary: Pick<CloudinaryService, "countOwnMedia" | "deleteOwnMedia">,
  ownerIds: readonly string[],
  urls: readonly string[],
): Promise<boolean> {
  if (urls.length === 0) return true;
  for (const ownerId of new Set(ownerIds)) {
    const expected = cloudinary.countOwnMedia(ownerId, urls);
    if (expected > 0 && (await cloudinary.deleteOwnMedia(ownerId, urls)) < expected) return false;
  }
  return true;
}

/**
 * Le foto di una richiesta che non servono più a nessun'altra: chi sceglie più
 * mestieri crea più richieste con le stesse foto, e cancellarle con la prima le
 * toglierebbe anche alle altre. Le cancella l'ultima che resta.
 */
export async function requestPhotosNotShared(prisma: PrismaClient, requestId: string, photoUrls: readonly string[]): Promise<string[]> {
  if (photoUrls.length === 0) return [];
  const others = await prisma.guidedRequest.findMany({
    where: { id: { not: requestId }, photoUrls: { hasSome: [...photoUrls] } },
    select: { photoUrls: true },
  });
  const used = new Set(others.flatMap((other) => other.photoUrls));
  return photoUrls.filter((url) => !used.has(url));
}
