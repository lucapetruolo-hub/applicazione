import { csvCell, requestRowTitle, bookingToClose, formatAppointmentDate, formatAppointmentTimeRange, formatJobDays, formatEur, formatEurRange, quotePriceTotals, type ProfessionalBooking, type ProfessionalLead } from "@professionisti/shared";
import { REQUEST_STAGE_STYLE, TO_CLOSE_STYLE, closedStageLabel, stageStyleFor, professionalStageLabel, leadTabBucket, type RequestStage } from "@/lib/requestStage";
import { leadDeadlines } from "@/lib/leadDeadline";
import { professionalPaymentLabel } from "@/components/JobPaymentStatus";
import { formatDateTime } from "./requestHelpers";

/**
 * Vista "Elenco" di Richieste e lavori: gruppi per stato, una riga per
 * lavoro (docs/changelog/2026-11-30-vista-elenco-richieste.md). Tutto è
 * calcolato dai dati che la pagina carica già: nessun campo nuovo.
 */

export type ListGroupKey = "da_quotare" | "accettata" | "in_attesa" | "completata" | "altre";

/** Ordine dei gruppi: prima quello che tocca fare. Terminati e chiusi partono chiusi. */
export const LIST_GROUPS: { key: ListGroupKey; title: string; startsClosed: boolean; dot: string }[] = [
  { key: "da_quotare", title: "Da rispondere", startsClosed: false, dot: REQUEST_STAGE_STYLE.da_quotare.border },
  { key: "accettata", title: "Fissati", startsClosed: false, dot: REQUEST_STAGE_STYLE.accettata.border },
  { key: "in_attesa", title: "In attesa del cliente", startsClosed: false, dot: REQUEST_STAGE_STYLE.in_attesa.border },
  { key: "completata", title: "Terminati", startsClosed: true, dot: REQUEST_STAGE_STYLE.completata.border },
  { key: "altre", title: "Annullate e chiuse", startsClosed: true, dot: REQUEST_STAGE_STYLE.chiusa.border },
];

export function listGroupOf(lead: ProfessionalLead, stage: RequestStage): ListGroupKey {
  const bucket = leadTabBucket(lead, stage);
  if (bucket === "da_quotare" || bucket === "modifica_richiesta") return "da_quotare";
  if (bucket === "accettata" || bucket === "in_attesa" || bucket === "completata") return bucket;
  return "altre";
}

export type RowTag = { label: string; fg: string; bg: string };

export type ListRow = {
  lead: ProfessionalLead;
  stage: RequestStage;
  group: ListGroupKey;
  clientName: string;
  /** Titolo della riga da telefono: il lavoro, con il nome del cliente davanti quando si vede (docs/changelog/2026-12-16-migliorie-giro-pagine.md). */
  title: string;
  work: string;
  category: string;
  city: string;
  online: boolean;
  when: string;
  /** Per ordinare la colonna "Quando". */
  whenSort: string;
  /** Etichetta di stato; `plain` = uguale al titolo del gruppo (da telefono non si ripete). */
  tag: RowTag & { plain: boolean };
  price: string | null;
  /** Per ordinare la colonna "Prezzo": il minimo in centesimi, -1 senza prezzo. */
  priceSort: number;
  /** "Rispondi entro …" sulle richieste da rispondere, come nella scheda; rosso se urgente. */
  deadline: { label: string; urgent: boolean } | null;
  /** Stato del pagamento del lavoro ("Diretto", "Acconto pagato dal cliente", …), solo con un lavoro. */
  payment: string | null;
  /** Il pagamento online, che da telefono si mostra nella riga (il diretto no: è la norma). */
  paymentOnline: boolean;
  /** Nota personale del professionista (colonna facoltativa da computer). */
  note: string | null;
  /** Lavoro della riga, per la colonna "Documenti". */
  bookingId: string | null;
  /** Colonna "Ricevuta il": quando è arrivata la richiesta. */
  received: { date: string; time: string };
  receivedSort: string;
  /** Colonna "Fattura o ricevuta": se il cliente l'ha chiesta e se è già fatta. */
  document: { label: string; toDo: boolean } | null;
  /** Colonna "Ultimo aggiornamento": quando e cosa (docs/changelog/2026-12-01-ultimo-aggiornamento.md). */
  lastUpdate: { date: string; time: string; text: string } | null;
  lastUpdateSort: string;
};

const URGENT_TAG: RowTag = { label: "Urgente", fg: "#B42318", bg: "#FDE8E6" };

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "short", timeZone: "Europe/Rome" });
}

