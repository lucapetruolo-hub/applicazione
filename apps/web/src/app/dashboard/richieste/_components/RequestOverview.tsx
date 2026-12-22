"use client";

import type { RequestNews } from "@/lib/requestNewsLabel";
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { formatAppointmentDate, wallClockNow, type ProfessionalBooking, type ProfessionalLead, type RequestListLayout } from "@professionisti/shared";
import { Icon, type IconName } from "@professionisti/ui";
import { REQUEST_STAGE_STYLE, type RequestStage } from "@/lib/requestStage";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { useAuth } from "@/lib/AuthContext";
import { apiClient } from "@/lib/apiClient";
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
      // Il giorno del lavoro (con "Lavoro terminato" in anticipo diventa oggi), non
      // l'ultima modifica: un lavoro di ottobre toccato a dicembre contava "in questo
      // mese" (docs/changelog/2026-12-17-pagine-che-si-capiscono.md).
      const doneMonth = new Date(booking.scheduledEndAt ?? booking.scheduledAt).toLocaleDateString("it-IT", { month: "numeric", year: "numeric", timeZone: "Europe/Rome" });
      if (doneMonth === month) doneThisMonth += 1;
    }
  }
  const join = (parts: (string | null)[]) => parts.filter(Boolean).join(" · ") || null;
  const details: Record<TileKey, string | null> = {
    da_quotare: join([urgent ? plural(urgent, "urgente", "urgenti") : null, // Stesse parole dell'etichetta "Altra data dal cliente" (docs/glossario.md); "1 modifica" non diceva di cosa.
      changes ? plural(changes, "altra data dal cliente", "altre date dai clienti") : null]),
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
  // Annullate e chiuse non hanno un riquadro loro: lo si dice qui, o la somma degli altri quattro non torna.
  const closed = (counts.annullata ?? 0) + (counts.scaduta ?? 0);
  return (
    <div className={styles.tiles} role="group" aria-label="Lavori per stato">
      {/* "Tutte" di nuovo in vista (Luca, 22/12/2026, docs/changelog/2026-12-22-riquadro-tutte.md):
          ritoccare il riquadro scelto per tornare indietro non lo capiva nessuno. */}
      <button
        type="button"
        className={`${styles.tile} ${styles.tileAll}${active === "tutte" ? ` ${styles.tileActive}` : ""}`}
        style={{ "--tile-color": "var(--c-cianografiaPieno, #1e6b6e)" } as CSSProperties}
        aria-pressed={active === "tutte"}
        onClick={() => onSelect("tutte")}
      >
        <span className={styles.tileNumber}>{counts.tutte ?? 0}</span>
        <span className={styles.tileLabel}>Tutte</span>
        {closed ? <span className={styles.tileDetail}>{`anche ${plural(closed, "annullata o chiusa", "annullate o chiuse")}`}</span> : null}
      </button>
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
            // Anche toccare di nuovo il riquadro scelto torna a tutte le richieste.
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

function parseColumns(saved: unknown): Record<OptionalColumn, boolean> {
  if (!saved || typeof saved !== "object") return DEFAULT_COLUMNS;
  const parsed = saved as Partial<Record<OptionalColumn, unknown>>;
  return Object.fromEntries(OPTIONAL_COLUMNS.map((key) => [key, typeof parsed[key] === "boolean" ? parsed[key] : DEFAULT_COLUMNS[key]])) as Record<OptionalColumn, boolean>;
}

/**
 * Ordine e larghezza delle colonne (Luca, 01/12/2026,
 * docs/changelog/2026-12-01-colonne-ordine-larghezza.md): Cliente resta la
 * prima, le altre si spostano con le frecce del menu "Colonne"; le larghezze
 * sono pesi come in `COLUMNS`, cambiati trascinando il bordo dell'intestazione.
 * Salvate sull'account, così sono uguali su ogni computer, e anche nel browser
 * come riserva (docs/changelog/2026-12-01-colonne-sul-conto.md);
 * "Ripristina" torna a tutto di serie.
 */
type MovableColumn = Exclude<ColumnKey, "cliente">;
const DEFAULT_ORDER: MovableColumn[] = COLUMNS.map((column) => column.key).filter((key): key is MovableColumn => key !== "cliente");
const ORDER_STORAGE_KEY = "richieste-colonne-ordine";
const WIDTHS_STORAGE_KEY = "richieste-colonne-larghezze";
/** Una colonna non scende sotto i 80 px trascinando (né sotto questo peso in quello che si è salvato). */
const MIN_COLUMN_PX = 80;
const MIN_WEIGHT = 3;
/** Il salvataggio sull'account parte quando si smette di trascinare o di cliccare. */
const ACCOUNT_SAVE_DELAY_MS = 700;

function readStored(key: string): unknown {
  try {
    const saved = typeof window !== "undefined" ? window.localStorage.getItem(key) : null;
    return saved ? (JSON.parse(saved) as unknown) : null;
  } catch {
    return null;
  }
}

function writeStored(key: string, value: unknown) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Senza memoria del browser la scelta resta sull'account o vale finché la pagina resta aperta.
  }
}

