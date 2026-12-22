"use client";

import { useState, type ReactNode } from "react";
import { Icon } from "@professionisti/ui";
import { formatAppointmentDate, formatAppointmentTimeRange, formatEur, formatEurRange, formatJobDays, quotePriceTotals } from "@professionisti/shared";
import type { ClientBooking, ClientGuidedRequest } from "@professionisti/api-client";
import { REQUEST_STAGE_STYLE, clientStageLabel, stageStyleFor, type RequestStage } from "@/lib/requestStage";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { DocumentsMenu } from "@/components/DocumentsMenu";
import { formatQuoteDateRange } from "./QuoteCard";
import type { DocumentsQuote } from "@/components/JobDocumentsModal";
import styles from "@/app/dashboard/richieste/_components/RequestOverview.module.css";
import { dateAndTime } from "@/app/dashboard/richieste/_components/requestListModel";

/**
 * Vista "Elenco" di Le mie richieste (sì di Luca, 30/11/2026,
 * docs/changelog/2026-11-30-elenco-le-mie-richieste.md): stessi gruppi,
 * righe e tabella di Richieste e lavori del professionista, con le parole
 * del cliente. La riga apre sotto la scheda di sempre. Niente "Colonne":
 * un cliente ha poche richieste e colonne fisse bastano.
 */

type GroupKey = "da_rispondere" | "accettata" | "da_quotare" | "completata" | "altre";

const GROUPS: { key: GroupKey; title: string; stages: RequestStage[]; startsClosed: boolean; dot: string }[] = [
  { key: "da_rispondere", title: "Da rispondere", stages: ["in_attesa"], startsClosed: false, dot: REQUEST_STAGE_STYLE.in_attesa.border },
  { key: "accettata", title: "Fissati", stages: ["accettata"], startsClosed: false, dot: REQUEST_STAGE_STYLE.accettata.border },
  // Con la data che hai proposto tu aspetti il professionista, non tocca a te
  // (docs/changelog/2026-12-17-pagine-che-si-capiscono.md).
  { key: "da_quotare", title: "In attesa del professionista", stages: ["da_quotare", "modifica_richiesta"], startsClosed: false, dot: REQUEST_STAGE_STYLE.da_quotare.border },
  { key: "completata", title: "Terminati", stages: ["completata"], startsClosed: true, dot: REQUEST_STAGE_STYLE.completata.border },
  { key: "altre", title: "Annullate e chiuse", stages: ["annullata", "scaduta", "chiusa"], startsClosed: true, dot: REQUEST_STAGE_STYLE.chiusa.border },
];

type SortColumn = "richiesta" | "quando" | "stato" | "prezzo" | "aggiornato";
type ColumnSort = { column: SortColumn; descending: boolean } | null;

type Row = {
  request: ClientGuidedRequest;
  stage: RequestStage;
  group: GroupKey;
  title: string;
  description: string;
  who: string;
  city: string;
  online: boolean;
  when: string;
  whenSort: string;
  tag: { label: string; fg: string; bg: string; plain: boolean };
  price: string | null;
  priceSort: number;
  /** Per la colonna "Documenti": il lavoro e i preventivi da scaricare, come nella scheda. */
  bookingId: string | null;
  /** Copia del documento pronta e non ancora scaricata: pallino su "Documenti". */
  newDocument: boolean;
  documentQuotes: DocumentsQuote[];
  /** Colonna "Ultimo aggiornamento": quando e cosa (docs/changelog/2026-12-01-ultimo-aggiornamento.md). */
  lastUpdate: { date: string; time: string; text: string } | null;
  lastUpdateSort: string;
};

const URGENT_TAG = { label: "Urgente", fg: "#B42318", bg: "#FDE8E6" };

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "short", timeZone: "Europe/Rome" });
}

function shortSlot(start: string, end: string | null, skipped?: string[]): string {
  const days = formatJobDays(start, end, skipped);
  if (days && end) return `${days} · ${formatAppointmentTimeRange(start, end)}`;
  return `${formatAppointmentDate(start, { weekday: "short", day: "numeric", month: "short" })} · ${formatAppointmentTimeRange(start, end)}`;
}

