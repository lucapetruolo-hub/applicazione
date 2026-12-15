import { Inject, Injectable, Optional } from "@nestjs/common";
import { CloudinaryService } from "../cloudinary/cloudinary.service";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { PrismaClient } from "@professionisti/database";
import { PRISMA } from "../prisma/prisma.module";
import { frontendUrl } from "../email/email-brand";
import { sharedBudgetStore } from "../common/daily-budget";
import { ScheduledJob } from "../common/scheduled-job";
import { MEDIA_VIDEO_MAX_SECONDS } from "@professionisti/shared";
import { personalLinkQrSvg } from "../professionals/personal-link.service";
import { privateMediaRef, privateMediaStoredUrl, signedPrivateMediaUrl } from "../cloudinary/private-media";
import { isMediaOwnedBy } from "../cloudinary/media-owner";

/**
 * "Scatta dal telefono" (docs/changelog/2026-11-16-scatta-dal-telefono.md): dal
 * computer si apre un codice QR, il telefono lo inquadra, scatta e la foto
 * arriva da sola nella finestra del computer. Due segreti diversi:
 * - il **codice** nel QR (nel link del telefono): serve solo a mandare foto,
 *   al massimo quante ne ha chieste il computer (1 nella ricerca, dal 17/11 fino
 *   a 10 altrove: docs/changelog/2026-11-17-piu-foto-dal-telefono.md);
 * - la **chiave**, che resta nel computer: serve solo a prenderla.
 * Così chi vede il QR non può leggere la foto. Si salvano solo le impronte
 * (sha256). Una foto vive al massimo 10 minuti nel database e si cancella
 * appena il computer la prende.
 */

/** Quanto vale un codice: abbastanza per prendere il telefono e scattare. */
export const HANDOFF_TTL_MS = 10 * 60_000;
/** Codici al giorno per indirizzo: chi lo usa davvero ne apre pochi. */
export const HANDOFF_PER_IP_DAILY_LIMIT = 30;

/** Foto al massimo per codice (il portfolio del professionista ne tiene 10). */
export const HANDOFF_MAX_PHOTOS = 10;

/**
 * Video dal telefono (docs/changelog/2026-12-15-video-dal-telefono.md, Luca
 * 15/12/2026): il telefono lo manda direttamente a Cloudinary, privato, in
 * questa cartella; il database tiene solo l'indirizzo. Il computer lo scarica
 * dalla nostra API con un indirizzo firmato e lo carica di nuovo come un video
 * scelto dal computer. Si cancella alla chiusura della finestra o dopo 10 minuti.
 */
export const HANDOFF_VIDEO_FOLDER = "phone-handoff";

/** Di chi è il video su Cloudinary: del codice, non di una persona (il telefono non ha accesso). */
export function handoffVideoOwner(codeHash: string): string {
  return `foto-telefono:${codeHash}`;
}

export type HandoffStatus = "waiting" | "opened" | "sent" | "expired";

