"use client";

import type { RequestNews } from "@/lib/requestNewsLabel";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { formatAppointmentDate, wallClockNow, type ProfessionalBooking, type ProfessionalLead } from "@professionisti/shared";
import { Icon, type IconName } from "@professionisti/ui";
import { REQUEST_STAGE_STYLE, type RequestStage } from "@/lib/requestStage";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { LIST_GROUPS, isToClose, listCsv, listRow, sortRows, type ColumnSort, type CsvColumn, type ListGroupKey, type ListRow, type SortColumn } from "./requestListModel";
import { DocumentsMenu } from "@/components/DocumentsMenu";
import { downloadTextFile } from "@/components/admin/adminUi";
import styles from "./RequestOverview.module.css";

/**
 * Riquadri con i numeri per stato, interruttore Schede/Elenco e vista Elenco
 * di Richieste e lavori (scelta B di Luca, 30/11/2026:
 * docs/changelog/2026-11-30-vista-elenco-richieste.md). Le schede restano
 * la vista di serie; l'Elenco apre sotto la riga la scheda di sempre.
 */

// ——— Riquadri ———

export type TileKey = "da_quotare" | "in_attesa" | "accettata" | "completata";

const TILES: { key: TileKey; label: string; short?: string; color: string }[] = [
  { key: "da_quotare", label: "Da rispondere", color: REQUEST_STAGE_STYLE.da_quotare.border },
  { key: "in_attesa", label: "In attesa del cliente", short: "In attesa", color: REQUEST_STAGE_STYLE.in_attesa.border },
  { key: "accettata", label: "Fissati", color: REQUEST_STAGE_STYLE.accettata.border },
  { key: "completata", label: "Terminati", color: REQUEST_STAGE_STYLE.completata.border },
];

export const TILE_KEYS: ReadonlySet<string> = new Set(TILES.map((tile) => tile.key));

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function shortDay(iso: string): string {
  return formatAppointmentDate(iso, { weekday: "short", day: "numeric", month: "short" });
}

/**
 * Riga sotto il numero (solo da computer): cosa conta adesso, mai soldi
 * (stessa scelta di Oggi: gli incassi stanno in Statistiche).
 */
export function tileDetails(
  leads: readonly ProfessionalLead[],
  stageOf: (lead: ProfessionalLead) => RequestStage,
  bookingOf: (lead: ProfessionalLead) => ProfessionalBooking | null,
): TileSummary {
  const wallNow = wallClockNow();
  const now = new Date();
  let urgent = 0;
  let changes = 0;
  let oldestSent: string | null = null;
  let toClose = 0;
  let next: string | null = null;
  let doneThisMonth = 0;
  const month = now.toLocaleDateString("it-IT", { month: "numeric", year: "numeric", timeZone: "Europe/Rome" });
  for (const lead of leads) {
    if (lead.myState.archivedAt) continue;
    const stage = stageOf(lead);
    const booking = bookingOf(lead);
    if (stage === "da_quotare" && lead.guidedRequest.isUrgent) urgent += 1;
    if (stage === "modifica_richiesta") changes += 1;
    if (stage === "in_attesa" && lead.quote && (!oldestSent || lead.quote.sentAt < oldestSent)) oldestSent = lead.quote.sentAt;
    if (stage === "accettata") {
      if (isToClose(booking, wallNow)) toClose += 1;
      else {
        const start = booking?.scheduledAt ?? lead.quote?.estimatedStartDate ?? null;
        if (start && new Date(start) >= wallNow && (!next || start < next)) next = start;
      }
    }
    if (stage === "completata" && booking) {
      const doneMonth = new Date(booking.updatedAt).toLocaleDateString("it-IT", { month: "numeric", year: "numeric", timeZone: "Europe/Rome" });
      if (doneMonth === month) doneThisMonth += 1;
    }
  }
  const join = (parts: (string | null)[]) => parts.filter(Boolean).join(" · ") || null;
  const details: Record<TileKey, string | null> = {
    da_quotare: join([urgent ? plural(urgent, "urgente", "urgenti") : null, changes ? plural(changes, "modifica", "modifiche") : null]),
    in_attesa: oldestSent ? `il più vecchio del ${new Date(oldestSent).toLocaleDateString("it-IT", { day: "numeric", month: "short", timeZone: "Europe/Rome" })}` : null,
    accettata: join([toClose ? `${toClose} da chiudere` : null, next ? `prossimo ${shortDay(next)}` : null]),
    completata: doneThisMonth ? `${doneThisMonth} in questo mese` : null,
  };
  // Pallino rosso col numero dove c'è qualcosa da fare dentro il riquadro:
  // i lavori già passati da chiudere con "Lavoro terminato" (da lì partono
  // saldo, recensione e conteggio dei lavori).
  return { details, alerts: toClose ? { accettata: { count: toClose, label: plural(toClose, "lavoro da chiudere", "lavori da chiudere") } } : {} };
}

