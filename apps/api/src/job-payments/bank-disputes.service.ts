import { BadRequestException, ForbiddenException, Inject, Injectable, Logger, NotFoundException } from "@nestjs/common";
import Stripe from "stripe";
import type { Prisma, PrismaClient } from "@professionisti/database";
import {
  BANK_DISPUTE_OPEN_STATUSES,
  BANK_DISPUTE_REVIEW_STATUSES,
  adminPersonName,
  formatEur,
  type AdminBankDispute,
  type AdminBankDisputeArchiveRow,
  type BankDisputeEvidenceInput,
  type BankDisputeEvidenceRecord,
  type BankDisputePart,
  type BankDisputeProNoteInput,
  type ProfessionalBankDispute,
} from "@professionisti/shared";
import { PRISMA } from "../prisma/prisma.module";
import { fetchCloudinaryPhoto } from "../common/cloudinary-photo";
import { bookingSearchWhere, searchEurCents } from "../admin/admin-search";
import { AuditLogService } from "../audit-log/audit-log.service";
import { renderDocumentPdf, type PdfBlock, type PdfDocumentModel } from "../accounting/document-pdf";

/** Contestazioni chiuse da Stripe. */
const CLOSED = ["won", "lost", "warning_closed", "prevented"];

/** Messaggi nel PDF: gli ultimi, abbastanza per la banca senza farne un libro. */
const MAX_MESSAGES = 80;
/** Foto nel PDF: quelle del lavoro terminato e del professionista, con un tetto. */
const MAX_PHOTOS = 20;

/** Passaggi della contestazione nel registro azioni, per la cronologia dell'archivio. */
const DISPUTE_AUDIT_FIELDS = ["stripeDisputeStatus", "stripeDisputeEvidence", "disputeProNote", "disputeRecoveredEurCents"] as const;

const JOB_INCLUDE = {
  booking: {
    include: {
      client: { select: { name: true, surname: true, email: true } },
      professionalProfile: { select: { businessName: true, city: true, userId: true, user: { select: { name: true, surname: true } } } },
      finalItems: { orderBy: { position: "asc" } },
      // "Aggiungi al lavoro": le voci accettate dal cliente sono una prova (docs/changelog/2026-12-10-lavori-aggiungi-al-lavoro-migliorie.md).
      extraItems: { where: { status: "ACCEPTED" }, orderBy: { answeredAt: "asc" }, select: { name: true, priceEurCents: true, proposedAt: true, answeredAt: true } },
      // Diario del giorno (docs/changelog/2026-12-10-lavori-diario-del-giorno.md).
      dayLogs: { orderBy: { date: "asc" }, select: { date: true, note: true, photoUrls: true } },
      issue: { select: { type: true, status: true, createdAt: true } },
      quote: { include: { items: { orderBy: { position: "asc" } }, guidedRequest: { select: { id: true, description: true, createdAt: true, category: { select: { label: true } } } } } },
    },
  },
} as const;

type Job = Prisma.JobPaymentGetPayload<{ include: typeof JOB_INCLUDE }>;

