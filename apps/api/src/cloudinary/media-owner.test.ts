import { afterEach, describe, expect, it } from "vitest";
import { isMediaOwnedBy, ownedPublicId } from "./media-owner";

// Impronta delle foto con la chiave dei dati delicati, non con JWT_SECRET
// (docs/changelog/2026-12-09-contatti-bloccati-ovunque.md).
const saved = { jwt: process.env.JWT_SECRET, fiscal: process.env.FISCAL_DATA_KEY };
afterEach(() => {
  process.env.JWT_SECRET = saved.jwt;
  process.env.FISCAL_DATA_KEY = saved.fiscal;
});

describe("media-owner", () => {
  it("cambiare JWT_SECRET non toglie le foto a chi le ha caricate", () => {
    process.env.FISCAL_DATA_KEY = "chiave-dati";
    process.env.JWT_SECRET = "sessioni-1";
    const id = ownedPublicId("utente-a");
    process.env.JWT_SECRET = "sessioni-2";
    expect(isMediaOwnedBy(`professionisti/${id}`, "utente-a")).toBe(true);
    expect(isMediaOwnedBy(`professionisti/${id}`, "utente-b")).toBe(false);
  });

  it("le foto caricate con la chiave di prima restano riconosciute", () => {
    delete process.env.FISCAL_DATA_KEY;
    process.env.JWT_SECRET = "sessioni-1";
    const old = ownedPublicId("utente-a");
    process.env.FISCAL_DATA_KEY = "chiave-dati";
    expect(isMediaOwnedBy(old, "utente-a")).toBe(true);
    expect(isMediaOwnedBy(old, "utente-b")).toBe(false);
  });

  it("un file senza impronta non è di nessuno", () => {
    process.env.FISCAL_DATA_KEY = "chiave-dati";
    expect(isMediaOwnedBy("professionisti/abc123", "utente-a")).toBe(false);
  });
});
