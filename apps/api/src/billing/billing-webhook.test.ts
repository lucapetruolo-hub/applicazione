import { describe, expect, it, vi } from "vitest";
import { BadRequestException, ConflictException } from "@nestjs/common";
import Stripe from "stripe";
import { BillingService } from "./billing.service";

/**
 * Webhook Stripe (docs/CHANGELOG.md §170): Stripe ripete un evento quando
 * non riceve risposta in tempo. Ogni evento deve produrre i suoi effetti
 * una volta sola, e un evento fallito deve poter essere rifatto.
 */
function buildService() {
  const prisma = {
    stripeWebhookEvent: { create: vi.fn(), findUnique: vi.fn(), update: vi.fn(), delete: vi.fn().mockResolvedValue({}) },
    payment: { create: vi.fn() },
    visibilityBoost: { create: vi.fn(), findFirst: vi.fn().mockResolvedValue(null) },
  };
  const jobPaymentsService = { handleManoviaCheckoutCompleted: vi.fn(), handleStripeDispute: vi.fn().mockResolvedValue(true), notifyFinanceAdmins: vi.fn(), retryPayoutsForAccount: vi.fn(), handlePayoutEvent: vi.fn() };
  const professionalFiscalService = { refreshStripeConnectStatus: vi.fn() };
  const invoicesService = { issueForBoostCheckout: vi.fn(), issueForStripeInvoice: vi.fn() };
  const service = new BillingService(prisma as never, jobPaymentsService as never, {} as never, professionalFiscalService as never, {} as never, invoicesService as never);
  const boostEvent = {
    id: "evt_1",
    type: "checkout.session.completed",
    data: { object: { metadata: { kind: "boost", boostType: "BOOST_LOCALE", professionalProfileId: "pro-1" }, amount_total: 1990, payment_intent: "pi_1" } },
  };
  const stripe = { webhooks: { constructEvent: vi.fn().mockReturnValue(boostEvent) } };
  (service as unknown as { stripe: unknown }).stripe = stripe;
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_test";
  delete process.env.STRIPE_CONNECT_WEBHOOK_SECRET;
  return { service, prisma, jobPaymentsService, professionalFiscalService, invoicesService, stripe };
}

const duplicateKey = Object.assign(new Error("Unique constraint failed"), { code: "P2002" });

