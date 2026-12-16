import { describe, expect, it, vi } from "vitest";
import { firstValueFrom, of, throwError } from "rxjs";
import { SubmitOkInterceptor } from "./submit-ok.interceptor";

/** Invii riusciti contati dall'API (docs/changelog/2026-12-16-soglie-da-approvare.md). */
describe("invii riusciti", () => {
  const context = (method: string, path: string, userAgent = "Mozilla/5.0 (iPhone)") =>
    ({ getType: () => "http", switchToHttp: () => ({ getRequest: () => ({ method, path, headers: { "user-agent": userAgent } }) }) }) as never;

  it("conta solo i moduli di Andamento riusciti, mai i robot né gli errori", async () => {
    const siteCounts = { recordFailure: vi.fn().mockResolvedValue(undefined) };
    const interceptor = new SubmitOkInterceptor(siteCounts as never);
    await firstValueFrom(interceptor.intercept(context("POST", "/guided-requests"), { handle: () => of({ id: "r1" }) }));
    expect(siteCounts.recordFailure).toHaveBeenCalledWith("RICHIESTA", "OK");
    await firstValueFrom(interceptor.intercept(context("GET", "/guided-requests"), { handle: () => of([]) }));
    await firstValueFrom(interceptor.intercept(context("POST", "/quotes", "Googlebot/2.1"), { handle: () => of({}) }));
    await expect(firstValueFrom(interceptor.intercept(context("POST", "/quotes"), { handle: () => throwError(() => new Error("no")) }))).rejects.toThrow("no");
    expect(siteCounts.recordFailure).toHaveBeenCalledTimes(1);
  });
});
