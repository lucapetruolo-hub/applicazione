import { describe, expect, it, vi } from "vitest";
import { completionDeviation, quotedWithAcceptedExtras } from "@professionisti/shared";
import { BookingsService } from "./bookings.service";

// "Aggiungi al lavoro" (docs/changelog/2026-12-10-lavori-aggiungi-al-lavoro.md).

// Da lunedì 7 a giovedì 10 dicembre 2026, 8-17. Martedì 8 alle 12 italiane.
const TUESDAY = new Date("2026-12-08T11:00:00.000Z");

function setup(over: Record<string, unknown> = {}, items: Record<string, unknown>[] = []) {
  const booking: Record<string, unknown> = {
    id: "b1",
    clientId: "c1",
    status: "CONFIRMED",
    professionalProfileId: "p1",
    scheduledAt: new Date("2026-12-07T08:00:00.000Z"),
    scheduledEndAt: new Date("2026-12-10T17:00:00.000Z"),
    skippedDays: [],
    quote: { guidedRequestId: "r1" },
    professionalProfile: { userId: "pro1" },
    ...over,
  };
  type Row = { id: string; bookingId: string; proposedAt: Date; answeredAt: Date | null; status: string; name: string; priceEurCents: number };
  const store: Row[] = items.map((item) => ({ bookingId: "b1", proposedAt: TUESDAY, answeredAt: null, status: "PROPOSED", ...item }) as Row);
  const prisma = {
    professionalProfile: { findUnique: vi.fn(async () => ({ id: "p1" })) },
    booking: {
      findUnique: vi.fn(async () => ({ ...booking, extraItems: store.filter((item) => item.status === "PROPOSED").map((item) => ({ id: item.id })) })),
    },
    bookingExtraItem: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const item = { id: `x${store.length + 1}`, status: "PROPOSED", answeredAt: null, ...data };
        store.push(item as Row);
        return item;
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        const item = store.find((row) => row.id === where.id);
        return item ? { ...item, booking } : null;
      }),
      updateMany: vi.fn(async ({ where, data }: { where: { id: string; status: string }; data: Record<string, unknown> }) => {
        const item = store.find((row) => row.id === where.id && row.status === where.status);
        if (!item) return { count: 0 };
        Object.assign(item, data);
        return { count: 1 };
      }),
    },
  };
  const notify = vi.fn(async () => undefined);
  const log = vi.fn(async () => undefined);
  const service = new BookingsService(
    prisma as never,
    { notify } as never,
    { touchActivity: vi.fn() } as never,
    { log } as never,
    {} as never,
    {} as never,
    {} as never,
  );
  return { service, store, notify, log };
}

