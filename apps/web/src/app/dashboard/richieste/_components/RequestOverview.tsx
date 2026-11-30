"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import { formatAppointmentDate, wallClockNow, type ProfessionalBooking, type ProfessionalLead } from "@professionisti/shared";
import { Icon, type IconName } from "@professionisti/ui";
import { REQUEST_STAGE_STYLE, type RequestStage } from "@/lib/requestStage";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { LIST_GROUPS, isToClose, listRow, sortRows, type ColumnSort, type ListGroupKey, type ListRow, type SortColumn } from "./requestListModel";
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
): Record<TileKey, string | null> {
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
  return {
    da_quotare: join([urgent ? plural(urgent, "urgente", "urgenti") : null, changes ? plural(changes, "modifica", "modifiche") : null]),
    in_attesa: oldestSent ? `il più vecchio del ${new Date(oldestSent).toLocaleDateString("it-IT", { day: "numeric", month: "short", timeZone: "Europe/Rome" })}` : null,
    accettata: join([toClose ? `${toClose} da chiudere` : null, next ? `prossimo ${shortDay(next)}` : null]),
    completata: doneThisMonth ? `${doneThisMonth} in questo mese` : null,
  };
}

export function StatusTiles({
  counts,
  details,
  active,
  onSelect,
}: {
  counts: Record<string, number>;
  details: Record<TileKey, string | null>;
  active: string;
  onSelect: (key: TileKey | "tutte") => void;
}) {
  return (
    <div className={styles.tiles} role="group" aria-label="Lavori per stato">
      {TILES.map((tile) => {
        const count = counts[tile.key] ?? 0;
        const pressed = active === tile.key;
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
            {details[tile.key] ? <span className={styles.tileDetail}>{details[tile.key]}</span> : null}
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

const COLUMNS: { key: SortColumn | null; label: string; width: string; price?: boolean }[] = [
  { key: "cliente", label: "Cliente", width: "19%" },
  { key: null, label: "Lavoro", width: "23%" },
  { key: "dove", label: "Dove", width: "14%" },
  { key: "quando", label: "Quando", width: "20%" },
  { key: "stato", label: "Stato", width: "13%" },
  { key: "prezzo", label: "Prezzo", width: "11%", price: true },
];

export function RequestListView({
  leads,
  stageOf,
  bookingOf,
  unreadOf,
  openId,
  onToggle,
  renderCard,
  expandAll,
}: {
  leads: readonly ProfessionalLead[];
  stageOf: (lead: ProfessionalLead) => RequestStage;
  bookingOf: (lead: ProfessionalLead) => ProfessionalBooking | null;
  unreadOf: (lead: ProfessionalLead) => number;
  openId: string | null;
  onToggle: (lead: ProfessionalLead) => void;
  renderCard: (lead: ProfessionalLead) => ReactNode;
  /** Con un filtro, una ricerca o una scheda scelta si aprono anche i gruppi chiusi di serie. */
  expandAll: boolean;
}) {
  const wide = useMediaQuery("(min-width: 801px)");
  const [toggled, setToggled] = useState<Partial<Record<ListGroupKey, boolean>>>({});
  const [sort, setSort] = useState<ColumnSort>(null);
  const wallNow = wallClockNow();

  const rows = leads.map((lead) => listRow(lead, stageOf(lead), bookingOf(lead), wallNow));

  function pressColumn(column: SortColumn) {
    // Primo tocco crescente, secondo decrescente, terzo torna all'ordine di serie.
    setSort((current) => (current?.column !== column ? { column, descending: false } : !current.descending ? { column, descending: true } : null));
  }

  return (
    <div className={styles.groups}>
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
                  <RowsTable rows={groupRows} sort={sort} onSort={pressColumn} openId={openId} onToggle={onToggle} renderCard={renderCard} unreadOf={unreadOf} />
                ) : (
                  <RowsList rows={groupRows} group={group.key} openId={openId} onToggle={onToggle} renderCard={renderCard} unreadOf={unreadOf} />
                )}
              </div>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

function UnreadMark({ count }: { count: number }) {
  if (!count) return null;
  return <span className={styles.unread} role="img" aria-label={count === 1 ? "1 aggiornamento non letto" : `${count} aggiornamenti non letti`} />;
}

function RowsList({
  rows,
  group,
  openId,
  onToggle,
  renderCard,
  unreadOf,
}: {
  rows: ListRow[];
  group: ListGroupKey;
  openId: string | null;
  onToggle: (lead: ProfessionalLead) => void;
  renderCard: (lead: ProfessionalLead) => ReactNode;
  unreadOf: (lead: ProfessionalLead) => number;
}) {
  return (
    <ul className={styles.rowList}>
      {rows.map((row) => {
        const isOpen = row.lead.id === openId;
        const dot = group === "altre" || !row.tag.plain ? row.tag.fg : (LIST_GROUPS.find((g) => g.key === group)?.dot ?? row.tag.fg);
        const meta = [row.when, row.city].filter(Boolean).join(" · ");
        return (
          <li key={row.lead.id} id={`request-${row.lead.id}`} className={styles.rowItem}>
            <button type="button" className={`${styles.row}${isOpen ? ` ${styles.rowOpen}` : ""}`} aria-expanded={isOpen} onClick={() => onToggle(row.lead)}>
              <span className={styles.rowDot} style={{ background: dot }} aria-hidden="true" />
              <span className={styles.rowMain}>
                <span className={styles.rowTop}>
                  <span className={styles.rowName}>
                    <span className={styles.rowNameText}>{row.clientName}</span>
                    <UnreadMark count={unreadOf(row.lead)} />
                  </span>
                  {row.price ? <span className={styles.rowPrice}>{row.price}</span> : null}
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
            {isOpen ? <div className={styles.openCard}>{renderCard(row.lead)}</div> : null}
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
  unreadOf,
}: {
  rows: ListRow[];
  sort: ColumnSort;
  onSort: (column: SortColumn) => void;
  openId: string | null;
  onToggle: (lead: ProfessionalLead) => void;
  renderCard: (lead: ProfessionalLead) => ReactNode;
  unreadOf: (lead: ProfessionalLead) => number;
}) {
  return (
    <table className={styles.table}>
      <colgroup>
        {COLUMNS.map((column) => (
          <col key={column.label} style={{ width: column.width }} />
        ))}
      </colgroup>
      <thead>
        <tr>
          {COLUMNS.map((column) => {
            const sorted = column.key && sort?.column === column.key ? sort : null;
            return (
              <th
                key={column.label}
                scope="col"
                className={column.price ? styles.thPrice : undefined}
                aria-sort={sorted ? (sorted.descending ? "descending" : "ascending") : undefined}
              >
                {column.key ? (
                  <button type="button" className={styles.sortButton} onClick={() => onSort(column.key!)}>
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
              <td className={styles.cellName}>
                {/* Il comando per tastiera e lettore di schermo è il nome; il clic vale su tutta la riga. */}
                <button
                  type="button"
                  className={styles.nameButton}
                  aria-expanded={isOpen}
                  onClick={(event) => {
                    event.stopPropagation();
                    onToggle(row.lead);
                  }}
                >
                  <span className={styles.cellWork}>{row.clientName}</span>
                  <UnreadMark count={unreadOf(row.lead)} />
                </button>
              </td>
              <td>
                <span className={styles.cellWork} title={row.work}>
                  {row.work}
                </span>
                <span className={styles.cellSub}>{row.category}</span>
              </td>
              <td>
                <span className={styles.cellWork}>{row.city || "—"}</span>
                <span className={styles.cellSub}>{row.online ? "Online" : "A domicilio"}</span>
              </td>
              <td>
                <span className={styles.cellWork} title={row.when}>
                  {row.when}
                </span>
              </td>
              <td>
                <span className={styles.tag} style={{ color: row.tag.fg, background: row.tag.bg }}>
                  {row.tag.label}
                </span>
              </td>
              <td className={styles.cellPrice}>{row.price ?? "—"}</td>
            </tr>,
            isOpen ? (
              <tr key={`${row.lead.id}-scheda`}>
                <td colSpan={COLUMNS.length} className={styles.cardCell}>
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
