import { describe, expect, it, vi } from "vitest";
import { OnlineMoneyService } from "./online-money.service";

/**
 * Pagamento a tappe (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md):
 * la tappa confermata si addebita sulla carta dell'acconto, una volta sola,
 * entra nei soldi del lavoro come l'acconto e conta nei rimborsi. Stripe è
 * finto e controllato: un errore qui vuol dire addebiti doppi o soldi persi.
 */
function buildService() {
  const prisma = {
    jobPaymentStage: { findUnique: vi.fn(), findMany: vi.fn().mockResolvedValue([]), updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    jobPayment: { findUnique: vi.fn(), findUniqueOrThrow: vi.fn(), update: vi.fn().mockResolvedValue({}), updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    booking: { findFirst: vi.fn().mockResolvedValue({ professionalProfileId: "pro-1" }) },
    platformFeeEntry: { upsert: vi.fn() },
    professionalProfile: { findUnique: vi.fn().mockResolvedValue({ userId: "pro-user-1" }) },
    quote: { findUnique: vi.fn().mockResolvedValue({ guidedRequestId: "gr-1" }) },
  };
  const audit = { record: vi.fn() };
  const notifications = { notify: vi.fn() };
  const stripe = {
    paymentIntents: {
      create: vi.fn(),
      retrieve: vi.fn().mockResolvedValue({ transfer_data: { destination: "acct_1" }, latest_charge: { id: "ch_1", application_fee_amount: 2700, balance_transaction: { fee: 0 } } }),
    },
    refunds: { create: vi.fn().mockResolvedValue({ status: "succeeded", amount: 0 }) },
    checkout: { sessions: { create: vi.fn().mockResolvedValue({ url: "https://checkout.stripe.test/s" }) } },
  };
  const service = new OnlineMoneyService(prisma as never, audit as never, notifications as never);
  (service as unknown as { stripe: unknown }).stripe = stripe;
  return { service, prisma, stripe, notifications };
}

function stage(overrides: Record<string, unknown> = {}) {
  return {
    id: "st-1",
    jobPaymentId: "jp-1",
    number: 1,
    percent: 40,
    amountEurCents: 40000,
    status: "DONE",
    stripePaymentIntentId: null,
    jobPayment: {
      id: "jp-1",
      bookingId: "bk-1",
      clientStripeCustomerId: "cus_1",
      savedPaymentMethodId: "pm_1",
      stripeDestinationAccountId: "acct_1",
      stripeDirectCharge: false,
      balanceDirect: false,
      booking: { id: "bk-1", clientId: "client-1", professionalProfileId: "pro-1", quoteId: "q-1", professionalProfile: { businessName: "Rossi Edilizia" }, quote: { guidedRequestId: "gr-1" } },
    },
    ...overrides,
  };
}

describe("pagamento a tappe", () => {
  it("addebita la tappa sulla carta dell'acconto, una volta sola, e la registra come l'acconto", async () => {
    const { service, prisma, stripe, notifications } = buildService();
    prisma.jobPaymentStage.findUnique.mockResolvedValue(stage());
    stripe.paymentIntents.create.mockResolvedValue({ id: "pi_stage", status: "succeeded", amount: 40000 });

    await expect(service.chargeStage("st-1")).resolves.toBe(true);

    expect(stripe.paymentIntents.create).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 40000,
        customer: "cus_1",
        payment_method: "pm_1",
        off_session: true,
        confirm: true,
        metadata: expect.objectContaining({ part: "stage", stageId: "st-1", auto: "true" }),
      }),
      expect.objectContaining({ idempotencyKey: "job-stage-st-1" }),
    );
    expect(prisma.jobPaymentStage.updateMany).toHaveBeenCalledWith({
      where: { id: "st-1", stripePaymentIntentId: null, status: { in: ["DONE", "AWAITING_PAYMENT"] } },
      data: expect.objectContaining({ status: "PAID", stripePaymentIntentId: "pi_stage" }),
    });
    expect(prisma.jobPayment.update).toHaveBeenCalledWith({
      where: { id: "jp-1" },
      data: expect.objectContaining({ paidEurCents: { increment: 40000 }, applicationFeeEurCents: { increment: 2700 } }),
    });
    expect(prisma.platformFeeEntry.upsert).toHaveBeenCalledWith(expect.objectContaining({ create: expect.objectContaining({ description: "Tappa 1 online", kind: "HOLD", grossEurCents: 2700 }) }));
    expect(notifications.notify).toHaveBeenCalledWith("pro-user-1", "JOB_STAGE_PAID", expect.objectContaining({ stageNumber: 1, amountEurCents: 40000 }));
    expect(notifications.notify).toHaveBeenCalledWith("client-1", "JOB_STAGE_CHARGED", expect.objectContaining({ stageNumber: 1, audience: "CLIENT" }));
  });

  it("se la banca rifiuta, la tappa aspetta il link e il cliente lo sa", async () => {
    const { service, prisma, stripe, notifications } = buildService();
    prisma.jobPaymentStage.findUnique.mockResolvedValue(stage());
    stripe.paymentIntents.create.mockRejectedValue(new Error("Your card was declined."));

    await expect(service.chargeStage("st-1")).resolves.toBe(false);

    expect(prisma.jobPaymentStage.updateMany).toHaveBeenCalledWith({ where: { id: "st-1", status: "DONE" }, data: { status: "AWAITING_PAYMENT", autoConfirmAt: null } });
    expect(notifications.notify).toHaveBeenCalledWith("client-1", "JOB_STAGE_PAYMENT_DUE", expect.objectContaining({ stageId: "st-1", amountEurCents: 40000 }));
    expect(prisma.jobPayment.update).not.toHaveBeenCalled();
  });

  it("una tappa già pagata o chiusa non si addebita di nuovo", async () => {
    const { service, prisma, stripe } = buildService();
    prisma.jobPaymentStage.findUnique.mockResolvedValue(stage({ status: "PAID", stripePaymentIntentId: "pi_old" }));
    await expect(service.chargeStage("st-1")).resolves.toBe(false);
    prisma.jobPaymentStage.findUnique.mockResolvedValue(stage({ status: "CANCELED" }));
    await expect(service.chargeStage("st-1")).resolves.toBe(false);
    expect(stripe.paymentIntents.create).not.toHaveBeenCalled();
  });

  it("un secondo pagamento della stessa tappa torna subito al cliente", async () => {
    const { service, prisma } = buildService();
    prisma.jobPaymentStage.findUnique.mockResolvedValue(stage({ status: "CANCELED" }));
    prisma.jobPaymentStage.updateMany.mockResolvedValue({ count: 0 });
    const refund = vi.spyOn(service as unknown as { refundDuplicatePayment: () => Promise<void> }, "refundDuplicatePayment").mockResolvedValue();

    await expect(service.recordStagePayment("st-1", "pi_late", 40000, { stripeAccount: null })).resolves.toBe(false);
    expect(refund).toHaveBeenCalledWith("jp-1", "pi_late", 40000, null);
    expect(prisma.jobPayment.update).not.toHaveBeenCalled();
  });

  it("la tappa pagata con il link non diventa mai un acconto", async () => {
    const { service } = buildService();
    const recordStage = vi.spyOn(service, "recordStagePayment").mockResolvedValue(true);
    const recordCheckout = vi.spyOn(service, "recordCheckoutPayment").mockResolvedValue();

    await service.handleCheckoutCompleted({ payment_intent: "pi_link", amount_total: 40000, metadata: { part: "stage", stageId: "st-1", jobPaymentId: "jp-1" } } as never);

    expect(recordStage).toHaveBeenCalledWith("st-1", "pi_link", 40000, { stripeAccount: null });
    expect(recordCheckout).not.toHaveBeenCalled();
  });

  it("anche il webhook della carta salvata va sulla tappa, non sul saldo", async () => {
    const { service } = buildService();
    const recordStage = vi.spyOn(service, "recordStagePayment").mockResolvedValue(true);
    await service.handleAutoBalanceSucceeded({ id: "pi_stage", amount: 40000, metadata: { kind: "job_payment", auto: "true", part: "stage", stageId: "st-1", jobPaymentId: "jp-1" } } as never);
    expect(recordStage).toHaveBeenCalledWith("st-1", "pi_stage", 40000, { stripeAccount: null });
  });

  it("i rimborsi partono dal saldo, poi dalle tappe, poi dall'acconto", async () => {
    const { service, prisma, stripe } = buildService();
    prisma.jobPayment.findUniqueOrThrow.mockResolvedValue({ id: "jp-1", stripePaymentIntentId: "pi_dep", balancePaymentIntentId: "pi_bal", stripeDestinationAccountId: "acct_1", stripeDirectCharge: true });
    prisma.jobPayment.update.mockResolvedValue({ id: "jp-1", paidEurCents: 0, refundedEurCents: 0, applicationFeeEurCents: 0 });
    prisma.jobPaymentStage.findMany.mockResolvedValue([{ stripePaymentIntentId: "pi_st2" }, { stripePaymentIntentId: "pi_st1" }]);
    const seen: string[] = [];
    stripe.paymentIntents.retrieve.mockImplementation(async (id: string) => {
      seen.push(id);
      return { id, latest_charge: { amount: 1000, amount_refunded: 0 } };
    });
    stripe.refunds.create.mockResolvedValue({ status: "succeeded", amount: 1000 });
    vi.spyOn(service as unknown as { notifyRefundSent: () => Promise<void> }, "notifyRefundSent").mockResolvedValue();

    await (service as unknown as { refundAcrossPayments: (id: string, amount: number, reason: string, opts: { beforeRelease: boolean }) => Promise<void> }).refundAcrossPayments("jp-1", 4000, "prova", {
      beforeRelease: false,
    });
    expect(seen).toEqual(["pi_bal", "pi_st2", "pi_st1", "pi_dep"]);
  });

  it("dopo 48 ore la tappa si addebita, ma non con un problema segnalato aperto", async () => {
    const { service, prisma } = buildService();
    prisma.jobPaymentStage.findMany.mockResolvedValue([
      { id: "st-1", jobPayment: { booking: { issue: null } } },
      { id: "st-2", jobPayment: { booking: { issue: { status: "OPEN" } } } },
    ]);
    const charge = vi.spyOn(service, "chargeStage").mockResolvedValue(true);

    await expect(service.runStageAutoConfirm(new Date("2026-12-12T10:00:00Z"))).resolves.toBe(1);
    expect(charge).toHaveBeenCalledTimes(1);
    expect(charge).toHaveBeenCalledWith("st-1");
  });
});
