import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { renderDocumentPdf, type PdfDocumentModel } from "./document-pdf";

// PDF accessibili (PDF/UA-1) e da conservare (PDF/A-2a): ogni testo ha la sua
// etichetta, ogni disegno è decorazione, i caratteri sono dentro il file
// (docs/changelog/2026-12-09-pdf-accessibili.md).

const PNG_1X1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

/** Un documento con tutti i blocchi, e una tabella lunga che va su più pagine. */
const MODEL: PdfDocumentModel = {
  title: "Fattura & prova <di> tutto",
  subtitle: "Numero COM/2026/0001",
  issuedBy: "Idraulica Rossi",
  footer: "COM/2026/0001 · 12,34 €",
  blocks: [
    { type: "highlight", label: "Totale", value: "170–200 €", badge: "Accettato", detail: "IVA inclusa" },
    { type: "amount", text: "71,98 € pagati il 15 novembre 2026", detail: "Con carta" },
    { type: "meta", items: [{ label: "Numero", value: "COM/2026/0001" }, { label: "Data", value: "1 dicembre 2026" }] },
    { type: "parties", parties: [{ label: "Da", name: "Mario Rossi", lines: ["P.IVA 01234567890"] }, { label: "Intestata a", name: "Professionisti", lines: [] }] },
    { type: "tiles", tiles: [{ label: "In tutto incassi", value: "1.000,00 €", strong: true, note: "Online + diretto − trattenute" }, { label: "Pagato online", value: "500,00 €" }] },
    { type: "heading", text: "Prezzo" },
    { type: "rows", rows: [{ group: "Lavoro L-3F9A2C" }, { label: "Rubinetto", detail: "Pezzo e posa", value: "80 €" }, { label: "Uscita", value: "30 €" }] },
    {
      type: "table",
      columns: [{ label: "Descrizione", width: 70 }, { label: "Importo", width: 30, align: "right" }],
      rows: Array.from({ length: 60 }, (_, index) => (index % 10 === 0 ? { group: `Lavoro ${index}` } : { cells: [`Trattenuta ${index}`, "1,00 €"], details: ["pagato il 1 dicembre", null] })),
      keepWithNext: 90,
    },
    { type: "totals", rows: [{ label: "Imponibile", value: "10,00 €" }, { label: "IVA 22% su 10,00 €", value: "2,20 €" }], total: { label: "Totale", value: "12,20 €", detail: "Già pagato" } },
    { type: "note", lines: ["Una nota.", "Seconda riga."], tone: "green" },
    { type: "text", lines: ["Testo semplice."], muted: true },
    { type: "choices", items: [{ title: "Acconto online", detail: "Con carta", chosen: true }, { title: "Pagamento diretto" }], decided: true },
    { type: "images", images: [{ data: PNG_1X1, caption: "Il rubinetto" }, { data: Buffer.from("non è una foto") }] },
    { type: "qr", url: "https://esempio.it/p/ABC", label: "Il tuo link", caption: "Inquadra con il telefono" },
    { type: "signature", label: "Firma", stamp: true },
  ],
};

/** Gli stream del file, già decompressi (pdfkit comprime il contenuto delle pagine). */
function streams(pdf: Buffer): string[] {
  const text = pdf.toString("latin1");
  const out: string[] = [];
  const re = /<<([^]*?)>>\s*stream\r?\n/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    const start = match.index + match[0].length;
    const end = text.indexOf("endstream", start);
    const raw = pdf.subarray(start, end);
    try {
      out.push(/FlateDecode/.test(match[1]!) ? inflateSync(raw).toString("latin1") : raw.toString("latin1"));
    } catch {
      out.push("");
    }
  }
  return out;
}

describe("PDF accessibili e da conservare", () => {
  it("dichiara PDF/A-2a e PDF/UA-1, lingua italiana e titolo del documento", async () => {
    const pdf = await renderDocumentPdf(MODEL);
    const text = pdf.toString("latin1");
    const xmp = streams(pdf).find((s) => s.includes("x:xmpmeta")) ?? "";
    expect(xmp).toContain("<pdfaid:part>2</pdfaid:part>");
    expect(xmp).toContain("<pdfaid:conformance>A</pdfaid:conformance>");
    expect(xmp).toContain("<pdfuaid:part>1</pdfuaid:part>");
    // PDF/A-2 vuole descritto lo schema pdfuaid (regola 6.6.2.3.1 di veraPDF).
    expect(xmp).toContain("<pdfaSchema:prefix>pdfuaid</pdfaSchema:prefix>");
    // Il "&" e i "<>" del titolo non rompono i metadati.
    expect(xmp).not.toMatch(/<di>|& prova/);
    expect(text).toContain("/Lang (it-IT)");
    expect(text).toContain("/DisplayDocTitle true");
    expect(text).toContain("/Marked true");
    expect(text).toContain("/StructTreeRoot");
    expect(text).toContain("/OutputIntents");
  });

  it("ha i caratteri dentro il file e mai Helvetica", async () => {
    const text = (await renderDocumentPdf(MODEL)).toString("latin1");
    expect(text.match(/\/FontFile2/g)?.length).toBe(2);
    expect(text).toContain("LiberationSans");
    expect(text).not.toContain("Helvetica");
  });

  it("dà l'etichetta giusta a titoli, tabelle, elenchi e immagini", async () => {
    const text = (await renderDocumentPdf(MODEL)).toString("latin1");
    for (const tag of ["Document", "H1", "H2", "P", "Table", "TR", "TH", "TD", "L", "LI", "LBody", "Figure", "Div"]) expect(text, tag).toContain(`/S /${tag}\n`);
    // Mai saltare da H1 a H3.
    expect(text).not.toMatch(/\/S \/H[3-6]\n/);
    expect(text).toContain("/Scope /Column");
    expect(text).toContain("/Scope /Row");
    expect(text).toContain("/ColSpan 2");
    expect(text).toContain("(Codice QR che apre esempio.it/p/ABC)");
    expect(text).toContain("(Il rubinetto)");
    expect(text).toContain("(Scelto: Acconto online)");
  });

  it("ogni testo sta dentro un'etichetta o una decorazione, con aperture e chiusure in pari", async () => {
    const pdf = await renderDocumentPdf(MODEL);
    const pages = streams(pdf).filter((s) => /\bBT\b/.test(s));
    expect(pages.length).toBeGreaterThan(1);
    for (const content of pages) {
      let depth = 0;
      let artifacts = 0;
      for (const token of content.match(/\/Artifact\b[^]*?BDC|\bBDC\b|\bBMC\b|\bEMC\b|\bBT\b|\bre\b|\b[fSB]\n/g) ?? []) {
        if (token.startsWith("/Artifact")) artifacts += 1;
        if (token.endsWith("BDC") || token === "BMC") depth += 1;
        else if (token === "EMC") depth -= 1;
        else expect(depth, `${token.trim()} fuori da ogni etichetta`).toBeGreaterThan(0);
        expect(depth).toBeGreaterThanOrEqual(0);
      }
      expect(depth).toBe(0);
      expect(artifacts).toBeGreaterThan(0);
    }
  });
});
