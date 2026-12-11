import { BadRequestException, ConflictException, Inject, Injectable, Logger, NotFoundException, type OnModuleInit, Optional, ServiceUnavailableException } from "@nestjs/common";
import { CronExpression } from "@nestjs/schedule";
import Stripe from "stripe";
import type { PrismaClient } from "@professionisti/database";
import {
  PAST_DUE_GRACE_DAYS,
  SUBSCRIPTION_TIERS,
  TRIAL_DAYS,
  subscriptionTierInfo,
  type BillingInterval,
  type SubscriptionCheckoutResult,
  type SubscriptionTier,
  FISCAL_RESIDENCE_ABROAD_MESSAGE,
  fiscalResidenceAbroad,
} from "@professionisti/shared";
import { PRISMA } from "../prisma/prisma.module";
import { SubscriptionsService, type SavedCard, type SubscriptionReceiptExtras } from "../subscriptions/subscriptions.service";
import { InvoicesService } from "../accounting/invoices.service";
import { hasLaunched, launchDate, subscriptionState, tierOfPlan, trialDaysOf, trialEndFor } from "../subscriptions/subscription-rules";
import { BookingsService } from "../bookings/bookings.service";
import { JobPaymentsService } from "../job-payments/job-payments.service";
import { CARD_ONLY, EUR_ONLY } from "../job-payments/online-money.service";
import { AuthService } from "../auth/auth.service";
import { ProfessionalFiscalService } from "../professional-fiscal/professional-fiscal.service";
import { ScheduledJob } from "../common/scheduled-job";

// Prezzi dei pacchetti di visibilità (CLAUDE.md §6): boost locale a canone,
// badge reputazione e storia di successo come acquisto singolo. Validità 30
// giorni per semplicità nell'MVP, prima di introdurre un ciclo di rinnovo.
const BOOST_PRICES_EUR_CENTS: Record<string, number> = {
  BOOST_LOCALE: 1990,
  BADGE_REPUTAZIONE: 990,
  STORIA_SUCCESSO: 4990,
};
const BOOST_DURATION_DAYS = 30;

// Abbonamento unico a livelli (CLAUDE.md §6, docs/CHANGELOG.md §161, §361):
// un prezzo Stripe mensile e uno annuale per livello, IVA esclusa.
const SUBSCRIPTION_PRICE_ENV: Record<SubscriptionTier, Record<BillingInterval, string>> = {
  BASE: { MONTH: "STRIPE_PRICE_BASE", YEAR: "STRIPE_PRICE_BASE_ANNUAL" },
  PLUS: { MONTH: "STRIPE_PRICE_PLUS", YEAR: "STRIPE_PRICE_PLUS_ANNUAL" },
  PRO: { MONTH: "STRIPE_PRICE_PRO", YEAR: "STRIPE_PRICE_PRO_ANNUAL" },
};
// Aliquota IVA del 22% creata su Stripe (Tax rate, esclusa dal prezzo): si
// aggiunge a canone e quote di passaggio, che sul sito sono "+ IVA" (§361).
const TAX_RATE_ENV = "STRIPE_TAX_RATE_IVA";
// Stripe accetta un `trial_end` solo almeno 48 ore nel futuro.
const MIN_TRIAL_END_MS = 48 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
// Metadato della configurazione del Customer Portal che mostra solo la carta (collaudo G-02).
const CARD_ONLY_PORTAL = "solo-carta-v1";
// Una fattura immediata va emessa entro 12 giorni dal pagamento (art. 21 DPR 633/1972):
// oltre, il recupero delle fatture mancate non la fa più da solo.
const MISSED_INVOICE_WINDOW_MS = 12 * 24 * 60 * 60 * 1000;
// "Torna a Base" si fa poco prima della scadenza, prima che Stripe rinnovi il livello pagato.
const RETURN_TO_BASE_LEAD_MS = 20 * 60 * 1000;
// Un passaggio di livello fermo da più di 2 minuti (richiesta caduta) non blocca il successivo.
const UPGRADE_LOCK_MS = 2 * 60 * 1000;
// Pagine di pagamento dell'abbonamento cercate per riusarle (Stripe le tiene aperte 24 ore).
const CHECKOUT_LOOKBACK_MS = 24 * 60 * 60 * 1000;

/**
 * Riga sotto il pulsante del Checkout di Stripe (collaudo D-05, E-08, G-02):
 * Stripe conta i giorni gratis ("89 giorni gratuiti"), il sito parla di mesi
 * e di una data. Qui la data, cosa succede dopo e dov'è la fattura.
 */
