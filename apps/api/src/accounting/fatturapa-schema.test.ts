import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { invoiceNumberLabel } from "@professionisti/shared";
import { describe, expect, it } from "vitest";
import { invoiceTotals, monthlyFeeInvoiceDraft, sdiProgressive, xmlLineDescription } from "./invoice-documents";
import { buildFatturaPaXml, type FatturaPaInput } from "./invoice-xml";

/**
 * Ogni nostra fattura elettronica controllata con lo schema ufficiale
 * dell'Agenzia delle Entrate (FatturaPA ordinaria 1.2.4, `fatturapa-xsd/`,
 * scaricato da fatturapa.gov.it il 01/12/2026,
 * docs/changelog/2026-12-01-fatture-controllate-con-lo-schema.md): un errore di
 * formato si vede qui, non come scarto dello SdI. Serve `xmllint` (libxml2),
 * presente su macOS e sulle macchine della CI.
 */
const SCHEMA = join(__dirname, "fatturapa-xsd", "Schema_VFPR12_v1.2.4.xsd");

function schemaErrors(xml: string): string | null {
  try {
    execFileSync("xmllint", ["--noout", "--nonet", "--schema", SCHEMA, "-"], { input: xml, stdio: ["pipe", "pipe", "pipe"] });
    return null;
  } catch (error) {
    const stderr = (error as { stderr?: Buffer }).stderr?.toString() ?? String(error);
    if (/ENOENT/.test(String(error))) throw new Error("Manca xmllint (libxml2): installalo per controllare le fatture con lo schema dell'Agenzia.", { cause: error });
    return stderr;
  }
}

const issuer: FatturaPaInput["issuer"] = {
  companyName: "Professionisti S.r.l.",
  firstName: null,
  lastName: null,
  vatNumber: "01234567897",
  taxCode: "01234567897",
  address: { street: "Via Milano", houseNumber: "2", postalCode: "20100", city: "Milano", province: "MI", country: "IT" },
  taxRegime: "RF01",
  rea: { office: "MI", number: "123456", shareCapital: "10000.00" },
};

const person: FatturaPaInput["customer"] = {
  companyName: null,
  firstName: "Mario",
  lastName: "Rossi",
  vatNumber: "12345678903",
  taxCode: "RSSMRA80A01H501U",
  address: { street: "Via Roma", houseNumber: "1", postalCode: "00100", city: "Roma", province: "RM", country: "IT" },
};

/** Fattura delle trattenute del mese costruita come nel giro del 1° (righe raggruppate per lavoro, data del pagamento). */
function monthlyFees(entries: Parameters<typeof monthlyFeeInvoiceDraft>[0], overrides: Partial<FatturaPaInput> = {}): string {
  const draft = monthlyFeeInvoiceDraft(entries)!;
  const totals = invoiceTotals(draft.lines, draft.grossEurCents < 0 ? -draft.grossEurCents : draft.grossEurCents);
  return buildFatturaPaXml({
    progressive: sdiProgressive("COM", 2026, 17, 0),
    recipientCode: null,
    recipientPec: null,
    issuer,
    customer: person,
    documentType: draft.creditNote ? "TD04" : "TD24",
    date: "2026-11-30",
    number: invoiceNumberLabel("COM", 2026, 17),
    lines: draft.lines.map((line) => ({ description: xmlLineDescription(line), taxableEurCents: line.taxableEurCents })),
    vatRateBasisPoints: 2200,
    ...totals,
    totalEurCents: Math.abs(draft.grossEurCents),
    paymentMethod: "MP22",
    related: null,
    causale: ["Trattenute sui pagamenti online di novembre 2026, già trattenute dagli incassi.", "Servizio di intermediazione online"],
    ...overrides,
  });
}

describe("Fatture elettroniche e schema ufficiale dell'Agenzia", () => {
  it("lo schema scarta un file sbagliato (la prova funziona davvero)", () => {
    const xml = monthlyFees([{ description: "Acconto online", grossEurCents: 1709, taxableEurCents: 1400, paymentEurCents: 20000, jobLabel: "Lavoro del 12/11/2026" }]);
    expect(schemaErrors(xml.replace("<TipoDocumento>TD24</TipoDocumento>", "<TipoDocumento>TD99</TipoDocumento>"))).toMatch(/TipoDocumento/);
  });

  it("TD24 trattenute del mese: tante righe, rimborso in mezzo, data del pagamento, persona senza codice destinatario", () => {
    const xml = monthlyFees([
      { description: "Acconto online", grossEurCents: 1709, taxableEurCents: 1400, paymentEurCents: 20000, jobLabel: "Lavoro del 12/11/2026 (Riparazione caldaia)", dayLabel: "10/11/2026" },
      { description: "Saldo online", grossEurCents: 4270, taxableEurCents: 3500, paymentEurCents: 50000, jobLabel: "Lavoro del 12/11/2026 (Riparazione caldaia)", dayLabel: "13/11/2026" },
      { description: "Trattenuta restituita", grossEurCents: -854, taxableEurCents: 700, paymentEurCents: 0, jobLabel: "Lavoro del 20/11/2026", dayLabel: "21/11/2026" },
    ] as never);
    expect(schemaErrors(xml)).toBeNull();
  });

  it("TD04 nota di credito collegata, alla PEC, società senza codice fiscale, caratteri speciali", () => {
    const xml = monthlyFees([{ description: "Trattenuta restituita — rimborso “totale” al cliente & co. €", grossEurCents: -1709, taxableEurCents: 1400, paymentEurCents: 0, jobLabel: "Lavoro dell'1/11/2026 (Idraulica d'Angelo)" }], {
      recipientPec: "studio.rossi@pec.it",
      customer: { ...person, companyName: "Idraulica D'Angelo & Figli S.n.c.", firstName: null, lastName: null, taxCode: null },
      related: { number: "COM/2026/0016", date: "2026-10-31" },
    });
    expect(xml).toContain("<TipoDocumento>TD04</TipoDocumento>");
    expect(schemaErrors(xml)).toBeNull();
  });

  it("TD01 abbonamento pagato con carta, con codice destinatario e una riga di sconto", () => {
    const xml = buildFatturaPaXml({
      progressive: sdiProgressive("ABB", 2026, 3, 2),
      recipientCode: "ABC1234",
      recipientPec: "ignorata@pec.it",
      issuer: { ...issuer, rea: null },
      customer: person,
      documentType: "TD01",
      date: "2026-12-01",
      number: invoiceNumberLabel("ABB", 2026, 3),
      lines: [
        { description: "Abbonamento Plus mensile - dal 01/12/2026 al 31/12/2026", taxableEurCents: 5900 },
        { description: "Sconto", taxableEurCents: -1000 },
      ],
      vatRateBasisPoints: 2200,
      taxableEurCents: 4900,
      vatEurCents: 1078,
      roundingEurCents: 0,
      totalEurCents: 5978,
      paymentMethod: "MP08",
      related: null,
      causale: ["Abbonamento, pagato con carta."],
    });
    expect(schemaErrors(xml)).toBeNull();
  });
});
