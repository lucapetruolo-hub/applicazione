import { Prisma, type PrismaClient } from "@professionisti/database";
import type { LastUpdateEvent } from "@professionisti/shared";

/**
 * L'ultimo passo della cronologia per ogni richiesta, per la colonna "Ultimo
 * aggiornamento" (docs/changelog/2026-12-01-ultimo-aggiornamento.md): una sola
 * query per tutta la pagina (DISTINCT ON sull'indice per richiesta e data).
 * Con `professionalProfileId` solo la conversazione di quel professionista;
 * senza (il cliente) l'ultima tra tutti i professionisti della richiesta, e
 * senza i passi di sistema, scritti al professionista ("Hai scelto questa
 * richiesta…", "ora arriva a te").
 */
export async function lastConversationEvents(
  prisma: Pick<PrismaClient, "$queryRaw">,
  guidedRequestIds: string[],
  professionalProfileId?: string,
): Promise<Map<string, LastUpdateEvent>> {
  if (guidedRequestIds.length === 0) return new Map();
  const byProfessional = professionalProfileId ? Prisma.sql`AND "professionalProfileId" = ${professionalProfileId}` : Prisma.sql`AND "actor" <> 'SYSTEM'`;
  const rows = await prisma.$queryRaw<{ guidedRequestId: string; actor: LastUpdateEvent["actor"]; automatic: boolean; hiddenAt: Date | null; message: string; createdAt: Date }[]>`
    SELECT DISTINCT ON ("guidedRequestId") "guidedRequestId", "actor"::text AS "actor", "automatic", "hiddenAt", "message", "createdAt"
    FROM "conversation_events"
    WHERE "guidedRequestId" IN (${Prisma.join(guidedRequestIds)}) ${byProfessional}
    ORDER BY "guidedRequestId", "createdAt" DESC`;
  return new Map(
    rows.map((row) => [row.guidedRequestId, { actor: row.actor, automatic: row.automatic, hidden: row.hiddenAt !== null, message: row.message, createdAt: row.createdAt }]),
  );
}
