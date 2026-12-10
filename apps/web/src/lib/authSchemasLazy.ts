import { useEffect } from "react";

/**
 * Controlli dei campi di accesso (schemi zod, ~110 KB con zod) scaricati al
 * primo tocco di un campo e non con la pagina
 * (docs/changelog/2026-12-10-dizionario-al-primo-tocco.md). Se non arrivano
 * (rete caduta) il modulo parte lo stesso: l'API rifà gli stessi controlli.
 */
type AuthSchemas = typeof import("./authSchemasData");

let pending: Promise<AuthSchemas | null> | null = null;

export function loadAuthSchemas(): Promise<AuthSchemas | null> {
  pending ??= import("./authSchemasData").catch(() => {
    pending = null;
    return null;
  });
  return pending;
}

/** Comincia a scaricarli al primo campo toccato, così all'invio ci sono già. */
export function usePreloadAuthSchemas(): void {
  useEffect(() => {
    const start = () => void loadAuthSchemas();
    window.addEventListener("focusin", start, { once: true });
    return () => window.removeEventListener("focusin", start);
  }, []);
}
