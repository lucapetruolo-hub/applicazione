import { afterEach, describe, expect, it, vi } from "vitest";
import { BillingService } from "./billing.service";

/**
 * Mesi gratis con la carta e passaggi di livello
 * (docs/changelog/2026-10-29-offerta-mesi-gratis.md): solo mensile, prima
 * del lancio (anche senza LAUNCH_DATE) nessun addebito, Plus e Pro nei mesi
 * gratis al prezzo meno il mese Base.
 */
const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-12-10T10:00:00Z");

function buildService(subscription: Record<string, unknown>) {
  const profile = { id: "pro-1", businessName: "Idraulica Rossi", stripeCustomerId: "cus_1", user: { email: "pro@example.com" } };
  const prisma = {
    professionalProfile: { findUnique: vi.fn().mockResolvedValue(profile) },
    professionalFiscalProfile: { findUnique: vi.fn().mockResolvedValue(null) },
    subscription: { findUnique: vi.fn().mockResolvedValue(subscription) },
    visibilityBoost: { findFirst: vi.fn().mockResolvedValue(null) },
    // Blocco finto (docs/changelog/2026-12-11-acconto-una-pagina-sola.md): una transazione alla volta, come pg_advisory_xact_lock.
    $transaction: vi.fn(),
  };
  let queue: Promise<unknown> = Promise.resolve();
  prisma.$transaction.mockImplementation((fn: (tx: unknown) => Promise<unknown>) => {
    const run = queue.then(() => fn({ $executeRaw: vi.fn() }));
    queue = run.catch(() => undefined);
    return run;
  });
  const stripe = {
    checkout: { sessions: { create: vi.fn().mockResolvedValue({ url: "https://checkout.stripe.com/s" }), list: vi.fn().mockResolvedValue({ data: [] }), expire: vi.fn().mockResolvedValue({}) } },
    subscriptions: { retrieve: vi.fn() },
    coupons: { retrieve: vi.fn().mockResolvedValue({ id: "mese-base-gratis-1900" }), create: vi.fn() },
  };
  const service = new BillingService(prisma as never, {} as never, {} as never, {} as never, {} as never, {} as never);
  (service as unknown as { stripe: unknown }).stripe = stripe;
  return { service, stripe, prisma };
}

const trialing = (trialEndsAt: Date) => ({ status: "TRIALING", plan: "FREE", stripeSubscriptionId: null, trialEndsAt, freeMonthsGranted: 3, freeMonthsWaiting: 0 });

afterEach(() => {
  vi.useRealTimers();
  delete process.env.LAUNCH_DATE;
  delete process.env.STRIPE_PRICE_BASE;
  delete process.env.STRIPE_PRICE_PLUS;
  delete process.env.STRIPE_TAX_RATE_IVA;
});

function setup() {
  process.env.STRIPE_PRICE_BASE = "price_base_m";
  process.env.STRIPE_PRICE_PLUS = "price_plus_m";
  process.env.STRIPE_TAX_RATE_IVA = "txr_1";
}

