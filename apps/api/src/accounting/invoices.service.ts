import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from "@nestjs/common";
import type Stripe from "stripe";
import type { Invoice, Prisma, PrismaClient } from "@professionisti/database";
import {
  INVOICE_SERIES,
  INVOICE_SERVICE_CAUSALE,
  INVOICE_SOURCE_LABEL,
  PLATFORM_VAT_RATE_BASIS_POINTS,
  accountingMonthLabel,
  fiscalResidenceAbroad,
  freePeriodSummary,
  invoiceNumberLabel,
  isAccountingMonth,
  monthInvoicesCsv,
  monthlyInvoiceLate,
  jobCode,
  notificationJobLabel,
  subscriptionTierInfo,
  type BillingInterval,
  type DocumentsOverview,
  type InvoiceSdiStatusValue,
  type FiscalSendRow,
  type MonthInvoiceCsvRow,
  type PlatformInvoiceAdminRow,
  type PlatformInvoiceLine,
  type PlatformInvoiceSettingsInput,
  type PlatformInvoiceSettingsView,
  type PlatformInvoiceSource,
  type PlatformInvoiceSummary,
  type PlatformInvoiceView,
  type SdiSandboxTestResult,
  type SubscriptionTier,
  invoicePaymentCardLabel,
  type InvoicePaymentCard,
} from "@professionisti/shared";
import { PRISMA } from "../prisma/prisma.module";
import { NotificationsService } from "../notifications/notifications.service";
import { encryptFiscal, readFiscal } from "../common/fiscal-crypto";
import { freeMonthsOf, freeMonthsProgress, subscriptionState } from "../subscriptions/subscription-rules";
import { lastDayOfMonth, previousMonth, romeDayIso, romeDayLabel, romeDayStart, romeMonthOf, romeMonthRange } from "./accounting-dates";
import { buildFatturaPaXml } from "./invoice-xml";
import {
  fatturaPaCustomer,
  fatturaPaIssuer,
  invoiceTotals,
  issuerParty,
  issuerSnapshot,
  monthlyFeeInvoiceDraft,
  recipientComplete,
  recipientFromFiscal,
  recipientName,
  recipientParty,
  sandboxTestInvoiceXml,
  sdiCompanyOf,
  sdiProgressive,
  xmlLineDescription,
  type IssuerSnapshot,
  type RecipientSnapshot,
} from "./invoice-documents";
import { sdiProviderFromEnv, sdiRejectionHint, type SdiProvider } from "./sdi-provider";
import { stuckSdiWhere } from "./sdi-stuck";
import { COUNTED_USER } from "../site-counts/counted";
import { ScheduledJob } from "../common/scheduled-job";
import { buildZip, type ZipEntry } from "../common/zip";
import { renderDocumentPdf } from "./document-pdf";
import { invoicePdfModel } from "./document-pdf-models";

/** Lo SdI accetta una fattura entro 12 giorni dalla sua data: dopo non si riprova da soli. */
const SDI_RETRY_DAYS = 12;
/** Per quanti giorni dall'invio leggiamo l'esito: lo SdI risponde entro 5 giorni. */
const SDI_OUTCOME_DAYS = 30;
/** Nella prova d'invio, attesa tra una lettura dell'esito simulato e l'altra. */
const SDI_TEST_WAIT_MS = 1500;
const DAY_MS = 24 * 60 * 60 * 1000;
/**
 * Una fattura scartata è come non emessa: va rimandata entro 5 giorni dalla
 * notifica di scarto, con lo stesso numero e la stessa data (circolare 13/E
 * del 2018, docs/changelog/2026-11-24-scadenze-fiscali-attivita.md).
 */
export const SDI_RESEND_DAYS = 5;
/** Dopo così tanti giorni dallo scarto, se non è ancora rimandata, secondo avviso (giorno 4). */
const SDI_REJECT_REMIND_DAYS = 3;

/** Giorno entro cui rimandare una fattura scartata. */
export function sdiResendBy(rejectedAt: Date): Date {
  return new Date(rejectedAt.getTime() + SDI_RESEND_DAYS * DAY_MS);
}
/**
 * Professionisti che non ricevono fatture automatiche (collaudo dell'08/11/2026):
 * gli account di prova e i dati di esempio (E5-05: mai un numero della serie
 * bruciato su un soggetto inventato), e chi ha la residenza fiscale all'estero
 * (E5-04: l'XML e l'IVA sono fatti per l'Italia, la fattura la fa la Finanza a mano).
 */
const TEST_PROFILE: Prisma.ProfessionalProfileWhereInput = { OR: [{ isDemo: true }, { user: { NOT: COUNTED_USER } }] };

type MonthlyRun = {
  issued: number;
  /** Professionisti con residenza estera e trattenute del mese: fattura a mano. */
  abroad: string[];
};

type NewInvoice = {
  professionalProfileId: string;
  source: PlatformInvoiceSource;
  creditNote: boolean;
  relatedInvoiceId: string | null;
  periodMonth: string | null;
  /** Data del documento (AAAA-MM-GG, ora di Roma). */
  date: string;
  lines: PlatformInvoiceLine[];
  grossEurCents: number;
  dedupeKey: string;
  stripeInvoiceId?: string | null;
  stripePaymentIntentId?: string | null;
  feeEntryIds?: string[];
  /** Carta del pagamento, per la sezione "Pagamento" del PDF. */
  paymentCard?: InvoicePaymentCard | null;
  issuer: IssuerSnapshot;
};

function readRecipient(value: Prisma.JsonValue | null): RecipientSnapshot | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const r = value as unknown as RecipientSnapshot;
  return { ...r, taxCode: readFiscal(r.taxCode ?? null) };
}

function readIssuer(value: Prisma.JsonValue | null): IssuerSnapshot | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as unknown as IssuerSnapshot) : null;
}

function readLines(value: Prisma.JsonValue | null): PlatformInvoiceLine[] {
  return Array.isArray(value) ? (value as unknown as PlatformInvoiceLine[]) : [];
}

function summaryOf(row: Invoice): PlatformInvoiceSummary {
  return {
    id: row.id,
    number: invoiceNumberLabel(row.series, row.year, row.number),
    source: row.source,
    creditNote: row.creditNote,
    issuedAt: (row.issuedAt ?? row.createdAt).toISOString(),
    periodMonth: row.periodMonth,
    totalEurCents: row.amountEurCents,
    sdiStatus: row.sdiStatus as InvoiceSdiStatusValue,
    ...(row.sdiUndeliveredAt ? { sdiUndelivered: true } : {}),
  };
}

function recipientNameOf(value: Prisma.JsonValue | null): string | null {
  const recipient = readRecipient(value);
  return recipient ? recipientParty(recipient).name || null : null;
}

const SDI_SEND_LABEL: Record<InvoiceSdiStatusValue, string> = {
  NOT_SENT: "Da inviare",
  SENT: "Inviata, in attesa dell'esito",
  DELIVERED: "Consegnata",
  REJECTED: "Scartata",
};

const FISCAL_LOG_LABEL: Record<string, string> = {
  ok: "Riuscita",
  stopped: "Fermata",
  sent: "Mandata",
  failed: "Non riuscita",
  "too-big": "Troppo grande per l'email",
  empty: "Nessuna fattura nel mese",
};

/**
 * Le nostre fatture al professionista (decisioni dell'utente del 27/10/2026,
 * docs/CHANGELOG.md §378): una al mese per le trattenute sui pagamenti online
 * (serie COM, fattura differita), una per ogni abbonamento, quota di
 * passaggio o pacchetto di visibilità pagato (serie ABB). Numerazione senza
 * buchi per serie e anno, mai cancellate: un mese con più restituito che
 * trattenuto diventa una nota di credito. Partono solo con i dati della
 * nostra società in Admin → Finanza; l'invio allo SdI passa da Openapi
 * (`OPENAPI_TOKEN_SDI`), senza chiave l'admin scarica l'XML.
 */
