import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { Prisma, PrismaClient } from "@professionisti/database";
import {
  jobCode,
  accountingDateLabel,
  cancellationPhase,
  cancellationTerms,
  clientPaymentOffer,
  formatAppointmentDate,
  formatAppointmentTimeRange,
  formatEurCents,
  formatJobDays,
  formatServicePriceRange,
  isRecurringFrequency,
  recurringSummary,
  jobPaymentChoiceCopy,
  ONLINE_APP_FEE_PERCENT,
  type JobPaymentChoice,
  professionalChargesVat,
  professionalKindOf,
  quotePaymentSplit,
  quotePaymentSplitLine,
  quotePriceTaxNote,
  quotePriceTotals,
  TRADER_STATUS_COPY,
  UPFRONT_PAYMENT_NOTE,
  withdrawalUntilFor,
  withdrawalRightLine,
  withdrawalHowText,
  type AcceptedTerms,
  publicTraderStatusOf,
  offerCancellationMoney,
} from "@professionisti/shared";
import { chargesVatAt, entityTypeAt, issuerSnapshotAt } from "../professional-fiscal/entity-history";
import { PRISMA } from "../prisma/prisma.module";
import { stripeVerified } from "../professional-fiscal/public-visibility";
import { quoteExecutor } from "../guided-requests/guided-requests.service";
import { EMAIL_BRAND, frontendUrl } from "../email/email-brand";
import type { PdfBlock, PdfDocumentModel } from "./document-pdf";
import { JobDocumentsService } from "./job-documents.service";

