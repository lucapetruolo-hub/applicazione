import { Prisma } from "@professionisti/database";
import type { GoogleNonceStore } from "./google-nonce";

/** Tabella `used_google_nonces` finta per i test, con lo stesso errore P2002 di Postgres sulla chiave doppia. */
export function fakeGoogleNonceStore(): GoogleNonceStore & { rows: Map<string, Date> } {
  const rows = new Map<string, Date>();
  const usedGoogleNonce = {
    findUnique: async ({ where }: { where: { random: string } }) => (rows.has(where.random) ? { random: where.random, expiresAt: rows.get(where.random)! } : null),
    deleteMany: async ({ where }: { where: { expiresAt: { lte: Date } } }) => {
      let count = 0;
      for (const [random, expiresAt] of rows) if (expiresAt <= where.expiresAt.lte) { rows.delete(random); count++; }
      return { count };
    },
    create: async ({ data }: { data: { random: string; expiresAt: Date } }) => {
      if (rows.has(data.random)) throw new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002", clientVersion: "test" });
      rows.set(data.random, data.expiresAt);
      return data;
    },
  };
  return { rows, usedGoogleNonce: usedGoogleNonce as unknown as GoogleNonceStore["usedGoogleNonce"] };
}
