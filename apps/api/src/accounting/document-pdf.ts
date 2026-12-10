import { join } from "node:path";
import { StreamableFile } from "@nestjs/common";
import PDFDocument from "pdfkit";
import qrcode from "qrcode-generator";
import { EMAIL_BRAND, frontendUrl } from "../email/email-brand";

/**
 * PDF dei documenti fatto dal nostro server (decisione dell'utente del
 * 27/10/2026, docs/CHANGELOG.md §379), al posto della stampa del browser:
 * stesso aspetto su telefono e computer, e si allega alle email. Un modello
 * a blocchi (totale grande, "Da" e "Per", righe, totali, tabella, riquadri)
 * con gli stessi colori delle pagine di "Fatture e documenti". Caratteri
 * standard del PDF (Helvetica): niente file di font da portarsi dietro.
 *
 * Dal 26/11/2026 (docs/changelog/2026-11-26-pdf-puliti.md, spunto dalle
 * fatture di Claude Max) un aspetto più pulito: titolo corto con il marchio a
 * destra, dati in colonna, "Da" e "Intestata a" senza riquadri, cifra in una
 * frase, totali a destra e piede con riferimento e "Pagina 1 di 1".
 *
 * Dal 09/12/2026 (docs/changelog/2026-12-09-pdf-accessibili.md) ogni PDF è
 * PDF/A-2a e PDF/UA: ha le etichette (titolo, paragrafi, tabelle, righe e
 * celle) che il lettore di schermo legge in ordine, i disegni (riquadri,
 * linee, piè di pagina) segnati come decorazione, e il carattere dentro il
 * file (Liberation Sans, con le stesse misure di Helvetica: a vederlo il PDF
 * non cambia), come chiedono le regole per conservare le fatture.
 */

export type PdfParty = { label: string; name: string; lines: string[] };
export type PdfRow = { label: string; detail?: string | null; value: string } | { group: string };

export type PdfBlock =
  | { type: "heading"; text: string }
  | { type: "highlight"; label: string; value: string; detail?: string | null; badge?: string | null }
  /** La cifra in una frase sola, come "71,98 € pagati il 15 novembre 2026" (fatture e ricevute). */
  | { type: "amount"; text: string; detail?: string | null }
  | { type: "meta"; items: { label: string; value: string }[] }
  | { type: "parties"; parties: PdfParty[] }
  /** `strong`: il numero principale, su fondo verde chiaro (estratto del mese, "In tutto incassi"). */
  | { type: "tiles"; tiles: { label: string; value: string; strong?: boolean; note?: string }[] }
  | { type: "rows"; rows: PdfRow[] }
  | { type: "totals"; rows: { label: string; value: string }[]; total: { label: string; value: string; detail?: string | null } }
  /** `keepWithNext`: spazio da tenere dopo l'ultima riga sulla stessa pagina (i totali della fattura). */
  | { type: "table"; columns: { label: string; width: number; align?: "left" | "right" }[]; rows: ({ cells: string[]; details?: (string | null)[] } | { group: string })[]; keepWithNext?: number }
  | { type: "note"; lines: string[]; tone: "green" | "sand" }
  | { type: "text"; lines: string[]; muted?: boolean }
  /**
   * Modi tra cui scegliere (pagamento del preventivo): un pallino vuoto per
   * ognuno; scelto uno, il suo pallino si riempie e gli altri restano chiari
   * (docs/changelog/2026-12-01-pdf-preventivo-pagamenti.md).
   */
  | { type: "choices"; items: { title: string; detail?: string | null; chosen?: boolean }[]; decided?: boolean }
  /** `stamp`: accanto alla firma il riquadro tratteggiato dove incollare la marca da bollo da 2 €. */
  | { type: "signature"; label: string; stamp?: boolean }
  /** Foto (JPEG o PNG già scaricate), due per riga con la didascalia sotto. */
  | { type: "images"; images: { data: Buffer; caption?: string | null }[] }
  /** Codice QR di un indirizzo, disegnato a vettori, con l'indirizzo scritto accanto (scheda per i partner). */
  | { type: "qr"; url: string; label: string; caption?: string | null };

/**
 * `issuedBy`: il documento lo emette il professionista (ricevuta, copia della
 * fattura): in alto il suo nome, il sito solo in piccolo nel piede (collaudo G-11).
 * `footer`: il riferimento nel piede di ogni pagina (es. "ABB/2026/0001 · 71,98 €
 * pagati il 15 novembre 2026"), per ritrovare il documento da una pagina stampata.
 */
export type PdfDocumentModel = { title: string; subtitle?: string | null; blocks: PdfBlock[]; issuedBy?: string | null; footer?: string | null };

const COLORS = {
  text: EMAIL_BRAND.colors.text,
  heading: EMAIL_BRAND.colors.heading,
  muted: EMAIL_BRAND.colors.muted,
  border: EMAIL_BRAND.colors.border,
  panel: EMAIL_BRAND.colors.background,
  green: EMAIL_BRAND.colors.primaryDark,
  greenTint: EMAIL_BRAND.colors.primaryTint,
  // ottoneVelo della palette "Vicinato" (packages/ui/src/tokens.ts).
  sandTint: "#F6ECD9",
};

