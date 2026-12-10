"use client";

import { useState } from "react";
import { apiClient } from "@/lib/apiClient";

/**
 * "I lavori di più giorni occupano i miei orari" (decisione di Luca del 9/12,
 * docs/changelog/2026-12-10-lavori-piu-giorni-agenda-occupata.md): acceso di
 * serie, così chi lavora da solo non riceve prenotazioni negli orari di un
 * lavoro già fissato su più giorni. Spento, quei giorni restano prenotabili
 * come prima (§310), per chi lavora in squadra.
 */
export function MultiDayBlocksCard({ token, enabled, onChange }: { token: string; enabled: boolean; onChange: (enabled: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    const next = !enabled;
    setBusy(true);
    setError(null);
    onChange(next);
    try {
      await apiClient.setAgendaMultiDayBlocks(token, next);
    } catch {
      onChange(!next);
      setError("Non siamo riusciti a salvare: riprova.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ag-card" style={{ padding: 20 }} data-testid="multi-day-blocks">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <h2 style={{ fontSize: 19 }} id="multi-day-blocks-title">
            I lavori di più giorni occupano i miei orari
          </h2>
          <p className="ag-muted" style={{ fontSize: 13.5 }} id="multi-day-blocks-text">
            {enabled
              ? "Negli orari di un lavoro su più giorni i clienti non possono prenotarti. Spegnilo se lavori in squadra e puoi prendere altri lavori negli stessi orari."
              : "Negli orari di un lavoro su più giorni i clienti possono ancora prenotarti, secondo le fasce dell'agenda."}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-labelledby="multi-day-blocks-title"
          aria-describedby="multi-day-blocks-text"
          disabled={busy}
          className={`notif-switch${enabled ? " is-on" : ""}`}
          onClick={() => void toggle()}
        >
          <span />
        </button>
      </div>
      {error ? (
        <p role="alert" style={{ color: "#b3261e", fontSize: 14, marginTop: 8 }}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