/** Indirizzo del sito senza "https://", leggibile anche stampato. */
function siteHost(): string {
  return frontendUrl().replace(/^https?:\/\//, "");
}

const STATUS_LABEL: Record<string, string> = {
  SENT: "Da accettare",
  MODIFICATION_REQUESTED: "Nuova data proposta, in attesa",
  ACCEPTED: "Accettato",
  REJECTED: "Rifiutato",
  WITHDRAWN: "Ritirato dal professionista",
};

/** "martedì 10 novembre 2026 · 09:00–12:00", o i giorni di un lavoro lungo. */
function whenLabel(start: Date, end: Date | null, skipped?: readonly string[] | null): string {
  const days = end ? formatJobDays(start, end, skipped) : null;
  if (days) return `${days} · ogni giorno ${formatAppointmentTimeRange(start, end)}`;
  return `${formatAppointmentDate(start, { weekday: "long", day: "numeric", month: "long", year: "numeric" })} · ${formatAppointmentTimeRange(start, end)}`;
}

/** Cosa serve per il PDF del preventivo: lo usa anche la copia salvata all'accettazione. */
export const QUOTE_PDF_INCLUDE = {
    items: { orderBy: { position: "asc" } },
    guidedRequest: { select: { clientId: true, description: true, city: true, serviceMode: true, category: { select: { label: true, slug: true } } } },
    professionalProfile: {
      select: {
        userId: true,
        businessName: true,
        city: true,
        cancellationNoticeHours: true,
        fiscalProfile: {
          select: {
            stripePayoutsEnabled: true,
            entityType: true,
            chargesVat: true,
            businessName: true,
            fiscalFirstName: true,
            fiscalLastName: true,
            vatNumber: true,
            registeredCity: true,
            registeredProvince: true,
            entityPeriods: { select: { entityType: true, chargesVat: true, issuer: true, endedAt: true } },
          },
        },
      },
    },
    booking: { select: { id: true, createdAt: true, withdrawalUntil: true, acceptedTerms: true, jobPayment: { select: { paymentMethod: true, balanceDirect: true } } } },
} as const;

type QuoteFiscal = QuoteForPdf["professionalProfile"]["fiscalProfile"];

function fiscalWhenAccepted(fiscal: QuoteFiscal, acceptedAt: Date | null): QuoteFiscal {
  const then = issuerSnapshotAt(fiscal, acceptedAt);
  if (!fiscal || !then) return fiscal;
  return {
    ...fiscal,
    entityType: entityTypeAt(fiscal, acceptedAt),
    chargesVat: chargesVatAt(fiscal, acceptedAt),
    businessName: then.companyName,
    fiscalFirstName: then.firstName,
    fiscalLastName: then.lastName,
    vatNumber: then.vatNumber,
    registeredCity: then.city,
    registeredProvince: then.province,
  };
}

export type QuoteForPdf = Prisma.QuoteGetPayload<{ include: typeof QUOTE_PDF_INCLUDE }>;

/**
 * Il modello del PDF del preventivo, senza leggere il database: lo stesso
 * testo che il cliente legge nella scheda (prezzo, pagamento, annullamento,
 * avvisi). Salvato anche al momento dell'accettazione come prova di cosa il
 * cliente aveva davanti (Luca, 01/12/2026, docs/changelog/2026-12-01-pdf-preventivo-pagamenti.md).
 */
export function quotePdfModel(quote: QuoteForPdf): PdfDocumentModel {
  const pro = quote.professionalProfile;
  // Accettato: chi era e come lavorava quel giorno, anche se poi ha aperto o chiuso la partita IVA.
  const fiscal = fiscalWhenAccepted(pro.fiscalProfile, quote.booking?.createdAt ?? null);
  const totals = quotePriceTotals(quote.items);
  const hasPrice = totals.totalMinEurCents > 0 || totals.totalMaxEurCents > 0;
  const offer = clientPaymentOffer(quote, stripeVerified(fiscal), totals.totalMinEurCents);
  const executor = quoteExecutor(fiscal);
  const kind = professionalKindOf(fiscal?.entityType);
  const isPrivate = kind === "PRIVATE";
  const taxNote = quotePriceTaxNote(professionalChargesVat(fiscal?.entityType, fiscal?.chargesVat));
  const notice = quote.cancellationNoticeHours ?? pro.cancellationNoticeHours;
  const request = quote.guidedRequest;

  const blocks: PdfBlock[] = [];
  blocks.push({
    type: "meta",
    items: [
      { label: "Inviato il", value: accountingDateLabel((quote.resentAt ?? quote.createdAt).toISOString()) },
      ...(quote.booking ? [{ label: "Accettato il", value: accountingDateLabel(quote.booking.createdAt.toISOString()) }] : []),
      // Codice del lavoro, lo stesso di fattura delle trattenute ed estratto (docs/changelog/2026-12-01-estratto-chiaro.md).
      ...(quote.booking?.id ? [{ label: "Codice lavoro", value: jobCode(quote.booking.id) }] : []),
      // Lo stato è già nel bollino accanto al totale.
      ...(hasPrice ? [] : [{ label: "Stato", value: STATUS_LABEL[quote.status] ?? quote.status }]),
    ],
  });
  // Prima i dati in colonna, poi la cifra (come nelle fatture, docs/changelog/2026-11-26-pdf-puliti.md).
  if (hasPrice) blocks.push({ type: "highlight", label: "Totale", value: formatServicePriceRange(totals.totalMinEurCents, totals.totalMaxEurCents), detail: taxNote, badge: STATUS_LABEL[quote.status] ?? null });
  blocks.push({
    type: "parties",
    parties: [
      {
        label: "Da",
        name: executor?.name ?? pro.businessName,
        lines: [
          ...(executor && executor.name !== pro.businessName ? [pro.businessName] : []),
          // Anche per chi ha partita IVA una riga corta su come lavora (Luca, 01/12/2026).
          ...(kind === "VAT" || kind === "BUSINESS" ? [TRADER_STATUS_COPY.TRADER.pdfLabel] : []),
          ...(executor?.vatNumber ? [`P.IVA ${executor.vatNumber}`] : []),
          ...(executor?.seat ? [`Sede a ${executor.seat}`] : []),
          // Solo l'etichetta corta (richiesta di Luca del 01/12/2026): la frase sui diritti del
          // consumatore va in fondo, tra le note, perché per un privato va detta (art. 49-bis).
          ...(!executor && isPrivate ? [TRADER_STATUS_COPY.PRIVATE.pdfLabel] : []),
        ],
      },
      {
        label: "Lavoro",
        name: request.category.label,
        // Il giorno sta qui, non in una sezione sua: così il preventivo sta più spesso in una pagina (Luca, 01/12/2026).
        lines: [
          request.serviceMode === "ONLINE" ? "Online" : `A ${request.city}`,
          whenLabel(quote.estimatedStartDate, quote.estimatedEndDate, quote.skippedDays),
          // Lavoro che si ripete: senza questa riga sembrava una visita sola (Luca, 01/12/2026).
          ...(isRecurringFrequency(quote.repeatEvery) ? [`${recurringSummary(quote.repeatEvery)}, dalla prima visita`] : []),
        ],
      },
    ],
  });
  if (request.description) blocks.push({ type: "heading", text: "La richiesta" }, { type: "text", lines: [request.description] });
  if (quote.items.length > 0) {
    blocks.push({ type: "heading", text: "Prezzo" });
    blocks.push({ type: "rows", rows: quote.items.map((item) => ({ label: item.name, value: formatServicePriceRange(item.priceMinEurCents, item.priceMaxEurCents) })) });
    if (hasPrice) blocks.push({ type: "totals", rows: [], total: { label: "Totale", value: formatServicePriceRange(totals.totalMinEurCents, totals.totalMaxEurCents), detail: taxNote } });
  }

  // Pagamento: un modo per riga con un pallino, le cifre di ora e di dopo sotto
  // (richiesta di Luca del 01/12/2026, docs/changelog/2026-12-01-pdf-preventivo-pagamenti.md).
  // Accettato il preventivo, il pallino del modo scelto si riempie.
  const only = offer.paymentOptions.length === 1;
  const payment = quote.booking?.jobPayment;
  const chosen: JobPaymentChoice | null = payment ? (payment.paymentMethod === "DIRECT" ? "DIRECT" : payment.balanceDirect ? "MIXED" : "ONLINE") : null;
  const options: JobPaymentChoice[] = chosen && !offer.paymentOptions.includes(chosen) ? [...offer.paymentOptions, chosen] : offer.paymentOptions;
  // Accettato, le note su online e acconto parlano solo del modo scelto.
  const relevant: JobPaymentChoice[] = chosen ? [chosen] : offer.paymentOptions;
  const anyOnline = relevant.some((choice) => quotePaymentSplit(choice, totals, offer.depositPercent));
  const full = relevant.some((choice) => quotePaymentSplit(choice, totals, offer.depositPercent)?.restMaxEurCents === 0);
  blocks.push(
    { type: "heading", text: only || chosen ? "Pagamento" : "Pagamento: modi proposti" },
    {
      type: "choices",
      decided: chosen !== null,
      items: options.map((choice) => ({
        // Senza "(consigliato)": su carta suonerebbe come pubblicità (Luca, 01/12/2026).
        title: jobPaymentChoiceCopy(choice, offer.depositPercent, true).title + (choice === chosen ? " · scelto" : ""),
        detail: quotePaymentSplit(choice, totals, offer.depositPercent) ? `${quotePaymentSplitLine(choice, totals, offer.depositPercent, true)}.` : null,
        chosen: choice === chosen,
      })),
    },
  );
  // "Si sceglie accettando" dentro la nota verde, quando c'è: una riga in meno, il preventivo sta più spesso in una pagina.
  const choose = !only && !chosen ? "Il modo si sceglie accettando il preventivo." : null;
  if (anyOnline) {
    const online = full ? UPFRONT_PAYMENT_NOTE : "Online si paga con carta sul sito. Il professionista riceve i soldi quando confermi che il lavoro è fatto.";
    blocks.push({ type: "note", tone: "green", lines: [choose ? `${choose} ${online}` : online] });
  } else if (choose) {
    blocks.push({ type: "text", muted: true, lines: [choose] });
  }

  // Annullare e acconto: stesse frasi della scheda del preventivo, da una sola fonte,
  // anche dentro il preavviso e a fascia iniziata (docs/changelog/2026-11-13-annullare-una-fonte.md).
  const deposit = relevant.map((choice) => quotePaymentSplit(choice, totals, offer.depositPercent)?.nowEurCents ?? 0).find((cents) => cents > 0);
  // Ripensamento di 14 giorni: sul lavoro accettato la data vera, altrimenti quella di chi accetta adesso
  // (docs/changelog/2026-12-23-ripensamento-14-giorni-soldi.md).
  const withdrawalUntil = quote.booking
    ? quote.booking.withdrawalUntil
    : withdrawalUntilFor({ traderStatus: publicTraderStatusOf(fiscal?.entityType, pro.businessName), categorySlug: request.category.slug, description: request.description });
  const cancel = cancellationTerms({
    phase: cancellationPhase(quote.estimatedStartDate, quote.estimatedEndDate, notice, undefined, withdrawalUntil),
    start: quote.estimatedStartDate,
    hours: notice,
    money: offerCancellationMoney({ online: anyOnline, keepsDeposit: quote.lateCancelKeepsDeposit, nowEurCents: deposit ?? null, priceMinEurCents: totals.totalMinEurCents, depositPercent: offer.depositPercent }),
    withdrawalUntil,
    stage: "offer",
    audience: "client",
    onlineIsOption: !chosen,
  });
  if (cancel.notice) {
    blocks.push({ type: "heading", text: "Annullare" }, { type: "text", lines: [cancel.notice.text] });
    if (cancel.money) blocks.push(cancel.money.tone === "warning" ? { type: "note", tone: "sand", lines: [cancel.money.text] } : { type: "text", muted: true, lines: [cancel.money.text] });
  }
  // Il ripensamento scritto per intero, non solo il rimando ai Termini (docs/changelog/2026-12-23-ripensamento-14-giorni-accettazione.md).
  if (withdrawalUntil) {
    const early = (quote.booking?.acceptedTerms as AcceptedTerms | null | undefined)?.earlyStartRequest;
    blocks.push(
      { type: "heading", text: "Se ci ripensi (recesso)" },
      {
        type: "text",
        lines: [
          quote.booking ? withdrawalRightLine(withdrawalUntil, !!early) : "Dopo che accetti hai 14 giorni per ripensarci. Per legge si chiama recesso.",
          withdrawalHowText(anyOnline),
          ...(early ? [`Il cliente ha chiesto: "${early}"`] : []),
        ],
      },
    );
  }
  if (quote.notes?.trim()) blocks.push({ type: "heading", text: "Messaggio del professionista" }, { type: "text", lines: [quote.notes.trim()] });
  blocks.push({
    type: "text",
    muted: true,
    // Con l'indirizzo del sito: un preventivo girato a un parente porta al sito (docs/changelog/2026-11-09-passaparola.md).
    lines: [
      [
        // Intermediario (CLAUDE.md §5 punto 18): i nostri Termini regolano il sito, il lavoro si accorda tra le parti (Luca, 01/12/2026).
        `Preventivo di ${pro.businessName}, inviato tramite ${EMAIL_BRAND.name}, che fa solo da intermediario: il lavoro si accorda tra cliente e professionista. Per l'uso del sito, il recesso e l'annullamento valgono i Termini e condizioni su ${siteHost()}/termini.`,
        // Avviso obbligatorio per chi lavora da privato (art. 49-bis Codice del consumo), qui in piccolo.
        ...(!executor && isPrivate ? [TRADER_STATUS_COPY.PRIVATE.note] : []),
      ].join(" "),
    ],
  });

  return {
    title: "Preventivo",
    subtitle: request.category.label,
    blocks,
    issuedBy: pro.businessName,
    // Riferimento su ogni pagina, come nelle fatture: si ritrova il preventivo anche da un foglio stampato (Luca, 01/12/2026).
    footer: [`Preventivo del ${accountingDateLabel((quote.resentAt ?? quote.createdAt).toISOString())}`, quote.booking?.id ? `Lavoro ${jobCode(quote.booking.id)}` : null, hasPrice ? formatServicePriceRange(totals.totalMinEurCents, totals.totalMaxEurCents) : null].filter(Boolean).join(" · "),
  };
}

/**
 * PDF del preventivo, dalla voce "Documenti" del menu della richiesta
 * (richiesta di Luca del 05/11/2026,
 * docs/changelog/2026-11-05-scheda-preventivo-semplice.md): tutto quello
 * che il cliente legge nella scheda, da conservare o stampare. Lo scaricano
 * il cliente della richiesta e il professionista che l'ha mandato. Niente
 * contatti del cliente: prima dell'accettazione il professionista non li
 * vede (CLAUDE.md §5 punto 9), quindi nel PDF solo la città del lavoro.
 */
@Injectable()
export class QuotePdfService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly jobDocuments: JobDocumentsService,
  ) {}

  async forUser(userId: string, quoteId: string): Promise<{ model: PdfDocumentModel; fileName: string }> {
    const quote = await this.prisma.quote.findUnique({ where: { id: quoteId }, include: QUOTE_PDF_INCLUDE });
    const allowed = quote && (quote.guidedRequest.clientId === userId || quote.professionalProfile.userId === userId);
    if (!quote || !allowed) throw new NotFoundException("Preventivo non trovato.");
    return {
      model: quotePdfModel(quote),
      fileName: `preventivo-${quote.professionalProfile.businessName}-${quote.estimatedStartDate.toISOString().slice(0, 10)}`,
    };
  }

  /**
   * Avviso di trattenuta per il professionista (commercialista, 25/11/2026,
   * docs/changelog/2026-11-26-avviso-trattenuta.md): a ogni trattenuta un
   * documento da scaricare, oltre alla fattura del mese che resta quella
   * valida per il fisco. Pagamenti online del lavoro e nostre trattenute,
   * con la fattura in cui finiscono.
   */
  async feeNoticeForProfessional(userId: string, bookingId: string): Promise<{ model: PdfDocumentModel; fileName: string }> {
    const view = await this.jobDocuments.forUser(userId, bookingId);
    if (view.audience !== "PROFESSIONAL") throw new NotFoundException("Lavoro non trovato.");
    const fees = view.movements.filter((m) => m.fee);
    if (fees.length === 0) throw new NotFoundException("Su questo lavoro non ci sono trattenute.");
    const booking = await this.prisma.booking.findUniqueOrThrow({
      where: { id: bookingId },
      select: { scheduledAt: true, professionalProfile: { select: { businessName: true } }, quote: { select: { guidedRequest: { select: { category: { select: { label: true } } } } } } },
    });
    const job = [booking.quote?.guidedRequest.category.label, `appuntamento del ${accountingDateLabel(booking.scheduledAt.toISOString())}`].filter(Boolean).join(", ");
    const online = view.movements.filter((m) => !m.fee && /online/i.test(m.label));
    const totalFees = -fees.reduce((sum, m) => sum + m.amountEurCents, 0);
    const blocks: PdfBlock[] = [
      { type: "highlight", label: "Trattenute su questo lavoro", value: formatEurCents(totalFees), detail: `${ONLINE_APP_FEE_PERCENT}% + IVA dei pagamenti online, IVA compresa`, badge: null },
      { type: "heading", text: "Pagamenti online del cliente" },
      online.length > 0
        ? { type: "rows", rows: online.map((m) => ({ label: m.label, detail: accountingDateLabel(m.date), value: formatEurCents(m.amountEurCents) })) }
        : { type: "text", lines: ["Nessun pagamento online."] },
      { type: "heading", text: "Nostre trattenute" },
      {
        type: "rows",
        rows: fees.map((m) => ({
          label: m.label,
          detail: [accountingDateLabel(m.date), m.invoice ? `Fattura ${m.invoice.number}` : m.note].filter(Boolean).join(" · "),
          value: m.amountEurCents < 0 ? formatEurCents(-m.amountEurCents) : `−${formatEurCents(m.amountEurCents)}`,
        })),
      },
      { type: "totals", rows: [], total: { label: "Totale trattenute", value: formatEurCents(totalFees) } },
      {
        type: "text",
        muted: true,
        lines: [`Avviso di ${EMAIL_BRAND.name}: non è una fattura. Le trattenute del mese sono nella nostra fattura elettronica, che arriva nel tuo cassetto fiscale ed è quella da dare al commercialista.`],
      },
    ];
    return {
      model: {
        title: "Avviso di trattenuta",
        subtitle: `${booking.professionalProfile.businessName}. ${job.charAt(0).toUpperCase()}${job.slice(1)}.`,
        blocks,
        // Lo stesso codice accanto a queste trattenute nella fattura del mese e nell'estratto.
        footer: `Lavoro ${jobCode(bookingId)} · ${formatEurCents(totalFees)} di trattenute`,
      },
      fileName: `avviso-trattenuta-${booking.scheduledAt.toISOString().slice(0, 10)}`,
    };
  }

  /**
   * Riepilogo dei pagamenti di un lavoro per il cliente (05/11/2026): nella
   * finestra "Documenti" i pagamenti si vedevano ma non si scaricavano. Non è
   * una fattura né una ricevuta: quella la fa il professionista.
   */
  async paymentsForClient(userId: string, bookingId: string): Promise<{ model: PdfDocumentModel; fileName: string }> {
    const view = await this.jobDocuments.forUser(userId, bookingId);
    if (view.audience !== "CLIENT") throw new NotFoundException("Lavoro non trovato.");
    const booking = await this.prisma.booking.findUniqueOrThrow({
      where: { id: bookingId },
      select: { scheduledAt: true, professionalProfile: { select: { businessName: true } }, quote: { select: { guidedRequest: { select: { category: { select: { label: true } } } } } } },
    });
    const businessName = booking.professionalProfile.businessName;
    // Quale lavoro: mestiere e giorno dell'appuntamento, da ritrovare tra più lavori con lo stesso professionista.
    const job = [booking.quote?.guidedRequest.category.label, `appuntamento del ${accountingDateLabel(booking.scheduledAt.toISOString())}`].filter(Boolean).join(", ");
    // Per il cliente i pagamenti sono in negativo e i rimborsi in positivo.
    const paid = -view.movements.reduce((sum, m) => sum + m.amountEurCents, 0);
    const model: PdfDocumentModel = {
      title: "Riepilogo dei pagamenti",
      footer: `Lavoro ${jobCode(bookingId)}`,
      subtitle: `${businessName}. ${job.charAt(0).toUpperCase()}${job.slice(1)}.`,
      blocks: [
        view.movements.length > 0
          ? {
              type: "rows",
              // Un rimborso col segno meno: toglie dal "Totale pagato" e si vede subito.
              rows: view.movements.map((m) => ({ label: m.label, detail: accountingDateLabel(m.date), value: m.amountEurCents > 0 ? `−${formatEurCents(m.amountEurCents)}` : formatEurCents(-m.amountEurCents) })),
            }
          : { type: "text", lines: ["Ancora nessun pagamento su questo lavoro."] },
        { type: "totals", rows: [], total: { label: "Totale pagato", value: formatEurCents(paid) } },
        {
          type: "text",
          muted: true,
          lines: [`Riepilogo di ${EMAIL_BRAND.name}: non è una fattura né una ricevuta. La fattura o la ricevuta del lavoro la fa il professionista.`],
        },
      ],
    };
    return { model, fileName: `pagamenti-${businessName}` };
  }
}
