import { BadRequestException, ForbiddenException, Inject, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { CronExpression } from "@nestjs/schedule";
import Stripe from "stripe";
import type { Prisma, PrismaClient } from "@professionisti/database";
import {
  BANK_DISPUTE_OPEN_STATUSES,
  BANK_DISPUTE_PRO_REMINDER_DAYS,
  BANK_DISPUTE_REMINDER_DAYS,
  accountDebitGrossEurCents,
  estimatedCardFeeEurCents,
  ONLINE_LONG_HOLD_ALERT_DAYS,
  ONLINE_RELEASE_DAYS,
  onlineApplicationFeeHoldEurCents,
  onlineFeeWithVatEurCents,
  BALANCE_AUTO_CHARGE_WAIT_HOURS,
  balanceAutoChargeAllowed,
  balanceReminderAt,
  jobIssueDeadlineOutOfNight,
  completionDeviation,
  quotedWithAcceptedExtras,
  endOfItalianDayFrom,
  onlineBalanceDueEurCents,
  onlineTargetEurCents,
  onlineCanRelease,
  onlinePayoutEurCents,
  splitVatEurCents,
  vatOnEurCents,
  type JobPaymentOnlineStage,
  keptDepositEurCents,
  MAX_KEPT_DEPOSIT_PERCENT,
} from "@professionisti/shared";
import { PRISMA } from "../prisma/prisma.module";
import { AuditLogService } from "../audit-log/audit-log.service";
import { NotificationsService } from "../notifications/notifications.service";
import { readStripeConnectStatus } from "../professional-fiscal/stripe-connect-status";
import { ScheduledJob } from "../common/scheduled-job";

const DAY_MS = 24 * 60 * 60 * 1000;
const OPEN_ISSUE_STATUSES = ["CHAT", "OPEN"];
// Esiti finali di una contestazione in banca (Stripe Dispute.status).
const CLOSED_DISPUTE_STATUSES = ["won", "lost", "warning_closed", "prevented"];

// Motivi di contestazione in banca che dipendono dal lavoro (non arrivato o
// non conforme): persa, anche la commissione di Stripe è a carico del
// professionista (§267). Frode, doppio addebito e simili restano a noi.
const PROFESSIONAL_FAULT_DISPUTE_REASONS = ["product_not_received", "product_unacceptable"];
// Commissione di Stripe su una contestazione se non si legge dall'evento.
const STRIPE_DISPUTE_FEE_EUR_CENTS = 2000;

/** Riga dell'estratto per una trattenuta restituita, senza i dettagli interni del motivo. */
function feeReturnLabel(reason: string): string {
  if (reason.startsWith("Conguaglio")) return "Trattenuta restituita: importo finale più basso";
  if (reason.startsWith("Rimborso")) return "Trattenuta restituita: rimborso al cliente";
  if (reason.startsWith("Contestazione")) return "Trattenuta restituita: contestazione in banca";
  return "Trattenuta restituita";
}

/**
 * Commissione di Stripe che la contestazione ha preso dal saldo del conto
 * dove è nato l'addebito: somma delle commissioni dei suoi movimenti (20 €
 * per riceverla, mai restituita; quella per rispondere torna se si vince).
 */
function disputeStripeFeeEurCents(dispute: Stripe.Dispute): number {
  return Math.max(0, (dispute.balance_transactions ?? []).reduce((sum, bt) => sum + bt.fee, 0));
}

/** Somma delle commissioni delle contestazioni salvate in `disputeFees`. */
function disputeFeesTotal(value: Prisma.JsonValue | undefined): number {
  return Object.values(disputeFundsOf(value)).reduce((sum, cents) => sum + Math.max(0, cents), 0);
}

/** Commissione di Stripe sulla contestazione, ribaddebitata con l'IVA (§378). */
function disputeFeeWithVatEurCents(dispute: Stripe.Dispute): number {
  const fee = (dispute.balance_transactions ?? []).reduce((sum, bt) => sum + Math.max(0, bt.fee), 0) || STRIPE_DISPUTE_FEE_EUR_CENTS;
  return fee + vatOnEurCents(fee);
}

// Il bonifico non riuscito si riprova una volta al giorno (dati bancari da sistemare).
const PAYOUT_RETRY_AFTER_FAILURE_MS = DAY_MS;

/** Dati di un addebito Stripe utili al flusso dei soldi. */
type ChargeInfo = {
  fee: number;
  chargeId: string | null;
  /** Conto Stripe del professionista se l'addebito è sul suo conto (a destinazione §249 o diretto §268). */
  destination: string | null;
  /** Addebito nato direttamente sul conto del professionista (§268). */
  direct: boolean;
  /** Trattenuta della piattaforma (application fee) sull'addebito. */
  applicationFeeAmount: number;
  /** Carta salvata per addebitare da sola il saldo (§267), se il cliente l'ha salvata. */
  savedCard: { customerId: string; paymentMethodId: string } | null;
  /** Carta usata, per la conferma del pagamento al cliente ("Visa •••• 4242"). */
  card: { brand: string; last4: string; wallet: string | null } | null;
};

/**
 * Salvataggio della carta all'acconto, per addebitare il saldo da solo alla
 * chiusura del lavoro (decisione dell'utente, §267). Solo quando anche il
 * saldo si paga online.
 */
function saveCardForBalance(enabled: boolean, recurring = false, withStages = false) {
  if (!enabled) return { session: {}, intent: {} };
  return {
    session: {
      customer_creation: "always" as const,
      // Lavoro ricorrente (docs/changelog/2026-11-09-lavori-ricorrenti.md): la stessa carta paga anche le visite dopo.
      custom_text: {
        submit: {
          message: withStages
            ? "Le tappe e il resto del prezzo li paghi con questa carta, in automatico: ogni tappa quando la confermi o dopo 48 ore da \"Tappa finita\", il resto quando il professionista segna il lavoro come terminato. Mai più del prezzo massimo del preventivo."
            : recurring
            ? "Il resto del prezzo e ogni visita dopo la prima li paghi con questa carta, in automatico, quando il professionista chiude la visita. Mai più del prezzo massimo del preventivo a visita."
            : "Il resto del prezzo lo paghi con questa carta, in automatico, quando il professionista segna il lavoro come terminato. Mai più del prezzo massimo del preventivo; se il prezzo finale è sopra il prezzo più basso hai 48 ore per segnalare un problema prima dell'addebito.",
        },
      },
    },
    intent: { setup_future_usage: "off_session" as const },
  };
}

/** Pagamento del lavoro che contiene questo addebito: acconto, saldo o una tappa (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md). */
function jobPaymentIntentWhere(paymentIntentId: string | null | undefined): Prisma.JobPaymentWhereInput[] {
  return [{ stripePaymentIntentId: paymentIntentId }, { balancePaymentIntentId: paymentIntentId }, { stages: { some: { stripePaymentIntentId: paymentIntentId } } }];
}

/** Opzioni Stripe per operare sul conto del professionista (addebito diretto, §268). */
function onAccount(stripeAccount: string | null | undefined): Stripe.RequestOptions {
  return stripeAccount ? { stripeAccount } : {};
}

/** Conto su cui è nato un pagamento del lavoro: quello del professionista con l'addebito diretto, altrimenti la piattaforma. */
function chargeAccount(jp: { stripeDirectCharge: boolean; stripeDestinationAccountId: string | null }): string | null {
  return jp.stripeDirectCharge ? jp.stripeDestinationAccountId : null;
}

function idOf(value: string | { id: string } | null | undefined): string | null {
  if (!value) return null;
  return typeof value === "string" ? value : value.id;
}

function eurAmount(entries: Array<{ amount: number; currency: string }> | undefined): number {
  return (entries ?? []).filter((entry) => entry.currency === "eur").reduce((sum, entry) => sum + entry.amount, 0);
}

function jsonObject(value: Prisma.JsonValue | undefined): Record<string, Prisma.JsonValue> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, Prisma.JsonValue>) : {};
}

/** Stato di ogni contestazione del lavoro (collaudo F-21); per i dati di prima quella salvata. */
function disputeStatusesOf(jp: { disputeStatuses?: Prisma.JsonValue; stripeDisputeId: string | null; stripeDisputeStatus: string | null }): Record<string, string> {
  const out: Record<string, string> = {};
  const value = jp.disputeStatuses;
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const [id, status] of Object.entries(value)) if (typeof status === "string") out[id] = status;
  }
  if (Object.keys(out).length === 0 && jp.stripeDisputeId) out[jp.stripeDisputeId] = jp.stripeDisputeStatus ?? "needs_response";
  return out;
}

/** Contestazione chiusa e già sistemata in `disputeFunds`. */
const DISPUTE_SETTLED = -1;

/** Cifra presa da ogni contestazione dai soldi del lavoro (collaudo F-21). */
function disputeFundsOf(value: Prisma.JsonValue | undefined): Record<string, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Record<string, number> = {};
  for (const [id, cents] of Object.entries(value)) if (typeof cents === "number") out[id] = cents;
  return out;
}

export function disputeOpen(jp: { stripeDisputeId: string | null; stripeDisputeStatus: string | null }): boolean {
  return !!jp.stripeDisputeId && !CLOSED_DISPUTE_STATUSES.includes(jp.stripeDisputeStatus ?? "");
}

/**
 * Soldi dei pagamenti online dei lavori (docs/CHANGELOG.md §168, §249, §268):
 * acconto e saldo pagati dal cliente con Stripe Checkout e addebitati
 * direttamente sul conto Stripe del professionista (direct charges di Stripe
 * Connect, header Stripe-Account, decisione dell'utente del 20/10/2026), mai
 * in custodia sul conto della piattaforma (decisione del 14/10/2026). Così
 * Stripe prende rimborsi e contestazioni dal saldo del professionista, non
 * dal nostro; se va in negativo li preleva dalla sua banca. La piattaforma
 * trattiene la trattenuta unica con l'IVA come application fee (§378: carta
 * e bonifici di Stripe li paghiamo noi). I bonifici dal conto Stripe del
 * professionista alla sua banca sono manuali: i soldi restano bloccati lì
 * finché il cliente non conferma il lavoro o per 7 giorni dalla chiusura
 * (Stripe li paga comunque dopo 90 giorni), poi il sito fa partire il
 * bonifico. Rimborsi al cliente (annullamenti, segnalazioni accolte,
 * differenza pagata in più) ripresi dal conto del professionista.
 *
 * I pagamenti registrati prima seguono il loro modello fino alla fine:
 * addebito a destinazione (§249, `stripeDirectCharge` false) o, con
 * `stripeDestinationAccountId` vuoto, custodia sulla piattaforma e
 * trasferimento allo sblocco.
 *
 * Modulo a parte, senza dipendenze da area admin o regole di commissione:
 * lo usano sia i pagamenti sia le segnalazioni, senza dipendenze circolari.
 * La commissione arriva già calcolata in `JobPayment.platformFeeEurCents`.
 */
/**
 * Suffisso dell'estratto conto per i pagamenti con carta: solo lettere,
 * cifre e spazi (Stripe rifiuta < > \ ' " *), almeno una lettera, al massimo
 * 10 caratteri perché prefisso e suffisso insieme stanno in 22.
 */
export function statementSuffix(businessName: string): string | null {
  const clean = businessName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9 ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 10)
    .trim();
  return /[A-Za-z]/.test(clean) ? clean.toUpperCase() : null;
}

/**
 * Sempre in euro (docs/changelog/2026-10-28-stripe-prova.md): con l'Adaptive
 * Pricing di Stripe un cliente con la carta o la connessione dall'estero paga
 * nella sua valuta, e importi, rimborsi e contestazioni non tornano più con i
 * centesimi di euro dei nostri conti.
 */
export const EUR_ONLY = { adaptive_pricing: { enabled: false } } as const;

/**
 * Solo carta (con Apple Pay e Google Pay, che sono carte), come per
 * l'abbonamento: Stripe proponeva anche Revolut Pay, iDEAL e Bancontact, che
 * confondono e non tengono la carta per il saldo
 * (docs/changelog/2026-11-08-prova-persone-simulate.md).
 */
/** Marca, ultime 4 cifre e portafoglio della carta, nelle colonne dell'acconto o del saldo. */
export function cardColumns(part: "deposit" | "balance", card: ChargeInfo["card"]): Record<string, string | null> {
  if (!card) return {};
  return part === "deposit"
    ? { depositCardBrand: card.brand, depositCardLast4: card.last4, depositCardWallet: card.wallet }
    : { balanceCardBrand: card.brand, balanceCardLast4: card.last4, balanceCardWallet: card.wallet };
}

// Dalla versione 2026-09-30 delle API Stripe rifiuta `payment_method_types`
// sul Checkout (errore 400): `allowed_payment_method_types` è il suo posto e
// filtra i metodi accesi in Dashboard tenendo solo la carta
// (docs/changelog/2026-11-20-stripe-23-nestjs-12.md).
export const CARD_ONLY: { allowed_payment_method_types: Stripe.Checkout.SessionCreateParams.AllowedPaymentMethodType[] } = {
  allowed_payment_method_types: ["card"],
};