// Liberation Sans (licenza SIL OFL 1.1, assets/fonts/LICENSE-OFL.txt): le
// stesse larghezze di Helvetica, quindi l'impaginazione resta identica, ma il
// carattere sta dentro il file (PDF/A).
const FONT = "Sans";
const BOLD = "Sans-Bold";
const FONT_DIR = join(__dirname, "..", "..", "assets", "fonts");
const PAGE = { width: 595.28, height: 841.89 };
const MARGIN = 48;
const CONTENT_WIDTH = PAGE.width - MARGIN * 2;
/** Fin dove si scrive: sotto resta il numero di pagina. */
const BOTTOM = PAGE.height - 70;
const GAP = 16;
/** Spazio tra i blocchi quando con quello normale l'ultima pagina avrebbe solo poche righe. */
const COMPACT_GAP = 8;
/**
 * "Poche righe": quanto occupa al massimo l'ultima pagina perché valga la pena
 * stringere. Un terzo di pagina: un preventivo con la seconda pagina fatta
 * solo di "Annullare" e del messaggio del professionista sta su una
 * (controllo dei PDF del 16/11/2026, docs/changelog/2026-11-16-controllo-pdf.md).
 */
const SHORT_LAST_PAGE = 260;

// Caratteri che i font standard del PDF sanno scrivere (WinAnsi): il resto
// diventerebbe un simbolo sbagliato, quindi si sostituisce prima.
const WIN_ANSI_EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");
const REPLACEMENTS: Record<string, string> = { "−": "-", " ": " ", " ": " ", "→": "->", "←": "<-", "…": "…", "­": "" };

/** Testo per i metadati (Info e XMP devono dire lo stesso, e pdfkit non li scrive come XML sicuro). */
function metaText(text: string): string {
  return pdfText(text).replace(/&/g, "e").replace(/[<>]/g, "");
}

type StructElement = ReturnType<PDFKit.PDFDocument["struct"]>;
/** Etichetta di un pezzo di testo: titolo, paragrafo, cella. */
type Tag = "H1" | "H2" | "P" | "TH" | "TD" | "Lbl" | "Caption";

/** Il testo come lo scrivono i font standard del PDF. */
export function pdfText(text: string): string {
  let out = "";
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (REPLACEMENTS[char] !== undefined) out += REPLACEMENTS[char];
    else if (char === "\n" || (code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || WIN_ANSI_EXTRA.has(char)) out += char;
    else if (code > 0xff) out += char.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\x20-\x7e\xa0-\xff]/g, "");
  }
  return out;
}

class Writer {
  readonly doc: PDFKit.PDFDocument;
  y = MARGIN;
  /** Dove vanno le etichette dei pezzi scritti ora (documento, tabella, riga, cella...). */
  private readonly parents: StructElement[] = [];
  /** Dentro un piè di pagina o un'intestazione ripetuta: niente etichette, è decorazione. */
  private decoration = 0;

  constructor(
    title: string,
    private readonly top: string = EMAIL_BRAND.name,
    /** Spazio tra un blocco e l'altro. */
    readonly gap: number = GAP,
    /** Titoli e totale in evidenza un po' più piccoli, per stare in meno pagine. */
    readonly dense: boolean = false,
  ) {
    this.doc = new PDFDocument({
      size: "A4",
      // Il margine sotto è più stretto del nostro limite (BOTTOM): così pdfkit
      // non aggiunge pagine da solo, le decidiamo noi con ensure().
      margins: { top: MARGIN, left: MARGIN, right: MARGIN, bottom: 20 },
      bufferPages: true,
      lang: "it-IT",
      pdfVersion: "1.7",
      tagged: true,
      subset: "PDF/A-2a",
      displayTitle: true,
      info: { Title: metaText(title), Author: metaText(top), Creator: metaText(EMAIL_BRAND.name) },
    });
    this.doc.registerFont(FONT, join(FONT_DIR, "LiberationSans-Regular.ttf"));
    this.doc.registerFont(BOLD, join(FONT_DIR, "LiberationSans-Bold.ttf"));
    // Anche PDF/UA (accessibile), oltre a PDF/A-2a: pdfkit ne scrive uno solo.
    // PDF/A-2 vuole descritto ogni schema che non conosce (regola 6.6.2.3.1,
    // trovata da veraPDF): da qui la descrizione di "pdfuaid".
    this.doc.appendXML(`
        <rdf:Description xmlns:pdfuaid="http://www.aiim.org/pdfua/ns/id/" rdf:about="">
            <pdfuaid:part>1</pdfuaid:part>
        </rdf:Description>
        <rdf:Description rdf:about="" xmlns:pdfaExtension="http://www.aiim.org/pdfa/ns/extension/" xmlns:pdfaSchema="http://www.aiim.org/pdfa/ns/schema#" xmlns:pdfaProperty="http://www.aiim.org/pdfa/ns/property#">
            <pdfaExtension:schemas>
                <rdf:Bag>
                    <rdf:li rdf:parseType="Resource">
                        <pdfaSchema:namespaceURI>http://www.aiim.org/pdfua/ns/id/</pdfaSchema:namespaceURI>
                        <pdfaSchema:prefix>pdfuaid</pdfaSchema:prefix>
                        <pdfaSchema:schema>PDF/UA identification schema</pdfaSchema:schema>
                        <pdfaSchema:property>
                            <rdf:Seq>
                                <rdf:li rdf:parseType="Resource">
                                    <pdfaProperty:name>part</pdfaProperty:name>
                                    <pdfaProperty:valueType>Integer</pdfaProperty:valueType>
                                    <pdfaProperty:category>internal</pdfaProperty:category>
                                    <pdfaProperty:description>PDF/UA version identifier</pdfaProperty:description>
                                </rdf:li>
                            </rdf:Seq>
                        </pdfaSchema:property>
                    </rdf:li>
                </rdf:Bag>
            </pdfaExtension:schemas>
        </rdf:Description>
        `);
    const root = this.doc.struct("Document");
    this.doc.addStructure(root);
    this.parents.push(root);
    this.y = MARGIN;
  }

