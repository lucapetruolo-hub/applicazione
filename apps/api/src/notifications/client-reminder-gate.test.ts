import { describe, expect, it, vi } from "vitest";
import type { ClientToDo } from "@professionisti/shared";
import { NotificationsService } from "./notifications.service";

// Promemoria al cliente decisi dallo stesso calcolo di "Tocca a te" (docs/changelog/2026-12-02-email-e-tocca-a-te.md).
function build(todos: () => Promise<ClientToDo[]>) {
  const prisma = {
    guidedRequestUserState: { findFirst: vi.fn().mockResolvedValue(null), updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
    notification: { create: vi.fn().mockResolvedValue({ id: "n-1", type: "REVIEW_REMINDER", payload: {}, createdAt: new Date() }) },
    user: { findUnique: vi.fn().mockResolvedValue({ email: "cliente@example.com", name: "Anna", deletedAt: null, notificationPrefs: null }) },
    booking: { findUnique: vi.fn().mockResolvedValue(null), findFirst: vi.fn().mockResolvedValue(null) },
    guidedRequest: { findUnique: vi.fn().mockResolvedValue(null) },
  };
  const email = { send: vi.fn().mockResolvedValue(true) };
  const service = new NotificationsService(prisma as never, { publish: vi.fn() } as never, email as never);
  const check = vi.fn(todos);
  service.useClientToDos(check);
  return { service, prisma, email, check };
}

const todo = (kind: ClientToDo["kind"], bookingId = "b-1") => ({ kind, bookingId }) as ClientToDo;

describe("promemoria al cliente e Tocca a te", () => {
  it("email del saldo rimandata: non parte se il saldo non è più da pagare", async () => {
    const { service, email } = build(async () => []);
    await service.sendHeldEmails("c-1", [{ id: "n-1", userId: "c-1", type: "JOB_BALANCE_DUE", payload: { bookingId: "b-1", guidedRequestId: "gr-1", audience: "CLIENT", amountEurCents: 5000 }, createdAt: new Date(), readAt: null }]);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(email.send).not.toHaveBeenCalled();
  });

  it("email del saldo subito: parte senza guardare il riquadro", async () => {
    const { service, check, prisma } = build(async () => []);
    await service.notify("c-1", "JOB_BALANCE_DUE", { bookingId: "b-1", guidedRequestId: "gr-1", audience: "CLIENT", amountEurCents: 5000 });
    expect(check).not.toHaveBeenCalled();
    expect(prisma.notification.create).toHaveBeenCalledTimes(1);
  });

  it("niente promemoria della recensione se il riquadro non la chiede più", async () => {
    const { service, prisma, check } = build(async () => []);
    await service.notify("c-1", "REVIEW_REMINDER", { bookingId: "b-1", guidedRequestId: "gr-1" });
    expect(check).toHaveBeenCalledWith("c-1", "b-1", expect.any(Date));
    expect(prisma.notification.create).not.toHaveBeenCalled();
  });

  it("parte se la stessa voce c'è ancora, anche dietro una più urgente", async () => {
    const { service, prisma } = build(async () => [todo("BALANCE"), todo("CONFIRM_DONE")]);
    await service.notify("c-1", "JOB_CONFIRM_REMINDER", { bookingId: "b-1", guidedRequestId: "gr-1" });
    expect(prisma.notification.create).toHaveBeenCalledTimes(1);
  });

  it("se il controllo non riesce il promemoria parte lo stesso", async () => {
    const { service, prisma } = build(async () => {
      throw new Error("database giù");
    });
    await service.notify("c-1", "REVIEW_REMINDER", { bookingId: "b-1", guidedRequestId: "gr-1" });
    expect(prisma.notification.create).toHaveBeenCalledTimes(1);
  });

  it("gli avvisi che non sono promemoria non guardano il riquadro", async () => {
    const { service, check } = build(async () => []);
    await service.notify("c-1", "JOB_EARLY_DONE_ASKED", { bookingId: "b-1", guidedRequestId: "gr-1" });
    expect(check).not.toHaveBeenCalled();
  });

  it("l'email rimandata alla sera non parte se nel frattempo la cosa è fatta", async () => {
    const { service, email } = build(async () => []);
    await service.sendHeldEmails("c-1", [{ id: "n-1", userId: "c-1", type: "REVIEW_REMINDER", payload: { bookingId: "b-1", guidedRequestId: "gr-1" }, createdAt: new Date(), readAt: null }]);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(email.send).not.toHaveBeenCalled();
  });

  it("l'email rimandata parte se la voce c'è ancora, con lo stesso pulsante del riquadro", async () => {
    const { service, email } = build(async () => [todo("REVIEW")]);
    await service.sendHeldEmails("c-1", [{ id: "n-1", userId: "c-1", type: "REVIEW_REMINDER", payload: { bookingId: "b-1", guidedRequestId: "gr-1" }, createdAt: new Date(), readAt: null }]);
    await vi.waitFor(() => expect(email.send).toHaveBeenCalledTimes(1));
    expect(email.send).toHaveBeenCalledWith(expect.objectContaining({ html: expect.stringContaining("le-mie-richieste?open=gr-1&amp;da=email&amp;voce=REVIEW&amp;recensione=b-1") }));
  });
});