@Injectable()
export class OnlineMoneyService {
  private readonly logger = new Logger(OnlineMoneyService.name);
  private readonly stripe: Stripe | null;

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly auditLogService: AuditLogService,
    private readonly notificationsService: NotificationsService,
  ) {
    this.stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;
  }

  private requireStripe(): Stripe {
    if (!this.stripe) {
      throw new BadRequestException("Il pagamento online non è disponibile in questo momento. Riprova più tardi o scegli il pagamento diretto.");
    }
    return this.stripe;
  }

  private frontendUrl(): string {
    return process.env.FRONTEND_URL ?? "http://localhost:3000";
  }

  /** Checkout Stripe per l'acconto o il saldo di un lavoro pagato online. */
  async createCheckout(clientUserId: string, bookingId: string, part: "deposit" | "balance"): Promise<{ url: string | null }> {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: { jobPayment: true, quote: { select: { guidedRequestId: true } }, professionalProfile: { select: { businessName: true } } },
    });
    if (!booking || booking.clientId !== clientUserId) throw new ForbiddenException("Questo lavoro non è tuo.");
    const jp = booking.jobPayment;
    if (!jp || jp.paymentMethod !== "MANOVIA") throw new BadRequestException("Per questo lavoro hai scelto il pagamento diretto al professionista.");
    if (booking.status === "CANCELED") throw new BadRequestException("Il lavoro è stato annullato.");

    let amount: number;
    if (part === "deposit") {
      if (jp.onlineStage !== "AWAITING_DEPOSIT" || !jp.depositEurCents) throw new BadRequestException("L'acconto risulta già pagato.");
      amount = jp.depositEurCents;
    } else {
      if (booking.finalAmountEurCents === null) throw new BadRequestException("Il saldo si paga quando il professionista segna il lavoro come terminato e scrive il prezzo finale.");
      // Col saldo diretto (§237) online si paga al massimo l'acconto: il resto va al professionista.
      amount = onlineBalanceDueEurCents(onlineTargetEurCents(booking.finalAmountEurCents, jp), jp.paidEurCents);
      // Dopo l'accredito il saldo si può ancora pagare se era rimasto scoperto (§168).
      const closed = jp.onlineStage === "REFUNDED" || (jp.onlineStage === "RELEASED" && !jp.balanceUnpaidAt);
      if (amount <= 0 || closed) {
        throw new BadRequestException(jp.balanceDirect ? "Il saldo lo paghi direttamente al professionista." : "Non c'è nessun saldo da pagare.");
      }
    }

    // Una sola pagina di pagamento per lo stesso acconto o saldo, anche da due
    // schede insieme (docs/changelog/2026-12-11-acconto-una-pagina-sola.md):
    // una richiesta alla volta per lavoro, la seconda riapre la pagina della prima.
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`job-checkout:${jp.id}`}))`;
        return this.openJobCheckout(booking, jp, part, amount);
      },
      { timeout: 30_000, maxWait: 30_000 },
    );
  }

  private async openJobCheckout(
    booking: { id: string; professionalProfileId: string; quote: { guidedRequestId: string } | null; professionalProfile: { businessName: string } },
    jp: NonNullable<Prisma.BookingGetPayload<{ include: { jobPayment: true } }>["jobPayment"]>,
    part: "deposit" | "balance",
    amount: number,
  ): Promise<{ url: string | null }> {
    const bookingId = booking.id;
    const back = booking.quote
      ? `${this.frontendUrl()}/le-mie-richieste?tab=lavori&open=${booking.quote.guidedRequestId}`
      : `${this.frontendUrl()}/le-mie-richieste?tab=lavori`;
    const suffix = statementSuffix(booking.professionalProfile.businessName);
    // Un acconto già pagato con un modello precedente (custodia sulla
    // piattaforma o addebito a destinazione) tiene lo stesso modello anche
    // per il saldo: un lavoro non mescola i modelli.
    const legacy = jp.paidEurCents > 0 && !jp.stripeDestinationAccountId;
    const viaDestination = jp.paidEurCents > 0 && !!jp.stripeDestinationAccountId && !jp.stripeDirectCharge;
    const account = legacy ? null : await this.professionalAccount(booking.professionalProfileId, { direct: !viaDestination });
    const direct = !!account && !viaDestination;
    const reused = await this.reuseJobCheckout(jp.id, part, amount, direct ? account : null);
    if (reused) return { url: reused };
    const saveCard = saveCardForBalance(part === "deposit" && !jp.balanceDirect && !!account);
    const metadata = { kind: "job_payment", part, jobPaymentId: jp.id, bookingId, ...(direct ? { stripeAccount: account } : {}) };
    const session = await this.requireStripe().checkout.sessions.create({
      mode: "payment",
      ...saveCard.session,
      ...EUR_ONLY,
      ...CARD_ONLY,
      line_items: [
        {
          price_data: {
            currency: "eur",
            unit_amount: amount,
            product_data: {
              name: `${part === "deposit" ? "Acconto" : "Saldo"} del lavoro con ${booking.professionalProfile.businessName}`,
            },
          },
          quantity: 1,
        },
      ],
      payment_intent_data: {
        ...(direct ? this.directChargeData(amount) : account ? { ...this.destinationChargeData(account, amount), transfer_group: bookingId } : { transfer_group: bookingId }),
        ...saveCard.intent,
        // Nome del professionista sull'estratto conto del cliente (docs/CHANGELOG.md §238): meno contestazioni "non riconosco l'addebito".
        ...(suffix ? { statement_descriptor_suffix: suffix } : {}),
        metadata,
      },
      success_url: `${back}&pagamento=completato`,
      cancel_url: back,
      metadata,
    }, onAccount(direct ? account : null));
    await this.prisma.jobPayment.update({ where: { id: jp.id }, data: { checkoutSessionId: session.id } });
    return { url: session.url };
  }

  /**
   * Pagina di acconto o saldo già aperta per lo stesso lavoro: da una seconda
   * scheda si riapre quella (docs/changelog/2026-12-11-acconto-una-pagina-sola.md).
   * Già pagata: lo diciamo. Importo o parte cambiati: la vecchia si chiude.
   */
  private async reuseJobCheckout(jobPaymentId: string, part: "deposit" | "balance" | "stage", amount: number, account: string | null, stageId?: string): Promise<string | null> {
    // Riletto a blocco preso: la pagina salvata dalla scheda che è passata prima.
    const now = await this.prisma.jobPayment.findUnique({
      where: { id: jobPaymentId },
      select: { checkoutSessionId: true, stripePaymentIntentId: true, balancePaymentIntentId: true },
    });
    if (!now?.checkoutSessionId) return null;
    const stripe = this.requireStripe();
    const previous = await stripe.checkout.sessions.retrieve(now.checkoutSessionId, {}, onAccount(account)).catch(() => null);
    if (!previous || previous.metadata?.jobPaymentId !== jobPaymentId) return null;
    const samePart = previous.metadata?.part === part && (part !== "stage" || previous.metadata?.stageId === stageId);
    // Pagata ma non ancora registrata (l'avviso di Stripe è in arrivo). Se è già
    // registrata, il controllo sull'importo dovuto ha già deciso che c'è altro da pagare.
    const paidIntent = idOf(previous.payment_intent);
    const recorded = !!paidIntent && (paidIntent === now.stripePaymentIntentId || paidIntent === now.balancePaymentIntentId);
    if (previous.status === "complete" && samePart && !recorded) {
      const what = part === "deposit" ? "l'acconto" : part === "balance" ? "il saldo" : "questa tappa";
      throw new BadRequestException(`Hai già pagato ${what}: tra pochi secondi lo vedi qui. Ricarica la pagina.`);
    }
    if (previous.status !== "open") return null;
    if (samePart && previous.amount_total === amount && previous.url) return previous.url;
    // Se intanto viene pagata, il pagamento doppio torna da solo al cliente.
    await stripe.checkout.sessions.expire(previous.id, {}, onAccount(account)).catch(() => undefined);
    return null;
  }

  /**
   * Checkout dell'acconto al momento dell'accettazione del preventivo
   * (docs/CHANGELOG.md §240): il lavoro non esiste ancora, nasce solo quando
   * Stripe conferma il pagamento (`BookingsService.confirmQuoteDeposit`).
   * Scade dopo un'ora: un pagamento così tardivo su un preventivo cambiato
   * nel frattempo verrebbe comunque rimborsato.
   */
  async createQuoteDepositCheckout(params: {
    clientUserId: string;
    quoteId: string;
    guidedRequestId: string;
    paymentMethod: string;
    amountEurCents: number;
    businessName: string;
    professionalProfileId: string;
    /** Preventivo di un lavoro ricorrente: la carta paga anche le visite dopo. */
    recurring?: boolean;
    /** Preventivo con le tappe (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md): la carta paga anche le tappe. */
    withStages?: boolean;
    /** Cosa leggeva il cliente su annullare e acconto (docs/changelog/2026-11-13-annullare-pagina-aperta.md). */
    seenCancellationPhase?: string;
    seenTermsAt?: string;
    /** Casella "Chiedo di iniziare prima dei 14 giorni" spuntata (docs/changelog/2026-12-23-ripensamento-14-giorni-accettazione.md). */
    earlyStartRequested?: boolean;
  }): Promise<{ url: string | null }> {
    const back = `${this.frontendUrl()}/le-mie-richieste?open=${params.guidedRequestId}`;
    const suffix = statementSuffix(params.businessName);
    const account = await this.professionalAccount(params.professionalProfileId, { direct: true });
    const metadata = {
      kind: "quote_deposit",
      quoteId: params.quoteId,
      clientUserId: params.clientUserId,
      paymentMethod: params.paymentMethod,
      stripeAccount: account,
      ...(params.seenCancellationPhase ? { seenCancellationPhase: params.seenCancellationPhase } : {}),
      ...(params.seenTermsAt ? { seenTermsAt: params.seenTermsAt } : {}),
      ...(params.earlyStartRequested ? { earlyStartRequested: "yes" } : {}),
    };
    // Due schede che premono "Accetta e paga" nello stesso istante: una alla
    // volta, così la seconda trova la pagina della prima e la riapre invece
    // di crearne un'altra (docs/changelog/2026-12-11-acconto-una-pagina-sola.md).
    // La pagina si crea su Stripe a blocco preso: poche centinaia di ms.
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`quote-deposit:${params.quoteId}`}))`;
        return this.openQuoteDepositCheckout(params, account, metadata, back, suffix);
      },
      { timeout: 30_000, maxWait: 30_000 },
    );
  }

  private async openQuoteDepositCheckout(
    params: Parameters<OnlineMoneyService["createQuoteDepositCheckout"]>[0],
    account: string,
    metadata: Record<string, string>,
    back: string,
    suffix: string | null,
  ): Promise<{ url: string | null }> {
    const reused = await this.reuseQuoteDepositCheckout(params, account);
    if (reused) return { url: reused };
    // Col saldo online la carta resta salvata per il saldo (§267); col saldo diretto (MIXED) no.
    const saveCard = saveCardForBalance(params.paymentMethod === "ONLINE", params.recurring, params.withStages);
    const session = await this.requireStripe().checkout.sessions.create({
      mode: "payment",
      ...saveCard.session,
      ...EUR_ONLY,
      ...CARD_ONLY,
      expires_at: Math.floor(Date.now() / 1000) + 60 * 60,
      line_items: [
        {
          price_data: {
            currency: "eur",
            unit_amount: params.amountEurCents,
            product_data: { name: `Acconto del lavoro con ${params.businessName}` },
          },
          quantity: 1,
        },
      ],
      payment_intent_data: {
        ...this.directChargeData(params.amountEurCents),
        ...saveCard.intent,
        ...(suffix ? { statement_descriptor_suffix: suffix } : {}),
        metadata,
      },
      // Il preventivo nell'indirizzo di ritorno: il sito chiede subito a
      // Stripe se è pagato, senza aspettare il webhook (collaudo 08/11, E3-06).
      success_url: `${back}&pagamento=completato&preventivo=${encodeURIComponent(params.quoteId)}`,
      cancel_url: back,
      metadata,
    }, onAccount(account));
    await this.prisma.quote.update({ where: { id: params.quoteId }, data: { depositCheckoutSessionId: session.id } });
    return { url: session.url };
  }

  /**
   * Pagina dell'acconto già aperta per lo stesso preventivo (collaudo I-02):
   * da una seconda scheda si riapre quella, così lo stesso acconto non si
   * paga due volte. Se è già pagata lo diciamo; se nel frattempo è cambiato
   * l'importo o il modo di pagare, la vecchia pagina si chiude.
   */
  private async reuseQuoteDepositCheckout(
    params: { quoteId: string; clientUserId: string; paymentMethod: string; amountEurCents: number; seenCancellationPhase?: string; earlyStartRequested?: boolean },
    account: string | null,
  ): Promise<string | null> {
    const quote = await this.prisma.quote.findUnique({ where: { id: params.quoteId }, select: { depositCheckoutSessionId: true } });
    if (!quote?.depositCheckoutSessionId) return null;
    const stripe = this.requireStripe();
    const previous = await stripe.checkout.sessions
      .retrieve(quote.depositCheckoutSessionId, { expand: ["payment_intent.latest_charge"] }, onAccount(account))
      .catch(() => null);
    if (!previous) return null;
    // Pagata e non rimborsata (un acconto rimborsato si può pagare di nuovo).
    const charge = typeof previous.payment_intent === "object" ? (previous.payment_intent?.latest_charge as Stripe.Charge | null) : null;
    if (previous.status === "complete" && previous.metadata?.clientUserId === params.clientUserId && !charge?.amount_refunded) {
      throw new BadRequestException("Hai già pagato l'acconto di questo preventivo: il lavoro si conferma tra pochi secondi. Ricarica la pagina.");
    }
    if (previous.status !== "open") return null;
    const same =
      previous.amount_total === params.amountEurCents &&
      previous.metadata?.paymentMethod === params.paymentMethod &&
      previous.metadata?.clientUserId === params.clientUserId &&
      // Il cliente ha riletto frasi diverse (pagina rimasta aperta): pagina di pagamento nuova.
      (previous.metadata?.seenCancellationPhase ?? "") === (params.seenCancellationPhase ?? "") &&
      (previous.metadata?.earlyStartRequested === "yes") === !!params.earlyStartRequested;
    if (same && previous.url) return previous.url;
    // Se intanto viene pagata, il pagamento doppio torna da solo al cliente.
    await stripe.checkout.sessions.expire(previous.id, {}, onAccount(account)).catch(() => undefined);
    return null;
  }

  /**
   * Pagina dell'acconto del preventivo pagata e non rimborsata, letta da
   * Stripe sul conto del professionista (collaudo 08/11, E3-06): serve a far
   * nascere il lavoro anche se l'avviso di Stripe (webhook Connect) non
   * arriva. `null` se non c'è, non è pagata, è stata rimborsata o Stripe
   * non risponde.
   */
  async paidQuoteDepositSession(quoteId: string): Promise<Stripe.Checkout.Session | null> {
    if (!this.stripe) return null;
    const quote = await this.prisma.quote.findUnique({
      where: { id: quoteId },
      select: { depositCheckoutSessionId: true, professionalProfileId: true },
    });
    if (!quote?.depositCheckoutSessionId) return null;
    const fiscal = await this.prisma.professionalFiscalProfile.findUnique({
      where: { professionalProfileId: quote.professionalProfileId },
      select: { stripeConnectAccountId: true },
    });
    const session = await this.stripe.checkout.sessions
      .retrieve(quote.depositCheckoutSessionId, { expand: ["payment_intent.latest_charge"] }, onAccount(fiscal?.stripeConnectAccountId ?? null))
      .catch(() => null);
    if (!session || session.status !== "complete" || session.payment_status !== "paid") return null;
    if (session.metadata?.kind !== "quote_deposit" || session.metadata?.quoteId !== quoteId) return null;
    const charge = typeof session.payment_intent === "object" ? (session.payment_intent?.latest_charge as Stripe.Charge | null) : null;
    if (charge?.amount_refunded) return null;
    // Anche un rimborso ancora in attesa di fondi (§269): l'acconto è già stato restituito.
    const paymentIntentId = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
    if (!paymentIntentId) return null;
    const refunds = await this.stripe.refunds
      .list({ payment_intent: paymentIntentId, limit: 1 }, onAccount(fiscal?.stripeConnectAccountId ?? null))
      .catch(() => null);
    if (!refunds || refunds.data.length > 0) return null;
    return session;
  }

  /**
   * Conto Stripe del professionista su cui addebitare un pagamento online
   * (docs/CHANGELOG.md §249, §268): deve poter accettare le carte (addebito
   * diretto) o ricevere trasferimenti (saldo di un lavoro iniziato con
   * l'addebito a destinazione), avere i bonifici verso la banca in manuale,
   * altrimenti Stripe li manderebbe subito alla sua banca e non sarebbero più
   * bloccati, e il saldo negativo coperto dalla sua banca. Se qualcosa manca
   * il pagamento non parte: meglio un errore chiaro che soldi non bloccati.
   */
  private async professionalAccount(professionalProfileId: string, opts: { direct: boolean }): Promise<string> {
    const stripe = this.requireStripe();
    const unavailable = "Il professionista non può ricevere pagamenti online in questo momento. Riprova più tardi o, se il preventivo lo prevede, scegli il pagamento diretto.";
    const fiscal = await this.prisma.professionalFiscalProfile.findUnique({
      where: { professionalProfileId },
      select: { id: true, stripeConnectAccountId: true, stripePayoutsEnabled: true, stripeManualPayoutsAt: true, stripeNegativeDebitAt: true },
    });
    const accountId = fiscal?.stripeConnectAccountId;
    if (!fiscal || !accountId || !(await this.accountActive(accountId, fiscal.stripePayoutsEnabled, opts.direct ? "cards" : "transfers"))) {
      throw new BadRequestException(unavailable);
    }
    if (!fiscal.stripeManualPayoutsAt || !fiscal.stripeNegativeDebitAt) {
      try {
        await stripe.balanceSettings.update(
          { payments: { payouts: { schedule: { interval: "manual" } }, debit_negative_balances: true } },
          { stripeAccount: accountId },
        );
      } catch (err) {
        this.logger.error(`Impostazioni del saldo non salvate per ${accountId}: ${(err as Error).message}`);
        throw new BadRequestException(unavailable);
      }
      const now = new Date();
      await this.prisma.professionalFiscalProfile.update({
        where: { id: fiscal.id },
        data: { stripeManualPayoutsAt: fiscal.stripeManualPayoutsAt ?? now, stripeNegativeDebitAt: now },
      });
      await this.auditLogService.record({
        entityType: "ProfessionalFiscalProfile",
        entityId: fiscal.id,
        fieldName: "stripeManualPayoutsAt",
        newValue: { payouts: "manual", debitNegativeBalances: true },
        reason: "Bonifici verso la banca in manuale (soldi dei lavori bloccati fino allo sblocco) e saldo negativo coperto dalla sua banca.",
      });
    }
    return accountId;
  }

  /** Addebito diretto sul conto del professionista con la trattenuta della piattaforma (§268). */
  private directChargeData(amountEurCents: number) {
    return { application_fee_amount: onlineApplicationFeeHoldEurCents(amountEurCents) };
  }

  /** Addebito a destinazione (§249), solo per il saldo dei lavori iniziati così. */
  private destinationChargeData(destination: string, amountEurCents: number) {
    return { transfer_data: { destination }, application_fee_amount: onlineApplicationFeeHoldEurCents(amountEurCents) };
  }

  /**
   * Acconto pagato su un preventivo che non si può più confermare: torna
   * tutto al cliente. `stripeAccount`: il conto del professionista su cui è
   * nato il pagamento (addebito diretto, §268).
   */
  async refundQuoteDeposit(
    paymentIntentId: string,
    reason: string,
    stripeAccount?: string | null,
    notifyTo?: { clientUserId: string; guidedRequestId: string | null },
  ): Promise<{ pending: boolean }> {
    const stripe = this.requireStripe();
    const intent = await stripe.paymentIntents.retrieve(paymentIntentId, {}, onAccount(stripeAccount));
    // Addebito sul conto del professionista: si riprende da lì e la
    // piattaforma restituisce anche la sua trattenuta.
    const destination = !!intent.transfer_data?.destination;
    const refund = await stripe.refunds.create(
      {
        payment_intent: paymentIntentId,
        ...(stripeAccount ? { refund_application_fee: true } : destination ? { reverse_transfer: true, refund_application_fee: true } : {}),
        metadata: { reason: reason.slice(0, 450) },
      },
      { idempotencyKey: `quote-deposit-refund-${paymentIntentId}`, ...onAccount(stripeAccount) },
    );
    this.logger.warn(`Acconto ${paymentIntentId} rimborsato: ${reason}`);
    const pending = !!stripeAccount && refund.status === "pending";
    if (pending && notifyTo) {
      await this.markRefundWaiting([refund], stripeAccount, { clientUserId: notifyTo.clientUserId, guidedRequestId: notifyTo.guidedRequestId, bookingId: null });
    }
    return { pending };
  }

  /**
   * Rimborso su un addebito diretto rimasto in attesa (§269): il saldo
   * Stripe del professionista non basta e Stripe lo completa appena
   * arrivano i fondi. Si segna sul rimborso chi avvisare, così il webhook
   * `refund.updated` può dire al cliente che è arrivato.
   */
  private async markRefundWaiting(
    refunds: Stripe.Refund[],
    stripeAccount: string,
    who: { clientUserId: string; guidedRequestId: string | null; bookingId: string | null },
  ): Promise<void> {
    const stripe = this.requireStripe();
    for (const refund of refunds) {
      await stripe.refunds.update(
        refund.id,
        {
          metadata: {
            waitingFunds: "true",
            clientUserId: who.clientUserId,
            ...(who.guidedRequestId ? { guidedRequestId: who.guidedRequestId } : {}),
            ...(who.bookingId ? { bookingId: who.bookingId } : {}),
          },
        },
        onAccount(stripeAccount),
      );
    }
    this.logger.warn(`Rimborso in attesa di fondi sul conto ${stripeAccount}: ${refunds.map((r) => r.id).join(", ")}`);
  }

  /**
   * Webhook `refund.updated` / `refund.failed` dal conto del professionista
   * (§269): un rimborso rimasto in attesa è arrivato al cliente, oppure non
   * è riuscito e serve il nostro team. Idempotente: dopo l'avviso il
   * rimborso non è più segnato come in attesa.
   */
  async handleRefundUpdated(refund: Stripe.Refund, stripeAccount: string | null | undefined): Promise<void> {
    if (!stripeAccount || refund.metadata?.waitingFunds !== "true") return;
    if (refund.status !== "succeeded" && refund.status !== "failed" && refund.status !== "canceled") return;
    const ok = refund.status === "succeeded";
    await this.requireStripe().refunds.update(refund.id, { metadata: { waitingFunds: ok ? "done" : "failed" } }, onAccount(stripeAccount));
    const jobPaymentId = refund.metadata.jobPaymentId;
    const jp = jobPaymentId ? await this.prisma.jobPayment.findUnique({ where: { id: jobPaymentId }, select: { refundWaitingEurCents: true } }) : null;
    if (jobPaymentId && jp) {
      await this.prisma.jobPayment.update({ where: { id: jobPaymentId }, data: { refundWaitingEurCents: Math.max(0, jp.refundWaitingEurCents - refund.amount) } });
    }
    const clientUserId = refund.metadata.clientUserId;
    const payload = {
      bookingId: refund.metadata.bookingId ?? null,
      guidedRequestId: refund.metadata.guidedRequestId ?? null,
      amountEurCents: refund.amount,
    };
    if (ok) {
      if (clientUserId) await this.notificationsService.notify(clientUserId, "JOB_REFUND_COMPLETED", { ...payload, audience: "CLIENT" });
      return;
    }
    await this.notifyFinanceAdmins("ADMIN_JOB_REFUND_FAILED", payload);
  }

  /**
   * Webhook `charge.refunded`: un rimborso partito fuori dal sito (dalla
   * Dashboard di Stripe, o da un altro ambiente con lo stesso Stripe) non
   * passava dai nostri conti, e il lavoro restava "pagato"
   * (docs/changelog/2026-11-05-pagamenti-di-prova.md). I nostri rimborsi
   * portano `metadata.jobPaymentId` e si saltano; gli altri si registrano una
   * volta sola (`Refund.stripeRefundId`) e la Finanza viene avvisata.
   */
  async handleChargeRefunded(charge: Stripe.Charge, stripeAccount: string | null | undefined): Promise<void> {
    const paymentIntentId = idOf(charge.payment_intent);
    if (!paymentIntentId) return;
    const jp = await this.prisma.jobPayment.findFirst({
      where: { OR: jobPaymentIntentWhere(paymentIntentId) },
      include: { booking: { select: { id: true, clientId: true, quote: { select: { guidedRequestId: true } } } } },
    });
    if (!jp || jp.paymentMethod !== "MANOVIA") return;
    const refunds = await this.requireStripe().refunds.list({ charge: charge.id, limit: 100 }, onAccount(stripeAccount ?? chargeAccount(jp)));
    for (const refund of refunds.data) {
      if (refund.metadata?.jobPaymentId === jp.id) continue;
      if (refund.status !== "succeeded" && refund.status !== "pending") continue;
      if (await this.prisma.refund.findFirst({ where: { stripeRefundId: refund.id }, select: { id: true } })) continue;
      const current = await this.prisma.jobPayment.findUniqueOrThrow({ where: { id: jp.id } });
      const amount = Math.min(refund.amount, Math.max(0, current.paidEurCents - current.refundedEurCents));
      const refundedEurCents = current.refundedEurCents + amount;
      const fullyRefunded = refundedEurCents >= current.paidEurCents;
      await this.prisma.$transaction([
        this.prisma.refund.create({
          data: {
            jobPaymentId: jp.id,
            amountEurCents: refund.amount,
            reason: "Rimborso fatto fuori dal sito, su Stripe.",
            status: "PROCESSED",
            requestedById: jp.booking.clientId,
            stripeRefundId: refund.id,
            processedAt: new Date(),
          },
        }),
        this.prisma.jobPayment.update({
          where: { id: jp.id },
          data: {
            refundedEurCents,
            // Tutto rimborsato: niente più sblocco al professionista, come per i nostri rimborsi.
            ...(fullyRefunded ? { onlineStage: "REFUNDED", status: "REFUNDED", releasedAt: current.releasedAt ?? new Date() } : {}),
          },
        }),
      ]);
      await this.auditLogService.record({
        entityType: "JobPayment",
        entityId: jp.id,
        fieldName: "refundedEurCents",
        oldValue: current.refundedEurCents,
        newValue: refundedEurCents,
        changedByUserId: null,
        reason: `Rimborso ${refund.id} fatto fuori dal sito, su Stripe.`,
      });
      const payload = { bookingId: jp.booking.id, guidedRequestId: jp.booking.quote?.guidedRequestId ?? null, amountEurCents: refund.amount };
      await this.notifyFinanceAdmins("ADMIN_JOB_REFUND_OUTSIDE", { ...payload, afterRelease: !!current.releasedAt });
      if (refund.status === "succeeded") await this.notificationsService.notify(jp.booking.clientId, "JOB_REFUND_COMPLETED", { ...payload, audience: "CLIENT" });
    }
  }

  /** Webhook `checkout.session.completed` di un acconto o saldo. Idempotente sul payment intent. */
  async handleCheckoutCompleted(session: Stripe.Checkout.Session): Promise<void> {
    const jobPaymentId = session.metadata?.jobPaymentId;
    // Tappa pagata con il link (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md): mai come acconto.
    if (session.metadata?.part === "stage") {
      const paymentIntentId = idOf(session.payment_intent);
      if (session.metadata.stageId && paymentIntentId) {
        await this.recordStagePayment(session.metadata.stageId, paymentIntentId, session.amount_total ?? 0, { stripeAccount: session.metadata.stripeAccount ?? null });
      }
      return;
    }
    const part = session.metadata?.part === "balance" ? "balance" : "deposit";
    if (!jobPaymentId) return;
    await this.recordCheckoutPayment(jobPaymentId, part, session, { notify: true });
  }

  /**
   * Registra un acconto o saldo pagato con Checkout sul pagamento del lavoro.
   * `notify: false` per l'acconto che conferma il lavoro: il professionista
   * riceve già l'avviso "preventivo accettato".
   */
  async recordCheckoutPayment(jobPaymentId: string, part: "deposit" | "balance", session: Stripe.Checkout.Session, opts: { notify: boolean }): Promise<void> {
    const paymentIntentId = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
    if (!paymentIntentId) return;
    await this.recordPayment(jobPaymentId, part, paymentIntentId, session.amount_total ?? 0, { ...opts, stripeAccount: session.metadata?.stripeAccount ?? null });
  }

  /** Registra un acconto o saldo riuscito (da Checkout o addebitato sulla carta salvata). Idempotente sul payment intent. */
  private async recordPayment(
    jobPaymentId: string,
    part: "deposit" | "balance",
    paymentIntentId: string,
    amount: number,
    opts: { notify: boolean; autoCharged?: boolean; stripeAccount?: string | null },
  ): Promise<void> {
    const jp = await this.prisma.jobPayment.findUnique({ where: { id: jobPaymentId }, include: { booking: true } });
    if (!jp) return;
    if (jp.stripePaymentIntentId === paymentIntentId || jp.balancePaymentIntentId === paymentIntentId) return;
    // Saldo automatico: lo registrano sia l'addebito sia il webhook, solo il primo che arriva.
    if (opts.autoCharged) {
      const claimed = await this.prisma.jobPayment.updateMany({ where: { id: jp.id, balanceAutoChargedAt: null }, data: { balanceAutoChargedAt: new Date() } });
      if (claimed.count === 0) return;
    }

    const charge = await this.chargeOf(paymentIntentId, opts.stripeAccount ?? null);

    // Saldo pagato in ritardo, dopo che l'acconto era già passato al
    // professionista: gli giriamo subito anche questa parte.
    if (part === "balance" && jp.releasedAt && jp.balanceUnpaidAt) {
      await this.settleLateBalance(jp.id, paymentIntentId, amount, charge);
      await this.notifyClientPaid(jp.id, part, paymentIntentId, amount, charge, false);
      return;
    }
    const paid = jp.paidEurCents + amount;
    const final = jp.booking.finalAmountEurCents;
    let stage: JobPaymentOnlineStage;
    if (final === null) stage = "DEPOSIT_PAID";
    else stage = onlineBalanceDueEurCents(onlineTargetEurCents(final, jp), paid) > 0 ? "AWAITING_BALANCE" : "PAID";

    // Solo il primo pagamento dello stesso acconto o saldo si registra: due
    // schede aperte possono pagarlo due volte (collaudo I-02). Il secondo si
    // rimborsa subito e il cliente lo sa.
    const claimed = await this.prisma.jobPayment.updateMany({
      where: { id: jp.id, ...(part === "deposit" ? { stripePaymentIntentId: null } : { balancePaymentIntentId: null }) },
      data: {
        // Somma sul database, non sul valore letto prima (collaudo dell'8/11/2026, E3-11).
        paidEurCents: { increment: amount },
        // Il costo della carta è nostro, dentro la trattenuta unica (§378).
        cardFeeEurCents: { increment: charge.fee },
        onlineStage: stage,
        status: "PENDING",
        ...(charge.destination
          ? {
              stripeDestinationAccountId: charge.destination,
              applicationFeeEurCents: { increment: charge.applicationFeeAmount },
              ...(charge.direct ? { stripeDirectCharge: true } : {}),
            }
          : {}),
        ...cardColumns(part, charge.card),
        ...(part === "deposit" && charge.savedCard
          ? { clientStripeCustomerId: charge.savedCard.customerId, savedPaymentMethodId: charge.savedCard.paymentMethodId }
          : {}),
        ...(part === "deposit" ? { stripePaymentIntentId: paymentIntentId, depositPaidAt: new Date() } : { balancePaymentIntentId: paymentIntentId, balancePaidAt: new Date() }),
      },
    });
    if (claimed.count === 0) {
      const now = await this.prisma.jobPayment.findUnique({ where: { id: jp.id }, select: { stripePaymentIntentId: true, balancePaymentIntentId: true } });
      if (now?.stripePaymentIntentId !== paymentIntentId && now?.balancePaymentIntentId !== paymentIntentId) {
        await this.refundDuplicatePayment(jp.id, paymentIntentId, amount, opts.stripeAccount ?? null);
      }
      return;
    }
    // Dal §378 la trattenuta è già quella definitiva: va nell'estratto e
    // nella fattura del mese del professionista.
    if (charge.destination) {
      await this.recordFeeEntry(jp.id, jp.booking.professionalProfileId, "HOLD", charge.applicationFeeAmount, part === "deposit" ? "Acconto online" : "Saldo online", `HOLD:${paymentIntentId}`, amount, charge.fee);
    }
    await this.auditLogService.record({
      entityType: "JobPayment",
      entityId: jp.id,
      fieldName: part === "deposit" ? "depositPaidAt" : "balancePaidAt",
      newValue: { amountEurCents: amount, stripeFeeEurCents: charge.fee, stage, destination: charge.destination, direct: charge.direct, applicationFeeEurCents: charge.applicationFeeAmount },
      reason: charge.destination
        ? `${part === "deposit" ? "Acconto" : "Saldo"} pagato online (Stripe), bloccato sul conto del professionista.`
        : `${part === "deposit" ? "Acconto" : "Saldo"} pagato online (Stripe).`,
    });
    const pro = await this.prisma.professionalProfile.findUnique({ where: { id: jp.booking.professionalProfileId }, select: { userId: true } });
    const quote = jp.booking.quoteId ? await this.prisma.quote.findUnique({ where: { id: jp.booking.quoteId }, select: { guidedRequestId: true } }) : null;
    if (pro && opts.notify) {
      await this.notificationsService.notify(pro.userId, part === "deposit" ? "JOB_DEPOSIT_PAID" : "JOB_BALANCE_PAID", {
        bookingId: jp.bookingId,
        guidedRequestId: quote?.guidedRequestId ?? null,
        amountEurCents: amount,
      });
    }
    await this.notifyClientPaid(jp.id, part, paymentIntentId, amount, charge, !!opts.autoCharged);
    if (stage === "PAID") await this.releaseIfDue(jp.id);
  }

  private async settleLateBalance(jobPaymentId: string, paymentIntentId: string, amount: number, charge: ChargeInfo): Promise<void> {
    const jp = await this.prisma.jobPayment.findUniqueOrThrow({
      where: { id: jobPaymentId },
      include: {
        booking: {
          include: {
            professionalProfile: { select: { id: true, userId: true, fiscalProfile: { select: { stripeConnectAccountId: true } } } },
            quote: { select: { guidedRequestId: true } },
          },
        },
      },
    });
    const appFee = onlineFeeWithVatEurCents(amount);
    let payout: number;
    let transfer: Stripe.Transfer | null = null;
    let held = 0;
    if (charge.destination) {
      // I soldi sono già sul conto del professionista: la piattaforma tiene
      // la trattenuta unica (§378) e il resto parte subito verso la banca.
      await this.prisma.jobPayment.update({
        where: { id: jp.id },
        data: { balancePaymentIntentId: paymentIntentId, applicationFeeEurCents: { increment: charge.applicationFeeAmount } },
      });
      await this.recordFeeEntry(jp.id, jp.booking.professionalProfile.id, "HOLD", charge.applicationFeeAmount, "Saldo online", `HOLD:${paymentIntentId}`, amount, charge.fee);
      const extra = charge.applicationFeeAmount - appFee;
      const returned = extra > 0 ? await this.returnApplicationFee(jp.id, extra, "Conguaglio del saldo pagato in ritardo.") : 0;
      held = charge.applicationFeeAmount - returned;
      payout = Math.max(0, amount - held);
    } else {
      payout = Math.max(0, amount - appFee);
      await this.recordFeeEntry(jp.id, jp.booking.professionalProfile.id, "HOLD", appFee, "Saldo online", `HOLD:${paymentIntentId}`, amount, charge.fee);
      const destination = jp.booking.professionalProfile.fiscalProfile?.stripeConnectAccountId;
      transfer =
        payout > 0 && destination
          ? await this.requireStripe().transfers.create(
              // Legato al pagamento appena arrivato (`source_transaction`): Stripe
              // lo esegue anche se quei soldi non sono ancora disponibili sul
              // saldo della piattaforma (in Italia restano in attesa alcuni giorni).
              { amount: payout, currency: "eur", destination, transfer_group: jp.bookingId, ...(charge.chargeId ? { source_transaction: charge.chargeId } : {}) },
              { idempotencyKey: `job-late-balance-${paymentIntentId}` },
            )
          : null;
    }
    const platformFee = charge.destination ? held : appFee;
    await this.prisma.jobPayment.update({
      where: { id: jp.id },
      data: {
        balancePaymentIntentId: paymentIntentId,
        balancePaidAt: new Date(),
        paidEurCents: { increment: amount },
        cardFeeEurCents: { increment: charge.fee },
        platformFeeEurCents: { increment: platformFee },
        netAmountEurCents: { increment: payout },
        ...(charge.destination ? { payoutPendingEurCents: { increment: payout } } : {}),
        balanceUnpaidAt: null,
        ...cardColumns("balance", charge.card),
      },
    });
    await this.recordRevenue(jp.id, jp.booking.professionalProfile.id, platformFee);
    await this.auditLogService.record({
      entityType: "JobPayment",
      entityId: jp.id,
      fieldName: "balancePaidAt",
      newValue: { amountEurCents: amount, payout, transferId: transfer?.id ?? null, destination: charge.destination },
      reason: "Saldo pagato in ritardo e girato al professionista.",
    });
    await this.notificationsService.notify(jp.booking.professionalProfile.userId, "JOB_PAYOUT_SENT", {
      bookingId: jp.bookingId,
      guidedRequestId: jp.booking.quote?.guidedRequestId ?? null,
      amountEurCents: payout,
      // Il conto nell'email: pagato dal cliente, trattenuta, bonifico (Luca, 20/12/2026).
      collectedEurCents: amount,
      feeEurCents: amount - payout,
    });
    if (charge.destination) await this.sendPayout(jp.id).catch((err) => this.logger.warn(`Bonifico rimandato per ${jp.id}: ${(err as Error).message}`));
  }

  /** Il nostro team chiude un saldo scoperto (pagato fuori piattaforma, rinuncia, ecc.). */
  async closeUnpaidBalance(adminUserId: string, jobPaymentId: string, note: string): Promise<void> {
    const jp = await this.prisma.jobPayment.findUnique({ where: { id: jobPaymentId } });
    if (!jp?.balanceUnpaidAt) throw new NotFoundException("Nessun saldo scoperto su questo pagamento.");
    await this.prisma.jobPayment.update({ where: { id: jp.id }, data: { balanceUnpaidAt: null } });
    await this.auditLogService.record({ entityType: "JobPayment", entityId: jp.id, fieldName: "balanceUnpaidAt", oldValue: jp.balanceUnpaidAt, newValue: null, changedByUserId: adminUserId, reason: note });
  }

  /** Saldi non pagati entro 7 giorni, per la Finanza. */
  async listUnpaidBalances() {
    const rows = await this.prisma.jobPayment.findMany({
      where: { balanceUnpaidAt: { not: null } },
      orderBy: { balanceUnpaidAt: "asc" },
      include: {
        booking: {
          include: {
            client: { select: { id: true, name: true, surname: true, email: true } },
            professionalProfile: { select: { businessName: true, userId: true } },
          },
        },
      },
    });
    return rows.map((jp) => ({
      jobPaymentId: jp.id,
      bookingId: jp.bookingId,
      balanceUnpaidAt: jp.balanceUnpaidAt!.toISOString(),
      finalAmountEurCents: jp.booking.finalAmountEurCents,
      paidEurCents: jp.paidEurCents - jp.refundedEurCents,
      dueEurCents: onlineBalanceDueEurCents(onlineTargetEurCents(jp.booking.finalAmountEurCents ?? 0, jp), jp.paidEurCents),
      client: {
        userId: jp.booking.client.id,
        name: [jp.booking.client.name, jp.booking.client.surname].filter(Boolean).join(" ") || null,
        email: jp.booking.client.email,
      },
      professional: { userId: jp.booking.professionalProfile.userId, businessName: jp.booking.professionalProfile.businessName },
    }));
  }

  /**
   * Costo Stripe del pagamento, id dell'addebito e, per gli addebiti sul
   * conto del professionista, quel conto e la trattenuta della piattaforma.
   * Con l'addebito diretto (`stripeAccount`, §268) il costo della carta
   * Stripe lo fa pagare alla piattaforma senza dettaglio per pagamento: si
   * stima dal listino in base alla carta. Negli altri casi è quello reale
   * della balance transaction (0 se non disponibile).
   */
  /**
   * "Pagamento confermato" al cliente per ogni acconto o saldo online
   * (docs/changelog/2026-11-03-conferme-pagamento-e-abbonamento.md): quanto,
   * carta, data, numero del pagamento e cosa succede ora. Non è un documento
   * fiscale (lo fa il professionista): serve come prova del pagamento e a
   * non far contestare in banca un addebito che il cliente non riconosce.
   * Il saldo addebitato da solo sulla carta salvata ha il suo testo.
   */
  private async notifyClientPaid(
    jobPaymentId: string,
    part: "deposit" | "balance",
    paymentIntentId: string,
    amount: number,
    charge: ChargeInfo,
    autoCharged: boolean,
  ): Promise<void> {
    const jp = await this.prisma.jobPayment.findUnique({
      where: { id: jobPaymentId },
      select: {
        paidEurCents: true,
        refundedEurCents: true,
        balanceDirect: true,
        depositEurCents: true,
        bookingId: true,
        releaseDueAt: true,
        booking: { select: { clientId: true, finalAmountEurCents: true, clientConfirmedCompletedAt: true, issue: { select: { id: true } }, quote: { select: { guidedRequestId: true } } } },
      },
    });
    if (!jp) return;
    const paidTotal = jp.paidEurCents - jp.refundedEurCents;
    const final = jp.booking.finalAmountEurCents;
    await this.notificationsService.notify(jp.booking.clientId, autoCharged ? "JOB_BALANCE_AUTO_CHARGED" : "JOB_PAYMENT_CONFIRMED", {
      bookingId: jp.bookingId,
      guidedRequestId: jp.booking.quote?.guidedRequestId ?? null,
      part,
      amountEurCents: amount,
      paidTotalEurCents: paidTotal,
      remainingEurCents: final === null ? null : onlineBalanceDueEurCents(onlineTargetEurCents(final, jp), jp.paidEurCents),
      finalAmountEurCents: final,
      balanceDirect: jp.balanceDirect,
      cardBrand: charge.card?.brand ?? null,
      cardLast4: charge.card?.last4 ?? null,
      cardWallet: charge.card?.wallet ?? null,
      paidAt: new Date().toISOString(),
      paymentRef: paymentIntentId,
      audience: "CLIENT",
      // Saldo preso da solo: il giorno in cui i soldi passano al professionista se il cliente non segnala nulla.
      // Solo se può ancora segnalare (nessuna segnalazione, lavoro non ancora confermato da lui).
      ...(autoCharged && jp.releaseDueAt && jp.releaseDueAt.getTime() > Date.now() && !jp.booking.clientConfirmedCompletedAt && !jp.booking.issue
        ? { releaseDueAt: jp.releaseDueAt.toISOString() }
        : {}),
    });
  }

  private async chargeOf(paymentIntentId: string, stripeAccount: string | null): Promise<ChargeInfo> {
    const empty: ChargeInfo = { fee: 0, chargeId: null, destination: null, direct: false, applicationFeeAmount: 0, savedCard: null, card: null };
    if (!this.stripe) return empty;
    let pi: Stripe.PaymentIntent;
    try {
      pi = await this.stripe.paymentIntents.retrieve(paymentIntentId, { expand: ["latest_charge.balance_transaction"] }, onAccount(stripeAccount));
    } catch (err) {
      this.logger.warn(`Costo Stripe non letto per ${paymentIntentId}: ${(err as Error).message}`);
      return empty;
    }
    const charge = pi.latest_charge as Stripe.Charge | null;
    const bt = charge?.balance_transaction as Stripe.BalanceTransaction | null;
    const destination = stripeAccount ?? idOf(pi.transfer_data?.destination ?? charge?.transfer_data?.destination ?? null);
    const customerId = idOf(pi.customer);
    const paymentMethodId = idOf(pi.payment_method);
    const card = charge?.payment_method_details?.card;
    return {
      fee: stripeAccount
        ? estimatedCardFeeEurCents(charge?.amount ?? pi.amount, card ? { country: card.country, regulatedStatus: card.regulated_status } : null)
        : (bt?.fee ?? 0),
      chargeId: charge?.id ?? null,
      destination,
      direct: !!stripeAccount,
      applicationFeeAmount: destination ? (charge?.application_fee_amount ?? pi.application_fee_amount ?? 0) : 0,
      savedCard: pi.setup_future_usage === "off_session" && customerId && paymentMethodId ? { customerId, paymentMethodId } : null,
      card: card?.last4 ? { brand: card.brand ?? "card", last4: card.last4, wallet: card.wallet?.type ?? null } : null,
    };
  }

  /**
   * Stesso acconto o saldo pagato una seconda volta (due schede aperte,
   * collaudo I-02): torna tutto subito al cliente, con l'avviso.
   */
  private async refundDuplicatePayment(jobPaymentId: string, paymentIntentId: string, amount: number, stripeAccount: string | null): Promise<void> {
    const jp = await this.prisma.jobPayment.findUniqueOrThrow({
      where: { id: jobPaymentId },
      select: { booking: { select: { id: true, clientId: true, quote: { select: { guidedRequestId: true } } } } },
    });
    const guidedRequestId = jp.booking.quote?.guidedRequestId ?? null;
    const { pending } = await this.refundQuoteDeposit(paymentIntentId, "Pagamento doppio: questa parte era già stata pagata.", stripeAccount, {
      clientUserId: jp.booking.clientId,
      guidedRequestId,
    });
    await this.auditLogService.record({
      entityType: "JobPayment",
      entityId: jobPaymentId,
      fieldName: "duplicatePaymentRefunded",
      newValue: { paymentIntentId, amountEurCents: amount, pending },
      reason: "Pagamento doppio dalla stessa pagina: rimborsato subito al cliente.",
    });
    // In attesa di fondi sul conto del professionista (§269): "in arrivo", poi l'avviso all'arrivo.
    await this.notificationsService.notify(jp.booking.clientId, pending ? "JOB_REFUND_PENDING" : "JOB_REFUND_COMPLETED", {
      bookingId: jp.booking.id,
      guidedRequestId,
      amountEurCents: amount,
      duplicate: true,
      audience: "CLIENT",
    });
  }

  /**
   * Dopo la chiusura del lavoro (importo finale noto): fase del saldo e data
   * in cui i soldi passano al professionista se il cliente non conferma.
   */
  async afterCompletion(
    jobPaymentId: string,
    finalAmountEurCents: number,
    appFeeEurCents: number,
    opts: { autoCharge?: boolean; waitForClient?: boolean; now?: Date } = {},
  ): Promise<{ balanceDueEurCents: number; autoChargedEurCents: number; autoChargeAt?: Date; paidEurCents?: number; releaseDueAt?: Date }> {
    const jp = await this.prisma.jobPayment.findUniqueOrThrow({ where: { id: jobPaymentId } });
    const releaseDueAt = new Date(Date.now() + ONLINE_RELEASE_DAYS * DAY_MS);
    // Col saldo diretto (§237) da Stripe passa solo l'acconto: il saldo online è già a zero.
    const onlineTarget = onlineTargetEurCents(finalAmountEurCents, jp);
    const due = onlineBalanceDueEurCents(onlineTarget, jp.paidEurCents);
    await this.prisma.jobPayment.update({
      where: { id: jp.id },
      data: {
        grossAmountEurCents: finalAmountEurCents,
        platformFeeEurCents: appFeeEurCents,
        netAmountEurCents: Math.max(0, onlineTarget - appFeeEurCents - jp.stripeFeeEurCents),
        onlineStage: due > 0 ? "AWAITING_BALANCE" : "PAID",
        releaseDueAt,
      },
    });
    // Pagato più dell'importo finale: la differenza torna subito al cliente,
    // non dopo i giorni di blocco (collaudo P-05). Se Stripe non risponde ci
    // riprova lo sblocco, come prima.
    const excess = jp.paidEurCents - jp.refundedEurCents - onlineTarget;
    if (excess > 0 && !jp.releasedAt) {
      await this.refundAcrossPayments(jp.id, excess, "Differenza tra quanto pagato e importo finale.", { beforeRelease: true }).catch((err: unknown) =>
        this.logger.warn(`Differenza di ${jp.id} non rimborsata alla chiusura: ${(err as Error).message}`),
      );
    }
    // Saldo addebitato da solo sulla carta salvata con l'acconto (§267):
    // solo se l'importo finale resta nel preventivo accettato dal cliente.
    // Prezzo finale sopra il minimo (decisione di Luca del 13/11): prima 48 ore
    // al cliente per dire "Va bene" o "Non sono d'accordo", poi la carta.
    if (due > 0 && opts.autoCharge && opts.waitForClient && jp.savedPaymentMethodId && !jp.balanceDirect) {
      // Almeno 48 ore, fino alla fine di quel giorno: si scrive solo il giorno (Luca 22/12/2026,
      // docs/changelog/2026-12-22-addebito-a-fine-giornata.md).
      const autoChargeAt = endOfItalianDayFrom(new Date((opts.now ?? new Date()).getTime() + BALANCE_AUTO_CHARGE_WAIT_HOURS * 60 * 60 * 1000));
      await this.prisma.jobPayment.update({ where: { id: jp.id }, data: { balanceAutoChargeAt: autoChargeAt } });
      return { balanceDueEurCents: due, autoChargedEurCents: 0, autoChargeAt };
    }
    if (due > 0 && opts.autoCharge && (await this.chargeSavedCard(jp.id, due))) return { balanceDueEurCents: 0, autoChargedEurCents: due };
    // Quanto è già pagato online: l'email "Paga il saldo" lo scrive accanto al prezzo finale
    // (docs/changelog/2026-12-20-scritte-pagamenti-quinto-giro.md). Col saldo diretto non serve: nessun saldo online.
    // Il giorno in cui il già pagato passa al professionista: l'email del saldo sopra il preventivo lo scrive
    // (docs/changelog/2026-12-22-scritte-pagamenti-settimo-giro.md).
    return { balanceDueEurCents: due, autoChargedEurCents: 0, ...(jp.balanceDirect ? {} : { paidEurCents: jp.paidEurCents, releaseDueAt }) };
  }

  /**
   * Saldo in attesa della risposta del cliente (`balanceAutoChargeAt`): lo
   * addebita sulla carta salvata, allo scadere delle 48 ore o quando il
   * cliente conferma "Lavoro terminato". Con un problema segnalato non
   * addebita nulla. Se la banca rifiuta resta il link, come alla chiusura.
   */
  async chargeHeldBalance(jobPaymentId: string, reason: "CONFIRMED" | "EXPIRED"): Promise<boolean> {
    const jp = await this.prisma.jobPayment.findUnique({
      where: { id: jobPaymentId },
      include: {
        booking: {
          select: { id: true, clientId: true, finalAmountEurCents: true, issue: { select: { status: true, agreedRefundEurCents: true } }, quote: { select: { guidedRequestId: true } } },
        },
      },
    });
    if (!jp?.balanceAutoChargeAt) return false;
    // Una sola volta, anche con due giri insieme: chi azzera la data addebita.
    const claimed = await this.prisma.jobPayment.updateMany({ where: { id: jp.id, balanceAutoChargeAt: jp.balanceAutoChargeAt }, data: { balanceAutoChargeAt: null } });
    if (claimed.count === 0) return false;
    if (!balanceChargeableAfterIssue(jp.booking.issue) || jp.booking.finalAmountEurCents === null || jp.onlineStage !== "AWAITING_BALANCE") return false;
    const due = onlineBalanceDueEurCents(onlineTargetEurCents(jp.booking.finalAmountEurCents, jp), jp.paidEurCents);
    if (due <= 0) return false;
    if (await this.chargeSavedCard(jp.id, due)) return true;
    // Carta rifiutata o da confermare: il cliente paga con il link.
    await this.notificationsService.notify(jp.booking.clientId, "JOB_BALANCE_DUE", {
      bookingId: jp.booking.id,
      guidedRequestId: jp.booking.quote?.guidedRequestId ?? null,
      amountEurCents: due,
      audience: "CLIENT",
      ...(reason === "EXPIRED" ? { autoChargeFailed: true } : {}),
    });
    return false;
  }

  /**
   * Segnalazione respinta o risolta in chat (docs/changelog/2026-12-10-tempi-segnalazioni-migliorie.md):
   * il saldo che la segnalazione aveva fermato si addebita sulla carta
   * dell'acconto dopo 24 ore, con l'avviso al cliente. Prima restava fermo per
   * sempre e il professionista riceveva solo l'acconto: segnalare bastava per
   * non pagare. Lo sblocco aspetta l'addebito.
   *
   * Solo dentro il preventivo accettato, come alla chiusura del lavoro
   * (`balanceAutoChargeAllowed`): con il prezzo finale sopra il massimo o con
   * voci nuove non prendiamo nulla da soli nemmeno dopo una segnalazione
   * respinta. Il cliente riceve "Il resto rimane da pagare" e paga lui dalla
   * scheda del lavoro (Luca, 22/12/2026,
   * docs/changelog/2026-12-22-scritte-pagamenti-nono-giro.md: prima ripartiva
   * da solo, contro quello che dicono la pagina e i Termini).
   */
  async resumeHeldBalanceAfterIssue(bookingId: string, now: Date = new Date()): Promise<Date | null> {
    const jp = await this.prisma.jobPayment.findUnique({
      where: { bookingId },
      include: {
        booking: {
          select: {
            clientId: true,
            finalAmountEurCents: true,
            issue: { select: { status: true, agreedRefundEurCents: true } },
            finalItems: { select: { name: true, priceEurCents: true } },
            extraItems: { select: { name: true, priceEurCents: true, status: true } },
            quote: { select: { guidedRequestId: true, items: { select: { name: true, priceMinEurCents: true, priceMaxEurCents: true } } } },
          },
        },
      },
    });
    if (!jp || jp.paymentMethod !== "MANOVIA" || jp.onlineStage !== "AWAITING_BALANCE" || jp.releasedAt || jp.balanceAutoChargeAt) return null;
    if (jp.balanceDirect || jp.booking.finalAmountEurCents === null || !balanceChargeableAfterIssue(jp.booking.issue)) return null;
    const due = onlineBalanceDueEurCents(onlineTargetEurCents(jp.booking.finalAmountEurCents, jp), jp.paidEurCents);
    if (due <= 0) return null;
    // Come sopra: almeno 24 ore, fino alla fine di quel giorno.
    const autoChargeAt = endOfItalianDayFrom(new Date(now.getTime() + BALANCE_AFTER_ISSUE_HOURS * 60 * 60 * 1000));
    const releaseAfter = new Date(autoChargeAt.getTime() + 2 * 60 * 60 * 1000);
    const deviation = completionDeviation(quotedWithAcceptedExtras(jp.booking.quote?.items ?? [], jp.booking.extraItems ?? []), jp.booking.finalItems ?? []);
    // Il totale salvato vale anche se le voci finali mancassero: sopra il massimo non si prende nulla da soli.
    const overMax = !!deviation && deviation.quoteMaxEurCents !== null && jp.booking.finalAmountEurCents > deviation.quoteMaxEurCents;
    if (!balanceAutoChargeAllowed(deviation) || overMax) {
      // Sopra il massimo o con voci nuove: nessun addebito da soli. Lo sblocco aspetta lo stesso giorno
      // dell'addebito automatico (almeno 24 ore, fino alle 23 italiane), così il cliente ha il tempo di pagare
      // prima che il già pagato passi al professionista. Qui non c'è un addebito da far passare prima.
      const releaseDueAt = !jp.releaseDueAt || jp.releaseDueAt < autoChargeAt ? autoChargeAt : jp.releaseDueAt;
      if (releaseDueAt !== jp.releaseDueAt) await this.prisma.jobPayment.update({ where: { id: jp.id }, data: { releaseDueAt } });
      await this.notificationsService.notify(jp.booking.clientId, "JOB_BALANCE_DUE", {
        bookingId,
        guidedRequestId: jp.booking.quote?.guidedRequestId ?? null,
        amountEurCents: due,
        audience: "CLIENT",
        finalAmountEurCents: jp.booking.finalAmountEurCents,
        paidEurCents: jp.paidEurCents,
        releaseDueAt: releaseDueAt.toISOString(),
        afterIssue: true,
        ...(jp.booking.issue ? { issueOutcome: jp.booking.issue.status } : {}),
        ...(deviation && deviation.quoteMaxEurCents !== null ? { quoteMinEurCents: deviation.quoteMinEurCents, quoteMaxEurCents: deviation.quoteMaxEurCents } : {}),
        ...(deviation?.direction === "ABOVE" || overMax ? { aboveQuote: true } : deviation && deviation.addedItemNames.length > 0 ? { newItems: true } : {}),
      });
      return null;
    }
    if (!jp.savedPaymentMethodId) return null;
    await this.prisma.jobPayment.update({
      where: { id: jp.id },
      data: { balanceAutoChargeAt: autoChargeAt, ...(!jp.releaseDueAt || jp.releaseDueAt < releaseAfter ? { releaseDueAt: releaseAfter } : {}) },
    });
    await this.notificationsService.notify(jp.booking.clientId, "JOB_BALANCE_DUE", {
      bookingId,
      guidedRequestId: jp.booking.quote?.guidedRequestId ?? null,
      amountEurCents: due,
      audience: "CLIENT",
      autoChargeAt: autoChargeAt.toISOString(),
      finalAmountEurCents: jp.booking.finalAmountEurCents,
      afterIssue: true,
      // Per l'email: il conto intero e com'è finita la segnalazione (respinta, o chiusa in chat).
      paidEurCents: jp.paidEurCents,
      ...(jp.booking.issue ? { issueOutcome: jp.booking.issue.status } : {}),
    });
    return autoChargeAt;
  }

  /** Ogni ora: i saldi arrivati alla fine delle 48 ore senza risposta del cliente. */
  @ScheduledJob(CronExpression.EVERY_HOUR)
  async runHeldBalanceCharges(now: Date = new Date()): Promise<number> {
    const due = await this.prisma.jobPayment.findMany({
      where: { paymentMethod: "MANOVIA", onlineStage: "AWAITING_BALANCE", balanceAutoChargeAt: { lte: now } },
      select: { id: true },
    });
    let charged = 0;
    for (const row of due) {
      try {
        if (await this.chargeHeldBalance(row.id, "EXPIRED")) charged += 1;
      } catch (err) {
        this.logger.error(`Saldo dopo 48 ore non addebitato per ${row.id}: ${(err as Error).message}`);
      }
    }
    return charged;
  }

  /**
   * Ogni ora: le tappe finite senza risposta del cliente da 48 ore si
   * addebitano (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md). Con
   * un problema segnalato aperto o il lavoro non più in corso aspettano.
   */
  @ScheduledJob(CronExpression.EVERY_HOUR)
  async runStageAutoConfirm(now: Date = new Date()): Promise<number> {
    const due = await this.prisma.jobPaymentStage.findMany({
      where: { status: "DONE", autoConfirmAt: { lte: now }, jobPayment: { booking: { status: "CONFIRMED" } } },
      select: { id: true, jobPayment: { select: { booking: { select: { issue: { select: { status: true } } } } } } },
    });
    let charged = 0;
    for (const row of due) {
      const issue = row.jobPayment.booking.issue;
      if (issue && OPEN_ISSUE_STATUSES.includes(issue.status)) continue;
      try {
        await this.prisma.jobPaymentStage.updateMany({ where: { id: row.id, status: "DONE", confirmedAt: null }, data: { confirmedAt: now } });
        if (await this.chargeStage(row.id)) charged += 1;
      } catch (err) {
        this.logger.error(`Tappa ${row.id} non addebitata dopo 48 ore: ${(err as Error).message}`);
      }
    }
    return charged;
  }

  /**
   * Acconto trattenuto: il cliente ha annullato dentro il preavviso e il
   * preventivo lo prevedeva (docs/CHANGELOG.md §348). L'acconto pagato vale
   * come importo del lavoro e passa al professionista dopo i soliti giorni
   * di blocco, con la stessa commissione. Restituisce quanto resta a lui.
   *
   * Al massimo il 30% del prezzo più basso (Luca, 23/12/2026,
   * docs/changelog/2026-12-23-ripensamento-14-giorni-soldi.md): quello che il
   * cliente ha pagato in più gli torna subito. Se Stripe non risponde passa
   * alla Finanza in "Pagamenti e rimborsi", e i soldi restano bloccati finché
   * non è partito.
   */
  async keepDeposit(jobPaymentId: string, priceMinEurCents: number | null = null, byUserId: string | null = null): Promise<number> {
    const jp = await this.prisma.jobPayment.findUniqueOrThrow({ where: { id: jobPaymentId }, include: { booking: { select: { clientId: true } } } });
    const paid = jp.paidEurCents - jp.refundedEurCents;
    if (jp.paymentMethod !== "MANOVIA" || jp.releasedAt || paid <= 0) return 0;
    const kept = keptDepositEurCents(paid, priceMinEurCents);
    if (kept < paid) {
      try {
        await this.refundOnline(jp.id, paid - kept, `Lavoro annullato tardi: al professionista resta al massimo il ${MAX_KEPT_DEPOSIT_PERCENT}% del prezzo.`, byUserId);
      } catch (err) {
        this.logger.error(`Rimborso oltre il ${MAX_KEPT_DEPOSIT_PERCENT}% non riuscito per ${jp.id}: ${(err as Error).message}`);
        await this.prisma.refund.create({
          data: { jobPaymentId: jp.id, amountEurCents: paid - kept, reason: `Lavoro annullato tardi: quanto supera il ${MAX_KEPT_DEPOSIT_PERCENT}% del prezzo (automatico non riuscito).`, requestedById: jp.booking.clientId },
        });
      }
    }
    const appFee = onlineFeeWithVatEurCents(kept);
    await this.prisma.jobPayment.update({
      where: { id: jp.id },
      data: {
        depositKeptAt: new Date(),
        grossAmountEurCents: kept,
        platformFeeEurCents: appFee,
        netAmountEurCents: Math.max(0, kept - appFee - jp.stripeFeeEurCents),
        onlineStage: "PAID",
        releaseDueAt: new Date(Date.now() + ONLINE_RELEASE_DAYS * DAY_MS),
      },
    });
    await this.auditLogService.record({
      entityType: "JobPayment",
      entityId: jp.id,
      fieldName: "depositKeptAt",
      newValue: { keptEurCents: kept },
      reason: "Il cliente ha annullato dentro il preavviso: l'acconto resta al professionista, come previsto nel preventivo.",
    });
    return kept;
  }

  /** Il cliente riapre il lavoro annullato prima dello sblocco: l'acconto torna a valere come acconto. */
  async undoKeepDeposit(jobPaymentId: string): Promise<void> {
    await this.prisma.jobPayment.updateMany({
      where: { id: jobPaymentId, depositKeptAt: { not: null }, releasedAt: null },
      data: { depositKeptAt: null, onlineStage: "DEPOSIT_PAID", releaseDueAt: null, platformFeeEurCents: 0 },
    });
  }

  /**
   * Visita di un lavoro ricorrente (docs/changelog/2026-11-09-lavori-ricorrenti.md):
   * prende cliente, carta e conto del professionista salvati con l'acconto
   * della prima visita, se la visita non li ha ancora. Il cliente l'ha
   * accettato con la scritta sulla pagina dell'acconto.
   */
  async adoptRecurringCard(jobPaymentId: string): Promise<void> {
    const jp = await this.prisma.jobPayment.findUnique({
      where: { id: jobPaymentId },
      select: { id: true, paymentMethod: true, savedPaymentMethodId: true, booking: { select: { recurringJobId: true, recurringNumber: true } } },
    });
    if (!jp || jp.paymentMethod !== "MANOVIA" || jp.savedPaymentMethodId || !jp.booking.recurringJobId || (jp.booking.recurringNumber ?? 1) <= 1) return;
    const first = await this.prisma.jobPayment.findFirst({
      where: { booking: { recurringJobId: jp.booking.recurringJobId, recurringNumber: 1 }, savedPaymentMethodId: { not: null } },
      select: { clientStripeCustomerId: true, savedPaymentMethodId: true, stripeDestinationAccountId: true, stripeDirectCharge: true },
    });
    if (!first?.clientStripeCustomerId || !first.savedPaymentMethodId || !first.stripeDestinationAccountId) return;
    await this.prisma.jobPayment.update({
      where: { id: jp.id },
      data: {
        clientStripeCustomerId: first.clientStripeCustomerId,
        savedPaymentMethodId: first.savedPaymentMethodId,
        stripeDestinationAccountId: first.stripeDestinationAccountId,
        stripeDirectCharge: first.stripeDirectCharge,
      },
    });
  }

  /**
   * Addebito del saldo sulla carta salvata con l'acconto, senza il cliente
   * presente (off-session). Se la banca lo rifiuta o chiede di confermare,
   * il cliente paga con il link come prima. Restituisce true se è riuscito.
   */
  private async chargeSavedCard(jobPaymentId: string, amount: number): Promise<boolean> {
    if (!this.stripe) return false;
    // Visita di un lavoro ricorrente: la carta è quella della prima visita.
    await this.adoptRecurringCard(jobPaymentId);
    const jp = await this.prisma.jobPayment.findUniqueOrThrow({
      where: { id: jobPaymentId },
      include: { booking: { select: { clientId: true, professionalProfile: { select: { businessName: true } }, quote: { select: { guidedRequestId: true } } } } },
    });
    if (!jp.clientStripeCustomerId || !jp.savedPaymentMethodId || !jp.stripeDestinationAccountId || jp.balanceDirect || jp.balancePaymentIntentId) return false;
    const suffix = statementSuffix(jp.booking.professionalProfile.businessName);
    // Con l'addebito diretto (§268) cliente e carta stanno sul conto del professionista.
    const account = chargeAccount(jp);
    let intent: Stripe.PaymentIntent;
    try {
      intent = await this.stripe.paymentIntents.create(
        {
          amount,
          currency: "eur",
          customer: jp.clientStripeCustomerId,
          payment_method: jp.savedPaymentMethodId,
          off_session: true,
          confirm: true,
          description: `Saldo del lavoro con ${jp.booking.professionalProfile.businessName}`,
          ...(account ? this.directChargeData(amount) : { ...this.destinationChargeData(jp.stripeDestinationAccountId, amount), transfer_group: jp.bookingId }),
          ...(suffix ? { statement_descriptor_suffix: suffix } : {}),
          metadata: { kind: "job_payment", part: "balance", auto: "true", jobPaymentId: jp.id, bookingId: jp.bookingId, ...(account ? { stripeAccount: account } : {}) },
        },
        { idempotencyKey: `job-auto-balance-${jp.id}-${jp.paidEurCents}-${amount}`, ...onAccount(account) },
      );
    } catch (err) {
      this.logger.warn(`Saldo automatico non riuscito per ${jp.id}: ${(err as Error).message}`);
      await this.prisma.jobPayment.update({ where: { id: jp.id }, data: { balanceAutoChargeFailedAt: new Date() } });
      return false;
    }
    if (intent.status !== "succeeded") {
      // Pagamento in sospeso o da confermare: il webhook lo registra se riesce, intanto vale il link.
      if (intent.status !== "processing") await this.prisma.jobPayment.update({ where: { id: jp.id }, data: { balanceAutoChargeFailedAt: new Date() } });
      return false;
    }
    // L'avviso al cliente (JOB_BALANCE_AUTO_CHARGED) lo manda recordPayment, una volta sola anche col webhook.
    await this.recordPayment(jp.id, "balance", intent.id, intent.amount, { notify: true, autoCharged: true, stripeAccount: account });
    return true;
  }

  // --- Pagamento a tappe (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md) ---

  /** Addebiti delle tappe pagate, dall'ultima alla prima: rimborsi e storni partono dal più recente. */
  private async stageIntents(jobPaymentId: string): Promise<string[]> {
    const stages = await this.prisma.jobPaymentStage.findMany({
      where: { jobPaymentId, stripePaymentIntentId: { not: null } },
      orderBy: { number: "desc" },
      select: { stripePaymentIntentId: true },
    });
    return stages.map((s) => s.stripePaymentIntentId).filter((id): id is string => !!id);
  }

  /**
   * Addebita una tappa confermata sulla carta salvata con l'acconto, come il
   * saldo (§267). Se la banca rifiuta o la carta non c'è, la tappa aspetta il
   * pagamento con il link (AWAITING_PAYMENT) e il cliente lo sa.
   */
  async chargeStage(stageId: string): Promise<boolean> {
    const stage = await this.prisma.jobPaymentStage.findUnique({
      where: { id: stageId },
      include: { jobPayment: { include: { booking: { select: { id: true, clientId: true, professionalProfile: { select: { businessName: true } }, quote: { select: { guidedRequestId: true } } } } } } },
    });
    if (!stage || stage.status !== "DONE" || stage.stripePaymentIntentId) return false;
    const jp = stage.jobPayment;
    const booking = jp.booking;
    const awaitLink = async () => {
      const moved = await this.prisma.jobPaymentStage.updateMany({ where: { id: stage.id, status: "DONE" }, data: { status: "AWAITING_PAYMENT", autoConfirmAt: null } });
      if (moved.count === 0) return false;
      await this.notificationsService.notify(booking.clientId, "JOB_STAGE_PAYMENT_DUE", {
        bookingId: booking.id,
        guidedRequestId: booking.quote?.guidedRequestId ?? null,
        stageId: stage.id,
        stageNumber: stage.number,
        amountEurCents: stage.amountEurCents,
        audience: "CLIENT",
      });
      return false;
    };
    if (!this.stripe || !jp.clientStripeCustomerId || !jp.savedPaymentMethodId || !jp.stripeDestinationAccountId || jp.balanceDirect) return awaitLink();
    const suffix = statementSuffix(booking.professionalProfile.businessName);
    const account = chargeAccount(jp);
    let intent: Stripe.PaymentIntent;
    try {
      intent = await this.stripe.paymentIntents.create(
        {
          amount: stage.amountEurCents,
          currency: "eur",
          customer: jp.clientStripeCustomerId,
          payment_method: jp.savedPaymentMethodId,
          off_session: true,
          confirm: true,
          description: `Tappa ${stage.number} del lavoro con ${booking.professionalProfile.businessName}`,
          ...(account ? this.directChargeData(stage.amountEurCents) : { ...this.destinationChargeData(jp.stripeDestinationAccountId, stage.amountEurCents), transfer_group: jp.bookingId }),
          ...(suffix ? { statement_descriptor_suffix: suffix } : {}),
          metadata: { kind: "job_payment", part: "stage", auto: "true", stageId: stage.id, jobPaymentId: jp.id, bookingId: jp.bookingId, ...(account ? { stripeAccount: account } : {}) },
        },
        { idempotencyKey: `job-stage-${stage.id}`, ...onAccount(account) },
      );
    } catch (err) {
      this.logger.warn(`Tappa ${stage.id} non addebitata: ${(err as Error).message}`);
      return awaitLink();
    }
    if (intent.status === "processing") return false;
    if (intent.status !== "succeeded") return awaitLink();
    return this.recordStagePayment(stage.id, intent.id, intent.amount, { stripeAccount: account });
  }

  /** Pagina di pagamento Stripe per una tappa che la carta salvata non ha pagato. */
  async createStageCheckout(clientUserId: string, stageId: string): Promise<{ url: string | null }> {
    const stage = await this.prisma.jobPaymentStage.findUnique({
      where: { id: stageId },
      include: { jobPayment: { include: { booking: { select: { id: true, clientId: true, status: true, professionalProfileId: true, professionalProfile: { select: { businessName: true } }, quote: { select: { guidedRequestId: true } } } } } } },
    });
    if (!stage || stage.jobPayment.booking.clientId !== clientUserId) throw new ForbiddenException("Questo lavoro non è tuo.");
    if (stage.status !== "AWAITING_PAYMENT") throw new BadRequestException(stage.status === "PAID" ? "Questa tappa risulta già pagata." : "Questa tappa non è da pagare.");
    const jp = stage.jobPayment;
    const booking = jp.booking;
    if (booking.status === "CANCELED") throw new BadRequestException("Il lavoro è stato annullato.");
    const back = booking.quote
      ? `${this.frontendUrl()}/le-mie-richieste?tab=lavori&open=${booking.quote.guidedRequestId}`
      : `${this.frontendUrl()}/le-mie-richieste?tab=lavori`;
    const suffix = statementSuffix(booking.professionalProfile.businessName);
    // Stesso modello dell'acconto: un lavoro non mescola i modelli.
    const viaDestination = !!jp.stripeDestinationAccountId && !jp.stripeDirectCharge;
    const account = jp.stripeDestinationAccountId ? await this.professionalAccount(booking.professionalProfileId, { direct: !viaDestination }) : null;
    if (!account) throw new BadRequestException("Il pagamento online di questo lavoro non è disponibile: scrivi al professionista.");
    const direct = !viaDestination;
    // Una sola pagina per la stessa tappa, anche da due schede insieme
    // (docs/changelog/2026-12-11-acconto-una-pagina-sola.md): stesso blocco del saldo.
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`job-checkout:${jp.id}`}))`;
        const reused = await this.reuseJobCheckout(jp.id, "stage", stage.amountEurCents, direct ? account : null, stage.id);
        if (reused) return { url: reused };
        return this.openStageCheckout(stage, jp.id, booking, account, direct, back, suffix);
      },
      { timeout: 30_000, maxWait: 30_000 },
    );
  }

  private async openStageCheckout(
    stage: { id: string; number: number; amountEurCents: number },
    jobPaymentId: string,
    booking: { id: string; professionalProfile: { businessName: string } },
    account: string,
    direct: boolean,
    back: string,
    suffix: string | null,
  ): Promise<{ url: string | null }> {
    const metadata = { kind: "job_payment", part: "stage", stageId: stage.id, jobPaymentId, bookingId: booking.id, ...(direct ? { stripeAccount: account } : {}) };
    const session = await this.requireStripe().checkout.sessions.create(
      {
        mode: "payment",
        ...EUR_ONLY,
        ...CARD_ONLY,
        line_items: [
          {
            price_data: { currency: "eur", unit_amount: stage.amountEurCents, product_data: { name: `Tappa ${stage.number} del lavoro con ${booking.professionalProfile.businessName}` } },
            quantity: 1,
          },
        ],
        payment_intent_data: {
          ...(direct ? this.directChargeData(stage.amountEurCents) : { ...this.destinationChargeData(account, stage.amountEurCents), transfer_group: booking.id }),
          ...(suffix ? { statement_descriptor_suffix: suffix } : {}),
          metadata,
        },
        success_url: `${back}&pagamento=completato`,
        cancel_url: back,
        metadata,
      },
      onAccount(direct ? account : null),
    );
    await this.prisma.jobPayment.update({ where: { id: jobPaymentId }, data: { checkoutSessionId: session.id } });
    return { url: session.url };
  }

  /**
   * Registra una tappa pagata (carta salvata, webhook o link). Idempotente:
   * chi segna per primo la tappa come pagata registra i soldi; un secondo
   * pagamento della stessa tappa (due schede, tappa chiusa a fine lavoro) si
   * rimborsa subito.
   */
  async recordStagePayment(stageId: string, paymentIntentId: string, amount: number, opts: { stripeAccount: string | null }): Promise<boolean> {
    const stage = await this.prisma.jobPaymentStage.findUnique({ where: { id: stageId }, include: { jobPayment: { include: { booking: true } } } });
    if (!stage) return false;
    if (stage.stripePaymentIntentId === paymentIntentId) return true;
    const claimed = await this.prisma.jobPaymentStage.updateMany({
      where: { id: stage.id, stripePaymentIntentId: null, status: { in: ["DONE", "AWAITING_PAYMENT"] } },
      data: { status: "PAID", paidAt: new Date(), stripePaymentIntentId: paymentIntentId, autoConfirmAt: null },
    });
    const jp = stage.jobPayment;
    if (claimed.count === 0) {
      await this.refundDuplicatePayment(jp.id, paymentIntentId, amount, opts.stripeAccount);
      return false;
    }
    const charge = await this.chargeOf(paymentIntentId, opts.stripeAccount);
    await this.prisma.jobPayment.update({
      where: { id: jp.id },
      data: {
        paidEurCents: { increment: amount },
        cardFeeEurCents: { increment: charge.fee },
        ...(charge.destination ? { stripeDestinationAccountId: charge.destination, applicationFeeEurCents: { increment: charge.applicationFeeAmount }, ...(charge.direct ? { stripeDirectCharge: true } : {}) } : {}),
      },
    });
    if (charge.destination) {
      await this.recordFeeEntry(jp.id, jp.booking.professionalProfileId, "HOLD", charge.applicationFeeAmount, `Tappa ${stage.number} online`, `HOLD:${paymentIntentId}`, amount, charge.fee);
    }
    await this.auditLogService.record({
      entityType: "JobPayment",
      entityId: jp.id,
      fieldName: "stages",
      newValue: { stageNumber: stage.number, amountEurCents: amount, stripeFeeEurCents: charge.fee, applicationFeeEurCents: charge.applicationFeeAmount },
      reason: `Tappa ${stage.number} pagata online (Stripe), bloccata sul conto del professionista fino alla fine del lavoro.`,
    });
    const pro = await this.prisma.professionalProfile.findUnique({ where: { id: jp.booking.professionalProfileId }, select: { userId: true } });
    const quote = jp.booking.quoteId ? await this.prisma.quote.findUnique({ where: { id: jp.booking.quoteId }, select: { guidedRequestId: true } }) : null;
    const payload = { bookingId: jp.bookingId, guidedRequestId: quote?.guidedRequestId ?? null, stageNumber: stage.number, amountEurCents: amount };
    if (pro) await this.notificationsService.notify(pro.userId, "JOB_STAGE_PAID", payload);
    await this.notificationsService.notify(jp.booking.clientId, "JOB_STAGE_CHARGED", {
      ...payload,
      audience: "CLIENT",
      cardBrand: charge.card?.brand ?? null,
      cardLast4: charge.card?.last4 ?? null,
      paymentRef: paymentIntentId,
    });
    return true;
  }

  /**
   * Webhook `payment_intent.succeeded` di un saldo addebitato sulla carta
   * salvata (§267): rete di sicurezza se la registrazione subito dopo
   * l'addebito non è andata a buon fine. Idempotente.
   */
  async handleAutoBalanceSucceeded(intent: Stripe.PaymentIntent): Promise<void> {
    if (intent.metadata?.kind !== "job_payment" || intent.metadata?.auto !== "true" || !intent.metadata.jobPaymentId) return;
    if (intent.metadata.part === "stage") {
      if (intent.metadata.stageId) await this.recordStagePayment(intent.metadata.stageId, intent.id, intent.amount, { stripeAccount: intent.metadata.stripeAccount ?? null });
      return;
    }
    await this.recordPayment(intent.metadata.jobPaymentId, "balance", intent.id, intent.amount, {
      notify: true,
      autoCharged: true,
      stripeAccount: intent.metadata.stripeAccount ?? null,
    });
  }

  /**
   * Sblocca i soldi al professionista se è il momento (conferma del cliente o
   * 7 giorni, nessuna segnalazione né contestazione aperta). Con l'addebito
   * sul suo conto (§249) restituisce il conguaglio della trattenuta e fa
   * partire il bonifico verso la sua banca; col vecchio modello trasferisce
   * dal conto della piattaforma.
   */
  async releaseIfDue(jobPaymentId: string, now: Date = new Date()): Promise<boolean> {
    const jp = await this.prisma.jobPayment.findUnique({
      where: { id: jobPaymentId },
      include: {
        booking: {
          include: {
            issue: { select: { status: true, appealedAt: true, appealDecision: true, refundPercent: true } },
            professionalProfile: { select: { id: true, userId: true, fiscalProfile: { select: { stripeConnectAccountId: true, stripePayoutsEnabled: true } } } },
            quote: { select: { guidedRequestId: true } },
          },
        },
      },
    });
    if (!jp || jp.paymentMethod !== "MANOVIA" || jp.releasedAt) return false;
    const booking = jp.booking;
    const issue = booking.issue;
    // Segnalazione accolta con rimborso parziale (§267): eseguito il rimborso,
    // il resto passa al professionista. Con il rimborso totale o ancora da
    // eseguire (in mano alla Finanza) i soldi restano bloccati.
    const partialRefundDone =
      issue?.status === "UPHELD" &&
      issue.refundPercent !== null &&
      issue.refundPercent < 100 &&
      (await this.prisma.refund.count({ where: { jobPaymentId: jp.id, status: { in: ["REQUESTED", "APPROVED"] } } })) === 0;
    const issueOpen = !!issue && (OPEN_ISSUE_STATUSES.includes(issue.status) || (issue.status === "UPHELD" && !partialRefundDone));
    // Acconto trattenuto per un annullamento dentro il preavviso (§348): il
    // lavoro non si fa, l'importo è l'acconto e si sblocca alla scadenza.
    const keptOnCancel = !!jp.depositKeptAt && booking.status === "CANCELED";
    // La parte da ridare al cliente non è ancora partita: niente bonifico prima.
    if (keptOnCancel && (await this.prisma.refund.count({ where: { jobPaymentId: jp.id, status: { in: ["REQUESTED", "APPROVED"] } } })) > 0) return false;
    const can = keptOnCancel
      ? jp.onlineStage === "PAID" && !issueOpen && !!jp.releaseDueAt && now.getTime() >= jp.releaseDueAt.getTime()
      : onlineCanRelease({
          stage: jp.onlineStage as JobPaymentOnlineStage | null,
          professionalCompletedAt: booking.professionalCompletedAt,
          clientConfirmedAt: booking.clientConfirmedCompletedAt,
          releaseDueAt: jp.releaseDueAt,
          issueOpen,
          now,
        });
    const finalAmountEurCents = keptOnCancel ? jp.grossAmountEurCents : booking.finalAmountEurCents;
    if (!can || finalAmountEurCents === null) return false;
    // Contestazione in banca aperta: i soldi restano bloccati finché la banca non decide.
    if (disputeOpen(jp)) return false;
    // Contestazione vinta ma cifra non ancora restituita da Stripe: si sblocca al suo ritorno (§267).
    if (jp.disputeRecoveredEurCents > 0) return false;

    // Col vecchio modello i soldi sono sulla piattaforma e serve un conto
    // Stripe attivo per trasferirli. Con l'addebito sul conto del
    // professionista sono già lì: manca solo il bonifico.
    const destinationModel = !!jp.stripeDestinationAccountId;
    const account = booking.professionalProfile.fiscalProfile;
    if (!destinationModel) {
      const transfersActive = account?.stripeConnectAccountId ? await this.accountActive(account.stripeConnectAccountId, account.stripePayoutsEnabled, "transfers") : false;
      if (!account?.stripeConnectAccountId || !transfersActive) {
        // Senza conto Stripe attivo i soldi restano in custodia: lo avvisiamo
        // e riproviamo al giro successivo.
        await this.notificationsService.notify(booking.professionalProfile.userId, "JOB_PAYOUT_ACCOUNT_NEEDED", {
          bookingId: booking.id,
          guidedRequestId: booking.quote?.guidedRequestId ?? null,
        });
        return false;
      }
    }
    if (!this.stripe) {
      this.logger.warn(`Sblocco di ${jp.id} rimandato: Stripe non configurato.`);
      return false;
    }
    const stripe = this.stripe;
    const balanceUnpaid = jp.onlineStage === "AWAITING_BALANCE";
    // Col saldo diretto (§237) il dovuto online è solo l'acconto: se l'importo
    // finale è più basso, la differenza torna al cliente.
    const onlineTarget = keptOnCancel ? finalAmountEurCents : onlineTargetEurCents(finalAmountEurCents, jp);
    const { payout, refundToClient } = onlinePayoutEurCents({
      finalAmountEurCents: onlineTarget,
      paidEurCents: jp.paidEurCents,
      refundedEurCents: jp.refundedEurCents,
      stripeFeeEurCents: jp.stripeFeeEurCents,
      // Commissione sul totale del lavoro anche con una parte rimborsata al
      // cliente (decisione dell'utente, §267); col saldo non pagato solo su
      // quanto incassato.
      appFeeEurCents: balanceUnpaid
        ? Math.round((jp.platformFeeEurCents * (jp.paidEurCents - jp.refundedEurCents)) / Math.max(1, onlineTarget))
        : jp.platformFeeEurCents,
    });

    // Update condizionato: due giri concorrenti non sbloccano due volte.
    const claimed = await this.prisma.jobPayment.updateMany({ where: { id: jp.id, releasedAt: null }, data: { releasedAt: now } });
    if (claimed.count === 0) return false;
    // Dopo il movimento dei soldi un errore successivo (scrittura sul
    // database) non deve più rimettere il pagamento in coda, altrimenti il
    // giro dopo li muoverebbe una seconda volta (docs/CHANGELOG.md §170).
    let moneyMoved = false;
    try {
      if (refundToClient > 0) await this.refundAcrossPayments(jp.id, refundToClient, "Differenza tra acconto e importo finale.", { beforeRelease: true });
      let netPayout = payout;
      let transfer: Stripe.Transfer | null = null;
      let debtRecovered = 0;
      // Parte già presa da Stripe dal suo saldo per rimborsi o contestazioni di altri lavori (§268).
      let takenByStripe = 0;
      // Commissioni di Stripe delle contestazioni di questo lavoro, sempre a suo carico.
      let disputeFee = 0;
      if (destinationModel) {
        // Il professionista ha già tutto sul suo conto meno la trattenuta: la
        // piattaforma tiene la trattenuta unica (§378) e restituisce il resto.
        // Se la trattenuta fosse più bassa (regola di commissione più alta
        // del 7%), la differenza resta a carico della piattaforma.
        const fresh = await this.prisma.jobPayment.findUniqueOrThrow({ where: { id: jp.id } });
        const collected = fresh.paidEurCents - fresh.refundedEurCents;
        const keep = Math.max(0, collected - payout);
        const extra = fresh.applicationFeeEurCents - keep;
        if (extra < 0) this.logger.warn(`Trattenuta di ${jp.id} più bassa del dovuto di ${-extra} centesimi.`);
        let gross = Math.max(0, collected - Math.min(fresh.applicationFeeEurCents, keep));
        // Con l'addebito diretto (§268) Stripe prende rimborsi e
        // contestazioni dal saldo del professionista anche oltre i soldi del
        // lavoro interessato, cioè da quelli ancora bloccati per altri: il
        // bonifico non supera quanto resta davvero sul conto, tolto ciò che
        // serve agli altri lavori.
        if (fresh.stripeDirectCharge && fresh.stripeDestinationAccountId) {
          // Stripe le ha già prese dal suo saldo: escono prima dai soldi di
          // questo lavoro, con la loro riga, e non sembrano prese per altri.
          disputeFee = Math.min(gross, disputeFeesTotal(fresh.disputeFees));
          gross -= disputeFee;
          // La trattenuta in più torna sul suo conto qui sotto, dopo questa
          // lettura del saldo: va contata, altrimenti sembrerebbe presa da
          // Stripe e resterebbe ferma sul conto (collaudo F-21, per esempio
          // un lavoro chiuso a meno dell'acconto pagato).
          const free = await this.unreservedBalance(fresh.stripeDestinationAccountId, fresh.id);
          takenByStripe = Math.max(0, gross - Math.min(Number.MAX_SAFE_INTEGER, free + Math.max(0, extra)));
          gross -= takenByStripe;
        }
        // Prima del bonifico si riprende (§267) quanto il professionista ci
        // deve per lavori precedenti (rimborsi o contestazioni dopo il
        // bonifico). I costi dei bonifici di Stripe sono nostri (§378).
        const debts = await this.professionalDebts(booking.professionalProfile.id);
        const toTake = Math.min(
          debts.reduce((sum, d) => sum + d.professionalDebtEurCents, 0),
          gross,
        );
        // Si tiene prima dalla parte di trattenuta da restituire, poi si
        // storna dal conto del professionista. Lo storno va prima della
        // restituzione: se non riesce, nessun soldo si è ancora mosso.
        const retained = Math.min(Math.max(0, extra), toTake);
        const reversed = toTake - retained > 0 ? await this.reverseFromProfessional(jp.id, toTake - retained, "release") : 0;
        if (extra - retained > 0) await this.returnApplicationFee(jp.id, extra - retained, "Conguaglio allo sblocco.");
        debtRecovered = retained + reversed;
        netPayout = gross - debtRecovered;
      } else if (payout > 0) {
        transfer = await stripe.transfers.create(
          { amount: payout, currency: "eur", destination: account!.stripeConnectAccountId!, transfer_group: booking.id },
          { idempotencyKey: `job-release-${jp.id}` },
        );
      }
      moneyMoved = true;
      if (debtRecovered > 0) await this.settleDebts(booking.professionalProfile.id, debtRecovered, jp.id);
      const after = await this.prisma.jobPayment.findUniqueOrThrow({ where: { id: jp.id } });
      const appFee = Math.max(0, after.paidEurCents - after.refundedEurCents - netPayout - after.stripeFeeEurCents - debtRecovered - takenByStripe - disputeFee);
      await this.prisma.jobPayment.update({
        where: { id: jp.id },
        data: {
          onlineStage: "RELEASED",
          status: "CONFIRMED",
          stripeTransferId: transfer?.id ?? null,
          netAmountEurCents: netPayout,
          platformFeeEurCents: appFee,
          releaseTakenByStripeEurCents: takenByStripe,
          releaseDebtRecoveredEurCents: debtRecovered,
          releaseDisputeFeeEurCents: disputeFee,
          ...(destinationModel ? { payoutPendingEurCents: netPayout } : {}),
          ...(balanceUnpaid ? { balanceUnpaidAt: now } : {}),
        },
      });
      // Col vecchio modello (soldi sulla piattaforma) la trattenuta si conosce solo adesso.
      if (!destinationModel) await this.recordFeeEntry(jp.id, booking.professionalProfile.id, "HOLD", appFee, "Pagamento online", `RELEASE:${jp.id}`, onlineTarget, jp.cardFeeEurCents + jp.stripeFeeEurCents);
      await this.recordRevenue(jp.id, booking.professionalProfile.id, appFee);
      await this.auditLogService.record({
        entityType: "JobPayment",
        entityId: jp.id,
        fieldName: "onlineStage",
        oldValue: jp.onlineStage,
        newValue: {
          stage: "RELEASED",
          payout: netPayout,
          refundToClient,
          balanceUnpaid,
          transferId: transfer?.id ?? null,
          destination: jp.stripeDestinationAccountId,
          debtRecovered,
          takenByStripe,
          disputeFee,
        },
        reason: balanceUnpaid
          ? "Saldo non pagato entro 7 giorni: al professionista quanto incassato."
          : destinationModel
            ? "Soldi sbloccati sul conto Stripe del professionista: parte il bonifico."
            : "Pagamento passato al professionista.",
      });
      await this.notificationsService.notify(booking.professionalProfile.userId, "JOB_PAYOUT_SENT", {
        bookingId: booking.id,
        guidedRequestId: booking.quote?.guidedRequestId ?? null,
        amountEurCents: netPayout,
        balanceUnpaid,
        debtRecoveredEurCents: debtRecovered,
        // Il conto nell'email: pagato dal cliente, trattenuta, bonifico (Luca, 20/12/2026,
        // docs/changelog/2026-12-20-email-pagamenti.md). La trattenuta è tutto quello che non è
        // né bonifico né una delle altre righe.
        collectedEurCents: after.paidEurCents - after.refundedEurCents,
        feeEurCents: Math.max(0, after.paidEurCents - after.refundedEurCents - netPayout - debtRecovered - takenByStripe - disputeFee),
        ...(disputeFee > 0 ? { disputeFeeEurCents: disputeFee } : {}),
        ...(takenByStripe > 0 ? { takenByStripeEurCents: takenByStripe } : {}),
      });
      if (balanceUnpaid) await this.reportUnpaidBalance(booking.id, booking.clientId, booking.quote?.guidedRequestId ?? null);
      if (destinationModel) await this.sendPayout(jp.id, now).catch((err) => this.logger.warn(`Bonifico rimandato per ${jp.id}: ${(err as Error).message}`));
      return true;
    } catch (err) {
      if (moneyMoved) {
        this.logger.error(`Sblocco di ${jp.id} eseguito su Stripe ma non registrato del tutto: ${(err as Error).message}`);
        return true;
      }
      await this.prisma.jobPayment.update({ where: { id: jp.id }, data: { releasedAt: null } });
      this.logger.error(`Sblocco non riuscito per ${jp.id}: ${(err as Error).message}`);
      return false;
    }
  }

  /**
   * Bonifico dal conto Stripe del professionista alla sua banca per un lavoro
   * sbloccato (docs/CHANGELOG.md §249). Parte solo se sul conto ci sono
   * abbastanza soldi disponibili senza toccare quelli ancora bloccati per
   * altri lavori; altrimenti si riprova al giro successivo (i soldi appena
   * pagati restano "in arrivo" su Stripe per qualche giorno).
   */
  async sendPayout(jobPaymentId: string, now: Date = new Date()): Promise<boolean> {
    if (!this.stripe) return false;
    const stripe = this.stripe;
    const jp = await this.prisma.jobPayment.findUnique({
      where: { id: jobPaymentId },
      include: { booking: { select: { id: true, professionalProfile: { select: { userId: true } }, quote: { select: { guidedRequestId: true } } } } },
    });
    const accountId = jp?.stripeDestinationAccountId;
    if (!jp || !accountId || jp.payoutPendingEurCents <= 0) return false;
    const amount = jp.payoutPendingEurCents;

    const funds = await this.accountFunds(accountId, jp.id);
    if (Math.min(funds.available, funds.free) < amount) return false;

    const claimed = await this.prisma.jobPayment.updateMany({ where: { id: jp.id, payoutPendingEurCents: amount }, data: { payoutPendingEurCents: 0 } });
    if (claimed.count === 0) return false;
    let payout: Stripe.Payout;
    try {
      payout = await stripe.payouts.create(
        { amount, currency: "eur", description: "Lavoro sbloccato", metadata: { kind: "job_payout", jobPaymentId: jp.id, bookingId: jp.bookingId } },
        { stripeAccount: accountId, idempotencyKey: `job-payout-${jp.id}-${jp.payoutSentEurCents}-${amount}` },
      );
    } catch (err) {
      const code = (err as { code?: string }).code;
      const insufficient = code === "balance_insufficient";
      await this.prisma.jobPayment.update({
        where: { id: jp.id },
        data: {
          payoutPendingEurCents: { increment: amount },
          ...(insufficient ? {} : { payoutFailedAt: now, payoutFailureMessage: (err as Error).message.slice(0, 500) }),
        },
      });
      if (!insufficient) {
        this.logger.error(`Bonifico non riuscito per ${jp.id}: ${(err as Error).message}`);
        if (!jp.payoutFailedAt) await this.notifyPayoutFailed(jp.booking.professionalProfile.userId, jp.booking.id, jp.booking.quote?.guidedRequestId ?? null, amount);
      }
      return false;
    }
    await this.prisma.jobPayment.update({
      where: { id: jp.id },
      data: {
        payoutSentEurCents: { increment: amount },
        stripePayoutId: payout.id,
        payoutSentAt: now,
        payoutPaidAt: null,
        payoutFailedAt: null,
        payoutFailureMessage: null,
      },
    });
    await this.auditLogService.record({
      entityType: "JobPayment",
      entityId: jp.id,
      fieldName: "stripePayoutId",
      newValue: { payoutId: payout.id, amountEurCents: amount },
      reason: "Bonifico verso la banca del professionista partito.",
    });
    return true;
  }

  /**
   * Soldi sul conto Stripe del professionista: disponibili ora e liberi,
   * cioè disponibili più in arrivo meno quelli che devono restare sul conto
   * per gli altri lavori (ancora bloccati, tolti quelli già presi per una
   * contestazione in banca, o sbloccati col bonifico in attesa).
   */
  private async accountFunds(accountId: string, excludeJobPaymentId: string): Promise<{ available: number; free: number }> {
    const balance = await this.requireStripe().balance.retrieve({}, { stripeAccount: accountId });
    const available = eurAmount(balance.available);
    const incoming = eurAmount(balance.pending);
    const others = await this.prisma.jobPayment.findMany({
      where: {
        stripeDestinationAccountId: accountId,
        id: { not: excludeJobPaymentId },
        OR: [{ releasedAt: null, onlineStage: { notIn: ["REFUNDED", "AWAITING_DEPOSIT"] } }, { payoutPendingEurCents: { gt: 0 } }],
      },
      select: {
        releasedAt: true,
        paidEurCents: true,
        refundedEurCents: true,
        applicationFeeEurCents: true,
        payoutPendingEurCents: true,
        disputeRecoveredEurCents: true,
        disputeFees: true,
      },
    });
    const reserved = others.reduce(
      (sum, o) =>
        sum +
        (o.releasedAt
          ? o.payoutPendingEurCents
          : Math.max(0, o.paidEurCents - o.refundedEurCents - o.applicationFeeEurCents - o.disputeRecoveredEurCents - disputeFeesTotal(o.disputeFees))),
      0,
    );
    return { available, free: available + incoming - reserved };
  }

  /** Quanto si può sbloccare per un lavoro senza toccare i soldi degli altri (§268). Se Stripe non risponde, nessun limite. */
  private async unreservedBalance(accountId: string, jobPaymentId: string): Promise<number> {
    try {
      return Math.max(0, (await this.accountFunds(accountId, jobPaymentId)).free);
    } catch (err) {
      this.logger.warn(`Saldo Stripe non letto per ${accountId}: ${(err as Error).message}`);
      return Number.MAX_SAFE_INTEGER;
    }
  }

  /** Webhook `payout.paid` / `payout.failed` / `payout.canceled` dal conto del professionista. */
  async handlePayoutEvent(payout: Stripe.Payout): Promise<void> {
    const jobPaymentId = payout.metadata?.jobPaymentId;
    if (!jobPaymentId) return;
    const jp = await this.prisma.jobPayment.findUnique({
      where: { id: jobPaymentId },
      include: { booking: { select: { id: true, professionalProfile: { select: { userId: true } }, quote: { select: { guidedRequestId: true } } } } },
    });
    if (!jp || jp.stripePayoutId !== payout.id) return;
    if (payout.status === "paid") {
      if (!jp.payoutPaidAt) await this.prisma.jobPayment.update({ where: { id: jp.id }, data: { payoutPaidAt: new Date((payout.arrival_date ?? Date.now() / 1000) * 1000) } });
      return;
    }
    if (payout.status !== "failed" && payout.status !== "canceled") return;
    // Stripe rimette i soldi sul conto del professionista: si riprova dopo che ha sistemato i dati bancari.
    const updated = await this.prisma.jobPayment.updateMany({
      where: { id: jp.id, stripePayoutId: payout.id },
      data: {
        stripePayoutId: null,
        payoutPendingEurCents: { increment: payout.amount },
        payoutSentEurCents: { decrement: payout.amount },
        payoutFailedAt: new Date(),
        payoutFailureMessage: (payout.failure_message ?? "Bonifico non riuscito.").slice(0, 500),
      },
    });
    if (updated.count === 0) return;
    await this.auditLogService.record({
      entityType: "JobPayment",
      entityId: jp.id,
      fieldName: "stripePayoutId",
      oldValue: payout.id,
      newValue: { status: payout.status, failureCode: payout.failure_code ?? null },
      reason: "Bonifico verso la banca del professionista non riuscito.",
    });
    await this.notifyPayoutFailed(jp.booking.professionalProfile.userId, jp.booking.id, jp.booking.quote?.guidedRequestId ?? null, payout.amount);
  }

  private async notifyPayoutFailed(userId: string, bookingId: string, guidedRequestId: string | null, amountEurCents: number): Promise<void> {
    await this.notificationsService.notify(userId, "JOB_PAYOUT_FAILED", { bookingId, guidedRequestId, amountEurCents });
  }

  /**
   * Riprova subito i bonifici in sospeso di un conto: quando il professionista
   * aggiorna il conto Stripe (anche quelli non riusciti) o quando Stripe rende
   * disponibili i suoi soldi (`skipFailed`: solo quelli in attesa, §249).
   */
  async retryPayoutsForAccount(accountId: string, options: { skipFailed?: boolean } = {}): Promise<void> {
    const rows = await this.prisma.jobPayment.findMany({
      where: { stripeDestinationAccountId: accountId, payoutPendingEurCents: { gt: 0 }, ...(options.skipFailed ? { payoutFailedAt: null } : {}) },
      select: { id: true },
    });
    for (const row of rows) await this.sendPayout(row.id).catch((err) => this.logger.warn(`Bonifico rimandato per ${row.id}: ${(err as Error).message}`));
  }

  /**
   * Prima di ogni pagamento o trasferimento si rilegge da Stripe se l'account
   * del professionista può accettare le carte (addebito diretto, §268) o
   * ricevere trasferimenti (modelli precedenti), buona pratica Stripe
   * (docs/CHANGELOG.md §236): il webhook può essere in ritardo o non
   * arrivare. Lo stato salvato è quello delle carte. Se Stripe non risponde
   * vale l'ultimo stato salvato.
   */
  private async accountActive(accountId: string, saved: boolean, kind: "cards" | "transfers"): Promise<boolean> {
    if (!this.stripe) return saved;
    try {
      const status = await readStripeConnectStatus(this.stripe, accountId);
      if (status.cardPaymentsActive !== saved) {
        await this.prisma.professionalFiscalProfile.updateMany({
          where: { stripeConnectAccountId: accountId },
          data: { stripeChargesEnabled: status.cardPaymentsActive, stripePayoutsEnabled: status.cardPaymentsActive, stripeRequirementsStatus: status.requirements },
        });
      }
      return kind === "cards" ? status.cardPaymentsActive : status.transfersActive;
    } catch (err) {
      this.logger.warn(`Stato Stripe non letto per ${accountId}: ${(err as Error).message}`);
      return saved;
    }
  }

  /**
   * Contestazione presso la banca del cliente (chargeback) su un acconto o un
   * saldo (webhook `charge.dispute.*`, docs/CHANGELOG.md §236). Decide la
   * banca, non noi né Stripe: finché è aperta l'accredito al professionista
   * resta bloccato e il nostro team deve mandare le prove dalla Dashboard
   * Stripe (preventivo accettato, chat, foto). Se la contestazione è persa la
   * cifra vale come restituita al cliente. Se i soldi erano già passati al
   * professionista, il recupero è una decisione del team (Finanza).
   * Restituisce false se il pagamento non è di un lavoro.
   */
  async handleStripeDispute(dispute: Stripe.Dispute): Promise<boolean> {
    const paymentIntentId = typeof dispute.payment_intent === "string" ? dispute.payment_intent : dispute.payment_intent?.id;
    if (!paymentIntentId) return false;
    const jp = await this.prisma.jobPayment.findFirst({
      where: { OR: jobPaymentIntentWhere(paymentIntentId) },
      include: { booking: { select: { id: true, professionalProfileId: true, professionalProfile: { select: { userId: true } }, quote: { select: { guidedRequestId: true } } } } },
    });
    if (!jp) return false;

    const closed = CLOSED_DISPUTE_STATUSES.includes(dispute.status);
    // Ogni addebito (acconto, saldo) ha la sua contestazione: stato di
    // ciascuna in `disputeStatuses` (collaudo F-21). Stripe manda più notizie
    // quasi insieme (chiusura e soldi restituiti o ripresi, prova dal vivo del
    // 29/10, docs/changelog/2026-10-29-contestazioni-doppie.md): apertura e
    // chiusura di ognuna le segna una sola, così avvisi, rimborso e debito non
    // si ripetono.
    let current = jp;
    let statuses = disputeStatusesOf(current);
    let opened = false;
    let justClosed = false;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const prev = statuses[dispute.id];
      // Una notizia arrivata in ritardo non riapre una contestazione già chiusa.
      if (prev && CLOSED_DISPUTE_STATUSES.includes(prev) && !closed) return true;
      if (prev === dispute.status) break;
      const next = { ...statuses, [dispute.id]: dispute.status };
      // Quale pagamento e quanto, per l'archivio dell'Admin (senza chiedere a Stripe).
      const details = {
        ...jsonObject(current.disputeDetails),
        [dispute.id]: {
          payment: paymentIntentId === jp.balancePaymentIntentId ? "BALANCE" : paymentIntentId === jp.stripePaymentIntentId ? "DEPOSIT" : "STAGE",
          amountEurCents: dispute.amount,
        },
      };
      const claim = await this.prisma.jobPayment.updateMany({
        where: { id: jp.id, disputeStatuses: { equals: (current.disputeStatuses ?? {}) as Prisma.InputJsonValue } },
        data: { disputeStatuses: next, disputeDetails: details },
      });
      if (claim.count === 1) {
        opened = prev === undefined;
        justClosed = closed && !(prev && CLOSED_DISPUTE_STATUSES.includes(prev));
        statuses = next;
        break;
      }
      // Un'altra notizia è arrivata intanto: si rilegge e si riprova.
      const fresh = await this.prisma.jobPayment.findUnique({ where: { id: jp.id } });
      if (!fresh) return true;
      current = { ...jp, ...fresh };
      statuses = disputeStatusesOf(current);
    }
    jp.refundedEurCents = current.refundedEurCents;
    jp.releasedAt = current.releasedAt;
    // La contestazione mostrata (prove, scadenza) è una ancora aperta, se c'è.
    const openIds = Object.keys(statuses).filter((id) => !CLOSED_DISPUTE_STATUSES.includes(statuses[id]!));
    const anyOpen = openIds.length > 0;
    const shownId = anyOpen ? (openIds.includes(dispute.id) ? dispute.id : openIds[0]!) : dispute.id;
    const lost = dispute.status === "lost";
    // Contestazione persa: la banca ha restituito la cifra al cliente.
    const lostAmount = justClosed && lost ? Math.min(dispute.amount, jp.paidEurCents - jp.refundedEurCents) : 0;
    const refunded = jp.refundedEurCents + lostAmount;
    let statusData: Record<string, unknown> = {};
    if (anyOpen) statusData = { status: "DISPUTED" };
    else if (justClosed && lostAmount > 0 && refunded >= jp.paidEurCents) {
      statusData = { status: "REFUNDED", onlineStage: "REFUNDED", releasedAt: jp.releasedAt ?? new Date() };
    } else if (justClosed) statusData = { status: jp.releasedAt ? "CONFIRMED" : "PENDING" };
    await this.prisma.jobPayment.update({
      where: { id: jp.id },
      data: {
        stripeDisputeId: shownId,
        stripeDisputeStatus: statuses[shownId] ?? dispute.status,
        stripeDisputedAt: jp.stripeDisputedAt ?? new Date(),
        ...(shownId === dispute.id
          ? {
              stripeDisputeDueBy: dispute.evidence_details?.due_by ? new Date(dispute.evidence_details.due_by * 1000) : null,
              stripeDisputeReason: dispute.reason ?? null,
            }
          : {}),
        ...(justClosed && !anyOpen ? { stripeDisputeClosedAt: new Date() } : {}),
        // Solo chi ha chiuso scrive il rimborso, sommandolo a quelli delle altre contestazioni.
        ...(justClosed && lostAmount > 0 ? { refundedEurCents: { increment: lostAmount } } : {}),
        ...statusData,
      },
    });
    if (jp.stripeDirectCharge) await this.syncDisputeFee(jp.id, dispute);
    // Addebito sul conto del professionista (§249, §267): la cifra persa si
    // riprende dal suo conto, quello che non c'è più diventa un suo debito.
    let debtAdded = 0;
    if (justClosed && jp.stripeDestinationAccountId) {
      debtAdded = await this.settleClosedDispute(jp, dispute, lostAmount).catch((err) => {
        this.logger.error(`Contestazione chiusa ${dispute.id}: recupero dal conto del professionista non riuscito: ${(err as Error).message}`);
        return 0;
      });
    }
    await this.auditLogService.record({
      entityType: "JobPayment",
      entityId: jp.id,
      fieldName: "stripeDisputeStatus",
      oldValue: jp.stripeDisputeStatus,
      newValue: { disputeId: dispute.id, status: dispute.status, reason: dispute.reason, amountEurCents: dispute.amount, lostAmount, debtAdded },
      reason: closed ? `Contestazione in banca chiusa: ${dispute.status}.` : "Contestazione aperta dal cliente presso la sua banca.",
    });

    // Avvisiamo una volta all'apertura e una alla chiusura, non a ogni cambio intermedio.
    if (opened || justClosed) {
      const payload = {
        bookingId: jp.bookingId,
        guidedRequestId: jp.booking.quote?.guidedRequestId ?? null,
        amountEurCents: dispute.amount,
        status: dispute.status,
        alreadyReleased: !!jp.releasedAt,
        debtEurCents: debtAdded,
        // Commissione di Stripe, sempre a suo carico: detta nell'email d'apertura.
        feeEurCents: disputeStripeFeeEurCents(dispute),
      };
      await this.notifyFinanceAdmins("ADMIN_STRIPE_DISPUTE", payload);
      await this.notificationsService.notify(jp.booking.professionalProfile.userId, "JOB_STRIPE_DISPUTE", payload);
    }
    // Chiusa l'ultima contestazione senza perdere tutto: se era il momento, l'accredito parte subito.
    if (justClosed && !anyOpen && statusData.status !== "REFUNDED") await this.releaseIfDue(jp.id).catch(() => false);
    return true;
  }

  /**
   * Soldi di una contestazione in banca (webhook
   * `charge.dispute.funds_withdrawn` / `funds_reinstated`, §267, §268).
   * Addebito diretto: Stripe prende la cifra dal saldo del professionista e
   * gliela rimette se si vince; qui si tiene solo il conto di quanto è
   * uscito dai soldi di questo lavoro. Addebito a destinazione: Stripe prende
   * cifra e commissione dal conto della piattaforma e la cifra si riprende
   * subito dai soldi del lavoro ancora bloccati sul conto del professionista,
   * così non la anticipiamo noi; se si vince torna a lui. Restituisce false
   * se il pagamento non è di un lavoro.
   */
  async handleStripeDisputeFunds(dispute: Stripe.Dispute, kind: "withdrawn" | "reinstated"): Promise<boolean> {
    if (!(await this.handleStripeDispute(dispute))) return false;
    const paymentIntentId = typeof dispute.payment_intent === "string" ? dispute.payment_intent : dispute.payment_intent?.id;
    const jp = await this.prisma.jobPayment.findFirst({ where: { OR: jobPaymentIntentWhere(paymentIntentId) } });
    if (!jp?.stripeDestinationAccountId || !this.stripe) return true;

    // Acconto e saldo sono due addebiti: una carta contestata li contesta
    // tutti e due e ognuno ha la sua contestazione (collaudo F-21: prima si
    // contava solo la prima, e la seconda abbassava di nascosto i bonifici
    // degli altri lavori).
    const funds = disputeFundsOf(jp.disputeFunds);
    if (kind === "withdrawn") {
      if (dispute.id in funds || CLOSED_DISPUTE_STATUSES.includes(dispute.status)) return true;
      // Solo i soldi ancora sul suo conto per questo lavoro: bloccati o sbloccati ma col bonifico non ancora partito.
      const frozen = jp.releasedAt
        ? jp.payoutPendingEurCents
        : Math.max(0, jp.paidEurCents - jp.refundedEurCents - jp.applicationFeeEurCents - jp.disputeRecoveredEurCents);
      const target = Math.min(dispute.amount, frozen);
      const recovered = target <= 0 ? 0 : jp.stripeDirectCharge ? target : await this.reverseFromProfessional(jp.id, target, `dispute-${dispute.id}`);
      // Segnata anche a zero: alla vittoria si sa che è già stata contata.
      const claimed = await this.prisma.jobPayment.updateMany({
        where: { id: jp.id, disputeRecoveredEurCents: jp.disputeRecoveredEurCents },
        data: {
          disputeFunds: { ...funds, [dispute.id]: recovered },
          disputeRecoveredEurCents: { increment: recovered },
          ...(jp.releasedAt && recovered > 0 ? { payoutPendingEurCents: { decrement: recovered } } : {}),
        },
      });
      if (claimed.count === 0 || recovered <= 0) return true;
      await this.auditLogService.record({
        entityType: "JobPayment",
        entityId: jp.id,
        fieldName: "disputeRecoveredEurCents",
        newValue: { disputeId: dispute.id, recovered },
        reason: jp.stripeDirectCharge
          ? "Contestazione in banca: Stripe ha preso la cifra dal saldo del professionista."
          : "Contestazione in banca: cifra ripresa subito dai soldi bloccati del professionista.", // glossario: ok (registro Admin)
      });
      return true;
    }

    const taken = funds[dispute.id];
    // Già sistemata (-1), oppure mai contata e i soldi erano ancora bloccati.
    if (taken === DISPUTE_SETTLED || (taken === undefined && !jp.releasedAt)) return true;
    const part = Math.max(0, taken ?? 0);
    if (jp.stripeDirectCharge) {
      // Vinta: Stripe rimette tutta la cifra sul suo saldo. Dopo lo sblocco va
      // tutta nel bonifico, anche la parte presa dai soldi di altri lavori,
      // che in quel caso hanno avuto un bonifico più basso.
      const back = jp.releasedAt ? dispute.amount : part;
      const claimed = await this.prisma.jobPayment.updateMany({
        where: { id: jp.id, disputeRecoveredEurCents: jp.disputeRecoveredEurCents },
        data: {
          disputeFunds: { ...funds, [dispute.id]: DISPUTE_SETTLED },
          disputeRecoveredEurCents: { decrement: part },
          disputeReturnTransferId: `reinstated-${dispute.id}`,
          ...(jp.releasedAt ? { payoutPendingEurCents: { increment: back } } : {}),
        },
      });
      if (claimed.count === 0) return true;
      await this.auditLogService.record({
        entityType: "JobPayment",
        entityId: jp.id,
        fieldName: "disputeRecoveredEurCents",
        oldValue: jp.disputeRecoveredEurCents,
        newValue: { disputeId: dispute.id, reinstated: back },
        reason: "Contestazione in banca vinta: Stripe ha rimesso la cifra sul saldo del professionista.",
      });
      if (jp.releasedAt) await this.sendPayout(jp.id).catch((err) => this.logger.warn(`Bonifico rimandato per ${jp.id}: ${(err as Error).message}`));
      else await this.releaseIfDue(jp.id).catch(() => false);
      return true;
    }

    const amount = part;
    if (amount <= 0) return true;
    // Contestazione vinta: Stripe ha rimesso i soldi sul conto della piattaforma, tornano al professionista.
    const transfer = await this.stripe.transfers.create(
      { amount, currency: "eur", destination: jp.stripeDestinationAccountId, transfer_group: jp.bookingId, metadata: { jobPaymentId: jp.id, disputeId: dispute.id } },
      { idempotencyKey: `job-dispute-return-${dispute.id}` },
    );
    await this.prisma.jobPayment.update({
      where: { id: jp.id },
      data: {
        disputeFunds: { ...funds, [dispute.id]: DISPUTE_SETTLED },
        disputeRecoveredEurCents: { decrement: amount },
        disputeReturnTransferId: transfer.id,
        ...(jp.releasedAt ? { payoutPendingEurCents: { increment: amount } } : {}),
      },
    });
    await this.auditLogService.record({
      entityType: "JobPayment",
      entityId: jp.id,
      fieldName: "disputeRecoveredEurCents",
      oldValue: amount,
      newValue: { disputeId: dispute.id, transferId: transfer.id },
      reason: "Contestazione in banca vinta: cifra restituita al professionista.",
    });
    if (jp.releasedAt) await this.sendPayout(jp.id).catch((err) => this.logger.warn(`Bonifico rimandato per ${jp.id}: ${(err as Error).message}`));
    else await this.releaseIfDue(jp.id).catch(() => false);
    return true;
  }

  /**
   * Commissione di Stripe della contestazione (addebito diretto): Stripe la
   * prende dal saldo del professionista insieme alla cifra contestata ed è
   * sempre a suo carico, vinta o persa (decisione di Luca,
   * docs/changelog/2026-11-03-commissione-contestazioni.md). Si salva per
   * ogni contestazione, così allo sblocco esce dai soldi di questo lavoro con
   * la sua riga e non abbassa di nascosto i bonifici degli altri. Dopo lo
   * sblocco esce (o, se Stripe la restituisce, torna) nel bonifico ancora da
   * fare. La stessa notizia arrivata più volte conta una volta.
   */
  private async syncDisputeFee(jobPaymentId: string, dispute: Stripe.Dispute): Promise<void> {
    const fee = disputeStripeFeeEurCents(dispute);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const jp = await this.prisma.jobPayment.findUnique({
        where: { id: jobPaymentId },
        select: { disputeFees: true, releasedAt: true, payoutPendingEurCents: true },
      });
      if (!jp) return;
      const fees = disputeFundsOf(jp.disputeFees);
      const before = fees[dispute.id] ?? 0;
      if (fee === before) return;
      const delta = fee - before;
      const pending = jp.releasedAt ? (delta > 0 ? -Math.min(delta, jp.payoutPendingEurCents) : -delta) : 0;
      const claim = await this.prisma.jobPayment.updateMany({
        where: { id: jobPaymentId, disputeFees: { equals: (jp.disputeFees ?? {}) as Prisma.InputJsonValue } },
        data: {
          disputeFees: { ...fees, [dispute.id]: fee },
          ...(pending !== 0 ? { payoutPendingEurCents: { increment: pending } } : {}),
        },
      });
      if (claim.count === 0) continue;
      await this.auditLogService.record({
        entityType: "JobPayment",
        entityId: jobPaymentId,
        fieldName: "disputeFees",
        oldValue: before,
        newValue: { disputeId: dispute.id, feeEurCents: fee },
        reason: "Commissione di Stripe della contestazione, presa dal saldo del professionista.",
      });
      return;
    }
  }

  /**
   * Contestazione chiusa su un addebito sul conto del professionista.
   * Addebito diretto (§268): persa, Stripe ha già preso la cifra dal suo
   * saldo; prima dello sblocco la trattenuta in più gli torna, dopo gli torna
   * la nostra parte (commissione e costi) se la colpa non è sua. Addebito a
   * destinazione: persa, si riprende
   * dal conto del professionista la sua parte non ancora ripresa
   * all'apertura (solo i soldi del lavoro ancora lì) e il resto diventa un
   * suo debito, recuperato dai lavori successivi (§267); se il motivo
   * dipende dal lavoro anche commissione di Stripe e costi del pagamento.
   * Restituisce il debito aggiunto.
   */
  private async settleClosedDispute(
    jp: {
      id: string;
      releasedAt: Date | null;
      disputeRecoveredEurCents: number;
      disputeFunds: Prisma.JsonValue;
      netAmountEurCents: number;
      payoutPendingEurCents: number;
      paidEurCents: number;
      refundedEurCents: number;
      platformFeeEurCents: number;
      stripeFeeEurCents: number;
      stripeDirectCharge: boolean;
    },
    dispute: Stripe.Dispute,
    lostAmount: number,
  ): Promise<number> {
    if (dispute.status !== "lost") {
      // Vinta o chiusa: con l'addebito diretto la commissione l'ha già presa
      // Stripe dal suo saldo (syncDisputeFee). Con l'addebito a destinazione
      // l'ha pagata la piattaforma: è comunque a suo carico, con l'IVA
      // (decisione di Luca, docs/changelog/2026-11-03-commissione-contestazioni.md).
      if (jp.stripeDirectCharge) return 0;
      const fee = disputeStripeFeeEurCents(dispute);
      if (fee <= 0) return 0;
      const feeCosts = fee + vatOnEurCents(fee);
      await this.chargeCosts(jp.id, feeCosts, "Commissione della contestazione in banca", `COSTS:${dispute.id}`);
      await this.addProfessionalDebt(jp.id, feeCosts, `Commissione della contestazione in banca (${dispute.id}).`);
      return feeCosts;
    }
    // Solo la parte presa da questa contestazione: l'altro addebito può averne una sua ancora aperta.
    const funds = disputeFundsOf(jp.disputeFunds);
    const early = Math.max(0, funds[dispute.id] ?? 0);
    const settled = { disputeFunds: { ...funds, [dispute.id]: DISPUTE_SETTLED }, disputeRecoveredEurCents: { decrement: early } };
    const fault = PROFESSIONAL_FAULT_DISPUTE_REASONS.includes(dispute.reason);
    let debt = 0;
    // Costi ribaddebitati con l'IVA (§378): vanno anche nella fattura del mese.
    let costs = 0;
    if (jp.stripeDirectCharge) {
      await this.prisma.jobPayment.update({ where: { id: jp.id }, data: settled });
      if (!jp.releasedAt) {
        await this.keepProfessionalBalancePositive(await this.prisma.jobPayment.findUniqueOrThrow({ where: { id: jp.id } }));
        if (fault) costs += this.faultCostsEurCents(jp, lostAmount);
      } else {
        const proShare = Math.min(lostAmount, jp.netAmountEurCents);
        await this.prisma.jobPayment.update({ where: { id: jp.id }, data: { netAmountEurCents: { decrement: proShare } } });
        if (!fault && lostAmount > proShare) await this.returnApplicationFee(jp.id, lostAmount - proShare, `Contestazione in banca persa (${dispute.id}): la nostra parte torna al professionista.`);
      }
      // La commissione di Stripe l'ha già presa Stripe dal suo saldo (syncDisputeFee): non si addebita una seconda volta.
      await this.chargeCosts(jp.id, costs, "Costi della contestazione in banca persa", `COSTS:${dispute.id}`);
      if (costs > 0) await this.addProfessionalDebt(jp.id, costs, `Contestazione in banca persa (${dispute.id}).`);
      return costs;
    }
    if (!jp.releasedAt) {
      const rest = Math.max(0, lostAmount - early);
      const got = rest > 0 ? await this.reverseFromProfessional(jp.id, rest, `dispute-${dispute.id}`) : 0;
      debt += rest - got;
      await this.prisma.jobPayment.update({ where: { id: jp.id }, data: settled });
      await this.keepProfessionalBalancePositive(await this.prisma.jobPayment.findUniqueOrThrow({ where: { id: jp.id } }));
    } else {
      const proShare = Math.max(0, Math.min(lostAmount, jp.netAmountEurCents) - early);
      const fromPending = Math.min(proShare, jp.payoutPendingEurCents);
      const got = fromPending > 0 ? await this.reverseFromProfessional(jp.id, fromPending, `dispute-${dispute.id}`) : 0;
      debt += proShare - got;
      await this.prisma.jobPayment.update({
        where: { id: jp.id },
        data: { ...settled, payoutPendingEurCents: { decrement: got }, netAmountEurCents: { decrement: got + early } },
      });
    }
    // La commissione di Stripe, pagata dalla piattaforma, è sempre a suo carico (decisione di Luca).
    costs += disputeFeeWithVatEurCents(dispute);
    if (fault) {
      const faultCosts = this.faultCostsEurCents(jp, lostAmount);
      // Dopo lo sblocco è la sua parte della cifra persa, non un costo nuovo.
      costs += jp.releasedAt ? 0 : faultCosts;
      if (jp.releasedAt) debt += faultCosts;
    }
    await this.chargeCosts(jp.id, costs, "Costi della contestazione in banca persa", `COSTS:${dispute.id}`);
    if (debt + costs > 0) await this.addProfessionalDebt(jp.id, debt + costs, `Contestazione in banca persa (${dispute.id}).`);
    return debt + costs;
  }

  /**
   * Quello che la piattaforma rimetterebbe su una cifra rimborsata o persa
   * (la trattenuta unica, che copre anche la carta che Stripe non
   * restituisce e resta a noi: decisioni dell'utente, §267 e §378), da
   * mettere a carico del professionista quando è colpa sua.
   */
  private faultCostsEurCents(
    jp: { releasedAt: Date | null; netAmountEurCents: number; paidEurCents: number; refundedEurCents: number; platformFeeEurCents: number; stripeFeeEurCents: number },
    amount: number,
  ): number {
    if (jp.releasedAt) return Math.max(0, amount - Math.min(amount, jp.netAmountEurCents));
    // Prima dello sblocco la trattenuta la paga già lui allo sblocco; se
    // tutto torna al cliente lo sblocco non c'è più (e la trattenuta gli è
    // stata restituita): diventa un suo debito.
    return jp.refundedEurCents + amount >= jp.paidEurCents ? jp.stripeFeeEurCents + onlineFeeWithVatEurCents(jp.paidEurCents) : 0;
  }

  /** Debito del professionista verso la piattaforma, recuperato dai suoi sblocchi successivi (§267). */
  private async addProfessionalDebt(jobPaymentId: string, amountEurCents: number, reason: string): Promise<void> {
    if (amountEurCents <= 0) return;
    const jp = await this.prisma.jobPayment.update({
      where: { id: jobPaymentId },
      data: { professionalDebtEurCents: { increment: amountEurCents } },
      include: { booking: { select: { id: true, professionalProfile: { select: { userId: true } }, quote: { select: { guidedRequestId: true } } } } },
    });
    await this.auditLogService.record({
      entityType: "JobPayment",
      entityId: jobPaymentId,
      fieldName: "professionalDebtEurCents",
      newValue: { added: amountEurCents, total: jp.professionalDebtEurCents },
      reason,
    });
    await this.notificationsService.notify(jp.booking.professionalProfile.userId, "JOB_PAYMENT_DEBT", {
      bookingId: jp.booking.id,
      guidedRequestId: jp.booking.quote?.guidedRequestId ?? null,
      amountEurCents,
    });
  }

  /** Debiti ancora aperti del professionista, dal più vecchio. */
  private professionalDebts(professionalProfileId: string) {
    return this.prisma.jobPayment.findMany({
      where: { booking: { professionalProfileId }, professionalDebtEurCents: { gt: 0 } },
      orderBy: { createdAt: "asc" },
      select: { id: true, professionalDebtEurCents: true },
    });
  }

  /** Segna come pagata una cifra ripresa dallo sblocco di `fromJobPaymentId`, dal debito più vecchio. */
  private async settleDebts(professionalProfileId: string, amountEurCents: number, fromJobPaymentId: string): Promise<void> {
    let remaining = amountEurCents;
    for (const debt of await this.professionalDebts(professionalProfileId)) {
      if (remaining <= 0) break;
      const part = Math.min(remaining, debt.professionalDebtEurCents);
      const done = await this.prisma.jobPayment.updateMany({
        where: { id: debt.id, professionalDebtEurCents: { gte: part } },
        data: { professionalDebtEurCents: { decrement: part } },
      });
      if (done.count === 0) continue;
      remaining -= part;
      await this.auditLogService.record({
        entityType: "JobPayment",
        entityId: debt.id,
        fieldName: "professionalDebtEurCents",
        newValue: { recovered: part, fromJobPaymentId },
        reason: "Debito del professionista recuperato dallo sblocco di un altro lavoro.",
      });
    }
  }

  /** Avviso agli admin Finanza (o senza ruoli specifici / SUPER). */
  async notifyFinanceAdmins(type: string, payload: Record<string, unknown>): Promise<void> {
    const admins = await this.prisma.user.findMany({ where: { role: "ADMIN", deletedAt: null }, select: { id: true, adminRoles: true } });
    for (const admin of admins) {
      const roles = admin.adminRoles ?? [];
      if (roles.length === 0 || roles.includes("SUPER") || roles.includes("FINANCE")) {
        await this.notificationsService.notify(admin.id, type, payload as never);
      }
    }
  }

  /** Saldo non pagato (decisione dell'utente): avviso al cliente e al nostro team. */
  private async reportUnpaidBalance(bookingId: string, clientId: string, guidedRequestId: string | null): Promise<void> {
    await this.notificationsService.notify(clientId, "JOB_BALANCE_UNPAID", { bookingId, guidedRequestId, audience: "CLIENT" });
    await this.notifyFinanceAdmins("ADMIN_JOB_BALANCE_UNPAID", { bookingId });
  }

  /** Ogni ora: i pagamenti online arrivati al momento dello sblocco, poi i bonifici in attesa. */
  @ScheduledJob(CronExpression.EVERY_HOUR)
  async runReleases(now: Date = new Date()): Promise<number> {
    const due = await this.prisma.jobPayment.findMany({
      where: { paymentMethod: "MANOVIA", releasedAt: null, onlineStage: { in: ["PAID", "AWAITING_BALANCE"] }, releaseDueAt: { lte: now } },
      select: { id: true },
    });
    let released = 0;
    for (const row of due) {
      try {
        if (await this.releaseIfDue(row.id, now)) released += 1;
      } catch (err) {
        this.logger.error(`Sblocco non riuscito per ${row.id}: ${(err as Error).message}`);
      }
    }
    await this.runPayouts(now);
    await this.alertLongHolds(now);
    await this.remindDisputeDeadlines(now).catch((err) => this.logger.error(`Avvisi sulle scadenze delle contestazioni non riusciti: ${(err as Error).message}`));
    await this.remindUnpaidBalances(now).catch((err) => this.logger.error(`Promemoria dei saldi da pagare non riusciti: ${(err as Error).message}`));
    return released;
  }

  /**
   * Promemoria al cliente del saldo da pagare (Luca, 22/12/2026,
   * docs/changelog/2026-12-22-dopo-la-conferma-quattro-migliorie.md): prima arrivava solo l'email a lavoro
   * terminato e poi, allo sblocco, "Saldo non pagato". A metà dei 7 giorni, una volta sola, mai di notte, con
   * il giorno entro cui pagare. Niente promemoria con l'addebito automatico in corso (lo prendiamo noi), con il
   * resto da pagare direttamente o con una segnalazione (lì l'email dopo la chiusura ha già la sua scadenza).
   */
  async remindUnpaidBalances(now: Date = new Date()): Promise<number> {
    if (jobIssueDeadlineOutOfNight(now).getTime() !== now.getTime()) return 0;
    const rows = await this.prisma.jobPayment.findMany({
      where: {
        paymentMethod: "MANOVIA",
        onlineStage: "AWAITING_BALANCE",
        balanceDirect: false,
        releasedAt: null,
        balanceAutoChargeAt: null,
        balanceUnpaidAt: null,
        balanceReminderSentAt: null,
        releaseDueAt: { gt: now },
        booking: { issue: null, professionalCompletedAt: { not: null }, finalAmountEurCents: { not: null } },
      },
      include: { booking: { select: { id: true, clientId: true, finalAmountEurCents: true, professionalCompletedAt: true, quote: { select: { guidedRequestId: true } } } } },
    });
    let sent = 0;
    for (const jp of rows) {
      const at = balanceReminderAt(jp.booking.professionalCompletedAt!, jp.releaseDueAt!);
      if (!at || now < at) continue;
      const due = onlineBalanceDueEurCents(onlineTargetEurCents(jp.booking.finalAmountEurCents!, jp), jp.paidEurCents);
      if (due <= 0) continue;
      const claimed = await this.prisma.jobPayment.updateMany({ where: { id: jp.id, balanceReminderSentAt: null }, data: { balanceReminderSentAt: now } });
      if (claimed.count === 0) continue;
      await this.notificationsService.notify(jp.booking.clientId, "JOB_BALANCE_DUE", {
        bookingId: jp.booking.id,
        guidedRequestId: jp.booking.quote?.guidedRequestId ?? null,
        amountEurCents: due,
        audience: "CLIENT",
        reminder: true,
        finalAmountEurCents: jp.booking.finalAmountEurCents,
        paidEurCents: jp.paidEurCents,
        releaseDueAt: jp.releaseDueAt!.toISOString(),
      });
      sent += 1;
    }
    return sent;
  }

  /**
   * Contestazioni in banca con le prove non ancora mandate a 3 giorni dalla
   * scadenza (docs/changelog/2026-10-28-stripe-prova.md): senza prove la
   * banca dà ragione al cliente da sola. Un avviso per contestazione al team
   * Finanza, con la spiegazione del professionista se l'ha scritta.
   */
  async remindDisputeDeadlines(now: Date = new Date()): Promise<number> {
    const rows = await this.prisma.jobPayment.findMany({
      where: {
        stripeDisputeId: { not: null },
        stripeDisputeStatus: { in: [...BANK_DISPUTE_OPEN_STATUSES] },
        disputeReminderSentAt: null,
        stripeDisputeDueBy: { gt: now, lte: new Date(now.getTime() + BANK_DISPUTE_REMINDER_DAYS * DAY_MS) },
      },
      select: { id: true, bookingId: true, stripeDisputeDueBy: true, disputeProNoteAt: true, booking: { select: { quote: { select: { guidedRequestId: true } } } } },
    });
    let sent = 0;
    for (const row of rows) {
      const claimed = await this.prisma.jobPayment.updateMany({ where: { id: row.id, disputeReminderSentAt: null }, data: { disputeReminderSentAt: now } });
      if (claimed.count === 0) continue;
      await this.notifyFinanceAdmins("ADMIN_STRIPE_DISPUTE_DUE", {
        bookingId: row.bookingId,
        guidedRequestId: row.booking.quote?.guidedRequestId ?? null,
        dueBy: row.stripeDisputeDueBy?.toISOString() ?? null,
        professionalNote: !!row.disputeProNoteAt,
      });
      sent += 1;
    }
    return sent + (await this.remindProfessionalDisputeNotes(now));
  }

  /**
   * Promemoria al professionista che non ha ancora scritto la sua spiegazione
   * sulla contestazione, 5 giorni prima della scadenza delle prove: una volta
   * sola, perché le prove migliori le ha lui.
   */
  async remindProfessionalDisputeNotes(now: Date = new Date()): Promise<number> {
    const rows = await this.prisma.jobPayment.findMany({
      where: {
        stripeDisputeId: { not: null },
        stripeDisputeStatus: { in: [...BANK_DISPUTE_OPEN_STATUSES] },
        disputeProNoteAt: null,
        disputeProReminderSentAt: null,
        stripeDisputeDueBy: { gt: now, lte: new Date(now.getTime() + BANK_DISPUTE_PRO_REMINDER_DAYS * DAY_MS) },
      },
      select: { id: true, bookingId: true, stripeDisputeDueBy: true, booking: { select: { professionalProfile: { select: { userId: true } }, quote: { select: { guidedRequestId: true } } } } },
    });
    let sent = 0;
    for (const row of rows) {
      const claimed = await this.prisma.jobPayment.updateMany({ where: { id: row.id, disputeProReminderSentAt: null }, data: { disputeProReminderSentAt: now } });
      if (claimed.count === 0) continue;
      await this.notificationsService.notify(row.booking.professionalProfile.userId, "JOB_STRIPE_DISPUTE_NOTE_DUE", {
        bookingId: row.bookingId,
        guidedRequestId: row.booking.quote?.guidedRequestId ?? null,
        dueBy: row.stripeDisputeDueBy?.toISOString() ?? null,
      });
      sent += 1;
    }
    return sent;
  }

  /**
   * Soldi bloccati da più di 80 giorni sul conto del professionista
   * (docs/CHANGELOG.md §249): Stripe non li tiene oltre 90 e poi li manda
   * comunque in banca, quindi il team Finanza decide prima se sbloccarli o
   * rimborsare il cliente. Un solo avviso per pagamento.
   */
  async alertLongHolds(now: Date = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - ONLINE_LONG_HOLD_ALERT_DAYS * DAY_MS);
    const rows = await this.prisma.jobPayment.findMany({
      where: {
        stripeDestinationAccountId: { not: null },
        releasedAt: null,
        longHoldAlertedAt: null,
        onlineStage: { notIn: ["REFUNDED", "AWAITING_DEPOSIT"] },
        OR: [{ depositPaidAt: { lte: cutoff } }, { depositPaidAt: null, balancePaidAt: { lte: cutoff } }],
      },
      select: { id: true, bookingId: true, depositPaidAt: true, balancePaidAt: true, booking: { select: { quote: { select: { guidedRequestId: true } } } } },
    });
    let alerted = 0;
    for (const row of rows) {
      const claimed = await this.prisma.jobPayment.updateMany({ where: { id: row.id, longHoldAlertedAt: null }, data: { longHoldAlertedAt: now } });
      if (claimed.count === 0) continue;
      const firstPaidAt = row.depositPaidAt ?? row.balancePaidAt ?? now;
      const days = Math.floor((now.getTime() - firstPaidAt.getTime()) / DAY_MS);
      await this.notifyFinanceAdmins("ADMIN_JOB_PAYMENT_LONG_HOLD", { bookingId: row.bookingId, guidedRequestId: row.booking.quote?.guidedRequestId ?? null, days });
      alerted += 1;
    }
    return alerted;
  }

  /** Bonifici sbloccati ma non ancora partiti; quelli non riusciti si riprovano una volta al giorno. */
  async runPayouts(now: Date = new Date()): Promise<number> {
    const pending = await this.prisma.jobPayment.findMany({
      where: {
        stripeDestinationAccountId: { not: null },
        payoutPendingEurCents: { gt: 0 },
        OR: [{ payoutFailedAt: null }, { payoutFailedAt: { lte: new Date(now.getTime() - PAYOUT_RETRY_AFTER_FAILURE_MS) } }],
      },
      select: { id: true },
    });
    let sent = 0;
    for (const row of pending) {
      try {
        if (await this.sendPayout(row.id, now)) sent += 1;
      } catch (err) {
        this.logger.warn(`Bonifico rimandato per ${row.id}: ${(err as Error).message}`);
      }
    }
    return sent;
  }

  /**
   * Rimborso al cliente di un lavoro pagato online. Con l'addebito sul conto
   * del professionista (§249) i soldi si riprendono da lì; se erano già
   * sbloccati se ne riprende la sua quota dal bonifico non ancora partito e
   * il resto diventa un suo debito, trattenuto dai pagamenti successivi
   * (§267). Col vecchio modello si storna il trasferimento.
   * `professionalFault` (segnalazione accolta): anche i costi del pagamento
   * che Stripe non restituisce sono a carico del professionista.
   */
  async refundOnline(
    jobPaymentId: string,
    amountEurCents: number | "ALL",
    reason: string,
    byUserId: string | null,
    opts: { professionalFault?: boolean } = {},
  ): Promise<number> {
    const jp = await this.prisma.jobPayment.findUnique({ where: { id: jobPaymentId } });
    if (!jp || jp.paymentMethod !== "MANOVIA") throw new NotFoundException("Nessun pagamento online su questo lavoro.");
    // Contestazione in banca aperta: decide la banca, il sito non rimborsa (Stripe rifiuterebbe,
    // e un rimborso approvato dopo darebbe i soldi due volte al cliente).
    if (disputeOpen(jp)) throw new BadRequestException("C'è una contestazione in banca aperta su questo pagamento: decide la banca, il sito non può rimborsare.");
    const available = jp.paidEurCents - jp.refundedEurCents;
    const amount = amountEurCents === "ALL" ? available : Math.min(amountEurCents, available);
    if (amount <= 0) return 0;
    const faultCosts = opts.professionalFault && jp.stripeDestinationAccountId ? this.faultCostsEurCents(jp, amount) : 0;
    // Prima dello sblocco è la trattenuta che resta a noi (un costo con l'IVA,
    // §378); dopo è la sua parte del rimborso.
    let costs = jp.releasedAt ? 0 : faultCosts;
    let debt = jp.releasedAt ? faultCosts : 0;
    let feeToReturn = 0;
    if (jp.stripeDestinationAccountId) {
      if (jp.releasedAt && jp.netAmountEurCents > 0 && jp.stripeDirectCharge) {
        // Addebito diretto (§268): Stripe prende tutto il rimborso dal suo
        // saldo, anche la parte che noi abbiamo già trattenuto. Il bonifico
        // non ancora partito si riduce. Se la colpa è sua quella parte resta
        // a suo carico; altrimenti gli restituiamo la nostra trattenuta.
        const proShare = Math.min(amount, jp.netAmountEurCents);
        await this.prisma.jobPayment.update({
          where: { id: jp.id },
          data: { netAmountEurCents: { decrement: proShare }, payoutPendingEurCents: { decrement: Math.min(amount, jp.payoutPendingEurCents) } },
        });
        debt = 0;
        costs = 0;
        if (!opts.professionalFault) feeToReturn = amount - proShare;
      } else if (jp.releasedAt && jp.netAmountEurCents > 0) {
        const proShare = Math.min(amount, jp.netAmountEurCents);
        const fromPending = Math.min(proShare, jp.payoutPendingEurCents);
        const recovered = fromPending > 0 ? await this.reverseFromProfessional(jp.id, fromPending, `refund-${jp.refundedEurCents}`) : 0;
        debt += proShare - recovered;
        // Il bonifico non ancora partito parte solo per quanto resta.
        await this.prisma.jobPayment.update({
          where: { id: jp.id },
          data: { netAmountEurCents: { decrement: proShare }, payoutPendingEurCents: { decrement: recovered } },
        });
      }
    } else if (jp.stripeTransferId && jp.netAmountEurCents > 0) {
      await this.requireStripe().transfers.createReversal(
        jp.stripeTransferId,
        { amount: Math.min(amount, jp.netAmountEurCents) },
        { idempotencyKey: `job-reversal-${jp.stripeTransferId}-${jp.refundedEurCents}` },
      );
    }
    await this.refundAcrossPayments(jp.id, amount, reason, { beforeRelease: !jp.releasedAt });
    if (feeToReturn > 0) await this.returnApplicationFee(jp.id, feeToReturn, `Rimborso al cliente: ${reason}`);
    const after = await this.prisma.jobPayment.findUniqueOrThrow({ where: { id: jp.id } });
    const fullyRefunded = after.refundedEurCents >= after.paidEurCents;
    await this.prisma.jobPayment.update({
      where: { id: jp.id },
      data: fullyRefunded ? { onlineStage: "REFUNDED", status: "REFUNDED", releasedAt: after.releasedAt ?? new Date() } : {},
    });
    await this.auditLogService.record({
      entityType: "JobPayment",
      entityId: jp.id,
      fieldName: "refundedEurCents",
      oldValue: jp.refundedEurCents,
      newValue: after.refundedEurCents,
      changedByUserId: byUserId,
      reason,
    });
    await this.chargeCosts(jp.id, costs, "Trattenuta sul lavoro rimborsato al cliente", `COSTS:refund-${jp.id}-${after.refundedEurCents}`);
    if (debt + costs > 0) await this.addProfessionalDebt(jp.id, debt + costs, `Rimborso al cliente: ${reason}`);
    return amount;
  }

  /**
   * Rimborso Stripe spalmato sui due pagamenti (prima il saldo, poi l'acconto).
   * Con l'addebito sul conto del professionista e i soldi ancora bloccati
   * (`beforeRelease`) Stripe li riprende dal suo conto (`reverse_transfer`) e
   * la piattaforma restituisce la parte di trattenuta che supera quanto resta
   * pagato, così il suo conto non va mai in negativo: con un rimborso totale
   * il costo della carta resta a carico della piattaforma, come prima.
   */
  private async refundAcrossPayments(jobPaymentId: string, amountEurCents: number, reason: string, opts: { beforeRelease: boolean }): Promise<void> {
    const stripe = this.requireStripe();
    const jp = await this.prisma.jobPayment.findUniqueOrThrow({ where: { id: jobPaymentId } });
    const fromProfessional = !!jp.stripeDestinationAccountId && opts.beforeRelease;
    // Addebito diretto (§268): il rimborso si fa sul conto del professionista e Stripe lo prende dal suo saldo.
    const account = chargeAccount(jp);
    const waiting: Stripe.Refund[] = [];
    let remaining = amountEurCents;
    // Dal più recente: saldo, tappe dall'ultima, acconto (pagamento a tappe, docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md).
    for (const pi of [jp.balancePaymentIntentId, ...(await this.stageIntents(jp.id)), jp.stripePaymentIntentId]) {
      if (!pi || remaining <= 0) continue;
      const intent = await stripe.paymentIntents.retrieve(pi, { expand: ["latest_charge"] }, onAccount(account));
      const charge = intent.latest_charge as Stripe.Charge | null;
      const refundable = charge ? charge.amount - charge.amount_refunded : 0;
      const part = Math.min(remaining, refundable);
      if (part <= 0) continue;
      // Chiave legata a quanto già rimborsato: un nuovo tentativo dello stesso
      // rimborso non parte due volte, un rimborso successivo sì.
      const refund = await stripe.refunds.create(
        {
          payment_intent: pi,
          amount: part,
          ...(fromProfessional && !account && intent.transfer_data?.destination ? { reverse_transfer: true } : {}),
          metadata: { jobPaymentId, reason: reason.slice(0, 450) },
        },
        { idempotencyKey: `job-refund-${pi}-${charge?.amount_refunded ?? 0}-${part}`, ...onAccount(account) },
      );
      if (account && refund.status === "pending") waiting.push(refund);
      remaining -= part;
    }
    const refunded = amountEurCents - remaining;
    const after = await this.prisma.jobPayment.update({ where: { id: jobPaymentId }, data: { refundedEurCents: { increment: refunded } } });
    if (fromProfessional) await this.keepProfessionalBalancePositive(after);
    if (account && waiting.length > 0) await this.reportRefundWaiting(jobPaymentId, account, waiting);
    // Il cliente sa quanto gli torna e quando (collaudo F-02, P-05): prima
    // un rimborso partito subito non gli arrivava in nessun avviso.
    const sent = refunded - waiting.reduce((sum, r) => sum + r.amount, 0);
    if (sent > 0) await this.notifyRefundSent(jobPaymentId, sent);
  }

  private async notifyRefundSent(jobPaymentId: string, amountEurCents: number): Promise<void> {
    const jp = await this.prisma.jobPayment.findUnique({
      where: { id: jobPaymentId },
      select: { booking: { select: { id: true, clientId: true, quote: { select: { guidedRequestId: true } } } } },
    });
    if (!jp) return;
    await this.notificationsService.notify(jp.booking.clientId, "JOB_REFUND_COMPLETED", {
      bookingId: jp.booking.id,
      guidedRequestId: jp.booking.quote?.guidedRequestId ?? null,
      amountEurCents,
      audience: "CLIENT",
    });
  }

  /**
   * Rimborso rimasto in attesa perché il saldo Stripe del professionista
   * non basta (addebito diretto, §269): il cliente sa che arriva e quando,
   * il professionista sa che si chiude coi prossimi fondi.
   */
  private async reportRefundWaiting(jobPaymentId: string, account: string, refunds: Stripe.Refund[]): Promise<void> {
    const jp = await this.prisma.jobPayment.findUniqueOrThrow({
      where: { id: jobPaymentId },
      include: { booking: { select: { id: true, clientId: true, quote: { select: { guidedRequestId: true } }, professionalProfile: { select: { userId: true } } } } },
    });
    const guidedRequestId = jp.booking.quote?.guidedRequestId ?? null;
    await this.markRefundWaiting(refunds, account, { clientUserId: jp.booking.clientId, guidedRequestId, bookingId: jp.booking.id });
    const amountEurCents = refunds.reduce((sum, r) => sum + r.amount, 0);
    // Mostrato anche nella pagina della richiesta finché Stripe non lo completa (§270).
    await this.prisma.jobPayment.update({ where: { id: jobPaymentId }, data: { refundWaitingEurCents: { increment: amountEurCents } } });
    const payload = { bookingId: jp.booking.id, guidedRequestId, amountEurCents };
    await this.notificationsService.notify(jp.booking.clientId, "JOB_REFUND_PENDING", { ...payload, audience: "CLIENT" });
    await this.notificationsService.notify(jp.booking.professionalProfile.userId, "JOB_REFUND_WAITING_FUNDS", payload);
  }

  /**
   * Dopo un rimborso o una contestazione persa la trattenuta della
   * piattaforma non può superare quanto resta pagato: l'eccesso torna al
   * professionista, altrimenti il suo conto Stripe andrebbe in negativo.
   */
  private async keepProfessionalBalancePositive(jp: { id: string; paidEurCents: number; refundedEurCents: number; applicationFeeEurCents: number }): Promise<void> {
    const extra = jp.applicationFeeEurCents - Math.max(0, jp.paidEurCents - jp.refundedEurCents);
    if (extra > 0) await this.returnApplicationFee(jp.id, extra, "Rimborso al cliente: trattenuta restituita.");
  }

  /**
   * Riprende soldi dal conto del professionista verso la piattaforma.
   * Addebito a destinazione: storno dei trasferimenti (prima il saldo, poi
   * l'acconto). Addebito diretto (§268): prelievo dal suo saldo Stripe
   * (account debit), maggiorato del costo Stripe dell'1,4%, a suo carico; se
   * il saldo non basta non si preleva nulla e la cifra resta un suo debito.
   * Restituisce quanto ripreso, al netto del costo del prelievo.
   */
  private async reverseFromProfessional(jobPaymentId: string, amountEurCents: number, tag: string): Promise<number> {
    const stripe = this.requireStripe();
    const jp = await this.prisma.jobPayment.findUniqueOrThrow({ where: { id: jobPaymentId } });
    if (jp.stripeDirectCharge && jp.stripeDestinationAccountId) {
      if (amountEurCents <= 0) return 0;
      try {
        await stripe.charges.create(
          {
            amount: accountDebitGrossEurCents(amountEurCents),
            currency: "eur",
            source: jp.stripeDestinationAccountId,
            description: "Costi e somme dovute alla piattaforma per i lavori",
            metadata: { kind: "job_account_debit", jobPaymentId, tag },
          },
          { idempotencyKey: `job-debit-${jp.id}-${tag}-${amountEurCents}` },
        );
      } catch (err) {
        this.logger.warn(`Prelievo dal conto di ${jp.stripeDestinationAccountId} non riuscito (${jp.id}): ${(err as Error).message}`);
        return 0;
      }
      return amountEurCents;
    }
    let remaining = amountEurCents;
    // Anche la cifra restituita dopo una contestazione vinta (§267), prima dei due pagamenti.
    for (const source of [jp.disputeReturnTransferId, jp.balancePaymentIntentId, ...(await this.stageIntents(jp.id)), jp.stripePaymentIntentId]) {
      if (!source || remaining <= 0) continue;
      let transfer: Stripe.Transfer | string | null | undefined;
      if (source === jp.disputeReturnTransferId) transfer = await stripe.transfers.retrieve(source);
      else {
        const intent = await stripe.paymentIntents.retrieve(source, { expand: ["latest_charge.transfer"] });
        transfer = (intent.latest_charge as Stripe.Charge | null)?.transfer;
      }
      if (!transfer || typeof transfer === "string") continue;
      const part = Math.min(remaining, transfer.amount - transfer.amount_reversed);
      if (part <= 0) continue;
      await stripe.transfers.createReversal(
        transfer.id,
        { amount: part, metadata: { jobPaymentId } },
        { idempotencyKey: `job-reversal-${transfer.id}-${tag}-${transfer.amount_reversed}-${part}` },
      );
      remaining -= part;
    }
    return amountEurCents - remaining;
  }

  /**
   * Movimento della trattenuta per l'estratto e la fattura del mese del
   * professionista (§378), con l'IVA dentro: positivo trattenuto, negativo
   * restituito. Idempotente su `dedupeKey`. Un errore qui non ferma mai il
   * flusso dei soldi: lo segnala la quadratura mensile.
   */
  private async recordFeeEntry(
    jobPaymentId: string,
    professionalProfileId: string | null,
    kind: "HOLD" | "RETURN" | "COSTS",
    grossEurCents: number,
    description: string,
    dedupeKey: string,
    paymentEurCents = 0,
    cardFeeEurCents = 0,
  ): Promise<void> {
    if (grossEurCents === 0) return;
    try {
      const proId =
        professionalProfileId ??
        (await this.prisma.booking.findFirst({ where: { jobPayment: { id: jobPaymentId } }, select: { professionalProfileId: true } }))?.professionalProfileId;
      if (!proId) return;
      const sign = grossEurCents < 0 ? -1 : 1;
      const taxable = sign * splitVatEurCents(Math.abs(grossEurCents)).taxableEurCents;
      await this.prisma.platformFeeEntry.upsert({
        where: { dedupeKey },
        create: { professionalProfileId: proId, jobPaymentId, kind, grossEurCents, taxableEurCents: taxable, vatEurCents: grossEurCents - taxable, paymentEurCents, cardFeeEurCents, description, dedupeKey },
        update: {},
      });
    } catch (err) {
      this.logger.error(`Movimento della trattenuta non registrato (${dedupeKey}): ${(err as Error).message}`);
    }
  }

  /** Costi messi a carico del professionista, con l'IVA (§378). */
  private async chargeCosts(jobPaymentId: string, costsEurCents: number, description: string, dedupeKey: string): Promise<void> {
    if (costsEurCents > 0) await this.recordFeeEntry(jobPaymentId, null, "COSTS", costsEurCents, description, dedupeKey);
  }

  /** Ricavo della piattaforma su un lavoro, IVA esclusa (§378: l'IVA va allo Stato). */
  private async recordRevenue(jobPaymentId: string, professionalProfileId: string, feeWithVatEurCents: number): Promise<void> {
    await this.prisma.manoviaRevenue.create({
      data: { source: "JOB_COMMISSION", amountEurCents: splitVatEurCents(Math.max(0, feeWithVatEurCents)).taxableEurCents, jobPaymentId, professionalProfileId },
    });
  }

  /**
   * Restituisce al professionista parte della trattenuta della piattaforma
   * (rimborso dell'application fee sul suo conto Stripe), spalmata sui due
   * pagamenti. Restituisce quanto restituito.
   */
  private async returnApplicationFee(jobPaymentId: string, amountEurCents: number, reason: string): Promise<number> {
    const stripe = this.requireStripe();
    const jp = await this.prisma.jobPayment.findUniqueOrThrow({ where: { id: jobPaymentId } });
    let remaining = Math.min(amountEurCents, jp.applicationFeeEurCents);
    for (const pi of [jp.balancePaymentIntentId, ...(await this.stageIntents(jp.id)), jp.stripePaymentIntentId]) {
      if (!pi || remaining <= 0) continue;
      // Il pagamento sta sul conto su cui è nato (§268), l'application fee sulla piattaforma.
      const account = chargeAccount(jp);
      const intent = account
        ? await stripe.paymentIntents.retrieve(pi, { expand: ["latest_charge"] }, onAccount(account))
        : await stripe.paymentIntents.retrieve(pi, { expand: ["latest_charge.application_fee"] });
      const raw = (intent.latest_charge as Stripe.Charge | null)?.application_fee;
      const fee = typeof raw === "string" ? await stripe.applicationFees.retrieve(raw) : raw;
      if (!fee) continue;
      const part = Math.min(remaining, fee.amount - fee.amount_refunded);
      if (part <= 0) continue;
      await stripe.applicationFees.createRefund(
        fee.id,
        { amount: part, metadata: { jobPaymentId, reason: reason.slice(0, 450) } },
        { idempotencyKey: `job-fee-return-${fee.id}-${fee.amount_refunded}-${part}` },
      );
      await this.recordFeeEntry(jp.id, null, "RETURN", -part, feeReturnLabel(reason), `RETURN:${fee.id}-${fee.amount_refunded}-${part}`);
      remaining -= part;
    }
    const returned = Math.min(amountEurCents, jp.applicationFeeEurCents) - remaining;
    if (returned > 0) await this.prisma.jobPayment.update({ where: { id: jp.id }, data: { applicationFeeEurCents: { decrement: returned } } });
    return returned;
  }
}

/** Ore tra la chiusura della segnalazione e l'addebito del saldo che aveva fermato. */
export const BALANCE_AFTER_ISSUE_HOURS = 24;

/**
 * Il saldo si può addebitare: nessuna segnalazione, oppure respinta, oppure
 * risolta in chat senza un rimborso concordato. Aperta o accolta: no.
 */
export function balanceChargeableAfterIssue(issue: { status: string; agreedRefundEurCents: number | null } | null): boolean {
  if (!issue) return true;
  return issue.status === "REJECTED" || (issue.status === "RESOLVED" && !issue.agreedRefundEurCents);
}