const day = (date: Date) => date.toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Rome" });
const dayTime = (date: Date) => date.toLocaleString("it-IT", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" });
const businessName = (job: Job) => job.booking.professionalProfile.businessName ?? "Professionista";
// Solo per la pagina dell'admin (misura "dopo" del riordino): le prove per la banca usano `businessName`.
const professionalName = (job: Job) => adminPersonName({ businessName: businessName(job), name: job.booking.professionalProfile.user?.name, surname: job.booking.professionalProfile.user?.surname });
const clientName = (job: Job) => [job.booking.client.name, job.booking.client.surname].filter(Boolean).join(" ") || job.booking.client.email || "Cliente";
/**
 * Solo con le chiavi di prova: Stripe chiude la contestazione come vinta o
 * persa quando la spiegazione è esattamente `winning_evidence` o
 * `losing_evidence`; il modulo vuole almeno 20 caratteri, quindi se la
 * parola c'è si manda solo quella (docs/changelog/2026-10-28-stripe-prova.md).
 * Con le chiavi vere il testo arriva a Stripe esattamente come l'ha scritto l'admin.
 */
export function stripeTestKeyword(explanation: string, key = process.env.STRIPE_SECRET_KEY ?? ""): string | null {
  if (!/^(sk|rk)_test_/.test(key)) return null;
  // Anche scritta da telefono: maiuscole, spazio o trattino al posto del trattino basso.
  const word = explanation.match(/\b(winning|losing)[ _-]?evidence\b/i)?.[1];
  return word ? `${word.toLowerCase()}_evidence` : null;
}
/** Prove salvate dal sito (null per quelle di prima dell'archivio). */
function savedEvidence(job: { disputeEvidence: Prisma.JsonValue | null }): BankDisputeEvidenceRecord | null {
  const value = job.disputeEvidence;
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  return typeof record.explanation === "string" && typeof record.productDescription === "string" ? (record as unknown as BankDisputeEvidenceRecord) : null;
}

/** Le prove salvate senza mandarle tornano nel modulo, non quelle scritte dal sito. */
function draftFromSaved(saved: BankDisputeEvidenceRecord | null): AdminBankDispute["draft"] | null {
  if (!saved) return null;
  const draft = { ...saved };
  delete draft.stripeText;
  return draft;
}
const range = (min: number | null, max: number | null) => (min !== null && max !== null && min !== max ? `${formatEur(min)} - ${formatEur(max)}` : formatEur(max ?? min ?? 0));

/**
 * Contestazioni in banca dei pagamenti online dei lavori (richiesta di Luca
 * del 28/10/2026, docs/changelog/2026-10-28-stripe-prova.md): Admin →
 * Pagamenti le elenca, propone le prove già scritte e le manda alla banca
 * tramite Stripe, con un PDF del lavoro allegato.
 */
@Injectable()
export class BankDisputesService {
  private readonly logger = new Logger(BankDisputesService.name);
  private readonly stripe: Stripe | null;

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly auditLogService: AuditLogService,
  ) {
    this.stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;
  }

  /** Contestazioni aperte o in mano alla banca, la scadenza più vicina prima. */
  async listOpen(): Promise<AdminBankDispute[]> {
    const jobs = await this.prisma.jobPayment.findMany({
      where: { stripeDisputeId: { not: null }, stripeDisputeStatus: { in: [...BANK_DISPUTE_OPEN_STATUSES, ...BANK_DISPUTE_REVIEW_STATUSES] } },
      include: JOB_INCLUDE,
      orderBy: { stripeDisputedAt: "asc" },
    });
    const rows = await Promise.all(jobs.map((job) => this.row(job)));
    return rows.sort((a, b) => (a.dueBy ?? "9999").localeCompare(b.dueBy ?? "9999"));
  }

  /**
   * Manda le prove (o le salva soltanto) sulla contestazione: PDF del lavoro
   * caricato su Stripe come documentazione del servizio, poi i campi. Dopo
   * l'invio alla banca non si possono più cambiare.
   */
  async saveEvidence(adminUserId: string, jobPaymentId: string, input: BankDisputeEvidenceInput): Promise<AdminBankDispute> {
    const stripe = this.stripe;
    if (!stripe) throw new BadRequestException("Stripe non è configurato su questo ambiente.");
    const job = await this.prisma.jobPayment.findUnique({ where: { id: jobPaymentId }, include: JOB_INCLUDE });
    if (!job?.stripeDisputeId) throw new NotFoundException("Contestazione non trovata.");
    const options = this.requestOptions(job);
    const current = await stripe.disputes.retrieve(job.stripeDisputeId, {}, options);
    if (!(BANK_DISPUTE_OPEN_STATUSES as readonly string[]).includes(current.status)) {
      throw new BadRequestException("Le prove di questa contestazione sono già state mandate alla banca.");
    }

    const pdf = await renderDocumentPdf(await this.documentationWithMessages(job));
    const file = await stripe.files.create(
      { purpose: "dispute_evidence", file: { data: pdf, name: `lavoro-${job.bookingId.slice(0, 8)}.pdf`, type: "application/pdf" } },
      options,
    );
    const stripeText = stripeTestKeyword(input.explanation) ?? input.explanation;
    const params: Stripe.DisputeUpdateParams = {
      evidence: {
        product_description: input.productDescription,
        customer_name: input.customerName || undefined,
        customer_email_address: input.customerEmail || undefined,
        service_date: input.serviceDate || undefined,
        uncategorized_text: stripeText,
        service_documentation: file.id,
      },
      submit: input.submit,
    };
    const updated = await stripe.disputes.update(job.stripeDisputeId, params, options);
    // Acconto e saldo contestati insieme (collaudo F-21): le stesse prove
    // vanno anche all'altra contestazione ancora aperta dello stesso lavoro.
    const statuses: Record<string, string> = { ...disputeStatusMap(job.disputeStatuses), [job.stripeDisputeId]: updated.status };
    for (const [id, status] of Object.entries(statuses)) {
      if (id === job.stripeDisputeId || !(BANK_DISPUTE_OPEN_STATUSES as readonly string[]).includes(status)) continue;
      const other = await stripe.disputes.update(id, params, options);
      statuses[id] = other.status;
    }
    // Archivio: le prove come le ha scritte l'admin, anche solo salvate, e
    // chi e quando le ha mandate alla banca.
    const { submit, ...fields } = input;
    const evidence: BankDisputeEvidenceRecord = { ...fields, ...(stripeText !== input.explanation ? { stripeText } : {}) };
    await this.prisma.jobPayment.update({
      where: { id: job.id },
      data: {
        stripeDisputeStatus: updated.status,
        disputeStatuses: statuses,
        disputeEvidence: evidence as Prisma.InputJsonValue,
        disputeEvidenceFileId: file.id,
        ...(submit ? { disputeEvidenceSentAt: new Date(), disputeEvidenceSentById: adminUserId } : {}),
      },
    });
    await this.auditLogService.record({
      entityType: "JobPayment",
      entityId: job.id,
      fieldName: "stripeDisputeEvidence",
      newValue: { disputeId: job.stripeDisputeId, submitted: input.submit, status: updated.status },
      changedByUserId: adminUserId,
      reason: input.submit ? "Prove della contestazione mandate alla banca." : "Prove della contestazione salvate su Stripe.",
    });
    return this.row({ ...job, disputeEvidence: evidence as Prisma.JsonValue }, updated);
  }

  /** PDF del lavoro per la banca, lo stesso che si allega alle prove. */
  async documentationPdf(jobPaymentId: string): Promise<Buffer> {
    const job = await this.prisma.jobPayment.findUnique({ where: { id: jobPaymentId }, include: JOB_INCLUDE });
    if (!job?.stripeDisputeId) throw new NotFoundException("Contestazione non trovata.");
    return renderDocumentPdf(await this.documentationWithMessages(job));
  }

  /** Addebito diretto: la contestazione sta sul conto del professionista. */
  private requestOptions(job: Job): Stripe.RequestOptions {
    return job.stripeDirectCharge && job.stripeDestinationAccountId ? { stripeAccount: job.stripeDestinationAccountId } : {};
  }

  private async row(job: Job, known?: Stripe.Dispute): Promise<AdminBankDispute> {
    let dispute = known ?? null;
    if (!dispute && this.stripe) {
      dispute = await this.stripe.disputes.retrieve(job.stripeDisputeId!, {}, this.requestOptions(job)).catch((err: Error) => {
        this.logger.warn(`Contestazione ${job.stripeDisputeId} non riletta da Stripe: ${err.message}`);
        return null;
      });
    }
    // Le altre contestazioni dello stesso lavoro (acconto e saldo), una riga ciascuna.
    const statuses = disputeStatusMap(job.disputeStatuses);
    const others = Object.keys(statuses).filter((id) => id !== job.stripeDisputeId);
    const otherDisputes = this.stripe
      ? await Promise.all(others.map((id) => this.stripe!.disputes.retrieve(id, {}, this.requestOptions(job)).catch(() => null)))
      : others.map(() => null);
    const parts = [
      this.part(job, job.stripeDisputeId!, dispute, job.stripeDisputeStatus),
      ...others.map((id, i) => this.part(job, id, otherDisputes[i] ?? null, statuses[id] ?? null)),
    ];
    const status = dispute?.status ?? job.stripeDisputeStatus ?? "needs_response";
    const dueBy = dispute?.evidence_details?.due_by;
    const submitted = !(BANK_DISPUTE_OPEN_STATUSES as readonly string[]).includes(status);
    // Contestazioni arrivate prima che si salvasse la scadenza: serve all'avviso dei 3 giorni.
    if (dueBy && !job.stripeDisputeDueBy) {
      await this.prisma.jobPayment.update({ where: { id: job.id }, data: { stripeDisputeDueBy: new Date(dueBy * 1000) } }).catch(() => undefined);
    }
    return {
      jobPaymentId: job.id,
      bookingId: job.bookingId,
      disputeId: job.stripeDisputeId!,
      businessName: businessName(job),
      professionalName: professionalName(job),
      clientName: clientName(job),
      // Con più contestazioni la somma di quelle ancora aperte o in mano alla banca.
      amountEurCents:
        parts.length > 1
          ? parts.filter((p) => !CLOSED.includes(p.status)).reduce((sum, p) => sum + (p.amountEurCents ?? 0), 0) || (dispute?.amount ?? job.paidEurCents)
          : (dispute?.amount ?? job.paidEurCents),
      // Se Stripe non risponde, scadenza e motivo salvati all'arrivo (misura "dopo" del riordino): mai una scheda senza scadenza.
      reason: dispute?.reason ?? job.stripeDisputeReason ?? null,
      status,
      dueBy: dueBy ? new Date(dueBy * 1000).toISOString() : (job.stripeDisputeDueBy?.toISOString() ?? null),
      submitted,
      sentExplanation: submitted ? (savedEvidence(job)?.explanation ?? dispute?.evidence?.uncategorized_text ?? null) : null,
      professionalNote: job.disputeProNote && job.disputeProNoteAt ? { text: job.disputeProNote, photoUrls: job.disputeProPhotoUrls, at: job.disputeProNoteAt.toISOString() } : null,
      draft: draftFromSaved(savedEvidence(job)) ?? this.draft(job, dispute?.reason ?? job.stripeDisputeReason ?? null),
      parts,
    };
  }

  /** Una contestazione del lavoro: quale pagamento, stato, cifra e scadenza. */
  private part(job: Job, disputeId: string, dispute: Stripe.Dispute | null, savedStatus: string | null): BankDisputePart {
    const intent = typeof dispute?.payment_intent === "string" ? dispute.payment_intent : (dispute?.payment_intent?.id ?? null);
    const due = dispute?.evidence_details?.due_by;
    return {
      disputeId,
      payment: intent && intent === job.stripePaymentIntentId ? "DEPOSIT" : intent && intent === job.balancePaymentIntentId ? "BALANCE" : savedDetail(job.disputeDetails, disputeId).payment,
      status: dispute?.status ?? savedStatus ?? "needs_response",
      amountEurCents: dispute?.amount ?? savedDetail(job.disputeDetails, disputeId).amountEurCents,
      feeEurCents: dispute ? disputeFee(dispute) : savedFee(job.disputeFees, disputeId),
      dueBy: due ? new Date(due * 1000).toISOString() : null,
    };
  }

  /**
   * Tutte le contestazioni in banca, aperte e chiuse, la più recente prima:
   * cerca per cliente, professionista, email, codice della contestazione o
   * del lavoro, e cifra in euro. Solo dal nostro database, senza chiedere a
   * Stripe una per una.
   */
  async archive(query = ""): Promise<AdminBankDisputeArchiveRow[]> {
    const q = query.trim().slice(0, 100);
    const where: Prisma.JobPaymentWhereInput = { stripeDisputeId: { not: null } };
    const booking = bookingSearchWhere(q);
    if (booking) {
      const cents = searchEurCents(q);
      const text = { contains: q, mode: "insensitive" as const };
      where.OR = [{ stripeDisputeId: text }, { booking }, ...(cents ? [{ paidEurCents: cents }] : [])];
    }
    const jobs = await this.prisma.jobPayment.findMany({ where, include: JOB_INCLUDE, orderBy: { stripeDisputedAt: "desc" }, take: 100 });
    // Cronologia: ogni passaggio registrato (apertura, prove, spiegazione del
    // professionista, soldi ripresi o restituiti, chiusura).
    const logs = jobs.length
      ? await this.prisma.auditLog.findMany({
          where: { entityType: "JobPayment", entityId: { in: jobs.map((j) => j.id) }, fieldName: { in: [...DISPUTE_AUDIT_FIELDS] } },
          orderBy: { createdAt: "asc" },
          select: { entityId: true, reason: true, changedByUserId: true, createdAt: true },
        })
      : [];
    const userIds = [...new Set([...jobs.map((j) => j.disputeEvidenceSentById), ...logs.map((l) => l.changedByUserId)].filter((id): id is string => !!id))];
    const users = userIds.length ? await this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, email: true } }) : [];
    const userEmail = new Map(users.map((u) => [u.id, u.email ?? "utente senza email"]));
    return jobs.map((job) => ({
      jobPaymentId: job.id,
      bookingId: job.bookingId,
      disputeId: job.stripeDisputeId!,
      businessName: businessName(job),
      professionalName: professionalName(job),
      clientName: clientName(job),
      clientEmail: job.booking.client.email ?? null,
      amountEurCents: job.paidEurCents,
      reason: job.stripeDisputeReason,
      status: job.stripeDisputeStatus ?? "needs_response",
      openedAt: job.stripeDisputedAt?.toISOString() ?? null,
      dueBy: job.stripeDisputeDueBy?.toISOString() ?? null,
      closedAt: job.stripeDisputeClosedAt?.toISOString() ?? null,
      refundedEurCents: job.refundedEurCents,
      professionalNote: job.disputeProNote && job.disputeProNoteAt ? { text: job.disputeProNote, photoUrls: job.disputeProPhotoUrls, at: job.disputeProNoteAt.toISOString() } : null,
      evidence: savedEvidence(job),
      evidenceSentAt: job.disputeEvidenceSentAt?.toISOString() ?? null,
      evidenceSentBy: job.disputeEvidenceSentById ? (userEmail.get(job.disputeEvidenceSentById) ?? "admin non più presente") : null,
      hasSentPdf: !!job.disputeEvidenceFileId,
      history: logs
        .filter((l) => l.entityId === job.id && l.reason)
        .map((l) => ({ at: l.createdAt.toISOString(), text: l.reason!, by: l.changedByUserId ? (userEmail.get(l.changedByUserId) ?? "utente non più presente") : null })),
      parts: Object.entries({ [job.stripeDisputeId!]: job.stripeDisputeStatus ?? "needs_response", ...disputeStatusMap(job.disputeStatuses) }).map(([disputeId, status]) => ({
        disputeId,
        ...savedDetail(job.disputeDetails, disputeId),
        feeEurCents: savedFee(job.disputeFees, disputeId),
        status,
        dueBy: null,
      })),
    }));
  }

  /** Il PDF esatto caricato su Stripe con le prove, non uno rifatto oggi. */
  async sentPdf(jobPaymentId: string): Promise<Buffer> {
    const job = await this.prisma.jobPayment.findUnique({ where: { id: jobPaymentId }, include: JOB_INCLUDE });
    if (!job?.disputeEvidenceFileId) throw new NotFoundException("Nessun PDF mandato per questa contestazione.");
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key) throw new BadRequestException("Stripe non è configurato su questo ambiente.");
    const account = this.requestOptions(job)?.stripeAccount;
    const res = await fetch(`https://files.stripe.com/v1/files/${encodeURIComponent(job.disputeEvidenceFileId)}/contents`, {
      headers: { Authorization: `Bearer ${key}`, ...(account ? { "Stripe-Account": account } : {}) },
      signal: AbortSignal.timeout(15_000),
    }).catch(() => null);
    if (!res?.ok) throw new BadRequestException("Stripe non ha restituito il PDF, riprova tra poco.");
    return Buffer.from(await res.arrayBuffer());
  }

  /** Campi già scritti dal sito: l'admin li rilegge e li corregge se serve. */
  draft(job: Job, reason: string | null): AdminBankDispute["draft"] {
    const b = job.booking;
    const category = b.quote?.guidedRequest.category.label ?? "Lavoro";
    const items = (b.finalItems.length ? b.finalItems.map((i) => i.name) : (b.quote?.items ?? []).map((i) => i.name)).join(", ");
    const where = b.serviceMode === "ONLINE" ? "online" : `a domicilio${b.city ? ` a ${b.city}` : ""}`;
    const lines: string[] = [
      `Il cliente ${clientName(job)} ha chiesto un preventivo a ${businessName(job)} (${category}) tramite il nostro sito${b.quote ? ` il ${day(b.quote.guidedRequest.createdAt)}` : ""}.`,
      `Ha accettato il preventivo e pagato online il ${day(job.depositPaidAt ?? b.createdAt)}, con la sua carta e la sua conferma su una pagina di pagamento Stripe.`,
      `Appuntamento ${where} il ${day(b.scheduledAt)}.`,
    ];
    if (b.professionalCompletedAt) {
      lines.push(`Il professionista ha segnato il lavoro come terminato il ${day(b.professionalCompletedAt)}${b.finalAmountEurCents !== null ? `, per ${formatEur(b.finalAmountEurCents)}` : ""}.`);
    }
    const accepted = b.extraItems ?? [];
    if (accepted.length > 0) {
      const list = accepted.map((item) => `"${item.name}" per ${formatEur(item.priceEurCents)}${item.answeredAt ? ` (il ${day(item.answeredAt)})` : ""}`).join(", ");
      lines.push(`Durante il lavoro il cliente ha accettato sul sito, con un suo tocco, ${accepted.length === 1 ? "una voce in più" : `${accepted.length} voci in più`}: ${list}.`);
    }
    if (b.clientConfirmedCompletedAt) lines.push(`Il cliente ha confermato sul sito che il lavoro era terminato il ${day(b.clientConfirmedCompletedAt)}.`);
    else if (b.completionAutoClosedAt) lines.push(`Il cliente non ha segnalato problemi nei giorni previsti e il lavoro si è chiuso il ${day(b.completionAutoClosedAt)}.`);
    lines.push(b.issue ? `Il cliente ha aperto una segnalazione sul sito il ${day(b.issue.createdAt)} (stato: ${b.issue.status}).` : "Il cliente non ha mai segnalato problemi sul sito, dove poteva farlo in ogni momento.");
    if (reason === "fraudulent" || reason === "unrecognized") {
      lines.push("Il pagamento è stato fatto dall'account del cliente sul nostro sito, lo stesso da cui ha scritto al professionista: in allegato i messaggi.");
    }
    if (job.refundedEurCents > 0) lines.push(`Gli è già stato rimborsato ${formatEur(job.refundedEurCents)}.`);
    if (job.disputeProNote) lines.push(`Il professionista spiega: "${job.disputeProNote}"`);
    const photos = b.professionalCompletionPhotoUrls.length + b.clientCompletionPhotoUrls.length + job.disputeProPhotoUrls.length;
    lines.push(`In allegato il riepilogo del lavoro: preventivo, pagamenti, chiusura${photos ? ", foto del lavoro" : ""} e messaggi tra cliente e professionista.`);
    return {
      productDescription: `${category} ${where}: ${items || "lavoro su preventivo"}.`,
      customerName: clientName(job),
      customerEmail: b.client.email ?? undefined,
      serviceDate: b.scheduledAt.toISOString().slice(0, 10),
      explanation: lines.join("\n"),
    };
  }

  documentation(job: Job): PdfDocumentModel {
    const b = job.booking;
    const blocks: PdfBlock[] = [
      {
        type: "parties",
        parties: [
          { label: "Professionista", name: businessName(job), lines: b.professionalProfile.city ? [b.professionalProfile.city] : [] },
          { label: "Cliente", name: clientName(job), lines: b.client.email ? [b.client.email] : [] },
        ],
      },
      { type: "heading", text: "Date" },
      {
        type: "rows",
        rows: [
          ...(b.quote ? [{ label: "Richiesta del cliente", value: dayTime(b.quote.guidedRequest.createdAt) }] : []),
          { label: "Preventivo accettato e acconto pagato", value: dayTime(job.depositPaidAt ?? b.createdAt) },
          { label: "Appuntamento", value: dayTime(b.scheduledAt) },
          ...(b.professionalCompletedAt ? [{ label: "Lavoro terminato (professionista)", value: dayTime(b.professionalCompletedAt) }] : []),
          ...(b.clientConfirmedCompletedAt ? [{ label: "Lavoro terminato confermato dal cliente", value: dayTime(b.clientConfirmedCompletedAt) }] : []),
          ...(b.completionAutoClosedAt ? [{ label: "Chiuso senza segnalazioni del cliente", value: dayTime(b.completionAutoClosedAt) }] : []),
        ],
      },
    ];
    if (b.quote) {
      blocks.push(
        { type: "heading", text: "Richiesta del cliente" },
        { type: "text", lines: [b.quote.guidedRequest.description] },
        { type: "heading", text: "Preventivo accettato" },
        { type: "table", columns: [{ label: "Voce", width: 3 }, { label: "Prezzo", width: 1, align: "right" }], rows: b.quote.items.map((i) => ({ cells: [i.name, range(i.priceMinEurCents, i.priceMaxEurCents)] })) },
      );
      if (b.quote.notes) blocks.push({ type: "text", lines: [b.quote.notes], muted: true });
    }
    blocks.push({
      type: "heading",
      text: "Pagamenti online",
    });
    blocks.push({
      type: "rows",
      rows: [
        ...(job.depositPaidAt ? [{ label: "Acconto", detail: dayTime(job.depositPaidAt), value: formatEur(job.depositEurCents ?? 0) }] : []),
        ...(job.balancePaidAt ? [{ label: "Saldo", detail: dayTime(job.balancePaidAt), value: formatEur(job.paidEurCents - (job.depositEurCents ?? 0)) }] : []),
        ...(job.refundedEurCents > 0 ? [{ label: "Già rimborsato", value: `- ${formatEur(job.refundedEurCents)}` }] : []),
      ],
    });
    if (b.finalItems.length) {
      blocks.push(
        { type: "heading", text: "Lavoro terminato" },
        { type: "table", columns: [{ label: "Voce", width: 3 }, { label: "Importo", width: 1, align: "right" }], rows: b.finalItems.map((i) => ({ cells: [i.name, formatEur(i.priceEurCents)] })) },
      );
      if (b.professionalCompletionNote) blocks.push({ type: "text", lines: [b.professionalCompletionNote], muted: true });
    }
    if ((b.extraItems ?? []).length > 0) {
      blocks.push(
        { type: "heading", text: "Voci aggiunte durante il lavoro, accettate dal cliente" },
        {
          type: "table",
          columns: [{ label: "Voce", width: 3 }, { label: "Accettata il", width: 2 }, { label: "Importo", width: 1, align: "right" }],
          rows: b.extraItems.map((item) => ({ cells: [item.name, item.answeredAt ? dayTime(item.answeredAt) : "", formatEur(item.priceEurCents)], details: [`Proposta il ${dayTime(item.proposedAt)}`, null, null] })),
        },
      );
    }
    const logs = (b.dayLogs ?? []).filter((log) => log.note || log.photoUrls.length > 0);
    if (logs.length > 0) {
      blocks.push(
        { type: "heading", text: "Diario del lavoro, giorno per giorno" },
        {
          type: "table",
          columns: [{ label: "Giorno", width: 2 }, { label: "Fatto quel giorno", width: 4 }],
          rows: logs.map((log) => ({ cells: [day(new Date(`${log.date}T12:00:00.000Z`)), log.note ?? (log.photoUrls.length === 1 ? "1 foto" : `${log.photoUrls.length} foto`)] })),
        },
      );
    }
    if (b.clientCompletionNote) blocks.push({ type: "heading", text: "Nota del cliente alla conferma" }, { type: "text", lines: [b.clientCompletionNote] });
    if (job.disputeProNote) blocks.push({ type: "heading", text: "Spiegazione del professionista" }, { type: "text", lines: [job.disputeProNote] });
    return { title: "Riepilogo del lavoro", subtitle: `Contestazione ${job.stripeDisputeId} · ${formatEur(job.paidEurCents)} pagati online`, blocks };
  }

  /** Foto del lavoro e messaggi tra cliente e professionista, in fondo al PDF. */
  async documentationWithMessages(job: Job): Promise<PdfDocumentModel> {
    const model = await this.withPhotos(job, this.documentation(job));
    const guidedRequestId = job.booking.quote?.guidedRequest.id;
    if (!guidedRequestId) return model;
    const events = await this.prisma.conversationEvent.findMany({
      where: { guidedRequestId, professionalProfileId: job.booking.professionalProfileId, automatic: false, actor: { in: ["CLIENT", "PROFESSIONAL"] } },
      orderBy: { createdAt: "desc" },
      take: MAX_MESSAGES,
      select: { actor: true, message: true, mediaUrls: true, createdAt: true },
    });
    if (!events.length) return model;
    const who = (actor: string) => (actor === "CLIENT" ? clientName(job) : businessName(job));
    const lines = events
      .reverse()
      .map((e) => `${dayTime(e.createdAt)} · ${who(e.actor)}: ${e.message || ""}${e.mediaUrls.length ? ` (${e.mediaUrls.length} foto)` : ""}`);
    return { ...model, blocks: [...model.blocks, { type: "heading", text: "Messaggi tra cliente e professionista" }, { type: "text", lines }] };
  }

  /**
   * Foto nel PDF: lavoro terminato (professionista e cliente) e quelle
   * aggiunte dal professionista alla contestazione. Solo dal nostro cloud
   * Cloudinary, mai da un indirizzo qualsiasi; una foto che non arriva resta
   * come link.
   */
  private async withPhotos(job: Job, model: PdfDocumentModel): Promise<PdfDocumentModel> {
    const b = job.booking;
    const sources = [
      ...b.professionalCompletionPhotoUrls.map((url) => ({ url, caption: `Lavoro terminato, foto del professionista${b.professionalCompletedAt ? ` (${day(b.professionalCompletedAt)})` : ""}` })),
      ...b.clientCompletionPhotoUrls.map((url) => ({ url, caption: `Foto del cliente alla conferma${b.clientConfirmedCompletedAt ? ` (${day(b.clientConfirmedCompletedAt)})` : ""}` })),
      ...job.disputeProPhotoUrls.map((url) => ({ url, caption: "Foto aggiunta dal professionista" })),
      // Diario del giorno, dopo le foto di fine lavoro (docs/changelog/2026-12-10-lavori-diario-del-giorno.md).
      ...(b.dayLogs ?? []).flatMap((log) => log.photoUrls.map((url) => ({ url, caption: `Diario del lavoro (${day(new Date(`${log.date}T12:00:00.000Z`))})` }))),
    ].slice(0, MAX_PHOTOS);
    if (!sources.length) return model;
    const fetched = await Promise.all(sources.map(async (source) => ({ ...source, data: await this.fetchPhoto(source.url) })));
    const images = fetched.filter((f): f is typeof f & { data: Buffer } => !!f.data).map((f) => ({ data: f.data, caption: f.caption }));
    const missing = fetched.filter((f) => !f.data).map((f) => `${f.caption}: ${f.url}`);
    const blocks: PdfBlock[] = [{ type: "heading", text: "Foto del lavoro" }];
    if (images.length) blocks.push({ type: "images", images });
    if (missing.length) blocks.push({ type: "text", lines: missing, muted: true });
    return { ...model, blocks: [...model.blocks, ...blocks] };
  }

  /** Una foto di Cloudinary in JPEG ridotto (i video come fotogramma), null se non arriva. */
  fetchPhoto(url: string): Promise<Buffer | null> {
    return fetchCloudinaryPhoto(url, (message) => this.logger.warn(`Foto della contestazione non scaricata (${url}): ${message}`));
  }

  /**
   * Spiegazione e foto del professionista, dalla scheda del lavoro: si
   * possono cambiare finché le prove non partono, poi le rilegge l'admin.
   */
  async saveProfessionalNote(userId: string, bookingId: string, input: BankDisputeProNoteInput): Promise<ProfessionalBankDispute> {
    const job = await this.prisma.jobPayment.findUnique({ where: { bookingId }, include: JOB_INCLUDE });
    if (!job) throw new NotFoundException("Lavoro non trovato.");
    if (job.booking.professionalProfile.userId !== userId) throw new ForbiddenException("Questo lavoro non è tuo.");
    if (!job.stripeDisputeId) throw new NotFoundException("Su questo lavoro non c'è una contestazione in banca.");
    if (!(BANK_DISPUTE_OPEN_STATUSES as readonly string[]).includes(job.stripeDisputeStatus ?? "")) {
      throw new BadRequestException("Le prove sono già state mandate alla banca: ora decide lei.");
    }
    const now = new Date();
    await this.prisma.jobPayment.update({ where: { id: job.id }, data: { disputeProNote: input.note, disputeProPhotoUrls: input.photoUrls, disputeProNoteAt: now } });
    await this.auditLogService.record({
      entityType: "JobPayment",
      entityId: job.id,
      fieldName: "disputeProNote",
      newValue: { disputeId: job.stripeDisputeId, photos: input.photoUrls.length },
      changedByUserId: userId,
      reason: "Spiegazione del professionista sulla contestazione in banca.",
    });
    return {
      open: true,
      status: job.stripeDisputeStatus ?? "needs_response",
      dueBy: job.stripeDisputeDueBy?.toISOString() ?? null,
      note: input.note,
      photoUrls: input.photoUrls,
      noteAt: now.toISOString(),
    };
  }
}