function rowOf(request: ClientGuidedRequest, stage: RequestStage, booking: ClientBooking | null): Row {
  const group = GROUPS.find((g) => g.stages.includes(stage))?.key ?? "altre";
  const style = stageStyleFor(stage, booking);
  const openQuotes = request.quotes.filter((q) => q.status === "SENT" || q.status === "MODIFICATION_REQUESTED");

  let when = `Inviata ${shortDate(request.createdAt)}`;
  let whenSort = request.createdAt;
  if (booking && (stage === "accettata" || stage === "completata" || stage === "annullata")) {
    when = shortSlot(booking.scheduledAt, booking.scheduledEndAt, booking.skippedDays);
    whenSort = booking.scheduledAt;
  } else if (stage === "scaduta" || stage === "chiusa") {
    when = shortDate(request.updatedAt);
    whenSort = request.updatedAt;
  }

  // Chi: il professionista del lavoro, altrimenti quanti preventivi sono arrivati.
  // Senza preventivi, la richiesta mandata a uno o a pochi scelti dice a chi
  // (prima "—" anche per la richiesta diretta, docs/changelog/2026-12-16-migliorie-giro-pagine.md).
  const who = booking?.businessName ?? (openQuotes.length > 0 ? `${openQuotes.length} ${openQuotes.length === 1 ? "preventivo" : "preventivi"}` : sentToLabel(request));

  // Prezzo: quello finale o del lavoro; con più preventivi il più basso ("da …").
  let price: string | null = null;
  let priceSort = -1;
  if (booking && stage === "completata" && booking.finalAmountEurCents != null) {
    price = formatEur(booking.finalAmountEurCents);
    priceSort = booking.finalAmountEurCents;
  } else if (booking) {
    const totals = quotePriceTotals(booking.quoteItems);
    if (totals.totalMinEurCents > 0 || totals.totalMaxEurCents > 0) {
      price = formatEurRange(totals.totalMinEurCents, totals.totalMaxEurCents);
      priceSort = totals.totalMinEurCents || totals.totalMaxEurCents;
    }
  } else if (openQuotes.length > 0) {
    const mins = openQuotes
      .map((q) => quotePriceTotals(q.items))
      .map((t) => t.totalMinEurCents || t.totalMaxEurCents)
      .filter((value) => value > 0);
    if (mins.length > 0) {
      priceSort = Math.min(...mins);
      price = openQuotes.length > 1 ? `da ${formatEur(priceSort)}` : formatEurRange(...rangeOf(openQuotes[0]!.items));
    }
  }

  let tag: Row["tag"] = { label: clientStageLabel(stage, booking), fg: style.fg, bg: style.bg, plain: true };
  if (stage === "da_quotare" && request.isUrgent) tag = { ...URGENT_TAG, plain: false };
  else if (stage === "modifica_richiesta" || group === "altre") tag = { ...tag, plain: false };

  return {
    request,
    stage,
    group,
    title: request.categoryLabel,
    description: request.description,
    who,
    city: request.city,
    online: request.serviceMode === "ONLINE",
    when,
    whenSort,
    tag,
    price,
    priceSort,
    bookingId: booking?.id ?? null,
    newDocument: Boolean(booking?.newDocument),
    lastUpdate: request.lastUpdate ? { ...dateAndTime(request.lastUpdate.at), text: request.lastUpdate.text } : null,
    lastUpdateSort: request.lastUpdate?.at ?? request.createdAt,
    // Con un lavoro accettato conta il suo preventivo; prima tutti quelli ricevuti (come GuidedRequestCard).
    documentQuotes: (request.quotes.some((q) => q.status === "ACCEPTED") ? request.quotes.filter((q) => q.status === "ACCEPTED") : request.quotes.filter((q) => q.status !== "WITHDRAWN")).map((quote) => ({
      id: quote.id,
      businessName: quote.businessName,
      label: `Preventivo per ${formatQuoteDateRange(quote.estimatedStartDate, quote.estimatedEndDate, quote.skippedDays).split(" · ")[0]}`,
    })),
  };
}

function rangeOf(items: { priceMinEurCents: number | null; priceMaxEurCents: number | null }[]): [number, number] {
  const totals = quotePriceTotals(items);
  return [totals.totalMinEurCents, totals.totalMaxEurCents];
}

