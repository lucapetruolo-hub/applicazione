import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { createLoadShedder, DEFAULT_MAX_IN_FLIGHT, isLoadSheddingExempt, LOAD_SHED_RETRY_AFTER_SECONDS, maxInFlightFromEnv } from "./load-shedding";

/** "Riprova tra poco" quando la copia è piena (docs/changelog/2026-12-14-mille-persone-insieme.md). */
function fakeResponse() {
  const res = new EventEmitter() as EventEmitter & {
    statusCode?: number;
    body?: unknown;
    headers: Record<string, string>;
    setHeader: (k: string, v: string) => void;
    status: (c: number) => typeof res;
    json: (b: unknown) => typeof res;
  };
  res.headers = {};
  res.setHeader = (k, v) => {
    res.headers[k] = v;
  };
  res.status = (c) => {
    res.statusCode = c;
    return res;
  };
  res.json = (b) => {
    res.body = b;
    return res;
  };
  return res;
}
const req = (path: string, method = "GET") => ({ path, method }) as never;

describe("createLoadShedder", () => {
  it("oltre il tetto risponde subito 503 con Retry-After, sotto lascia passare", () => {
    const shedder = createLoadShedder(2);
    const next = vi.fn();
    const first = fakeResponse();
    const second = fakeResponse();
    shedder.middleware(req("/professionals/search-page"), first as never, next);
    shedder.middleware(req("/professionals/pins"), second as never, next);
    const third = fakeResponse();
    shedder.middleware(req("/reviews/recent"), third as never, next);
    expect(next).toHaveBeenCalledTimes(2);
    expect(third.statusCode).toBe(503);
    expect(third.headers["Retry-After"]).toBe(String(LOAD_SHED_RETRY_AFTER_SECONDS));

    // Finita una richiesta (anche chiusa due volte) si libera un solo posto.
    first.emit("finish");
    first.emit("close");
    expect(shedder.inFlight()).toBe(1);
    shedder.middleware(req("/reviews/recent"), fakeResponse() as never, next);
    expect(next).toHaveBeenCalledTimes(3);
  });

  it("stato del servizio, tempo reale, webhook e OPTIONS passano sempre e non contano", () => {
    const shedder = createLoadShedder(1);
    const next = vi.fn();
    shedder.middleware(req("/professionals/pins"), fakeResponse() as never, next);
    for (const path of ["/health", "/health/db", "/realtime/stream", "/billing/webhook", "/identity-verification/webhook", "/whatsapp/webhook"]) {
      shedder.middleware(req(path, "POST"), fakeResponse() as never, next);
    }
    shedder.middleware(req("/reviews/recent", "OPTIONS"), fakeResponse() as never, next);
    expect(next).toHaveBeenCalledTimes(8);
    expect(shedder.inFlight()).toBe(1);
    expect(isLoadSheddingExempt("/realtime/ticket")).toBe(false);
  });

  it("tetto dalla variabile d'ambiente, altrimenti quello di serie", () => {
    expect(maxInFlightFromEnv("300")).toBe(300);
    expect(maxInFlightFromEnv(undefined)).toBe(DEFAULT_MAX_IN_FLIGHT);
    expect(maxInFlightFromEnv("0")).toBe(DEFAULT_MAX_IN_FLIGHT);
    expect(maxInFlightFromEnv("abc")).toBe(DEFAULT_MAX_IN_FLIGHT);
  });
});
