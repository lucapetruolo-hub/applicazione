import { describe, expect, it, vi } from "vitest";
import { ClientToDoService } from "./client-to-do.service";

/**
 * Il numero del pallino "Richieste" calcolato sul server
 * (docs/changelog/2026-12-10-tocca-a-te-sul-server.md): stesso conto di
 * "Tocca a te", solo per il cliente che chiede, anche se le chat non rispondono.
 */
function build(chats: () => Promise<unknown[]>) {
  const guidedRequests = {
    listForClient: vi.fn().mockResolvedValue([
      {
        id: "gr-1",
        categoryLabel: "Idraulico",
        status: "OPEN",
        myState: { archivedAt: null },
        quotes: [{ professionalProfileId: "pro-1", businessName: "Rossi", status: "SENT", items: [{ priceMinEurCents: 5000, priceMaxEurCents: 8000 }], sentAt: new Date("2026-12-09T10:00:00Z") }],
      },
      { id: "gr-2", categoryLabel: "Elettricista", status: "OPEN", myState: { archivedAt: null }, quotes: [] },
    ]),
  };
  const bookings = { listForClient: vi.fn().mockResolvedValue([]) };
  const timeline = { listAwaitingReplyForClient: vi.fn().mockImplementation(chats) };
  const service = new ClientToDoService(guidedRequests as never, bookings as never, timeline as never);
  return { service, guidedRequests, bookings, timeline };
}

describe("ClientToDoService.count", () => {
  it("conta preventivi da guardare e chat senza risposta del cliente", async () => {
    const { service, guidedRequests, bookings, timeline } = build(async () => [
      { guidedRequestId: "gr-2", professionalProfileId: "pro-2", businessName: "Bianchi", messageCount: 1 },
    ]);
    expect(await service.count("client-1")).toEqual({ count: 2 });
    expect(guidedRequests.listForClient).toHaveBeenCalledWith("client-1");
    expect(bookings.listForClient).toHaveBeenCalledWith("client-1");
    expect(timeline.listAwaitingReplyForClient).toHaveBeenCalledWith("client-1");
  });

  it("senza le chat conta il resto, come la pagina", async () => {
    const { service } = build(() => Promise.reject(new Error("giù")));
    expect(await service.count("client-1")).toEqual({ count: 1 });
  });
});
