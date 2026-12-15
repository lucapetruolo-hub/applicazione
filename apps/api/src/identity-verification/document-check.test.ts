import { describe, expect, it } from "vitest";
import { buildDocumentCheck, documentFingerprint, documentWarnings } from "./document-check";
import { diditDecision } from "./didit.provider";

const expected = { firstName: "Mario", lastName: "Rossi", dateOfBirth: "1980-01-01", codiceFiscale: "RSSMRA80A01H501U" };
const now = new Date("2026-12-15T12:00:00Z");
const decision = (person: Record<string, string | null> | null, warnings: string[] = []) => ({
  providerStatus: "In Review",
  outcome: "REVIEW" as const,
  person: person as never,
  warnings,
  reason: null,
});

describe("controllo a mano: confronto dei dati del documento (docs/changelog/2026-12-15-controllo-a-mano-dati-documento.md)", () => {
  it("tutto coincide: suggerimento verde, il volto resta da guardare", () => {
    const check = buildDocumentCheck({
      decision: decision({ firstName: "MARIO", lastName: "ROSSI", dateOfBirth: "1980-01-01", personalNumber: "RSSMRA80A01H501U", expiresAt: "2031-01-01" }),
      expected,
      sameDocumentAccounts: 0,
      sandbox: false,
      now,
    });
    expect(check.suggestion.tone).toBe("ok");
    expect(check.suggestion.text).toContain("persona nella foto");
    expect(check.fields.map((f) => [f.label, f.same])).toEqual([
      ["Cognome", true],
      ["Nome", true],
      ["Data di nascita", true],
      ["Codice fiscale", true],
      ["Scadenza del documento", null],
    ]);
    expect(check.fields[2]?.document).toBe("01/01/1980");
  });

  it("nome diverso: suggerimento giallo che dice cosa non coincide", () => {
    const check = buildDocumentCheck({ decision: decision({ firstName: "Luigi", lastName: "Rossi", dateOfBirth: "1980-01-01", personalNumber: null }), expected, sameDocumentAccounts: 0, sandbox: false, now });
    expect(check.suggestion.tone).toBe("warn");
    expect(check.suggestion.text).toContain("Non coincide: nome");
  });

  it("foto di uno schermo o documento scaduto: suggerimento rosso", () => {
    const screen = buildDocumentCheck({ decision: decision({ firstName: "Mario", lastName: "Rossi", dateOfBirth: "1980-01-01", personalNumber: null }, ["SCREEN_CAPTURE_DETECTED"]), expected, sameDocumentAccounts: 0, sandbox: false, now });
    expect(screen.suggestion.tone).toBe("danger");
    expect(screen.warnings).toContain("Sembra la foto di uno schermo, non del documento vero");
    const expired = buildDocumentCheck({ decision: decision({ firstName: "Mario", lastName: "Rossi", dateOfBirth: "1980-01-01", personalNumber: null, expiresAt: "2025-01-01" }), expected, sameDocumentAccounts: 0, sandbox: false, now });
    expect(expired.suggestion.text).toContain("scaduto");
  });

  it("stesso documento su un altro account: viene prima di tutto", () => {
    const check = buildDocumentCheck({ decision: decision({ firstName: "Mario", lastName: "Rossi", dateOfBirth: "1980-01-01", personalNumber: null }), expected, sameDocumentAccounts: 1, sandbox: false, now });
    expect(check.suggestion).toEqual({ tone: "danger", text: expect.stringContaining("un altro account") });
  });

  it("dati non letti: si confronta a occhio", () => {
    const check = buildDocumentCheck({ decision: decision(null), expected, sameDocumentAccounts: 0, sandbox: false, now });
    expect(check.readable).toBe(false);
    expect(check.suggestion.tone).toBe("warn");
    expect(check.fields.every((f) => f.same === null)).toBe(true);
  });

  it("avvisi sconosciuti restano visibili, senza il nome del fornitore", () => {
    expect(documentWarnings(["SOMETHING_NEW", "BLURRY_IMAGE", "BLURRY_DOCUMENT"])).toEqual([
      { text: "Altro avviso (something new)", serious: false },
      { text: "Foto del documento sfocata", serious: false },
    ]);
  });

  it("impronta del numero: uguale a parità di numero, mai il numero in chiaro", () => {
    const a = documentFingerprint("ca 12345 ab");
    expect(a).toBe(documentFingerprint("CA12345AB"));
    expect(a).not.toContain("12345");
    expect(documentFingerprint("AB1")).toBeNull();
    expect(documentFingerprint(null)).toBeNull();
  });

  it("legge numero e scadenza del documento dalla risposta del fornitore", () => {
    const parsed = diditDecision({ status: "In Review", id_verifications: [{ first_name: "Mario", last_name: "Rossi", document_number: "CA12345AB", expiration_date: "2031-01-01" }] });
    expect(parsed.person?.documentNumber).toBe("CA12345AB");
    expect(parsed.person?.expiresAt).toBe("2031-01-01");
    expect(parsed.documentExpiresAt).toBe("2031-01-01");
  });
});
