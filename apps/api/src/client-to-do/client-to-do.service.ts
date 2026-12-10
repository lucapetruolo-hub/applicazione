import { Injectable } from "@nestjs/common";
import { clientToDos, jobByRequest, type ClientChatToDo, type ClientToDoBooking, type ClientToDoRequest } from "@professionisti/shared";
import { BookingsService } from "../bookings/bookings.service";
import { GuidedRequestsService } from "../guided-requests/guided-requests.service";
import { TimelineService } from "../timeline/timeline.service";

/** Le risposte come le riceve il sito (date in testo), così il conto è identico a quello di "Tocca a te". */
function asSent<T>(value: unknown): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/**
 * Quante cose ha da fare il cliente ("Tocca a te" in Le mie richieste), per il
 * pallino del menu: lo stesso calcolo della pagina (`clientToDos`), fatto qui
 * invece che sul telefono, che prima scaricava richieste, lavori e chat su ogni
 * pagina solo per questo numero (docs/changelog/2026-12-10-tocca-a-te-sul-server.md).
 */
@Injectable()
export class ClientToDoService {
  constructor(
    private readonly guidedRequests: GuidedRequestsService,
    private readonly bookings: BookingsService,
    private readonly timeline: TimelineService,
  ) {}

  async count(clientId: string): Promise<{ count: number }> {
    const [requests, bookings, chats] = await Promise.all([
      this.guidedRequests.listForClient(clientId),
      this.bookings.listForClient(clientId),
      this.timeline.listAwaitingReplyForClient(clientId).catch(() => []),
    ]);
    const todos = clientToDos({
      requests: asSent<ClientToDoRequest[]>(requests),
      jobs: jobByRequest(asSent<(ClientToDoBooking & { recurring: { seriesId: string } | null })[]>(bookings), "CLIENT"),
      chats: asSent<ClientChatToDo[]>(chats),
    });
    return { count: todos.length };
  }
}