/** L'ordine salvato, con in fondo le colonne nuove che non conosceva e senza quelle tolte. */
function parseOrder(saved: unknown): MovableColumn[] {
  if (!Array.isArray(saved)) return DEFAULT_ORDER;
  const known = saved.filter((key): key is MovableColumn => typeof key === "string" && (DEFAULT_ORDER as string[]).includes(key));
  const unique = [...new Set(known)];
  return [...unique, ...DEFAULT_ORDER.filter((key) => !unique.includes(key))];
}

function parseWidths(saved: unknown): Partial<Record<ColumnKey, number>> {
  if (!saved || typeof saved !== "object") return {};
  return Object.fromEntries(
    Object.entries(saved as Record<string, unknown>).filter(
      ([key, value]) => COLUMNS.some((column) => column.key === key) && typeof value === "number" && Number.isFinite(value) && value >= MIN_WEIGHT && value <= 200,
    ),
  ) as Partial<Record<ColumnKey, number>>;
}

type Layout = { shown: Record<OptionalColumn, boolean>; order: MovableColumn[]; widths: Partial<Record<ColumnKey, number>> };
const DEFAULT_LAYOUT: Layout = { shown: DEFAULT_COLUMNS, order: DEFAULT_ORDER, widths: {} };

function parseLayout(saved: { shown?: unknown; order?: unknown; widths?: unknown }): Layout {
  return { shown: parseColumns(saved.shown), order: parseOrder(saved.order), widths: parseWidths(saved.widths) };
}

function readLocalLayout(): Layout {
  return parseLayout({ shown: readStored(COLUMNS_STORAGE_KEY), order: readStored(ORDER_STORAGE_KEY), widths: readStored(WIDTHS_STORAGE_KEY) });
}

function isDefaultLayout(layout: Layout): boolean {
  return JSON.stringify(layout) === JSON.stringify(DEFAULT_LAYOUT);
}

function writeLocalLayout(layout: Layout) {
  const plain = isDefaultLayout(layout);
  writeStored(COLUMNS_STORAGE_KEY, plain ? null : layout.shown);
  writeStored(ORDER_STORAGE_KEY, plain ? null : layout.order);
  writeStored(WIDTHS_STORAGE_KEY, plain || Object.keys(layout.widths).length === 0 ? null : layout.widths);
}

