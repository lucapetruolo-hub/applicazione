import { createHmac, timingSafeEqual } from "node:crypto";
import { isMediaOwnedBy } from "./media-owner";

/**
 * Foto e video privati (docs/changelog/2026-12-11-foto-private.md, scelta di
 * Luca dell'11/12/2026: "link che scadono dopo 1 ora"). Le foto della chat,
 * della richiesta, di fine lavoro e degli scontrini si caricano su Cloudinary
 * come "authenticated": l'indirizzo salvato nel database non apre nulla da
 * solo. A chi ha il diritto di vederle l'API manda un indirizzo suo
 * (`/media/<biglietto>/<nome>`) firmato e con scadenza; la foto passa dalla
 * nostra API (`PrivateMediaController`). Il piano Cloudinary non ha link a
 * tempo, per questo la scadenza la tiene l'API.
 */

/** Cartelle private: tutto il resto (profilo, copertina, vetrina, recensioni) resta pubblico. */
export const PRIVATE_MEDIA_FOLDERS = new Set(["guided-requests", "timeline-updates", "booking-completions", "receipts", "phone-handoff"]);

export function isPrivateMediaFolder(folder: string): boolean {
  return PRIVATE_MEDIA_FOLDERS.has(folder);
}

/**
 * Validità: il biglietto scade alla fine della mezz'ora in corso più 30 minuti
 * (tra 30 e 60 minuti). Dentro la stessa mezz'ora l'indirizzo resta uguale,
 * così il browser tiene la foto in memoria invece di riscaricarla.
 */
const BUCKET_SECONDS = 30 * 60;
export const PRIVATE_MEDIA_LINK_SECONDS = 60 * 60;

/** Le email arrivano e si aprono anche giorni dopo: la loro anteprima vale 7 giorni. */
export const EMAIL_MEDIA_LINK_SECONDS = 7 * 24 * 60 * 60;

/**
 * Ritagli ammessi oltre all'originale: il fotogramma del video per la lista
 * delle chat (`request-thumbnail.ts`) e le miniature delle email
 * (`job-emails.ts`). Solo da questo elenco, così nessuno
 * chiede a Cloudinary trasformazioni a pagamento a nostre spese.
 */
export const PRIVATE_MEDIA_PRESETS = {
  frame112: "so_0,c_fill,w_112,h_112",
  thumb176: "c_fill,w_176,h_176,q_auto",
  frame176: "c_fill,w_176,h_176,q_auto,so_0",
} as const;
export type PrivateMediaPreset = keyof typeof PRIVATE_MEDIA_PRESETS;

/** Larghezze ammesse per le foto (`?w=` di next/image): si arrotonda alla più vicina in su. */
export const PRIVATE_MEDIA_WIDTHS = [160, 320, 480, 640, 828, 1080, 1600] as const;

export type PrivateMediaRef = {
  resourceType: "image" | "video";
  publicId: string;
  format: string;
  preset?: PrivateMediaPreset;
};

function cloudName(): string | undefined {
  return process.env.CLOUDINARY_CLOUD_NAME?.trim() || undefined;
}

/** Indirizzo pubblico della nostra API: su Render lo dà Render stesso. */
export function apiPublicUrl(): string {
  const url = process.env.API_PUBLIC_URL?.trim() || process.env.RENDER_EXTERNAL_URL?.trim() || `http://localhost:${process.env.PORT ?? 3001}`;
  return url.replace(/\/+$/, "");
}

/** Chiave dedicata dei dati delicati (come l'impronta delle foto, media-owner.ts), non `JWT_SECRET`. */
function signingKey(): string {
  return `private-media:${process.env.FISCAL_DATA_KEY?.trim() || process.env.JWT_SECRET || "dev-secret-change-me"}`;
}

/** Firma di Cloudinary dentro un indirizzo: `s--` + 8 caratteri (o 32 con la firma lunga) + `--`. */
export const CLOUDINARY_SIGNATURE = /^s--[A-Za-z0-9_-]{8,32}--$/;
const NAME = /^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/;
const FORMAT = /^[a-z0-9]{2,5}$/;

/**
 * Un indirizzo privato del nostro Cloudinary, intero (mai un pezzo di testo):
 * `https://res.cloudinary.com/<cloud>/<image|video>/authenticated/[preset/][v123/]<cartella>/<nome>.<est>`.
 * Null per tutto il resto, compresi gli indirizzi pubblici (`upload`).
 */
