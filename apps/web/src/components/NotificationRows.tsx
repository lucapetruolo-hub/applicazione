"use client";

import { useRef, useState } from "react";
import { notificationMuteTarget, type NotificationMuteTarget } from "@professionisti/shared";
import { Icon, brand } from "@professionisti/ui";
import { notificationCopy } from "@/lib/notificationCopy";
import { notificationDeepLink } from "@/lib/notificationSections";
import { notificationTopicStyle } from "@/lib/notificationTopicStyle";

/**
 * Elenco della campanella, scaricato solo quando la si apre: i testi di tutte
 * le notifiche (`notificationCopy`) non servono a chi non la apre
 * (docs/changelog/2026-12-10-meno-javascript-comune.md).
 */
export type HistoryItem = { id: string; type: string; payload: unknown; createdAt: string; readAt: string | null };

const SWIPE_DELETE_THRESHOLD_PX = 70;

function timeAgo(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return "adesso";
  if (minutes < 60) return `${minutes} min fa`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? "ora" : "ore"} fa`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} ${days === 1 ? "giorno" : "giorni"} fa`;
  return new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "short" });
}

function groupByDay(items: HistoryItem[]): { label: string; items: HistoryItem[] }[] {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const startOfYesterday = new Date(startOfToday.getTime() - 86_400_000);
  const groups: { label: string; items: HistoryItem[] }[] = [
    { label: "Oggi", items: [] },
    { label: "Ieri", items: [] },
    { label: "Prima", items: [] },
  ];
  for (const item of items) {
    const t = new Date(item.createdAt).getTime();
    groups[t >= startOfToday.getTime() ? 0 : t >= startOfYesterday.getTime() ? 1 : 2]!.items.push(item);
  }
  return groups.filter((g) => g.items.length > 0);
}

/**
 * Riga di una notifica (docs/CHANGELOG.md §316). Si elimina con la "x"
 * (sempre visibile sul telefono, al passaggio del mouse sul computer) o
 * trascinandola di lato: lo swipe segue solo i gesti chiaramente
 * orizzontali e non chiama mai `preventDefault`, così lo scorrimento
 * verticale della lista resta intatto (stesso principio di
 * `CalendarShell.tsx`).
 */
function NotificationRow({
  item,
  isProfessional,
  muteTarget,
  onOpen,
  onDelete,
  onMute,
}: {
  item: HistoryItem;
  isProfessional: boolean;
  /** Cosa spegne "Non avvisarmi più di questi" (null se non si spegne). */
  muteTarget: NotificationMuteTarget | null;
  onOpen: (item: HistoryItem) => void;
  onDelete: (id: string) => void;
  onMute: (target: NotificationMuteTarget) => void;
}) {
  const [dragX, setDragX] = useState(0);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const draggingRef = useRef(false);

  const copy = notificationCopy(item.type, item.payload);
  const topic = notificationTopicStyle(item.type, isProfessional, item.payload);
  const isUnread = item.readAt === null;
  const destination = notificationDeepLink(item.type, item.payload);

  function handleTouchStart(e: React.TouchEvent) {
    const touch = e.touches[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
    draggingRef.current = false;
  }

  function handleTouchMove(e: React.TouchEvent) {
    const start = touchStartRef.current;
    const touch = e.touches[0];
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (!draggingRef.current && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      draggingRef.current = true;
    }
    if (draggingRef.current) setDragX(dx);
  }

  function handleTouchEnd() {
    if (draggingRef.current && Math.abs(dragX) > SWIPE_DELETE_THRESHOLD_PX) onDelete(item.id);
    setDragX(0);
    touchStartRef.current = null;
    draggingRef.current = false;
  }

  const body = (
    <>
      <span className="notif-row-icon" style={{ backgroundColor: topic.tint }} aria-hidden="true">
        <Icon name={topic.icon} size={18} color={topic.color} />
      </span>
      <span className="notif-row-text">
        <span className="notif-row-meta">
          <span className="notif-row-topic" style={{ color: topic.color }}>
            {topic.title}
          </span>
          <span className="notif-row-time">{timeAgo(item.createdAt)}</span>
          {isUnread ? <span className="notif-row-dot" aria-label="Nuova" /> : null}
        </span>
        <span className="notif-row-message">{copy.message}</span>
        {copy.lines && copy.lines.length > 0 ? (
          <span className="notif-row-lines">
            {copy.lines.map((line, index) => (
              <span key={index} className="notif-row-line">
                {line}
              </span>
            ))}
          </span>
        ) : null}
      </span>
    </>
  );

  return (
    <li
      className={`notif-row${isUnread ? " is-unread" : ""}${muteTarget ? " has-mute" : ""}`}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      style={{
        transform: dragX !== 0 ? `translateX(${dragX}px)` : undefined,
        transition: dragX === 0 ? "transform 150ms ease" : undefined,
      }}
    >
      {destination ? (
        <button type="button" className="notif-row-main" onClick={() => onOpen(item)}>
          {body}
        </button>
      ) : (
        <div className="notif-row-main">{body}</div>
      )}
      <button type="button" className="notif-row-delete" onClick={() => onDelete(item.id)} aria-label="Elimina questa notifica">
        <Icon name="x" size={16} color={brand.grafite70} />
      </button>
      {muteTarget ? (
        <button
          type="button"
          className="notif-row-mute"
          onClick={() => onMute(muteTarget)}
          aria-label={`Non avvisarmi più di: ${muteTarget.label}`}
          title={`Non avvisarmi più di: ${muteTarget.label}`}
        >
          <Icon name="bell-off" size={16} color={brand.grafite70} />
        </button>
      ) : null}
    </li>
  );
}


export function NotificationRows({
  history,
  isProfessional,
  isAdmin,
  canMute,
  onOpen,
  onDelete,
  onMute,
}: {
  history: HistoryItem[];
  isProfessional: boolean;
  isAdmin: boolean;
  /** Preferenze già caricate: senza, niente "Non avvisarmi più". */
  canMute: boolean;
  onOpen: (item: HistoryItem) => void;
  onDelete: (id: string) => void;
  onMute: (target: NotificationMuteTarget) => void;
}) {
  return groupByDay(history).map((group) => (
    <section key={group.label} aria-label={group.label}>
      <h3 className="notif-group">{group.label}</h3>
      <ul className="notif-rows">
        {group.items.map((item) => (
          <NotificationRow
            key={item.id}
            item={item}
            isProfessional={isProfessional}
            muteTarget={canMute ? notificationMuteTarget(item.type, isProfessional ? "professional" : "client", isAdmin) : null}
            onOpen={onOpen}
            onDelete={onDelete}
            onMute={onMute}
          />
        ))}
      </ul>
    </section>
  ));
}
