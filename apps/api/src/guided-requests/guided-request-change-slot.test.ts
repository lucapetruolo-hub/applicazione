import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GuidedRequestsService } from "./guided-requests.service";

/**
 * "Modifica" della richiesta con data e orario (docs/changelog/2026-12-01-cambiare-orario-richiesta.md,
 * scelte di Luca): si cambiano finché non c'è il preventivo, il server
 * ricontrolla la fascia, il professionista legge cosa è cambiato e riceve al
 * massimo un'email ogni mezz'ora.
 */
const BASE = {
  id: "gr-1",
  clientId: "client-1",
  status: "OPEN",
  categoryId: "cat-1",
  professionalProfileId: "pro-1",
  serviceMode: "HOME",
  timing: "WEEK",
  description: "Perdita sotto il lavandino della cucina",
  city: "Latina",
  address: "Via Roma",
  houseNumber: "5",
  postalCode: "04100",
  province: "LT",
  addressExtra: null,
  recipientName: "Anna",
  recipientSurname: "Bianchi",
  recipientPhone: "3331234567",
  photoUrls: [] as string[],
  preferredDate: new Date("2026-12-03T00:00:00.000Z"),
  preferredTimeSlot: "09:00-10:00",
};

const SAME = {
  description: BASE.description,
  city: BASE.city,
  address: BASE.address,
  houseNumber: BASE.houseNumber,
  postalCode: BASE.postalCode,
  province: BASE.province,
  recipientName: BASE.recipientName,
  recipientSurname: BASE.recipientSurname,
  recipientPhone: BASE.recipientPhone,
  photoUrls: [] as string[],
};

