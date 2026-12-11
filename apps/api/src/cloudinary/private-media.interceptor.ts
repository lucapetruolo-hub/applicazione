import { BadRequestException, type CallHandler, type ExecutionContext, Injectable, type NestInterceptor } from "@nestjs/common";
import type { Request } from "express";
import { map, type Observable } from "rxjs";
import type { AuthenticatedRequest } from "../auth/jwt-auth.guard";
import { signPrivateMediaDeep, unsignPrivateMediaDeep } from "./private-media";

/**
 * Foto private (docs/changelog/2026-12-11-foto-private.md), in un punto solo
 * per tutta l'API:
 * - nei corpi che arrivano, gli indirizzi firmati `/media/...` tornano
 *   l'indirizzo da salvare, e un indirizzo privato di un altro utente viene
 *   rifiutato;
 * - nelle risposte, ogni indirizzo privato diventa un indirizzo firmato che
 *   scade dopo al massimo un'ora.
 * Le regole su chi vede cosa restano quelle di sempre, nei servizi: qui si
 * firma solo ciò che l'API ha già deciso di mandare.
 */
@Injectable()
export class PrivateMediaInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== "http") return next.handle();
    const request = context.switchToHttp().getRequest<Request & Partial<Pick<AuthenticatedRequest, "user">>>();
    if (request.body && typeof request.body === "object" && !Buffer.isBuffer(request.body)) {
      try {
        request.body = unsignPrivateMediaDeep(request.body, request.user?.userId);
      } catch (error) {
        throw new BadRequestException((error as Error).message);
      }
    }
    return next.handle().pipe(map((body: unknown) => signPrivateMediaDeep(body)));
  }
}
