// Frasi corte in vista (Luca, 23/12/2026, scelta 6 di "meno parole",
// docs/changelog/2026-12-23-meno-parole-sul-sito.md): nessuna frase nuova
// oltre le 25 parole nei testi che le persone leggono (pagine, componenti,
// email, testi condivisi). Le frasi lunghe che ci sono già stanno nell'elenco
// frasi-lunghe-esistenti.txt: si possono solo accorciare o togliere, mai
// aggiungerne di nuove. La spiegazione lunga va nella "i" (InfoTip) o nella
// pagina "Scopri di più": lì è ammessa, come nei testi legali.
//
// Si conta una frase alla volta (fino a . ! ? o a capo), non il paragrafo.
// Ammesse: dentro <InfoTip>, nelle pagine legali, in Admin, nei test, e su una
// riga con il commento "frasi-lunghe: ok" (con il motivo).
//
// `node scripts/controlla-frasi-lunghe.mjs --aggiorna` riscrive l'elenco dopo
// aver accorciato delle frasi.
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative } from "node:path";

const require = createRequire(import.meta.url);
const ts = require("typescript");

const MAX_PAROLE = 25;
const repo = new URL("../../..", import.meta.url).pathname;
const baselinePath = new URL("./frasi-lunghe-esistenti.txt", import.meta.url).pathname;
const dirs = ["apps/web/src", "apps/api/src/email/templates", "packages/shared/src"];
// Testi legali e pagine "Scopri di più" complete: devono dire tutto (Termini, Privacy, ...).
const skip = [
  /\/admin\//,
  /\.test\.tsx?$/,
  /\/app\/(termini|privacy|cookie|note-legali|accessibilita|registro-trattamenti)\//,
  /\/legal(Texts|Archive)?[^/]*\.ts$/,
  /packages\/shared\/src\/(categories|problemMatch|comuni|istat|termsChanges)[^/]*\.ts$/,
  /packages\/shared\/src\/data\//,
];

const files = [];
for (const dir of dirs)
  (function walk(path) {
    for (const name of readdirSync(path)) {
      const full = join(path, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(name) && !name.endsWith(".d.ts")) {
        const rel = relative(repo, full);
        if (!skip.some((re) => re.test("/" + rel))) files.push(rel);
      }
    }
  })(join(repo, dir));

function insideSkipped(node) {
  for (let n = node.parent; n; n = n.parent) {
    if (ts.isJsxElement(n) && n.openingElement.tagName.getText() === "InfoTip") return true;
    if (ts.isJsxAttribute(n) && /^(more|className|style|href|src|d|points|viewBox)$/.test(n.name.getText())) return true;
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n) || ts.isTypeNode(n)) return true;
    if (ts.isCallExpression(n) && /^(require|import|console\.\w+|logger\.\w+|this\.logger\.\w+|describe|it|test)$/.test(n.expression.getText())) return true;
    if (ts.isNewExpression(n) && /Error|Exception/.test(n.expression.getText())) return false;
  }
  return false;
}

const normalize = (s) => s.replace(/\s+/g, " ").trim();
function longSentences(text) {
  return normalize(text)
    .split(/(?<=[.!?:;])\s+(?=[A-ZÀ-Ü"“«(])/)
    .filter((sentence) => sentence.split(" ").filter((w) => /[\p{L}\p{N}]/u.test(w)).length > MAX_PAROLE);
}

const found = new Map();
for (const rel of files) {
  const source = readFileSync(join(repo, rel), "utf8");
  const lines = source.split("\n");
  const sf = ts.createSourceFile(rel, source, ts.ScriptTarget.Latest, true, rel.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const check = (node, text) => {
    if (insideSkipped(node)) return;
    // CSS dentro <style jsx> o simili: non è testo da leggere.
    if (/[{;]\s*[a-z-]+\s*:|\/\*/.test(text)) return;
    const line = sf.getLineAndCharacterOfPosition(node.getStart()).line;
    if (/frasi-lunghe: ok/.test(lines[line] ?? "") || /frasi-lunghe: ok/.test(lines[line - 1] ?? "")) return;
    for (const sentence of longSentences(text)) {
      const key = `${rel}\t${sentence.slice(0, 90)}`;
      if (!found.has(key)) found.set(key, line + 1);
    }
  };
  (function visit(node) {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) check(node, node.text);
    else if (ts.isTemplateExpression(node)) check(node, [node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join(" X "));
    else if (ts.isJsxText(node) && node.text.trim()) check(node, node.text);
    ts.forEachChild(node, visit);
  })(sf);
}

const keys = [...found.keys()].sort();
if (process.argv.includes("--aggiorna")) {
  writeFileSync(baselinePath, keys.join("\n") + "\n");
  console.log(`frasi-lunghe-esistenti.txt: ${keys.length} frasi oltre le ${MAX_PAROLE} parole.`);
  process.exit(0);
}
const baseline = new Set(readFileSync(baselinePath, "utf8").split("\n").filter(Boolean));
const nuove = keys.filter((k) => !baseline.has(k));
const sparite = [...baseline].filter((k) => !found.has(k));
if (sparite.length) console.log(`Frasi lunghe accorciate o tolte: ${sparite.length}. Aggiorna l'elenco con "node apps/web/scripts/controlla-frasi-lunghe.mjs --aggiorna".`);
if (nuove.length) {
  console.error(`Frasi nuove oltre le ${MAX_PAROLE} parole (riga corta in vista, il resto nella "i" o in "Scopri di più"):`);
  for (const k of nuove) {
    const [file, text] = k.split("\t");
    console.error(`  ${file}:${found.get(k)}  ${text}…`);
  }
  process.exit(1);
}
console.log(`Frasi lunghe: nessuna nuova (${keys.length} già note, da accorciare).`);
