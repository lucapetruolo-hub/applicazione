import { type CallHandler, type ExecutionContext, Injectable, type NestInterceptor } from "@nestjs/common";
import { SUBMIT_OK_KIND, isBotUserAgent, submitFormOf } from "@professionisti/shared";
import { type Observable, tap } from "rxjs";
import { SiteCountsService } from "./site-counts.service";

/**
 * Conta gli invii riusciti dei moduli di "Andamento" (registrazione,
 * richiesta, preventivo...): solo il nome del modulo e il giorno, mai chi
 * invia. Servono per dire che un modulo ha "molti invii rifiutati" solo se
 * sono almeno il 2% degli invii (Luca 16/12/2026,
 * docs/changelog/2026-12-16-soglie-da-approvare.md). Un errore nel conto non
 * tocca mai la risposta.
 */
@Injectable()
export class SubmitOkInterceptor implements NestInterceptor {
  constructor(private readonly siteCounts: SiteCountsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== "http") return next.handle();
    const request = context.switchToHttp().getRequest<{ method?: string; path?: string; headers?: Record<string, string | string[] | undefined> } | undefined>();
    const form = request?.method && request.path ? submitFormOf(request.method, request.path) : null;
    const userAgent = request?.headers?.["user-agent"];
    if (!form || isBotUserAgent(typeof userAgent === "string" ? userAgent : undefined)) return next.handle();
    return next.handle().pipe(
      tap(() => {
        void this.siteCounts.recordFailure(form, SUBMIT_OK_KIND).catch(() => undefined);
      }),
    );
  }
}