export type TileSummary = {
  details: Record<TileKey, string | null>;
  alerts: Partial<Record<TileKey, { count: number; label: string }>>;
};

export function StatusTiles({
  counts,
  summary,
  active,
  onSelect,
}: {
  counts: Record<string, number>;
  summary: TileSummary;
  active: string;
  onSelect: (key: TileKey | "tutte") => void;
}) {
  return (
    <div className={styles.tiles} role="group" aria-label="Lavori per stato">
      {TILES.map((tile) => {
        const count = counts[tile.key] ?? 0;
        const pressed = active === tile.key;
        const alert = summary.alerts[tile.key];
        return (
          <button
            key={tile.key}
            type="button"
            className={`${styles.tile}${pressed ? ` ${styles.tileActive}` : ""}`}
            style={{ "--tile-color": tile.color } as CSSProperties}
            aria-pressed={pressed}
            // Toccare di nuovo il riquadro scelto torna a tutte le richieste.
            onClick={() => onSelect(pressed ? "tutte" : tile.key)}
          >
            {/* Rosso solo dove tocca al professionista, come il pallino delle pillole di prima (§349). */}
            <span className={`${styles.tileNumber}${tile.key === "da_quotare" && count > 0 ? ` ${styles.tileNumberAction}` : ""}`}>{count}</span>
            <span className={styles.tileLabel}>
              {tile.short ? (
                <>
                  <span className={styles.long}>{tile.label}</span>
                  <span className={styles.short}>{tile.short}</span>
                </>
              ) : (
                tile.label
              )}
            </span>
            {summary.details[tile.key] ? <span className={styles.tileDetail}>{summary.details[tile.key]}</span> : null}
            {alert ? (
              <span className={styles.tileAlert}>
                <span aria-hidden="true">{alert.count > 9 ? "9+" : alert.count}</span>
                <span className="sr-only">{`, ${alert.label}`}</span>
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/** Quando la scheda scelta non è un riquadro (Archiviate, Annullate, Chiuse): dice cosa si vede e come tornare a tutte. */
export function ShowingRow({ label, count, onClear }: { label: string; count: number; onClear: () => void }) {
  return (
    <div className={styles.showing}>
      <span>Stai vedendo:</span>
      <button type="button" className={styles.showingChip} onClick={onClear} aria-label={`${label} (${count}), torna a tutte le richieste`}>
        {label} ({count})
        <Icon name="x" size={14} color="currentColor" strokeWidth={2.5} />
      </button>
    </div>
  );
}

// ——— Interruttore ———

export type RequestsView = "schede" | "elenco";

export function ViewSwitch({ value, onChange }: { value: RequestsView; onChange: (view: RequestsView) => void }) {
  const options: { key: RequestsView; label: string; icon: IconName }[] = [
    { key: "schede", label: "Schede", icon: "rows-2" },
    { key: "elenco", label: "Elenco", icon: "list" },
  ];
  return (
    <div className={styles.switch} role="group" aria-label="Vista">
      {options.map((option) => (
        <button key={option.key} type="button" className={styles.switchButton} aria-pressed={value === option.key} aria-label={option.label} onClick={() => onChange(option.key)}>
          <Icon name={option.icon} size={16} color="currentColor" strokeWidth={2} />
          <span className={styles.switchLabel} aria-hidden="true">
            {option.label}
          </span>
        </button>
      ))}
    </div>
  );
}

// ——— Elenco ———

/** Colonne della tabella da computer. Cliente e Stato sempre; le altre si scelgono con "Colonne". */
type ColumnKey = "cliente" | "lavoro" | "mestiere" | "dove" | "ricevuta" | "quando" | "stato" | "prezzo" | "pagamento" | "documento" | "documenti" | "note" | "aggiornato";
type OptionalColumn = Exclude<ColumnKey, "cliente" | "stato">;

const COLUMNS: { key: ColumnKey; label: string; weight: number; sort: SortColumn | null; right?: boolean }[] = [
  { key: "cliente", label: "Cliente", weight: 19, sort: "cliente" },
  { key: "lavoro", label: "Lavoro", weight: 23, sort: null },
  { key: "mestiere", label: "Mestiere", weight: 13, sort: "mestiere" },
  { key: "dove", label: "Dove", weight: 14, sort: "dove" },
  { key: "ricevuta", label: "Ricevuta il", weight: 14, sort: "ricevuta" },
  { key: "quando", label: "Quando", weight: 20, sort: "quando" },
  { key: "stato", label: "Stato", weight: 16, sort: "stato" },
  { key: "pagamento", label: "Pagamento", weight: 15, sort: null },
  { key: "documento", label: "Fattura o ricevuta", weight: 15, sort: null },
  { key: "note", label: "Note", weight: 18, sort: null },
  { key: "aggiornato", label: "Ultimo aggiornamento", weight: 22, sort: "aggiornato" },
  { key: "documenti", label: "Documenti", weight: 16, sort: null },
  { key: "prezzo", label: "Prezzo", weight: 11, sort: "prezzo", right: true },
];
// Nel pannello nello stesso ordine della tabella.
const OPTIONAL_COLUMNS: OptionalColumn[] = ["lavoro", "mestiere", "dove", "ricevuta", "quando", "pagamento", "documento", "note", "aggiornato", "documenti", "prezzo"];
const DEFAULT_COLUMNS: Record<OptionalColumn, boolean> = {
  lavoro: true,
  dove: true,
  quando: true,
  prezzo: true,
  pagamento: false,
  note: false,
  ricevuta: false,
  mestiere: false,
  documento: false,
  // Scarica subito un documento dalla riga (Luca, 01/12/2026): accesa di serie.
  documenti: true,
  // Facoltativa e spenta di serie (Luca, 01/12/2026): ordinandola si vede cosa si è mosso per ultimo.
  aggiornato: false,
};
const COLUMNS_STORAGE_KEY = "richieste-colonne";

function readColumns(): Record<OptionalColumn, boolean> {
  try {
    const saved = typeof window !== "undefined" ? window.localStorage.getItem(COLUMNS_STORAGE_KEY) : null;
    if (!saved) return DEFAULT_COLUMNS;
    const parsed = JSON.parse(saved) as Partial<Record<OptionalColumn, unknown>>;
    return Object.fromEntries(OPTIONAL_COLUMNS.map((key) => [key, typeof parsed[key] === "boolean" ? parsed[key] : DEFAULT_COLUMNS[key]])) as Record<OptionalColumn, boolean>;
  } catch {
    return DEFAULT_COLUMNS;
  }
}

export function RequestListView({
  leads,
  stageOf,
  bookingOf,
  newsOf,
  openId,
  onToggle,
  renderCard,
  expandAll,
}: {
  leads: readonly ProfessionalLead[];
  stageOf: (lead: ProfessionalLead) => RequestStage;
  bookingOf: (lead: ProfessionalLead) => ProfessionalBooking | null;
  newsOf: (lead: ProfessionalLead) => RequestNews | null;
  openId: string | null;
  onToggle: (lead: ProfessionalLead) => void;
  renderCard: (lead: ProfessionalLead) => ReactNode;
  /** Con un filtro, una ricerca o una scheda scelta si aprono anche i gruppi chiusi di serie. */
  expandAll: boolean;
}) {
  const wide = useMediaQuery("(min-width: 801px)");
  const [toggled, setToggled] = useState<Partial<Record<ListGroupKey, boolean>>>({});
  const [sort, setSort] = useState<ColumnSort>(null);
  const [shownColumns, setShownColumns] = useState(readColumns);
  // Tante righe: per gruppo le prime 10 da telefono e 20 da computer, poi "Mostra altri".
  const [extra, setExtra] = useState<Partial<Record<ListGroupKey, number>>>({});
  const pageSize = wide ? 20 : 10;
  const wallNow = wallClockNow();

  const rows = leads.map((lead) => listRow(lead, stageOf(lead), bookingOf(lead), wallNow));
  const columns = COLUMNS.filter((column) => column.key === "cliente" || column.key === "stato" || shownColumns[column.key]);

  function pressColumn(column: SortColumn) {
    // Primo tocco crescente, secondo decrescente, terzo torna all'ordine di serie.
    // "Ultimo aggiornamento" parte dal più recente.
    const first = column === "aggiornato";
    setSort((current) => (current?.column !== column ? { column, descending: first } : current.descending === first ? { column, descending: !first } : null));
  }

  // Le righe caricate con le colonne che si vedono, tranne "Documenti" (docs/changelog/2026-12-01-elenco-in-excel.md).
  function exportCsv() {
    const csvColumns = columns.filter((column): column is (typeof columns)[number] & { key: CsvColumn } => column.key !== "documenti");
    const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });
    downloadTextFile(`richieste-e-lavori-${today}.csv`, listCsv(rows, csvColumns, sort));
  }

  function toggleColumn(key: OptionalColumn) {
    setShownColumns((current) => {
      const next = { ...current, [key]: !current[key] };
      try {
        window.localStorage.setItem(COLUMNS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Senza memoria del browser la scelta vale finché la pagina resta aperta.
      }
      // Una colonna nascosta non resta a ordinare l'elenco.
      const hidden = COLUMNS.find((column) => column.key === key)?.sort;
      if (!next[key] && hidden) setSort((s) => (s?.column === hidden ? null : s));
      return next;
    });
  }

  return (
    <div className={styles.groups}>
      {wide ? <ColumnsPicker shown={shownColumns} onToggle={toggleColumn} onExport={exportCsv} /> : null}
      {LIST_GROUPS.map((group) => {
        const groupRows = sortRows(
          rows.filter((row) => row.group === group.key),
          group.key,
          sort,
        );
        if (groupRows.length === 0) return null;
        const holdsOpenCard = groupRows.some((row) => row.lead.id === openId);
        const open = holdsOpenCard || (toggled[group.key] ?? (expandAll || !group.startsClosed));
        const bodyId = `gruppo-${group.key}`;
        const limit = pageSize + (extra[group.key] ?? 0);
        const openIndex = groupRows.findIndex((row) => row.lead.id === openId);
        // La scheda aperta (anche da un link nelle email) resta sempre in vista.
        const visibleRows = groupRows.slice(0, Math.max(limit, openIndex + 1));
        const hiddenCount = groupRows.length - visibleRows.length;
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
                  <RowsTable rows={visibleRows} columns={columns} sort={sort} onSort={pressColumn} openId={openId} onToggle={onToggle} renderCard={renderCard} newsOf={newsOf} />
                ) : (
                  <RowsList rows={visibleRows} group={group.key} openId={openId} onToggle={onToggle} renderCard={renderCard} newsOf={newsOf} />
                )}
                {hiddenCount > 0 ? (
                  <button
                    type="button"
                    className={styles.moreRows}
                    onClick={() => setExtra((current) => ({ ...current, [group.key]: (current[group.key] ?? 0) + pageSize }))}
                  >
                    Mostra altri {Math.min(hiddenCount, pageSize)}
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

/** "Colonne": caselle per accendere e spegnere le colonne facoltative, scelta ricordata. */
function ColumnsPicker({ shown, onToggle, onExport }: { shown: Record<OptionalColumn, boolean>; onToggle: (key: OptionalColumn) => void; onExport: () => void }) {
  const [open, setOpen] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  // Si chiude con Esc o toccando fuori, come le altre tendine del sito.
  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    function onPointer(event: PointerEvent) {
      if (!barRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);
  return (
    <div className={styles.columnsBar} ref={barRef}>
      <button type="button" className={styles.columnsButton} title="Le righe caricate, con le colonne che vedi" onClick={onExport}>
        <Icon name="download" size={15} color="currentColor" strokeWidth={2} />
        Scarica in Excel
      </button>
      <button type="button" className={styles.columnsButton} aria-expanded={open} aria-controls="scelta-colonne" onClick={() => setOpen((v) => !v)}>
        <Icon name="sliders-horizontal" size={15} color="currentColor" strokeWidth={2} />
        Colonne
      </button>
      {open ? (
        <fieldset id="scelta-colonne" className={styles.columnsPanel}>
          <legend className={styles.columnsLegend}>Colonne da mostrare</legend>
          {OPTIONAL_COLUMNS.map((key) => (
            <label key={key} className={styles.columnsOption}>
              <input type="checkbox" checked={shown[key]} onChange={() => onToggle(key)} />
              {COLUMNS.find((column) => column.key === key)?.label}
            </label>
          ))}
          <span className={styles.columnsHint}>Cliente e Stato restano sempre.</span>
        </fieldset>
      ) : null}
    </div>
  );
}

/**
 * Etichetta accanto al nome, la stessa della scheda
 * (docs/changelog/2026-11-30-etichetta-cosa-e-successo.md): "Nuovo" solo da
 * rispondere, poi cosa è successo; mai su lavori annullati, terminati,
 * scaduti o chiusi.
 */
function NewMark({ row, news }: { row: ListRow; news: RequestNews | null }) {
  const lead = row.lead;
  const finished = lead.guidedRequest.withdrawnByClient || row.stage === "annullata" || row.stage === "completata" || row.stage === "scaduta" || row.stage === "chiusa";
  if (finished || !news) return null;
  return <span className={`${styles.newMark} ${news.needsAction ? styles.newMarkAction : ""}`}>{news.text}</span>;
}

const DEADLINE_COLOR = { urgent: "#B42318", normal: REQUEST_STAGE_STYLE.in_attesa.fg };

function RowsList({
  rows,
  group,
  openId,
  onToggle,
  renderCard,
  newsOf,
}: {
  rows: ListRow[];
  group: ListGroupKey;
  openId: string | null;
  onToggle: (lead: ProfessionalLead) => void;
  renderCard: (lead: ProfessionalLead) => ReactNode;
  newsOf: (lead: ProfessionalLead) => RequestNews | null;
}) {
  return (
    <ul className={styles.rowList}>
      {rows.map((row) => {
        const isOpen = row.lead.id === openId;
        const dot = group === "altre" || !row.tag.plain ? row.tag.fg : (LIST_GROUPS.find((g) => g.key === group)?.dot ?? row.tag.fg);
        // Prima quello che conta: etichetta, scadenza, pagamento online; poi quando e dove.
        const lead: { text: string; color: string }[] = [];
        if (!row.tag.plain) lead.push({ text: row.tag.label, color: row.tag.fg });
        if (row.deadline) lead.push({ text: row.deadline.label, color: row.deadline.urgent ? DEADLINE_COLOR.urgent : DEADLINE_COLOR.normal });
        if (row.paymentOnline && row.payment) lead.push({ text: row.payment, color: "inherit" });
        const meta = [row.when, row.city].filter(Boolean).join(" · ");
        return (
          <li key={row.lead.id} id={`request-${row.lead.id}`} className={styles.rowItem}>
            <button type="button" className={`${styles.row}${isOpen ? ` ${styles.rowOpen}` : ""}`} aria-expanded={isOpen} onClick={() => onToggle(row.lead)}>
              <span className={styles.rowDot} style={{ background: dot }} aria-hidden="true" />
              <span className={styles.rowMain}>
                <span className={styles.rowTop}>
                  <span className={styles.rowName}>
                    <span className={styles.rowNameText}>{row.clientName}</span>
                    <NewMark row={row} news={newsOf(row.lead)} />
                  </span>
                  {row.price ? <span className={styles.rowPrice}>{row.price}</span> : null}
                </span>
                <span className={styles.rowMeta} style={{ display: "block" }}>
                  {lead.map((part) => (
                    <span key={part.text}>
                      <span className={styles.rowMetaTag} style={{ color: part.color }}>
                        {part.text}
                      </span>
                      {" · "}
                    </span>
                  ))}
                  {meta}
                </span>
              </span>
              <span className={styles.rowChevron} aria-hidden="true">
                <Icon name={isOpen ? "chevron-down" : "chevron-right"} size={18} color="currentColor" />
              </span>
            </button>
            {isOpen ? <div className={styles.openCard}>{renderCard(row.lead)}</div> : null}
          </li>
        );
      })}
    </ul>
  );
}

function Cell({
  column,
  row,
  news,
  isOpen,
  onToggle,
  categoryColumn,
}: {
  column: ColumnKey;
  row: ListRow;
  news: RequestNews | null;
  isOpen: boolean;
  onToggle: () => void;
  /** Con la colonna Mestiere accesa il mestiere non si ripete sotto il lavoro. */
  categoryColumn: boolean;
}) {
  switch (column) {
    case "cliente":
      return (
        <td className={styles.cellName}>
          {/* Il comando per tastiera e lettore di schermo è il nome; il clic vale su tutta la riga. */}
          <button
            type="button"
            className={styles.nameButton}
            aria-expanded={isOpen}
            onClick={(event) => {
              event.stopPropagation();
              onToggle();
            }}
          >
            <span className={styles.cellWork}>{row.clientName}</span>
            <NewMark row={row} news={news} />
          </button>
        </td>
      );
    case "lavoro":
      return (
        <td>
          <span className={styles.cellWork} title={row.work}>
            {row.work}
          </span>
          {categoryColumn ? null : <span className={styles.cellSub}>{row.category}</span>}
        </td>
      );
    case "dove":
      return (
        <td>
          <span className={styles.cellWork}>{row.city || "—"}</span>
          <span className={styles.cellSub}>{row.online ? "Online" : "A domicilio"}</span>
        </td>
      );
    case "quando":
      return (
        <td>
          <span className={styles.cellWork} title={row.when}>
            {row.when}
          </span>
          {row.deadline ? (
            <span className={styles.cellSub} style={{ color: row.deadline.urgent ? DEADLINE_COLOR.urgent : DEADLINE_COLOR.normal, fontWeight: 700 }}>
              {row.deadline.label}
            </span>
          ) : null}
        </td>
      );
    case "stato":
      return (
        <td>
          <span className={styles.tag} style={{ color: row.tag.fg, background: row.tag.bg }} title={row.tag.label}>
            {row.tag.label}
          </span>
        </td>
      );
    case "mestiere":
      return (
        <td>
          <span className={styles.cellWork}>{row.category || "—"}</span>
        </td>
      );
    case "ricevuta":
      return (
        <td>
          <span className={styles.cellWork}>{row.received.date}</span>
          <span className={styles.cellSub}>{row.received.time}</span>
        </td>
      );
    case "aggiornato":
      return (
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
      );
    case "documento":
      return (
        <td>
          <span className={styles.cellWork} style={row.document?.toDo ? { color: DEADLINE_COLOR.normal, fontWeight: 700 } : undefined}>
            {row.document?.label ?? "—"}
          </span>
        </td>
      );
    case "pagamento":
      return (
        <td>
          <span className={styles.cellWork}>{row.payment ?? "—"}</span>
        </td>
      );
    case "documenti":
      return (
        <td>
          <DocumentsMenu bookingId={row.bookingId} quotes={row.lead.quote ? [{ id: row.lead.quote.id, businessName: "", label: "Il tuo preventivo" }] : []} />
        </td>
      );
    case "note":
      return (
        <td>
          <span className={styles.cellWork} title={row.note ?? undefined}>
            {row.note ?? "—"}
          </span>
        </td>
      );
    case "prezzo":
      return <td className={styles.cellPrice}>{row.price ?? "—"}</td>;
  }
}

function RowsTable({
  rows,
  columns,
  sort,
  onSort,
  openId,
  onToggle,
  renderCard,
  newsOf,
}: {
  rows: ListRow[];
  columns: typeof COLUMNS;
  sort: ColumnSort;
  onSort: (column: SortColumn) => void;
  openId: string | null;
  onToggle: (lead: ProfessionalLead) => void;
  renderCard: (lead: ProfessionalLead) => ReactNode;
  newsOf: (lead: ProfessionalLead) => RequestNews | null;
}) {
  const totalWeight = columns.reduce((sum, column) => sum + column.weight, 0);
  return (
    <table className={styles.table}>
      <colgroup>
        {columns.map((column) => (
          <col key={column.key} style={{ width: `${((column.weight / totalWeight) * 100).toFixed(2)}%` }} />
        ))}
      </colgroup>
      <thead>
        <tr>
          {columns.map((column) => {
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
          const isOpen = row.lead.id === openId;
          return [
            <tr key={row.lead.id} id={`request-${row.lead.id}`} className={`${styles.tableRow}${isOpen ? ` ${styles.tableRowOpen}` : ""}`} onClick={() => onToggle(row.lead)}>
              {columns.map((column) => (
                <Cell key={column.key} column={column.key} row={row} news={newsOf(row.lead)} isOpen={isOpen} onToggle={() => onToggle(row.lead)} categoryColumn={columns.some((c) => c.key === "mestiere")} />
              ))}
            </tr>,
            isOpen ? (
              <tr key={`${row.lead.id}-scheda`}>
                <td colSpan={columns.length} className={styles.cardCell}>
                  {renderCard(row.lead)}
                </td>
              </tr>
            ) : null,
          ];
        })}
      </tbody>
    </table>
  );
}

/**
 * Riga in fondo con lo storico: lavori finiti e fermi da più di 3 mesi, che
 * la pagina non scarica finché non servono (docs/changelog/2026-11-30-storico-a-pezzi.md).
 * Con una ricerca in corso propone di cercare anche lì.
 */
export function HistoryRow({
  remaining,
  pageSize,
  searching,
  loading,
  onLoad,
}: {
  remaining: number;
  pageSize: number;
  searching: boolean;
  loading: boolean;
  onLoad: (all: boolean) => void;
}) {
  if (remaining < 1) return null;
  return (
    <div className={styles.history} aria-live="polite">
      <span>
        {remaining === 1 ? "1 lavoro finito da più di 3 mesi" : `${remaining} lavori finiti da più di 3 mesi`}
      </span>
      <button type="button" className={styles.historyButton} disabled={loading} onClick={() => onLoad(searching)}>
        {loading ? "Carico…" : searching ? "Cerca anche lì" : `Mostra ${Math.min(pageSize, remaining)}`}
      </button>
    </div>
  );
}