/** "1 dic" e "10:29", ora italiana: colonne "Ricevuta il" e "Ultimo aggiornamento" (anche nell'elenco del cliente). */
export function dateAndTime(iso: string): { date: string; time: string } {
  return { date: shortDate(iso), time: new Date(iso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" }) };
}

/** Appuntamento corto per la riga ("sab 28 nov · 09:00–11:00"); lavoro su più giorni come nella scheda. */
function shortSlot(start: string, end: string | null, skipped?: string[]): string {
  const days = formatJobDays(start, end, skipped);
  if (days && end) return `${days} · ${formatAppointmentTimeRange(start, end)}`;
  return `${formatAppointmentDate(start, { weekday: "short", day: "numeric", month: "short" })} · ${formatAppointmentTimeRange(start, end)}`;
}

/** Appuntamento passato e non ancora chiuso con "Lavoro terminato" (stessa regola di Oggi). */
export function isToClose(booking: ProfessionalBooking | null | undefined, wallNow: Date): boolean {
  return Boolean(booking && bookingToClose(booking, wallNow));
}

export function listRow(lead: ProfessionalLead, stage: RequestStage, booking: ProfessionalBooking | null | undefined, wallNow: Date): ListRow {
  const gr = lead.guidedRequest;
  const group = listGroupOf(lead, stage);
  const style = stageStyleFor(stage, booking);
  const quote = lead.quote;

  let when = `Ricevuta ${formatDateTime(lead.createdAt)}`;
  let whenSort = lead.createdAt;
  if (stage === "modifica_richiesta") {
    when = `Altra data proposta ${formatDateTime(lead.updatedAt)}`;
    whenSort = lead.updatedAt;
  } else if (stage === "in_attesa" && quote) {
    when = `Inviato ${shortDate(quote.sentAt)}`;
    whenSort = quote.sentAt;
  } else if (stage === "accettata" || stage === "completata" || stage === "annullata") {
    const start = booking?.scheduledAt ?? quote?.estimatedStartDate ?? null;
    if (start) {
      when = shortSlot(start, booking ? booking.scheduledEndAt : (quote?.estimatedEndDate ?? null), booking ? booking.skippedDays : quote?.skippedDays);
      whenSort = start;
    }
  } else if (stage === "scaduta" || stage === "chiusa") {
    when = formatDateTime(lead.updatedAt);
    whenSort = lead.updatedAt;
  }

  let tag: ListRow["tag"] = { label: professionalStageLabel(stage, booking), fg: style.fg, bg: style.bg, plain: true };
  if (stage === "da_quotare" && gr.isUrgent) tag = { ...URGENT_TAG, plain: false };
  else if (stage === "modifica_richiesta") tag = { ...tag, plain: false };
  else if (stage === "accettata" && !booking?.withdrawnAt && isToClose(booking, wallNow)) {
    tag = { label: TO_CLOSE_STYLE.label, fg: TO_CLOSE_STYLE.fg, bg: TO_CLOSE_STYLE.bg, plain: false };
  } else if (stage === "chiusa") tag = { ...tag, label: closedStageLabel(lead), plain: false };
  else if (group === "altre") tag = { ...tag, plain: false };

  const totals = quote ? quotePriceTotals(quote.items) : null;
  const hasRange = Boolean(totals && (totals.totalMinEurCents > 0 || totals.totalMaxEurCents > 0));
  const final = stage === "completata" ? (booking?.finalAmountEurCents ?? null) : null;
  const price = final != null ? formatEur(final) : hasRange && totals ? formatEurRange(totals.totalMinEurCents, totals.totalMaxEurCents) : null;
  const priceSort = final ?? (hasRange && totals ? totals.totalMinEurCents || totals.totalMaxEurCents : -1);

  // Una scadenza sola, come nella scheda; la parte dopo i due punti ("poi va anche ad altri…") resta nella scheda.
  const deadlineFull = stage === "da_quotare" ? (leadDeadlines(lead)[0] ?? null) : null;
  const deadline = deadlineFull ? { label: deadlineFull.label.split(": ")[0]!, urgent: deadlineFull.urgent } : null;
  const showsJob = Boolean(booking) && (stage === "accettata" || stage === "completata" || stage === "annullata");
  const payment = showsJob ? professionalPaymentLabel(booking?.payment) : null;

  return {
    lead,
    stage,
    group,
    clientName: gr.clientAccountDeleted ? "Account eliminato" : (gr.clientName ?? "Cliente"),
    title: requestRowTitle(gr.clientAccountDeleted ? "Account eliminato" : gr.clientName, gr.description),
    work: gr.description,
    category: gr.categoryLabel,
    city: gr.city ?? "",
    online: gr.serviceMode === "ONLINE",
    when,
    whenSort,
    tag,
    price,
    priceSort,
    deadline,
    payment,
    paymentOnline: payment !== null && booking?.payment?.method === "ONLINE",
    note: lead.professionalNote?.trim() || null,
    bookingId: booking?.id ?? null,
    received: dateAndTime(lead.createdAt),
    receivedSort: lead.createdAt,
    document: documentStatus(booking),
    lastUpdate: lead.lastUpdate ? { ...dateAndTime(lead.lastUpdate.at), text: lead.lastUpdate.text } : null,
    lastUpdateSort: lead.lastUpdate?.at ?? lead.updatedAt,
  };
}

/** Fattura o ricevuta chiesta dal cliente, con le stesse parole della scheda; da fare in evidenza. */
function documentStatus(booking: ProfessionalBooking | null | undefined): ListRow["document"] {
  if (!booking || booking.status === "CANCELED") return null;
  const receipt = booking.clientDocumentKind === "RECEIPT";
  const name = receipt ? "Ricevuta" : "Fattura";
  if (booking.invoiceRequest) {
    if (booking.invoiceRequest.doneAt) return { label: `${name} fatta`, toDo: false };
    return { label: `${name} chiesta`, toDo: booking.status === "COMPLETED" };
  }
  if (receipt && booking.courtesyDocument) return { label: "Ricevuta preparata", toDo: false };
  return null;
}

export type SortColumn = "cliente" | "dove" | "quando" | "stato" | "prezzo" | "ricevuta" | "mestiere" | "aggiornato";
export type ColumnSort = { column: SortColumn; descending: boolean } | null;

/**
 * Ordine dentro un gruppo. Senza una colonna scelta: i Fissati per data
 * dell'appuntamento (quelli da chiudere, già passati, in cima), gli altri
 * nell'ordine scelto in "Filtri".
 */
export function sortRows(rows: ListRow[], group: ListGroupKey, sort: ColumnSort): ListRow[] {
  const list = [...rows];
  if (!sort) {
    if (group === "accettata") list.sort((a, b) => a.whenSort.localeCompare(b.whenSort));
    // Le urgenti prima, poi l'ordine scelto in "Filtri".
    if (group === "da_quotare") list.sort((a, b) => Number(b.lead.guidedRequest.isUrgent) - Number(a.lead.guidedRequest.isUrgent));
    return list;
  }
  const dir = sort.descending ? -1 : 1;
  const text = (value: string) => value.toLocaleLowerCase("it-IT");
  list.sort((a, b) => {
    switch (sort.column) {
      case "cliente":
        return dir * text(a.clientName).localeCompare(text(b.clientName), "it");
      case "dove":
        return dir * text(a.city).localeCompare(text(b.city), "it");
      case "quando":
        return dir * a.whenSort.localeCompare(b.whenSort);
      case "stato":
        return dir * a.tag.label.localeCompare(b.tag.label, "it");
      case "prezzo":
        return dir * (a.priceSort - b.priceSort);
      case "ricevuta":
        return dir * a.receivedSort.localeCompare(b.receivedSort);
      case "mestiere":
        return dir * text(a.category).localeCompare(text(b.category), "it");
      case "aggiornato":
        return dir * a.lastUpdateSort.localeCompare(b.lastUpdateSort);
    }
  });
  return list;
}

/** Colonne che si possono scaricare in Excel ("Documenti" no: è un pulsante). */
export type CsvColumn = "cliente" | "lavoro" | "mestiere" | "dove" | "ricevuta" | "quando" | "stato" | "pagamento" | "documento" | "note" | "aggiornato" | "prezzo";

function csvText(row: ListRow, column: CsvColumn): string {
  switch (column) {
    case "cliente":
      return row.clientName;
    case "lavoro":
      return row.work;
    case "mestiere":
      return row.category;
    case "dove":
      return [row.city, row.online ? "Online" : "A domicilio"].filter(Boolean).join(", ");
    case "ricevuta":
      return `${row.received.date} ${row.received.time}`;
    case "quando":
      return row.deadline ? `${row.when} (${row.deadline.label})` : row.when;
    case "stato":
      return row.tag.label;
    case "pagamento":
      return row.payment ?? "";
    case "documento":
      return row.document?.label ?? "";
    case "note":
      return row.note ?? "";
    case "aggiornato":
      return row.lastUpdate ? `${row.lastUpdate.date} ${row.lastUpdate.time}, ${row.lastUpdate.text}` : "";
    case "prezzo":
      return row.price ?? "";
  }
}

/**
 * "Scarica in Excel" della vista Elenco (Luca, 01/12/2026,
 * docs/changelog/2026-12-01-elenco-in-excel.md): le righe caricate, gruppo per
 * gruppo e nell'ordine scelto, con le colonne che si vedono. CSV col punto e
 * virgola come gli altri Excel del sito (`csvCell` toglie le formule).
 */
export function listCsv(rows: ListRow[], columns: { key: CsvColumn; label: string }[], sort: ColumnSort): string {
  const header = ["Gruppo", ...columns.map((column) => column.label)];
  const lines = LIST_GROUPS.flatMap((group) =>
    sortRows(
      rows.filter((row) => row.group === group.key),
      group.key,
      sort,
    ).map((row) => [group.title, ...columns.map((column) => csvText(row, column.key))].map(csvCell).join(";")),
  );
  return `\uFEFF${[header.map(csvCell).join(";"), ...lines].join("\r\n")}\r\n`;
}