type Store = Pick<PrismaClient, "photoHandoff" | "photoHandoffPhoto" | "$queryRaw">;

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function sameHash(a: string, b: string): boolean {
  const left = Buffer.from(a, "hex");
  const right = Buffer.from(b, "hex");
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Codice e chiave: 128 bit casuali, in caratteri sicuri per un indirizzo. */
function secret(): string {
  return randomBytes(16).toString("base64url");
}

/** Solo caratteri base64url, lunghezza giusta: il resto non arriva al database. */
export function validCode(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{22}$/.test(value);
}

/** Da 1 a 10, 1 se manca o non è un numero intero. */
export function hashCode(code: string): string {
  return hash(code);
}

export function clampMaxPhotos(value: unknown): number {
  return typeof value === "number" && Number.isInteger(value) ? Math.min(HANDOFF_MAX_PHOTOS, Math.max(1, value)) : 1;
}

@Injectable()
export class PhotoHandoffService {
  constructor(
    @Inject(PRISMA) private readonly prisma: Store,
    @Optional() @Inject(CloudinaryService) private readonly cloudinary?: Pick<CloudinaryService, "deleteOwnMedia" | "signDirectVideoUpload" | "takeVideoUpload">,
  ) {}

  /** Un codice in più per questo indirizzo oggi? */
  async takeForIp(ip: string, now: Date = new Date()): Promise<boolean> {
    const today = now.toISOString().slice(0, 10);
    const raw = Number(process.env.PHOTO_HANDOFF_IP_DAILY_LIMIT?.trim() || NaN);
    const limit = Number.isInteger(raw) && raw >= 0 ? raw : HANDOFF_PER_IP_DAILY_LIMIT;
    if (limit === 0) return false;
    const print = hash(`${ip}|${today}`).slice(0, 24);
    try {
      return (await sharedBudgetStore().take(`foto-telefono-ip:${print}`, today, limit)) !== null;
    } catch {
      return false;
    }
  }

  async create(maxPhotos = 1, now: Date = new Date(), allowVideo = false, forChat = false) {
    const code = secret();
    const key = secret();
    const expiresAt = new Date(now.getTime() + HANDOFF_TTL_MS);
    const max = clampMaxPhotos(maxPhotos);
    await this.prisma.photoHandoff.create({ data: { codeHash: hash(code), keyHash: hash(key), maxPhotos: max, allowVideo, forChat, expiresAt } });
    const url = `${frontendUrl()}/scatta/${code}`;
    return { code, key, url, qrSvg: personalLinkQrSvg(url), maxPhotos: max, allowVideo, expiresAt: expiresAt.toISOString() };
  }

  /** Il telefono apre il link: si segna, così il computer scrive "Telefono collegato". */
  async open(code: string, now: Date = new Date()): Promise<{ status: HandoffStatus; sent: number; max: number; allowVideo: boolean; forChat: boolean }> {
    const codeHash = hash(code);
    const row = await this.prisma.photoHandoff.findUnique({ where: { codeHash }, select: { openedAt: true, expiresAt: true, sentCount: true, maxPhotos: true, allowVideo: true, forChat: true } });
    if (!row || row.expiresAt <= now) return { status: "expired", sent: 0, max: 0, allowVideo: false, forChat: false };
    const kind = { allowVideo: row.allowVideo, forChat: row.forChat };
    if (row.sentCount >= row.maxPhotos) return { status: "sent", sent: row.sentCount, max: row.maxPhotos, ...kind };
    if (!row.openedAt) await this.prisma.photoHandoff.updateMany({ where: { codeHash, openedAt: null }, data: { openedAt: now } });
    return { status: "opened", sent: row.sentCount, max: row.maxPhotos, ...kind };
  }

  /**
   * Il telefono sta per mandare un video: il codice deve valere, ammettere i
   * video e avere ancora posto. Il posto si prende solo all'arrivo (`uploadVideo`).
   */
  async videoAllowed(code: string, now: Date = new Date()): Promise<"ok" | "expired" | "full" | "photos-only"> {
    const row = await this.prisma.photoHandoff.findUnique({ where: { codeHash: hash(code) }, select: { expiresAt: true, sentCount: true, maxPhotos: true, allowVideo: true } });
    if (!row || row.expiresAt <= now) return "expired";
    if (!row.allowVideo) return "photos-only";
    return row.sentCount >= row.maxPhotos ? "full" : "ok";
  }

  /**
   * Permesso firmato per mandare UN video a Cloudinary (come la chat,
   * cloudinary.service.ts `signDirectVideoUpload`): 480p, al massimo 1 minuto.
   * Conta nel tetto dei video di oggi, per indirizzo (il telefono non ha accesso) e per il sito.
   */
  async signVideoUpload(
    code: string,
    ip: string,
    now: Date = new Date(),
  ): Promise<{ uploadUrl: string; fields: Record<string, string> } | "expired" | "full" | "photos-only" | "limit" | "unavailable"> {
    const allowed = await this.videoAllowed(code, now);
    if (allowed !== "ok") return allowed;
    const ticket = this.cloudinary?.signDirectVideoUpload(HANDOFF_VIDEO_FOLDER, MEDIA_VIDEO_MAX_SECONDS, handoffVideoOwner(hash(code)));
    if (!ticket) return "unavailable";
    if (!(await this.cloudinary?.takeVideoUpload(`foto-telefono-ip:${ip}`, now))) return "limit";
    return ticket;
  }

  /**
   * Il video è arrivato su Cloudinary: si accetta solo un indirizzo privato
   * della cartella dei video dal telefono, caricato con il permesso di questo
   * codice (impronta nel nome, media-owner.ts). Poi si prende il posto come per una foto.
   * Arrivano nome e formato, non l'indirizzo intero: un indirizzo privato nel
   * corpo di chi non ha accesso lo ferma PrivateMediaInterceptor.
   */
  async uploadVideo(
    code: string,
    publicId: unknown,
    format: unknown,
    now: Date = new Date(),
  ): Promise<{ result: "ok"; sent: number; max: number } | { result: "expired" | "full" | "invalid" }> {
    const codeHash = hash(code);
    const cloud = process.env.CLOUDINARY_CLOUD_NAME?.trim();
    const ref =
      cloud && typeof publicId === "string" && typeof format === "string" && publicId.length <= 200 && format.length <= 5
        ? privateMediaRef(`https://res.cloudinary.com/${cloud}/video/authenticated/${publicId}.${format}`)
        : null;
    if (!ref || ref.resourceType !== "video" || ref.preset || !ref.publicId.startsWith(`${HANDOFF_VIDEO_FOLDER}/`) || !isMediaOwnedBy(ref.publicId, handoffVideoOwner(codeHash))) {
      return { result: "invalid" };
    }
    const rows = await this.prisma.$queryRaw<{ sentCount: number; maxPhotos: number }[]>`
      UPDATE photo_handoffs SET "sentCount" = "sentCount" + 1, "openedAt" = COALESCE("openedAt", ${now})
      WHERE "codeHash" = ${codeHash} AND "allowVideo" AND "sentCount" < "maxPhotos" AND "expiresAt" > ${now}
      RETURNING "sentCount", "maxPhotos"`;
    const taken = rows[0];
    const videoUrl = privateMediaStoredUrl(ref);
    if (taken) {
      await this.prisma.photoHandoffPhoto.create({ data: { codeHash, photo: new Uint8Array(0), mediaType: `video/${ref.format}`, videoUrl } });
      return { result: "ok", sent: taken.sentCount, max: taken.maxPhotos };
    }
    // Nessun posto: il video già caricato non serve a nessuno.
    await this.removeVideosSafely(codeHash, [videoUrl]);
    const row = await this.prisma.photoHandoff.findUnique({ where: { codeHash }, select: { expiresAt: true } });
    return { result: row && row.expiresAt > now ? "full" : "expired" };
  }

  /**
   * Il telefono manda una foto. Il posto si prende con un solo comando sul
   * database (sentCount < maxPhotos), così due invii insieme non ne passano uno in più.
   */
  async upload(
    code: string,
    photo: Buffer,
    mediaType: string,
    now: Date = new Date(),
  ): Promise<{ result: "ok"; sent: number; max: number } | { result: "expired" | "full" }> {
    const codeHash = hash(code);
    const rows = await this.prisma.$queryRaw<{ sentCount: number; maxPhotos: number }[]>`
      UPDATE photo_handoffs SET "sentCount" = "sentCount" + 1, "openedAt" = COALESCE("openedAt", ${now})
      WHERE "codeHash" = ${codeHash} AND "sentCount" < "maxPhotos" AND "expiresAt" > ${now}
      RETURNING "sentCount", "maxPhotos"`;
    const taken = rows[0];
    if (taken) {
      await this.prisma.photoHandoffPhoto.create({ data: { codeHash, photo: new Uint8Array(photo), mediaType } });
      return { result: "ok", sent: taken.sentCount, max: taken.maxPhotos };
    }
    const row = await this.prisma.photoHandoff.findUnique({ where: { codeHash }, select: { expiresAt: true } });
    return { result: row && row.expiresAt > now ? "full" : "expired" };
  }

  /**
   * Il computer chiede se è arrivata una foto: le consegna una alla volta,
   * ognuna una volta sola, e la cancella. "done" quando le ha prese tutte.
   */
  async take(
    code: string,
    key: string,
    now: Date = new Date(),
  ): Promise<{ status: "waiting" | "opened" | "expired" | "done" } | { status: "sent"; photo: Buffer; mediaType: string } | { status: "sent"; video: string }> {
    const codeHash = hash(code);
    const row = await this.prisma.photoHandoff.findUnique({ where: { codeHash }, select: { keyHash: true, expiresAt: true, openedAt: true, sentCount: true, maxPhotos: true } });
    if (!row || !sameHash(row.keyHash, hash(key)) || row.expiresAt <= now) return { status: "expired" };
    const next = await this.prisma.photoHandoffPhoto.findFirst({ where: { codeHash, takenAt: null }, orderBy: { id: "asc" } });
    const ref = next?.videoUrl ? privateMediaRef(next.videoUrl) : null;
    if (next?.videoUrl) {
      // Il video resta su Cloudinary finché il computer lo scarica: la riga si
      // segna come presa e si cancella (con il video) alla chiusura o dopo 10 minuti.
      const { count } = await this.prisma.photoHandoffPhoto.updateMany({ where: { id: next.id, takenAt: null }, data: { takenAt: now } });
      if (count === 0 || !ref) return { status: "opened" };
      return { status: "sent", video: signedPrivateMediaUrl(ref, { now }) };
    }
    if (next) {
      const { count } = await this.prisma.photoHandoffPhoto.deleteMany({ where: { id: next.id } });
      // Presa nel frattempo da un'altra richiesta: alla prossima domanda c'è la successiva.
      if (count === 0) return { status: "opened" };
      return { status: "sent", photo: Buffer.from(next.photo), mediaType: next.mediaType };
    }
    // Il codice resta fino alla chiusura della finestra (o ai 10 minuti): dal
    // 18/11 il computer può togliere una foto e liberare il posto (`release`).
    if (row.sentCount >= row.maxPhotos) return { status: "done" };
    return { status: row.openedAt ? "opened" : "waiting" };
  }

  /**
   * Il computer toglie con la X una foto arrivata (docs/changelog/2026-11-18-foto-dal-telefono-anteprime.md):
   * il posto torna libero e il telefono può mandarne un'altra con lo stesso codice.
   */
  async release(code: string, key: string, now: Date = new Date()): Promise<{ sent: number; max: number } | null> {
    const codeHash = hash(code);
    const row = await this.prisma.photoHandoff.findUnique({ where: { codeHash }, select: { keyHash: true, expiresAt: true } });
    if (!row || !sameHash(row.keyHash, hash(key)) || row.expiresAt <= now) return null;
    await this.prisma.photoHandoff.updateMany({ where: { codeHash, sentCount: { gt: 0 } }, data: { sentCount: { decrement: 1 } } });
    const after = await this.prisma.photoHandoff.findUnique({ where: { codeHash }, select: { sentCount: true, maxPhotos: true } });
    return after ? { sent: after.sentCount, max: after.maxPhotos } : null;
  }

  /** Il computer chiude la finestra: il codice e le foto non prese non servono più. */
  async cancel(code: string, key: string): Promise<void> {
    const codeHash = hash(code);
    const row = await this.prisma.photoHandoff.findUnique({ where: { codeHash }, select: { keyHash: true } });
    if (!row || !sameHash(row.keyHash, hash(key))) return;
    await this.removeVideosOf([codeHash]);
    await this.prisma.photoHandoffPhoto.deleteMany({ where: { codeHash } });
    await this.prisma.photoHandoff.deleteMany({ where: { codeHash } });
  }

  /** I video su Cloudinary di questi codici. */
  private async removeVideosOf(codeHashes: string[]): Promise<void> {
    if (codeHashes.length === 0) return;
    const videos = await this.prisma.photoHandoffPhoto.findMany({ where: { codeHash: { in: codeHashes }, videoUrl: { not: null } }, select: { codeHash: true, videoUrl: true } });
    const byCode = new Map<string, string[]>();
    for (const video of videos) if (video.videoUrl) byCode.set(video.codeHash, [...(byCode.get(video.codeHash) ?? []), video.videoUrl]);
    for (const [codeHash, urls] of byCode) await this.removeVideosSafely(codeHash, urls);
  }

  private async removeVideosSafely(codeHash: string, urls: string[]): Promise<void> {
    try {
      await this.cloudinary?.deleteOwnMedia(handoffVideoOwner(codeHash), urls);
    } catch {
      // Cloudinary non risponde: il video resta, privato e senza nessun indirizzo che lo apra.
    }
  }

  /** Codici scaduti e foto mai prese: via ogni 10 minuti. Una foto non vive più del suo codice. */
  @ScheduledJob("*/10 * * * *")
  async removeExpired(now: Date = new Date()): Promise<number> {
    const old = { createdAt: { lte: new Date(now.getTime() - HANDOFF_TTL_MS) } };
    const withVideo = await this.prisma.photoHandoffPhoto.findMany({ where: { ...old, videoUrl: { not: null } }, select: { codeHash: true }, distinct: ["codeHash"] });
    await this.removeVideosOf(withVideo.map((row) => row.codeHash));
    const { count } = await this.prisma.photoHandoff.deleteMany({ where: { expiresAt: { lte: now } } });
    await this.prisma.photoHandoffPhoto.deleteMany({ where: old });
    return count;
  }
}
