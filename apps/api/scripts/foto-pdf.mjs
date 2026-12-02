/**
 * Foto dei PDF contro i passi indietro (docs/changelog/2026-12-02-documenti-quadratura.md).
 * Confronta pagina per pagina due giri del pacchetto di esempio
 * (`scripts/pacchetto-commercialista.ts`), uno dal ramo principale e uno
 * dalla PR, fatti sulla stessa macchina: così le differenze sono solo quelle
 * del codice, non di caratteri o versioni di poppler.
 *
 * Uso: `node scripts/foto-pdf.mjs <cartella-prima> <cartella-dopo> <cartella-differenze>`
 * Serve `pdftoppm` (poppler-utils). Scrive una tabella in Markdown (anche nel
 * riepilogo della CI) e un'immagine con le differenze in rosso per ogni
 * pagina cambiata. Non blocca: un cambio voluto è normale, la tabella dice
 * quali documenti guardare prima di unire.
 */
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import pixelmatch from "pixelmatch";
import { PNG } from "pngjs";

const [before, after, out] = process.argv.slice(2);
if (!before || !after || !out) {
  console.error("Uso: node scripts/foto-pdf.mjs <prima> <dopo> <differenze>");
  process.exit(2);
}
mkdirSync(out, { recursive: true });

/** Una PNG per pagina, in scala di grigi come una stampa in bianco e nero. */
function pages(pdf, dir) {
  mkdirSync(dir, { recursive: true });
  const prefix = join(dir, basename(pdf, ".pdf"));
  execFileSync("pdftoppm", ["-r", "60", "-gray", "-png", pdf, prefix]);
  return readdirSync(dir)
    .filter((f) => f.startsWith(basename(pdf, ".pdf")) && f.endsWith(".png"))
    .sort()
    .map((f) => join(dir, f));
}

const rows = [];
const pdfs = new Set([...readdirSync(before), ...readdirSync(after)].filter((f) => f.endsWith(".pdf")));
for (const name of [...pdfs].sort()) {
  const a = join(before, name);
  const b = join(after, name);
  if (!existsSync(a)) { rows.push([name, "nuovo", "", ""]); continue; }
  if (!existsSync(b)) { rows.push([name, "tolto", "", ""]); continue; }
  const pa = pages(a, join(out, "prima"));
  const pb = pages(b, join(out, "dopo"));
  const changed = [];
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if (!pa[i] || !pb[i]) { changed.push(`p. ${i + 1} ${pa[i] ? "tolta" : "nuova"}`); continue; }
    const ia = PNG.sync.read(readFileSync(pa[i]));
    const ib = PNG.sync.read(readFileSync(pb[i]));
    if (ia.width !== ib.width || ia.height !== ib.height) { changed.push(`p. ${i + 1} misura`); continue; }
    const diff = new PNG({ width: ia.width, height: ia.height });
    const pixels = pixelmatch(ia.data, ib.data, diff.data, ia.width, ia.height, { threshold: 0.1 });
    if (pixels > 0) {
      changed.push(`p. ${i + 1}: ${((pixels / (ia.width * ia.height)) * 100).toFixed(2)}%`);
      writeFileSync(join(out, `${basename(name, ".pdf")}-p${i + 1}-differenze.png`), PNG.sync.write(diff));
    }
  }
  rows.push([name, changed.length ? "cambiato" : "uguale", `${pa.length} → ${pb.length}`, changed.join(", ")]);
}

const table = [
  "### Foto dei PDF (in bianco e nero)",
  "",
  "| Documento | Esito | Pagine | Dove |",
  "|---|---|---|---|",
  ...rows.map((r) => `| ${r.join(" | ")} |`),
  "",
  rows.some((r) => r[1] !== "uguale")
    ? "Controlla le immagini nell'artefatto «foto-pdf»: in rosso quello che è cambiato. Se il cambio non era voluto, è un passo indietro."
    : "Nessun documento cambiato.",
].join("\n");
console.log(table);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, table + "\n");