  /** Un gruppo di etichette (tabella, riga, cella, elenco...): quello che si scrive dentro `fn` ci finisce sotto. */
  group(type: string, fn: () => void, options: Record<string, unknown> = {}): void {
    if (this.decoration > 0) return fn();
    const element = this.doc.struct(type as never, options as never);
    this.parents[this.parents.length - 1]!.add(element);
    this.parents.push(element);
    try {
      fn();
    } finally {
      this.parents.pop();
      element.end();
    }
  }

  /** Disegni senza significato (riquadri, linee, pallini) o ripetuti (intestazione, piè di pagina): il lettore di schermo li salta. */
  artifact(fn: () => void, type: "Layout" | "Pagination" = "Layout"): void {
    if (this.decoration > 0) return fn();
    this.doc.markContent("Artifact", { type } as never);
    this.decoration += 1;
    try {
      fn();
    } finally {
      this.decoration -= 1;
      this.doc.endMarkedContent();
    }
  }

  /** Una foto o un disegno con il suo testo alternativo. */
  figure(alt: string, fn: () => void): void {
    if (this.decoration > 0) return fn();
    const element = this.doc.struct("Figure", { alt: pdfText(alt) });
    this.parents[this.parents.length - 1]!.add(element);
    element.add(fn);
    element.end();
  }

  /** Nome di chi emette il documento, in alto a destra in un riquadro verde chiaro (al posto del logo, non ancora deciso). */
  brand(): number {
    const label = pdfText(this.top);
    const width = Math.min(200, this.doc.font(BOLD).fontSize(11).widthOfString(label) + 32);
    this.box(MARGIN + CONTENT_WIDTH - width, MARGIN - 4, width, 30, COLORS.greenTint);
    this.write(this.top, MARGIN + CONTENT_WIDTH - width, MARGIN + 5, width, { font: BOLD, size: 11, color: COLORS.green, align: "center" });
    return width;
  }

  /** Dalla seconda pagina: solo il nome, piccolo, in alto. */
  private header(): void {
    this.artifact(() => {
      this.doc.font(BOLD).fontSize(10).fillColor(COLORS.green).text(pdfText(this.top), MARGIN, MARGIN, { width: CONTENT_WIDTH, lineBreak: false });
    }, "Pagination");
    this.y = MARGIN + 26;
  }

  /** Porta su una pagina nuova se quello che segue non ci sta. */
  ensure(height: number): void {
    if (this.y + height <= BOTTOM) return;
    this.doc.addPage();
    this.header();
  }

  height(text: string, font: string, size: number, width: number): number {
    return this.doc.font(font).fontSize(size).heightOfString(pdfText(text), { width, lineGap: 1.5 });
  }

  /** Scrive un pezzo di testo con la sua etichetta (di solito un paragrafo) e ne dice l'altezza. */
  write(text: string, x: number, y: number, width: number, opts: { font?: string; size?: number; color?: string; align?: "left" | "right" | "center"; tag?: Tag; scope?: "Row" | "Column"; actual?: string; colSpan?: number } = {}): number {
    const font = opts.font ?? FONT;
    const size = opts.size ?? 10.5;
    const draw = () =>
      this.doc
        .font(font)
        .fontSize(size)
        .fillColor(opts.color ?? COLORS.text)
        .text(pdfText(text), x, y, { width, align: opts.align ?? "left", lineGap: 1.5 });
    if (!pdfText(text).trim()) this.artifact(draw);
    else if (this.decoration > 0) draw();
    else {
      const element = this.doc.struct(opts.tag ?? "P", { ...(opts.scope ? { scope: opts.scope } : {}), ...(opts.actual ? { actual: pdfText(opts.actual) } : {}) } as never);
      // Una cella che prende tutta la riga (il titolo di un gruppo) lo dice, così la tabella resta regolare.
      if (opts.colSpan && opts.colSpan > 1) (element as unknown as { dictionary: { data: Record<string, unknown> } }).dictionary.data.A = { O: "Table", ColSpan: opts.colSpan };
      this.parents[this.parents.length - 1]!.add(element);
      element.add(draw);
      element.end();
    }
    return this.height(text, font, size, width);
  }

  line(y: number, color: string, width = 0.75): void {
    this.artifact(() => this.doc.moveTo(MARGIN, y).lineTo(MARGIN + CONTENT_WIDTH, y).lineWidth(width).strokeColor(color).stroke());
  }