describe("BillingService.handleWebhookEvent", () => {
  it("applica un evento nuovo e lo segna come elaborato", async () => {
    const { service, prisma } = buildService();

    await expect(service.handleWebhookEvent(Buffer.from("{}"), "sig")).resolves.toEqual({ received: true });

    expect(prisma.stripeWebhookEvent.create).toHaveBeenCalledWith({ data: { id: "evt_1", type: "checkout.session.completed" } });
    expect(prisma.visibilityBoost.create).toHaveBeenCalledTimes(1);
    expect(prisma.payment.create).toHaveBeenCalledTimes(1);
    expect(prisma.stripeWebhookEvent.update).toHaveBeenCalledWith({ where: { id: "evt_1" }, data: { processedAt: expect.any(Date) } });
  });

  it("non rifà nulla su un evento già elaborato", async () => {
    const { service, prisma } = buildService();
    prisma.stripeWebhookEvent.create.mockRejectedValue(duplicateKey);
    prisma.stripeWebhookEvent.findUnique.mockResolvedValue({ id: "evt_1", processedAt: new Date() });

    await expect(service.handleWebhookEvent(Buffer.from("{}"), "sig")).resolves.toEqual({ received: true, duplicate: true });

    expect(prisma.payment.create).not.toHaveBeenCalled();
    expect(prisma.visibilityBoost.create).not.toHaveBeenCalled();
  });

  it("chiede a Stripe di riprovare se lo stesso evento è ancora in lavorazione", async () => {
    const { service, prisma } = buildService();
    prisma.stripeWebhookEvent.create.mockRejectedValue(duplicateKey);
    prisma.stripeWebhookEvent.findUnique.mockResolvedValue({ id: "evt_1", processedAt: null });

    await expect(service.handleWebhookEvent(Buffer.from("{}"), "sig")).rejects.toThrow(ConflictException);
    expect(prisma.payment.create).not.toHaveBeenCalled();
  });

  it("se l'elaborazione fallisce, libera l'evento per il nuovo tentativo di Stripe", async () => {
    const { service, prisma } = buildService();
    prisma.payment.create.mockRejectedValue(new Error("database non raggiungibile"));

    await expect(service.handleWebhookEvent(Buffer.from("{}"), "sig")).rejects.toThrow("database non raggiungibile");

    expect(prisma.stripeWebhookEvent.delete).toHaveBeenCalledWith({ where: { id: "evt_1" } });
    expect(prisma.stripeWebhookEvent.update).not.toHaveBeenCalled();
  });

  it("passa i pagamenti dei lavori al servizio dei pagamenti online", async () => {
    const { service, stripe, jobPaymentsService } = buildService();
    const session = { metadata: { kind: "job_payment", jobPaymentId: "jp-1", part: "deposit" }, payment_intent: "pi_2", amount_total: 8000 };
    stripe.webhooks.constructEvent.mockReturnValue({ id: "evt_2", type: "checkout.session.completed", data: { object: session } });

    await service.handleWebhookEvent(Buffer.from("{}"), "sig");

    expect(jobPaymentsService.handleManoviaCheckoutCompleted).toHaveBeenCalledWith(session);
  });

  it("con un pagamento lento ancora in arrivo non attiva nulla, lo fa all'arrivo dei soldi", async () => {
    const { service, prisma, stripe } = buildService();
    const session = { metadata: { kind: "boost", boostType: "BOOST_LOCALE", professionalProfileId: "pro-1" }, amount_total: 1990, payment_intent: "pi_1" };
    stripe.webhooks.constructEvent.mockReturnValueOnce({ id: "evt_3", type: "checkout.session.completed", data: { object: { ...session, payment_status: "unpaid" } } });

    await service.handleWebhookEvent(Buffer.from("{}"), "sig");
    expect(prisma.visibilityBoost.create).not.toHaveBeenCalled();

    stripe.webhooks.constructEvent.mockReturnValueOnce({ id: "evt_4", type: "checkout.session.async_payment_succeeded", data: { object: { ...session, payment_status: "paid" } } });
    await service.handleWebhookEvent(Buffer.from("{}"), "sig");
    expect(prisma.visibilityBoost.create).toHaveBeenCalledTimes(1);
  });

  it("accetta anche gli eventi dell'endpoint Connect, firmati con la seconda chiave", async () => {
    const { service, stripe, professionalFiscalService } = buildService();
    process.env.STRIPE_CONNECT_WEBHOOK_SECRET = "whsec_connect";
    const accountEvent = { id: "evt_5", type: "account.updated", data: { object: { id: "acct_1" } } };
    stripe.webhooks.constructEvent.mockImplementation((_body: unknown, _sig: unknown, secret: string) => {
      if (secret !== "whsec_connect") throw new Stripe.errors.StripeSignatureVerificationError("header", "payload", { message: "firma" });
      return accountEvent;
    });

    await expect(service.handleWebhookEvent(Buffer.from("{}"), "sig")).resolves.toEqual({ received: true });
    expect(professionalFiscalService.refreshStripeConnectStatus).toHaveBeenCalledWith("acct_1");
  });

  it("passa ai pagamenti dei lavori l'esito di un bonifico dal conto del professionista", async () => {
    const { service, stripe, jobPaymentsService } = buildService();
    const payout = { id: "po_1", status: "failed", amount: 5000, metadata: { jobPaymentId: "jp-1" } };
    stripe.webhooks.constructEvent.mockReturnValue({ id: "evt_7", type: "payout.failed", account: "acct_1", data: { object: payout } });

    await service.handleWebhookEvent(Buffer.from("{}"), "sig");
    expect(jobPaymentsService.handlePayoutEvent).toHaveBeenCalledWith(payout);
  });

  it("quando i soldi del professionista diventano disponibili fa partire subito i bonifici in attesa", async () => {
    const { service, stripe, jobPaymentsService } = buildService();
    stripe.webhooks.constructEvent.mockReturnValue({ id: "evt_8", type: "balance.available", account: "acct_1", data: { object: {} } });

    await service.handleWebhookEvent(Buffer.from("{}"), "sig");
    expect(jobPaymentsService.retryPayoutsForAccount).toHaveBeenCalledWith("acct_1", { skipFailed: true });
  });

  it("quando il professionista cambia il conto bancario su Stripe rilegge il conto e riprova i bonifici", async () => {
    const { service, stripe, professionalFiscalService, jobPaymentsService } = buildService();
    stripe.webhooks.constructEvent.mockReturnValue({ id: "evt_9", type: "account.external_account.updated", account: "acct_1", data: { object: { id: "ba_1" } } });

    await service.handleWebhookEvent(Buffer.from("{}"), "sig");
    expect(professionalFiscalService.refreshStripeConnectStatus).toHaveBeenCalledWith("acct_1");
    expect(jobPaymentsService.retryPayoutsForAccount).toHaveBeenCalledWith("acct_1");
  });

  it("risponde 400 se la firma non corrisponde a nessuna chiave", async () => {
    const { service, stripe } = buildService();
    stripe.webhooks.constructEvent.mockImplementation(() => {
      throw new Stripe.errors.StripeSignatureVerificationError("header", "payload", { message: "firma" });
    });

    await expect(service.handleWebhookEvent(Buffer.from("{}"), "sig")).rejects.toThrow(BadRequestException);
  });

  it("passa le contestazioni in banca ai pagamenti dei lavori, e avvisa il team se non è un lavoro", async () => {
    const { service, stripe, jobPaymentsService } = buildService();
    const dispute = { id: "dp_1", payment_intent: "pi_9", amount: 1990, status: "needs_response" };
    jobPaymentsService.handleStripeDispute.mockResolvedValue(false);
    stripe.webhooks.constructEvent.mockReturnValue({ id: "evt_6", type: "charge.dispute.created", data: { object: dispute } });

    await service.handleWebhookEvent(Buffer.from("{}"), "sig");

    expect(jobPaymentsService.handleStripeDispute).toHaveBeenCalledWith(dispute);
    expect(jobPaymentsService.notifyFinanceAdmins).toHaveBeenCalledWith("ADMIN_STRIPE_DISPUTE", expect.objectContaining({ amountEurCents: 1990 }));
  });

  it("contestazione sul conto di un professionista arrivata prima del pagamento: Stripe la rimanda", async () => {
    // Prova dal vivo del 28/10/2026 (docs/changelog/2026-10-28-stripe-prova.md):
    // con la carta di prova la contestazione arriva 2 secondi prima della conferma del pagamento.
    const { service, stripe, prisma, jobPaymentsService } = buildService();
    process.env.STRIPE_CONNECT_WEBHOOK_SECRET = "whsec_connect";
    const dispute = { id: "dp_2", payment_intent: "pi_10", amount: 5000, status: "needs_response" };
    jobPaymentsService.handleStripeDispute.mockResolvedValue(false);
    stripe.webhooks.constructEvent.mockReturnValue({ id: "evt_7", type: "charge.dispute.created", account: "acct_pro", data: { object: dispute } });

    await expect(service.handleWebhookEvent(Buffer.from("{}"), "sig")).rejects.toThrow(/riprovare più tardi/);

    expect(jobPaymentsService.notifyFinanceAdmins).not.toHaveBeenCalled();
    expect(prisma.stripeWebhookEvent.update).not.toHaveBeenCalled();
  });
});

describe("pacchetto di visibilità comprato con lo stesso ancora attivo (docs/changelog/2026-12-11-acconto-una-pagina-sola.md)", () => {
  it("parte quando finisce l'altro: gli stessi giorni non si pagano due volte", async () => {
    const { service, prisma } = buildService();
    const end = new Date("2027-01-20T10:00:00Z");
    prisma.visibilityBoost.findFirst.mockResolvedValue({ endsAt: end });

    const period = await service.nextBoostPeriod("pro-1", "BOOST_LOCALE", new Date("2027-01-01T10:00:00Z"));

    expect(period.startsAt).toEqual(end);
    expect(period.endsAt.getTime() - end.getTime()).toBe(30 * 24 * 60 * 60 * 1000);
  });

  it("senza un pacchetto uguale attivo parte da oggi", async () => {
    const { service } = buildService();
    const now = new Date("2027-01-01T10:00:00Z");
    const period = await service.nextBoostPeriod("pro-1", "BOOST_LOCALE", now);
    expect(period.startsAt).toEqual(now);
  });
});