export function privateMediaRef(url: unknown): PrivateMediaRef | null {
  const cloud = cloudName();
  if (!cloud || typeof url !== "string") return null;
  const prefix = `https://res.cloudinary.com/${cloud}/`;
  if (!url.startsWith(prefix) || url.length > 400) return null;
  const parts = url.slice(prefix.length).split("/");
  const resourceType = parts.shift();
  if ((resourceType !== "image" && resourceType !== "video") || parts.shift() !== "authenticated") return null;
  // Il `secure_url` di un caricamento "authenticated" porta la firma di
  // Cloudinary (`s--xxxxxxxx--`) prima della versione: non fa parte del nome
  // (docs/changelog/2026-12-15-foto-private-firma-cloudinary.md). Prima finiva
  // dentro il `public_id` e Cloudinary rispondeva 404.
  const skipSignature = () => {
    if (parts[0] && CLOUDINARY_SIGNATURE.test(parts[0])) parts.shift();
  };
  skipSignature();
  let preset: PrivateMediaPreset | undefined;
  const maybePreset = Object.entries(PRIVATE_MEDIA_PRESETS).find(([, value]) => value === parts[0]);
  if (maybePreset) {
    preset = maybePreset[0] as PrivateMediaPreset;
    parts.shift();
  }
  skipSignature();
  if (parts[0] && /^v\d+$/.test(parts[0])) parts.shift();
  const last = parts.pop();
  if (!last) return null;
  const dot = last.lastIndexOf(".");
  if (dot <= 0) return null;
  const format = last.slice(dot + 1).toLowerCase();
  const publicId = [...parts, last.slice(0, dot)].join("/");
  if (!FORMAT.test(format) || !NAME.test(publicId)) return null;
  return { resourceType, publicId, format, ...(preset ? { preset } : {}) };
}

/** Indirizzo privato da salvare nel database (senza versione: Cloudinary lo apre lo stesso). */
export function privateMediaStoredUrl(ref: PrivateMediaRef): string {
  const preset = ref.preset ? `${PRIVATE_MEDIA_PRESETS[ref.preset]}/` : "";
  return `https://res.cloudinary.com/${cloudName()}/${ref.resourceType}/authenticated/${preset}${ref.publicId}.${ref.format}`;
}

type Ticket = { r: "i" | "v"; p: string; f: string; x?: PrivateMediaPreset; e: number };

function sign(body: string): string {
  return createHmac("sha256", signingKey()).update(body).digest("base64url").slice(0, 32);
}

/** Scadenza del biglietto: fine della mezz'ora in corso + 30 minuti (o i secondi chiesti, per le email). */
export function privateMediaExpiry(now: Date = new Date(), seconds: number = PRIVATE_MEDIA_LINK_SECONDS): number {
  const nowSeconds = Math.floor(now.getTime() / 1000);
  if (seconds !== PRIVATE_MEDIA_LINK_SECONDS) return nowSeconds + seconds;
  return Math.ceil(nowSeconds / BUCKET_SECONDS) * BUCKET_SECONDS + (PRIVATE_MEDIA_LINK_SECONDS - BUCKET_SECONDS);
}

/** L'indirizzo che vede chi ha il diritto di guardare: passa dalla nostra API e scade. */
export function signedPrivateMediaUrl(ref: PrivateMediaRef, opts: { now?: Date; seconds?: number; width?: number } = {}): string {
  const ticket: Ticket = { r: ref.resourceType === "video" ? "v" : "i", p: ref.publicId, f: ref.format, ...(ref.preset ? { x: ref.preset } : {}), e: privateMediaExpiry(opts.now, opts.seconds) };
  const body = Buffer.from(JSON.stringify(ticket)).toString("base64url");
  const name = `${ref.publicId.slice(ref.publicId.lastIndexOf("/") + 1)}.${ref.format}`;
  return `${apiPublicUrl()}/media/${body}.${sign(body)}/${name}${opts.width ? `?w=${opts.width}` : ""}`;
}

/** Biglietto firmato da noi: la foto, e se è scaduto. Null se la firma non torna. */
export function readPrivateMediaTicket(token: string, now: Date = new Date()): (PrivateMediaRef & { expired: boolean; expiresAt: Date }) | null {
  const dot = token.lastIndexOf(".");
  if (dot <= 0 || token.length > 600) return null;
  const body = token.slice(0, dot);
  const expected = Buffer.from(sign(body));
  const given = Buffer.from(token.slice(dot + 1));
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  let ticket: Ticket;
  try {
    ticket = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Ticket;
  } catch {
    return null;
  }
  if ((ticket.r !== "i" && ticket.r !== "v") || typeof ticket.p !== "string" || !NAME.test(ticket.p) || typeof ticket.f !== "string" || !FORMAT.test(ticket.f) || typeof ticket.e !== "number") {
    return null;
  }
  if (ticket.x !== undefined && !(ticket.x in PRIVATE_MEDIA_PRESETS)) return null;
  return {
    resourceType: ticket.r === "v" ? "video" : "image",
    publicId: ticket.p,
    format: ticket.f,
    ...(ticket.x ? { preset: ticket.x } : {}),
    expired: ticket.e * 1000 <= now.getTime(),
    expiresAt: new Date(ticket.e * 1000),
  };
}