  box(x: number, y: number, w: number, h: number, color: string): void {
    this.artifact(() => this.doc.roundedRect(x, y, w, h, 8).fill(color));
  }
}

function caps(text: string): string {
  return text.toLocaleUpperCase("it-IT");
}

function titleBlock(w: Writer, model: PdfDocumentModel): void {
  const size = w.dense ? 20 : 22;
  const titleWidth = CONTENT_WIDTH - w.brand() - 16;
  const titleHeight = w.height(model.title, BOLD, size, titleWidth);
  w.write(model.title, MARGIN, w.y, titleWidth, { font: BOLD, size, color: COLORS.heading, tag: "H1" });
  w.y += Math.max(titleHeight, 26) + 4;
  if (model.subtitle) {
    w.y += w.write(model.subtitle, MARGIN, w.y, CONTENT_WIDTH, { size: 10.5, color: COLORS.muted });
  }
  w.y += w.gap;
}

/** Titolo di una parte del documento (es. "Ricevute" e "Copie delle fatture" nel riepilogo dell'anno). */
function heading(w: Writer, block: Extract<PdfBlock, { type: "heading" }>): void {
  // Il titolo non resta da solo in fondo alla pagina: con sé almeno una riga.
  w.ensure(60);
  w.y += w.write(block.text, MARGIN, w.y, CONTENT_WIDTH, { font: BOLD, size: w.dense ? 12 : 13, color: COLORS.heading, tag: "H2" }) + (w.dense ? 5 : 8);
}

function amount(w: Writer, block: Extract<PdfBlock, { type: "amount" }>): void {
  const size = w.dense ? 15 : 16;
  const height = w.height(block.text, BOLD, size, CONTENT_WIDTH) + (block.detail ? w.height(block.detail, FONT, 9.5, CONTENT_WIDTH) + 4 : 0);
  w.ensure(height);
  w.y += w.write(block.text, MARGIN, w.y, CONTENT_WIDTH, { font: BOLD, size, color: COLORS.heading }) + 4;
  if (block.detail) w.y += w.write(block.detail, MARGIN, w.y, CONTENT_WIDTH, { size: 9.5, color: COLORS.muted });
  w.y += w.gap + 2;
}

function highlight(w: Writer, block: Extract<PdfBlock, { type: "highlight" }>): void {
  const detailHeight = block.detail ? w.height(block.detail, FONT, 10.5, CONTENT_WIDTH) + 6 : 0;
  w.ensure(14 + 34 + detailHeight);
  w.write(caps(block.label), MARGIN, w.y, CONTENT_WIDTH / 2, { font: BOLD, size: 8.5, color: COLORS.muted });
  if (block.badge) {
    const badge = caps(block.badge);
    const width = w.doc.font(BOLD).fontSize(8.5).widthOfString(pdfText(badge)) + 16;
    w.box(MARGIN + CONTENT_WIDTH - width, w.y - 4, width, 18, COLORS.greenTint);
    w.write(badge, MARGIN + CONTENT_WIDTH - width, w.y + 1, width, { font: BOLD, size: 8.5, color: COLORS.green, align: "center" });
  }
  w.y += 16;
  w.write(block.value, MARGIN, w.y, CONTENT_WIDTH, { font: BOLD, size: w.dense ? 22 : 24, color: COLORS.heading });
  w.y += w.dense ? 28 : 31;
  if (block.detail) w.y += w.write(block.detail, MARGIN, w.y, CONTENT_WIDTH, { size: 10.5, color: COLORS.muted }) + 6;
  w.y += w.gap - 6;
}

/** Dati del documento in colonna, etichetta e valore: "Numero  ABB/2026/0001". */
function meta(w: Writer, block: Extract<PdfBlock, { type: "meta" }>): void {
  const labelWidth = 120;
  const valueWidth = CONTENT_WIDTH - labelWidth;
  const heights = block.items.map((item) => Math.max(w.height(item.label, BOLD, 10, labelWidth - 8), w.height(item.value, FONT, 10, valueWidth)) + 3);
  w.ensure(heights.reduce((sum, h) => sum + h, 0));
  w.group("Table", () =>
    block.items.forEach((item, index) => {
      w.group("TR", () => {
        w.group("TH", () => w.write(item.label, MARGIN, w.y, labelWidth - 8, { font: BOLD, size: 10 }), { scope: "Row" });
        w.group("TD", () => w.write(item.value, MARGIN + labelWidth, w.y, valueWidth, { size: 10 }));
      });
      w.y += heights[index]!;
    }),
  );
  w.y += w.gap + 2;
}

/** "Da" e "Intestata a" affiancati, senza riquadri. */
function parties(w: Writer, block: Extract<PdfBlock, { type: "parties" }>): void {
  const gap = 24;
  const width = (CONTENT_WIDTH - gap * (block.parties.length - 1)) / block.parties.length;
  const heights = block.parties.map((p) => 13 + w.height(p.name || "—", BOLD, 10.5, width) + 2 + p.lines.reduce((sum, line) => sum + w.height(line, FONT, 10, width) + 1, 0));
  const height = Math.max(...heights);
  w.ensure(height);
  block.parties.forEach((party, index) => {
    const x = MARGIN + (width + gap) * index;
    let y = w.y;
    w.group("Div", () => {
      w.write(caps(party.label), x, y, width, { font: BOLD, size: 8, color: COLORS.muted });
      y += 13;
      y += w.write(party.name || "—", x, y, width, { font: BOLD, size: 10.5 }) + 2;
      for (const line of party.lines) y += w.write(line, x, y, width, { size: 10 }) + 1;
    });
  });
  w.y += height + w.gap + 4;
}

