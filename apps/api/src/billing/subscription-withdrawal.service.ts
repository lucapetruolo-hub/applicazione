import { BadRequestException, ConflictException, Inject, Injectable, Logger, NotFoundException, Optional } from "@nestjs/common";
import Stripe from "stripe";
import type { PrismaClient } from "@professionisti/database";
import {
  SUBSCRIPTION_WITHDRAWAL_DAYS,
  subscriptionTierInfo,
  subscriptionWithdrawalRefundEurCents,
  type AdminSubscriptionWithdrawal,
  type SubscriptionWithdrawalOption,
} from "@professionisti/shared";
import { ENTITY_TYPE_HISTORY_SELECT, everWorkedAsPrivate, workedAsPrivateAt } from "../professional-fiscal/entity-history";
import { PRISMA } from "../prisma/prisma.module";
import { NotificationsService } from "../notifications/notifications.service";
import { InvoicesService } from "../accounting/invoices.service";
import { AuditLogService } from "../audit-log/audit-log.service";
import { SubscriptionsService } from "../subscriptions/subscriptions.service";
import { monthlyLimit } from "../subscriptions/subscription-rules";
import { subscriptionPriceOf } from "./billing.service";
import { ScheduledJob } from "../common/scheduled-job";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Rimborso entro 14 giorni dal recesso (art. 56 Codice del consumo): dal 10° giorno la Finanza riceve un promemoria ogni mattina. */
export const WITHDRAWAL_REFUND_DAYS = 14;
export const WITHDRAWAL_REMINDER_FROM_DAY = 10;

/** Primo pagamento di un livello ancora dentro i 14 giorni, letto da Stripe. */
type EligiblePayment = {
  stripeInvoiceId: string;
  paymentIntentId: string | null;
  paidEurCents: number;
  paidAt: Date;
  periodDays: number;
  tierLabel: string;
};

function stripeId(ref: string | { id: string } | null | undefined): string | null {
  if (!ref) return null;
  return typeof ref === "string" ? ref : ref.id;
}

/**
 * Recesso dall'abbonamento entro 14 giorni (decisione di Luca del 26/11/2026,
 * docs/changelog/2026-11-26-recesso-abbonamento.md, come fa Anthropic con
 * Claude): solo chi lavora senza partita IVA (consumatore), su richiesta dal
 * sito, entro 14 giorni dal primo pagamento di un livello (dopo i mesi gratis
 * o passando a un livello superiore); i rinnovi dello stesso livello no.
 *
 * Art. 54-bis del Codice del consumo (docs/changelog/2026-12-02-recesso-54-bis.md):
 * il recesso vale da quando il professionista lo invia. L'abbonamento si chiude
 * subito su Stripe e l'email di ricevuta riporta il contenuto, la data e l'ora.
 * La Finanza decide solo la cifra del rimborso, calcolata all'invio (giorni o
 * lavori usati, la parte più alta), entro 14 giorni (art. 56), con un
 * promemoria dal 10° giorno. La nota di credito nasce dal rimborso (webhook
 * `charge.refunded`), come per ogni rimborso dell'abbonamento.
 */
