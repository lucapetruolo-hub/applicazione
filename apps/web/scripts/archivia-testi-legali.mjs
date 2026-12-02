#!/usr/bin/env node
// Copia di Termini e Privacy per ogni data "Ultimo aggiornamento"
// (docs/changelog/2026-12-02-registro-e-fornitori.md, miglioria approvata da
// Luca dopo l'ispezione simulata del 2/12/2026). All'iscrizione salviamo la
// versione accettata (`User.legalConsentVersion` = la data mostrata): con
// questo archivio il testo di quel giorno si legge subito, senza ricostruirlo
// dalla storia di git.
//
// Uso (da apps/web):
//   node scripts/archivia-testi-legali.mjs            controlla che ci sia la
//                                                     copia della data attuale
//                                                     (CI, senza build)
//   node scripts/archivia-testi-legali.mjs --scrivi   dopo `pnpm build`, scrive
//                                                     la copia dal testo della
//                                                     pagina costruita

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const WEB = join(dirname(fileURLToPath(import.meta.url)), "..");
const ARCHIVIO = join(WEB, "../../docs/legale/versioni");
const PAGINE = ["termini", "privacy"];
const MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];

/** "26 novembre 2026" → "2026-11-26". */
export function dataIso(testo) {
  const match = /^(\d{1,2}) ([a-z]+) (\d{4})$/.exec(testo.trim());
  const mese = match ? MESI.indexOf(match[2]) : -1;
  if (!match || mese < 0) throw new Error(`Data non riconosciuta: "${testo}"`);
  return `${match[3]}-${String(mese + 1).padStart(2, "0")}-${match[1].padStart(2, "0")}`;
}

export function dataDellaPagina(sorgente) {
  const match = /updatedAt="([^"]+)"/.exec(sorgente);
  if (!match) throw new Error("updatedAt non trovato");
  return dataIso(match[1]);
}

/** Testo leggibile del <main> della pagina costruita da Next.js. */
export function testoDaHtml(html) {
  const inizio = html.indexOf("<main");
  const fine = html.indexOf("</main>");
  if (inizio < 0 || fine < 0) throw new Error("<main> non trovato nella pagina costruita");
  return html
    .slice(inizio, fine)
    .replace(/<(script|style)[\s\S]*?<\/\1>/g, "")
    .replace(/<\/(p|h1|h2|h3|li|div|summary|tr)>/g, "\n")
    // Titoli dei punti: <span class="... font_heading ...">, come nella pagina.
    .replace(/<span[^>]*font_heading[^>]*>([\s\S]*?)<\/span>/g, "\n## $1\n")
    .replace(/<\/span>/g, "</span> ")
    .replace(/<br\s*\/?>/g, "\n")
    .replace(/<h2[^>]*>/g, "\n## ")
    .replace(/<li[^>]*>/g, "- ")
    .replace(/<[^>]+>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .split("\n")
    .map((riga) => riga.replace(/\s+/g, " ").trim())
    .filter((riga, i, righe) => riga !== "" || (righe[i - 1] ?? "") !== "")
    .join("\n")
    .trim();
}

const file = (pagina, data) => join(ARCHIVIO, `${pagina}-${data}.md`);

if (import.meta.url === `file://${process.argv[1]}`) {
  const scrivi = process.argv.includes("--scrivi");
  const mancanti = [];
  for (const pagina of PAGINE) {
    const data = dataDellaPagina(readFileSync(join(WEB, `src/app/${pagina}/page.tsx`), "utf8"));
    const destinazione = file(pagina, data);
    if (scrivi) {
      const html = readFileSync(join(WEB, `.next/server/app/${pagina}.html`), "utf8");
      mkdirSync(ARCHIVIO, { recursive: true });
      writeFileSync(destinazione, `<!-- Testo pubblicato su /${pagina} con data ${data}, copiato dalla pagina costruita (apps/web/scripts/archivia-testi-legali.mjs). -->\n\n${testoDaHtml(html)}\n`);
      console.log(`Scritta ${destinazione}`);
    } else if (!existsSync(destinazione)) {
      mancanti.push(`/${pagina} ha la data ${data} ma manca docs/legale/versioni/${pagina}-${data}.md: dopo \`pnpm --filter @professionisti/web build\` esegui \`node apps/web/scripts/archivia-testi-legali.mjs --scrivi\`.`);
    }
  }
  if (mancanti.length > 0) {
    for (const riga of mancanti) console.error(`::error::${riga}`);
    process.exit(1);
  }
  if (!scrivi) console.log("Testi legali archiviati per le date attuali.");
}
