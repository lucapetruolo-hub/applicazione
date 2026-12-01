"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@professionisti/ui";
import type { JobDocumentsView } from "@professionisti/shared";
import { apiClient } from "@/lib/apiClient";
import { useAuth } from "@/lib/AuthContext";
import { downloadBlobFile } from "@/components/admin/adminUi";
import type { DocumentsQuote } from "@/components/JobDocumentsModal";
import styles from "./DocumentsMenu.module.css";

/**
 * Colonna "Documenti" della vista Elenco (Luca, 01/12/2026, per cliente e
 * professionista, docs/changelog/2026-12-01-colonna-documenti.md): un tocco
 * apre la tendina con i documenti già pronti e un altro li scarica. Stessi
 * documenti e stesse regole della finestra "Documenti" della scheda
 * (`JobDocumentsModal`): quelli del lavoro si chiedono al server solo
 * all'apertura, così l'elenco resta leggero.
 */

type Item = { key: string; label: string; fileName?: string; load?: () => Promise<Blob>; href?: string };

function slug(name: string): string {
  return `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}.pdf`;
}

/** Le voci da scaricare, con le regole di `JobDocumentsModal`. */
function itemsOf(token: string, quotes: DocumentsQuote[], view: JobDocumentsView | null): Item[] {
  const items: Item[] = quotes.map((quote) => ({
    key: `preventivo-${quote.id}`,
    label: quote.businessName ? `${quote.businessName}: ${quote.label}` : quote.label,
    fileName: `preventivo-${quote.businessName || "tuo"}`,
    load: () => apiClient.quotePdf(token, quote.id),
  }));
  if (!view) return items;
  const pro = view.audience === "PROFESSIONAL";
  if (view.clientDocument) {
    items.push(
      pro
        ? { key: "copia", label: `Apri: ${view.clientDocument.label}`, href: `/dashboard/documenti/cortesia/${view.bookingId}` }
        : { key: "copia", label: `Copia: ${view.clientDocument.label}`, fileName: `copia-${view.clientDocument.label}`, load: () => apiClient.jobDocumentCopyPdf(token, view.bookingId) },
    );
  }
  for (const movement of view.movements) {
    if (movement.invoice) {
      const invoice = movement.invoice;
      items.push({ key: `fattura-${invoice.id}`, label: `Fattura ${invoice.number}`, fileName: `fattura-${invoice.number}`, load: () => apiClient.documentsInvoicePdf(token, invoice.id) });
    }
  }
  if (pro) {
    if (view.movements.some((m) => m.fee)) items.push({ key: "trattenuta", label: "Avviso di trattenuta", fileName: "avviso-trattenuta", load: () => apiClient.jobFeesPdf(token, view.bookingId) });
    for (const month of view.statementMonths) {
      items.push({ key: `estratto-${month.month}`, label: `Estratto di ${month.label}`, fileName: `estratto-${month.month}`, load: () => apiClient.documentsStatementPdf(token, month.month) });
    }
  } else if (view.movements.length > 0) {
    items.push({ key: "pagamenti", label: "Riepilogo dei pagamenti", fileName: "riepilogo-pagamenti", load: () => apiClient.jobPaymentsPdf(token, view.bookingId) });
  }
  return items;
}