@Injectable()
export class SubscriptionWithdrawalService {
  private readonly logger = new Logger(SubscriptionWithdrawalService.name);
  private readonly stripe: Stripe | null;

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly subscriptionsService: SubscriptionsService,
    private readonly notificationsService: NotificationsService,
    private readonly auditLogService: AuditLogService,
    @Optional() private readonly invoicesService?: InvoicesService,
  ) {
    this.stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;
  }

  private async profileOf(userId: string) {
    const profile = await this.prisma.professionalProfile.findUnique({
      where: { userId },
      select: { id: true, businessName: true, fiscalProfile: { select: ENTITY_TYPE_HISTORY_SELECT } },
    });
    if (!profile) throw new NotFoundException("Profilo professionista non trovato.");
    return profile;
  }

  /** Il primo pagamento del livello in corso, se è degli ultimi 14 giorni (null per un rinnovo o se è passato più tempo). */
  private async eligiblePayment(stripeSubscriptionId: string, now: Date): Promise<EligiblePayment | null> {
    if (!this.stripe) return null;
    const list = await this.stripe.invoices.list({ subscription: stripeSubscriptionId, status: "paid", limit: 24 });
    const paid = list.data.filter((invoice) => invoice.amount_paid > 0);
    const latest = paid[0];
    if (!latest) return null;
    const paidAtSeconds = latest.status_transitions?.paid_at ?? latest.created;
    const paidAt = new Date(paidAtSeconds * 1000);
    if (now.getTime() - paidAt.getTime() > SUBSCRIPTION_WITHDRAWAL_DAYS * DAY_MS) return null;
    const priceKey = (invoice: Stripe.Invoice) => {
      const ref = invoice.lines?.data.find((line) => line.amount > 0)?.pricing?.price_details?.price;
      return typeof ref === "string" ? ref : (ref?.id ?? null);
    };
    const price = priceKey(latest);
    // Rinnovo: un pagamento prima con lo stesso prezzo (stesso livello e stesso rinnovo).
    if (price && paid.slice(1).some((invoice) => priceKey(invoice) === price)) return null;
    const line = latest.lines?.data.find((l) => l.amount > 0);
    const periodDays = line?.period ? Math.max(1, Math.round((line.period.end - line.period.start) / 86_400)) : 30;
    const info = subscriptionPriceOf(price ?? undefined);
    const payments = await this.stripe.invoicePayments.list({ invoice: latest.id, status: "paid", limit: 1 }).catch(() => null);
    const paymentIntentId = stripeId(payments?.data[0]?.payment?.payment_intent ?? null);
    return {
      stripeInvoiceId: latest.id,
      paymentIntentId,
      paidEurCents: latest.amount_paid,
      paidAt,
      periodDays,
      tierLabel: info ? `${subscriptionTierInfo(info.tier).label} ${info.interval === "YEAR" ? "annuale" : "mensile"}` : "Abbonamento",
    };
  }

  /** Dati del rimborso: giorni e lavori usati dal pagamento. */
  private async usage(professionalProfileId: string, payment: EligiblePayment, now: Date) {
    const sub = await this.prisma.subscription.findUnique({ where: { professionalProfileId } });
    const jobsUsed = await this.subscriptionsService.countUsedJobs(professionalProfileId, sub, now);
    const jobsLimit = monthlyLimit(sub, now);
    const daysUsed = Math.max(1, Math.ceil((now.getTime() - payment.paidAt.getTime()) / DAY_MS));
    const proposedRefundEurCents = subscriptionWithdrawalRefundEurCents({ paidEurCents: payment.paidEurCents, daysUsed, periodDays: payment.periodDays, jobsUsed, jobsLimit });
    return { jobsUsed, jobsLimit, daysUsed, proposedRefundEurCents };
  }

  /** Per la pagina Abbonamento: si può chiedere il recesso? */
  async myOption(userId: string, now = new Date()): Promise<SubscriptionWithdrawalOption | null> {
    const profile = await this.profileOf(userId);
    if (!everWorkedAsPrivate(profile.fiscalProfile)) return null;
    const pending = await this.prisma.subscriptionWithdrawal.findFirst({ where: { professionalProfileId: profile.id, status: "PENDING" }, orderBy: { createdAt: "desc" } });
    if (pending) return { state: "REQUESTED", requestedAt: pending.createdAt.toISOString() };
    const sub = await this.prisma.subscription.findUnique({ where: { professionalProfileId: profile.id }, select: { stripeSubscriptionId: true, status: true } });
    if (!sub?.stripeSubscriptionId || sub.status === "CANCELED") return null;
    const payment = await this.eligiblePayment(sub.stripeSubscriptionId, now).catch((error: unknown) => {
      this.logger.warn(`Pagamenti dell'abbonamento non letti per il recesso: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    });
    // È consumatore chi era privato quando ha pagato: aprire o chiudere la partita IVA dopo non cambia quel pagamento.
    if (!payment || !workedAsPrivateAt(profile.fiscalProfile, payment.paidAt)) return null;
    // Già chiesto e deciso per questo stesso pagamento: niente seconda richiesta.
    if (await this.prisma.subscriptionWithdrawal.findFirst({ where: { stripeInvoiceId: payment.stripeInvoiceId }, select: { id: true } })) return null;
    const { proposedRefundEurCents } = await this.usage(profile.id, payment, now);
    return {
      state: "AVAILABLE",
      until: new Date(payment.paidAt.getTime() + SUBSCRIPTION_WITHDRAWAL_DAYS * DAY_MS).toISOString(),
      paidEurCents: payment.paidEurCents,
      estimatedRefundEurCents: proposedRefundEurCents,
      tierLabel: payment.tierLabel,
    };
  }

  /** Il professionista chiede il recesso: si salva col rimborso calcolato e lo vede la Finanza. */
  async request(userId: string, reason: string | undefined, now = new Date()): Promise<SubscriptionWithdrawalOption> {
    const profile = await this.profileOf(userId);
    const forPrivateOnly = () => new BadRequestException("Il recesso entro 14 giorni vale per chi lavora senza partita IVA. Puoi annullare il rinnovo quando vuoi.");
    if (!everWorkedAsPrivate(profile.fiscalProfile)) throw forPrivateOnly();
    if (await this.prisma.subscriptionWithdrawal.findFirst({ where: { professionalProfileId: profile.id, status: "PENDING" }, select: { id: true } })) {
      throw new ConflictException("Hai già receduto dall'abbonamento: il rimborso arriva entro 14 giorni.");
    }
    const sub = await this.prisma.subscription.findUnique({ where: { professionalProfileId: profile.id }, select: { stripeSubscriptionId: true, status: true } });
    const payment = sub?.stripeSubscriptionId && sub.status !== "CANCELED" ? await this.eligiblePayment(sub.stripeSubscriptionId, now) : null;
    if (!payment || (await this.prisma.subscriptionWithdrawal.findFirst({ where: { stripeInvoiceId: payment.stripeInvoiceId }, select: { id: true } }))) {
      throw new BadRequestException(`Il recesso si chiede entro ${SUBSCRIPTION_WITHDRAWAL_DAYS} giorni dal primo pagamento di un livello. Puoi annullare il rinnovo quando vuoi.`);
    }
    if (!workedAsPrivateAt(profile.fiscalProfile, payment.paidAt)) throw forPrivateOnly();
    const use = await this.usage(profile.id, payment, now);
    const row = await this.prisma.subscriptionWithdrawal.create({
      data: {
        professionalProfileId: profile.id,
        reason: reason?.trim() || null,
        tierLabel: payment.tierLabel,
        paidEurCents: payment.paidEurCents,
        paidAt: payment.paidAt,
        stripeInvoiceId: payment.stripeInvoiceId,
        stripePaymentIntentId: payment.paymentIntentId,
        periodDays: payment.periodDays,
        ...use,
      },
    });
    // Il recesso vale da adesso (art. 54-bis, comma 7): l'abbonamento si chiude
    // subito. Se Stripe non risponde resta la riga: la Finanza, approvando il
    // rimborso, chiude l'abbonamento (stessa chiave, mai due volte).
    if (sub?.stripeSubscriptionId) {
      try {
        await this.cancelNow(sub.stripeSubscriptionId, row.id);
      } catch (error) {
        this.logger.error(`Abbonamento non chiuso su Stripe dopo il recesso ${row.id}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    await this.notificationsService.notify(userId, "SUBSCRIPTION_WITHDRAWAL_RECEIVED", {
      tierLabel: payment.tierLabel,
      refundEurCents: use.proposedRefundEurCents,
      sentAt: row.createdAt.toISOString(),
      refundBy: new Date(row.createdAt.getTime() + WITHDRAWAL_REFUND_DAYS * DAY_MS).toISOString(),
      reason: row.reason,
    });
    await this.invoicesService?.notifyFinanceAdmins("ADMIN_SUBSCRIPTION_WITHDRAWAL", { businessName: profile.businessName, refundEurCents: use.proposedRefundEurCents });
    return { state: "REQUESTED", requestedAt: row.createdAt.toISOString() };
  }

  async adminList(): Promise<AdminSubscriptionWithdrawal[]> {
    const rows = await this.prisma.subscriptionWithdrawal.findMany({ orderBy: [{ status: "asc" }, { createdAt: "desc" }], take: 100 });
    const profiles = await this.prisma.professionalProfile.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.professionalProfileId))] } }, select: { id: true, businessName: true } });
    const names = new Map(profiles.map((p) => [p.id, p.businessName]));
    return rows.map((row) => ({
      id: row.id,
      professionalProfileId: row.professionalProfileId,
      businessName: names.get(row.professionalProfileId) ?? "Account chiuso",
      status: row.status as AdminSubscriptionWithdrawal["status"],
      reason: row.reason,
      requestedAt: row.createdAt.toISOString(),
      tierLabel: row.tierLabel,
      paidEurCents: row.paidEurCents,
      paidAt: row.paidAt.toISOString(),
      daysUsed: row.daysUsed,
      periodDays: row.periodDays,
      jobsUsed: row.jobsUsed,
      jobsLimit: row.jobsLimit,
      proposedRefundEurCents: row.proposedRefundEurCents,
      refundEurCents: row.refundEurCents,
      decidedAt: row.decidedAt?.toISOString() ?? null,
      decisionNote: row.decisionNote,
    }));
  }

  /** Chiude subito l'abbonamento su Stripe e nel database, senza riaddebiti; già chiuso va bene. */
  private async cancelNow(stripeSubscriptionId: string, withdrawalId: string): Promise<void> {
    if (!this.stripe) throw new BadRequestException("Pagamenti non attivi su questo ambiente.");
    try {
      await this.stripe.subscriptions.cancel(stripeSubscriptionId, { prorate: false, invoice_now: false }, { idempotencyKey: `recesso-${withdrawalId}` });
    } catch (error) {
      if (!(error instanceof Stripe.errors.StripeInvalidRequestError && (error.code === "resource_missing" || /canceled/i.test(error.message)))) throw error;
    }
    await this.prisma.subscription.updateMany({
      where: { stripeSubscriptionId },
      data: { status: "CANCELED", canceledAt: new Date(), cancelAtPeriodEnd: false, returnToBaseAt: null, pastDueSince: null },
    });
  }

  /**
   * La Finanza approva il rimborso sulla carta: l'importo proposto, o un altro
   * scritto dall'admin (anche 0 € se il periodo era già tutto usato), mai oltre
   * quanto pagato. La nota di credito la fa il webhook del rimborso.
   */
  async approve(adminUserId: string, id: string, refundEurCents: number | undefined, note: string | undefined): Promise<AdminSubscriptionWithdrawal[]> {
    const row = await this.prisma.subscriptionWithdrawal.findUnique({ where: { id } });
    if (!row) throw new NotFoundException("Richiesta di recesso non trovata.");
    if (row.status !== "PENDING") throw new ConflictException("Questa richiesta è già stata decisa.");
    const stripe = this.stripe;
    if (!stripe) throw new BadRequestException("Pagamenti non attivi su questo ambiente.");
    const amount = Math.min(row.paidEurCents, Math.max(0, refundEurCents ?? row.proposedRefundEurCents));
    // Prima si segna come decisa: un secondo tocco non rimborsa due volte.
    const claimed = await this.prisma.subscriptionWithdrawal.updateMany({
      where: { id, status: "PENDING" },
      data: { status: "APPROVED", refundEurCents: amount, decidedAt: new Date(), decidedByUserId: adminUserId, decisionNote: note?.trim() || null },
    });
    if (claimed.count === 0) throw new ConflictException("Questa richiesta è già stata decisa.");
    await this.auditLogService.record({ entityType: "SubscriptionWithdrawal", entityId: id, fieldName: "status", oldValue: "PENDING", newValue: { status: "APPROVED", refundEurCents: amount }, changedByUserId: adminUserId, reason: note?.trim() || null });
    // Di solito già chiuso all'invio del recesso; se allora Stripe non aveva risposto, si chiude qui.
    const sub = await this.prisma.subscription.findUnique({ where: { professionalProfileId: row.professionalProfileId }, select: { stripeSubscriptionId: true, status: true } });
    if (sub?.stripeSubscriptionId && sub.status !== "CANCELED") await this.cancelNow(sub.stripeSubscriptionId, row.id);
    if (amount > 0 && row.stripePaymentIntentId) {
      await stripe.refunds.create(
        { payment_intent: row.stripePaymentIntentId, amount, reason: "requested_by_customer", metadata: { kind: "subscription_withdrawal", withdrawalId: row.id } },
        { idempotencyKey: `rimborso-recesso-${row.id}` },
      );
    }
    const pro = await this.prisma.professionalProfile.findUnique({ where: { id: row.professionalProfileId }, select: { userId: true } });
    if (pro) await this.notificationsService.notify(pro.userId, "SUBSCRIPTION_WITHDRAWAL_DONE", { tierLabel: row.tierLabel, refundEurCents: amount });
    return this.adminList();
  }

  /**
   * Ogni mattina alle 9: recessi con il rimborso ancora da approvare dal 10°
   * giorno in poi. La legge dà 14 giorni (art. 56): la Finanza riceve un
   * promemoria con la data entro cui rimborsare.
   */
  @ScheduledJob("0 9 * * *")
  async remindLateRefunds(now = new Date()): Promise<number> {
    const late = await this.prisma.subscriptionWithdrawal.findMany({
      where: { status: "PENDING", createdAt: { lte: new Date(now.getTime() - WITHDRAWAL_REMINDER_FROM_DAY * DAY_MS) } },
      orderBy: { createdAt: "asc" },
      select: { professionalProfileId: true, createdAt: true, proposedRefundEurCents: true },
    });
    if (late.length === 0) return 0;
    const profiles = await this.prisma.professionalProfile.findMany({ where: { id: { in: late.map((row) => row.professionalProfileId) } }, select: { id: true, businessName: true } });
    const names = new Map(profiles.map((p) => [p.id, p.businessName]));
    for (const row of late) {
      await this.invoicesService?.notifyFinanceAdmins("ADMIN_SUBSCRIPTION_WITHDRAWAL", {
        businessName: names.get(row.professionalProfileId) ?? "Account chiuso",
        refundEurCents: row.proposedRefundEurCents,
        refundBy: new Date(row.createdAt.getTime() + WITHDRAWAL_REFUND_DAYS * DAY_MS).toISOString(),
      });
    }
    return late.length;
  }
}