function tiles(w: Writer, block: Extract<PdfBlock, { type: "tiles" }>): void {
  const gap = 10;
  const width = (CONTENT_WIDTH - gap * (block.tiles.length - 1)) / block.tiles.length;
  // La nota sotto la cifra può andare su due righe ("Pagati 130,00 €, poi tolti 130,00 € per rimborsi e contestazioni").
  const noteHeight = Math.max(0, ...block.tiles.map((tile) => (tile.note ? w.height(tile.note, FONT, 7.5, width - 20) : 0)));
  const height = noteHeight > 0 ? Math.max(58, 41 + noteHeight + 7) : 48;
  w.ensure(height);
  block.tiles.forEach((tile, index) => {
    const x = MARGIN + (width + gap) * index;
    w.box(x, w.y, width, height, tile.strong ? COLORS.greenTint : COLORS.panel);
    // Il riquadro principale ha anche il bordo e la cifra scura: stampato in
    // bianco e nero il verde chiaro sparisce e il verde scuro diventa grigio
    // (docs/changelog/2026-12-02-documenti-quadratura.md).
    if (tile.strong) w.artifact(() => w.doc.roundedRect(x + 0.5, w.y + 0.5, width - 1, height - 1, 8).lineWidth(1).strokeColor(COLORS.green).stroke());
    w.group("Div", () => {
      w.write(tile.label, x + 10, w.y + 9, width - 20, { size: 9, color: tile.strong ? COLORS.green : COLORS.muted });
      w.write(tile.value, x + 10, w.y + 23, width - 20, { font: BOLD, size: 14, color: tile.strong ? COLORS.heading : undefined });
      if (tile.note) w.write(tile.note, x + 10, w.y + 41, width - 20, { size: 7.5, color: tile.strong ? COLORS.green : COLORS.muted });
    });
  });
  w.y += height + w.gap;
}

/** Una riga con l'importo a destra. */
function amountRow(w: Writer, row: { label: string; detail?: string | null; value: string }, opts: { divider: boolean }): void {
  const size = 10.5;
  const valueWidth = 120;
  const labelWidth = CONTENT_WIDTH - valueWidth - 12;
  const labelFont = FONT;
  const height = 7 + Math.max(w.height(row.label, labelFont, size, labelWidth) + (row.detail ? w.height(row.detail, FONT, 9, labelWidth) + 2 : 0), size + 3) + 7;
  w.ensure(height);
  let y = w.y + 7;
  w.group("TR", () => {
    w.group("TH", () => {
      y += w.write(row.label, MARGIN, y, labelWidth, { font: labelFont, size });
      if (row.detail) w.write(row.detail, MARGIN, y + 2, labelWidth, { size: 9, color: COLORS.muted });
    }, { scope: "Row" });
    w.write(row.value, MARGIN + CONTENT_WIDTH - valueWidth, w.y + 7, valueWidth, { size, align: "right", tag: "TD" });
  });
  w.y += height;
  if (opts.divider) w.line(w.y, COLORS.border);
}

function rows(w: Writer, block: Extract<PdfBlock, { type: "rows" }>): void {
  w.group("Table", () =>
    block.rows.forEach((row, index) => {
      if ("group" in row) {
        const height = w.height(row.group, BOLD, 11, CONTENT_WIDTH);
        w.ensure(height + 40);
        w.y += 10;
        w.group("TR", () => {
          w.y += w.write(row.group, MARGIN, w.y, CONTENT_WIDTH, { font: BOLD, size: 11, tag: "TD", colSpan: 2 });
        });
        return;
      }
      // L'ultima riga non ha la linea sotto: separano già i totali.
      amountRow(w, row, { divider: index < block.rows.length - 1 });
    }),
  );
  w.y += 6;
}

