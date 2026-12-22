import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { PrismaClient } from "@professionisti/database";
import {
  clientInvoiceLines,
  notificationJobLabel,
  parseInvoiceRecipient,
  type ClientInvoiceKind,
  type ClientInvoiceRequestInput,
  type ClientInvoiceRequestView,
} from "@professionisti/shared";
import { ENTITY_TYPE_HISTORY_SELECT, jobDoneAt, workedAsPrivateAt } from "../professional-fiscal/entity-history";
import { PRISMA } from "../prisma/prisma.module";
import { NotificationsService } from "../notifications/notifications.service";

type InvoiceRequestRow = {
  kind: string;
  name: string;
  taxCode: string | null;
  vatNumber: string | null;
  sdiRecipientCode: string | null;
  pecEmail: string | null;
  street: string;
  houseNumber: string | null;
  postalCode: string;
  city: string;
  province: string | null;
  withholdingAgent?: boolean | null;
  updatedAt: Date;
  professionalSeenAt?: Date | null;
};

export function invoiceRequestView(row: InvoiceRequestRow): ClientInvoiceRequestView {
  return {
    kind: row.kind as ClientInvoiceKind,
    name: row.name,
    taxCode: row.taxCode,
    vatNumber: row.vatNumber,
    sdiRecipientCode: row.sdiRecipientCode,
    pecEmail: row.pecEmail,
    street: row.street,
    houseNumber: row.houseNumber,
    postalCode: row.postalCode,
    city: row.city,
    province: row.province,
    withholdingAgent: row.kind === "VAT" ? (row.withholdingAgent ?? null) : null,
    requestedAt: row.updatedAt.toISOString(),
    // "Fatta" del professionista in Oggi (docs/changelog/2026-11-18-oggi-ti-stanno-aspettando.md):
    // la colonna `professionalSeenAt` torna vuota quando il cliente cambia i dati.
    doneAt: row.professionalSeenAt?.toISOString() ?? null,
  };
}

/** Dati da salvare, normalizzati (CF e P.IVA in maiuscolo e senza spazi). */
function rowData(input: ClientInvoiceRequestInput) {
  const recipient = parseInvoiceRecipient(input.recipient);
  if (!recipient.ok) throw new BadRequestException(recipient.error);
  const clean = (value: string | undefined) => value?.toUpperCase().replace(/\s/g, "") || null;
  return {
    kind: input.kind,
    name: input.name,
    taxCode: clean(input.taxCode),
    vatNumber: input.kind === "VAT" ? clean(input.vatNumber)?.replace(/^IT/, "") ?? null : null,
    // Al codice destinatario serve una P.IVA: per una persona la fattura va nel suo cassetto fiscale.
    sdiRecipientCode: input.kind === "VAT" ? recipient.sdiRecipientCode : null,
    pecEmail: input.kind === "VAT" ? recipient.pecEmail : null,
    street: input.street,
    houseNumber: input.houseNumber || null,
    postalCode: input.postalCode,
    city: input.city,
    province: input.province || null,
    // Ritenuta d'acconto: solo a una partita IVA (docs/changelog/2026-11-26-ritenuta-cliente-azienda.md).
    withholdingAgent: input.kind === "VAT" ? (input.withholdingAgent ?? null) : null,
  };
}

/**
 * Fattura chiesta dal cliente al professionista (decisione dell'utente del
 * 27/10/2026, docs/CHANGELOG.md §378): la fa il professionista, noi gli
 * passiamo i dati. Si chiede accettando il preventivo o dopo, dalla scheda
 * del lavoro. Il professionista la legge nell'avviso "Preventivo accettato"
 * e sulla scheda del lavoro, mai prima dell'accettazione (CLAUDE.md §5
 * punto 9). Il codice fiscale è cifrato nel database.
 */
