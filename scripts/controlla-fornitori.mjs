#!/usr/bin/env node
// Fornitori esterni sempre scritti nel registro dei trattamenti e nella
// Privacy (docs/changelog/2026-12-02-registro-e-fornitori.md, miglioria
// approvata da Luca dopo l'ispezione simulata del 2/12/2026: il registro era
// rimasto senza Anthropic, OpenRouter e Cloudflare Turnstile).
//
// Cerca nel codice del sito e dell'API gli indirizzi https:// e i pacchetti
// dei servizi esterni. Ogni servizio trovato deve stare in FORNITORI qui
// sotto, e ogni fornitore deve essere nominato in docs/registro-trattamenti.md
// e nella pagina /privacy (salvo quelli che non ricevono dati personali, con
// il motivo). Un indirizzo nuovo che non è né un fornitore né un semplice
// link (IGNORATI) fa diventare rossa la CI.
//
// Uso: node scripts/controlla-fornitori.mjs

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const REGISTRO = "docs/registro-trattamenti.md";
const PRIVACY = "apps/web/src/app/privacy/page.tsx";
const CARTELLE = ["apps/api/src", "apps/web/src"];
const PACCHETTI = ["apps/api/package.json", "apps/web/package.json"];

/**
 * nome: come compare nel registro e nella Privacy.
 * privacy: false solo se il servizio non riceve dati personali (motivo obbligatorio).
 */
export const FORNITORI = [
  { nome: "Render", hosts: [], pacchetti: [] },
  { nome: "Vercel", hosts: [/\.vercel\.app$/, /^va\.vercel-scripts\.com$/], pacchetti: ["@vercel/analytics"] },
  { nome: "Cloudinary", hosts: [/cloudinary\.com$/], pacchetti: ["cloudinary"] },
  { nome: "Resend", hosts: [/resend\.(com|dev)$/], pacchetti: ["resend"] },
  {
    nome: "Google",
    hosts: [/^accounts\.google\.com$/, /googleapis\.com$/, /^lh3\.googleusercontent\.com$/, /^fonts\.gstatic\.com$/],
    pacchetti: ["google-auth-library", "@vis.gl/react-google-maps"],
  },
  { nome: "Sentry", hosts: [/sentry\.io$/], pacchetti: ["@sentry/nestjs", "@sentry/nextjs", "@sentry/node"] },
  // Nessun indirizzo nel codice del sito: la copia parte da .github/workflows/copia-database.yml.
  { nome: "Backblaze", hosts: [/backblazeb2\.com$/], pacchetti: [] },
  { nome: "Stripe", hosts: [/\.stripe\.com$/], pacchetti: ["stripe", "@stripe/stripe-js"] },
  { nome: "VIES", hosts: [/^ec\.europa\.eu$/], pacchetti: [] },
  { nome: "Openapi", hosts: [/openapi\.(it|com)$/], pacchetti: [] },
  { nome: "Didit", hosts: [/didit\.me$/], pacchetti: [] },
  { nome: "Meta", hosts: [/^graph\.facebook\.com$/], pacchetti: [] },
  { nome: "Anthropic", hosts: [/anthropic\.com$/], pacchetti: ["@anthropic-ai/sdk"] },
  { nome: "OpenRouter", hosts: [/^openrouter\.ai$/], pacchetti: [] },
  { nome: "Cloudflare", hosts: [/^challenges\.cloudflare\.com$/], pacchetti: [] },
  { nome: "Open-Meteo", hosts: [/open-meteo\.com$/], pacchetti: [] },
  {
    nome: "endoflife.date",
    hosts: [/^endoflife\.date$/],
    pacchetti: [],
    privacy: false,
    motivo: "il server legge solo il calendario pubblico delle versioni di PostgreSQL, senza dati delle persone",
  },
];

