import { afterEach, describe, expect, it, vi } from "vitest";
import { CARE_PORTFOLIO_CHECK_INSTRUCTIONS, COVER_CHECK_INSTRUCTIONS, CoverImageCheckService, carePortfolioRejectedMessage, coverRejectedMessage } from "./cover-image-check";

describe("controllo della copertina (docs/changelog/2026-11-13-copertina-profilo.md)", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("senza chiave in produzione nessuna copertina passa senza controllo", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("NODE_ENV", "production");
    expect(await new CoverImageCheckService().check(Buffer.from("x"), "image/jpeg")).toBe("non-controllata");
  });

  it("senza chiave in locale si carica lo stesso", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("NODE_ENV", "test");
    expect(await new CoverImageCheckService().check(Buffer.from("x"), "image/jpeg")).toBe("ok");
  });

  it("con la chiave decide l'IA", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "chiave");
    const service = new CoverImageCheckService();
    service.ask = async () => "contatti";
    expect(await service.check(Buffer.from("x"), "image/png")).toBe("contatti");
  });

  it("il messaggio dice cosa togliere", () => {
    expect(coverRejectedMessage("contatti")).toMatch(/contatto/);
    expect(coverRejectedMessage("non-controllata")).toMatch(/Riprova/);
  });

  it("babysitter e dogsitter: niente \"attrezzi\", si dice cosa non deve vedersi", () => {
    expect(coverRejectedMessage("non-adatta")).toMatch(/attrezzi/);
    expect(coverRejectedMessage("non-adatta", true)).not.toMatch(/attrezzi/);
    expect(coverRejectedMessage("non-adatta", true)).toMatch(/bambini/);
  });

  it("Lavori fatti di Babysitter e Dogsitter: istruzioni loro, niente bambini", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "chiave");
    const service = new CoverImageCheckService();
    const seen: (string | undefined)[] = [];
    service.ask = async (_image, _type, instructions) => {
      seen.push(instructions);
      return "non-adatta";
    };
    expect(await service.check(Buffer.from("x"), "image/jpeg", CARE_PORTFOLIO_CHECK_INSTRUCTIONS)).toBe("non-adatta");
    expect(seen[0]).toBe(CARE_PORTFOLIO_CHECK_INSTRUCTIONS);
    expect(CARE_PORTFOLIO_CHECK_INSTRUCTIONS).toMatch(/bambino/);
    expect(COVER_CHECK_INSTRUCTIONS).toMatch(/bambino/);
    expect(COVER_CHECK_INSTRUCTIONS).not.toMatch(/artigian/);
    expect(carePortfolioRejectedMessage("non-adatta")).toMatch(/bambini/);
  });
});