function accountLayout(layout: Layout): RequestListLayout | null {
  return isDefaultLayout(layout) ? null : { shown: layout.shown, order: layout.order, widths: layout.widths };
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
  const [layout, setLayout] = useState(readLocalLayout);
  const { shown: shownColumns, order, widths } = layout;
  const { user, token } = useAuth();
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Le colonne salvate sull'account vincono su quelle del browser; se l'account non ne ha ancora,
  // ci va la scelta fatta prima su questo computer (docs/changelog/2026-12-01-colonne-sul-conto.md).
  const savedOnAccount = user ? JSON.stringify(user.requestListLayout ?? null) : undefined;
  const [appliedFromAccount, setAppliedFromAccount] = useState<string | undefined>(undefined);
  if (savedOnAccount !== undefined && savedOnAccount !== appliedFromAccount) {
    setAppliedFromAccount(savedOnAccount);
    const saved = JSON.parse(savedOnAccount) as RequestListLayout | null;
    if (saved) setLayout(parseLayout(saved));
  }
  useEffect(() => {
    if (savedOnAccount === undefined || !token) return;
    const saved = JSON.parse(savedOnAccount) as RequestListLayout | null;
    if (saved) {
      writeLocalLayout(parseLayout(saved));
      return;
    }
    const local = accountLayout(readLocalLayout());
    if (local) apiClient.updatePreferences(token, { requestListLayout: local }).catch(() => {});
  }, [savedOnAccount, token]);
  useEffect(() => () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
  }, []);
  // Tante righe: per gruppo le prime 10 da telefono e 20 da computer, poi "Mostra altri".
  const [extra, setExtra] = useState<Partial<Record<ListGroupKey, number>>>({});
  const pageSize = wide ? 20 : 10;
  const wallNow = wallClockNow();

  const rows = leads.map((lead) => listRow(lead, stageOf(lead), bookingOf(lead), wallNow));
  const columns = [COLUMNS[0]!, ...order.map((key) => COLUMNS.find((column) => column.key === key)!)]
    .filter((column) => column.key === "cliente" || column.key === "stato" || shownColumns[column.key])
    .map((column) => ({ ...column, weight: widths[column.key] ?? column.weight }));

  function pressColumn(column: SortColumn) {
    // Primo tocco crescente, secondo decrescente, terzo torna all'ordine di serie.
    // "Ultimo aggiornamento" parte dal più recente.
    const first = column === "aggiornato";
    setSort((current) => (current?.column !== column ? { column, descending: first } : current.descending === first ? { column, descending: !first } : null));
  }

  /** Cambia le colonne: subito su questo computer, poco dopo sull'account. */
  function changeLayout(next: Layout) {
    setLayout(next);
    writeLocalLayout(next);
    if (!token) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      apiClient.updatePreferences(token, { requestListLayout: accountLayout(next) }).catch(() => {});
    }, ACCOUNT_SAVE_DELAY_MS);
  }

  function moveColumn(key: MovableColumn, step: -1 | 1) {
    const from = order.indexOf(key);
    const to = from + step;
    if (from < 0 || to < 0 || to >= order.length) return;
    const next = [...order];
    [next[from], next[to]] = [next[to]!, next[from]!];
    changeLayout({ ...layout, order: next });
  }

  /** Nuovi pesi di due colonne vicine (il trascinamento sposta il confine, il totale resta). */
  function resizeColumns(next: Partial<Record<ColumnKey, number>>) {
    changeLayout({ ...layout, widths: { ...widths, ...next } });
  }

  /** Doppio clic sul bordo: la colonna torna alla sua misura. */
  function resetWidth(key: ColumnKey) {
    const { [key]: _removed, ...rest } = widths;
    changeLayout({ ...layout, widths: rest });
  }

  function resetLayout() {
    changeLayout(DEFAULT_LAYOUT);
    setSort(null);
  }

  // Le righe caricate con le colonne che si vedono, tranne "Documenti" (docs/changelog/2026-12-01-elenco-in-excel.md).
  function exportCsv() {
    const csvColumns = columns.filter((column): column is (typeof columns)[number] & { key: CsvColumn } => column.key !== "documenti");
    const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Rome" });
    downloadTextFile(`richieste-e-lavori-${today}.csv`, listCsv(rows, csvColumns, sort));
  }

  function toggleColumn(key: OptionalColumn) {
    const next = { ...shownColumns, [key]: !shownColumns[key] };
    changeLayout({ ...layout, shown: next });
    // Una colonna nascosta non resta a ordinare l'elenco.
    const hidden = COLUMNS.find((column) => column.key === key)?.sort;
    if (!next[key] && hidden) setSort((s) => (s?.column === hidden ? null : s));
  }

  return (
    <div className={styles.groups}>
      {wide ? <ColumnsPicker shown={shownColumns} order={order} onToggle={toggleColumn} onMove={moveColumn} onReset={resetLayout} onExport={exportCsv} /> : null}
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
                  <RowsTable rows={visibleRows} columns={columns} sort={sort} onSort={pressColumn} onResize={resizeColumns} onResetWidth={resetWidth} openId={openId} onToggle={onToggle} renderCard={renderCard} newsOf={newsOf} />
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
function ColumnsPicker({
  shown,
  order,
  onToggle,
  onMove,
  onReset,
  onExport,
}: {
  shown: Record<OptionalColumn, boolean>;
  order: MovableColumn[];
  onToggle: (key: OptionalColumn) => void;
  onMove: (key: MovableColumn, step: -1 | 1) => void;
  onReset: () => void;
  onExport: () => void;
}) {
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
          {order.map((key, index) => {
            const label = COLUMNS.find((column) => column.key === key)?.label ?? key;
            return (
              <div key={key} className={styles.columnsRow}>
                <label className={styles.columnsOption}>
                  {key === "stato" ? <input type="checkbox" checked disabled title="Sempre visibile" /> : <input type="checkbox" checked={shown[key]} onChange={() => onToggle(key)} />}
                  {label}
                </label>
                <span className={styles.columnsMove}>
                  <button type="button" className={styles.moveButton} aria-label={`Sposta ${label} più a sinistra`} disabled={index === 0} onClick={() => onMove(key, -1)}>
                    <Icon name="arrow-up" size={15} color="currentColor" strokeWidth={2.25} />
                  </button>
                  <button type="button" className={styles.moveButton} aria-label={`Sposta ${label} più a destra`} disabled={index === order.length - 1} onClick={() => onMove(key, 1)}>
                    <Icon name="arrow-down" size={15} color="currentColor" strokeWidth={2.25} />
                  </button>
                </span>
              </div>
            );
          })}
          <span className={styles.columnsHint}>Cliente resta la prima e Stato si vede sempre. La larghezza si cambia trascinando il bordo dell&apos;intestazione.</span>
          <button type="button" className={styles.resetButton} onClick={onReset}>
            <Icon name="rotate-ccw" size={15} color="currentColor" strokeWidth={2} />
            Ripristina
          </button>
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
                    <span className={styles.rowNameText}>{row.title}</span>
                    <NewMark row={row} news={newsOf(row.lead)} />
                  </span>
                  {row.price ? <span className={`${styles.rowPrice}${row.stage === "annullata" ? ` ${styles.priceCanceled}` : ""}`}>{row.price}</span> : null}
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
          <span className={styles.cellClamp} title={row.when}>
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
      return <td className={`${styles.cellPrice}${row.stage === "annullata" ? ` ${styles.priceCanceled}` : ""}`}>{row.price ?? "—"}</td>;
  }
}

