import { useEffect } from "react";

/**
 * Controlli dei moduli (schemi zod, ~110 KB con zod) scaricati al primo tocco
 * di un campo e non con la pagina: accesso, registrazione, password
 * dimenticata, dati fiscali, commercialista
 * (docs/changelog/2026-12-10-dizionario-al-primo-tocco.md,
 * docs/changelog/2026-12-11-zod-all-invio.md). Se non arrivano (rete caduta)
 * il modulo parte lo stesso: l'API rifà gli stessi controlli.
 */
type FormSchemas = typeof import("./formSchemasData");

let pending: Promise<FormSchemas | null> | null = null;

export function loadFormSchemas(): Promise<FormSchemas | null> {
  pending ??= import("./formSchemasData").catch(() => {
    pending = null;
    return null;
  });
  return pending;
}

/** Comincia a scaricarli al primo campo toccato, così all'invio ci sono già. */
export function usePreloadFormSchemas(): void {
  useEffect(() => {
    const start = () => void loadFormSchemas();
    window.addEventListener("focusin", start, { once: true });
    return () => window.removeEventListener("focusin", start);
  }, []);
}
