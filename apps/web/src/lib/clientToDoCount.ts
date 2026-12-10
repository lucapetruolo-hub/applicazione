"use client";

import { useEffect, useSyncExternalStore } from "react";
import { clientToDos, jobByRequest } from "@professionisti/shared";
import { apiClient } from "@/lib/apiClient";

/**
 * Quante cose ha da fare il cliente ("Tocca a te" in Le mie richieste,
 * docs/changelog/2026-12-01-tocca-a-te-cliente.md), per il pallino su
 * "Richieste" nel menu. Le mie richieste scrive il numero ogni volta che
 * ricarica; dalle altre pagine si chiede all'API al massimo ogni 2 minuti,
 * quando il browser è libero (docs/changelog/2026-12-10-meno-javascript-comune.md).
 */
let count: number | null = null;
let fetchedAt = 0;
let loading = false;
/** Account a cui si riferisce il numero: cambiando account si riparte da zero. */
let ownerToken: string | null = null;
const listeners = new Set<() => void>();
const FRESH_MS = 2 * 60 * 1000;

function emit() {
  for (const listener of listeners) listener();
}

export function setClientToDoCount(value: number): void {
  fetchedAt = Date.now();
  if (count === value) return;
  count = value;
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

async function load(token: string) {
  if (loading || Date.now() - fetchedAt < FRESH_MS) return;
  loading = true;
  try {
    const [requests, bookings, chats] = await Promise.all([
      apiClient.myGuidedRequests(token),
      apiClient.myClientBookings(token),
      apiClient.myChatsAwaitingMyReply(token).catch(() => []),
    ]);
    setClientToDoCount(clientToDos({ requests, jobs: jobByRequest(bookings, "CLIENT"), chats }).length);
  } catch {
    // Senza risposta niente pallino: la pagina resta la fonte vera.
  } finally {
    loading = false;
  }
}

/** Numero di cose da fare (null finché non si sa). `skipFetch` su Le mie richieste, che lo scrive da sé. */
export function useClientToDoCount(token: string | null, enabled: boolean, skipFetch: boolean): number | null {
  const value = useSyncExternalStore(subscribe, () => count, () => null);
  useEffect(() => {
    if (!token || !enabled) return;
    if (ownerToken !== token) {
      ownerToken = token;
      fetchedAt = 0;
      if (count !== null) {
        count = null;
        emit();
      }
    }
    if (skipFetch) return;
    // Dopo il disegno della pagina: tre elenchi da scaricare per un pallino.
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(() => void load(token), { timeout: 3000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(() => void load(token), 300);
    return () => window.clearTimeout(id);
  }, [token, enabled, skipFetch]);
  return enabled ? value : null;
}