function RowsTable({
  rows,
  columns,
  sort,
  onSort,
  onResize,
  onResetWidth,
  openId,
  onToggle,
  renderCard,
  newsOf,
}: {
  rows: ListRow[];
  columns: typeof COLUMNS;
  sort: ColumnSort;
  onSort: (column: SortColumn) => void;
  onResize: (next: Partial<Record<ColumnKey, number>>) => void;
  onResetWidth: (key: ColumnKey) => void;
  openId: string | null;
  onToggle: (lead: ProfessionalLead) => void;
  renderCard: (lead: ProfessionalLead) => ReactNode;
  newsOf: (lead: ProfessionalLead) => RequestNews | null;
}) {
  const totalWeight = columns.reduce((sum, column) => sum + column.weight, 0);
  const tableRef = useRef<HTMLTableElement>(null);

  /** Il peso che corrisponde a `MIN_COLUMN_PX` con la tabella larga com'è adesso. */
  function minWeight(): number {
    const tableWidth = tableRef.current?.getBoundingClientRect().width || 1000;
    return (MIN_COLUMN_PX / tableWidth) * totalWeight;
  }

  /** Il confine tra la colonna `index` e la successiva, a `leftWeight` (il totale dei due resta uguale). */
  function setBoundary(index: number, startLeft: number, startRight: number, leftWeight: number, min: number) {
    const pair = startLeft + startRight;
    // Una colonna già sotto il minimo (tabella con tante colonne) non si stringe di più, ma l'altra sì.
    const nextLeft = Math.min(Math.max(leftWeight, Math.min(min, startLeft)), pair - Math.min(min, startRight));
    onResize({ [columns[index]!.key]: Math.round(nextLeft * 10) / 10, [columns[index + 1]!.key]: Math.round((pair - nextLeft) * 10) / 10 });
  }

  /** Frecce da tastiera: un passo di circa 1/100 della tabella. */
  function shift(index: number, delta: number) {
    const left = columns[index]!;
    const right = columns[index + 1]!;
    setBoundary(index, left.weight, right.weight, left.weight + (delta * totalWeight) / 100, minWeight());
  }

  function startDrag(event: ReactPointerEvent<HTMLSpanElement>, index: number) {
    event.preventDefault();
    event.stopPropagation();
    const tableWidth = tableRef.current?.getBoundingClientRect().width ?? 1;
    const startX = event.clientX;
    const left = columns[index]!;
    const right = columns[index + 1]!;
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const min = (MIN_COLUMN_PX / tableWidth) * totalWeight;
    function onMove(move: PointerEvent) {
      setBoundary(index, left.weight, right.weight, left.weight + ((move.clientX - startX) / tableWidth) * totalWeight, min);
    }
    function onUp() {
      handle.removeEventListener("pointermove", onMove);
      handle.removeEventListener("pointerup", onUp);
      handle.removeEventListener("pointercancel", onUp);
    }
    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("pointerup", onUp);
    handle.addEventListener("pointercancel", onUp);
  }

  return (
    <table ref={tableRef} className={styles.table}>
      <colgroup>
        {columns.map((column) => (
          <col key={column.key} style={{ width: `${((column.weight / totalWeight) * 100).toFixed(2)}%` }} />
        ))}
      </colgroup>
      <thead>
        <tr>
          {columns.map((column, index) => {
            const sorted = column.sort && sort?.column === column.sort ? sort : null;
            const share = Math.round((column.weight / totalWeight) * 100);
            return (
              <th key={column.key} scope="col" className={`${styles.th}${column.right ? ` ${styles.thPrice}` : ""}`} aria-sort={sorted ? (sorted.descending ? "descending" : "ascending") : undefined}>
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
                {index < columns.length - 1 ? (
                  // Bordo da trascinare (come in Excel): doppio clic torna alla misura di serie, frecce da tastiera.
                  // Un separatore che si sposta è un controllo per ARIA (role="separator" con tabIndex e valore).
                  /* eslint-disable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex */
                  <span
                    role="separator"
                    tabIndex={0}
                    aria-orientation="vertical"
                    aria-label={`Larghezza di ${column.label}`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={share}
                    aria-valuetext={`${share} per cento`}
                    title="Trascina per cambiare la larghezza, doppio clic per tornare com'era"
                    className={styles.resizeHandle}
                    onPointerDown={(event) => startDrag(event, index)}
                    onClick={(event) => event.stopPropagation()}
                    onDoubleClick={() => onResetWidth(column.key)}
                    onKeyDown={(event) => {
                      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                        event.preventDefault();
                        shift(index, event.key === "ArrowRight" ? 1 : -1);
                      }
                    }}
                  />
                ) : /* eslint-enable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex */ null}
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
