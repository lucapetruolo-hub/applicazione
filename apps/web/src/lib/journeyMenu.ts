"use client";

import { useEffect, useSyncExternalStore } from "react";

/**
 * Pallini del menu del professionista per il passo del percorso "Completa il
 * profilo" da fare adesso (docs/CHANGELOG.md §273-§275). Qui c'è solo il
 * numero da mostrare: il calcolo del percorso (`SetupJourney`) si scarica a
 * parte, quando il browser è libero, e mai per il cliente
 * (docs/changelog/2026-12-10-meno-javascript-comune.md).
 */
/**
 * Il passo facoltativo dei pagamenti online: nel menu tiene il suo pallino, ma
 * da solo non accende quello sull'icona dell'utente in alto a destra
 * (docs/changelog/2026-11-11-pallino-pagamenti-facoltativi.md).
 */
export const OPTIONAL_JOURNEY_MENU_HREF = "/dashboard/fiscale/pagamenti";

/** Dopo quanto il menu rilegge il percorso cambiando pagina. */
const JOURNEY_STALE_MS = 60_000;

let journeyStore: { token: string; hrefs: string[]; at: number } | null = null;
let journeyLoading: string | null = null;
const journeyListeners = new Set<() => void>();
const NO_HREFS: string[] = [];

/** Scritto dal percorso quando lo calcola una pagina (Dashboard, Fiscale...) o dal menu. */
export function publishJourneyHrefs(token: string, hrefs: string[]): void {
  const same = journeyStore?.token === token && journeyStore.hrefs.join() === hrefs.join();
  journeyStore = { token, hrefs: same && journeyStore ? journeyStore.hrefs : hrefs, at: Date.now() };
  if (!same) journeyListeners.forEach((listener) => listener());
}

/** Dopo il disegno della pagina: il pallino può aspettare un attimo, la pagina no. */
function whenIdle(run: () => void): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(run, { timeout: 2000 });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(run, 200);
  return () => window.clearTimeout(id);
}

async function loadJourney(token: string) {
  if (journeyLoading === token) return;
  journeyLoading = token;
  try {
    const { loadJourneyMenuHrefs } = await import("@/components/verification/SetupJourney");
    publishJourneyHrefs(token, await loadJourneyMenuHrefs(token));
  } catch {
    // Senza percorso nessun pallino: il menu resta com'era.
  } finally {
    journeyLoading = null;
  }
}

/** Voci di menu con un passo del percorso da fare adesso (solo professionisti). */
export function useJourneyMenuHrefs(token: string | null, enabled: boolean, pathname: string): string[] {
  const hrefs = useSyncExternalStore(
    (listener) => {
      journeyListeners.add(listener);
      return () => journeyListeners.delete(listener);
    },
    () => (enabled && token && journeyStore?.token === token ? journeyStore.hrefs : NO_HREFS),
    () => NO_HREFS,
  );
  useEffect(() => {
    if (!enabled || !token) return;
    if (journeyStore?.token === token && Date.now() - journeyStore.at < JOURNEY_STALE_MS) return;
    return whenIdle(() => void loadJourney(token));
  }, [enabled, token, pathname]);
  return hrefs;
}
