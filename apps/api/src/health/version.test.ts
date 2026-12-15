import { describe, expect, it } from "vitest";
import { versionInfo } from "./health.controller";

/** Quale versione dell'API è in linea (docs/changelog/2026-12-15-versione-in-linea.md). */
describe("versionInfo", () => {
  it("dà le prime 7 cifre del commit rilasciato da Render", () => {
    expect(versionInfo("2705F6C1234567890abcdef1234567890abcdef1").commit).toBe("2705f6c");
  });

  it("senza commit (in locale) o con un valore strano dà null", () => {
    expect(versionInfo(undefined).commit).toBeNull();
    expect(versionInfo("non-un-commit").commit).toBeNull();
  });

  it("dice da quando gira questo processo", () => {
    expect(Number.isNaN(Date.parse(versionInfo(undefined).startedAt))).toBe(false);
  });
});
