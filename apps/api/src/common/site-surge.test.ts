import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HUMAN_CHECK_REQUIRED_MESSAGE } from "@professionisti/shared";
import { countSiteWide, requireHumanDuringSurge, resetSiteSurgeMemory, siteWideCount } from "./site-surge";

/** Picchi su tutto il sito (docs/changelog/2026-12-11-attacchi-altri-siti.md). */
describe("picchi su tutto il sito", () => {
  beforeEach(() => resetSiteSurgeMemory());
  afterEach(() => {
    delete process.env.TURNSTILE_SECRET_KEY;
  });

  it("conta tutte le richieste insieme e legge senza contare", async () => {
    await countSiteWide("prova");
    await countSiteWide("prova");
    expect(await siteWideCount("prova")).toBe(2);
    expect(await siteWideCount("prova")).toBe(2);
    expect(await siteWideCount("altro")).toBe(0);
  });

  it("durante un picco senza Turnstile risponde 428 con il messaggio che il sito riconosce", async () => {
    process.env.TURNSTILE_SECRET_KEY = "chiave";
    await expect(requireHumanDuringSurge(true, undefined, "1.2.3.4")).rejects.toMatchObject({ status: 428, message: HUMAN_CHECK_REQUIRED_MESSAGE });
  });

  it("fuori dal picco, o senza chiave Turnstile su Render, lascia passare", async () => {
    await expect(requireHumanDuringSurge(false, undefined, undefined)).resolves.toBeUndefined();
    await expect(requireHumanDuringSurge(true, undefined, undefined)).resolves.toBeUndefined();
  });
});