function sortRows(rows: Row[], group: GroupKey, sort: ColumnSort): Row[] {
  const list = [...rows];
  if (!sort) {
    // Fissati per data dell'appuntamento; gli altri nell'ordine scelto in "Filtri".
    if (group === "accettata") list.sort((a, b) => a.whenSort.localeCompare(b.whenSort));
    return list;
  }
  const dir = sort.descending ? -1 : 1;
  list.sort((a, b) => {
    switch (sort.column) {
      case "richiesta":
        return dir * a.title.localeCompare(b.title, "it");
      case "quando":
        return dir * a.whenSort.localeCompare(b.whenSort);
      case "stato":
        return dir * a.tag.label.localeCompare(b.tag.label, "it");
      case "prezzo":
        return dir * (a.priceSort - b.priceSort);
      case "aggiornato":
        return dir * a.lastUpdateSort.localeCompare(b.lastUpdateSort);
    }
  });
  return list;
}

const COLUMNS: { key: "richiesta" | "chi" | "dove" | "quando" | "stato" | "aggiornato" | "documenti" | "prezzo"; label: string; weight: number; sort: SortColumn | null; right?: boolean }[] = [
  { key: "richiesta", label: "Richiesta", weight: 23, sort: "richiesta" },
  { key: "chi", label: "Professionista", weight: 18, sort: null },
  { key: "dove", label: "Dove", weight: 13, sort: null },
  { key: "quando", label: "Quando", weight: 18, sort: "quando" },
  { key: "stato", label: "Stato", weight: 21, sort: "stato" },
  { key: "aggiornato", label: "Ultimo aggiornamento", weight: 20, sort: "aggiornato" },
  { key: "documenti", label: "Documenti", weight: 15, sort: null },
  { key: "prezzo", label: "Prezzo", weight: 15, sort: "prezzo", right: true },
];

