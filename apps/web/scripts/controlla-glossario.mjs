// Una parola per ogni momento del lavoro (docs/glossario.md, collaudo del
// 29/10 O-03 e dell'8/11 E6-09): nei testi per clienti e professionisti mai
// "intervento", "prenotazione", "Da quotare", "lavoro completato/ottenuto",
// e nei soldi mai "Bloccati", "Pagato a te", "pagato a mano", "provvigione".
// Controlla le pagine del sito, i testi condivisi e tutta l'API (email,
// notifiche, WhatsApp, errori, e anche le email che partono da un'azione in
// Admin: le leggono clienti e professionisti); salta test, commenti e le
// pagine admin del sito, che legge solo chi gestisce.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const repo = new URL("../../..", import.meta.url).pathname;
const roots = ["apps/web/src", "packages/shared/src", "packages/ui/src", "apps/api/src"];
const webAdmin = new Set(["apps/web/src/app/admin", "apps/web/src/components/admin"].map((dir) => join(repo, dir)));
const PHRASES = [
  [/\b(l'|un |dell'|sull'|all'|nell'|quest'|questo |ogni |nuovo )intervent[oi]\b/i, "lavoro o appuntamento"],
  [/\b(la|una|della|alla|nella|le|delle|nuova|nuove|questa|tua|tue) prenotazion[ei]\b/i, "lavoro o appuntamento"],
  [/\blavor[oi] (completat|ottenut|conclus)[oi]\b/i, "lavoro terminato o fissato"],
  [/\bDa quotare\b/, "Da rispondere"],
  // Le parole dei soldi (docs/glossario.md, "I soldi", docs/changelog/2026-12-02-documenti-quadratura.md):
  // "Bloccati" non si capiva (domanda di Luca sull'estratto, 01/12/2026).
  [/\b(soldi|pagament[oi]|import[oi])\s+bloccat[ioe]\b|\bBloccati\s*(:|\d)/i, "In attesa (pagato online, aspetta la conferma del lavoro)"],
  [/\bPagato a te\b/i, "Arrivati sul tuo conto o Sbloccato"],
  [/\b(pagat[oi]|pagament[oi]|incassat[oi]|saldat[oi])\s+a mano\b/i, "pagamento diretto"],
  [/\bprovvigion[ei]\b/i, "trattenuta (pagine) o commissione (Termini e fatture)"],
  // Etichette delle schede (docs/glossario.md, docs/changelog/2026-12-17-pagine-che-si-capiscono.md).
  [/\bfuori abbonamento\b/i, "non conta nei lavori"],
  [/\bScelto tra \$?\{?\d*/, "Per te e altri N"],
  // "badge" e "bollino" si leggevano nella stessa pagina: resta "bollino" (Luca, 17/12/2026).
  [/\b(il|un|del|al|con|col|nel|dal|sul) badge\b|\bBadge \\?"?Verificato/i, "bollino"],
  // "Confermi il lavoro" si leggeva "accetti il preventivo" (lettura a freddo del 17/12,
  // docs/changelog/2026-12-17-scritte-pagamenti-chiare.md).
  [/\bconferm(i|a|ano) il lavoro\b|\ba lavoro confermato\b/i, "conferma che il lavoro è terminato"],
  // Il nome "Pagamento protetto" è stato tolto da tutto il sito (Luca, 17/12/2026: "dobbiamo essere
  // inattaccabili", docs/changelog/2026-12-17-percentuali-e-sette-giorni.md).
  [/\b(pagament[oi]|acconto)( online)? protett[oi]\b/i, '"Come funziona" e la frase su chi riceve i soldi e quando'],
  // Una parola sola, quella del pulsante "Annulla il lavoro": "appuntamento annullato" lasciava il dubbio
  // "solo quel giorno o tutto?" (Luca, 22/12/2026, docs/changelog/2026-12-22-scritte-pagamenti-ottavo-giro.md).
  [/\bappuntamento annullato\b|\bannullat[oa] l['’]appuntamento\b|\briaprire (l['’]|un )appuntamento\b/i, "lavoro annullato, riaprire il lavoro"],
];

const files = [];
for (const root of roots) (function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      if (name !== "node_modules" && name !== "dist" && !webAdmin.has(path)) walk(path);
    } else if (/\.(tsx?|mjs)$/.test(name) && !/\.(test|spec)\./.test(name)) files.push(path);
  }
})(join(repo, root));

const errors = [];
for (const file of files) {
  readFileSync(file, "utf8").split("\n").forEach((line, index) => {
    const code = line.trim();
    if (line.includes("glossario: ok")) return;
    if (code.startsWith("//") || code.startsWith("*") || code.startsWith("/*") || code.startsWith("{/*")) return;
    // Un commento in coda alla riga non conta.
    const text = line.replace(/\s\/\/\s.*$/, "");
    for (const [phrase, better] of PHRASES) {
      const match = text.match(phrase);
      if (match) errors.push(`${relative(repo, file)}:${index + 1}: "${match[0]}" (usa: ${better})`);
    }
  });
}
if (errors.length > 0) {
  console.error("Parole fuori dal glossario (docs/glossario.md):\n" + errors.join("\n"));
  process.exit(1);
}
