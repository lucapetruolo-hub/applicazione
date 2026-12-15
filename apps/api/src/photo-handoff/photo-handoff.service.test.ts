import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HANDOFF_TTL_MS, PhotoHandoffService, clampMaxPhotos, handoffVideoOwner, hashCode, validCode } from "./photo-handoff.service";
import { ownedPublicId } from "../cloudinary/media-owner";
import { readPrivateMediaTicket } from "../cloudinary/private-media";

type Row = { codeHash: string; keyHash: string; openedAt: Date | null; maxPhotos: number; sentCount: number; allowVideo: boolean; forChat: boolean; expiresAt: Date };
type PhotoRow = { id: bigint; codeHash: string; photo: Uint8Array; mediaType: string; videoUrl: string | null; takenAt: Date | null; createdAt: Date };

function matches<T extends object>(row: T, where: Record<string, unknown>) {
  return Object.entries(where).every(([k, v]) => {
    const value = row[k as keyof T];
    if (v && typeof v === "object" && "gt" in v) return (value as Date) > (v as { gt: Date }).gt;
    if (v && typeof v === "object" && "lte" in v) return (value as Date) <= (v as { lte: Date }).lte;
    if (v && typeof v === "object" && "in" in v) return (v as { in: unknown[] }).in.includes(value);
    if (v && typeof v === "object" && "not" in v) return value !== (v as { not: unknown }).not;
    return value === v;
  });
}

function removeWhere<T extends object>(list: T[], where: Record<string, unknown>) {
  let count = 0;
  for (let i = list.length - 1; i >= 0; i--) {
    if (!matches(list[i]!, where)) continue;
    list.splice(i, 1);
    count++;
  }
  return { count };
}

/** Tabelle `photo_handoffs` e `photo_handoff_photos` finte: abbastanza Prisma per il servizio. */
function tables() {
  const rows: Row[] = [];
  const photos: PhotoRow[] = [];
  let nextId = 1n;
  return {
    rows,
    photos,
    // L'unico comando scritto a mano: prende un posto se ce n'è ancora (valori: ora, codice, ora).
    // Per un video anche "allowVideo".
    $queryRaw: async (strings: TemplateStringsArray, now: Date, codeHash: string) => {
      const forVideo = strings.join("").includes('"allowVideo"');
      const row = rows.find((r) => r.codeHash === codeHash && r.sentCount < r.maxPhotos && r.expiresAt > now && (!forVideo || r.allowVideo));
      if (!row) return [];
      row.sentCount += 1;
      row.openedAt ??= now;
      return [{ sentCount: row.sentCount, maxPhotos: row.maxPhotos }];
    },
    photoHandoff: {
      create: async ({ data }: { data: Pick<Row, "codeHash" | "keyHash" | "expiresAt" | "maxPhotos"> & { allowVideo?: boolean } }) => {
        rows.push({ openedAt: null, sentCount: 0, allowVideo: false, forChat: false, ...data });
      },
      findUnique: async ({ where }: { where: { codeHash: string } }) => rows.find((r) => r.codeHash === where.codeHash) ?? null,
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        let count = 0;
        for (const row of rows) {
          if (!matches(row, where)) continue;
          const { sentCount, ...rest } = data as Omit<Partial<Row>, "sentCount"> & { sentCount?: number | { decrement: number } };
          Object.assign(row, rest);
          if (typeof sentCount === "number") row.sentCount = sentCount;
          else if (sentCount) row.sentCount -= sentCount.decrement;
          count++;
        }
        return { count };
      },
      deleteMany: async ({ where }: { where: Record<string, unknown> }) => removeWhere(rows, where),
    },
    photoHandoffPhoto: {
      create: async ({ data }: { data: Pick<PhotoRow, "codeHash" | "photo" | "mediaType"> & { videoUrl?: string } }) => {
        photos.push({ id: nextId++, createdAt: new Date(), videoUrl: null, takenAt: null, ...data });
      },
      findFirst: async ({ where }: { where: Record<string, unknown> }) => photos.find((p) => matches(p, where)) ?? null,
      findMany: async ({ where }: { where: Record<string, unknown> }) => photos.filter((p) => matches(p, where)),
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Partial<PhotoRow> }) => {
        const hit = photos.filter((p) => matches(p, where));
        for (const photo of hit) Object.assign(photo, data);
        return { count: hit.length };
      },
      deleteMany: async ({ where }: { where: Record<string, unknown> }) => removeWhere(photos, where),
    },
  };
}

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const JPEG2 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 4, 5, 6]);