/** Totali nella metà destra, una riga sottile tra l'uno e l'altro e il totale in grassetto. */
function totals(w: Writer, block: Extract<PdfBlock, { type: "totals" }>): void {
  const x = MARGIN + CONTENT_WIDTH / 2;
  const width = CONTENT_WIDTH / 2;
  const valueWidth = 100;
  const labelWidth = width - valueWidth - 8;
  const rowHeight = (label: string, font: string, size: number) => w.height(label, font, size, labelWidth) + 9;
  const detailHeight = block.total.detail ? w.height(block.total.detail, FONT, 9, width) + 4 : 0;
  // Totali e linea del totale restano insieme sulla stessa pagina.
  w.ensure(block.rows.reduce((sum, row) => sum + rowHeight(row.label, FONT, 10), 0) + rowHeight(block.total.label, BOLD, 11.5) + detailHeight + 8);
  w.y += 4;
  w.group("Table", () => {
    for (const row of block.rows) {
      w.artifact(() => w.doc.moveTo(x, w.y).lineTo(x + width, w.y).lineWidth(0.75).strokeColor(COLORS.border).stroke());
      w.group("TR", () => {
        w.group("TH", () => w.write(row.label, x, w.y + 5, labelWidth, { size: 10 }), { scope: "Row" });
        w.group("TD", () => w.write(row.value, x + width - valueWidth, w.y + 5, valueWidth, { size: 10, align: "right" }));
      });
      w.y += rowHeight(row.label, FONT, 10);
    }
    w.artifact(() => w.doc.moveTo(x, w.y).lineTo(x + width, w.y).lineWidth(1.2).strokeColor(COLORS.text).stroke());
    w.group("TR", () => {
      w.group("TH", () => w.write(block.total.label, x, w.y + 6, labelWidth, { font: BOLD, size: 11.5 }), { scope: "Row" });
      w.group("TD", () => w.write(block.total.value, x + width - valueWidth, w.y + 6, valueWidth, { font: BOLD, size: 11.5, align: "right" }));
    });
  });
  w.y += rowHeight(block.total.label, BOLD, 11.5) + 2;
  if (block.total.detail) w.y += w.write(block.total.detail, x, w.y, width, { size: 9, color: COLORS.muted }) + 4;
  w.y += w.gap;
}

function table(w: Writer, block: Extract<PdfBlock, { type: "table" }>): void {
  const totalWidth = block.columns.reduce((sum, c) => sum + c.width, 0);
  const gap = 8;
  const widths = block.columns.map((c) => ((CONTENT_WIDTH - gap * (block.columns.length - 1)) * c.width) / totalWidth);
  const xs = widths.map((_, index) => MARGIN + widths.slice(0, index).reduce((sum, width) => sum + width + gap, 0));
  // L'intestazione ha le sue etichette solo la prima volta: ripetuta sulle
  // pagine dopo è decorazione, il lettore di schermo non la rilegge.
  let repeated = false;
  const head = () => {
    w.ensure(22);
    const draw = () =>
      w.group("TR", () =>
        block.columns.forEach((column, index) =>
          w.write(column.label, xs[index]!, w.y, widths[index]!, { size: 8.5, color: COLORS.muted, align: column.align ?? "left", tag: "TH", scope: "Column" }),
        ),
      );
    if (repeated) w.artifact(draw, "Pagination");
    else draw();
    repeated = true;
    w.y += 14;
    w.line(w.y, COLORS.text, 1);
  };
  w.group("Table", () => {
  head();
  // L'ultima riga (col suo gruppo) resta con quello che segue: mai i totali da
  // soli sull'ultima pagina (docs/changelog/2026-12-02-documenti-quadratura.md).
  const keep = block.keepWithNext ?? 0;
  const last = block.rows.length - 1;
  block.rows.forEach((row, index) => {
    const tail = index === last || (index === last - 1 && "group" in row) ? keep : 0;
    if ("group" in row) {
      // Titolo di un gruppo di righe (es. il lavoro nella fattura delle trattenute).
      const height = w.height(row.group, BOLD, 10, CONTENT_WIDTH);
      if (w.y + height + 40 + tail > BOTTOM) {
        w.ensure(height + 40);
        head();
      }
      w.y += 8;
      w.group("TR", () => {
        w.y += w.write(row.group, MARGIN, w.y, CONTENT_WIDTH, { font: BOLD, size: 10, tag: "TD", colSpan: block.columns.length });
      });
      return;
    }
    const cellHeight = (index: number) => w.height(row.cells[index] ?? "", FONT, 9.5, widths[index]!) + (row.details?.[index] ? w.height(row.details[index]!, FONT, 8.5, widths[index]!) + 1 : 0);
    const height = 6 + Math.max(...block.columns.map((_, index) => cellHeight(index))) + 6;
    if (w.y + height + tail > BOTTOM) {
      w.ensure(height + 40 + tail);
      head();
    }
    w.group("TR", () =>
      block.columns.forEach((column, index) =>
        w.group("TD", () => {
          let y = w.y + 6;
          y += w.write(row.cells[index] ?? "", xs[index]!, y, widths[index]!, { size: 9.5, align: column.align ?? "left" });
          const detail = row.details?.[index];
          if (detail) w.write(detail, xs[index]!, y + 1, widths[index]!, { size: 8.5, color: COLORS.muted, align: column.align ?? "left" });
        }),
      ),
    );
    w.y += height;
    w.line(w.y, COLORS.border);
  });
  });
  w.y += w.gap;
}

function note(w: Writer, block: Extract<PdfBlock, { type: "note" }>): void {
  const inner = CONTENT_WIDTH - 24;
  const heights = block.lines.map((line) => w.height(line, FONT, 10.5, inner));
  const height = 20 + heights.reduce((sum, h) => sum + h, 0) + (block.lines.length - 1) * 5;
  w.ensure(height);
  w.box(MARGIN, w.y, CONTENT_WIDTH, height, block.tone === "green" ? COLORS.greenTint : COLORS.sandTint);
  let y = w.y + 10;
  block.lines.forEach((line, index) => {
    w.write(line, MARGIN + 12, y, inner, { size: 10.5 });
    y += heights[index]! + 5;
  });
  w.y += height + w.gap;
}

