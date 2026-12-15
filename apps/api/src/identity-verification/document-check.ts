import { createHmac } from "node:crypto";
import type { IdentityDocumentCheck, IdentityDocumentCheckField } from "@professionisti/shared";
import type { IdentityDecision } from "./identity-provider";
import { sameNames, type ExpectedPerson } from "./identity-match";

/**
 * Controllo a mano dell'identità: confronto tra i dati scritti dal
 * professionista e quelli letti dal documento, avvisi in parole semplici e un
 * suggerimento per chi decide (docs/changelog/2026-12-15-controllo-a-mano-dati-documento.md,
 * scelta di Luca del 15/12/2026). Nessuna foto passa da un'IA: il volto lo
 * guarda solo la persona del team.
 */

/** Chiave dei dati delicati (come private-media.ts), mai `JWT_SECRET` da sola se c'è `FISCAL_DATA_KEY`. */
function fingerprintKey(): string {
  return `identity-document:${process.env.FISCAL_DATA_KEY?.trim() || process.env.JWT_SECRET || "dev-secret-change-me"}`;
}

/**
 * Impronta del numero del documento: con la chiave segreta, così dal database
 * non si risale al numero provando tutti i numeri possibili. null se il numero
 * è troppo corto per essere un documento.
 */
export function documentFingerprint(documentNumber: string | null | undefined): string | null {
  const clean = (documentNumber ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (clean.length < 5) return null;
  return createHmac("sha256", fingerprintKey()).update(clean).digest("hex");
}

/** Avvisi del fornitore per chi controlla: [codice, frase, grave]. Mai il nome del fornitore (regola dei testi Admin). */
const WARNINGS: [RegExp, string, boolean][] = [
  [/SCREEN_CAPTURE/, "Sembra la foto di uno schermo, non del documento vero", true],
  [/PRINTED_COPY/, "Sembra una fotocopia o una stampa", true],
  [/PORTRAIT_MANIPULATION|TAMPER|MANIPULAT/, "La foto sul documento potrebbe essere ritoccata", true],
  [/DUPLICATED|BLOCKLIST/, "Il servizio ha già visto questo documento in un'altra verifica", true],
  [/MINIMUM_AGE|AGE_BELOW/, "La persona risulta minorenne", true],
  [/DOCUMENT_EXPIRED/, "Il documento è scaduto", true],
  [/MISMATCH_WITH_PROVIDED|NAME_DIFFERENT|DATA_MISMATCH_BETWEEN/, "I dati del documento non coincidono con quelli scritti", false],
  [/SIDES_MISMATCH/, "Fronte e retro non sono dello stesso documento", true],
  [/NOT_SUPPORTED|COULD_NOT_RECOGNIZE|COULD_NOT_DETECT_DOCUMENT_TYPE|HAS_NO_PORTRAIT/, "Documento non riconosciuto", false],
  [/BLURRY|RESOLUTION|QUALITY_TOO_LOW/, "Foto del documento sfocata", false],
  [/TOO_DARK|TOO_BRIGHT/, "Troppa o poca luce sulla foto", false],
  [/NOT_FULLY_VISIBLE|OCCLUSION/, "Il documento non si vede per intero", false],
  [/INVALID_DATE|FORMAT_MISMATCH|NOT_SAME|DATA_INCONSISTENT|SIGNATURE_INVALID/, "I dati del documento non tornano tra loro", true],
  [/NOT_DETECTED|VALIDATION_FAILED/, "Codici in fondo al documento non letti o non validi", false],
];

export function documentWarnings(codes: string[]): { text: string; serious: boolean }[] {
  const seen = new Set<string>();
  const out: { text: string; serious: boolean }[] = [];
  for (const code of codes) {
    const known = WARNINGS.find(([pattern]) => pattern.test(code));
    const text = known ? known[1] : `Altro avviso (${code.toLowerCase().replace(/_/g, " ")})`;
    if (seen.has(text)) continue;
    seen.add(text);
    out.push({ text, serious: known ? known[2] : false });
  }
  return out;
}

const italianDate = (iso: string | null | undefined): string | null => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return iso ?? null;
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
};

