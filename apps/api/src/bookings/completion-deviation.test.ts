import { describe, expect, it } from "vitest";
import { completionDeviation, finalFarBelowQuote, finalItemsWithAdded } from "@professionisti/shared";

const quote = [
  { name: "Manodopera", priceMinEurCents: 5000, priceMaxEurCents: 8000 },
  { name: "Materiali", priceMinEurCents: 2000, priceMaxEurCents: 3000 },
];

describe("differenze tra preventivo e importo finale (§163)", () => {
  it("dentro la fascia e stesse voci: nessun motivo richiesto", () => {
    const d = completionDeviation(quote, [
      { name: "Manodopera", priceEurCents: 7000 },
      { name: " materiali ", priceEurCents: 2500 },
    ]);
    expect(d?.needsReason).toBe(false);
    expect(d?.quoteMinEurCents).toBe(7000);
    expect(d?.quoteMaxEurCents).toBe(11000);
  });
  it("totale sopra o sotto la fascia: motivo richiesto", () => {
    expect(completionDeviation(quote, [{ name: "Manodopera", priceEurCents: 12000 }])?.direction).toBe("ABOVE");
    expect(completionDeviation(quote, [{ name: "Manodopera", priceEurCents: 3000 }])?.direction).toBe("BELOW");
  });
  it("voce aggiunta anche con totale nella fascia: motivo richiesto", () => {
    const d = completionDeviation(quote, [
      { name: "Manodopera", priceEurCents: 5000 },
      { name: "Materiali", priceEurCents: 2000 },
      { name: "Trasporto", priceEurCents: 1000 },
    ]);
    expect(d?.addedItemNames).toEqual(["Trasporto"]);
    expect(d?.direction).toBeNull();
    expect(d?.needsReason).toBe(true);
  });
  it("voce 'su richiesta' nel preventivo: nessun tetto massimo", () => {
    const d = completionDeviation([{ name: "Sopralluogo", priceMinEurCents: null, priceMaxEurCents: null }], [{ name: "Sopralluogo", priceEurCents: 9000 }]);
    expect(d?.quoteMaxEurCents).toBeNull();
    expect(d?.needsReason).toBe(false);
  });
  it("senza preventivo (prenotazione dall'agenda): niente da confrontare", () => {
    expect(completionDeviation([], [{ name: "Intervento", priceEurCents: 5000 }])).toBeNull();
  });
});

// Sesta prova alla cieca, Luca sì il 22/12 (docs/changelog/2026-12-22-motivo-voce-aggiunta-importo.md).
describe("importo molto sotto il preventivo: Sei sicuro?", () => {
  it("solo sotto la metà del minimo", () => {
    expect(finalFarBelowQuote(30000, 135000)).toBe(true);
    expect(finalFarBelowQuote(88000, 135000)).toBe(false);
    expect(finalFarBelowQuote(67400, 135000)).toBe(true);
    expect(finalFarBelowQuote(67500, 135000)).toBe(false);
    expect(finalFarBelowQuote(0, 135000)).toBe(false);
    expect(finalFarBelowQuote(10000, 0)).toBe(false);
    expect(finalFarBelowQuote(10000, null)).toBe(false);
  });
});

describe("voci aggiunte a fine lavoro, per il cliente", () => {
  it("segna solo le voci fuori dal preventivo e da Aggiungi al lavoro", () => {
    const final = [
      { name: "Manodopera", priceEurCents: 6000 },
      { name: "Tubo extra", priceEurCents: 1500 },
      { name: " Stuccatura bagno ", priceEurCents: 8000 },
    ];
    const extras = [{ name: "Tubo extra", priceEurCents: 1500, status: "ACCEPTED" }];
    expect(finalItemsWithAdded(quote, extras, final).map((item) => item.added)).toEqual([false, false, true]);
    expect(finalItemsWithAdded(quote, extras, final).map((item) => item.acceptedDuringJob)).toEqual([false, true, false]);
    expect(finalItemsWithAdded([], [], final).every((item) => !item.added)).toBe(true);
  });
});