describe("BillingService.createSubscriptionCheckout e mesi gratis", () => {
  it("senza LAUNCH_DATE nessun addebito: niente Plus e niente carta finché la data non è fissata", async () => {
    vi.useFakeTimers({ now: new Date("2026-10-29T10:00:00Z"), toFake: ["Date"] });
    setup();
    const { service, stripe } = buildService(trialing(new Date("2027-01-27T10:00:00Z")));

    await expect(service.createSubscriptionCheckout("user-1", "PLUS")).rejects.toThrow("dal giorno del lancio");
    await expect(service.createSubscriptionCheckout("user-1", "BASE")).rejects.toThrow("data del lancio");
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it("prima del lancio la carta per Base: il primo canone dopo i 3 mesi dal lancio, mensile", async () => {
    vi.useFakeTimers({ now: new Date("2026-10-29T10:00:00Z"), toFake: ["Date"] });
    process.env.LAUNCH_DATE = "2026-11-02";
    setup();
    const { service, stripe } = buildService(trialing(new Date("2027-01-30T23:00:00Z")));

    await service.createSubscriptionCheckout("user-1", "BASE");

    const params = stripe.checkout.sessions.create.mock.calls[0]![0];
    expect(params.line_items).toEqual([{ price: "price_base_m", quantity: 1 }]);
    expect(params.discounts).toBeUndefined();
    expect(params.subscription_data.trial_end).toBe(Math.floor(new Date("2027-01-30T23:00:00Z").getTime() / 1000));
    expect(params.metadata.interval).toBe("MONTH");
  });

  it("dopo il lancio, Plus nei mesi gratis senza carta: subito, meno il mese Base", async () => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    process.env.LAUNCH_DATE = "2026-11-02";
    setup();
    const { service, stripe } = buildService(trialing(new Date(NOW.getTime() + 50 * DAY)));

    await service.createSubscriptionCheckout("user-1", "PLUS");

    const params = stripe.checkout.sessions.create.mock.calls[0]![0];
    expect(params.line_items).toEqual([{ price: "price_plus_m", quantity: 1 }]);
    expect(params.discounts).toEqual([{ coupon: "mese-base-gratis-1900" }]);
    expect(params.subscription_data.trial_end).toBeUndefined();
  });

  it("abbonamento concluso con 2 mesi in attesa: Base riparte con 2 mesi gratis da oggi", async () => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    process.env.LAUNCH_DATE = "2026-11-02";
    setup();
    const { service, stripe } = buildService({ status: "CANCELED", plan: "PLUS", stripeSubscriptionId: "sub_old", trialEndsAt: new Date("2026-11-20T10:00:00Z"), freeMonthsGranted: 3, freeMonthsWaiting: 2 });

    await service.createSubscriptionCheckout("user-1", "BASE");

    const params = stripe.checkout.sessions.create.mock.calls[0]![0];
    expect(params.subscription_data.trial_end).toBe(Math.floor((NOW.getTime() + 60 * DAY) / 1000));
    expect(params.discounts).toBeUndefined();
  });

  it("solo carta, qualunque metodo sia acceso nella Dashboard di Stripe (E3-07)", async () => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    process.env.LAUNCH_DATE = "2026-11-02";
    setup();
    const { service, stripe } = buildService(trialing(new Date(NOW.getTime() + 50 * DAY)));

    await service.createSubscriptionCheckout("user-1", "BASE");

    expect(stripe.checkout.sessions.create.mock.calls[0]![0].allowed_payment_method_types).toEqual(["card"]);
  });

  it("ultimo giorno dei mesi gratis: la prova dura 48 ore invece di far pagare subito (E3-08)", async () => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    process.env.LAUNCH_DATE = "2026-11-02";
    setup();
    const { service, stripe } = buildService(trialing(new Date(NOW.getTime() + 20 * 60 * 60 * 1000)));

    await service.createSubscriptionCheckout("user-1", "BASE");

    const params = stripe.checkout.sessions.create.mock.calls[0]![0];
    expect(params.subscription_data.trial_end).toBe(Math.floor((NOW.getTime() + 48 * 60 * 60 * 1000 + 5 * 60 * 1000) / 1000));
    expect(params.custom_text.submit.message).toContain("Oggi non paghi nulla");
  });

  it("da una seconda scheda riapre la pagina già aperta per lo stesso livello (E3-01)", async () => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    process.env.LAUNCH_DATE = "2026-11-02";
    setup();
    const { service, stripe } = buildService(trialing(new Date(NOW.getTime() + 50 * DAY)));
    stripe.checkout.sessions.list.mockResolvedValue({
      data: [
        { id: "cs_plus", mode: "subscription", status: "open", url: "https://checkout.stripe.com/plus", metadata: { kind: "subscription", plan: "PLUS" } },
        { id: "cs_base", mode: "subscription", status: "open", url: "https://checkout.stripe.com/base", metadata: { kind: "subscription", plan: "BASE" } },
      ],
    });

    await expect(service.createSubscriptionCheckout("user-1", "BASE")).resolves.toEqual({ url: "https://checkout.stripe.com/base" });
    expect(stripe.checkout.sessions.expire).toHaveBeenCalledWith("cs_plus");
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it("due schede che premono insieme: un solo abbonamento da pagare (docs/changelog/2026-12-11-acconto-una-pagina-sola.md)", async () => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    process.env.LAUNCH_DATE = "2026-11-02";
    setup();
    const { service, stripe } = buildService(trialing(new Date(NOW.getTime() + 50 * DAY)));
    // Stripe finto che ricorda le pagine create.
    const open: { id: string; mode: string; status: string; url: string; metadata: Record<string, string> }[] = [];
    stripe.checkout.sessions.list.mockImplementation(async () => ({ data: [...open] }));
    stripe.checkout.sessions.create.mockImplementation(async (params: { metadata: Record<string, string> }) => {
      const session = { id: "cs_1", mode: "subscription", status: "open", url: "https://checkout.stripe.com/s1", metadata: params.metadata };
      open.push(session);
      return session;
    });

    const [a, b] = await Promise.all([service.createSubscriptionCheckout("user-1", "BASE"), service.createSubscriptionCheckout("user-1", "BASE")]);

    expect(a).toEqual({ url: "https://checkout.stripe.com/s1" });
    expect(b).toEqual({ url: "https://checkout.stripe.com/s1" });
    expect(stripe.checkout.sessions.create).toHaveBeenCalledTimes(1);
  });

  it("pagina appena completata e abbonamento non ancora arrivato: nessuna pagina nuova (E3-01)", async () => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    process.env.LAUNCH_DATE = "2026-11-02";
    setup();
    const { service, stripe } = buildService(trialing(new Date(NOW.getTime() + 50 * DAY)));
    stripe.checkout.sessions.list.mockResolvedValue({ data: [{ id: "cs_1", mode: "subscription", status: "complete", subscription: "sub_new", metadata: { kind: "subscription", plan: "BASE" } }] });
    stripe.subscriptions.retrieve.mockResolvedValue({ id: "sub_new", status: "trialing" });

    await expect(service.createSubscriptionCheckout("user-1", "BASE")).rejects.toThrow("appena attivato");
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
  });
});