describe("Scatta dal telefono (docs/changelog/2026-11-16-scatta-dal-telefono.md)", () => {
  it("con un codice da una foto: arriva al computer una volta sola, poi il codice si chiude", async () => {
    const db = tables();
    const service = new PhotoHandoffService(db as never);
    const { code, key, url, qrSvg, maxPhotos } = await service.create();
    expect(maxPhotos).toBe(1);
    expect(validCode(code) && validCode(key)).toBe(true);
    expect(url).toContain(`/scatta/${code}`);
    expect(qrSvg).toContain("<svg");
    // Il codice vero non si salva, solo l'impronta.
    expect(db.rows[0]!.codeHash).not.toBe(code);

    expect(await service.take(code, key)).toEqual({ status: "waiting" });
    expect(await service.open(code)).toEqual({ status: "opened", sent: 0, max: 1, allowVideo: false, forChat: false });
    expect(await service.take(code, key)).toEqual({ status: "opened" });

    expect(await service.upload(code, JPEG, "image/jpeg")).toEqual({ result: "ok", sent: 1, max: 1 });
    expect(await service.upload(code, JPEG, "image/jpeg")).toEqual({ result: "full" });
    expect((await service.open(code)).status).toBe("sent");

    const taken = await service.take(code, key);
    expect(taken.status === "sent" && "photo" in taken && taken.photo.equals(JPEG)).toBe(true);
    expect(db.photos).toHaveLength(0);
    expect(await service.take(code, key)).toEqual({ status: "done" });
    // Il codice resta finché il computer chiude la finestra.
    await service.cancel(code, key);
    expect(db.rows).toHaveLength(0);
    expect(await service.take(code, key)).toEqual({ status: "expired" });
  });

  it("il computer toglie una foto con la X: il posto torna libero (docs/changelog/2026-11-18-foto-dal-telefono-anteprime.md)", async () => {
    const db = tables();
    const service = new PhotoHandoffService(db as never);
    const { code, key } = await service.create(2);
    await service.upload(code, JPEG, "image/jpeg");
    await service.upload(code, JPEG2, "image/jpeg");
    expect(await service.upload(code, JPEG, "image/jpeg")).toEqual({ result: "full" });
    await service.take(code, key);
    await service.take(code, key);
    expect(await service.take(code, key)).toEqual({ status: "done" });
    // Solo con la chiave del computer.
    expect(await service.release(code, code)).toBeNull();
    expect(await service.release(code, key)).toEqual({ sent: 1, max: 2 });
    expect(await service.open(code)).toEqual({ status: "opened", sent: 1, max: 2, allowVideo: false, forChat: false });
    expect(await service.upload(code, JPEG, "image/jpeg")).toEqual({ result: "ok", sent: 2, max: 2 });
    // Mai sotto zero.
    await service.release(code, key);
    await service.release(code, key);
    expect(await service.release(code, key)).toEqual({ sent: 0, max: 2 });
  });

  it("più foto con lo stesso codice (docs/changelog/2026-11-17-piu-foto-dal-telefono.md): una alla volta, in ordine", async () => {
    const db = tables();
    const service = new PhotoHandoffService(db as never);
    const { code, key } = await service.create(3);
    expect(await service.upload(code, JPEG, "image/jpeg")).toEqual({ result: "ok", sent: 1, max: 3 });
    expect(await service.upload(code, JPEG2, "image/jpeg")).toEqual({ result: "ok", sent: 2, max: 3 });
    const first = await service.take(code, key);
    const second = await service.take(code, key);
    expect(first.status === "sent" && "photo" in first && first.photo.equals(JPEG)).toBe(true);
    expect(second.status === "sent" && "photo" in second && second.photo.equals(JPEG2)).toBe(true);
    // Ne manca ancora una: il computer aspetta.
    expect(await service.take(code, key)).toEqual({ status: "opened" });
    expect(await service.upload(code, JPEG, "image/jpeg")).toEqual({ result: "ok", sent: 3, max: 3 });
    expect(await service.upload(code, JPEG, "image/jpeg")).toEqual({ result: "full" });
    expect((await service.take(code, key)).status).toBe("sent");
    expect(await service.take(code, key)).toEqual({ status: "done" });
  });

  it("il numero di foto resta tra 1 e 10", () => {
    expect(clampMaxPhotos(undefined)).toBe(1);
    expect(clampMaxPhotos("5")).toBe(1);
    expect(clampMaxPhotos(0)).toBe(1);
    expect(clampMaxPhotos(4)).toBe(4);
    expect(clampMaxPhotos(500)).toBe(10);
    expect(clampMaxPhotos(2.5)).toBe(1);
  });

  it("chi conosce solo il codice del QR non può prendere la foto", async () => {
    const service = new PhotoHandoffService(tables() as never);
    const { code } = await service.create();
    await service.upload(code, JPEG, "image/jpeg");
    expect(await service.take(code, code)).toEqual({ status: "expired" });
    expect(await service.take(code, "A".repeat(22))).toEqual({ status: "expired" });
  });

  it("dopo 10 minuti il codice non vale più e codice e foto si tolgono", async () => {
    const db = tables();
    const service = new PhotoHandoffService(db as never);
    const start = new Date();
    const { code, key } = await service.create(2, start);
    await service.upload(code, JPEG, "image/jpeg", start);
    const later = new Date(start.getTime() + HANDOFF_TTL_MS + 60_000);
    expect(await service.upload(code, JPEG, "image/jpeg", later)).toEqual({ result: "expired" });
    expect((await service.open(code, later)).status).toBe("expired");
    expect(await service.take(code, key, later)).toEqual({ status: "expired" });
    expect(await service.removeExpired(later)).toBe(1);
    expect(db.rows).toHaveLength(0);
    expect(db.photos).toHaveLength(0);
  });

  it("chiudendo la finestra del computer il codice e le foto non prese si cancellano", async () => {
    const db = tables();
    const service = new PhotoHandoffService(db as never);
    const { code, key } = await service.create(2);
    await service.upload(code, JPEG, "image/jpeg");
    await service.cancel(code, "B".repeat(22));
    expect(db.rows).toHaveLength(1);
    await service.cancel(code, key);
    expect(db.rows).toHaveLength(0);
    expect(db.photos).toHaveLength(0);
  });

  describe("video dal telefono (docs/changelog/2026-12-15-video-dal-telefono.md)", () => {
    const env = { ...process.env };
    beforeEach(() => {
      process.env.CLOUDINARY_CLOUD_NAME = "nuvola";
    });
    afterEach(() => {
      process.env = { ...env };
    });

    function cloudinary() {
      const removed: { owner: string; urls: string[] }[] = [];
      return {
        removed,
        deleteOwnMedia: vi.fn(async (owner: string, urls: readonly (string | null | undefined)[]) => {
          removed.push({ owner, urls: urls.filter((u): u is string => Boolean(u)) });
          return urls.length;
        }),
        signDirectVideoUpload: vi.fn((folder: string, _max: number, owner: string) => ({ uploadUrl: "https://api.cloudinary.com/v1_1/nuvola/video/upload", fields: { folder, public_id: ownedPublicId(owner) } })),
        takeVideoUpload: vi.fn(async () => true),
      };
    }

    it("solo dove il computer li ammette: altrove il permesso non si dà", async () => {
      const service = new PhotoHandoffService(tables() as never, cloudinary() as never);
      const photosOnly = await service.create(2);
      expect(photosOnly.allowVideo).toBe(false);
      expect(await service.signVideoUpload(photosOnly.code, "1.2.3.4")).toBe("photos-only");
      const withVideo = await service.create(2, new Date(), true);
      expect((await service.open(withVideo.code)).allowVideo).toBe(true);
      const fromChat = await service.create(5, new Date(), true, true);
      expect(await service.open(fromChat.code)).toMatchObject({ allowVideo: true, forChat: true });
      const ticket = await service.signVideoUpload(withVideo.code, "1.2.3.4");
      expect(typeof ticket === "object" && ticket.fields.folder).toBe("phone-handoff");
    });

    it("arriva al computer come indirizzo firmato, una volta sola, e si cancella da Cloudinary alla chiusura", async () => {
      const db = tables();
      const cloud = cloudinary();
      const service = new PhotoHandoffService(db as never, cloud as never);
      const { code, key } = await service.create(2, new Date(), true);
      const publicId = `phone-handoff/${ownedPublicId(handoffVideoOwner(hashCode(code)))}`;
      expect(await service.uploadVideo(code, publicId, "mp4")).toEqual({ result: "ok", sent: 1, max: 2 });
      const taken = await service.take(code, key);
      expect(taken.status).toBe("sent");
      const video = "video" in taken ? taken.video : "";
      const ticket = readPrivateMediaTicket(video.split("/media/")[1]!.split("/")[0]!);
      expect(ticket).toMatchObject({ resourceType: "video", publicId, format: "mp4", expired: false });
      // Una volta sola: poi il computer aspetta il resto.
      expect(await service.take(code, key)).toEqual({ status: "opened" });
      expect(cloud.removed).toHaveLength(0);
      await service.cancel(code, key);
      expect(cloud.removed).toEqual([{ owner: handoffVideoOwner(hashCode(code)), urls: [`https://res.cloudinary.com/nuvola/video/authenticated/${publicId}.mp4`] }]);
      expect(db.photos).toHaveLength(0);
    });

    it("rifiuta un video di un altro codice, di un'altra cartella o un'immagine", async () => {
      const db = tables();
      const service = new PhotoHandoffService(db as never, cloudinary() as never);
      const { code } = await service.create(3, new Date(), true);
      const other = await service.create(3, new Date(), true);
      const ownName = ownedPublicId(handoffVideoOwner(hashCode(code)));
      expect(await service.uploadVideo(code, `phone-handoff/${ownedPublicId(handoffVideoOwner(hashCode(other.code)))}`, "mp4")).toEqual({ result: "invalid" });
      expect(await service.uploadVideo(code, `timeline-updates/${ownName}`, "mp4")).toEqual({ result: "invalid" });
      expect(await service.uploadVideo(code, `phone-handoff/${ownName}/../x`, "mp4")).toEqual({ result: "invalid" });
      expect(await service.uploadVideo(code, 42, "mp4")).toEqual({ result: "invalid" });
      expect(db.photos).toHaveLength(0);
    });

    it("codice pieno: il video arrivato lo stesso si cancella subito", async () => {
      const db = tables();
      const cloud = cloudinary();
      const service = new PhotoHandoffService(db as never, cloud as never);
      const { code } = await service.create(1, new Date(), true);
      await service.upload(code, JPEG, "image/jpeg");
      expect(await service.signVideoUpload(code, "1.2.3.4")).toBe("full");
      const publicId = `phone-handoff/${ownedPublicId(handoffVideoOwner(hashCode(code)))}`;
      expect(await service.uploadVideo(code, publicId, "mp4")).toEqual({ result: "full" });
      expect(cloud.removed).toHaveLength(1);
    });

    it("tetto dei video di oggi: niente permesso", async () => {
      const cloud = cloudinary();
      cloud.takeVideoUpload.mockResolvedValue(false);
      const service = new PhotoHandoffService(tables() as never, cloud as never);
      const { code } = await service.create(1, new Date(), true);
      expect(await service.signVideoUpload(code, "1.2.3.4")).toBe("limit");
    });

    it("dopo 10 minuti anche i video presi ma mai chiusi si cancellano da Cloudinary", async () => {
      const db = tables();
      const cloud = cloudinary();
      const service = new PhotoHandoffService(db as never, cloud as never);
      const start = new Date();
      const { code, key } = await service.create(2, start, true);
      await service.uploadVideo(code, `phone-handoff/${ownedPublicId(handoffVideoOwner(hashCode(code)))}`, "mp4", start);
      await service.take(code, key, start);
      for (const photo of db.photos) photo.createdAt = start;
      expect(await service.removeExpired(new Date(start.getTime() + HANDOFF_TTL_MS + 60_000))).toBe(1);
      expect(cloud.removed).toHaveLength(1);
      expect(db.photos).toHaveLength(0);
    });
  });

  it("accetta solo codici della forma giusta", () => {
    expect(validCode("abc")).toBe(false);
    expect(validCode("../../etc/passwd/xxxxxx")).toBe(false);
    expect(validCode("A".repeat(22))).toBe(true);
  });
});