function text(w: Writer, block: Extract<PdfBlock, { type: "text" }>): void {
  for (const line of block.lines) {
    const size = block.muted ? 9.5 : 10.5;
    w.ensure(w.height(line, FONT, size, CONTENT_WIDTH));
    w.y += w.write(line, MARGIN, w.y, CONTENT_WIDTH, { size, color: block.muted ? COLORS.muted : COLORS.text }) + 4;
  }
  w.y += w.gap - 4;
}

const CHOICE_INDENT = 20;

function choices(w: Writer, block: Extract<PdfBlock, { type: "choices" }>): void {
  const width = CONTENT_WIDTH - CHOICE_INDENT;
  w.group("L", () =>
  block.items.forEach((item, index) => {
    const faded = block.decided && !item.chosen;
    const titleHeight = w.height(item.title, BOLD, 10.5, width);
    const detailHeight = item.detail ? w.height(item.detail, FONT, 9.5, width) + 2 : 0;
    w.ensure(titleHeight + detailHeight);
    // Pallino all'altezza della prima riga: pieno e verde se è il modo scelto, altrimenti solo il bordo.
    const cx = MARGIN + 5;
    const cy = w.y + 6;
    w.artifact(() => {
      if (item.chosen) w.doc.circle(cx, cy, 4.5).fill(COLORS.green);
      else w.doc.circle(cx, cy, 4.5).lineWidth(1).strokeColor(faded ? COLORS.border : COLORS.muted).stroke();
    });
    // Il pallino non si legge: chi ascolta sente "Scelto:" davanti al modo scelto.
    const said = block.decided || item.chosen ? `${item.chosen ? "Scelto" : "Non scelto"}: ${item.title}` : undefined;
    w.group("LI", () =>
      w.group("LBody", () => {
        w.write(item.title, MARGIN + CHOICE_INDENT, w.y, width, { font: BOLD, size: 10.5, color: faded ? COLORS.muted : COLORS.text, actual: said });
        w.y += titleHeight;
        if (item.detail) w.y += w.write(item.detail, MARGIN + CHOICE_INDENT, w.y + 2, width, { size: 9.5, color: COLORS.muted }) + 2;
      }),
    );
    if (index < block.items.length - 1) w.y += 8;
  }),
  );
  w.y += w.gap;
}

const STAMP = { width: 92, height: 72 };

function signature(w: Writer, block: Extract<PdfBlock, { type: "signature" }>): void {
  w.ensure(block.stamp ? STAMP.height + 24 : 60);
  w.y += block.stamp ? 8 : 24;
  let x = MARGIN;
  if (block.stamp) {
    // Spazio per la marca da bollo, tratteggiato: la si incolla sull'originale.
    w.artifact(() => {
      w.doc.save();
      w.doc.roundedRect(MARGIN, w.y, STAMP.width, STAMP.height, 6).dash(3, { space: 3 }).lineWidth(0.75).strokeColor(COLORS.muted).stroke();
      w.doc.restore();
      w.doc.undash();
    });
    w.write("Marca da bollo\n2 €", MARGIN, w.y + STAMP.height / 2 - 11, STAMP.width, { size: 8.5, color: COLORS.muted, align: "center" });
    x = MARGIN + STAMP.width + 40;
    w.y += STAMP.height - 18;
  }
  w.write(block.label, x, w.y, 60, { size: 10.5 });
  w.artifact(() =>
    w.doc
      .moveTo(x + 40, w.y + 12)
      .lineTo(x + 250, w.y + 12)
      .lineWidth(0.75)
      .strokeColor(COLORS.text)
      .stroke(),
  );
  w.y += 24 + w.gap;
}

const IMAGE_HEIGHT = 220;
const QR_SIZE = 130;

