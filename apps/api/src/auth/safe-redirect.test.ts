import { describe, expect, it } from "vitest";
import { safeInternalPath } from "@professionisti/shared";

describe("safeInternalPath", () => {
  it("accetta i percorsi del sito, con query e ancora", () => {
    expect(safeInternalPath("/dashboard")).toBe("/dashboard");
    expect(safeInternalPath("/professionista/abc?salva=1#recensioni")).toBe("/professionista/abc?salva=1#recensioni");
  });

  it("rifiuta altri siti, schemi pericolosi e valori vuoti", () => {
    for (const value of [
      null,
      undefined,
      "",
      "https://esempio.com",
      "//esempio.com",
      "/\\esempio.com",
      "\\\\esempio.com",
      "javascript:alert(1)",
      "/%0a//esempio.com".replace("%0a", "\n"),
      " /dashboard",
      "dashboard",
    ]) {
      expect(safeInternalPath(value)).toBeNull();
    }
  });

  it("rifiuta i percorsi che dopo i punti diventano un altro sito (Security Review del 30/11)", () => {
    for (const value of ["/.//esempio.com", "/..//esempio.com", "/a/..//esempio.com", "/%2e//esempio.com", "/%2E%2E//esempio.com/accedi"]) {
      expect(safeInternalPath(value)).toBeNull();
    }
    expect(safeInternalPath("/a/../dashboard")).toBe("/dashboard");
  });
});
