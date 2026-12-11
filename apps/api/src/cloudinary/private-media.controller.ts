import { Readable } from "node:stream";
import { Controller, Get, Param, Req, Res } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import type { Request, Response } from "express";
import { v2 as cloudinary } from "cloudinary";
import { PRIVATE_MEDIA_PRESETS, privateMediaWidth, readPrivateMediaTicket } from "./private-media";

const FORWARDED_REQUEST_HEADERS = ["range", "accept", "if-none-match", "if-modified-since"] as const;
const FORWARDED_RESPONSE_HEADERS = ["content-type", "content-length", "content-range", "accept-ranges", "etag", "last-modified"] as const;
const FETCH_TIMEOUT_MS = 20_000;

/**
 * Foto e video privati (docs/changelog/2026-12-11-foto-private.md): un
 * indirizzo firmato dall'API, valido al massimo un'ora, apre la foto. L'API
 * la chiede a Cloudinary con la sua firma e la passa al browser così com'è
 * (anche a pezzi per i video, `Range`). Senza accesso: il biglietto è già il
 * permesso, come un'immagine in una pagina.
 */
@Controller("media")
export class PrivateMediaController {
  /** Una chat può avere molte foto: tetto alto, il biglietto firmato basta a fermare chi inventa indirizzi. */
  @Throttle({ default: { limit: 600, ttl: 60_000 } })
  @Get(":token/:name")
  async show(@Param("token") token: string, @Param("name") name: string, @Req() req: Request, @Res() res: Response): Promise<void> {
    res.setHeader("Referrer-Policy", "no-referrer");
    const ticket = readPrivateMediaTicket(token);
    if (!ticket || !name.endsWith(`.${ticket.format}`)) {
      res.status(404).json({ statusCode: 404, message: "Foto non trovata." });
      return;
    }
    if (ticket.expired) {
      res.status(410).json({ statusCode: 410, message: "Il link della foto è scaduto: apri di nuovo la pagina del sito." });
      return;
    }
    if (!process.env.CLOUDINARY_CLOUD_NAME) {
      res.status(404).json({ statusCode: 404, message: "Foto non trovata." });
      return;
    }

    const width = ticket.resourceType === "image" && !ticket.preset ? privateMediaWidth(req.query.w) : null;
    const transformation = ticket.preset ? PRIVATE_MEDIA_PRESETS[ticket.preset] : width ? `c_limit,w_${width},q_auto,f_auto` : undefined;
    const source = cloudinary.url(ticket.publicId, {
      resource_type: ticket.resourceType,
      type: "authenticated",
      sign_url: true,
      secure: true,
      format: ticket.format,
      ...(transformation ? { raw_transformation: transformation } : {}),
    });
    if (new URL(source).hostname !== "res.cloudinary.com") {
      res.status(404).json({ statusCode: 404, message: "Foto non trovata." });
      return;
    }

    const headers: Record<string, string> = {};
    for (const key of FORWARDED_REQUEST_HEADERS) {
      const value = req.headers[key];
      if (typeof value === "string") headers[key] = value;
    }
    let upstream: globalThis.Response;
    try {
      upstream = await fetch(source, { headers, redirect: "error", signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    } catch {
      res.status(502).json({ statusCode: 502, message: "La foto non arriva, riprova tra poco." });
      return;
    }
    if (upstream.status !== 200 && upstream.status !== 206 && upstream.status !== 304) {
      res.status(upstream.status === 404 ? 404 : 502).json({ statusCode: upstream.status === 404 ? 404 : 502, message: "Foto non trovata." });
      return;
    }

    res.status(upstream.status);
    for (const key of FORWARDED_RESPONSE_HEADERS) {
      const value = upstream.headers.get(key);
      if (value) res.setHeader(key, value);
    }
    // In memoria solo nel browser di chi guarda, e mai oltre la scadenza del biglietto.
    const maxAge = Math.max(0, Math.min(3600, Math.floor((ticket.expiresAt.getTime() - Date.now()) / 1000)));
    res.setHeader("Cache-Control", `private, max-age=${maxAge}`);
    res.setHeader("Vary", "Accept");
    // Mostrata nelle pagine del sito (altro indirizzo): il browser deve poterla usare in <img> e <video>.
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    if (!upstream.body || upstream.status === 304) {
      res.end();
      return;
    }
    Readable.fromWeb(upstream.body as import("node:stream/web").ReadableStream).on("error", () => res.destroy()).pipe(res);
  }
}
