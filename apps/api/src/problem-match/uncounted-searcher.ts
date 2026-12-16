import { Inject, Injectable } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import type { PrismaClient } from "@professionisti/database";
import { PRISMA } from "../prisma/prisma.module";
import type { SessionTokenPayload } from "../auth/jwt-auth.guard";

/**
 * Chi cerca è un admin o un account di prova collegato? Allora la ricerca
 * non fa nascere proposte in "Da approvare", anche da un browser nuovo senza
 * "Non contare questo browser" (Luca 16/12/2026,
 * docs/changelog/2026-12-16-soglie-da-approvare.md). La ricerca resta
 * pubblica: un token mancante, scaduto o sbagliato vuol dire solo "conta".
 * Si salva soltanto sì/no, mai chi ha cercato.
 */
@Injectable()
export class UncountedSearcher {
  constructor(
    private readonly jwt: JwtService,
    @Inject(PRISMA) private readonly prisma: PrismaClient,
  ) {}

  async isUncounted(authorization: string | undefined): Promise<boolean> {
    const token = authorization?.startsWith("Bearer ") ? authorization.slice(7) : undefined;
    if (!token) return false;
    let userId: string;
    try {
      userId = this.jwt.verify<SessionTokenPayload>(token).sub;
    } catch {
      return false;
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { role: true, testAccountAt: true } }).catch(() => null);
    return Boolean(user && (user.role === "ADMIN" || user.testAccountAt));
  }
}
