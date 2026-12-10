import { useEffect, useState } from "react";

/**
 * Luogo di nascita dal codice fiscale (tabella dei codici catastali, ~166 KB)
 * scaricato dopo la pagina e non con essa, come l'elenco dei comuni
 * (`comuniLazy.ts`, docs/changelog/2026-12-10-comuni-dopo-la-pagina.md).
 * `null` finché non è arrivato: la riga "nato il ... a ..." mostra il luogo
 * appena c'è.
 */
type BirthPlaceLookup = typeof import("./birthPlaceData").birthPlaceFromCodiceFiscale;

let loaded: BirthPlaceLookup | null = null;

export function useBirthPlaceLookup(): BirthPlaceLookup | null {
  const [lookup, setLookup] = useState<BirthPlaceLookup | null>(() => loaded);
  useEffect(() => {
    if (lookup) return;
    let active = true;
    import("./birthPlaceData").then(
      (module) => {
        loaded = module.birthPlaceFromCodiceFiscale;
        if (active) setLookup(() => loaded);
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [lookup]);
  return lookup;
}