describe("Aggiungi al lavoro", () => {
  it("il professionista propone una voce: il cliente è avvisato, nulla cambia da solo", async () => {
    const { service, store, notify, log } = setup();
    const item = await service.proposeExtraItem("pro1", "b1", { name: "Stuccatura del soffitto", priceEurCents: 12000, photoUrls: [] }, TUESDAY);
    expect(item.status).toBe("PROPOSED");
    expect(store).toHaveLength(1);
    expect(notify).toHaveBeenCalledWith("c1", "JOB_EXTRA_PROPOSED", { bookingId: "b1", guidedRequestId: "r1", itemId: item.id, name: "Stuccatura del soffitto", priceEurCents: 12000 });
    expect(log).toHaveBeenCalledWith("r1", "p1", "PROFESSIONAL", expect.stringContaining("Stuccatura del soffitto"));
  });

  it("solo dal giorno del lavoro, a lavoro aperto e con al massimo 5 voci in attesa", async () => {
    await expect(setup().service.proposeExtraItem("pro1", "b1", { name: "Voce", priceEurCents: 100, photoUrls: [] }, new Date("2026-12-05T11:00:00.000Z"))).rejects.toThrow("dal giorno del lavoro");
    await expect(setup({ status: "COMPLETED" }).service.proposeExtraItem("pro1", "b1", { name: "Voce", priceEurCents: 100, photoUrls: [] }, TUESDAY)).rejects.toThrow("in corso");
    await expect(setup({ professionalProfileId: "p2" }).service.proposeExtraItem("pro1", "b1", { name: "Voce", priceEurCents: 100, photoUrls: [] }, TUESDAY)).rejects.toThrow("non è tuo");
    const five = [1, 2, 3, 4, 5].map((n) => ({ id: `y${n}`, name: `Voce ${n}`, priceEurCents: 100 }));
    await expect(setup({}, five).service.proposeExtraItem("pro1", "b1", { name: "Sesta", priceEurCents: 100, photoUrls: [] }, TUESDAY)).rejects.toThrow("aspetta che risponda");
  });

  it("il cliente accetta: il professionista lo sa, una risposta sola", async () => {
    const { service, store, notify } = setup({}, [{ id: "x1", name: "Stuccatura", priceEurCents: 12000 }]);
    const result = await service.answerExtraItem("c1", "b1", "x1", true, TUESDAY);
    expect(result.status).toBe("ACCEPTED");
    expect(store[0]!.status).toBe("ACCEPTED");
    expect(notify).toHaveBeenCalledWith("pro1", "JOB_EXTRA_ANSWERED", expect.objectContaining({ itemId: "x1", accepted: true, priceEurCents: 12000 }));
    await expect(service.answerExtraItem("c1", "b1", "x1", false, TUESDAY)).rejects.toThrow("cambiata");
  });

  // docs/changelog/2026-12-23-ripensamento-14-giorni-accettazione.md
  it("dove vale il ripensamento la voce si accetta solo con la casella, e resta scritto quando", async () => {
    const { service, store } = setup({ withdrawalUntil: new Date("2026-12-15T23:59:00.000Z") }, [{ id: "x1", name: "Stuccatura", priceEurCents: 12000 }]);
    await expect(service.answerExtraItem("c1", "b1", "x1", true, TUESDAY)).rejects.toThrow(/spunta la casella/i);
    expect(store[0]!.status).toBe("PROPOSED");
    await service.answerExtraItem("c1", "b1", "x1", true, TUESDAY, true);
    expect(store[0]).toMatchObject({ status: "ACCEPTED", earlyStartRequestedAt: TUESDAY });
  });

  it("il cliente rifiuta, un estraneo no, a lavoro chiuso no", async () => {
    const { service, store } = setup({}, [{ id: "x1", name: "Stuccatura", priceEurCents: 12000 }]);
    await expect(service.answerExtraItem("c2", "b1", "x1", true, TUESDAY)).rejects.toThrow("non è tuo");
    await service.answerExtraItem("c1", "b1", "x1", false, TUESDAY);
    expect(store[0]!.status).toBe("REJECTED");
    await expect(setup({ status: "COMPLETED" }, [{ id: "x1", name: "S", priceEurCents: 1 }]).service.answerExtraItem("c1", "b1", "x1", true, TUESDAY)).rejects.toThrow("già chiuso");
  });

  it("il professionista ritira una voce in attesa, non una già accettata", async () => {
    const { service, store } = setup({}, [{ id: "x1", name: "A", priceEurCents: 100 }, { id: "x2", name: "B", priceEurCents: 100, status: "ACCEPTED" }]);
    await service.withdrawExtraItem("pro1", "b1", "x1", TUESDAY);
    expect(store[0]!.status).toBe("WITHDRAWN");
    await expect(service.withdrawExtraItem("pro1", "b1", "x2", TUESDAY)).rejects.toThrow("già risposto");
  });

  it("nella cifra finale la voce accettata non chiede il motivo, una rifiutata sì", () => {
    const quoted = [{ name: "Tinteggiatura", priceMinEurCents: 50000, priceMaxEurCents: 60000 }];
    const extras = [
      { name: "Stuccatura", priceEurCents: 12000, status: "ACCEPTED" },
      { name: "Battiscopa", priceEurCents: 8000, status: "REJECTED" },
    ];
    const final = [{ name: "Tinteggiatura", priceEurCents: 55000 }, { name: "Stuccatura", priceEurCents: 12000 }];
    expect(completionDeviation(quotedWithAcceptedExtras(quoted, extras), final)?.needsReason).toBe(false);
    expect(completionDeviation(quoted, final)?.needsReason).toBe(true);
    const withRejected = [...final, { name: "Battiscopa", priceEurCents: 8000 }];
    expect(completionDeviation(quotedWithAcceptedExtras(quoted, extras), withRejected)?.needsReason).toBe(true);
    // Senza preventivo nulla da confrontare.
    expect(quotedWithAcceptedExtras([], extras)).toEqual([]);
  });
});
