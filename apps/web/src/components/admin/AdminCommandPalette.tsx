"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { AdminRoleName, AdminSearchResult } from "@professionisti/api-client";
import { adminCan, adminPersonName, CONTENT_REPORT_TARGET_LABEL, isClosedAccountEmail } from "@professionisti/shared";
import { adminApiClient } from "@/lib/adminApiClient";
import { ADMIN_NAV_ITEMS } from "./AdminNav";
import { closeOnBackdrop } from "@/lib/closeOnBackdrop";

type Item = { key: string; title: string; subtitle?: string; href: string; group: string };

/**
 * Ricerca globale del pannello (⌘K / Ctrl+K, docs/CHANGELOG.md §145), come
 * in Linear o Stripe: sezioni del pannello, utenti (email, nome, attività),
 * lavori (codice L-XXXXXX) e segnalazioni (motivo), navigabili con frecce e Invio.
 */
export function AdminCommandPalette({
  open,
  onClose,
  token,
  adminRoles,
}: {
  open: boolean;
  onClose: () => void;
  token: string;
  adminRoles: AdminRoleName[];
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  // Risultati insieme alla ricerca da cui arrivano: valgono solo per quella.
  const [answer, setAnswer] = useState<{ query: string; results: AdminSearchResult | null } | null>(null);
  const results = open && answer?.query === q.trim() ? answer.results : null;
  const [active, setActive] = useState(0);

  // A ogni apertura si riparte da vuoto.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setQ("");
      setAnswer(null);
      setActive(0);
    }
  }
  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 0);
  }, [open]);

  useEffect(() => {
    const query = q.trim();
    if (!open || query.length < 2) return;
    const handle = setTimeout(() => {
      adminApiClient
        .adminSearch(token, query)
        .then((found) => setAnswer({ query, results: found }))
        .catch(() => setAnswer({ query, results: null }));
    }, 200);
    return () => clearTimeout(handle);
  }, [q, open, token]);

  const items: Item[] = useMemo(() => {
    const query = q.trim().toLowerCase();
    const pages = ADMIN_NAV_ITEMS.filter((item) => adminCan(adminRoles, item.scope))
      .filter((item) => !query || item.label.toLowerCase().includes(query))
      .map((item) => ({ key: `page-${item.href}`, title: item.label, href: item.href, group: "Sezioni" }));
    const users = (results?.users ?? []).map((u) => ({
      key: `user-${u.id}`,
      title: adminPersonName(u),
      // Mai l'email finta di un account chiuso: si dice quando è stato chiuso.
      subtitle: [isClosedAccountEmail(u.email) ? null : u.email, u.suspendedAt ? "sospeso" : u.deletedAt ? `account chiuso il ${new Date(u.deletedAt).toLocaleDateString("it-IT", { timeZone: "Europe/Rome", day: "numeric", month: "short", year: "numeric" })}` : null]
        .filter(Boolean)
        .join(" · "),
      href: `/admin/utenti/${u.id}`,
      group: "Utenti",
    }));
    const reports = adminCan(adminRoles, "MODERATION")
      ? (results?.reports ?? []).map((r) => ({
          key: `report-${r.id}`,
          title: r.reason,
          subtitle: `${CONTENT_REPORT_TARGET_LABEL[r.targetType]} · ${r.status === "OPEN" ? "da gestire" : "decisa"}`,
          href: `/admin/segnalazioni?vista=${r.status === "OPEN" ? "da-gestire" : "archivio"}`,
          group: "Segnalazioni",
        }))
      : [];
    // Codice lavoro di estratto e fatture (L-XXXXXX): si apre coi suoi documenti.
    const jobs = (results?.jobs ?? []).map((j) => ({
      key: `job-${j.bookingId}`,
      title: `Lavoro ${j.code}`,
      subtitle: [j.category, j.client, j.professional, new Date(j.scheduledAt).toLocaleDateString("it-IT", { timeZone: "Europe/Rome", day: "numeric", month: "short", year: "numeric" })].filter(Boolean).join(" · "),
      href: `/admin/documenti-clienti?lavoro=${j.bookingId}`,
      group: "Lavori",
    }));
    return [...pages, ...jobs, ...users, ...reports];
  }, [q, results, adminRoles]);

  // Elenco cambiato: si riparte dalla prima voce.
  const [itemsCount, setItemsCount] = useState(items.length);
  if (items.length !== itemsCount) {
    setItemsCount(items.length);
    setActive(0);
  }

  if (!open) return null;

  function go(item: Item | undefined) {
    if (!item) return;
    onClose();
    router.push(item.href);
  }

  return (
    <div className="admin-palette-backdrop" role="presentation" onMouseDown={closeOnBackdrop(onClose)}>
      <div className="admin-palette" role="dialog" aria-modal="true" aria-label="Cerca nel pannello">
        <input aria-label="Cerca nel pannello"
          ref={inputRef}
          // La palette si apre apposta per scrivere: il fuoco va subito al campo.
          // eslint-disable-next-line jsx-a11y/no-autofocus
          autoFocus
          className="admin-palette-input"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Cerca utenti, codice lavoro, segnalazioni, sezioni…"
          onKeyDown={(e) => {
            if (e.key === "Escape") onClose();
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((i) => Math.min(items.length - 1, i + 1));
            }
            if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((i) => Math.max(0, i - 1));
            }
            if (e.key === "Enter") go(items[active]);
          }}
        />
        <div className="admin-palette-list" role="listbox">
          {items.length === 0 ? (
            <div className="admin-palette-empty">{q.trim().length < 2 ? "Scrivi almeno 2 lettere per cercare utenti, lavori (L-XXXXXX) e segnalazioni." : "Nessun risultato."}</div>
          ) : (
            items.map((item, index) => (
              <div key={item.key}>
                {index === 0 || items[index - 1]?.group !== item.group ? <div className="admin-palette-group">{item.group}</div> : null}
                <button
                  type="button"
                  role="option"
                  aria-selected={index === active}
                  className={`admin-palette-item${index === active ? " is-active" : ""}`}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => go(item)}
                >
                  <span className="admin-palette-title">{item.title}</span>
                  {item.subtitle ? <span className="admin-palette-subtitle">{item.subtitle}</span> : null}
                </button>
              </div>
            ))
          )}
        </div>
        <div className="admin-palette-hint">↑↓ per muoverti · Invio per aprire · Esc per chiudere</div>
      </div>
    </div>
  );
}
