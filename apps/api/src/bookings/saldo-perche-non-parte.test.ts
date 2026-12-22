import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { completionDeclaration } from "@professionisti/shared";
import { BookingsService } from "./bookings.service";

/**
 * L'email "Paga il saldo" dice perché il saldo non parte da solo dalla carta
 * (Luca, 20/12/2026, docs/changelog/2026-12-20-email-pagamenti.md): il motivo
 * arriva dal server, e l'email "Lavoro annullato" riceve quanto torna al cliente.
 */
const BOOKING = {
  id: "bk-1",
  professionalProfileId: "pro-1",
  clientId: "client-1",
  status: "CONFIRMED",
  serviceMode: "HOME",
  scheduledAt: new Date("2026-12-04T08:00:00.000Z"),
  scheduledEndAt: new Date("2026-12-04T12:00:00.000Z"),
  clientConfirmedCompletedAt: null,
  earlyCompletionAskedAt: null,
  rescheduleRequestedAt: null,
  dayDoneAt: null,
  interruptRequestedAt: null,
  recurringJobId: null,
  recurringJob: null,
  professionalProfile: { userId: "pro-user-1" },
  quote: { id: "q-1", guidedRequestId: "gr-1", items: [{ name: "Sostituzione sifone", priceMinEurCents: 8000, priceMaxEurCents: 12000 }] },
};

function buildService(refunded?: number) {
  const prisma = {
    professionalProfile: { findUnique: vi.fn().mockResolvedValue({ id: "pro-1", userId: "pro-user-1" }) },
    booking: { findUnique: vi.fn().mockResolvedValue(BOOKING), update: vi.fn(), updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    quote: { update: vi.fn() },
    professionalFiscalProfile: { findUnique: vi.fn().mockResolvedValue({ entityType: "PRIVATE_INDIVIDUAL" }) },
    jobPayment: { findUnique: vi.fn().mockResolvedValue(null) },
    bookingFinalItem: { deleteMany: vi.fn(), createMany: vi.fn() },
    jobIssue: { findUnique: vi.fn().mockResolvedValue(null) },
    $transaction: vi.fn().mockResolvedValue([]),
  };
  const notify = vi.fn();
  const createOnCompletion = vi.fn().mockResolvedValue({ balanceDueEurCents: 12600, autoChargeAt: null, paidEurCents: 2400, releaseDueAt: new Date("2026-10-21T09:00:00.000Z") });
  const refundOnCancel = vi.fn().mockResolvedValue(refunded);
  const service = new BookingsService(
    prisma as never,
    { notify } as never,
    { recordJobCompleted: vi.fn(), recordAppointmentOutcome: vi.fn(), recordCancellation: vi.fn(), touchActivity: vi.fn() } as never,
    { log: vi.fn() } as never,
    { createOnCompletion, confirmDirect: vi.fn(), refundOnCancel } as never,
    { afterJobAccepted: vi.fn() } as never,
    {} as never,
  );
  return { service, notify, createOnCompletion };
}

const declarationVersion = completionDeclaration("PRIVATE_INDIVIDUAL").version;

describe("saldo che non parte da solo: il motivo arriva all'email", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-04T13:00:00.000Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("prezzo finale sopra il massimo del preventivo: aboveQuote", async () => {
    const { service, notify, createOnCompletion } = buildService();
    await service.completeWithFinalAmount("pro-user-1", "bk-1", { items: [{ name: "Sostituzione sifone", priceEurCents: 15000 }], photoUrls: [], declarationVersion, changeReason: "Il tubo era da cambiare tutto" });
    expect(createOnCompletion).toHaveBeenCalledWith(expect.objectContaining({ autoChargeBalance: false }));
    expect(notify).toHaveBeenCalledWith("client-1", "JOB_BALANCE_DUE", expect.objectContaining({ amountEurCents: 12600, aboveQuote: true }));
    // Il conto dell'email (scelta 60 di Luca del 20/12/2026): preventivo accettato, prezzo finale, già pagato.
    expect(notify).toHaveBeenCalledWith("client-1", "JOB_BALANCE_DUE", expect.objectContaining({ finalAmountEurCents: 15000, paidEurCents: 2400, quoteMinEurCents: 8000, quoteMaxEurCents: 12000 }));
    // 76 (Luca, 22/12/2026): il giorno dello sblocco, così l'email dice entro quando decidere.
    expect(notify).toHaveBeenCalledWith("client-1", "JOB_BALANCE_DUE", expect.objectContaining({ releaseDueAt: "2026-10-21T09:00:00.000Z" }));
  });

  it("voce nuova dentro il massimo: newItems", async () => {
    const { service, notify } = buildService();
    await service.completeWithFinalAmount("pro-user-1", "bk-1", {
      items: [
        { name: "Sostituzione sifone", priceEurCents: 8000 },
        { name: "Guarnizione", priceEurCents: 1000 },
      ],
      photoUrls: [],
      declarationVersion,
      changeReason: "Serviva anche la guarnizione",
    });
    const payload = notify.mock.calls.find((call) => call[1] === "JOB_BALANCE_DUE")![2] as Record<string, unknown>;
    expect(payload.newItems).toBe(true);
    expect(payload.aboveQuote).toBeUndefined();
  });
});

describe("lavoro annullato dal professionista: l'email sa quanto torna al cliente", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-03T10:00:00.000Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("con l'acconto pagato online passa la cifra", async () => {
    const { service, notify } = buildService(2400);
    await service.cancelByProfessional("pro-user-1", "bk-1", {});
    expect(notify).toHaveBeenCalledWith("client-1", "BOOKING_CANCELED_BY_PROFESSIONAL", expect.objectContaining({ onlineRefundEurCents: 2400 }));
  });

  it("senza nulla pagato online non la passa", async () => {
    const { service, notify } = buildService(0);
    await service.cancelByProfessional("pro-user-1", "bk-1", {});
    const payload = notify.mock.calls.find((call) => call[1] === "BOOKING_CANCELED_BY_PROFESSIONAL")![2] as Record<string, unknown>;
    expect("onlineRefundEurCents" in payload).toBe(false);
  });

  // Scelta 69 di Luca del 21/12/2026: l'email ha il pulsante che apre la chat con quel professionista.
  it("passa la richiesta e il professionista, per il pulsante \"Scrivi in chat\"", async () => {
    const { service, notify } = buildService(0);
    await service.cancelByProfessional("pro-user-1", "bk-1", {});
    expect(notify).toHaveBeenCalledWith("client-1", "BOOKING_CANCELED_BY_PROFESSIONAL", expect.objectContaining({ guidedRequestId: "gr-1", chatProfessionalProfileId: "pro-1" }));
  });
});