/** Stato di ogni contestazione del lavoro (`JobPayment.disputeStatuses`). */
/** Commissione di Stripe presa con la contestazione (somma delle commissioni dei suoi movimenti). */
function disputeFee(dispute: Stripe.Dispute): number {
  return Math.max(0, (dispute.balance_transactions ?? []).reduce((sum, bt) => sum + bt.fee, 0));
}

/** Commissione salvata all'arrivo della contestazione (addebito diretto), null se non c'è. */
function savedFee(value: Prisma.JsonValue | undefined, disputeId: string): number | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const cents = (value as Record<string, unknown>)[disputeId];
  return typeof cents === "number" ? cents : null;
}

function disputeStatusMap(value: Prisma.JsonValue | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const [id, status] of Object.entries(value)) if (typeof status === "string") out[id] = status;
  }
  return out;
}

/** Pagamento e cifra di una contestazione, salvati quando è arrivata (`JobPayment.disputeDetails`). */
function savedDetail(value: Prisma.JsonValue | undefined, disputeId: string): Pick<BankDisputePart, "payment" | "amountEurCents"> {
  const all = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const one = all[disputeId];
  const detail = one && typeof one === "object" && !Array.isArray(one) ? (one as Record<string, unknown>) : {};
  const payment = detail.payment === "DEPOSIT" || detail.payment === "BALANCE" ? detail.payment : null;
  return { payment, amountEurCents: typeof detail.amountEurCents === "number" ? detail.amountEurCents : null };
}