export function checkoutMessage(freeUntil: Date | null, plan: SubscriptionTier): string {
  const invoice = "La fattura te la facciamo noi: la trovi nel sito, in Fatture e documenti.";
  if (!freeUntil) return invoice;
  const day = freeUntil.toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Rome" });
  const price = (subscriptionTierInfo(plan).priceEurCents / 100).toLocaleString("it-IT", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return `Oggi non paghi nulla: è gratis fino al ${day}. Poi ${subscriptionTierInfo(plan).label} a ${price} € + IVA al mese, in automatico; ti avvisiamo una settimana prima e annulli quando vuoi dal sito. ${invoice}`;
}

/** Livello e rinnovo di un prezzo Stripe dell'abbonamento, dalle variabili d'ambiente. */
export function subscriptionPriceOf(priceId: string | undefined): { tier: SubscriptionTier; interval: BillingInterval } | null {
  if (!priceId) return null;
  for (const tier of Object.keys(SUBSCRIPTION_PRICE_ENV) as SubscriptionTier[]) {
    for (const interval of ["MONTH", "YEAR"] as const) {
      if (process.env[SUBSCRIPTION_PRICE_ENV[tier][interval]] === priceId) return { tier, interval };
    }
  }
  return null;
}

function tierRank(tier: SubscriptionTier): number {
  return SUBSCRIPTION_TIERS.findIndex((t) => t.tier === tier);
}

/** Stato Stripe → stato locale; null = lascia com'è (pagamento iniziale in corso). */
function localStatus(status: Stripe.Subscription.Status): "ACTIVE" | "PAST_DUE" | "CANCELED" | null {
  if (status === "active" || status === "trialing") return "ACTIVE";
  if (status === "past_due" || status === "unpaid") return "PAST_DUE";
  if (status === "canceled" || status === "incomplete_expired") return "CANCELED";
  return null;
}

/** Abbonamento Stripe ancora vivo: in prova, attivo o con un rinnovo da pagare. */
function liveOnStripe(status: Stripe.Subscription.Status): boolean {
  return status === "trialing" || status === "active" || status === "past_due" || status === "unpaid";
}

function stripeId(ref: string | { id: string } | null | undefined): string | null {
  if (!ref) return null;
  return typeof ref === "string" ? ref : ref.id;
}

/** Id dell'abbonamento di una fattura (API Stripe recente: `parent.subscription_details`). */
function invoiceSubscriptionId(invoice: Stripe.Invoice): string | null {
  const ref = invoice.parent?.subscription_details?.subscription;
  if (!ref) return null;
  return typeof ref === "string" ? ref : ref.id;
}

/**
 * Scritta in fondo ai PDF "Fattura" di Stripe (docs/changelog/2026-11-24-copia-di-cortesia-stripe.md):
 * la fattura valida è la nostra elettronica (ABB) inviata allo SdI, il PDF di
 * Stripe resta un promemoria del pagamento e non va registrato due volte.
 */
export const STRIPE_INVOICE_FOOTER =
  "Copia di cortesia, non valida ai fini fiscali. La fattura elettronica valida è quella inviata allo SdI: la trovi sul sito in Fisco e pagamenti, Fatture e documenti.";

@Injectable()
export class BillingService implements OnModuleInit {
  private readonly logger = new Logger(BillingService.name);
  private readonly stripe: Stripe | null;

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly jobPaymentsService: JobPaymentsService,
    private readonly bookingsService: BookingsService,
    private readonly professionalFiscalService: ProfessionalFiscalService,
    private readonly subscriptionsService: SubscriptionsService,
    private readonly invoicesService: InvoicesService,
    // Facoltativo solo per i test che costruiscono il servizio a mano.
    @Optional() private readonly authService?: AuthService,
  ) {
    this.stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;
  }

  onModuleInit(): void {
    this.subscriptionsService.setStripeTrialEnder((id, end) => this.endStripeTrial(id, end));
    // Account chiuso: l'abbonamento si annulla subito (collaudo dell'8/11/2026, E1-01).
    this.authService?.onProfessionalAccountClosed((professionalProfileId) => this.cancelForClosedAccount(professionalProfileId));
  }

  /**
   * Chiusura dell'account del professionista (collaudo dell'8/11/2026,
   * E1-01): l'abbonamento di Stripe si annulla subito, senza conguagli, così
   * la carta non viene più addebitata e non partono fatture a un account
   * chiuso. Stripe smette anche di riscuotere le fatture aperte. Se Stripe
   * non risponde, ci riprova il controllo orario (`runSubscriptionSafetyChecks`).
   */
  async cancelForClosedAccount(professionalProfileId: string): Promise<void> {
    const row = await this.prisma.subscription.findUnique({ where: { professionalProfileId } });
    if (!row || row.status === "CANCELED") return;
    if (row.stripeSubscriptionId && this.stripe) await this.cancelOnStripe(this.stripe, row.stripeSubscriptionId, `chiusura-account-${row.id}`);
    await this.prisma.subscription.update({
      where: { id: row.id },
      data: { status: "CANCELED", canceledAt: new Date(), cancelAtPeriodEnd: false, returnToBaseAt: null, pastDueSince: null },
    });
  }

  /** Annulla subito un abbonamento Stripe; già annullato o sparito va bene così. */
  private async cancelOnStripe(stripe: Stripe, stripeSubscriptionId: string, idempotencyKey: string): Promise<void> {
    try {
      await stripe.subscriptions.cancel(stripeSubscriptionId, { prorate: false, invoice_now: false }, { idempotencyKey });
    } catch (error) {
      if (error instanceof Stripe.errors.StripeInvalidRequestError && (error.code === "resource_missing" || /canceled/i.test(error.message))) return;
      throw error;
    }
  }

  /**
   * Ogni ora, reti di sicurezza dell'abbonamento (collaudo dell'8/11/2026):
   * - account chiusi con un abbonamento ancora vivo su Stripe (E1-01, se alla
   *   chiusura Stripe non aveva risposto): si annulla;
   * - rinnovo non pagato da più di 14 giorni (E3-03): si annulla, così il
   *   profilo va in pausa anche se la Dashboard di Stripe lascia
   *   l'abbonamento sospeso invece di chiuderlo;
   * - quota di passaggio pagata ma livello non cambiato (E3-02): si finisce.
   */
  @ScheduledJob(CronExpression.EVERY_HOUR, { catchUpWithinMs: 2 * 60 * 60_000 })
  async runSubscriptionSafetyChecks(now = new Date()): Promise<void> {
    const stripe = this.stripe;
    if (!stripe) return;
    const closed = await this.prisma.subscription.findMany({
      where: { status: { not: "CANCELED" }, stripeSubscriptionId: { not: null }, professionalProfile: { deletedAt: { not: null } } },
      select: { professionalProfileId: true },
    });
    for (const row of closed) {
      await this.cancelForClosedAccount(row.professionalProfileId).catch((error: unknown) =>
        this.logger.error(`Abbonamento di un account chiuso non annullato (${row.professionalProfileId})`, error as Error),
      );
    }
    // Ultimo avviso 3 giorni prima della chiusura per rinnovo non pagato.
    await this.subscriptionsService.warnUnpaidBeforeClosure(now).catch((error: unknown) => this.logger.error("Ultimo avviso del rinnovo non pagato non mandato", error as Error));
    const unpaid = await this.prisma.subscription.findMany({
      where: { status: "PAST_DUE", stripeSubscriptionId: { not: null }, pastDueSince: { lte: new Date(now.getTime() - PAST_DUE_GRACE_DAYS * DAY_MS) } },
    });
    for (const row of unpaid) {
      try {
        await this.cancelOnStripe(stripe, row.stripeSubscriptionId!, `rinnovo-non-pagato-${row.id}-${row.pastDueSince!.getTime()}`);
        await this.syncStripeSubscription(await stripe.subscriptions.retrieve(row.stripeSubscriptionId!));
        this.logger.warn(`Abbonamento ${row.id} chiuso dopo ${PAST_DUE_GRACE_DAYS} giorni di rinnovo non pagato.`);
      } catch (error) {
        this.logger.error(`Abbonamento non pagato non chiuso (${row.id})`, error as Error);
      }
    }
    const upgrades = await this.prisma.subscription.findMany({
      where: {
        upgradeInvoiceId: { not: null },
        stripeSubscriptionId: { not: null },
        OR: [{ upgradeStartedAt: null }, { upgradeStartedAt: { lt: new Date(now.getTime() - UPGRADE_LOCK_MS) } }],
      },
    });
    for (const row of upgrades) {
      try {
        await this.withUpgradeLock(row.id, () => this.finishPendingUpgrade(stripe, row.id, row.stripeSubscriptionId!));
      } catch (error) {
        this.logger.error(`Passaggio di livello in sospeso non chiuso (${row.id})`, error as Error);
      }
    }
  }

  /**
   * Mesi gratis tolti (stessa partita IVA di un account chiuso, docs/changelog/2026-11-02-collaudo-recensioni-abusi.md):
   * la prova su Stripe finisce alla data data, oppure subito se è già passata.
   */
  async endStripeTrial(stripeSubscriptionId: string, end: Date): Promise<void> {
    if (!this.stripe) return;
    const subscription = await this.stripe.subscriptions.retrieve(stripeSubscriptionId);
    if (subscription.status !== "trialing") return;
    const updated = await this.stripe.subscriptions.update(stripeSubscriptionId, {
      trial_end: end.getTime() - Date.now() > 60_000 ? Math.floor(end.getTime() / 1000) : "now",
      proration_behavior: "none",
    });
    await this.syncStripeSubscription(updated);
  }

  private requireStripe(): Stripe {
    if (!this.stripe) {
      throw new BadRequestException(
        "I pagamenti non sono ancora configurati su questo ambiente. Aggiungi STRIPE_SECRET_KEY per attivarli.",
      );
    }
    return this.stripe;
  }

  private frontendUrl(): string {
    return process.env.FRONTEND_URL ?? "http://localhost:3000";
  }

  private async requireMyProfile(userId: string) {
    const profile = await this.prisma.professionalProfile.findUnique({ where: { userId }, include: { user: true } });
    if (!profile) {
      throw new NotFoundException("Completa prima il tuo profilo professionista.");
    }
    return profile;
  }

  /**
   * Residenza fiscale fuori dall'Italia: niente abbonamento né pacchetti nuovi
   * finché il commercialista non dice come fatturarli (collaudo dell'08/11/2026,
   * E5-04, domanda 55): l'IVA del 22% e l'XML sono fatti per l'Italia.
   */
  private async refuseAbroad(professionalProfileId: string): Promise<void> {
    const fiscal = await this.prisma.professionalFiscalProfile.findUnique({ where: { professionalProfileId }, select: { taxResidenceCountry: true, registeredCountry: true } });
    if (fiscalResidenceAbroad(fiscal)) throw new BadRequestException(FISCAL_RESIDENCE_ABROAD_MESSAGE);
  }

  /**
   * Cliente Stripe del professionista, creato una volta e poi riusato per
   * abbonamento, differenze di livello e boost (docs/CHANGELOG.md §238):
   * così carta, fatture e Customer Portal stanno in un posto solo. Chi aveva
   * già un abbonamento riprende il cliente di quell'abbonamento.
   */
  private async ensureCustomer(stripe: Stripe, profile: { id: string; businessName: string; stripeCustomerId: string | null; user: { email: string | null } }): Promise<string> {
    if (profile.stripeCustomerId) return profile.stripeCustomerId;
    const current = await this.prisma.subscription.findUnique({ where: { professionalProfileId: profile.id }, select: { stripeSubscriptionId: true } });
    let customerId: string | null = null;
    if (current?.stripeSubscriptionId) {
      const subscription = await stripe.subscriptions.retrieve(current.stripeSubscriptionId).catch(() => null);
      if (subscription) customerId = typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id;
    }
    if (!customerId) {
      const customer = await stripe.customers.create(
        {
          email: profile.user.email ?? undefined,
          name: profile.businessName,
          preferred_locales: ["it"],
          invoice_settings: { footer: STRIPE_INVOICE_FOOTER },
          metadata: { professionalProfileId: profile.id },
        },
        { idempotencyKey: `professional-customer-${profile.id}` },
      );
      customerId = customer.id;
    } else {
      // Cliente ripreso da un abbonamento vecchio: anche i suoi PDF di Stripe hanno la scritta.
      await stripe.customers.update(customerId, { invoice_settings: { footer: STRIPE_INVOICE_FOOTER } });
    }
    // Update condizionato: con due richieste insieme vince la prima e l'altra rilegge.
    const saved = await this.prisma.professionalProfile.updateMany({ where: { id: profile.id, stripeCustomerId: null }, data: { stripeCustomerId: customerId } });
    if (saved.count === 0) {
      const fresh = await this.prisma.professionalProfile.findUnique({ where: { id: profile.id }, select: { stripeCustomerId: true } });
      if (fresh?.stripeCustomerId) return fresh.stripeCustomerId;
    }
    return customerId;
  }

  /**
   * Customer Portal di Stripe (docs/CHANGELOG.md §238): solo per cambiare la
   * carta. Livelli e annullamento restano nella pagina Abbonamento del sito,
   * le fatture in "Fatture e documenti" (§378). Lo storico di Stripe è
   * spento (collaudo G-02): i suoi PDF si chiamano "Fattura" ma non sono la
   * fattura elettronica, e avere due "fatture" per lo stesso pagamento fa
   * rischiare di registrarlo due volte.
   */
  async createBillingPortal(userId: string): Promise<{ url: string }> {
    const stripe = this.requireStripe();
    const profile = await this.requireMyProfile(userId);
    const customer = await this.ensureCustomer(stripe, profile);
    const session = await stripe.billingPortal.sessions.create({
      customer,
      locale: "it",
      configuration: await this.cardOnlyPortalConfiguration(stripe),
      return_url: `${this.frontendUrl()}/dashboard/abbonamento`,
    });
    return { url: session.url };
  }

  /**
   * Carta con cui si paga l'abbonamento, per la pagina Abbonamento e le email
   * (docs/changelog/2026-11-03-conferme-pagamento-e-abbonamento.md): quella
   * dell'abbonamento, altrimenti quella predefinita del cliente Stripe. Solo
   * marca, ultime 4 cifre e scadenza: il numero intero non passa mai da noi.
   */
  async savedCard(customerId: string | null, stripeSubscriptionId: string | null): Promise<SavedCard | null> {
    const stripe = this.stripe;
    if (!stripe || (!customerId && !stripeSubscriptionId)) return null;
    try {
      let method: Stripe.PaymentMethod | null = null;
      if (stripeSubscriptionId) {
        const subscription = await stripe.subscriptions.retrieve(stripeSubscriptionId, { expand: ["default_payment_method"] });
        if (subscription.default_payment_method && typeof subscription.default_payment_method !== "string") method = subscription.default_payment_method;
        if (!customerId) customerId = typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id;
      }
      if (!method && customerId) {
        const customer = await stripe.customers.retrieve(customerId, { expand: ["invoice_settings.default_payment_method"] });
        const fallback = customer.deleted ? null : customer.invoice_settings?.default_payment_method;
        if (fallback && typeof fallback !== "string") method = fallback;
      }
      const card = method?.card;
      if (!card?.last4) return null;
      return { brand: card.brand, last4: card.last4, expMonth: card.exp_month, expYear: card.exp_year, wallet: card.wallet?.type ?? null };
    } catch (err) {
      this.logger.warn(`Carta dell'abbonamento non letta: ${(err as Error).message}`);
      return null;
    }
  }

  /** Carta salvata del professionista, per la pagina Abbonamento (null senza carta o senza Stripe). */
  async mySavedCard(userId: string): Promise<{ card: SavedCard | null }> {
    const profile = await this.prisma.professionalProfile.findUnique({ where: { userId }, select: { id: true, stripeCustomerId: true } });
    if (!profile) throw new NotFoundException("Completa prima il tuo profilo professionista.");
    const sub = await this.prisma.subscription.findUnique({ where: { professionalProfileId: profile.id }, select: { stripeSubscriptionId: true, status: true } });
    const subscriptionId = sub?.status === "CANCELED" ? null : (sub?.stripeSubscriptionId ?? null);
    return { card: await this.savedCard(profile.stripeCustomerId, subscriptionId) };
  }

  private cardOnlyPortalId: string | null = null;

  /** Configurazione del portale "solo la carta", creata la prima volta e poi ritrovata dai metadati. */
  private async cardOnlyPortalConfiguration(stripe: Stripe): Promise<string> {
    if (this.cardOnlyPortalId) return this.cardOnlyPortalId;
    for await (const configuration of stripe.billingPortal.configurations.list({ active: true, limit: 100 })) {
      if (configuration.metadata?.uso === CARD_ONLY_PORTAL) {
        this.cardOnlyPortalId = configuration.id;
        return configuration.id;
      }
    }
    const created = await stripe.billingPortal.configurations.create(
      {
        name: "Solo la carta",
        metadata: { uso: CARD_ONLY_PORTAL },
        features: {
          payment_method_update: { enabled: true },
          invoice_history: { enabled: false },
          customer_update: { enabled: false },
          subscription_cancel: { enabled: false },
          subscription_update: { enabled: false },
        },
      },
      { idempotencyKey: `portal-${CARD_ONLY_PORTAL}` },
    );
    this.cardOnlyPortalId = created.id;
    return created.id;
  }

  private priceOf(priceId: string | undefined): { tier: SubscriptionTier; interval: BillingInterval } | null {
    return subscriptionPriceOf(priceId);
  }

  private requirePrice(plan: SubscriptionTier, interval: BillingInterval): string {
    const env = SUBSCRIPTION_PRICE_ENV[plan][interval];
    const priceId = process.env[env];
    if (!priceId) {
      throw new BadRequestException(`Prezzo Stripe non configurato per il livello ${plan} (${env}).`);
    }
    return priceId;
  }

  /** IVA da aggiungere: senza aliquota configurata non si incassa, perché i prezzi mostrati sono "+ IVA". */
  private requireTaxRates(): string[] {
    const taxRate = process.env[TAX_RATE_ENV];
    if (!taxRate) throw new BadRequestException(`Aliquota IVA Stripe non configurata (${TAX_RATE_ENV}).`);
    return [taxRate];
  }

  /** Imponibile, carta e prossimo addebito di una fattura pagata, per le email dell'abbonamento. */
  private async receiptExtras(invoice: Stripe.Invoice, customerId: string | null, stripeSubscriptionId: string | null): Promise<SubscriptionReceiptExtras> {
    const periodEnd = stripeSubscriptionId ? invoice.lines?.data?.find((line) => line.amount > 0)?.period?.end : undefined;
    return {
      netEurCents: typeof invoice.total_excluding_tax === "number" ? invoice.total_excluding_tax : null,
      card: await this.savedCard(customerId, stripeSubscriptionId),
      paidAt: invoice.status_transitions?.paid_at ? new Date(invoice.status_transitions.paid_at * 1000) : new Date(),
      nextPeriodEnd: periodEnd ? new Date(periodEnd * 1000) : null,
    };
  }

  /** Professionista di una fattura di Stripe: dai metadati, dall'abbonamento o dal cliente Stripe. */
  private async profileIdOfInvoice(invoice: Stripe.Invoice, stripeSubscriptionId: string | null): Promise<string | null> {
    const customerId = typeof invoice.customer === "string" ? invoice.customer : (invoice.customer?.id ?? null);
    return (
      invoice.metadata?.professionalProfileId ??
      (stripeSubscriptionId ? (await this.prisma.subscription.findUnique({ where: { stripeSubscriptionId }, select: { professionalProfileId: true } }))?.professionalProfileId : undefined) ??
      (customerId ? (await this.prisma.professionalProfile.findFirst({ where: { stripeCustomerId: customerId }, select: { id: true } }))?.id : undefined) ??
      null
    );
  }

  /**
   * Secondo abbonamento Stripe dello stesso professionista (collaudo
   * dell'8/11/2026, E3-01): il sito ne segue già un altro ancora vivo.
   */
  private async isDuplicateSubscription(stripeSubscriptionId: string): Promise<boolean> {
    const known = await this.prisma.subscription.findUnique({ where: { stripeSubscriptionId }, select: { id: true } });
    if (known) return false;
    const subscription = await this.stripe?.subscriptions.retrieve(stripeSubscriptionId).catch(() => null);
    const profileId = subscription?.metadata?.professionalProfileId;
    if (!profileId) return false;
    const row = await this.prisma.subscription.findUnique({ where: { professionalProfileId: profileId }, select: { stripeSubscriptionId: true, status: true } });
    return Boolean(row?.stripeSubscriptionId && row.stripeSubscriptionId !== stripeSubscriptionId && row.status !== "CANCELED");
  }

  /**
   * Pagina dell'abbonamento completata mentre il professionista ne ha già un
   * altro vivo su Stripe (due schede, E3-01): il nuovo si annulla subito,
   * così non si rinnova mai, e se c'è stato un addebito la Finanza lo
   * rimborsa con la nota di credito. Restituisce true se era un doppione.
   */
  private async cancelIfDuplicate(stripe: Stripe, session: Stripe.Checkout.Session, professionalProfileId: string): Promise<boolean> {
    const newId = stripeId(session.subscription);
    if (!newId) return false;
    const row = await this.prisma.subscription.findUnique({ where: { professionalProfileId }, select: { stripeSubscriptionId: true } });
    if (!row?.stripeSubscriptionId || row.stripeSubscriptionId === newId) return false;
    const existing = await stripe.subscriptions.retrieve(row.stripeSubscriptionId).catch(() => null);
    if (!existing || !liveOnStripe(existing.status)) return false;
    await this.cancelOnStripe(stripe, newId, `doppione-${newId}`);
    this.logger.error(`Secondo abbonamento ${newId} annullato per ${professionalProfileId}: ne aveva già uno attivo.`);
    if ((session.amount_total ?? 0) > 0) {
      // Rimborso subito dell'addebito del doppione; la nota di credito della
      // fattura ABB nasce dal rimborso (E5-06). Se Stripe non risponde, lo fa la Finanza.
      const refunded = await this.refundDuplicateInvoice(stripe, stripeId(session.invoice)).catch((error: unknown) => {
        this.logger.error(`Rimborso del secondo abbonamento ${newId} non riuscito`, error as Error);
        return false;
      });
      await this.invoicesService.notifyFinanceAdmins("ADMIN_SUBSCRIPTION_DUPLICATE", { amountEurCents: session.amount_total, stripeSubscriptionId: newId, professionalProfileId, refunded });
    }
    return true;
  }

  /** Rimborsa per intero i pagamenti di una fattura del doppione. True se c'era qualcosa da rimborsare ed è partito. */
  private async refundDuplicateInvoice(stripe: Stripe, invoiceId: string | null): Promise<boolean> {
    if (!invoiceId) return false;
    const payments = await stripe.invoicePayments.list({ invoice: invoiceId, status: "paid", limit: 10 });
    let refunded = false;
    for (const payment of payments.data) {
      const paymentIntent = stripeId(payment.payment?.payment_intent);
      if (!paymentIntent) continue;
      await stripe.refunds.create(
        { payment_intent: paymentIntent, reason: "duplicate", metadata: { kind: "subscription_duplicate", invoiceId } },
        { idempotencyKey: `rimborso-doppione-${paymentIntent}` },
      );
      refunded = true;
    }
    return refunded;
  }

  /** Avviso del pagamento di un livello o di una quota di passaggio, con il livello pagato. */
  private async notifySubscriptionPaid(invoice: Stripe.Invoice, stripeSubscriptionId: string | null, invoiceIssued: boolean): Promise<void> {
    const metadata = invoice.metadata ?? {};
    const customerId = typeof invoice.customer === "string" ? invoice.customer : (invoice.customer?.id ?? null);
    const professionalProfileId = await this.profileIdOfInvoice(invoice, stripeSubscriptionId);
    if (!professionalProfileId) return;
    const priceRef = invoice.lines?.data?.find((line) => line.amount > 0)?.pricing?.price_details?.price;
    const tier = (SUBSCRIPTION_TIERS.find((t) => t.tier === metadata.plan)?.tier ?? this.priceOf(typeof priceRef === "string" ? priceRef : priceRef?.id)?.tier) ?? null;
    await this.subscriptionsService.notifyPaid(professionalProfileId, {
      tier,
      upgradeFee: metadata.kind === "tier_upgrade_fee",
      amountEurCents: invoice.amount_paid ?? 0,
      invoiceIssued,
      ...(await this.receiptExtras(invoice, customerId, stripeSubscriptionId)),
    });
  }

  /**
   * Recupero delle nostre fatture mancate (collaudo D-02, E-02): un webhook
   * perso o i dati della società inseriti dopo la data di partenza delle
   * fatture. Ogni mattina rilegge i pagamenti di Stripe degli ultimi 12
   * giorni e fa la fattura a quelli che non l'hanno (la chiave del
   * documento evita i doppioni). Prima della data di partenza non fa nulla.
   */
  @ScheduledJob("15 6 * * *", { timeZone: "Europe/Rome", catchUpWithinMs: 24 * 60 * 60_000 })
  async issueMissedInvoices(now = new Date()): Promise<number> {
    if (!this.stripe) return 0;
    const since = Math.floor((now.getTime() - MISSED_INVOICE_WINDOW_MS) / 1000);
    let issued = 0;
    try {
      for await (const invoice of this.stripe.invoices.list({ status: "paid", created: { gte: since }, limit: 100 })) {
        if ((invoice.amount_paid ?? 0) <= 0) continue;
        const existing = await this.prisma.invoice.findUnique({ where: { dedupeKey: `STRIPE:${invoice.id}` }, select: { id: true } });
        if (existing) continue;
        if (await this.invoicesService.issueForStripeInvoice(invoice, (priceId) => this.priceOf(priceId), { alertSkipped: false })) issued++;
      }
    } catch (error) {
      this.logger.error("Recupero delle fatture dell'abbonamento non riuscito", error as Error);
    }
    if (issued) this.logger.warn(`Fatture dell'abbonamento recuperate: ${issued}`);
    return issued;
  }

  /** Rimborso di un pagamento fatto a noi: la fattura di Stripe da cui viene, poi la nota di credito. */
  private async creditNoteForRefund(stripe: Stripe, charge: Stripe.Charge): Promise<void> {
    const paymentIntentId = typeof charge.payment_intent === "string" ? charge.payment_intent : (charge.payment_intent?.id ?? null);
    let stripeInvoiceId: string | null = null;
    if (paymentIntentId) {
      try {
        const payments = await stripe.invoicePayments.list({ payment: { type: "payment_intent", payment_intent: paymentIntentId }, limit: 1 });
        const ref = payments.data[0]?.invoice;
        stripeInvoiceId = typeof ref === "string" ? ref : (ref?.id ?? null);
      } catch (error) {
        this.logger.warn(`Fattura Stripe del rimborso ${charge.id} non letta: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    await this.invoicesService.issueRefundCreditNote({ chargeId: charge.id, paymentIntentId, stripeInvoiceId, refundedEurCents: charge.amount_refunded ?? 0 });
  }

  /** Riporta sulla riga locale lo stato di un abbonamento Stripe. */
  private async syncStripeSubscription(subscription: Stripe.Subscription): Promise<void> {
    const item = subscription.items.data[0];
    const price = this.priceOf(item?.price?.id);
    await this.subscriptionsService.applyStripeSubscription({
      professionalProfileId: subscription.metadata?.professionalProfileId ?? null,
      stripeSubscriptionId: subscription.id,
      status: localStatus(subscription.status),
      tier: price?.tier ?? null,
      interval: price?.interval ?? null,
      cancelAtPeriodEnd: subscription.cancel_at_period_end || Boolean(subscription.cancel_at),
      currentPeriodStart: item?.current_period_start ? new Date(item.current_period_start * 1000) : null,
      currentPeriodEnd: item?.current_period_end ? new Date(item.current_period_end * 1000) : null,
      stripeTrialEnd: subscription.status === "trialing" && subscription.trial_end ? new Date(subscription.trial_end * 1000) : null,
    });
  }

  /**
   * Scelta o cambio di livello (docs/CHANGELOG.md §162, §361; mesi gratis
   * decisi da Luca il 29/10/2026, docs/changelog/2026-10-29-offerta-mesi-gratis.md).
   * Restituisce l'URL di una pagina di pagamento Stripe, oppure `url: null`
   * se il cambio è già fatto (addebito sulla carta salvata). Prezzi IVA
   * esclusa, l'IVA si aggiunge con l'aliquota di `STRIPE_TAX_RATE_IVA`. Per
   * ora solo il mensile (Luca: "per valutare con dati reali").
   * - Base nei mesi gratis ("Attiva i mesi gratis"): la carta si dà subito e
   *   il primo canone parte alla fine dei mesi gratis. Lo stesso per chi
   *   torna a Base con mesi gratis in attesa.
   * - Plus o Pro nei mesi gratis: si paga subito il mese del livello meno il
   *   mese Base regalato; da oggi parte un mese nuovo con 0 lavori e i mesi
   *   gratis rimasti aspettano il ritorno a Base. Prima del lancio no: non ci
   *   sono limiti di lavori.
   * - Abbonamento pagato, livello superiore: prezzo intero del nuovo livello
   *   subito e mese nuovo da oggi, con 0 lavori e il rinnovo spostato a oggi
   *   (decisione di Luca del 25/11/2026).
   * - Livello inferiore: "Torna a Base" alla scadenza (`setReturnToBase`).
   */
  async createSubscriptionCheckout(userId: string, plan: SubscriptionTier): Promise<SubscriptionCheckoutResult> {
    const interval: BillingInterval = "MONTH";
    const stripe = this.requireStripe();
    const profile = await this.requireMyProfile(userId);
    const now = new Date();
    const current = await this.prisma.subscription.findUnique({ where: { professionalProfileId: profile.id } });
    const state = subscriptionState(current, now);
    const launch = launchDate();
    const launched = hasLaunched(now, launch);

    if (current?.stripeSubscriptionId && (state === "ACTIVE" || state === "PAST_DUE")) {
      return this.upgradeTier(stripe, profile.id, current.stripeSubscriptionId, tierOfPlan(current.plan), plan, launched);
    }
    // Un abbonamento nuovo, non il cambio di livello di chi è già abbonato (E5-04).
    await this.refuseAbroad(profile.id);
    // Prima del lancio non c'è limite di lavori: si dà solo la carta per i mesi gratis.
    if (!launched && plan !== "BASE") {
      throw new BadRequestException("Plus e Pro si scelgono dal giorno del lancio: fino ad allora non c'è limite di lavori.");
    }
    const priceId = this.requirePrice(plan, interval);
    const taxRates = this.requireTaxRates();

    // Fine dei giorni gratis. Come la pagina Abbonamento (`waitingLaunch` in
    // getMySubscription): prima del lancio, anche senza LAUNCH_DATE, non si
    // paga niente (collaudo del 29/10/2026). Con mesi in attesa (dopo Plus o
    // Pro, abbonamento concluso) ripartono da oggi tornando a Base.
    const preLaunchTrial = current?.status === "TRIALING" && !launched;
    const freeEnd =
      plan !== "BASE"
        ? null
        : state === "TRIAL" || preLaunchTrial
          ? preLaunchTrial && launch
            ? trialEndFor(now, launch, trialDaysOf(current))
            : (current?.trialEndsAt ?? null)
          : current && current.freeMonthsWaiting > 0
            ? new Date(now.getTime() + current.freeMonthsWaiting * TRIAL_DAYS * DAY_MS)
            : null;
    // Senza data di lancio la fine dei mesi gratis non è sicura: la carta si dà quando è fissata.
    if (preLaunchTrial && !launch) {
      throw new BadRequestException("La data del lancio non è ancora fissata: potrai attivare i mesi gratis appena lo sarà.");
    }
    // Stripe vuole almeno 48 ore di prova: negli ultimi 2 giorni dei mesi
    // gratis la prova si allunga a 48 ore invece di far pagare subito chi dà
    // la carta (collaudo dell'8/11/2026, E3-08). La data detta sotto il
    // pulsante e nel sito è quella vera di Stripe.
    const trialEnd =
      freeEnd && freeEnd.getTime() > now.getTime()
        ? Math.floor(Math.max(freeEnd.getTime(), now.getTime() + MIN_TRIAL_END_MS + 5 * 60 * 1000) / 1000)
        : undefined;
    // Plus o Pro mentre scorrono i mesi gratis: il mese Base regalato si toglie dal primo mese.
    const freeRunning = state === "TRIAL" && current?.trialEndsAt && current.trialEndsAt.getTime() > now.getTime();
    const discount = plan !== "BASE" && freeRunning ? [{ coupon: await this.freeBaseMonthCoupon(stripe) }] : [];

    const customer = await this.ensureCustomer(stripe, profile);
    // Due schede che premono insieme: una alla volta, così la seconda trova la
    // pagina della prima (docs/changelog/2026-12-11-acconto-una-pagina-sola.md).
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`subscription-checkout:${profile.id}`}))`;
        // Una sola pagina di pagamento aperta e un solo abbonamento (collaudo dell'8/11/2026, E3-01).
        const reused = await this.reuseSubscriptionCheckout(stripe, customer, plan, current?.stripeSubscriptionId ?? null);
        if (reused) return { url: reused };
        return this.openSubscriptionCheckout(stripe, { profileId: profile.id, customer, plan, interval, priceId, taxRates, discount, trialEnd });
      },
      { timeout: 30_000, maxWait: 30_000 },
    );
  }

  private async openSubscriptionCheckout(
    stripe: Stripe,
    p: { profileId: string; customer: string; plan: SubscriptionTier; interval: BillingInterval; priceId: string; taxRates: string[]; discount: { coupon: string }[]; trialEnd: number | undefined },
  ): Promise<SubscriptionCheckoutResult> {
    const { customer, plan, interval, priceId, taxRates, discount, trialEnd } = p;
    const profile = { id: p.profileId };

    // Per le Checkout Session in modalità `subscription` Stripe crea un suo
    // documento a ogni addebito: non è la fattura elettronica, che emettiamo
    // noi a `invoice.paid` (§378) e sta in "Fatture e documenti". Il portale
    // non lo mostra (collaudo G-02) e sotto il pulsante lo diciamo.
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      ...EUR_ONLY,
      // Solo carta (con Apple Pay e Google Pay), come il portale e i testi
      // ("Aggiungi la carta"), qualunque metodo sia acceso in Dashboard (E3-07).
      ...CARD_ONLY,
      line_items: [{ price: priceId, quantity: 1 }],
      ...(discount.length ? { discounts: discount } : {}),
      subscription_data: {
        ...(trialEnd ? { trial_end: trialEnd } : {}),
        default_tax_rates: taxRates,
        metadata: { professionalProfileId: profile.id },
      },
      customer,
      // Stripe scrive "89 giorni gratuiti": la data e il dopo detti come sul sito (collaudo D-05, E-08).
      custom_text: { submit: { message: checkoutMessage(trialEnd ? new Date(trialEnd * 1000) : null, plan) } },
      // Ritorno con il messaggio giusto: carta salvata a 0 € o pagamento fatto; finestra chiusa a metà.
      success_url: `${this.frontendUrl()}/dashboard/abbonamento?attivato=${trialEnd ? "carta" : "1"}`,
      cancel_url: `${this.frontendUrl()}/dashboard/abbonamento?annullato=1#livelli`,
      metadata: { kind: "subscription", professionalProfileId: profile.id, plan, interval },
    });

    return { url: session.url };
  }

  /**
   * Pagina dell'abbonamento già aperta nelle ultime 24 ore (collaudo
   * dell'8/11/2026, E3-01): da una seconda scheda si riapre quella, perché
   * due pagine pagate farebbero due abbonamenti. Se un'altra pagina è appena
   * stata completata e l'abbonamento non è ancora arrivato al sito, lo
   * diciamo invece di aprirne una nuova. Una pagina per un altro livello si
   * chiude.
   */
  private async reuseSubscriptionCheckout(stripe: Stripe, customer: string, plan: SubscriptionTier, knownSubscriptionId: string | null): Promise<string | null> {
    const since = Math.floor((Date.now() - CHECKOUT_LOOKBACK_MS) / 1000);
    const sessions = await stripe.checkout.sessions.list({ customer, created: { gte: since }, limit: 20 });
    for (const session of sessions.data) {
      if (session.mode !== "subscription" || session.metadata?.kind !== "subscription") continue;
      if (session.status === "complete") {
        const subscriptionId = stripeId(session.subscription);
        if (!subscriptionId || subscriptionId === knownSubscriptionId) continue;
        const subscription = await stripe.subscriptions.retrieve(subscriptionId).catch(() => null);
        if (subscription && liveOnStripe(subscription.status)) {
          throw new BadRequestException("Hai appena attivato l'abbonamento: la pagina si aggiorna tra pochi secondi. Ricaricala.");
        }
        continue;
      }
      if (session.status !== "open") continue;
      if (session.metadata?.plan === plan && session.url) return session.url;
      await stripe.checkout.sessions.expire(session.id).catch(() => undefined);
    }
    return null;
  }

  /**
   * Coupon Stripe "mese Base regalato" (una volta, IVA esclusa), creato al
   * primo uso con un id fisso: si toglie dal primo mese di Plus o Pro scelto
   * durante i mesi gratis.
   */
  private async freeBaseMonthCoupon(stripe: Stripe): Promise<string> {
    const amount = subscriptionTierInfo("BASE").priceEurCents;
    const id = `mese-base-gratis-${amount}`;
    try {
      await stripe.coupons.retrieve(id);
    } catch (error) {
      if (!(error instanceof Stripe.errors.StripeInvalidRequestError) || error.statusCode !== 404) throw error;
      await stripe.coupons.create({ id, amount_off: amount, currency: "eur", duration: "once", name: "Mese Base gratis" });
    }
    return id;
  }

  /**
   * Un passaggio di livello alla volta per abbonamento (collaudo
   * dell'8/11/2026, E3-02): due schede che cliccano insieme non pagano due
   * volte la quota. Un passaggio rimasto a metà da più di 2 minuti non blocca.
   */
  private async withUpgradeLock<T>(subscriptionRowId: string, run: () => Promise<T>): Promise<T> {
    const now = new Date();
    const claimed = await this.prisma.subscription.updateMany({
      where: { id: subscriptionRowId, OR: [{ upgradeStartedAt: null }, { upgradeStartedAt: { lt: new Date(now.getTime() - UPGRADE_LOCK_MS) } }] },
      data: { upgradeStartedAt: now },
    });
    if (claimed.count === 0) throw new ConflictException("Il passaggio di livello è già in corso: aspetta qualche secondo e ricarica la pagina.");
    try {
      return await run();
    } finally {
      await this.prisma.subscription.update({ where: { id: subscriptionRowId }, data: { upgradeStartedAt: null } }).catch(() => undefined);
    }
  }

  /**
   * Quota di passaggio rimasta a metà (E3-02). Pagata: si dà il livello
   * pagato e basta, senza farla pagare di nuovo. Non pagata (bozza, aperta):
   * si annulla. Restituisce il livello dato, o null se non c'era nulla da finire.
   */
  private async finishPendingUpgrade(
    stripe: Stripe,
    subscriptionRowId: string,
    stripeSubscriptionId: string,
    // Quota in attesa della conferma della banca da meno di un giorno: si tiene aperta
    // (per qualunque livello, o solo per quello scelto adesso) e se ne restituisce la pagina.
    keepOpenFor: SubscriptionTier | "ANY" | null = "ANY",
  ): Promise<{ given: SubscriptionTier | null; openUrl: string | null }> {
    const row = await this.prisma.subscription.findUnique({ where: { id: subscriptionRowId }, select: { upgradeInvoiceId: true } });
    if (!row?.upgradeInvoiceId) return { given: null, openUrl: null };
    const invoice = await stripe.invoices.retrieve(row.upgradeInvoiceId).catch((error: unknown) => {
      if (error instanceof Stripe.errors.StripeInvalidRequestError && error.code === "resource_missing") return null;
      throw error;
    });
    const paidPlan = SUBSCRIPTION_TIERS.find((t) => t.tier === invoice?.metadata?.plan)?.tier ?? null;
    let given: SubscriptionTier | null = null;
    if (invoice?.status === "paid" && paidPlan && invoice.metadata?.stripeSubscriptionId === stripeSubscriptionId) {
      const subscription = await stripe.subscriptions.retrieve(stripeSubscriptionId);
      const item = subscription.items.data[0];
      const current = this.priceOf(item?.price?.id);
      if (item && liveOnStripe(subscription.status) && current?.tier !== paidPlan) {
        await this.switchPrice(stripe, subscription.id, item.id, this.requirePrice(paidPlan, current?.interval ?? "MONTH"));
      }
      given = paidPlan;
    } else if (invoice?.status === "draft") {
      await stripe.invoices.del(invoice.id!).catch(() => undefined);
    } else if (invoice?.status === "open") {
      const young = invoice.created * 1000 > Date.now() - DAY_MS;
      if (young && invoice.hosted_invoice_url && (keepOpenFor === "ANY" || keepOpenFor === paidPlan)) {
        return { given: null, openUrl: invoice.hosted_invoice_url };
      }
      await stripe.invoices.voidInvoice(invoice.id!).catch(() => undefined);
    }
    await this.prisma.subscription.update({ where: { id: subscriptionRowId }, data: { upgradeInvoiceId: null } });
    return { given, openUrl: null };
  }

  /**
   * Rinnovo non pagato riprovato con la carta nuova (decisione di Luca del
   * 9/11/2026: dopo un giorno il profilo è in pausa finché non paga). Se
   * passa, `invoice.paid` toglie la pausa; se no, resta tutto com'è e Stripe
   * continua i suoi tentativi.
   */
  private async retryUnpaidRenewal(stripe: Stripe, customerId: string, paymentMethod: string): Promise<void> {
    const profile = await this.prisma.professionalProfile.findFirst({ where: { stripeCustomerId: customerId }, select: { id: true } });
    if (!profile) return;
    const row = await this.prisma.subscription.findUnique({ where: { professionalProfileId: profile.id }, select: { status: true, stripeSubscriptionId: true } });
    if (row?.status !== "PAST_DUE" || !row.stripeSubscriptionId) return;
    const open = await stripe.invoices.list({ customer: customerId, subscription: row.stripeSubscriptionId, status: "open", limit: 3 });
    for (const invoice of open.data) {
      try {
        await stripe.invoices.pay(invoice.id!, { payment_method: paymentMethod, off_session: true });
      } catch (error) {
        this.logger.warn(`Rinnovo ${invoice.id} non pagato neanche con la carta nuova: ${(error as Error).message}`);
      }
    }
  }

  /** Livello della quota pagata sulla pagina di Stripe (3D Secure), se è ancora quella in sospeso. */
  private async finishUpgradeAfterPayment(stripe: Stripe, stripeSubscriptionId: string, invoiceId: string): Promise<void> {
    const row = await this.prisma.subscription.findUnique({ where: { stripeSubscriptionId }, select: { id: true, upgradeInvoiceId: true } });
    if (!row || row.upgradeInvoiceId !== invoiceId) return;
    try {
      await this.withUpgradeLock(row.id, () => this.finishPendingUpgrade(stripe, row.id, stripeSubscriptionId));
    } catch (error) {
      // Passaggio in corso in questo momento o Stripe lento: lo finisce il controllo orario.
      this.logger.warn(`Livello della quota ${invoiceId} non ancora dato: ${(error as Error).message}`);
    }
  }

  private async upgradeTier(
    stripe: Stripe,
    professionalProfileId: string,
    stripeSubscriptionId: string,
    currentTier: SubscriptionTier | null,
    plan: SubscriptionTier,
    launched: boolean,
  ): Promise<SubscriptionCheckoutResult> {
    const row = await this.prisma.subscription.findUnique({ where: { professionalProfileId }, select: { id: true } });
    if (!row) throw new BadRequestException("Abbonamento non trovato: ricarica la pagina.");
    return this.withUpgradeLock(row.id, async () => {
      // Quota già pagata in un tentativo di prima: si finisce quello. In attesa
      // della conferma della banca per lo stesso livello: si riapre quella pagina.
      const { given: finished, openUrl } = await this.finishPendingUpgrade(stripe, row.id, stripeSubscriptionId, plan);
      if (openUrl) return { url: null, bankConfirmUrl: openUrl };
      if (finished && tierRank(finished) >= tierRank(plan)) return { url: null };
      const tier = finished ?? currentTier;
      if (tier === plan) throw new BadRequestException("È già il tuo livello.");
      if (tier && tierRank(plan) < tierRank(tier)) {
        throw new BadRequestException("Per tornare a Base usa \"Torna a Base\": vale dalla scadenza del mese pagato.");
      }
      return this.upgradeLocked(stripe, stripeSubscriptionId, plan, launched);
    });
  }

  private async upgradeLocked(stripe: Stripe, stripeSubscriptionId: string, plan: SubscriptionTier, launched: boolean): Promise<SubscriptionCheckoutResult> {
    const subscription = await stripe.subscriptions.retrieve(stripeSubscriptionId);
    const item = subscription.items.data[0];
    if (!item) throw new BadRequestException("Abbonamento Stripe senza voci: contattaci.");
    const interval = this.priceOf(item.price?.id)?.interval ?? "MONTH";
    const priceId = this.requirePrice(plan, interval);

    // Carta data e mesi gratis in corso: finisce la prova di Stripe adesso e
    // si paga subito il mese del nuovo livello meno il mese Base regalato.
    if (subscription.status === "trialing") {
      if (!launched) throw new BadRequestException("Plus e Pro si scelgono dal giorno del lancio: fino ad allora non c'è limite di lavori.");
      return this.upgradeNow(stripe, subscription, item, priceId, { trial_end: "now", discounts: [{ coupon: await this.freeBaseMonthCoupon(stripe) }] });
    }
    // Abbonamento pagato (decisione di Luca del 25/11/2026,
    // docs/changelog/2026-11-25-passaggio-di-livello.md): prezzo intero del
    // nuovo livello e mese nuovo da adesso, con i lavori da 0 e il rinnovo
    // spostato a oggi. Niente giorni scalati né quota su una fattura a parte.
    return this.upgradeNow(stripe, subscription, item, priceId, { billing_cycle_anchor: { type: "now" } });
  }

  /**
   * Nuovo livello pagato subito con un mese nuovo che parte adesso: nei mesi
   * gratis (prova finita adesso, sconto del mese Base) e con un abbonamento
   * pagato (ciclo che riparte adesso, prezzo intero). Il cambio resta "in
   * sospeso" su Stripe finché il pagamento non passa (`pending_if_incomplete`):
   * con una carta rifiutata non cambia niente; se la banca chiede la conferma
   * (3D Secure) il professionista conferma sulla pagina di Stripe e il cambio
   * si applica da solo al pagamento (`customer.subscription.updated`). Senza
   * conferma Stripe lo scarta dopo 23 ore. Il nuovo periodo di Stripe fa
   * ripartire anche il conto dei lavori (`usagePeriod`).
   */
  private async upgradeNow(
    stripe: Stripe,
    subscription: Stripe.Subscription,
    item: Stripe.SubscriptionItem,
    priceId: string,
    start: { trial_end?: "now"; billing_cycle_anchor?: { type: "now" }; discounts?: { coupon: string }[] },
  ): Promise<SubscriptionCheckoutResult> {
    // Stessa scelta ancora in attesa della banca (seconda scheda, doppio tocco): si riapre quella pagina.
    if (subscription.pending_update?.subscription_items?.some((i) => i.price?.id === priceId)) {
      const waiting = await this.bankConfirmationOf(stripe, subscription.latest_invoice);
      if (waiting) return { url: null, bankConfirmUrl: waiting };
    }
    // Il rinnovo annullato non può stare in un cambio in sospeso: si riaccende prima.
    if (subscription.cancel_at_period_end) {
      await stripe.subscriptions.update(subscription.id, { cancel_at_period_end: false });
    }
    let updated: Stripe.Subscription;
    try {
      updated = await stripe.subscriptions.update(subscription.id, {
        items: [{ id: item.id, price: priceId }],
        ...start,
        proration_behavior: "none",
        payment_behavior: "pending_if_incomplete",
      });
    } catch (error) {
      if (error instanceof Stripe.errors.StripeCardError) {
        throw new BadRequestException("Il pagamento non è andato a buon fine: controlla la carta e riprova.");
      }
      throw error;
    }
    if (!updated.pending_update) {
      await this.syncStripeSubscription(updated);
      return { url: null };
    }
    const confirmUrl = await this.bankConfirmationOf(stripe, updated.latest_invoice);
    if (confirmUrl) return { url: null, bankConfirmUrl: confirmUrl };
    // Carta rifiutata: si scarta il cambio in sospeso rimettendo il livello di prima
    // (un aggiornamento con le voci lo toglie e annulla la sua fattura).
    await stripe.subscriptions
      .update(subscription.id, { items: [{ id: item.id, price: item.price.id }], proration_behavior: "none" })
      .catch((error: unknown) => this.logger.warn(`Cambio in sospeso non scartato (${subscription.id}): ${(error as Error).message}`));
    throw new BadRequestException("Il pagamento non è andato a buon fine: controlla la carta e riprova.");
  }

  /** Pagina di Stripe per confermare con la banca, se la fattura aspetta proprio quella conferma. */
  private async bankConfirmationOf(stripe: Stripe, latestInvoice: string | Stripe.Invoice | null): Promise<string | null> {
    const invoiceId = stripeId(latestInvoice);
    if (!invoiceId) return null;
    const invoice = await stripe.invoices.retrieve(invoiceId);
    if (invoice.status !== "open" || !invoice.hosted_invoice_url) return null;
    const payments = await stripe.invoicePayments.list({ invoice: invoiceId, limit: 3 });
    for (const row of payments.data) {
      const intentId = row.payment?.type === "payment_intent" ? stripeId(row.payment.payment_intent) : null;
      if (!intentId) continue;
      const intent = await stripe.paymentIntents.retrieve(intentId);
      if (intent.status === "requires_action") return invoice.hosted_invoice_url;
    }
    return null;
  }

  /** Nuovo livello sull'abbonamento Stripe, senza conguagli (la quota è già pagata). */
  private async switchPrice(stripe: Stripe, stripeSubscriptionId: string, itemId: string, priceId: string): Promise<{ url: null }> {
    const updated = await stripe.subscriptions.update(stripeSubscriptionId, {
      items: [{ id: itemId, price: priceId }],
      proration_behavior: "none",
      cancel_at_period_end: false,
    });
    await this.syncStripeSubscription(updated);
    return { url: null };
  }

  /** Annulla il rinnovo automatico: l'abbonamento resta attivo fino alla scadenza già pagata. */
  async setCancelAtPeriodEnd(userId: string, cancel: boolean): Promise<{ ok: true }> {
    const stripe = this.requireStripe();
    const profile = await this.requireMyProfile(userId);
    const current = await this.prisma.subscription.findUnique({ where: { professionalProfileId: profile.id } });
    const state = subscriptionState(current, new Date());
    if (!current?.stripeSubscriptionId || (state !== "ACTIVE" && state !== "PAST_DUE")) {
      throw new BadRequestException("Non hai un abbonamento attivo da " + (cancel ? "annullare." : "riattivare."));
    }
    const updated = await stripe.subscriptions.update(current.stripeSubscriptionId, { cancel_at_period_end: cancel });
    await this.syncStripeSubscription(updated);
    return { ok: true };
  }

  /**
   * "Torna a Base" da Plus o Pro (decisione di Luca del 29/10/2026,
   * docs/changelog/2026-10-29-offerta-mesi-gratis.md): il livello pagato
   * resta fino alla scadenza, poi riparte Base con i mesi gratis in attesa
   * (se ce ne sono) e infine Base mensile. Il rinnovo automatico resta acceso.
   */
  async setReturnToBase(userId: string, on: boolean): Promise<{ ok: true }> {
    const stripe = this.requireStripe();
    const profile = await this.requireMyProfile(userId);
    const current = await this.prisma.subscription.findUnique({ where: { professionalProfileId: profile.id } });
    const state = subscriptionState(current, new Date());
    const tier = current ? tierOfPlan(current.plan) : null;
    if (!current?.stripeSubscriptionId || (state !== "ACTIVE" && state !== "PAST_DUE") || !tier || tier === "BASE") {
      throw new BadRequestException("Torna a Base vale solo con Plus o Pro attivo.");
    }
    if (on && current.cancelAtPeriodEnd) {
      await this.syncStripeSubscription(await stripe.subscriptions.update(current.stripeSubscriptionId, { cancel_at_period_end: false }));
    }
    await this.prisma.subscription.update({ where: { id: current.id }, data: { returnToBaseAt: on ? new Date() : null } });
    return { ok: true };
  }

  /**
   * Ogni 10 minuti: chi ha chiesto "Torna a Base" passa a Base poco prima
   * della scadenza del mese pagato, così Stripe non rinnova Plus o Pro. Con
   * mesi gratis in attesa Base parte con quei mesi di prova da adesso (e il
   * periodo dei lavori riparte da 0), altrimenti al rinnovo paga Base.
   */
  @ScheduledJob(CronExpression.EVERY_10_MINUTES, { catchUpWithinMs: 60 * 60_000 })
  async runReturnToBase(now = new Date()): Promise<void> {
    if (!this.stripe) return;
    const rows = await this.prisma.subscription.findMany({
      where: {
        returnToBaseAt: { not: null },
        status: { in: ["ACTIVE", "PAST_DUE"] },
        stripeSubscriptionId: { not: null },
        currentPeriodEnd: { lte: new Date(now.getTime() + RETURN_TO_BASE_LEAD_MS) },
      },
    });
    for (const row of rows) {
      try {
        const subscription = await this.stripe.subscriptions.retrieve(row.stripeSubscriptionId!);
        const item = subscription.items.data[0];
        if (!item || subscription.status === "canceled") {
          await this.prisma.subscription.update({ where: { id: row.id }, data: { returnToBaseAt: null } });
          continue;
        }
        const waiting = row.freeMonthsWaiting;
        const trialEnd = waiting > 0 ? Math.floor((now.getTime() + waiting * TRIAL_DAYS * DAY_MS) / 1000) : undefined;
        const updated = await this.stripe.subscriptions.update(
          subscription.id,
          {
            items: [{ id: item.id, price: this.requirePrice("BASE", "MONTH") }],
            proration_behavior: "none",
            cancel_at_period_end: false,
            ...(trialEnd ? { trial_end: trialEnd } : {}),
          },
          { idempotencyKey: `return-to-base-${row.id}-${row.returnToBaseAt!.getTime()}` },
        );
        await this.prisma.subscription.update({ where: { id: row.id }, data: { returnToBaseAt: null } });
        await this.syncStripeSubscription(updated);
      } catch (error) {
        this.logger.error(`Ritorno a Base non riuscito per ${row.id}`, error as Error);
      }
    }
  }

  async createBoostCheckout(userId: string, boostType: string) {
    const stripe = this.requireStripe();
    const profile = await this.requireMyProfile(userId);

    const priceEurCents = BOOST_PRICES_EUR_CENTS[boostType];
    if (!priceEurCents) {
      throw new BadRequestException("Tipo di pacchetto visibilità non valido.");
    }
    await this.refuseAbroad(profile.id);
    const customer = await this.ensureCustomer(stripe, profile);

    // Una sola pagina per lo stesso pacchetto, anche da due schede insieme
    // (docs/changelog/2026-12-11-acconto-una-pagina-sola.md).
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`boost-checkout:${profile.id}`}))`;
        const reused = await this.reuseBoostCheckout(stripe, customer, boostType);
        if (reused) return { url: reused };
        return this.openBoostCheckout(stripe, customer, profile.id, boostType, priceEurCents);
      },
      { timeout: 30_000, maxWait: 30_000 },
    );
  }

  /** Giorni del pacchetto nuovo: da oggi, o dalla fine dell'ultimo pacchetto uguale ancora attivo. */
  async nextBoostPeriod(professionalProfileId: string, type: "BOOST_LOCALE" | "BADGE_REPUTAZIONE" | "STORIA_SUCCESSO", now: Date = new Date()): Promise<{ startsAt: Date; endsAt: Date }> {
    const last = await this.prisma.visibilityBoost.findFirst({
      where: { professionalProfileId, type, status: "ACTIVE", endsAt: { gt: now } },
      orderBy: { endsAt: "desc" },
      select: { endsAt: true },
    });
    const startsAt = last?.endsAt ?? now;
    const endsAt = new Date(startsAt);
    endsAt.setDate(endsAt.getDate() + BOOST_DURATION_DAYS);
    return { startsAt, endsAt };
  }

  /**
   * Pagina dello stesso pacchetto già aperta nelle ultime 24 ore: si riapre
   * quella. Pagata ma non ancora arrivata al sito: lo diciamo invece di farla
   * pagare di nuovo (docs/changelog/2026-12-11-acconto-una-pagina-sola.md).
   */
  private async reuseBoostCheckout(stripe: Stripe, customer: string, boostType: string): Promise<string | null> {
    const since = Math.floor((Date.now() - CHECKOUT_LOOKBACK_MS) / 1000);
    const sessions = await stripe.checkout.sessions.list({ customer, created: { gte: since }, limit: 20 });
    for (const session of sessions.data) {
      if (session.metadata?.kind !== "boost" || session.metadata?.boostType !== boostType) continue;
      if (session.status === "open" && session.url) return session.url;
      if (session.status === "complete" && session.payment_status === "paid") {
        const paymentIntent = stripeId(session.payment_intent);
        const recorded = paymentIntent ? await this.prisma.visibilityBoost.findFirst({ where: { stripePaymentId: paymentIntent }, select: { id: true } }) : null;
        if (!recorded) throw new BadRequestException("Hai appena comprato questo pacchetto: tra pochi secondi lo vedi attivo. Ricarica la pagina.");
      }
    }
    return null;
  }

  private async openBoostCheckout(stripe: Stripe, customer: string, professionalProfileId: string, boostType: string, priceEurCents: number): Promise<{ url: string | null }> {
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      ...EUR_ONLY,
      line_items: [
        {
          price_data: {
            currency: "eur",
            unit_amount: priceEurCents,
            product_data: { name: `Pacchetto visibilità: ${boostType}` },
          },
          quantity: 1,
        },
      ],
      customer,
      success_url: `${this.frontendUrl()}/dashboard?boost=attivato`,
      cancel_url: `${this.frontendUrl()}/dashboard`,
      metadata: { kind: "boost", boostType, professionalProfileId },
      // Niente fattura di Stripe: la fattura elettronica la emettiamo noi al
      // pagamento (docs/CHANGELOG.md §378), una ricevuta di Stripe in più
      // sembrerebbe un secondo documento fiscale.
    });

    return { url: session.url };
  }

  /**
   * Verifica la firma Stripe e applica gli effetti dell'evento una sola volta
   * per event.id (docs/CHANGELOG.md §170): l'evento viene prenotato in
   * `stripe_webhook_events` prima di toccare i dati.
   * - già elaborato → risposta 200 senza rifare nulla;
   * - in lavorazione (consegna doppia contemporanea) → 409, Stripe riprova più tardi;
   * - errore durante l'elaborazione → prenotazione cancellata, così il nuovo tentativo di Stripe la rifà.
   */
  async handleWebhookEvent(rawBody: Buffer, signature: string) {
    const stripe = this.requireStripe();
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!webhookSecret) {
      throw new BadRequestException("STRIPE_WEBHOOK_SECRET non configurato.");
    }

    const event = this.verifiedEvent(stripe, rawBody, signature, webhookSecret);

    try {
      await this.prisma.stripeWebhookEvent.create({ data: { id: event.id, type: event.type } });
    } catch (err) {
      if ((err as { code?: string }).code !== "P2002") throw err;
      const existing = await this.prisma.stripeWebhookEvent.findUnique({ where: { id: event.id } });
      if (existing?.processedAt) return { received: true, duplicate: true };
      throw new ConflictException("Evento Stripe già in lavorazione.");
    }

    try {
      await this.applyWebhookEvent(stripe, event);
    } catch (err) {
      await this.prisma.stripeWebhookEvent.delete({ where: { id: event.id } }).catch(() => undefined);
      throw err;
    }
    await this.prisma.stripeWebhookEvent.update({ where: { id: event.id }, data: { processedAt: new Date() } });
    return { received: true };
  }

  /**
   * Due endpoint Stripe arrivano qui (docs/CHANGELOG.md §236), ognuno con la
   * sua chiave di firma: quello del nostro account (`STRIPE_WEBHOOK_SECRET`)
   * e quello Connect per gli eventi degli account dei professionisti, come
   * `account.updated` (`STRIPE_CONNECT_WEBHOOK_SECRET`). Firma non valida → 400.
   */
  private verifiedEvent(stripe: Stripe, rawBody: Buffer, signature: string, webhookSecret: string): Stripe.Event {
    const secrets = [webhookSecret, process.env.STRIPE_CONNECT_WEBHOOK_SECRET].filter((secret): secret is string => Boolean(secret));
    for (const secret of secrets) {
      try {
        return stripe.webhooks.constructEvent(rawBody, signature, secret);
      } catch (err) {
        if (!(err instanceof Stripe.errors.StripeSignatureVerificationError)) throw err;
      }
    }
    throw new BadRequestException("Firma Stripe non valida.");
  }

  private async applyWebhookEvent(stripe: Stripe, event: Stripe.Event): Promise<void> {
    // Con i metodi di pagamento lenti (addebito SEPA, bonifico) il Checkout si
    // chiude prima che i soldi arrivino (`payment_status: "unpaid"`): si
    // attiva solo a pagamento riuscito, con `async_payment_succeeded`.
    if (event.type === "checkout.session.async_payment_failed") {
      const session = event.data.object as Stripe.Checkout.Session;
      this.logger.warn(`Pagamento non riuscito per il Checkout ${session.id} (${session.metadata?.kind ?? "?"}).`);
      return;
    }
    if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.payment_status === "unpaid") return;
      const metadata = session.metadata ?? {};

      if (metadata.kind === "subscription" && metadata.professionalProfileId && metadata.plan && !(await this.cancelIfDuplicate(stripe, session, metadata.professionalProfileId))) {
        const billingInterval = metadata.interval === "YEAR" ? "YEAR" : "MONTH";
        await this.prisma.subscription.upsert({
          where: { professionalProfileId: metadata.professionalProfileId },
          update: {
            plan: metadata.plan as SubscriptionTier,
            status: "ACTIVE",
            canceledAt: null,
            billingInterval,
            stripeSubscriptionId: typeof session.subscription === "string" ? session.subscription : undefined,
          },
          create: {
            professionalProfileId: metadata.professionalProfileId,
            plan: metadata.plan as SubscriptionTier,
            status: "ACTIVE",
            billingInterval,
            stripeSubscriptionId: typeof session.subscription === "string" ? session.subscription : undefined,
          },
        });
        if (typeof session.subscription === "string") {
          await this.syncStripeSubscription(await stripe.subscriptions.retrieve(session.subscription));
        }
        // La riga del pagamento la scrive `invoice.paid`, solo se c'è un addebito (E3-09).
      }

      // Quota pagata per un livello superiore durante il periodo gratuito
      // (docs/CHANGELOG.md §162, §361): il nuovo prezzo vale dal primo rinnovo,
      // con il rinnovo già scelto (mensile o annuale).
      if (metadata.kind === "tier_upgrade" && metadata.professionalProfileId && metadata.stripeSubscriptionId && metadata.plan) {
        const subscription = await stripe.subscriptions.retrieve(metadata.stripeSubscriptionId);
        const item = subscription.items.data[0];
        if (item) {
          const interval = metadata.interval === "YEAR" ? "YEAR" : (this.priceOf(item.price?.id)?.interval ?? "MONTH");
          await this.switchPrice(stripe, subscription.id, item.id, this.requirePrice(metadata.plan as SubscriptionTier, interval));
        }
        await this.prisma.payment.create({
          data: {
            professionalProfileId: metadata.professionalProfileId,
            type: "SUBSCRIPTION",
            amountEurCents: session.amount_total ?? 0,
            status: "SUCCEEDED",
            stripePaymentIntentId: typeof session.payment_intent === "string" ? session.payment_intent : undefined,
          },
        });
      }

      // Pagamento del lavoro (acconto o saldo, docs/CHANGELOG.md §168) —
      // distinto dai casi sopra, dove è il professionista che paga Manovia:
      // qui il cliente paga il lavoro, i soldi restano bloccati sul conto
      // Stripe del professionista e la commissione è la trattenuta (§249).
      if (metadata.kind === "quote_deposit") {
        await this.bookingsService.confirmQuoteDeposit(session);
      }
      if (metadata.kind === "job_payment") {
        await this.jobPaymentsService.handleManoviaCheckoutCompleted(session);
      }

      if (metadata.kind === "boost" && metadata.professionalProfileId && metadata.boostType) {
        const boostType = metadata.boostType as "BOOST_LOCALE" | "BADGE_REPUTAZIONE" | "STORIA_SUCCESSO";
        // Pacchetto comprato con lo stesso ancora attivo: parte quando finisce
        // l'altro, così non si pagano due volte gli stessi giorni
        // (docs/changelog/2026-12-11-acconto-una-pagina-sola.md).
        const { startsAt, endsAt } = await this.nextBoostPeriod(metadata.professionalProfileId, boostType);
        await this.prisma.visibilityBoost.create({
          data: {
            professionalProfileId: metadata.professionalProfileId,
            type: boostType,
            status: "ACTIVE",
            startsAt,
            endsAt,
            stripePaymentId: typeof session.payment_intent === "string" ? session.payment_intent : undefined,
          },
        });
        await this.prisma.payment.create({
          data: {
            professionalProfileId: metadata.professionalProfileId,
            type: "VISIBILITY_BOOST",
            amountEurCents: session.amount_total ?? 0,
            status: "SUCCEEDED",
            stripePaymentIntentId: typeof session.payment_intent === "string" ? session.payment_intent : undefined,
          },
        });
        await this.invoicesService.issueForBoostCheckout(session, metadata.professionalProfileId, `Pacchetto di visibilità ${metadata.boostType}, ${BOOST_DURATION_DAYS} giorni`);
      }
    }

    // Sincronizza lo stato di onboarding Stripe Connect (CLAUDE.md §88):
    // Stripe emette questo evento ad ogni cambiamento di requirements/
    // charges_enabled/payouts_enabled durante e dopo l'onboarding guidato.
    // Arriva dall'endpoint Connect. Lo stato vero si rilegge con le API
    // Accounts v2 (trasferimenti attivi), non dai vecchi campi v1.
    if (event.type === "account.updated") {
      const account = event.data.object as Stripe.Account;
      await this.professionalFiscalService.refreshStripeConnectStatus(account.id);
      // Dati bancari sistemati dopo un bonifico non riuscito: si riprova subito (§249).
      await this.jobPaymentsService.retryPayoutsForAccount(account.id);
    }

    // Il professionista ha aggiunto o cambiato il conto bancario su Stripe
    // (§249): si rilegge lo stato del conto e si riprovano i bonifici in sospeso.
    if ((event.type === "account.external_account.created" || event.type === "account.external_account.updated") && event.account) {
      await this.professionalFiscalService.refreshStripeConnectStatus(event.account);
      await this.jobPaymentsService.retryPayoutsForAccount(event.account);
    }

    // Bonifico dal conto Stripe del professionista alla sua banca (docs/CHANGELOG.md
    // §249): arriva dall'endpoint Connect, come `account.updated`.
    if (event.type === "payout.paid" || event.type === "payout.failed" || event.type === "payout.canceled") {
      await this.jobPaymentsService.handlePayoutEvent(event.data.object as Stripe.Payout);
    }

    // Soldi del professionista diventati disponibili su Stripe (docs/CHANGELOG.md
    // §249): i bonifici già sbloccati partono subito invece che al giro orario.
    // I bonifici non riusciti aspettano invece che sistemi i dati bancari.
    if (event.type === "balance.available" && event.account) {
      await this.jobPaymentsService.retryPayoutsForAccount(event.account, { skipFailed: true });
    }

    // Contestazione in banca (chargeback, docs/CHANGELOG.md §236).
    if (event.type === "charge.dispute.created" || event.type === "charge.dispute.updated" || event.type === "charge.dispute.closed") {
      const dispute = event.data.object as Stripe.Dispute;
      const jobPayment = await this.jobPaymentsService.handleStripeDispute(dispute);
      // Pagamento di un lavoro (sta sul conto del professionista) non ancora
      // registrato: la contestazione è arrivata prima della conferma del
      // pagamento. Errore, così Stripe rimanda l'avviso più tardi.
      if (!jobPayment && event.account) throw new ServiceUnavailableException("Contestazione su un pagamento non ancora registrato: riprovare più tardi.");
      // Abbonamento o pacchetto di visibilità contestato: solo avviso al team.
      if (!jobPayment && (event.type === "charge.dispute.created" || event.type === "charge.dispute.closed")) {
        await this.jobPaymentsService.notifyFinanceAdmins("ADMIN_STRIPE_DISPUTE", { amountEurCents: dispute.amount, status: dispute.status, bookingId: null });
      }
    }
    // Rimborso rimasto in attesa di fondi sul conto del professionista,
    // arrivato al cliente o non riuscito (§269): dall'endpoint Connect.
    if (event.type === "refund.updated" || event.type === "refund.failed") {
      await this.jobPaymentsService.handleRefundUpdated(event.data.object as Stripe.Refund, event.account);
    }
    // Rimborso fatto fuori dal sito (Dashboard di Stripe): si registra sul lavoro.
    if (event.type === "charge.refunded") {
      await this.jobPaymentsService.handleChargeRefunded(event.data.object as Stripe.Charge, event.account);
      // Sul nostro conto (abbonamento, quota, pacchetto): nota di credito collegata alla fattura (collaudo dell'08/11/2026, E5-06).
      if (!event.account) await this.creditNoteForRefund(stripe, event.data.object as Stripe.Charge);
    }
    // Saldo addebitato sulla carta salvata con l'acconto (§267).
    if (event.type === "payment_intent.succeeded") {
      await this.jobPaymentsService.handleAutoBalanceSucceeded(event.data.object as Stripe.PaymentIntent);
    }
    // Cifra contestata tolta dal nostro conto o restituita (§267): si riprende
    // subito dai soldi bloccati del professionista e gli torna se si vince.
    if (event.type === "charge.dispute.funds_withdrawn" || event.type === "charge.dispute.funds_reinstated") {
      const handled = await this.jobPaymentsService.handleStripeDisputeFunds(event.data.object as Stripe.Dispute, event.type === "charge.dispute.funds_withdrawn" ? "withdrawn" : "reinstated");
      if (!handled && event.account) throw new ServiceUnavailableException("Contestazione su un pagamento non ancora registrato: riprovare più tardi.");
    }

    // Carta cambiata dal portale con un rinnovo non pagato: si riprova subito,
    // così chi è in pausa per il rinnovo torna visibile senza aspettare Stripe.
    if (event.type === "customer.updated") {
      const customer = event.data.object as Stripe.Customer;
      const previous = (event.data.previous_attributes ?? {}) as { invoice_settings?: unknown };
      const method = stripeId(customer.invoice_settings?.default_payment_method);
      if (previous.invoice_settings !== undefined && method) await this.retryUnpaidRenewal(stripe, customer.id, method);
    }

    // Quota di passaggio pagata dopo la conferma della banca (3D Secure): il livello cambia adesso.
    if (event.type === "invoice.paid") {
      const invoice = event.data.object as Stripe.Invoice;
      const upgradeOf = invoice.metadata?.kind === "tier_upgrade_fee" ? invoice.metadata.stripeSubscriptionId : undefined;
      if (upgradeOf) await this.finishUpgradeAfterPayment(stripe, upgradeOf, invoice.id!);
    }

    // Ciclo di vita dell'abbonamento (docs/CHANGELOG.md §161-§162): rinnovo
    // pagato o non riuscito, cambio di livello, annullamento, fine.
    if (event.type === "invoice.payment_failed" || event.type === "invoice.paid") {
      const invoice = event.data.object as Stripe.Invoice;
      // Abbonamento, rinnovo o quota di passaggio pagati: la nostra fattura (§378).
      // Con la carta dell'abbonamento in quel momento, per "Pagamento" nel PDF (docs/changelog/2026-11-26-pdf-puliti.md).
      const paymentCard = event.type === "invoice.paid" && (invoice.amount_paid ?? 0) > 0 ? await this.savedCard(typeof invoice.customer === "string" ? invoice.customer : (invoice.customer?.id ?? null), invoiceSubscriptionId(invoice)) : null;
      const invoiceIssued =
        event.type === "invoice.paid"
          ? await this.invoicesService.issueForStripeInvoice(invoice, (priceId) => this.priceOf(priceId), { alertSkipped: true, paymentCard: paymentCard ? { brand: paymentCard.brand, last4: paymentCard.last4 } : null })
          : false;
      const stripeSubscriptionId = invoiceSubscriptionId(invoice);
      const renewal = invoice.billing_reason === "subscription_cycle";
      // Pagamento che non è un rinnovo (livello scelto, quota di passaggio): avviso nella
      // campanella e per email, con dove trovare la fattura (collaudo E-13).
      const duplicate = stripeSubscriptionId ? await this.isDuplicateSubscription(stripeSubscriptionId) : false;
      if (event.type === "invoice.paid" && !renewal && (invoice.amount_paid ?? 0) > 0 && !duplicate) {
        await this.notifySubscriptionPaid(invoice, stripeSubscriptionId, invoiceIssued);
      }
      // Una riga per ogni addebito riuscito dell'abbonamento (collaudo dell'8/11/2026, E3-09):
      // livello scelto, rinnovo, Plus o Pro nei mesi gratis, quota di passaggio. Mai le carte date a 0 €.
      if (event.type === "invoice.paid" && (invoice.amount_paid ?? 0) > 0 && (stripeSubscriptionId || invoice.metadata?.kind === "tier_upgrade_fee")) {
        const professionalProfileId = await this.profileIdOfInvoice(invoice, stripeSubscriptionId);
        if (professionalProfileId) {
          await this.prisma.payment.create({
            data: { professionalProfileId, type: "SUBSCRIPTION", amountEurCents: invoice.amount_paid, status: "SUCCEEDED" },
          });
        }
      }
      if (stripeSubscriptionId) {
        const periodEnd = invoice.lines?.data?.[0]?.period?.end;
        const customerId = typeof invoice.customer === "string" ? invoice.customer : (invoice.customer?.id ?? null);
        await this.subscriptionsService.onInvoice(stripeSubscriptionId, {
          paid: event.type === "invoice.paid",
          renewal,
          amountEurCents: invoice.amount_paid ?? 0,
          nextPeriodEnd: periodEnd ? new Date(periodEnd * 1000) : null,
          invoiceIssued,
          // Riepilogo nell'email del rinnovo: si legge da Stripe solo per i rinnovi pagati.
          ...(renewal && event.type === "invoice.paid" ? await this.receiptExtras(invoice, customerId, stripeSubscriptionId) : {}),
        });
      }
    }
    if (
      event.type === "customer.subscription.created" ||
      event.type === "customer.subscription.updated" ||
      event.type === "customer.subscription.deleted"
    ) {
      await this.syncStripeSubscription(event.data.object as Stripe.Subscription);
    }
  }
}