@Injectable()
export class ClientInvoiceRequestsService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly notificationsService: NotificationsService,
  ) {}

  /** Ultimi dati usati dal cliente, per non riscriverli ogni volta. */
  async lastForClient(clientId: string): Promise<ClientInvoiceRequestView | null> {
    const row = await this.prisma.clientInvoiceRequest.findFirst({ where: { clientId }, orderBy: { updatedAt: "desc" } });
    return row ? invoiceRequestView(row) : null;
  }

  /** All'accettazione: salva (o toglie) la richiesta, prima che nasca il lavoro. */
  async saveAtAcceptance(clientId: string, quoteId: string, input: ClientInvoiceRequestInput | undefined): Promise<void> {
    if (!input) {
      await this.prisma.clientInvoiceRequest.deleteMany({ where: { quoteId, clientId } });
      return;
    }
    const data = rowData(input);
    await this.prisma.clientInvoiceRequest.upsert({ where: { quoteId }, create: { quoteId, clientId, ...data }, update: data });
  }

  /** Per l'avviso "Preventivo accettato": c'è una richiesta e le righe da copiare. */
  async forAcceptedNotice(quoteId: string): Promise<{ invoiceRequested: true; invoiceLines: string[]; receipt: boolean } | Record<string, never>> {
    const row = await this.prisma.clientInvoiceRequest.findUnique({
      where: { quoteId },
      include: { quote: { select: { professionalProfile: { select: { fiscalProfile: { select: { entityType: true } } } } } } },
    });
    if (!row) return {};
    const receipt = row.quote.professionalProfile.fiscalProfile?.entityType === "PRIVATE_INDIVIDUAL";
    return { invoiceRequested: true, invoiceLines: documentLines(invoiceRequestView(row), receipt), receipt };
  }

  /**
   * Dopo l'accettazione, dalla scheda del lavoro: il cliente chiede la
   * fattura o cambia i dati, e il professionista lo sa subito.
   */
  async saveAfterAcceptance(clientId: string, quoteId: string, input: ClientInvoiceRequestInput): Promise<ClientInvoiceRequestView> {
    const quote = await this.prisma.quote.findUnique({
      where: { id: quoteId },
      include: {
        guidedRequest: { select: { clientId: true, description: true, category: { select: { label: true } } } },
        booking: { select: { id: true, status: true, scheduledAt: true, professionalCompletedAt: true } },
        professionalProfile: { select: { userId: true, fiscalProfile: { select: ENTITY_TYPE_HISTORY_SELECT } } },
        invoiceRequest: { select: { id: true } },
      },
    });
    if (!quote) throw new NotFoundException("Preventivo non trovato.");
    if (quote.guidedRequest.clientId !== clientId) throw new ForbiddenException("Questo preventivo non è associato a una tua richiesta.");
    if (!quote.booking || quote.booking.status === "CANCELED") throw new BadRequestException("Puoi chiedere la fattura per un lavoro accettato.");
    const data = rowData(input);
    const row = await this.prisma.clientInvoiceRequest.upsert({ where: { quoteId }, create: { quoteId, clientId, ...data }, update: { ...data, professionalSeenAt: null } });
    const view = invoiceRequestView(row);
    // Chi lavora senza partita IVA fa una ricevuta, non una fattura (collaudo C-01).
    const receipt = workedAsPrivateAt(quote.professionalProfile.fiscalProfile, jobDoneAt(quote.booking));
    await this.notificationsService.notify(quote.professionalProfile.userId, "JOB_INVOICE_REQUESTED", {
      bookingId: quote.booking.id,
      guidedRequestId: quote.guidedRequestId,
      category: quote.guidedRequest.category.label,
      jobLabel: notificationJobLabel(quote.guidedRequest.description),
      changed: !!quote.invoiceRequest,
      invoiceLines: documentLines(view, receipt),
      receipt,
    });
    return view;
  }

  /** Il cliente non vuole più la fattura. */
  async removeForClient(clientId: string, quoteId: string): Promise<void> {
    const quote = await this.prisma.quote.findUnique({ where: { id: quoteId }, select: { guidedRequest: { select: { clientId: true } } } });
    if (!quote) throw new NotFoundException("Preventivo non trovato.");
    if (quote.guidedRequest.clientId !== clientId) throw new ForbiddenException("Questo preventivo non è associato a una tua richiesta.");
    await this.prisma.clientInvoiceRequest.deleteMany({ where: { quoteId, clientId } });
  }

  /**
   * "Fatta" (o "Annulla") del professionista sulla fattura chiesta, dalla
   * pagina Oggi (docs/changelog/2026-11-18-oggi-ti-stanno-aspettando.md): la
   * voce sparisce da "Ti stanno aspettando". Solo il professionista del lavoro.
   */
  async markDoneByProfessional(userId: string, bookingId: string, done: boolean): Promise<{ doneAt: string | null }> {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      select: { professionalProfile: { select: { userId: true } }, quote: { select: { id: true, invoiceRequest: { select: { id: true } } } } },
    });
    if (!booking) throw new NotFoundException("Lavoro non trovato.");
    if (booking.professionalProfile.userId !== userId) throw new ForbiddenException("Questo lavoro non è tuo.");
    if (!booking.quote?.invoiceRequest) throw new BadRequestException("Il cliente non ha chiesto la fattura per questo lavoro.");
    const row = await this.prisma.clientInvoiceRequest.update({ where: { quoteId: booking.quote.id }, data: { professionalSeenAt: done ? new Date() : null } });
    return { doneAt: row.professionalSeenAt?.toISOString() ?? null };
  }
}

/** Le righe da copiare: sulla ricevuta niente codice destinatario né PEC, servono solo alla fattura elettronica. */
function documentLines(view: ClientInvoiceRequestView, receipt: boolean): string[] {
  return clientInvoiceLines(view).filter((line) => !receipt || !/^(Codice destinatario|PEC) /.test(line));
}