/** QR a vettori (quadratini pieni), nitido anche stampato in grande. */
function qr(w: Writer, block: Extract<PdfBlock, { type: "qr" }>): void {
  const code = qrcode(0, "M");
  code.addData(block.url);
  code.make();
  const count = code.getModuleCount();
  const quiet = 4;
  const cell = QR_SIZE / (count + quiet * 2);
  const textX = MARGIN + QR_SIZE + 20;
  const textWidth = CONTENT_WIDTH - QR_SIZE - 20;
  w.ensure(QR_SIZE);
  const top = w.y;
  w.figure(`Codice QR che apre ${block.url.replace(/^https?:\/\//, "")}`, () => {
    w.doc.rect(MARGIN, top, QR_SIZE, QR_SIZE).fill("#FFFFFF");
    for (let row = 0; row < count; row += 1) {
      for (let col = 0; col < count; col += 1) {
        if (code.isDark(row, col)) w.doc.rect(MARGIN + (col + quiet) * cell, top + (row + quiet) * cell, cell, cell).fill(COLORS.text);
      }
    }
  });
  let y = top + 18;
  y += w.write(block.label, textX, y, textWidth, { font: BOLD, size: 11 }) + 6;
  y += w.write(block.url.replace(/^https?:\/\//, ""), textX, y, textWidth, { font: BOLD, size: 13, color: COLORS.green }) + 8;
  if (block.caption) w.write(block.caption, textX, y, textWidth, { size: 9.5, color: COLORS.muted });
  w.y = top + QR_SIZE + w.gap;
}

function images(w: Writer, block: Extract<PdfBlock, { type: "images" }>): void {
  const gap = 12;
  const width = (CONTENT_WIDTH - gap) / 2;
  for (let index = 0; index < block.images.length; index += 2) {
    const pair = block.images.slice(index, index + 2);
    const captionHeight = Math.max(0, ...pair.map((image) => (image.caption ? w.height(image.caption, FONT, 9, width) + 4 : 0)));
    w.ensure(IMAGE_HEIGHT + captionHeight);
    pair.forEach((image, column) => {
      const x = MARGIN + (width + gap) * column;
      w.box(x, w.y, width, IMAGE_HEIGHT, COLORS.panel);
      // La foto si apre prima di disegnarla: un errore a metà lascerebbe
      // un'etichetta aperta e il file non sarebbe più PDF/A.
      let picture: unknown = null;
      try {
        picture = (w.doc as unknown as { openImage(data: Buffer): unknown }).openImage(image.data);
      } catch {
        picture = null;
      }
      if (picture) w.figure(image.caption || "Foto", () => w.doc.image(picture as Buffer, x, w.y, { fit: [width, IMAGE_HEIGHT], align: "center", valign: "center" }));
      // Formato che pdfkit non sa leggere: resta il riquadro con la didascalia.
      else w.write("Foto non leggibile", x, w.y + IMAGE_HEIGHT / 2 - 6, width, { size: 9, color: COLORS.muted, align: "center" });
      if (image.caption) w.write(image.caption, x, w.y + IMAGE_HEIGHT + 4, width, { size: 9, color: COLORS.muted });
    });
    w.y += IMAGE_HEIGHT + captionHeight + gap;
  }
  w.y += w.gap - gap;
}

/** Il PDF del documento, pronto da mandare o allegare. */
export function renderDocumentPdf(model: PdfDocumentModel): Promise<Buffer> {
  // Se con lo spazio normale l'ultima pagina avrebbe solo qualche riga (per
  // esempio la nota finale della fattura), si stringono gli spazi tra i blocchi
  // e si tiene la versione con meno pagine (pacchetto per il commercialista).
  // Se non basta, anche titoli e totale in evidenza un po' più piccoli.
  let w = layout(model, GAP);
  const pages = w.doc.bufferedPageRange().count;
  if (pages > 1 && w.y - (MARGIN + 26) <= SHORT_LAST_PAGE) {
    for (const dense of [false, true]) {
      const compact = layout(model, COMPACT_GAP, dense);
      if (compact.doc.bufferedPageRange().count < pages) {
        w = compact;
        break;
      }
    }
  }
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    w.doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    w.doc.on("end", () => resolve(Buffer.concat(chunks)));
    w.doc.on("error", reject);
  });

  // Piede su ogni pagina: riferimento del documento e sito a sinistra, "Pagina 1 di 2" a destra.
  const range = w.doc.bufferedPageRange();
  const url = frontendUrl().replace(/^https?:\/\//, "");
  const site = model.issuedBy ? `Preparato con ${EMAIL_BRAND.name} (${url})` : url;
  const left = [model.footer, site].filter(Boolean).join(" · ");
  for (let index = 0; index < range.count; index += 1) {
    w.doc.switchToPage(range.start + index);
    const y = PAGE.height - 44;
    // Piè di pagina ripetuto: decorazione, il lettore di schermo lo salta.
    w.artifact(() => {
      w.line(y - 8, COLORS.border);
      w.write(left, MARGIN, y, CONTENT_WIDTH - 90, { size: 8, color: COLORS.muted });
      w.write(`Pagina ${index + 1} di ${range.count}`, MARGIN + CONTENT_WIDTH - 90, y, 90, { size: 8, color: COLORS.muted, align: "right" });
    }, "Pagination");
  }
  w.doc.end();
  return done;
}

/** Impagina tutti i blocchi del documento, senza ancora chiuderlo (esportata per i test). */
export function layout(model: PdfDocumentModel, gap: number, dense = false): Writer {
  const w = new Writer(model.title, model.issuedBy || EMAIL_BRAND.name, gap, dense);
  titleBlock(w, model);
  for (const block of model.blocks) {
    if (block.type === "heading") heading(w, block);
    else if (block.type === "highlight") highlight(w, block);
    else if (block.type === "amount") amount(w, block);
    else if (block.type === "meta") meta(w, block);
    else if (block.type === "parties") parties(w, block);
    else if (block.type === "tiles") tiles(w, block);
    else if (block.type === "rows") rows(w, block);
    else if (block.type === "totals") totals(w, block);
    else if (block.type === "table") table(w, block);
    else if (block.type === "note") note(w, block);
    else if (block.type === "text") text(w, block);
    else if (block.type === "choices") choices(w, block);
    else if (block.type === "images") images(w, block);
    else if (block.type === "qr") qr(w, block);
    else signature(w, block);
  }
  return w;
}

/** Il PDF come file da scaricare. */
export function pdfResponse(pdf: Buffer, fileName: string): StreamableFile {
  return new StreamableFile(pdf, { type: "application/pdf", disposition: `attachment; filename="${fileName}"`, length: pdf.length });
}
