import { describe, expect, it, vi } from "vitest";
import { UncountedSearcher } from "./uncounted-searcher";

/** Admin o account di prova collegato: la ricerca non fa nascere proposte (docs/changelog/2026-12-16-soglie-da-approvare.md). */
describe("chi cerca conta?", () => {
  function setup(user: { role: string; testAccountAt: Date | null } | null) {
    const jwt = { verify: vi.fn((token: string) => (token === "buono" ? { sub: "u1" } : (() => { throw new Error("scaduto"); })())) };
    const prisma = { user: { findUnique: vi.fn().mockResolvedValue(user) } };
    return new UncountedSearcher(jwt as never, prisma as never);
  }

  it("admin e account di prova no; cliente, nessun token o token sbagliato sì", async () => {
    expect(await setup({ role: "ADMIN", testAccountAt: null }).isUncounted("Bearer buono")).toBe(true);
    expect(await setup({ role: "CLIENT", testAccountAt: new Date() }).isUncounted("Bearer buono")).toBe(true);
    expect(await setup({ role: "CLIENT", testAccountAt: null }).isUncounted("Bearer buono")).toBe(false);
    expect(await setup({ role: "ADMIN", testAccountAt: null }).isUncounted(undefined)).toBe(false);
    expect(await setup({ role: "ADMIN", testAccountAt: null }).isUncounted("Bearer scaduto")).toBe(false);
  });
});