describe("BillingService.createBoostCheckout (docs/changelog/2026-12-11-acconto-una-pagina-sola.md)", () => {
  it("due schede che comprano lo stesso pacchetto insieme: una sola pagina", async () => {
    const { service, stripe } = buildService(trialing(new Date(NOW.getTime() + 50 * DAY)));
    const open: { id: string; status: string; url: string; metadata: Record<string, string> }[] = [];
    stripe.checkout.sessions.list.mockImplementation(async () => ({ data: [...open] }));
    stripe.checkout.sessions.create.mockImplementation(async (params: { metadata: Record<string, string> }) => {
      const session = { id: "cs_b", status: "open", url: "https://checkout.stripe.com/boost", metadata: params.metadata };
      open.push(session);
      return session;
    });

    const [a, b] = await Promise.all([service.createBoostCheckout("user-1", "BOOST_LOCALE"), service.createBoostCheckout("user-1", "BOOST_LOCALE")]);

    expect(a).toEqual({ url: "https://checkout.stripe.com/boost" });
    expect(b).toEqual({ url: "https://checkout.stripe.com/boost" });
    expect(stripe.checkout.sessions.create).toHaveBeenCalledTimes(1);
  });

  it("pacchetto appena pagato e non ancora arrivato al sito: lo dice invece di farlo pagare di nuovo", async () => {
    const { service, stripe } = buildService(trialing(new Date(NOW.getTime() + 50 * DAY)));
    stripe.checkout.sessions.list.mockResolvedValue({
      data: [{ id: "cs_b", status: "complete", payment_status: "paid", payment_intent: "pi_b", metadata: { kind: "boost", boostType: "BOOST_LOCALE" } }],
    });

    await expect(service.createBoostCheckout("user-1", "BOOST_LOCALE")).rejects.toThrow("Hai appena comprato questo pacchetto");
    expect(stripe.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it("un pacchetto diverso apre la sua pagina", async () => {
    const { service, stripe } = buildService(trialing(new Date(NOW.getTime() + 50 * DAY)));
    stripe.checkout.sessions.list.mockResolvedValue({
      data: [{ id: "cs_b", status: "open", url: "https://checkout.stripe.com/boost", metadata: { kind: "boost", boostType: "BOOST_LOCALE" } }],
    });

    await service.createBoostCheckout("user-1", "STORIA_SUCCESSO");
    expect(stripe.checkout.sessions.create).toHaveBeenCalledTimes(1);
  });
});
