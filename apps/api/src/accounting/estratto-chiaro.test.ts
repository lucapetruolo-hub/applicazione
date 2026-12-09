import { describe, expect, it } from "vitest";
import { formatEurCents, statementNetEurCents, statementPayoutLines, type MonthlyStatement } from "@professionisti/shared";
import { statementPdfModel } from "./document-pdf-models";

/** Estratto del mese più chiaro (docs/changelog/2026-12-01-estratto-chiaro.md). */
const e = formatEurCents;
const base: MonthlyStatement = {
  month: "2026-12",
  monthLabel: "dicembre 2026",
  totals: { onlineEurCents: 3000, directEurCents: 37000, feesEurCents: 256, payoutsArrivedEurCents: 0, refundsEurCents: 0, disputedEurCents: 0 },
  rows: [],
  blockedEurCents: 25609,
  blockedMonths: [
    { month: "2026-11", eurCents: 22865 },
    { month: "2026-12", eurCents: 2744 },
  ],
  feeInvoice: null,
  feeInvoiceExpected: true,
  documentHint: "",
};

describe("estratto del mese chiaro", () => {
  it("il primo numero è quanto si è incassato in tutto, senza trattenute", () => {
    expect(statementNetEurCents(base)).toBe(39744);
    const tiles = statementPdfModel(base, null).blocks[0];
    expect(tiles).toMatchObject({ type: "tiles", tiles: [{ label: "In tutto incassi", value: `${e(39744)}`, strong: true }, { label: "Pagato online" }, { label: "Pagato diretto" }, { label: "Trattenute (con IVA)" }] });
  });

  it("i soldi in attesa dicono da quali mesi vengono, senza un bonifico a 0", () => {
    expect(statementPayoutLines(base)).toEqual([
      `Oggi in attesa: ${e(25609)} pagati online, arrivano sul tuo conto quando il cliente conferma che il lavoro è fatto, o da soli 7 giorni dopo che hai segnato "Lavoro terminato", se non segnala problemi. Vengono dai lavori di novembre 2026 (${e(22865)}) e dicembre 2026 (${e(2744)}).`,
    ]);
  });

  it("solo questo mese, e i bonifici arrivati quando ci sono", () => {
    const lines = statementPayoutLines({ ...base, totals: { ...base.totals, payoutsArrivedEurCents: 15342 }, blockedEurCents: 2744, blockedMonths: [{ month: "2026-12", eurCents: 2744 }] });
    expect(lines).toEqual([
      `Arrivati sul tuo conto questo mese: ${e(15342)} pagati online.`,
      `Oggi in attesa: ${e(2744)} pagati online, arrivano sul tuo conto quando il cliente conferma che il lavoro è fatto, o da soli 7 giorni dopo che hai segnato "Lavoro terminato", se non segnala problemi. Sono i lavori di questo mese.`,
    ]);
  });

  it("niente riquadro se non ci sono soldi online in giro", () => {
    expect(statementPayoutLines({ ...base, blockedEurCents: 0, blockedMonths: [] })).toEqual([]);
  });
});
