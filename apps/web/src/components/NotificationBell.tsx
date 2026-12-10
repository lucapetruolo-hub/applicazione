"use client";

import { useEffect, useRef, useState } from "react";
import Link from "@/components/IntentLink";
import { useRouter } from "next/navigation";
import { apiClient } from "@/lib/apiClient";
import { withNotificationMuted, type NotificationMuteTarget } from "@professionisti/shared";
import { Icon, brand } from "@professionisti/ui";
import { useAuth } from "@/lib/AuthContext";
import dynamic from "next/dynamic";
import { notificationDeepLink } from "@/lib/notificationSections";
import type { HistoryItem } from "./NotificationRows";
import { SkeletonBlock } from "./Skeleton";


/** Tempo per confermare "Elimina tutte" col secondo tocco. */
const DELETE_ALL_CONFIRM_MS = 4000;

function LoadingRows() {
  return (
    <div className="notif-loading" aria-label="Caricamento delle notifiche">
      {[0, 1, 2].map((i) => (
        <div key={i} className="notif-loading-row">
          <SkeletonBlock width={40} height={40} radius={12} />
          <div className="notif-loading-text">
            <SkeletonBlock width="40%" height={12} />
            <SkeletonBlock width="85%" height={14} />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Campanella dell'intestazione e pannello delle notifiche (docs/CHANGELOG.md
 * §316): stesso sistema del resto del sito (testo a 16 px, arrotondamento
 * 12, bianco pieno con ombra leggera). Sul telefono il pannello occupa la
 * larghezza dello schermo sotto l'intestazione. Si chiude toccando fuori o
 * con Esc, e il fuoco torna sulla campanella.
 */
// L'elenco con i testi di tutte le notifiche si scarica alla prima apertura
// (docs/changelog/2026-12-10-meno-javascript-comune.md); passando sopra la
// campanella o col fuoco parte già, così all'apertura di solito è pronto.
const loadRows = () => import("./NotificationRows");
const NotificationRows = dynamic(() => loadRows().then((m) => m.NotificationRows), { ssr: false, loading: () => <LoadingRows /> });

export function NotificationBell() {
  const { token, user, unreadCount, markNotificationsRead, notificationPrefs, setNotificationPrefs } = useAuth();
  /** Avviso appena spento dalla campanella, con "Annulla" (docs/changelog/2026-10-29-notifiche-sempre-attive-e-campanella.md). */
  const [muted, setMuted] = useState<{ target: NotificationMuteTarget; failed: boolean } | null>(null);
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [history, setHistory] = useState<HistoryItem[] | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const bellRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) setIsOpen(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    panelRef.current?.focus();
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
        bellRef.current?.focus();
      }
    }
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [isOpen]);

  useEffect(() => {
    if (!confirmDeleteAll) return;
    const timer = setTimeout(() => setConfirmDeleteAll(false), DELETE_ALL_CONFIRM_MS);
    return () => clearTimeout(timer);
  }, [confirmDeleteAll]);

  if (!token) return null;

  async function handleToggle() {
    const next = !isOpen;
    setIsOpen(next);
    setMuted(null);
    setConfirmDeleteAll(false);
    if (next) {
      setIsLoading(true);
      try {
        setHistory(await apiClient.notificationHistory(token as string));
      } catch {
        setHistory([]);
      } finally {
        setIsLoading(false);
      }
      if (unreadCount > 0) void markNotificationsRead();
    }
  }

  function handleItemClick(item: HistoryItem) {
    setIsOpen(false);
    const destination = notificationDeepLink(item.type, item.payload);
    if (destination) router.push(destination);
  }

  async function handleDelete(id: string) {
    setHistory((prev) => (prev ? prev.filter((item) => item.id !== id) : prev));
    try {
      await apiClient.deleteNotification(token as string, id);
    } catch {
      // Operazione non critica: se fallisce, la notifica ricompare alla prossima apertura.
    }
  }

  /**
   * "Non avvisarmi più di questi": spegne l'avviso su sito ed email (o
   * l'argomento, se non ha avvisi separati) e lo riaccende con "Annulla".
   */
  async function handleMute(target: NotificationMuteTarget, mute: boolean) {
    if (!notificationPrefs) return;
    const previous = notificationPrefs;
    setNotificationPrefs(withNotificationMuted(previous, target, mute));
    setMuted(mute ? { target, failed: false } : null);
    try {
      setNotificationPrefs(await apiClient.updateNotificationPreferences(token as string, withNotificationMuted(previous, target, mute)));
    } catch {
      setNotificationPrefs(previous);
      setMuted({ target, failed: true });
    }
  }

  /** Elimina tutte: il primo tocco chiede conferma, il secondo elimina. */
  async function handleDeleteAll() {
    if (!confirmDeleteAll) {
      setConfirmDeleteAll(true);
      return;
    }
    setConfirmDeleteAll(false);
    setHistory([]);
    try {
      await apiClient.deleteAllNotifications(token as string);
    } catch {
      // Come handleDelete: silenzioso, nessun blocco dell'interfaccia.
    }
  }

  const newCount = history ? history.filter((item) => item.readAt === null).length : 0;

  /** Toglie subito i pallini "Nuova" (§349); sul server sono già segnate lette all'apertura. */
  function handleMarkAllRead() {
    const now = new Date().toISOString();
    setHistory((prev) => (prev ? prev.map((item) => (item.readAt === null ? { ...item, readAt: now } : item)) : prev));
    void markNotificationsRead();
  }

  return (
    <div ref={containerRef} className="notif">
      <button
        ref={bellRef}
        type="button"
        className={`notif-bell${isOpen ? " is-open" : ""}`}
        onClick={handleToggle}
        onPointerEnter={() => void loadRows()}
        onFocus={() => void loadRows()}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-label={unreadCount > 0 ? `Notifiche, ${unreadCount} non lette` : "Notifiche"}
      >
        <Icon name="bell" size={22} color={brand.grafite} strokeWidth={1.75} />
        {unreadCount > 0 ? <span className="notif-badge">{unreadCount > 9 ? "9+" : unreadCount}</span> : null}
      </button>

      {isOpen ? (
        <div ref={panelRef} className="notif-panel" role="dialog" aria-label="Notifiche" tabIndex={-1}>
          <div className="notif-head">
            <span className="notif-title">Notifiche</span>
            {newCount > 0 ? <span className="notif-new">{newCount === 1 ? "1 nuova" : `${newCount} nuove`}</span> : null}
            {newCount > 0 ? (
              <button type="button" className="notif-clear" onClick={handleMarkAllRead}>
                Segna tutte come lette
              </button>
            ) : null}
            {history && history.length > 0 ? (
              <button type="button" className={`notif-clear${confirmDeleteAll ? " is-confirm" : ""}`} onClick={handleDeleteAll}>
                {confirmDeleteAll ? "Conferma" : "Elimina tutte"}
              </button>
            ) : null}
          </div>

          {muted ? (
            <div className={`notif-muted${muted.failed ? " is-error" : ""}`} role="status">
              <Icon name={muted.failed ? "triangle-alert" : "bell-off"} size={16} color={muted.failed ? brand.urgenza : brand.cianografiaScuro} />
              <span>
                {muted.failed ? (
                  "Non salvato: riprova."
                ) : (
                  <>
                    Non ti avvisiamo più di <strong>{muted.target.label}</strong>. Le trovi comunque qui.
                  </>
                )}
              </span>
              {!muted.failed ? (
                <button type="button" className="notif-clear" onClick={() => void handleMute(muted.target, false)}>
                  Annulla
                </button>
              ) : null}
            </div>
          ) : null}
          <div className="notif-list">
            {isLoading ? (
              <LoadingRows />
            ) : !history || history.length === 0 ? (
              <div className="notif-empty">
                <span className="notif-empty-icon" aria-hidden="true">
                  <Icon name="bell" size={22} color={brand.grafite70} strokeWidth={1.5} />
                </span>
                <span className="notif-empty-title">Nessuna notifica</span>
                <span className="notif-empty-text">Qui arrivano richieste, preventivi e messaggi.</span>
              </div>
            ) : (
              <NotificationRows
                history={history}
                isProfessional={!!user?.isProfessional}
                isAdmin={user?.role === "ADMIN"}
                canMute={Boolean(notificationPrefs)}
                onOpen={handleItemClick}
                onDelete={handleDelete}
                onMute={(target) => void handleMute(target, true)}
              />
            )}
          </div>

          <div className="notif-foot">
            <Link href="/account/notifiche" className="notif-settings" onClick={() => setIsOpen(false)}>
              <Icon name="sliders-horizontal" size={16} color={brand.cianografiaScuro} />
              Impostazioni notifiche
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
