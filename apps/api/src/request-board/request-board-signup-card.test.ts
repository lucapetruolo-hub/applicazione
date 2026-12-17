import { describe, expect, it, vi } from "vitest";
import { RequestBoardService } from "./request-board.service";

/**
 * La richiesta scelta con "Rispondi", ricordata durante l'iscrizione (prova
 * alla cieca del 17/12/2026, docs/changelog/2026-12-17-dubbi-prova-alla-cieca.md):
 * solo mestiere, luogo anonimo e fino a quando resta aperta.
 */
function setup(row: Record<string, unknown> | null) {
  const prisma = { guidedRequest: { findFirst: vi.fn().mockResolvedValue(row) } };
  const service = new RequestBoardService(prisma as never, {} as never, {} as never, {} as never);
  return { service, prisma };
}

const listed = {
  id: "req",
  boardTrade: "idraulico",
  boardTitle: "Perdita sotto il lavello",
  boardSummary: "Gocciola il sifone.",
  boardPlace: "Bormio",
  boardProvince: "SO",
  boardAt: new Date("2026-12-10T09:00:00.000Z"),
  serviceMode: "HOME",
  timing: "WEEK",
  expiresAt: new Date("2026-12-25T09:00:00.000Z"),
  _count: { quotes: 1 },
};

describe("bacheca: scheda per l'iscrizione", () => {
  it("mestiere, luogo della scheda e fino a quando", async () => {
    const { service, prisma } = setup(listed);
    expect(await service.signupCard("req", new Date("2026-12-17T10:00:00.000Z"))).toEqual({ tradeLabel: "Idraulico", place: "Bormio", until: "2026-12-25T09:00:00.000Z" });
    // Mai la città vera, la descrizione o chi l'ha scritta: solo i campi della bacheca.
    const select = prisma.guidedRequest.findFirst.mock.calls[0]![0].select;
    for (const field of ["city", "description", "clientId", "address"]) expect(select).not.toHaveProperty(field);
    expect(prisma.guidedRequest.findFirst.mock.calls[0]![0].where).toMatchObject({ id: "req", boardOptOut: false });
  });

  it("non più in bacheca: niente", async () => {
    expect(await setup(null).service.signupCard("req")).toBeNull();
  });
});