const cleanCf = (value: string | null | undefined) => (value ?? "").toUpperCase().replace(/\s/g, "") || null;

export function buildDocumentCheck(input: {
  decision: IdentityDecision;
  expected: ExpectedPerson;
  sameDocumentAccounts: number;
  sandbox: boolean;
  now?: Date;
}): IdentityDocumentCheck {
  const { decision, expected, sameDocumentAccounts, sandbox } = input;
  const doc = decision.person;
  const readable = !!doc && !!(doc.firstName || doc.lastName || doc.dateOfBirth || doc.personalNumber);
  const docCf = cleanCf(doc?.personalNumber);
  const writtenCf = cleanCf(expected.codiceFiscale);
  const fields: IdentityDocumentCheckField[] = [
    { label: "Cognome", written: expected.lastName, document: doc?.lastName ?? null, same: expected.lastName && doc?.lastName ? sameNames(expected.lastName, doc.lastName) : null },
    { label: "Nome", written: expected.firstName, document: doc?.firstName ?? null, same: expected.firstName && doc?.firstName ? sameNames(expected.firstName, doc.firstName) : null },
    {
      label: "Data di nascita",
      written: italianDate(expected.dateOfBirth),
      document: italianDate(doc?.dateOfBirth),
      same: expected.dateOfBirth && doc?.dateOfBirth ? expected.dateOfBirth.slice(0, 10) === doc.dateOfBirth.slice(0, 10) : null,
    },
  ];
  // Sulla carta d'identità elettronica il numero personale è il codice fiscale: su altri documenti non si confronta.
  if (docCf && /^[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z]$/.test(docCf)) {
    fields.push({ label: "Codice fiscale", written: writtenCf, document: docCf, same: writtenCf ? writtenCf === docCf : null });
  }
  const now = input.now ?? new Date();
  const expiresAt = doc?.expiresAt ?? decision.documentExpiresAt ?? null;
  const expired = !!expiresAt && /^\d{4}-\d{2}-\d{2}/.test(expiresAt) && new Date(`${expiresAt.slice(0, 10)}T23:59:59Z`) < now;
  if (expiresAt) fields.push({ label: "Scadenza del documento", written: null, document: italianDate(expiresAt), same: expired ? false : null });

  const warnings = documentWarnings(decision.warnings);
  if (expired && !warnings.some((w) => w.text === "Il documento è scaduto")) warnings.unshift({ text: "Il documento è scaduto", serious: true });
  const different = fields.filter((f) => f.same === false && f.label !== "Scadenza del documento").map((f) => f.label.toLowerCase());
  const serious = warnings.filter((w) => w.serious).map((w) => w.text);

  let suggestion: IdentityDocumentCheck["suggestion"];
  if (sameDocumentAccounts > 0) {
    suggestion = {
      tone: "danger",
      text: `Questo documento è già stato usato da ${sameDocumentAccounts === 1 ? "un altro account" : `altri ${sameDocumentAccounts} account`}: controlla chi è prima di approvare.`,
    };
  } else if (serious[0]) {
    suggestion = { tone: "danger", text: `Attenzione: ${serious[0].charAt(0).toLowerCase()}${serious[0].slice(1)}. Guarda bene le foto prima di approvare.` };
  } else if (different.length > 0) {
    suggestion = {
      tone: "warn",
      text: `Non coincide: ${different.join(", ")}. Se è un errore di battitura, rifiuta e scrivi di correggere i dati fiscali come sul documento.`,
    };
  } else if (!readable) {
    suggestion = { tone: "warn", text: "Il servizio non ha letto i dati del documento: confronta a occhio nome, cognome e data di nascita con quelli scritti qui." };
  } else {
    suggestion = { tone: "ok", text: "I dati coincidono e non ci sono avvisi. Resta da guardare che la persona nella foto sia quella del documento." };
  }
  return { readable, sandbox, fields, warnings: warnings.map((w) => w.text), sameDocumentAccounts, suggestion };
}