@Injectable()
export class InvoicesService {
  private readonly logger = new Logger(InvoicesService.name);
  private readonly sdi: SdiProvider | null = sdiProviderFromEnv();

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly notificationsService: NotificationsService,
  ) {}

  // --- Dati della nostra società -------------------------------------------

  async settingsView(): Promise<PlatformInvoiceSettingsView> {
    const row = await this.prisma.platformInvoiceSettings.findUnique({ where: { id: "default" } });
    return {
      companyName: row?.companyName ?? null,
      vatNumber: row?.vatNumber ?? null,
      taxCode: row?.taxCode ?? null,
      street: row?.street ?? null,
      houseNumber: row?.houseNumber ?? null,
      postalCode: row?.postalCode ?? null,
      city: row?.city ?? null,
      province: row?.province ?? null,
      taxRegime: row?.taxRegime ?? "RF01",
      reaOffice: row?.reaOffice ?? null,
      reaNumber: row?.reaNumber ?? null,
      shareCapital: row?.shareCapital ?? null,
      pecEmail: row?.pecEmail ?? null,
      invoicesFrom: row?.invoicesFrom ? romeDayIso(row.invoicesFrom) : null,
      ready: !!issuerSnapshot(row),
      testFeeEntriesAfterFrom: row?.invoicesFrom
        ? await this.prisma.platformFeeEntry.count({ where: { occurredAt: { gte: row.invoicesFrom }, professionalProfileId: { in: await this.testProfileIds() } } })
        : 0,
      sdiConfigured: !!this.sdi,
      sdiSandbox: !!this.sdi?.sandbox,
      accountant: { email: row?.accountantEmail ?? null, enabled: !!row?.accountantZipAt, lastMonth: row?.accountantZipMonth ?? null },
    };
  }

  async updateSettings(input: PlatformInvoiceSettingsInput): Promise<PlatformInvoiceSettingsView> {
    const data = {
      companyName: input.companyName,
      vatNumber: input.vatNumber.replace(/^IT/i, ""),
      taxCode: input.taxCode || null,
      street: input.street,
      houseNumber: input.houseNumber || null,
      postalCode: input.postalCode,
      city: input.city,
      province: input.province,
      taxRegime: input.taxRegime,
      reaOffice: input.reaOffice || null,
      reaNumber: input.reaNumber || null,
      shareCapital: input.shareCapital || null,
      pecEmail: input.pecEmail || null,
      // Dal giorno scelto, a mezzanotte di Roma.
      invoicesFrom: input.invoicesFrom ? romeDayStart(input.invoicesFrom) : null,
    };
    await this.prisma.platformInvoiceSettings.upsert({ where: { id: "default" }, create: { id: "default", ...data }, update: data });
    return this.settingsView();
  }

  /** I nostri dati se a quella data le fatture sono attive, altrimenti null (solo estratto). */
  async activeIssuer(at: Date): Promise<IssuerSnapshot | null> {
    const row = await this.prisma.platformInvoiceSettings.findUnique({ where: { id: "default" } });
    const issuer = issuerSnapshot(row);
    if (!issuer || (row?.invoicesFrom && row.invoicesFrom.getTime() > at.getTime())) return null;
    return issuer;
  }

  /** Profili di prova o di esempio: mai fatture (E5-05). */
  private async testProfileIds(): Promise<string[]> {
    return (await this.prisma.professionalProfile.findMany({ where: TEST_PROFILE, select: { id: true } })).map((p) => p.id);
  }

  /** Perché a questo professionista non va una fattura automatica, o null. */
  private async invoiceSkipReason(professionalProfileId: string): Promise<"TEST" | "ABROAD" | null> {
    const profile = await this.prisma.professionalProfile.findUnique({
      where: { id: professionalProfileId },
      select: { isDemo: true, user: { select: { testAccountAt: true } }, fiscalProfile: { select: { taxResidenceCountry: true, registeredCountry: true } } },
    });
    if (!profile) return null;
    if (profile.isDemo || profile.user?.testAccountAt) return "TEST";
    return fiscalResidenceAbroad(profile.fiscalProfile) ? "ABROAD" : null;
  }

  private async recipientOf(professionalProfileId: string): Promise<RecipientSnapshot> {
    const profile = await this.prisma.professionalProfile.findUnique({
      where: { id: professionalProfileId },
      select: { businessName: true, fiscalProfile: true },
    });
    return recipientFromFiscal(profile?.fiscalProfile ?? null, profile?.businessName ?? "");
  }

  // --- Emissione -----------------------------------------------------------

  /** Crea la fattura con il numero successivo della sua serie, poi la manda allo SdI. */
  private async createInvoice(input: NewInvoice): Promise<Invoice | null> {
    const existing = await this.prisma.invoice.findUnique({ where: { dedupeKey: input.dedupeKey } });
    if (existing) return existing;
    const recipient = await this.recipientOf(input.professionalProfileId);
    const totals = invoiceTotals(input.lines, input.grossEurCents);
    const series = INVOICE_SERIES[input.source];
    const year = Number(input.date.slice(0, 4));
    const invoice = await this.prisma.$transaction(async (tx) => {
      const counter = await tx.invoiceCounter.upsert({
        where: { series_year: { series, year } },
        create: { series, year, last: 1 },
        update: { last: { increment: 1 } },
      });
      const created = await tx.invoice.create({
        data: {
          type: "MANOVIA_TO_PROFESSIONAL",
          source: input.source,
          creditNote: input.creditNote,
          relatedInvoiceId: input.relatedInvoiceId,
          professionalProfileId: input.professionalProfileId,
          series,
          year,
          number: counter.last,
          periodMonth: input.periodMonth,
          amountEurCents: input.grossEurCents,
          taxableEurCents: totals.taxableEurCents,
          vatEurCents: totals.vatEurCents,
          roundingEurCents: totals.roundingEurCents,
          vatRateBasisPoints: PLATFORM_VAT_RATE_BASIS_POINTS,
          lines: input.lines as unknown as Prisma.InputJsonValue,
          recipient: { ...recipient, taxCode: recipient.taxCode ? encryptFiscal(recipient.taxCode) : null } as unknown as Prisma.InputJsonValue,
          issuer: input.issuer as unknown as Prisma.InputJsonValue,
          status: "ISSUED",
          // La data del documento (per le trattenute l'ultimo giorno del mese).
          issuedAt: new Date(`${input.date}T12:00:00Z`),
          dedupeKey: input.dedupeKey,
          stripeInvoiceId: input.stripeInvoiceId ?? null,
          stripePaymentIntentId: input.stripePaymentIntentId ?? null,
          paymentCardBrand: input.paymentCard?.brand ?? null,
          paymentCardLast4: input.paymentCard?.last4 ?? null,
        },
      });
      if (input.feeEntryIds?.length) {
        const assigned = await tx.platformFeeEntry.updateMany({ where: { id: { in: input.feeEntryIds }, invoiceId: null }, data: { invoiceId: created.id } });
        // Un altro giro ha già fatturato questi movimenti: si annulla tutto, numero compreso.
        if (assigned.count !== input.feeEntryIds.length) throw new Error("Movimenti della trattenuta già fatturati");
      }
      return created;
    });
    await this.prepareAndSend(invoice.id, recipient);
    return invoice;
  }

  /** Genera l'XML (cifrato nel database) e, con Openapi configurato, lo manda allo SdI. */
  private async prepareAndSend(invoiceId: string, recipientOverride?: RecipientSnapshot): Promise<void> {
    const invoice = await this.prisma.invoice.findUnique({ where: { id: invoiceId } });
    if (!invoice?.series || !invoice.year || !invoice.number) return;
    const issuer = readIssuer(invoice.issuer);
    const recipient = recipientOverride ?? readRecipient(invoice.recipient);
    if (!issuer || !recipient) return;
    if (!recipientComplete(recipient)) {
      await this.prisma.invoice.update({ where: { id: invoiceId }, data: { xml: null, sdiMessage: "Dati fiscali del professionista incompleti: indirizzo, partita IVA o codice fiscale." } });
      return;
    }
    const related = invoice.relatedInvoiceId ? await this.prisma.invoice.findUnique({ where: { id: invoice.relatedInvoiceId } }) : null;
    const progressive = sdiProgressive(invoice.series, invoice.year, invoice.number, invoice.sdiAttempts);
    const date = romeDayIso(invoice.issuedAt ?? invoice.createdAt);
    const xml = buildFatturaPaXml({
      progressive,
      recipientCode: recipient.sdiRecipientCode,
      recipientPec: recipient.pecEmail,
      issuer: fatturaPaIssuer(issuer),
      customer: fatturaPaCustomer(recipient),
      documentType: invoice.creditNote ? "TD04" : invoice.source === "JOB_FEES" ? "TD24" : "TD01",
      date,
      number: invoiceNumberLabel(invoice.series, invoice.year, invoice.number),
      lines: readLines(invoice.lines).map((line) => ({ description: xmlLineDescription(line), taxableEurCents: line.taxableEurCents })),
      vatRateBasisPoints: invoice.vatRateBasisPoints,
      taxableEurCents: invoice.taxableEurCents,
      vatEurCents: invoice.vatEurCents,
      roundingEurCents: invoice.roundingEurCents,
      totalEurCents: invoice.amountEurCents,
      paymentMethod: invoice.source === "JOB_FEES" ? "MP22" : "MP08",
      related: related?.series && related.year && related.number ? { number: invoiceNumberLabel(related.series, related.year, related.number), date: romeDayIso(related.issuedAt ?? related.createdAt) } : null,
      causale: invoice.source === "JOB_FEES"
        ? [
            `${invoice.creditNote ? "Trattenute restituite" : "Trattenute sui pagamenti online"} di ${accountingMonthLabel(invoice.periodMonth ?? date.slice(0, 7))}, già trattenute dagli incassi.`,
            INVOICE_SERVICE_CAUSALE.JOB_FEES,
          ]
        : [
            invoice.creditNote ? `Rimborso: ${INVOICE_SOURCE_LABEL[invoice.source].toLowerCase()}, restituito sulla carta.` : `${INVOICE_SOURCE_LABEL[invoice.source]}, pagato con carta.`,
            INVOICE_SERVICE_CAUSALE[invoice.source],
          ],
    });
    await this.prisma.invoice.update({
      where: { id: invoiceId },
      data: { xml: encryptFiscal(xml), sdiMessage: null, ...(recipientOverride ? { recipient: { ...recipient, taxCode: recipient.taxCode ? encryptFiscal(recipient.taxCode) : null } as unknown as Prisma.InputJsonValue } : {}) },
    });
    if (!this.sdi) return;
    try {
      await this.sdi.ensureRegistered(sdiCompanyOf(issuer));
      const { sdiId } = await this.sdi.send(xml);
      await this.prisma.invoice.update({ where: { id: invoiceId }, data: { sdiStatus: "SENT", sdiId, sdiSentAt: new Date(), sdiMessage: null, sdiAttempts: { increment: 1 } } });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`Fattura ${invoiceNumberLabel(invoice.series, invoice.year, invoice.number)} non inviata allo SdI: ${message}`);
      await this.prisma.invoice.update({ where: { id: invoiceId }, data: { sdiMessage: message.slice(0, 500), sdiAttempts: { increment: 1 } } });
    }
  }

  /**
   * Fattura delle trattenute di un mese per ogni professionista: i movimenti
   * del mese (e quelli arrivati in ritardo dai mesi prima, da quando le
   * fatture sono attive) non ancora fatturati.
   */
  async issueMonthlyFeeInvoices(month: string): Promise<number> {
    return (await this.runMonthlyFeeInvoices(month)).issued;
  }

  private async runMonthlyFeeInvoices(month: string): Promise<MonthlyRun> {
    const result: MonthlyRun = { issued: 0, abroad: [] };
    const { start, end } = romeMonthRange(month);
    const issuer = await this.activeIssuer(new Date(end.getTime() - 1));
    if (!issuer) return result;
    const settings = await this.prisma.platformInvoiceSettings.findUnique({ where: { id: "default" }, select: { invoicesFrom: true } });
    const from = settings?.invoicesFrom && settings.invoicesFrom < start ? settings.invoicesFrom : start;
    const testIds = await this.testProfileIds();
    const entries = await this.prisma.platformFeeEntry.findMany({
      where: { invoiceId: null, occurredAt: { gte: from, lt: end }, ...(testIds.length ? { professionalProfileId: { notIn: testIds } } : {}) },
      orderBy: { occurredAt: "asc" },
      include: { jobPayment: { select: { booking: { select: { id: true, scheduledAt: true, quote: { select: { guidedRequest: { select: { description: true, category: { select: { label: true } } } } } } } } } } },
    });
    const byProfessional = new Map<string, typeof entries>();
    for (const entry of entries) byProfessional.set(entry.professionalProfileId, [...(byProfessional.get(entry.professionalProfileId) ?? []), entry]);
    for (const [professionalProfileId, own] of byProfessional) {
      // Fattura del mese già emessa: i movimenti arrivati dopo vanno nel mese successivo.
      if (await this.prisma.invoice.findFirst({ where: { dedupeKey: `JOB_FEES:${professionalProfileId}:${month}` }, select: { id: true } })) continue;
      if ((await this.invoiceSkipReason(professionalProfileId)) === "ABROAD") {
        result.abroad.push(professionalProfileId);
        continue;
      }
      const draft = monthlyFeeInvoiceDraft(
        own.map((e) => {
          const booking = e.jobPayment?.booking;
          const request = booking?.quote?.guidedRequest;
          const what = [request?.category.label, notificationJobLabel(request?.description)].filter(Boolean).join(", ");
          return {
            description: e.description,
            grossEurCents: e.grossEurCents,
            taxableEurCents: e.taxableEurCents,
            paymentEurCents: e.paymentEurCents,
            dayLabel: romeDayLabel(e.occurredAt),
            // Col codice del lavoro, lo stesso di estratto, scheda e preventivo (docs/changelog/2026-12-01-estratto-chiaro.md).
            jobLabel: booking ? `Lavoro ${jobCode(booking.id)} del ${romeDayLabel(booking.scheduledAt)}${what ? ` (${what})` : ""}` : "Altri movimenti",
          };
        }),
      );
      if (!draft) continue;
      const related = draft.creditNote
        ? await this.prisma.invoice.findFirst({ where: { professionalProfileId, source: "JOB_FEES", creditNote: false }, orderBy: { issuedAt: "desc" }, select: { id: true } })
        : null;
      try {
        const invoice = await this.createInvoice({
          professionalProfileId,
          source: "JOB_FEES",
          creditNote: draft.creditNote,
          relatedInvoiceId: related?.id ?? null,
          periodMonth: month,
          date: lastDayOfMonth(month),
          lines: draft.lines,
          grossEurCents: draft.grossEurCents,
          dedupeKey: `JOB_FEES:${professionalProfileId}:${month}`,
          feeEntryIds: own.map((e) => e.id),
          issuer,
        });
        if (invoice) {
          result.issued += 1;
        }
      } catch (err) {
        this.logger.error(`Fattura delle trattenute di ${month} non emessa (${professionalProfileId}): ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    return result;
  }

  /**
   * Abbonamento, rinnovo o quota di passaggio pagati: la fattura di Stripe
   * diventa la nostra fattura elettronica, con le stesse righe.
   */
  async issueForStripeInvoice(
    invoice: Stripe.Invoice,
    tierOfPrice: (priceId: string | undefined) => { tier: SubscriptionTier; interval: BillingInterval } | null,
    options: { alertSkipped?: boolean; paymentCard?: InvoicePaymentCard | null } = { alertSkipped: true },
  ): Promise<boolean> {
    if (!invoice.id || (invoice.amount_paid ?? 0) <= 0) return false;
    const paidAt = invoice.status_transitions?.paid_at ? new Date(invoice.status_transitions.paid_at * 1000) : new Date();
    const issuer = await this.activeIssuer(paidAt);
    if (!issuer) return false;
    const subscriptionRef = invoice.parent?.subscription_details?.subscription;
    const stripeSubscriptionId = subscriptionRef ? (typeof subscriptionRef === "string" ? subscriptionRef : subscriptionRef.id) : null;
    const customerId = typeof invoice.customer === "string" ? invoice.customer : (invoice.customer?.id ?? null);
    const metadata = invoice.metadata ?? {};
    const professionalProfileId =
      metadata.professionalProfileId ??
      (stripeSubscriptionId ? (await this.prisma.subscription.findUnique({ where: { stripeSubscriptionId }, select: { professionalProfileId: true } }))?.professionalProfileId : undefined) ??
      (customerId ? (await this.prisma.professionalProfile.findFirst({ where: { stripeCustomerId: customerId }, select: { id: true } }))?.id : undefined);
    if (!professionalProfileId) {
      this.logger.warn(`Fattura Stripe ${invoice.id} pagata senza professionista collegato: nessuna fattura emessa.`);
      return false;
    }
    const skip = await this.invoiceSkipReason(professionalProfileId);
    if (skip === "TEST") return false;
    if (skip === "ABROAD") {
      if (options.alertSkipped) {
        await this.notifyFinanceAdmins("ADMIN_FEE_RECONCILIATION", {
          kind: "abroad",
          month: null,
          alerts: [`Pagamento Stripe ${invoice.id} di un professionista con residenza fiscale all'estero: nessuna fattura automatica, va fatta a mano.`],
        });
      }
      return false;
    }
    const source: PlatformInvoiceSource = metadata.kind === "tier_upgrade_fee" ? "UPGRADE_FEE" : metadata.kind === "boost" ? "VISIBILITY_BOOST" : stripeSubscriptionId ? "SUBSCRIPTION" : "UPGRADE_FEE";
    const lines: PlatformInvoiceLine[] = (invoice.lines?.data ?? [])
      .filter((line) => line.amount !== 0)
      .map((line) => {
        const priceRef = line.pricing?.price_details?.price;
        const price = tierOfPrice(typeof priceRef === "string" ? priceRef : priceRef?.id);
        const period = line.period ? `dal ${romeDayLabel(new Date(line.period.start * 1000))} al ${romeDayLabel(new Date(line.period.end * 1000))}` : null;
        const description = price
          ? `Abbonamento ${subscriptionTierInfo(price.tier).label} ${price.interval === "YEAR" ? "annuale" : "mensile"}`
          : (line.description ?? INVOICE_SOURCE_LABEL[source]);
        return { description, detail: source === "SUBSCRIPTION" ? period : null, taxableEurCents: line.amount };
      });
    const taxable = invoice.total_excluding_tax ?? lines.reduce((sum, line) => sum + line.taxableEurCents, 0);
    const linesTotal = lines.reduce((sum, line) => sum + line.taxableEurCents, 0);
    if (taxable !== linesTotal) lines.push({ description: "Sconto", taxableEurCents: taxable - linesTotal });
    try {
      const created = await this.createInvoice({
        professionalProfileId,
        source,
        creditNote: false,
        relatedInvoiceId: null,
        periodMonth: null,
        date: romeDayIso(paidAt),
        lines,
        grossEurCents: invoice.amount_paid,
        dedupeKey: `STRIPE:${invoice.id}`,
        stripeInvoiceId: invoice.id,
        paymentCard: options.paymentCard ?? null,
        issuer,
      });
      return !!created;
    } catch (err) {
      // Mai un errore verso Stripe per la fattura: l'abbonamento è già pagato e attivo.
      this.logger.error(`Fattura per ${invoice.id} non emessa: ${err instanceof Error ? err.message : String(err)}`);
      return false;
    }
  }

  /** Pacchetto di visibilità pagato con il Checkout: totale con l'IVA dentro. */
  async issueForBoostCheckout(session: Stripe.Checkout.Session, professionalProfileId: string, label: string): Promise<void> {
    const gross = session.amount_total ?? 0;
    if (gross <= 0) return;
    const issuer = await this.activeIssuer(new Date());
    if (!issuer) return;
    const skip = await this.invoiceSkipReason(professionalProfileId);
    if (skip === "TEST") return;
    if (skip === "ABROAD") {
      await this.notifyFinanceAdmins("ADMIN_FEE_RECONCILIATION", { kind: "abroad", month: null, alerts: [`${label} pagato da un professionista con residenza fiscale all'estero: nessuna fattura automatica, va fatta a mano.`] });
      return;
    }
    const paymentIntentId = typeof session.payment_intent === "string" ? session.payment_intent : (session.payment_intent?.id ?? session.id);
    const taxable = Math.round((gross * 10_000) / (10_000 + PLATFORM_VAT_RATE_BASIS_POINTS));
    try {
      await this.createInvoice({
        professionalProfileId,
        source: "VISIBILITY_BOOST",
        creditNote: false,
        relatedInvoiceId: null,
        periodMonth: null,
        date: romeDayIso(new Date()),
        lines: [{ description: label, taxableEurCents: taxable }],
        grossEurCents: gross,
        dedupeKey: `BOOST:${paymentIntentId}`,
        stripePaymentIntentId: paymentIntentId,
        issuer,
      });
    } catch (err) {
      this.logger.error(`Fattura del pacchetto di visibilità non emessa: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  /**
   * Rimborso di un abbonamento, di una quota di passaggio o di un pacchetto
   * (collaudo dell'08/11/2026, E5-06): nota di credito TD04 della serie ABB
   * collegata alla fattura del pagamento, per la parte rimborsata (art. 26 DPR
   * 633/72). Rimborsi a più riprese: ogni volta solo la parte nuova.
   * `refundedEurCents` è il totale rimborsato su quel pagamento.
   */
  async issueRefundCreditNote(input: { chargeId: string; paymentIntentId: string | null; stripeInvoiceId: string | null; refundedEurCents: number }, now: Date = new Date()): Promise<boolean> {
    const keys = [
      ...(input.stripeInvoiceId ? [{ stripeInvoiceId: input.stripeInvoiceId }] : []),
      ...(input.paymentIntentId ? [{ stripePaymentIntentId: input.paymentIntentId }] : []),
    ];
    if (keys.length === 0 || input.refundedEurCents <= 0) return false;
    const original = await this.prisma.invoice.findFirst({
      where: { type: "MANOVIA_TO_PROFESSIONAL", source: { not: "JOB_FEES" }, creditNote: false, status: "ISSUED", OR: keys },
    });
    // Nessuna fattura per quel pagamento (prima di "Fatture da", prove): niente da stornare.
    if (!original) return false;
    const credited = await this.prisma.invoice.aggregate({ where: { relatedInvoiceId: original.id, creditNote: true }, _sum: { amountEurCents: true } });
    const gross = Math.min(input.refundedEurCents, original.amountEurCents) - (credited._sum.amountEurCents ?? 0);
    if (gross <= 0) return false;
    const number = invoiceNumberLabel(original.series, original.year, original.number);
    const issuer = await this.activeIssuer(now);
    if (!issuer) {
      await this.notifyFinanceAdmins("ADMIN_FEE_RECONCILIATION", { kind: "sdi", month: null, alerts: [`Rimborso sul pagamento della fattura ${number}: la nota di credito non è partita perché mancano i dati della società. Va fatta a mano.`] });
      return false;
    }
    const full = gross === original.amountEurCents;
    const originalLines = readLines(original.lines);
    const lines: PlatformInvoiceLine[] = full
      ? originalLines
      : [{ description: `Rimborso parziale: ${originalLines[0]?.description ?? INVOICE_SOURCE_LABEL[original.source]}`, taxableEurCents: Math.round((gross * 10_000) / (10_000 + original.vatRateBasisPoints)) }];
    try {
      const created = await this.createInvoice({
        professionalProfileId: original.professionalProfileId,
        source: original.source,
        creditNote: true,
        relatedInvoiceId: original.id,
        periodMonth: null,
        date: romeDayIso(now),
        lines,
        grossEurCents: gross,
        dedupeKey: `REFUND:${input.chargeId}:${input.refundedEurCents}`,
        stripeInvoiceId: original.stripeInvoiceId,
        stripePaymentIntentId: input.paymentIntentId,
        issuer,
      });
      return !!created;
    } catch (err) {
      this.logger.error(`Nota di credito per il rimborso della fattura ${number} non emessa: ${err instanceof Error ? err.message : String(err)}`);
      await this.notifyFinanceAdmins("ADMIN_FEE_RECONCILIATION", { kind: "sdi", month: null, alerts: [`Rimborso sul pagamento della fattura ${number}: la nota di credito non è partita. Controlla in Finanza.`] });
      return false;
    }
  }

  // --- SdI ------------------------------------------------------------------

  /** Ogni ora: riprova gli invii non riusciti (entro i 12 giorni) e legge gli esiti. */
  @ScheduledJob("20 * * * *", { catchUpWithinMs: 2 * 60 * 60_000 })
  async syncSdi(now: Date = new Date()): Promise<void> {
    if (!this.sdi) return;
    const pending = await this.prisma.invoice.findMany({
      where: { sdiStatus: "NOT_SENT", xml: { not: null }, issuedAt: { gte: new Date(now.getTime() - SDI_RETRY_DAYS * DAY_MS) }, sdiAttempts: { lt: 5 } },
      select: { id: true },
      take: 50,
    });
    for (const invoice of pending) await this.prepareAndSend(invoice.id);
    // Esiti: Openapi li dà fattura per fattura (`/invoices_notifications/{uuid}`), per quelle inviate negli ultimi 30 giorni.
    const sent = await this.prisma.invoice.findMany({
      where: { sdiStatus: "SENT", sdiId: { not: null }, sdiSentAt: { gte: new Date(now.getTime() - SDI_OUTCOME_DAYS * DAY_MS) } },
      select: { id: true, sdiId: true, series: true, year: true, number: true },
      orderBy: { sdiSentAt: "asc" },
      take: 100,
    });
    for (const invoice of sent) {
      if (!invoice.sdiId) continue;
      try {
        const note = await this.sdi.outcome(invoice.sdiId);
        if (!note) continue;
        const rejected = note.status === "REJECTED";
        await this.prisma.invoice.update({
          where: { id: invoice.id },
          data: {
            sdiStatus: note.status,
            sdiMessage: rejected ? (note.message ?? "Scartata dallo SdI") : null,
            ...(rejected ? { sdiRejectedAt: now, sdiRejectRemindedAt: null } : {}),
            ...(note.undelivered ? { sdiUndeliveredAt: now } : {}),
          },
        });
        if (rejected) {
          const number = invoiceNumberLabel(invoice.series, invoice.year, invoice.number);
          await this.notifyFinanceAdmins("ADMIN_FEE_RECONCILIATION", { kind: "sdi", month: null, alerts: sdiRejectedAlerts(number, note.message ?? null, sdiResendBy(now)) });
        }
      } catch (err) {
        this.logger.warn(`Esito SdI non letto: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  /**
   * Secondo avviso sugli scarti (giorno 4 dei 5 per rimandarla): ogni mattina,
   * le fatture scartate da più di 3 giorni e non ancora rimandate. Una volta
   * sola per scarto (`sdiRejectRemindedAt`).
   */
  @ScheduledJob("15 8 * * *", { timeZone: "Europe/Rome", catchUpWithinMs: DAY_MS })
  async remindRejectedSdi(now: Date = new Date()): Promise<number> {
    const due = await this.prisma.invoice.findMany({
      where: { sdiStatus: "REJECTED", sdiRejectedAt: { lte: new Date(now.getTime() - SDI_REJECT_REMIND_DAYS * DAY_MS) }, sdiRejectRemindedAt: null },
      select: { id: true, series: true, year: true, number: true, sdiMessage: true, sdiRejectedAt: true },
      orderBy: { sdiRejectedAt: "asc" },
      take: 20,
    });
    if (due.length === 0) return 0;
    const alerts = due.flatMap((inv) => {
      const by = sdiResendBy(inv.sdiRejectedAt ?? now);
      const late = by.getTime() < now.getTime();
      return [`Fattura ${invoiceNumberLabel(inv.series, inv.year, inv.number)} scartata e non ancora rimandata: ${late ? `il termine del ${romeDayLabel(by)} è passato, rimandala subito e parlane col commercialista` : `va rimandata entro il ${romeDayLabel(by)}`}. Motivo: ${inv.sdiMessage ?? "non indicato"}.`];
    });
    await this.notifyFinanceAdmins("ADMIN_FEE_RECONCILIATION", { kind: "sdi", month: null, alerts: [...alerts, "In Fisco e fatture correggi e usa \"Rimanda\": numero e data restano gli stessi."] });
    await this.prisma.invoice.updateMany({ where: { id: { in: due.map((inv) => inv.id) } }, data: { sdiRejectRemindedAt: now } });
    return due.length;
  }

  /**
   * Il 16 del mese, giorno dell'IVA: quadratura delle fatture del mese prima
   * (docs/changelog/2026-11-24-scadenze-fiscali-attivita.md). Tante emesse,
   * tante con la ricevuta dello SdI: se non tornano, avviso alla Finanza con
   * i numeri. Solo con l'invio allo SdI acceso.
   */
  @ScheduledJob("0 9 16 * *", { timeZone: "Europe/Rome", catchUpWithinMs: 10 * DAY_MS })
  async checkMonthSdiChain(now: Date = new Date()): Promise<MonthSdiChain | null> {
    if (!this.sdi) return null;
    const month = previousMonth(romeMonthOf(now));
    const { start, end } = romeMonthRange(month);
    const rows = await this.prisma.invoice.findMany({
      where: { type: "MANOVIA_TO_PROFESSIONAL", status: "ISSUED", issuedAt: { gte: start, lt: end } },
      select: { series: true, year: true, number: true, sdiStatus: true, sdiUndeliveredAt: true },
    });
    const chain = monthSdiChain(rows);
    if (chain.issued === 0 || chain.open.length === 0) return chain;
    await this.notifyFinanceAdmins("ADMIN_FEE_RECONCILIATION", {
      kind: "sdi",
      month,
      alerts: [
        `Fatture di ${accountingMonthLabel(month)}: ${chain.issued} emesse, ${chain.delivered} arrivate al fisco, ${chain.open.length} ancora da sistemare (${chain.open.slice(0, 10).join(", ")}${chain.open.length > 10 ? ", …" : ""}).`,
        "Oggi c'è l'IVA del mese: controlla in Fisco e fatture e avvisa il commercialista se qualcuna non è ancora arrivata.",
      ],
    });
    return chain;
  }

  /**
   * Promemoria del lunedì alla Finanza sulle fatture ferme allo SdI
   * (docs/changelog/2026-11-02-admin-protezioni.md). Solo con l'invio allo SdI
   * acceso: senza, l'XML si scarica e si manda a mano.
   */
  @ScheduledJob("0 8 * * 1", { timeZone: "Europe/Rome", catchUpWithinMs: 3 * 24 * 60 * 60_000 })
  async remindStuckSdi(now: Date = new Date()): Promise<number> {
    if (!this.sdi) return 0;
    const stuck = await this.prisma.invoice.findMany({ where: stuckSdiWhere(now), select: { series: true, year: true, number: true, sdiStatus: true }, orderBy: { issuedAt: "asc" }, take: 20 });
    if (stuck.length === 0) return 0;
    const alerts = stuck.map((inv) => `Fattura ${invoiceNumberLabel(inv.series, inv.year, inv.number)}: ${inv.sdiStatus === "SENT" ? "inviata da più di 5 giorni, lo SdI non ha ancora risposto" : "non è partita"}.`);
    await this.notifyFinanceAdmins("ADMIN_FEE_RECONCILIATION", { kind: "sdi-stuck", month: null, alerts: [...alerts, "Controlla in Finanza e usa \"Rimanda\"; se resta ferma, guarda lo stato su Openapi."] });
    return stuck.length;
  }

  /**
   * Prova d'invio nella prova di Openapi (`OPENAPI_SANDBOX=true`, docs/CHANGELOG.md
   * §379): registra la società, manda una fattura di prova da 1 € (mai salvata
   * tra le nostre e senza numero della serie), fa arrivare un esito finto e lo
   * legge. In produzione non parte: la fattura arriverebbe davvero all'Agenzia.
   */
  /** Prova d'invio allo SdI, segnata nel Registro invii di Admin → Fisco e fatture. */
  async adminSdiSandboxTest(now: Date = new Date(), userId: string | null = null): Promise<SdiSandboxTestResult> {
    const result = await this.runSdiSandboxTest(now);
    const last = result.steps[result.steps.length - 1];
    const sdiId = result.steps.map((step) => /Identificativo Openapi: (\S+)/.exec(step.detail ?? "")?.[1]).find(Boolean) ?? null;
    await this.prisma.fiscalSendLog.create({
      data: {
        kind: "SDI_TEST",
        recipient: "Servizio di invio (prova)",
        result: result.ok ? "ok" : "stopped",
        detail: last ? `${last.label}${last.detail ? `: ${last.detail}` : ""}` : null,
        externalId: sdiId,
        createdByUserId: userId,
      },
    });
    return result;
  }

  private async runSdiSandboxTest(now: Date): Promise<SdiSandboxTestResult> {
    const steps: SdiSandboxTestResult["steps"] = [];
    const stop = (label: string, detail: string): SdiSandboxTestResult => ({ ok: false, steps: [...steps, { label, ok: false, detail }] });
    const sdi = this.sdi;
    if (!sdi) return stop("Collegamento a Openapi", "Manca OPENAPI_TOKEN_SDI su Render.");
    if (!sdi.sandbox) return stop("Ambiente di prova", "La prova si fa solo con OPENAPI_SANDBOX=true su Render: in produzione la fattura di prova arriverebbe davvero all'Agenzia.");
    const issuer = issuerSnapshot(await this.prisma.platformInvoiceSettings.findUnique({ where: { id: "default" } }));
    if (!issuer) return stop("Dati della società", "Compila e salva prima i dati della società qui sopra.");
    if (!issuer.pecEmail) return stop("Dati della società", "Scrivi la PEC della società: Openapi la usa per la conservazione delle fatture.");

    /** Un passo: se non riesce si ferma lì, col motivo. */
    const attempt = async (label: string, run: () => Promise<string | null>): Promise<boolean> => {
      try {
        steps.push({ label, ok: true, detail: await run() });
        return true;
      } catch (err) {
        steps.push({ label, ok: false, detail: err instanceof Error ? err.message : String(err) });
        return false;
      }
    };

    let sdiId = "";
    const passed =
      (await attempt("Società registrata su Openapi", async () => {
        await sdi.ensureRegistered(sdiCompanyOf(issuer));
        return null;
      })) &&
      (await attempt("Fattura di prova inviata", async () => {
        sdiId = (await sdi.send(sandboxTestInvoiceXml(issuer, now))).sdiId;
        return `Identificativo Openapi: ${sdiId}`;
      })) &&
      (await attempt("Esito di consegna simulato", async () => {
        await sdi.simulateOutcome(sdiId, "RC");
        return null;
      }));
    if (!passed) return { ok: false, steps };
    const read = await attempt("Esito letto", async () => {
      for (let i = 0; i < 4; i += 1) {
        const note = await sdi.outcome(sdiId);
        if (note?.status === "DELIVERED") return "Consegnata: l'invio e la lettura degli esiti funzionano.";
        if (note?.status === "REJECTED") throw new Error(`Scartata: ${note.message ?? "motivo non indicato"}`);
        await new Promise((resolve) => setTimeout(resolve, SDI_TEST_WAIT_MS));
      }
      throw new Error("L'esito non è ancora arrivato: riprova tra un minuto.");
    });
    return { ok: read, steps };
  }

  // --- Giro del mese ---------------------------------------------------------

  /** Il 1° del mese alle 7: fatture delle trattenute del mese prima e riepilogo ai professionisti. */
  @ScheduledJob("0 7 1 * *", { timeZone: "Europe/Rome", catchUpWithinMs: 14 * 24 * 60 * 60_000 })
  async runMonthly(now: Date = new Date()): Promise<void> {
    const month = previousMonth(romeMonthOf(now));
    const run = await this.runMonthlyFeeInvoices(month);
    const notified = await this.sendMonthlyDocuments(month);
    await this.alertAbroad(month, run.abroad);
    this.logger.log(`Documenti di ${month}: ${run.issued} fatture delle trattenute, ${notified} riepiloghi mandati.`);
  }

  /**
   * Recupero del giro del 1° (collaudo dell'08/11/2026, E5-02): dal 2 al 15
   * del mese, ogni mattina, emette le fatture del mese prima che mancano (un
   * riavvio alle 7 del 1°, un errore su un professionista) e manda il
   * riepilogo del mese (una volta sola per mese, anche se il giro del 1° non
   * è partito per niente). La fattura differita va emessa entro il 15 (art.
   * 21 c. 4 DPR 633/72). Il 10, se ne manca ancora qualcuna, avvisa la
   * Finanza. Non crea doppioni: la chiave del documento è per mese.
   */
  @ScheduledJob("30 7 2-15 * *", { timeZone: "Europe/Rome", catchUpWithinMs: 24 * 60 * 60_000 })
  async recoverMonthly(now: Date = new Date()): Promise<number> {
    const month = previousMonth(romeMonthOf(now));
    const run = await this.runMonthlyFeeInvoices(month);
    if (run.issued > 0) {
      await this.sendMonthlyDocuments(month);
      this.logger.warn(`Fatture delle trattenute di ${month} recuperate: ${run.issued}`);
    }
    if (romeDayIso(now).slice(8, 10) === "10") await this.alertUnbilled(month);
    return run.issued;
  }

  /** Il 10 del mese: trattenute del mese prima ancora senza fattura (escluse le prove). */
  private async alertUnbilled(month: string): Promise<void> {
    const { start, end } = romeMonthRange(month);
    if (!(await this.activeIssuer(new Date(end.getTime() - 1)))) return;
    const testIds = await this.testProfileIds();
    const unbilled = await this.prisma.platformFeeEntry.groupBy({
      by: ["professionalProfileId"],
      where: { invoiceId: null, occurredAt: { gte: start, lt: end }, ...(testIds.length ? { professionalProfileId: { notIn: testIds } } : {}) },
      _count: { _all: true },
    });
    if (unbilled.length === 0) return;
    const names = await this.professionalNames(unbilled.map((row) => row.professionalProfileId));
    await this.notifyFinanceAdmins("ADMIN_FEE_RECONCILIATION", {
      kind: "unbilled",
      month,
      alerts: [
        `Ci sono ancora trattenute di ${accountingMonthLabel(month)} senza fattura: ${names.join(", ")}.`,
        "La fattura del mese va emessa entro il 15: controlla i dati fiscali di questi professionisti e usa \"Emetti le fatture del mese\" in Finanza.",
      ],
    });
  }

  /** Professionisti con residenza estera e trattenute del mese: la fattura la fa la Finanza a mano (E5-04). */
  private async alertAbroad(month: string, ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const names = await this.professionalNames(ids);
    await this.notifyFinanceAdmins("ADMIN_FEE_RECONCILIATION", {
      kind: "abroad",
      month,
      alerts: [`Trattenute di ${accountingMonthLabel(month)} di professionisti con residenza fiscale all'estero, senza fattura automatica: ${names.join(", ")}. Va fatta a mano, sentito il commercialista.`],
    });
  }

  private async professionalNames(ids: string[]): Promise<string[]> {
    const rows = await this.prisma.professionalProfile.findMany({ where: { id: { in: ids } }, select: { id: true, businessName: true } });
    return ids.map((id) => rows.find((row) => row.id === id)?.businessName || id);
  }

  /**
   * Riepilogo del mese a ogni professionista con un documento: trattenute,
   * fatture dell'abbonamento e i mesi gratuiti a 0 € (decisione dell'utente
   * del 27/10/2026: non è una fattura, solo un riepilogo).
   */
  async sendMonthlyDocuments(month: string): Promise<number> {
    const { start, end } = romeMonthRange(month);
    if (!(await this.activeIssuer(new Date(end.getTime() - 1)))) return 0;
    const invoices = await this.prisma.invoice.findMany({
      where: { type: "MANOVIA_TO_PROFESSIONAL", status: "ISSUED", OR: [{ periodMonth: month }, { source: { not: "JOB_FEES" }, issuedAt: { gte: start, lt: end } }] },
      orderBy: { issuedAt: "asc" },
    });
    const trialing = await this.prisma.subscription.findMany({ where: { trialEndsAt: { gt: start } } });
    const lines = new Map<string, { label: string; amountEurCents: number }[]>();
    const push = (id: string, line: { label: string; amountEurCents: number }) => lines.set(id, [...(lines.get(id) ?? []), line]);
    for (const sub of trialing) {
      for (const at of [new Date(end.getTime() - 1), start]) {
        const free = freePeriodSummary(
          { state: subscriptionState(sub, at), trialEndsAt: sub.trialEndsAt?.toISOString() ?? null, freeMonths: freeMonthsProgress(freeMonthsOf(sub), sub.trialEndsAt, at) },
          at,
        );
        if (free) {
          push(sub.professionalProfileId, { label: `Abbonamento: ${free.label}`, amountEurCents: 0 });
          break;
        }
      }
    }
    for (const invoice of invoices) {
      const label = invoice.source === "JOB_FEES" ? (invoice.creditNote ? "Trattenute restituite" : "Trattenute sui pagamenti online") : INVOICE_SOURCE_LABEL[invoice.source];
      push(invoice.professionalProfileId, { label, amountEurCents: invoice.creditNote ? -invoice.amountEurCents : invoice.amountEurCents });
    }
    let sent = 0;
    for (const [professionalProfileId, own] of lines) {
      const profile = await this.prisma.professionalProfile.findUnique({ where: { id: professionalProfileId }, select: { userId: true, user: { select: { deletedAt: true } } } });
      if (!profile || profile.user.deletedAt) continue;
      // Una volta sola per mese, anche se il giro ripartisse
      // (docs/changelog/2026-11-08-infrastruttura-lancio.md).
      const already = await this.prisma.notification.findFirst({
        where: { userId: profile.userId, type: "MONTHLY_DOCUMENTS_READY", payload: { path: ["month"], equals: month } },
        select: { id: true },
      });
      if (already) continue;
      await this.notificationsService.notify(profile.userId, "MONTHLY_DOCUMENTS_READY", {
        month,
        monthLabel: accountingMonthLabel(month),
        totalEurCents: own.reduce((sum, line) => sum + line.amountEurCents, 0),
        lines: own,
      });
      sent += 1;
    }
    return sent;
  }

  async notifyFinanceAdmins(type: string, payload: Prisma.InputJsonValue): Promise<void> {
    const admins = await this.prisma.user.findMany({ where: { role: "ADMIN", deletedAt: null }, select: { id: true, adminRoles: true } });
    for (const admin of admins) {
      const roles = admin.adminRoles ?? [];
      if (roles.length === 0 || roles.includes("SUPER") || roles.includes("FINANCE")) await this.notificationsService.notify(admin.id, type, payload);
    }
  }

  // --- Pagina del professionista ------------------------------------------------

  async profileIdOf(userId: string): Promise<string> {
    const profile = await this.prisma.professionalProfile.findUnique({ where: { userId }, select: { id: true } });
    if (!profile) throw new NotFoundException("Profilo professionista non trovato.");
    return profile.id;
  }

  /** Fatture, mesi e commercialista; i documenti dati ai clienti li aggiunge CourtesyCopyService (§381). */
  async overview(userId: string): Promise<Omit<DocumentsOverview, "clientDocuments" | "missingDocuments" | "receipts">> {
    const professionalProfileId = await this.profileIdOf(userId);
    const [invoices, fiscal, issuer, entries, payments] = await Promise.all([
      this.prisma.invoice.findMany({ where: { professionalProfileId, type: "MANOVIA_TO_PROFESSIONAL", status: "ISSUED" }, orderBy: [{ issuedAt: "desc" }, { number: "desc" }] }),
      this.prisma.professionalFiscalProfile.findUnique({ where: { professionalProfileId }, select: { accountantEmail: true, accountantStatementsAt: true } }),
      this.activeIssuer(new Date()),
      this.prisma.platformFeeEntry.findMany({ where: { professionalProfileId }, select: { occurredAt: true } }),
      this.prisma.jobPayment.findMany({
        where: { booking: { professionalProfileId }, OR: [{ directReportedAt: { not: null } }, { payoutPaidAt: { not: null } }] },
        select: { directReportedAt: true, payoutPaidAt: true },
      }),
    ]);
    const months = new Set<string>();
    for (const e of entries) months.add(romeMonthOf(e.occurredAt));
    for (const p of payments) {
      if (p.directReportedAt) months.add(romeMonthOf(p.directReportedAt));
      if (p.payoutPaidAt) months.add(romeMonthOf(p.payoutPaidAt));
    }
    for (const i of invoices) months.add(i.periodMonth ?? romeMonthOf(i.issuedAt ?? i.createdAt));
    return {
      invoices: invoices.map(summaryOf),
      months: [...months].filter(isAccountingMonth).sort().reverse().slice(0, 24),
      invoicesActive: !!issuer,
      accountant: { email: fiscal?.accountantEmail ?? null, enabled: !!fiscal?.accountantStatementsAt },
    };
  }

  private async ownInvoice(userId: string, invoiceId: string): Promise<Invoice> {
    const professionalProfileId = await this.profileIdOf(userId);
    const invoice = await this.prisma.invoice.findUnique({ where: { id: invoiceId } });
    if (!invoice || invoice.professionalProfileId !== professionalProfileId || invoice.type !== "MANOVIA_TO_PROFESSIONAL") throw new NotFoundException("Fattura non trovata.");
    return invoice;
  }

  async invoiceView(invoice: Invoice): Promise<PlatformInvoiceView> {
    const issuer = readIssuer(invoice.issuer);
    const recipient = readRecipient(invoice.recipient);
    const related = invoice.relatedInvoiceId ? await this.prisma.invoice.findUnique({ where: { id: invoice.relatedInvoiceId }, select: { series: true, year: true, number: true } }) : null;
    const onlinePaid = invoice.source === "JOB_FEES"
      ? (await this.prisma.platformFeeEntry.aggregate({ where: { invoiceId: invoice.id }, _sum: { paymentEurCents: true } }))._sum.paymentEurCents ?? 0
      : null;
    return {
      ...summaryOf(invoice),
      issuer: issuer ? issuerParty(issuer) : { name: "", lines: [] },
      recipient: recipient ? recipientParty(recipient) : { name: "", lines: [] },
      lines: readLines(invoice.lines),
      taxableEurCents: invoice.taxableEurCents,
      vatEurCents: invoice.vatEurCents,
      roundingEurCents: invoice.roundingEurCents,
      vatRatePercent: invoice.vatRateBasisPoints / 100,
      relatedNumber: related ? invoiceNumberLabel(related.series, related.year, related.number) : null,
      vatRecoverable: recipient?.chargesVat ?? null,
      onlinePaidEurCents: onlinePaid,
      paymentCard: invoicePaymentCardLabel(invoice.paymentCardBrand, invoice.paymentCardLast4),
    };
  }

  async invoiceForProfessional(userId: string, invoiceId: string): Promise<PlatformInvoiceView> {
    return this.invoiceView(await this.ownInvoice(userId, invoiceId));
  }

  async xmlForProfessional(userId: string, invoiceId: string): Promise<{ fileName: string; xml: string }> {
    return this.xmlOf(await this.ownInvoice(userId, invoiceId));
  }

  private xmlOf(invoice: Invoice): { fileName: string; xml: string } {
    const xml = readFiscal(invoice.xml);
    if (!xml) throw new NotFoundException("Il file della fattura elettronica non è ancora pronto.");
    return { fileName: `${invoiceNumberLabel(invoice.series, invoice.year, invoice.number).replace(/\//g, "-")}.xml`, xml };
  }

  // --- Admin → Finanza --------------------------------------------------------

  async adminList(month?: string): Promise<PlatformInvoiceAdminRow[]> {
    const range = month && isAccountingMonth(month) ? romeMonthRange(month) : null;
    const rows = await this.prisma.invoice.findMany({
      where: { type: "MANOVIA_TO_PROFESSIONAL", status: "ISSUED", ...(range ? { issuedAt: { gte: range.start, lt: range.end } } : {}) },
      orderBy: [{ issuedAt: "desc" }, { number: "desc" }],
      take: 300,
    });
    return rows.map((row) => {
      const recipient = readRecipient(row.recipient);
      return {
        ...summaryOf(row),
        professionalProfileId: row.professionalProfileId,
        recipientName: recipient ? recipientName(recipient) : "",
        sdiMessage: row.sdiMessage,
        hasXml: !!row.xml,
        sdiResendBy: row.sdiStatus === "REJECTED" && row.sdiRejectedAt ? romeDayIso(sdiResendBy(row.sdiRejectedAt)) : null,
      };
    });
  }

  async adminXml(invoiceId: string): Promise<{ fileName: string; xml: string }> {
    const invoice = await this.prisma.invoice.findUnique({ where: { id: invoiceId } });
    if (!invoice) throw new NotFoundException("Fattura non trovata.");
    return this.xmlOf(invoice);
  }

  /**
   * Tutte le fatture e note di credito di un mese (per data del documento) in
   * un file zip, XML e PDF, da girare al commercialista
   * (docs/changelog/2026-11-24-fatture-del-mese-zip.md). Una fattura col file
   * XML non ancora pronto entra solo in PDF, e il file "da-sistemare.txt"
   * dice quali sono e perché.
   */
  async adminMonthZip(month: string, now: Date = new Date()): Promise<{ fileName: string; zip: Buffer; count: number; missingXml: number }> {
    if (!isAccountingMonth(month)) throw new BadRequestException("Mese non valido: scrivilo come AAAA-MM.");
    const { start, end } = romeMonthRange(month);
    const rows = await this.prisma.invoice.findMany({
      where: { type: "MANOVIA_TO_PROFESSIONAL", status: "ISSUED", issuedAt: { gte: start, lt: end } },
      orderBy: [{ series: "asc" }, { number: "asc" }],
    });
    if (rows.length === 0) throw new NotFoundException("Nessuna fattura in quel mese.");
    const entries: ZipEntry[] = [];
    const missing: string[] = [];
    const summary: MonthInvoiceCsvRow[] = [];
    for (const row of rows) {
      const label = invoiceNumberLabel(row.series, row.year, row.number);
      const base = label.replace(/\//g, "-");
      const xml = readFiscal(row.xml);
      if (xml) entries.push({ name: `xml/${base}.xml`, data: Buffer.from(xml, "utf8") });
      else missing.push(`${label}: ${row.sdiMessage ?? "file della fattura elettronica non ancora pronto"}`);
      const view = await this.invoiceView(row);
      entries.push({ name: `pdf/${base}.pdf`, data: await renderDocumentPdf(invoicePdfModel(view)) });
      const recipient = readRecipient(row.recipient);
      summary.push({
        number: view.number,
        issuedAt: view.issuedAt,
        source: view.source,
        creditNote: view.creditNote,
        relatedNumber: view.relatedNumber,
        recipientName: view.recipient.name,
        vatNumber: recipient?.vatNumber ?? null,
        taxCode: recipient?.taxCode ?? null,
        taxableEurCents: view.taxableEurCents,
        vatEurCents: view.vatEurCents,
        totalEurCents: view.totalEurCents,
        hasXml: !!xml,
        sdiStatus: view.sdiStatus,
      });
    }
    entries.unshift({ name: "riepilogo.csv", data: Buffer.from(monthInvoicesCsv(summary), "utf8") });
    if (missing.length > 0) {
      const note = [`Fatture di ${month} senza il file XML (non ancora inviate allo SdI), qui solo in PDF:`, "", ...missing, ""].join("\r\n");
      entries.push({ name: "da-sistemare.txt", data: Buffer.from(note, "utf8") });
    }
    return { fileName: `fatture-${month}.zip`, zip: buildZip(entries, now), count: rows.length, missingXml: missing.length };
  }

  /**
   * Registro invii (Admin → Fisco e fatture): ogni nostra fattura partita verso
   * lo SdI col suo esito, le prove d'invio e gli zip al commercialista, dal più
   * recente (docs/changelog/2026-11-24-fatture-del-mese-zip.md).
   */
  async adminSends(limit = 200): Promise<FiscalSendRow[]> {
    const [invoices, logs] = await Promise.all([
      this.prisma.invoice.findMany({
        where: { type: "MANOVIA_TO_PROFESSIONAL", sdiSentAt: { not: null } },
        orderBy: { sdiSentAt: "desc" },
        take: limit,
      }),
      this.prisma.fiscalSendLog.findMany({ orderBy: { createdAt: "desc" }, take: limit }),
    ]);
    const rows: FiscalSendRow[] = [
      ...invoices.map((row) => ({
        id: `invoice:${row.id}`,
        kind: "INVOICE" as const,
        at: row.sdiSentAt!.toISOString(),
        what: `Fattura ${invoiceNumberLabel(row.series, row.year, row.number)}${row.creditNote ? " (nota di credito)" : ""}`,
        recipient: recipientNameOf(row.recipient),
        outcome: row.sdiStatus === "DELIVERED" ? ("ok" as const) : row.sdiStatus === "REJECTED" ? ("error" as const) : ("waiting" as const),
        outcomeLabel: SDI_SEND_LABEL[row.sdiStatus as InvoiceSdiStatusValue],
        detail: row.sdiMessage,
        externalId: row.sdiId,
        manual: false,
      })),
      ...logs.map((log) => ({
        id: `log:${log.id}`,
        kind: log.kind === "SDI_TEST" ? ("SDI_TEST" as const) : ("ACCOUNTANT_ZIP" as const),
        at: log.createdAt.toISOString(),
        what: log.kind === "SDI_TEST" ? "Fattura di prova da 1 €" : `Fatture di ${log.month ? accountingMonthLabel(log.month) : "un mese"} al commercialista`,
        recipient: log.recipient,
        outcome: log.result === "ok" || log.result === "sent" ? ("ok" as const) : log.result === "empty" ? ("waiting" as const) : ("error" as const),
        outcomeLabel: FISCAL_LOG_LABEL[log.result] ?? log.result,
        detail: log.detail,
        externalId: log.externalId,
        manual: !!log.createdByUserId,
      })),
    ];
    return rows.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
  }

  async adminView(invoiceId: string): Promise<PlatformInvoiceView> {
    const invoice = await this.prisma.invoice.findUnique({ where: { id: invoiceId } });
    if (!invoice) throw new NotFoundException("Fattura non trovata.");
    return this.invoiceView(invoice);
  }

  /**
   * Rifà a mano il giro del 1° di un mese concluso, se è saltato: fatture delle
   * trattenute e riepilogo ai professionisti. Mai doppi: le fatture hanno la
   * loro chiave, il riepilogo si manda una volta per mese
   * (docs/changelog/2026-11-08-infrastruttura-lancio.md). Gli estratti ai
   * commercialisti li aggiunge il controller (StatementsService).
   */
  async adminRunMonth(month: string, now: Date = new Date()): Promise<{ issued: number; notified: number; late: boolean; abroad: number }> {
    if (!isAccountingMonth(month) || month >= romeMonthOf(now)) throw new BadRequestException("Scegli un mese già concluso.");
    const run = await this.runMonthlyFeeInvoices(month);
    const notified = await this.sendMonthlyDocuments(month);
    // Oltre il 15 del mese dopo la fattura è in ritardo (E5-02); all'estero va fatta a mano (E5-04).
    return { issued: run.issued, notified, late: monthlyInvoiceLate(month, now), abroad: run.abroad.length };
  }

  /**
   * Rimanda allo SdI una fattura scartata o mai partita, con i dati fiscali
   * di adesso (il professionista può averli corretti).
   */
  async adminResend(invoiceId: string): Promise<PlatformInvoiceAdminRow> {
    const invoice = await this.prisma.invoice.findUnique({ where: { id: invoiceId } });
    if (!invoice) throw new NotFoundException("Fattura non trovata.");
    if (invoice.sdiStatus === "SENT" || invoice.sdiStatus === "DELIVERED") throw new BadRequestException("La fattura è già stata inviata.");
    await this.prisma.invoice.update({ where: { id: invoiceId }, data: { sdiStatus: "NOT_SENT" } });
    await this.prepareAndSend(invoiceId, await this.recipientOf(invoice.professionalProfileId));
    const updated = await this.prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
    const recipient = readRecipient(updated.recipient);
    return { ...summaryOf(updated), professionalProfileId: updated.professionalProfileId, recipientName: recipient ? recipientName(recipient) : "", sdiMessage: updated.sdiMessage, hasXml: !!updated.xml };
  }
}

/** Avviso di scarto: motivo, cosa fare e il termine dei 5 giorni. */
export function sdiRejectedAlerts(number: string, message: string | null, resendBy: Date): string[] {
  const hint = sdiRejectionHint(message);
  return [
    `La fattura ${number} è stata scartata dallo SdI: ${message ?? "motivo non indicato"}.`,
    ...(hint ? [hint] : []),
    `Per il fisco ora è come non emessa: va rimandata entro il ${romeDayLabel(resendBy)}, con lo stesso numero e la stessa data. Correggi e usa "Rimanda" in Fisco e fatture.`,
  ];
}

export type MonthSdiChain = { issued: number; delivered: number; undelivered: number; open: string[] };

/** Quadratura del mese: emesse, arrivate al fisco (con o senza consegna), da sistemare. */
export function monthSdiChain(rows: { series: string | null; year: number | null; number: number | null; sdiStatus: string; sdiUndeliveredAt: Date | null }[]): MonthSdiChain {
  const delivered = rows.filter((row) => row.sdiStatus === "DELIVERED");
  return {
    issued: rows.length,
    delivered: delivered.length,
    undelivered: delivered.filter((row) => row.sdiUndeliveredAt).length,
    open: rows.filter((row) => row.sdiStatus !== "DELIVERED").map((row) => invoiceNumberLabel(row.series, row.year, row.number)),
  };
}