function buildService({ quotes = 0, bookings = [] as { scheduledAt: Date; scheduledEndAt: Date; serviceMode: string }[], recentEdits = 0, slot = { allowsHome: true, allowsOnline: false, homeMaxBookings: 1 as number | null, onlineMaxBookings: null as number | null }, request = {} as Partial<typeof BASE> } = {}) {
  const row = { ...BASE, ...request };
  const updateCalls: { data: Record<string, unknown> }[] = [];
  const tx = {
    booking: {
      findMany: vi.fn().mockResolvedValue(bookings.map((b) => ({ professionalProfileId: "pro-1", skippedDays: [], ...b }))),
    },
    externalJob: { findMany: vi.fn().mockResolvedValue([]) },
    professionalProfile: { findMany: vi.fn().mockResolvedValue([]) },
    guidedRequest: {
      count: vi.fn().mockResolvedValue(0),
      update: vi.fn((args: { data: Record<string, unknown> }) => {
        updateCalls.push(args);
        return { ...row, ...args.data };
      }),
    },
  };
  const prisma = {
    guidedRequest: { findUnique: vi.fn().mockResolvedValue(row) },
    quote: { count: vi.fn().mockResolvedValue(quotes) },
    availabilitySlot: { findFirst: vi.fn().mockResolvedValue(slot) },
    availabilityException: { findUnique: vi.fn().mockResolvedValue(null) },
    lead: {
      findMany: vi.fn().mockResolvedValue([
        { professionalProfileId: "pro-1", status: "PENDING", professionalProfile: { userId: "user-pro-1" } },
      ]),
    },
    category: { findUnique: vi.fn().mockResolvedValue({ label: "Idraulico" }) },
    notification: { count: vi.fn().mockResolvedValue(recentEdits), updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
    $transaction: vi.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
  };
  const timeline = { log: vi.fn() };
  const notifications = { notify: vi.fn() };
  const service = new GuidedRequestsService(prisma as never, notifications as never, {} as never, timeline as never, {} as never);
  return { service, prisma, tx, timeline, notifications, updateCalls };
}

describe("GuidedRequestsService.update con data e orario", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-01T09:00:00.000Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("cambia l'orario, lo scrive in cronologia da→a e avvisa il professionista con email", async () => {
    const { service, updateCalls, timeline, notifications } = buildService();
    const result = await service.update("client-1", "gr-1", { ...SAME, preferredDate: "2026-12-05", preferredTimeSlot: "15:00-16:00" });
    expect(updateCalls[0]?.data).toMatchObject({ preferredDate: new Date("2026-12-05T00:00:00.000Z"), preferredTimeSlot: "15:00-16:00", timing: "WEEK" });
    expect(result.preferredDate).toBe("2026-12-05");
    expect(timeline.log).toHaveBeenCalledWith("gr-1", "pro-1", "CLIENT", "Il cliente ha cambiato l'orario: da gio 3 dic, 09:00–10:00 a sab 5 dic, 15:00–16:00.");
    expect(notifications.notify).toHaveBeenCalledWith(
      "user-pro-1",
      "REQUEST_SLOT_CHANGED",
      expect.objectContaining({ guidedRequestId: "gr-1", from: { date: "2026-12-03", timeSlot: "09:00-10:00" }, to: { date: "2026-12-05", timeSlot: "15:00-16:00" }, parts: [] }),
      { noEmail: false },
    );
  });

  it("un secondo cambio entro mezz'ora resta solo sul sito, senza un'altra email", async () => {
    const { service, notifications } = buildService({ recentEdits: 1 });
    await service.update("client-1", "gr-1", { ...SAME, preferredDate: "2026-12-05", preferredTimeSlot: "15:00-16:00" });
    expect(notifications.notify).toHaveBeenCalledWith("user-pro-1", "REQUEST_SLOT_CHANGED", expect.anything(), { noEmail: true });
  });

  it("rifiuta un orario già occupato da un lavoro fissato", async () => {
    const { service, timeline } = buildService({
      bookings: [{ scheduledAt: new Date("2026-12-05T15:00:00.000Z"), scheduledEndAt: new Date("2026-12-05T16:00:00.000Z"), serviceMode: "HOME" }],
    });
    await expect(service.update("client-1", "gr-1", { ...SAME, preferredDate: "2026-12-05", preferredTimeSlot: "15:00-16:00" })).rejects.toThrow("appena stato preso");
    expect(timeline.log).not.toHaveBeenCalled();
  });

  // Giro delle novità del 17/12/2026: l'agenda mostrava la fascia libera e il
  // server la rifiutava, perché contava le richieste (anche chiuse o
  // annullate). Come nell'agenda, una richiesta non occupa la fascia.
  it("accetta un orario che ha solo altre richieste, senza lavori fissati", async () => {
    const { service, tx, updateCalls } = buildService();
    await service.update("client-1", "gr-1", { ...SAME, preferredDate: "2026-12-05", preferredTimeSlot: "15:00-16:00" });
    expect(tx.guidedRequest.count).not.toHaveBeenCalled();
    expect(updateCalls[0]?.data).toMatchObject({ preferredTimeSlot: "15:00-16:00" });
  });

  it("un lavoro fissato online non occupa la stessa fascia a domicilio", async () => {
    const { service, updateCalls } = buildService({
      bookings: [{ scheduledAt: new Date("2026-12-05T15:00:00.000Z"), scheduledEndAt: new Date("2026-12-05T16:00:00.000Z"), serviceMode: "ONLINE" }],
    });
    await service.update("client-1", "gr-1", { ...SAME, preferredDate: "2026-12-05", preferredTimeSlot: "15:00-16:00" });
    expect(updateCalls[0]?.data).toMatchObject({ preferredTimeSlot: "15:00-16:00" });
  });

  it("rifiuta un orario che il professionista non offre a domicilio", async () => {
    const { service } = buildService({ slot: { allowsHome: false, allowsOnline: true, homeMaxBookings: null, onlineMaxBookings: 1 } });
    await expect(service.update("client-1", "gr-1", { ...SAME, preferredDate: "2026-12-05", preferredTimeSlot: "15:00-16:00" })).rejects.toThrow("a domicilio");
  });

  // Fascia scelta dall'agenda e poi rifiutata all'invio (segnalazione di Luca del 15/12/2026,
  // docs/changelog/2026-12-15-fascia-scelta-poi-rifiutata.md): casella "A domicilio"
  // spuntata ma capienza non scritta. L'agenda la mostra libera (vale 1), il server deve accettarla.
  it("accetta una fascia a domicilio senza capienza scritta, come la mostra l'agenda", async () => {
    const { service, updateCalls } = buildService({ slot: { allowsHome: true, allowsOnline: false, homeMaxBookings: null, onlineMaxBookings: null } });
    await service.update("client-1", "gr-1", { ...SAME, preferredDate: "2026-12-05", preferredTimeSlot: "15:00-16:00" });
    expect(updateCalls[0]?.data).toMatchObject({ preferredTimeSlot: "15:00-16:00" });
  });

  it("\"Nessuna preferenza\" toglie data e orario", async () => {
    const { service, updateCalls, timeline } = buildService();
    await service.update("client-1", "gr-1", { ...SAME, preferredDate: null, preferredTimeSlot: null });
    expect(updateCalls[0]?.data).toMatchObject({ preferredDate: null, preferredTimeSlot: null });
    expect(timeline.log).toHaveBeenCalledWith("gr-1", "pro-1", "CLIENT", "Il cliente ha tolto l'orario che aveva scelto (gio 3 dic, 09:00–10:00): ora nessuna preferenza.");
  });

  it("senza data nel corpo l'orario resta com'è e si dice solo cosa è cambiato", async () => {
    const { service, updateCalls, timeline, notifications } = buildService();
    await service.update("client-1", "gr-1", { ...SAME, description: "Perdita sotto il lavandino, ora gocciola anche il rubinetto" });
    expect(updateCalls[0]?.data.preferredDate).toBeUndefined();
    expect(timeline.log).toHaveBeenCalledWith("gr-1", "pro-1", "CLIENT", "Il cliente ha cambiato la descrizione.");
    expect(notifications.notify).toHaveBeenCalledWith("user-pro-1", "REQUEST_EDITED", expect.objectContaining({ parts: ["description"] }), { noEmail: false });
  });

  it("non dice al professionista che è cambiato il destinatario (dato di contatto)", async () => {
    const { service, timeline, notifications } = buildService();
    await service.update("client-1", "gr-1", { ...SAME, recipientPhone: "3339999999" });
    expect(timeline.log).toHaveBeenCalledWith("gr-1", "pro-1", "CLIENT", "Il cliente ha modificato i dettagli della richiesta.");
    expect(notifications.notify).not.toHaveBeenCalled();
  });

  it("salvato senza cambiare nulla: niente cronologia e niente avviso", async () => {
    const { service, timeline, notifications } = buildService();
    await service.update("client-1", "gr-1", SAME);
    expect(timeline.log).not.toHaveBeenCalled();
    expect(notifications.notify).not.toHaveBeenCalled();
  });

  it("con un preventivo già arrivato non si cambia più nulla", async () => {
    const { service } = buildService({ quotes: 1 });
    await expect(service.update("client-1", "gr-1", { ...SAME, preferredDate: "2026-12-05", preferredTimeSlot: "15:00-16:00" })).rejects.toThrow("preventivo");
  });
});