/** Indirizzi che sono solo link aperti dalla persona, esempi nei testi o spazi dei nomi XML: nessun dato parte da noi. */
const IGNORATI = [
  /^localhost$/,
  /(^|\.)example(\.|$)/,
  /^(esempio|sito|altro|altro-sito|x|didit|notgoogle|www\.nomedelsito)(\.|$)/,
  /\.test$/,
  /^schema\.org$/,
  /^www\.w3\.org$/,
  // Nome dello schema PDF/UA nei metadati dei PDF, non un servizio (docs/changelog/2026-12-09-pdf-accessibili.md).
  /^www\.aiim\.org$/,
  /^wa\.me$/,
  /^(calendar|meet|mail)\.google\.com$/,
  /^www\.google\.[a-z.]+$/,
  /^mail\.(libero|virgilio|yahoo)\.(it|com)$/,
  /^outlook\.live\.com$/,
  /^www\.icloud\.com$/,
  /^l\.instagram\.com$/,
  /^www\.bing\.com$/,
  /^www\.paginegialle\.it$/,
  /^ivaservizi\.agenziaentrate\.gov\.it$/,
  /^www\.fatturapa\.gov\.it$/,
];

function* fileDiCodice(dir) {
  for (const nome of readdirSync(dir)) {
    const percorso = join(dir, nome);
    if (statSync(percorso).isDirectory()) {
      if (nome === "node_modules" || nome === "__tests__") continue;
      yield* fileDiCodice(percorso);
    } else if (/\.(ts|tsx|mjs|js)$/.test(nome) && !/\.(test|spec)\.[a-z]+$/.test(nome)) {
      yield percorso;
    }
  }
}

export function trovaHost(testi) {
  const hosts = new Map();
  for (const [file, testo] of testi) {
    for (const match of testo.matchAll(/https?:\/\/([a-zA-Z0-9.-]+)/g)) {
      const host = match[1].toLowerCase().replace(/\.$/, "");
      if (!hosts.has(host)) hosts.set(host, file);
    }
  }
  return hosts;
}

export function controlla({ testi, dipendenze, registro, privacy }) {
  const errori = [];
  for (const [host, file] of trovaHost(testi)) {
    if (IGNORATI.some((re) => re.test(host))) continue;
    if (!FORNITORI.some((f) => f.hosts.some((re) => re.test(host)))) {
      errori.push(`Servizio esterno nuovo nel codice: ${host} (${file}). Aggiungilo a ${REGISTRO}, alla Privacy (punto 4) e a FORNITORI in scripts/controlla-fornitori.mjs, oppure a IGNORATI se è solo un link.`);
    }
  }
  const sdk = /(^@?[a-z0-9-]*\/)?(sdk|analytics|sentry|stripe|resend|cloudinary|twilio|firebase|segment|posthog|mixpanel|datadog|openai|anthropic|google|maps|aws|mapbox|algolia|intercom|hotjar)/;
  for (const pacchetto of dipendenze) {
    if (pacchetto.startsWith("@professionisti/")) continue;
    if (!sdk.test(pacchetto)) continue;
    if (!FORNITORI.some((f) => f.pacchetti.includes(pacchetto))) {
      errori.push(`Pacchetto di un servizio esterno non in elenco: ${pacchetto}. Aggiungi il fornitore a ${REGISTRO}, alla Privacy e a FORNITORI.`);
    }
  }
  for (const f of FORNITORI) {
    if (f.privacy === false) {
      if (!f.motivo) errori.push(`${f.nome}: senza Privacy serve il motivo in FORNITORI.`);
      continue;
    }
    if (!registro.includes(f.nome)) errori.push(`${f.nome} non compare in ${REGISTRO} (elenco dei responsabili del trattamento).`);
    if (!privacy.includes(f.nome)) errori.push(`${f.nome} non compare nella Privacy (${PRIVACY}).`);
  }
  return errori;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const testi = [];
  for (const cartella of CARTELLE) for (const file of fileDiCodice(cartella)) testi.push([file, readFileSync(file, "utf8")]);
  const dipendenze = PACCHETTI.flatMap((file) => Object.keys(JSON.parse(readFileSync(file, "utf8")).dependencies ?? {}));
  const errori = controlla({ testi, dipendenze, registro: readFileSync(REGISTRO, "utf8"), privacy: readFileSync(PRIVACY, "utf8") });
  if (errori.length > 0) {
    for (const errore of errori) console.error(`::error::${errore}`);
    process.exit(1);
  }
  console.log(`Fornitori in ordine: ${FORNITORI.length} nel registro e nella Privacy, nessun servizio nuovo.`);
}