/** `fresh`: c'è un documento nuovo da scaricare (la copia del cliente), pallino sul pulsante finché non lo scarica. */
export function DocumentsMenu({ bookingId, quotes, fresh = false }: { bookingId: string | null; quotes: DocumentsQuote[]; fresh?: boolean }) {
  const token = useAuth().token ?? "";
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<JobDocumentsView | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [freshTaken, setFreshTaken] = useState(false);
  const showFresh = fresh && !freshTaken;
  const boxRef = useRef<HTMLSpanElement>(null);
  const panelRef = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  // Fissata allo schermo e messa in fondo alla pagina: i gruppi dell'elenco
  // tagliano quello che esce dai bordi arrotondati.
  const [place, setPlace] = useState<CSSProperties>({});

  // Si chiude con Esc o toccando fuori, come "Colonne".
  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      // Esc riporta il cursore sul pulsante: la tendina sta in fondo alla pagina.
      if (event.key === "Escape") {
        setOpen(false);
        if (panelRef.current?.contains(document.activeElement)) buttonRef.current?.focus();
      }
      // Tab oltre l'ultimo documento (o Maiusc+Tab prima del primo): si chiude e si prosegue dal pulsante.
      if (event.key === "Tab" && panelRef.current?.contains(document.activeElement)) {
        const items = [...panelRef.current.querySelectorAll<HTMLElement>("a, button:not(:disabled)")];
        const edge = event.shiftKey ? items[0] : items[items.length - 1];
        if (document.activeElement === edge) {
          setOpen(false);
          buttonRef.current?.focus();
        }
      }
    }
    function onPointer(event: PointerEvent) {
      const target = event.target as Node;
      if (boxRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
    }
    // Scorrendo la pagina la tendina resterebbe ferma: si chiude.
    function onMove(event: Event) {
      if (panelRef.current?.contains(event.target as Node)) return;
      setOpen(false);
    }
    // Chi usa la tastiera arriva subito al primo documento, anche quando arriva dopo dal server.
    if (!panelRef.current?.contains(document.activeElement)) panelRef.current?.querySelector<HTMLElement>("a, button:not(:disabled)")?.focus({ preventScroll: true });
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    window.addEventListener("scroll", onMove, true);
    window.addEventListener("resize", onMove);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
    };
    // `loading`: i documenti del lavoro arrivano dopo, il cursore va sul primo appena ci sono.
  }, [open, loading]);

  if (!bookingId && quotes.length === 0) return <span aria-hidden="true">—</span>;

  function toggle(button: HTMLElement) {
    const next = !open;
    if (next) {
      const rect = button.getBoundingClientRect();
      const right = Math.max(8, window.innerWidth - rect.right);
      // Vicino al fondo dello schermo si apre in su.
      setPlace(rect.bottom + 280 > window.innerHeight ? { bottom: window.innerHeight - rect.top + 6, right } : { top: rect.bottom + 6, right });
    }
    setOpen(next);
    setError(null);
    if (next && bookingId && !view && !loading) {
      setLoading(true);
      apiClient
        .jobDocuments(token, bookingId)
        .then(setView)
        .catch(() => setError("Non riusciamo a caricare i documenti: riprova tra poco."))
        .finally(() => setLoading(false));
    }
  }

  async function download(item: Item) {
    if (!item.load || !item.fileName) return;
    setBusyKey(item.key);
    setError(null);
    try {
      downloadBlobFile(slug(item.fileName), await item.load());
      if (item.key === "copia") setFreshTaken(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Non riusciamo a preparare il PDF: riprova tra poco.");
    } finally {
      setBusyKey(null);
    }
  }

  const items = itemsOf(token, quotes, view);
  return (
    // La riga apre la scheda al clic: qui dentro il clic resta alla tendina.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events
    <span ref={boxRef} className={styles.box} onClick={(event) => event.stopPropagation()}>
      {/* Solo icona: la colonna è stretta e l'intestazione dice già "Documenti". */}
      <button ref={buttonRef} type="button" className={styles.button} aria-label={showFresh ? "Documenti, nuovo documento da scaricare" : "Documenti"} title={showFresh ? "Nuovo documento da scaricare" : "Documenti"} aria-expanded={open} aria-haspopup="true" onClick={(event) => toggle(event.currentTarget)}>
        <Icon name="file-text" size={16} color="currentColor" />
        <Icon name="chevron-down" size={14} color="currentColor" />
        {showFresh ? <span className={styles.dot} aria-hidden="true" /> : null}
      </button>
      {open ? createPortal(
        // Anche fuori posto nella pagina, i clic risalgono a React come se fosse nella cella.
        <span ref={panelRef} className={styles.panel} style={place} role="group" aria-label="Documenti da scaricare">
          {items.map((item) =>
            item.href ? (
              <Link key={item.key} href={item.href} className={styles.item}>
                <Icon name="file-text" size={15} color="currentColor" />
                {item.label}
              </Link>
            ) : (
              <button key={item.key} type="button" className={styles.item} disabled={busyKey !== null} onClick={() => void download(item)}>
                <Icon name="download" size={15} color="currentColor" />
                {busyKey === item.key ? "Preparo il PDF…" : item.label}
                {item.key === "copia" && showFresh ? <span className={styles.newTag}>Nuovo</span> : null}
              </button>
            ),
          )}
          {loading ? <span className={styles.note}>Carico i documenti del lavoro…</span> : null}
          {!loading && items.length === 0 && !error ? <span className={styles.note}>Ancora nessun documento.</span> : null}
          {error ? (
            <span className={styles.error} role="alert">
              {error}
            </span>
          ) : null}
        </span>,
        document.body,
      ) : null}
    </span>
  );
}