/** Un indirizzo `/media/...` della nostra API (anche scaduto): la foto che indica, se la firma è nostra. */
export function privateMediaFromSignedUrl(url: unknown): PrivateMediaRef | null {
  if (typeof url !== "string") return null;
  const base = `${apiPublicUrl()}/media/`;
  if (!url.startsWith(base)) return null;
  const token = url.slice(base.length).split("/")[0] ?? "";
  const ticket = readPrivateMediaTicket(token);
  if (!ticket) return null;
  const { expired: _expired, expiresAt: _expiresAt, ...ref } = ticket;
  return ref;
}

/**
 * Risposte e eventi in tempo reale: ogni indirizzo privato (testo intero)
 * diventa un indirizzo firmato che scade. Copia solo dove cambia qualcosa.
 */
export function signPrivateMediaDeep<T>(value: T, now: Date = new Date(), depth = 0): T {
  if (depth > 40 || value === null || value === undefined) return value;
  if (typeof value === "string") {
    const ref = privateMediaRef(value);
    return (ref ? signedPrivateMediaUrl(ref, { now }) : value) as T;
  }
  if (Array.isArray(value)) {
    let changed = false;
    const next = value.map((item) => {
      const signed = signPrivateMediaDeep(item, now, depth + 1);
      if (signed !== item) changed = true;
      return signed;
    });
    return (changed ? next : value) as T;
  }
  if (typeof value === "object" && isPlainObject(value)) {
    let changed = false;
    const entries = Object.entries(value as Record<string, unknown>).map(([key, item]) => {
      const signed = signPrivateMediaDeep(item, now, depth + 1);
      if (signed !== item) changed = true;
      return [key, signed] as const;
    });
    return (changed ? Object.fromEntries(entries) : value) as T;
  }
  return value;
}

function isPlainObject(value: object): boolean {
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
}

export const FOREIGN_PRIVATE_MEDIA_MESSAGE = "Una foto o un video non viene dal tuo account: caricalo di nuovo.";

/**
 * Corpi delle richieste: un indirizzo firmato da noi torna l'indirizzo da
 * salvare; un indirizzo privato "nudo" vale solo se l'ha caricato chi scrive
 * (media-owner.ts). Altrimenti chi conosce l'indirizzo della foto di un altro
 * potrebbe metterlo nella sua chat e farsela firmare.
 * Restituisce il corpo (copiato dove cambia) o lancia `FOREIGN_PRIVATE_MEDIA_MESSAGE`.
 */
export function unsignPrivateMediaDeep<T>(value: T, userId: string | undefined, depth = 0): T {
  if (depth > 40 || value === null || value === undefined) return value;
  if (typeof value === "string") {
    const fromSigned = privateMediaFromSignedUrl(value);
    if (fromSigned) return privateMediaStoredUrl(fromSigned) as T;
    const bare = privateMediaRef(value);
    if (bare && (!userId || !isMediaOwnedBy(bare.publicId, userId))) throw new Error(FOREIGN_PRIVATE_MEDIA_MESSAGE);
    return value;
  }
  if (Array.isArray(value)) {
    let changed = false;
    const next = value.map((item) => {
      const plain = unsignPrivateMediaDeep(item, userId, depth + 1);
      if (plain !== item) changed = true;
      return plain;
    });
    return (changed ? next : value) as T;
  }
  if (typeof value === "object" && isPlainObject(value)) {
    // Object.fromEntries crea proprietà proprie: una chiave "__proto__" nel
    // corpo non cambia il prototipo (CodeQL "remote property injection").
    let changed = false;
    const entries = Object.entries(value as Record<string, unknown>).map(([key, item]) => {
      const plain = unsignPrivateMediaDeep(item, userId, depth + 1);
      if (plain !== item) changed = true;
      return [key, plain] as const;
    });
    return (changed ? Object.fromEntries(entries) : value) as T;
  }
  return value;
}

/** Larghezza ammessa più vicina (in su) a quella chiesta; null = originale. */
export function privateMediaWidth(raw: unknown): number | null {
  const asked = Number(typeof raw === "string" ? raw : NaN);
  if (!Number.isFinite(asked) || asked <= 0) return null;
  return PRIVATE_MEDIA_WIDTHS.find((width) => width >= asked) ?? PRIVATE_MEDIA_WIDTHS[PRIVATE_MEDIA_WIDTHS.length - 1]!;
}
