import { describe, expect, it, vi } from "vitest";
import { GuidedRequestsService } from "./guided-requests.service";

/**
 * Stato di tutte le schede del cliente in una sola chiamata
 * (docs/changelog/2026-12-09-le-mie-richieste-leggera.md): stessi numeri e
 * stessa frase di getStatus, solo per le richieste di chi chiede.
 */
function buildService(requests: { id: string; status: string; closedReason: string | null; waitingTrade: string | null }[]) {
  const group = (rows: [string, number][]) => vi.fn().mockResolvedValue(rows.map(([guidedRequestId, n]) => ({ guidedRequestId, _count: { _all: n } })));
  const leadGroupBy = vi.fn();
  leadGroupBy.mockImplementationOnce(group([["gr-1", 3], ["gr-2", 2]])).mockImplementationOnce(group([["gr-1", 1]]));
  const prisma = {
    guidedRequest: { findMany: vi.fn().mockResolvedValue(requests) },
    lead: { groupBy: leadGroupBy },
    quote: { groupBy: group([["gr-2", 1]]) },
  };
  const service = new GuidedRequestsService(prisma as never, {} as never, {} as never, {} as never, {} as never);
  return { service, prisma };
}

describe("getStatusesForClient", () => {
  it("conta contattati, risposte e in attesa per ogni richiesta del cliente", async () => {
    const { service, prisma } = buildService([
      { id: "gr-1", status: "OPEN", closedReason: null, waitingTrade: null },
      { id: "gr-2", status: "OPEN", closedReason: null, waitingTrade: null },
      { id: "gr-3", status: "CLOSED", closedReason: "EXPIRED", waitingTrade: null },
    ]);
    const result = await service.getStatusesForClient("client-1");
    expect(prisma.guidedRequest.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { clientId: "client-1" } }));
    expect(result["gr-1"]).toEqual({ totalContacted: 3, responded: 0, pending: 1, statusMessage: null });
    expect(result["gr-2"]).toEqual({
      totalContacted: 2,
      responded: 1,
      pending: 0,
      statusMessage: null,
    });
    expect(result["gr-3"]?.statusMessage).toBe("Nessun professionista ha risposto in tempo: la richiesta è scaduta.");
  });

  it("nessuna richiesta: nessuna query sui conteggi", async () => {
    const { service, prisma } = buildService([]);
    expect(await service.getStatusesForClient("client-1")).toEqual({});
    expect(prisma.lead.groupBy).not.toHaveBeenCalled();
  });
});
