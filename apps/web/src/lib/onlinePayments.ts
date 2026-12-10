"use client";

import { useEffect, useState } from "react";
import { apiClient } from "./apiClient";

let cachedFeatures: Promise<{ onlinePayments: boolean; jobStages: boolean }> | null = null;

function loadFeatures(): Promise<{ onlinePayments: boolean; jobStages: boolean }> {
  if (!cachedFeatures) {
    cachedFeatures = apiClient
      .getFeatures()
      .then((features) => ({ onlinePayments: features.onlinePayments, jobStages: features.jobStages === true }))
      .catch(() => {
        cachedFeatures = null;
        return { onlinePayments: false, jobStages: false };
      });
  }
  return cachedFeatures;
}

function loadOnlinePayments(): Promise<boolean> {
  return loadFeatures().then((f) => f.onlinePayments);
}

/**
 * Il pagamento online dei lavori è attivo? (docs/CHANGELOG.md §170)
 * Lo decide il server (chiave Stripe presente). Finché la risposta non
 * arriva, o se il server non risponde, vale `false`: il sito non promette mai
 * blocco dei soldi e rimborsi che non può dare.
 */
export function useOnlinePayments(): boolean {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let alive = true;
    void loadOnlinePayments().then((value) => {
      if (alive) setEnabled(value);
    });
    return () => {
      alive = false;
    };
  }, []);
  return enabled;
}

/**
 * Pagamento a tappe attivo? (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md)
 * Spento finché l'avvocato non risponde (JOB_STAGES_ENABLED sull'API).
 */
export function useJobStagesEnabled(): boolean {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let alive = true;
    void loadFeatures().then((value) => {
      if (alive) setEnabled(value.jobStages);
    });
    return () => {
      alive = false;
    };
  }, []);
  return enabled;
}