export function ClientRequestList({
  requests,
  stageOf,
  bookingOf,
  isNewOf,
  openId,
  onToggle,
  renderCard,
  expandAll,
}: {
  requests: readonly ClientGuidedRequest[];
  stageOf: (request: ClientGuidedRequest) => RequestStage;
  bookingOf: (request: ClientGuidedRequest) => ClientBooking | null;
  isNewOf: (request: ClientGuidedRequest) => boolean;
  openId: string | null;
  onToggle: (request: ClientGuidedRequest) => void;
  renderCard: (request: ClientGuidedRequest) => ReactNode;
  /** Con un filtro, una ricerca o una scheda scelta si aprono anche i gruppi chiusi di serie. */
  expandAll: boolean;
}) {
  const wide = useMediaQuery("(min-width: 801px)");
  const [toggled, setToggled] = useState<Partial<Record<GroupKey, boolean>>>({});
  const [sort, setSort] = useState<ColumnSort>(null);
  const [extra, setExtra] = useState<Partial<Record<GroupKey, number>>>({});
  const pageSize = wide ? 20 : 10;
  const rows = requests.map((request) => rowOf(request, stageOf(request), bookingOf(request)));

  function pressColumn(column: SortColumn) {
    // "Ultimo aggiornamento" parte dal più recente.
    const first = column === "aggiornato";
    setSort((current) => (current?.column !== column ? { column, descending: first } : current.descending === first ? { column, descending: !first } : null));
  }

  return (
    <div className={styles.groups}>
      {GROUPS.map((group) => {
        const groupRows = sortRows(
          rows.filter((row) => row.group === group.key),
          group.key,
          sort,
        );
        if (groupRows.length === 0) return null;
        const openIndex = groupRows.findIndex((row) => row.request.id === openId);
        const open = openIndex >= 0 || (toggled[group.key] ?? (expandAll || !group.startsClosed));
        const visibleRows = groupRows.slice(0, Math.max(pageSize + (extra[group.key] ?? 0), openIndex + 1));
        const hiddenCount = groupRows.length - visibleRows.length;
        const bodyId = `gruppo-cliente-${group.key}`;
        return (
          <section key={group.key} className={styles.group} aria-label={group.title}>
            <button
              type="button"
              className={styles.groupHead}
              aria-expanded={open}
              aria-controls={bodyId}
              onClick={() => setToggled((current) => ({ ...current, [group.key]: !open }))}
            >
              <span className={styles.groupDot} style={{ background: group.dot }} aria-hidden="true" />
              {group.title}
              <span className={styles.groupCount}>{groupRows.length}</span>
              <span className={styles.groupChevron} aria-hidden="true">
                <Icon name={open ? "chevron-down" : "chevron-right"} size={18} color="currentColor" />
              </span>
            </button>
            {open ? (
              <div id={bodyId}>
                {wide ? (
                  <RowsTable rows={visibleRows} sort={sort} onSort={pressColumn} openId={openId} onToggle={onToggle} renderCard={renderCard} isNewOf={isNewOf} />
                ) : (
                  <RowsList rows={visibleRows} openId={openId} onToggle={onToggle} renderCard={renderCard} isNewOf={isNewOf} />
                )}
                {hiddenCount > 0 ? (
                  <button
                    type="button"
                    className={styles.moreRows}
                    onClick={() => setExtra((current) => ({ ...current, [group.key]: (current[group.key] ?? 0) + pageSize }))}
                  >
                    Mostra altre {Math.min(hiddenCount, pageSize)}
                    {hiddenCount > pageSize ? <span className={styles.moreRowsCount}> · ne restano {hiddenCount}</span> : null}
                  </button>
                ) : null}
              </div>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

function NewMark({ row, isNew }: { row: Row; isNew: boolean }) {
  if (!isNew || row.group === "altre") return null;
  return <span className={`${styles.newMark} ${row.group === "da_rispondere" ? styles.newMarkAction : ""}`}>Novità</span>;
}

function RowsList({
  rows,
  openId,
  onToggle,
  renderCard,
  isNewOf,
}: {
  rows: Row[];
  openId: string | null;
  onToggle: (request: ClientGuidedRequest) => void;
  renderCard: (request: ClientGuidedRequest) => ReactNode;
  isNewOf: (request: ClientGuidedRequest) => boolean;
}) {
  return (
    <ul className={styles.rowList}>
      {rows.map((row) => {
        const isOpen = row.request.id === openId;
        const dot = row.tag.plain ? (GROUPS.find((g) => g.key === row.group)?.dot ?? row.tag.fg) : row.tag.fg;
        const meta = [row.who, row.when, row.online ? "Online" : row.city].filter(Boolean).join(" · ");
        return (
          <li key={row.request.id} id={`request-${row.request.id}`} className={styles.rowItem}>
            <button type="button" className={`${styles.row}${isOpen ? ` ${styles.rowOpen}` : ""}`} aria-expanded={isOpen} onClick={() => onToggle(row.request)}>
              <span className={styles.rowDot} style={{ background: dot }} aria-hidden="true" />
              <span className={styles.rowMain}>
                <span className={styles.rowTop}>
                  <span className={styles.rowName}>
                    <span className={styles.rowNameText}>{row.title}</span>
                    <NewMark row={row} isNew={isNewOf(row.request)} />
                  </span>
                  {row.price ? <span className={`${styles.rowPrice}${row.stage === "annullata" ? ` ${styles.priceCanceled}` : ""}`}>{row.price}</span> : null}
                </span>
                <span className={styles.rowMeta} style={{ display: "block" }}>
                  {row.tag.plain ? null : (
                    <>
                      <span className={styles.rowMetaTag} style={{ color: row.tag.fg }}>
                        {row.tag.label}
                      </span>
                      {" · "}
                    </>
                  )}
                  {meta}
                </span>
              </span>
              <span className={styles.rowChevron} aria-hidden="true">
                <Icon name={isOpen ? "chevron-down" : "chevron-right"} size={18} color="currentColor" />
              </span>
            </button>
            {isOpen ? <div className={styles.openCard}>{renderCard(row.request)}</div> : null}
          </li>
        );
      })}
    </ul>
  );
}

function RowsTable({
  rows,
  sort,
  onSort,
  openId,
  onToggle,
  renderCard,
  isNewOf,
}: {
  rows: Row[];
  sort: ColumnSort;
  onSort: (column: SortColumn) => void;
  openId: string | null;
  onToggle: (request: ClientGuidedRequest) => void;
  renderCard: (request: ClientGuidedRequest) => ReactNode;
  isNewOf: (request: ClientGuidedRequest) => boolean;
}) {
  const totalWeight = COLUMNS.reduce((sum, column) => sum + column.weight, 0);
  return (
    <table className={styles.table}>
      <colgroup>
        {COLUMNS.map((column) => (
          <col key={column.key} style={{ width: `${((column.weight / totalWeight) * 100).toFixed(2)}%` }} />
        ))}
      </colgroup>
      <thead>
        <tr>
          {COLUMNS.map((column) => {
            const sorted = column.sort && sort?.column === column.sort ? sort : null;
            return (
              <th key={column.key} scope="col" className={column.right ? styles.thPrice : undefined} aria-sort={sorted ? (sorted.descending ? "descending" : "ascending") : undefined}>
                {column.sort ? (
                  <button type="button" className={styles.sortButton} onClick={() => onSort(column.sort!)}>
                    {column.label}
                    {sorted ? <Icon name={sorted.descending ? "arrow-down" : "arrow-up"} size={13} color="currentColor" strokeWidth={2.5} /> : null}
                  </button>
                ) : (
                  <span className={styles.sortButton} style={{ cursor: "default" }}>
                    {column.label}
                  </span>
                )}
              </th>
            );
          })}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const isOpen = row.request.id === openId;
          return [
            <tr key={row.request.id} id={`request-${row.request.id}`} className={`${styles.tableRow}${isOpen ? ` ${styles.tableRowOpen}` : ""}`} onClick={() => onToggle(row.request)}>
              <td className={styles.cellName}>
                {/* Il comando per tastiera e lettore di schermo è il titolo; il clic vale su tutta la riga. */}
                <button
                  type="button"
                  className={styles.nameButton}
                  aria-expanded={isOpen}
                  onClick={(event) => {
                    event.stopPropagation();
                    onToggle(row.request);
                  }}
                >
                  <span className={styles.cellWork}>{row.title}</span>
                  <NewMark row={row} isNew={isNewOf(row.request)} />
                </button>
                <span className={styles.cellSub} style={{ fontWeight: 400 }} title={row.description}>
                  {row.description}
                </span>
              </td>
              <td>
                <span className={styles.cellWork}>{row.who || "—"}</span>
              </td>
              <td>
                <span className={styles.cellWork}>{row.city || "—"}</span>
                <span className={styles.cellSub}>{row.online ? "Online" : "A domicilio"}</span>
              </td>
              <td>
                <span className={styles.cellClamp} title={row.when}>
                  {row.when}
                </span>
              </td>
              <td>
                <span className={styles.tag} style={{ color: row.tag.fg, background: row.tag.bg }} title={row.tag.label}>
                  {row.tag.label}
                </span>
              </td>
              <td>
                {row.lastUpdate ? (
                  <>
                    <span className={styles.cellClamp} title={row.lastUpdate.text}>
                      {row.lastUpdate.text}
                    </span>
                    <span className={styles.cellSub}>
                      {row.lastUpdate.date} {row.lastUpdate.time}
                    </span>
                  </>
                ) : (
                  <span aria-hidden="true">—</span>
                )}
              </td>
              <td>
                <DocumentsMenu bookingId={row.bookingId} quotes={row.documentQuotes} fresh={row.newDocument} />
              </td>
              <td className={`${styles.cellPrice}${row.stage === "annullata" ? ` ${styles.priceCanceled}` : ""}`}>{row.price ?? "—"}</td>
            </tr>,
            isOpen ? (
              <tr key={`${row.request.id}-scheda`}>
                <td colSpan={COLUMNS.length} className={styles.cardCell}>
                  {renderCard(row.request)}
                </td>
              </tr>
            ) : null,
          ];
        })}
      </tbody>
    </table>
  );
}

/** A chi è andata una richiesta diretta o ai scelti; vuoto per la richiesta a tutti i vicini. */
function sentToLabel(request: ClientGuidedRequest): string {
  if (request.professionalProfileId) return request.sentTo.find((pro) => pro.id === request.professionalProfileId)?.businessName ?? request.sentTo[0]?.businessName ?? "";
  if (request.chosenProfileIds.length === 0) return "";
  const chosen = request.sentTo.filter((pro) => request.chosenProfileIds.includes(pro.id));
  if (chosen.length === 0) return "";
  return chosen.length <= 2 ? chosen.map((pro) => pro.businessName).join(", ") : `${chosen[0]!.businessName} e altri ${chosen.length - 1}`;
}
