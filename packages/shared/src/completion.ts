/**
 * Differenze tra preventivo e importo finale di un lavoro terminato
 * (richiesta esplicita dell'utente, docs/CHANGELOG.md §163): se il
 * professionista aggiunge voci non preventivate o il totale esce dalla
 * fascia del preventivo, deve motivarlo. Stessa regola nel modulo (per
 * mostrare il campo) e sul server (per rifiutare l'invio senza motivo).
 */

export type QuotedItemRange = { name: string; priceMinEurCents: number | null; priceMaxEurCents: number | null };
export type FinalItemAmount = { name: string; priceEurCents: number };

export type CompletionDeviation = {
  /** Voci finali che non erano nel preventivo. */
  addedItemNames: string[];
  /** Fascia del preventivo: minimo e massimo sommati; massimo null se una voce era "su richiesta". */
  quoteMinEurCents: number;
  quoteMaxEurCents: number | null;
  totalEurCents: number;
  /** Totale sopra o sotto la fascia del preventivo. */
  direction: "ABOVE" | "BELOW" | null;
  needsReason: boolean;
};

function normalizeName(name: string): string {
  return name.trim().toLowerCase();
}

/** Null senza preventivo (prenotazione diretta dall'agenda): niente da confrontare. */
export function completionDeviation(quotedItems: QuotedItemRange[], finalItems: FinalItemAmount[]): CompletionDeviation | null {
  if (quotedItems.length === 0) return null;
  const quotedNames = new Set(quotedItems.map((item) => normalizeName(item.name)));
  const addedItemNames = finalItems.filter((item) => !quotedNames.has(normalizeName(item.name))).map((item) => item.name.trim());
  let quoteMinEurCents = 0;
  let quoteMaxEurCents: number | null = 0;
  for (const item of quotedItems) {
    const low = item.priceMinEurCents ?? item.priceMaxEurCents;
    const high = item.priceMaxEurCents ?? item.priceMinEurCents;
    quoteMinEurCents += low ?? 0;
    quoteMaxEurCents = high === null || high === undefined || quoteMaxEurCents === null ? null : quoteMaxEurCents + high;
  }
  const totalEurCents = finalItems.reduce((sum, item) => sum + item.priceEurCents, 0);
  const direction =
    quoteMaxEurCents !== null && totalEurCents > quoteMaxEurCents ? "ABOVE" : totalEurCents < quoteMinEurCents ? "BELOW" : null;
  return {
    addedItemNames,
    quoteMinEurCents,
    quoteMaxEurCents,
    totalEurCents,
    direction,
    needsReason: addedItemNames.length > 0 || direction !== null,
  };
}

/**
 * Il saldo si può prendere da soli dalla carta dell'acconto solo dentro il
 * preventivo accettato: niente voci nuove, totale non sopra il massimo, e un
 * massimo che esiste (docs/CHANGELOG.md §267). Stessa regola alla chiusura del
 * lavoro e quando una segnalazione respinta fa ripartire il saldo (Luca,
 * 22/12/2026, docs/changelog/2026-12-22-scritte-pagamenti-nono-giro.md).
 */
export function balanceAutoChargeAllowed(deviation: CompletionDeviation | null): boolean {
  return !!deviation && deviation.addedItemNames.length === 0 && deviation.direction !== "ABOVE" && deviation.quoteMaxEurCents !== null;
}

/**
 * Importo finale molto sotto il preventivo (meno della metà del minimo): prima
 * di inviare si chiede "Sei sicuro?", per un numero scritto male (sesta prova
 * alla cieca, Luca sì il 22/12, docs/changelog/2026-12-22-motivo-voce-aggiunta-importo.md).
 */
export function finalFarBelowQuote(totalEurCents: number, quoteMinEurCents: number | null | undefined): boolean {
  return !!quoteMinEurCents && quoteMinEurCents > 0 && totalEurCents > 0 && totalEurCents * 2 < quoteMinEurCents;
}

/** Frase breve che spiega cosa va motivato, es. "Hai aggiunto 1 voce e il totale è più alto del preventivo". */
export function completionDeviationText(deviation: CompletionDeviation): string {
  const parts: string[] = [];
  if (deviation.addedItemNames.length > 0) {
    const count = deviation.addedItemNames.length;
    parts.push(count === 1 ? "hai aggiunto 1 voce non preventivata" : `hai aggiunto ${count} voci non preventivate`);
  }
  if (deviation.direction === "ABOVE") parts.push("il totale è più alto del preventivo");
  if (deviation.direction === "BELOW") parts.push("il totale è più basso del preventivo");
  const text = parts.join(" e ");
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : "";
}

/**
 * "Aggiungi al lavoro" (docs/changelog/2026-12-10-lavori-aggiungi-al-lavoro.md):
 * le voci accettate dal cliente durante il lavoro valgono come preventivate,
 * a prezzo fisso, così la cifra finale che le contiene non chiede un motivo.
 * Senza preventivo (prenotazione diretta) non c'è nulla da confrontare.
 */
export function quotedWithAcceptedExtras(
  quotedItems: QuotedItemRange[],
  extraItems: { name: string; priceEurCents: number; status: string }[],
): QuotedItemRange[] {
  if (quotedItems.length === 0) return quotedItems;
  const accepted = extraItems
    .filter((item) => item.status === "ACCEPTED")
    .map((item) => ({ name: item.name, priceMinEurCents: item.priceEurCents, priceMaxEurCents: item.priceEurCents }));
  return [...quotedItems, ...accepted];
}

/**
 * Voci dell'importo finale con `added` (non erano nel preventivo né aggiunte
 * col sì del cliente durante il lavoro) e `acceptedDuringJob` (aggiunte con
 * "Aggiungi al lavoro" e accettate dal cliente). Il cliente lo legge accanto
 * alla voce (Luca sì il 22/12,
 * docs/changelog/2026-12-22-motivo-voce-aggiunta-importo.md).
 */
export function finalItemsWithAdded<T extends FinalItemAmount>(
  quotedItems: QuotedItemRange[],
  extraItems: { name: string; priceEurCents: number; status: string }[],
  finalItems: T[],
): (T & { added: boolean; acceptedDuringJob: boolean })[] {
  const added = new Set(completionDeviation(quotedWithAcceptedExtras(quotedItems, extraItems), finalItems)?.addedItemNames ?? []);
  const quoted = new Set(quotedItems.map((item) => normalizeName(item.name)));
  const accepted = new Set(extraItems.filter((item) => item.status === "ACCEPTED").map((item) => normalizeName(item.name)));
  return finalItems.map((item) => ({
    ...item,
    added: added.has(item.name.trim()),
    acceptedDuringJob: quotedItems.length > 0 && !quoted.has(normalizeName(item.name)) && accepted.has(normalizeName(item.name)),
  }));
}
