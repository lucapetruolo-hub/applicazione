import { Inject, Injectable, NotFoundException, Optional } from "@nestjs/common";
import type { PrismaClient } from "@professionisti/database";
import {
  accountingMonthLabel,
  courtesyAmountChanged,
  courtesyDocumentLabel,
  courtesyTotalEurCents,
  invoiceNumberLabel,
  type JobDocumentMovement,
  type JobDocumentsView,
} from "@professionisti/shared";
import { PRISMA } from "../prisma/prisma.module";
import { romeMonthOf, romeMonthRange } from "./accounting-dates";
import { InvoicesService } from "./invoices.service";
import { ENTITY_TYPE_HISTORY_SELECT, jobDoneAt, workedAsPrivateAt } from "../professional-fiscal/entity-history";

/**
 * I documenti contabili di un lavoro, dalla voce "Documenti" del menu della
 * richiesta (decisione dell'utente del 27/10/2026, docs/CHANGELOG.md §386).
 * Il professionista vede la sua ricevuta (solo nel lavoro occasionale), i movimenti
 * con le nostre trattenute e gli estratti dei mesi. Il cliente vede i suoi
 * pagamenti e la copia del documento solo dopo che il professionista ha
 * scaricato il PDF, con lo stesso importo; le nostre trattenute no.
 */
