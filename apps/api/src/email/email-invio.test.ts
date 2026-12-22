import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EmailService } from "./email.service";

const { opsAlert } = vi.hoisted(() => ({ opsAlert: vi.fn((_key: string, _message: string) => true) }));
vi.mock("../common/ops-alert", () => ({ opsAlert }));

/**
 * Cosa parte davvero verso Resend, con la loro libreria vera e solo la rete
 * finta: un aggiornamento della libreria che perde un allegato, un'intestazione
 * o il motivo di un rifiuto si vede qui
 * (docs/changelog/2026-12-22-resend-e-domutils.md).
 */
describe("Invio con la libreria di Resend", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubEnv("RESEND_API_KEY", "re_prova");
    vi.stubEnv("RESEND_FROM_EMAIL", "Sito <ciao@example.com>");
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    fetchMock.mockReset();
    opsAlert.mockClear();
  });

  it("manda testo, intestazioni e allegati interi", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ id: "1" }), { status: 200, headers: { "content-type": "application/json" } }));
    const sent = await new EmailService().send({
      to: "cliente@example.com",
      subject: "Promemoria",
      html: "<p>È domani</p>",
      text: "È domani",
      headers: { "List-Unsubscribe": "<https://example.com/stop>" },
      attachments: [
        { filename: "lavoro.ics", content: "BEGIN:VCALENDAR è", contentType: "text/calendar" },
        { filename: "estratto.pdf", content: Buffer.from([0x25, 0x50, 0x44, 0x46, 0xff]), contentType: "application/pdf" },
      ],
    });

    expect(sent).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toBe("https://api.resend.com/emails");
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer re_prova");
    expect(JSON.parse(String(init.body))).toEqual({
      from: "Sito <ciao@example.com>",
      to: "cliente@example.com",
      subject: "Promemoria",
      html: "<p>È domani</p>",
      text: "È domani",
      headers: { "List-Unsubscribe": "<https://example.com/stop>" },
      attachments: [
        { filename: "lavoro.ics", content: Buffer.from("BEGIN:VCALENDAR è", "utf8").toString("base64"), content_type: "text/calendar" },
        { filename: "estratto.pdf", content: "JVBERv8=", content_type: "application/pdf" },
      ],
    });
  });

  it("un rifiuto o la rete giù danno false, senza eccezioni", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ name: "daily_quota_exceeded", message: "limite", statusCode: 429 }), { status: 429, headers: { "content-type": "application/json" } }),
    );
    expect(await new EmailService().send({ to: "a@example.com", subject: "x", html: "x" })).toBe(false);
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    expect(await new EmailService().send({ to: "a@example.com", subject: "x", html: "x" })).toBe(false);
  });

  it("una chiave sbagliata avvisa chi gestisce il sito (risposta vera di Resend)", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ message: "API key is invalid", name: "validation_error", statusCode: 401 }), { status: 401, headers: { "content-type": "application/json" } }),
    );
    expect(await new EmailService().send({ to: "a@example.com", subject: "x", html: "x" })).toBe(false);
    expect(opsAlert.mock.calls.map((c) => c[0])).toEqual(["resend-guasto"]);
  });
});