@Injectable()
export class JobDocumentsService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Optional() private readonly invoicesService?: InvoicesService,
  ) {}

  /**
   * Sotto una trattenuta senza fattura: la fattura del mese arriva il 1° del
   * mese dopo, se le fatture sono attive; prima dell'apertura del sito no
   * (stesse parole dell'estratto, StatementsService). Luca, 19/11/2026: il
   * professionista cercava la fattura nel lavoro.
   */
  private async feeNote(at: Date, cache: Map<string, boolean>): Promise<string> {
    const month = romeMonthOf(at);
    let active = cache.get(month);
    if (active === undefined) {
      const { end } = romeMonthRange(month);
      active = !!(await this.invoicesService?.activeIssuer(new Date(end.getTime() - 1)));
      cache.set(month, active);
    }
    return active ? `Va nella fattura delle trattenute di ${accountingMonthLabel(month)}, pronta il 1° del mese dopo.` : "Nessuna fattura: prima dell'apertura del sito.";
  }

  async forUser(userId: string, bookingId: string): Promise<JobDocumentsView> {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      select: {
        id: true,
        clientId: true,
        status: true,
        scheduledAt: true,
        professionalCompletedAt: true,
        professionalProfile: { select: { userId: true, fiscalProfile: { select: ENTITY_TYPE_HISTORY_SELECT } } },
        courtesyDocument: { select: { kind: true, receiptNumber: true, pdfDownloadedAt: true, pdfTotalEurCents: true } },
        quote: { select: { invoiceRequest: { select: { id: true } } } },
        jobPayment: {
          select: {
            paymentMethod: true,
            balanceDirect: true,
            grossAmountEurCents: true,
            depositEurCents: true,
            depositPaidAt: true,
            balancePaidAt: true,
            stages: { where: { status: "PAID" }, orderBy: { number: "asc" }, select: { number: true, amountEurCents: true, paidAt: true } },
            paidEurCents: true,
            refundedEurCents: true,
            directReportedAt: true,
            payoutSentEurCents: true,
            payoutPaidAt: true,
            refunds: { where: { status: "PROCESSED" }, select: { amountEurCents: true, processedAt: true, createdAt: true } },
            feeEntries: {
              orderBy: { occurredAt: "asc" },
              select: { kind: true, grossEurCents: true, description: true, occurredAt: true, invoice: { select: { id: true, series: true, year: true, number: true } } },
            },
          },
        },
      },
    });
    const audience = booking?.professionalProfile.userId === userId ? "PROFESSIONAL" : booking?.clientId === userId ? "CLIENT" : null;
    if (!booking || !audience) throw new NotFoundException("Lavoro non trovato.");
    const pro = audience === "PROFESSIONAL";
    const ownInvoice = !workedAsPrivateAt(booking.professionalProfile.fiscalProfile, jobDoneAt(booking));
    const invoiceRequested = !!booking.quote?.invoiceRequest;

    // La ricevuta: al cliente solo se il professionista l'ha scaricata e
    // l'importo è ancora quello. Niente più copie della fattura
    // (docs/changelog/2026-10-30-documenti-snelli.md).
    const jp = booking.jobPayment;
    const doc = booking.courtesyDocument?.kind === "RECEIPT" ? booking.courtesyDocument : null;
    const amountChanged = doc ? courtesyAmountChanged(doc.pdfTotalEurCents, courtesyTotalEurCents(jp)) : false;
    const clientDocument =
      !doc || booking.status !== "COMPLETED" || (!pro && (!doc.pdfDownloadedAt || amountChanged))
        ? null
        : { label: courtesyDocumentLabel(doc), kind: "RECEIPT" as const, amountChanged: pro && amountChanged };

    const movements: JobDocumentMovement[] = [];
    const push = (date: Date | null, label: string, amountEurCents: number, invoice: JobDocumentMovement["invoice"] = null, note: string | null = null, fee = false) => {
      if (date && amountEurCents !== 0) movements.push({ date: date.toISOString(), label, amountEurCents, invoice, ...(note ? { note } : {}), ...(fee ? { fee: true as const } : {}) });
    };
    const feeNotes = new Map<string, boolean>();
    if (jp) {
      // Chi paga è il cliente: per lui i pagamenti escono, per il professionista entrano.
      const sign = pro ? 1 : -1;
      if (jp.paymentMethod === "MANOVIA") {
        const deposit = jp.depositPaidAt ? (jp.depositEurCents ?? 0) : 0;
        push(jp.depositPaidAt, pro ? "Acconto pagato online dal cliente" : "Acconto pagato online", sign * deposit);
        // Tappe pagate (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md), ciascuna nel suo giorno.
        let stagesPaid = 0;
        for (const stage of jp.stages ?? []) {
          stagesPaid += stage.amountEurCents;
          push(stage.paidAt, pro ? `Tappa ${stage.number} pagata online dal cliente` : `Tappa ${stage.number} pagata online`, sign * stage.amountEurCents);
        }
        push(jp.balancePaidAt, pro ? "Saldo pagato online dal cliente" : "Saldo pagato online", sign * (jp.paidEurCents - deposit - stagesPaid));
      } else {
        push(jp.directReportedAt, pro ? "Pagamento diretto del cliente" : "Pagato direttamente al professionista", sign * jp.grossAmountEurCents);
      }
      for (const refund of jp.refunds) push(refund.processedAt ?? refund.createdAt, pro ? "Rimborso al cliente" : "Rimborso ricevuto", -sign * refund.amountEurCents);
      if (pro) {
        for (const entry of jp.feeEntries) {
          const invoice = entry.invoice ? { id: entry.invoice.id, number: invoiceNumberLabel(entry.invoice.series, entry.invoice.year, entry.invoice.number) } : null;
          const note = invoice ? null : await this.feeNote(entry.occurredAt, feeNotes);
          push(entry.occurredAt, entry.kind === "HOLD" ? "Nostra trattenuta (IVA compresa)" : entry.description, -entry.grossEurCents, invoice, note, true);
        }
        push(jp.payoutPaidAt, "Bonifico arrivato in banca", jp.payoutSentEurCents);
      }
    }
    movements.sort((a, b) => a.date.localeCompare(b.date));

    const months = pro ? [...new Set(movements.map((m) => romeMonthOf(new Date(m.date))))].sort() : [];
    return {
      audience,
      bookingId: booking.id,
      clientDocument,
      // Solo a lavoro terminato, con l'importo finale (collaudo C-02, B-02), e solo per chi lavora senza partita IVA.
      clientDocumentAvailable: booking.status === "COMPLETED" && !ownInvoice,
      ownInvoice,
      invoiceRequested,
      movements,
      statementMonths: months.map((month) => ({ month, label: accountingMonthLabel(month) })),
    };
  }
}
