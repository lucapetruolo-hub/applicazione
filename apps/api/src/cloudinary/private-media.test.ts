import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ownedPublicId } from "./media-owner";
import {
  FOREIGN_PRIVATE_MEDIA_MESSAGE,
  privateMediaExpiry,
  privateMediaFromSignedUrl,
  privateMediaRef,
  privateMediaWidth,
  readPrivateMediaTicket,
  signPrivateMediaDeep,
  signedPrivateMediaUrl,
  unsignPrivateMediaDeep,
} from "./private-media";
import { PrivateMediaController } from "./private-media.controller";

/** Foto private con link che scadono (docs/changelog/2026-12-11-foto-private.md). */
const ENV = { CLOUDINARY_CLOUD_NAME: "demo", API_PUBLIC_URL: "https://api.esempio.it", FISCAL_DATA_KEY: "k".repeat(64) };

beforeEach(() => {
  for (const [key, value] of Object.entries(ENV)) vi.stubEnv(key, value);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const owner = "user-1";
function rawUrl(userId = owner, kind: "image" | "video" = "image") {
  return `https://res.cloudinary.com/demo/${kind}/authenticated/v1765400000/timeline-updates/${ownedPublicId(userId)}.${kind === "image" ? "jpg" : "mp4"}`;
}

describe("indirizzi privati", () => {
  it("riconosce solo indirizzi privati interi del nostro cloud", () => {
    expect(privateMediaRef(rawUrl())).toMatchObject({ resourceType: "image", format: "jpg" });
    expect(privateMediaRef(rawUrl().replace("/authenticated/", "/upload/"))).toBeNull();
    expect(privateMediaRef(rawUrl().replace("/demo/", "/altro/"))).toBeNull();
    expect(privateMediaRef(`guarda ${rawUrl()}`)).toBeNull();
    expect(privateMediaRef("https://res.cloudinary.com/demo/image/authenticated/../x.jpg")).toBeNull();
  });

  it("toglie la firma di Cloudinary (s--…--) che il caricamento mette nell'indirizzo: non fa parte del nome", () => {
    const plain = rawUrl();
    const signed = plain.replace("/authenticated/", "/authenticated/s--4VHrs6KV--/");
    const ref = privateMediaRef(signed)!;
    expect(ref.publicId).toBe(privateMediaRef(plain)!.publicId);
    expect(ref.publicId.startsWith("timeline-updates/")).toBe(true);
    expect(privateMediaRef(signed.replace("/authenticated/", "/authenticated/so_0,c_fill,w_112,h_112/"))).toMatchObject({ preset: "frame112", publicId: ref.publicId });
  });

  it("il biglietto scade tra 30 e 60 minuti e resta uguale nella stessa mezz'ora", () => {
    const at = new Date("2026-12-11T10:05:00Z");
    const expiry = privateMediaExpiry(at) * 1000;
    expect(expiry - at.getTime()).toBeGreaterThanOrEqual(30 * 60_000);
    expect(expiry - at.getTime()).toBeLessThanOrEqual(60 * 60_000);
    const ref = privateMediaRef(rawUrl())!;
    expect(signedPrivateMediaUrl(ref, { now: at })).toBe(signedPrivateMediaUrl(ref, { now: new Date("2026-12-11T10:25:00Z") }));
  });

  it("un biglietto scaduto o ritoccato non apre la foto", () => {
    const signed = signedPrivateMediaUrl(privateMediaRef(rawUrl())!, { now: new Date("2026-12-11T10:05:00Z") });
    const token = signed.split("/media/")[1]!.split("/")[0]!;
    expect(readPrivateMediaTicket(token, new Date("2026-12-11T10:10:00Z"))?.expired).toBe(false);
    expect(readPrivateMediaTicket(token, new Date("2026-12-11T11:05:00Z"))?.expired).toBe(true);
    const [body, sig] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body!, "base64url").toString()), e: 9999999999 })).toString("base64url");
    expect(readPrivateMediaTicket(`${forged}.${sig}`)).toBeNull();
  });

  it("nelle risposte firma solo gli indirizzi privati, lasciando il resto com'è", () => {
    const createdAt = new Date();
    const body = { mediaUrls: [rawUrl(), "https://res.cloudinary.com/demo/image/upload/v1/profilo.jpg"], message: `testo ${rawUrl()}`, createdAt };
    const signed = signPrivateMediaDeep(body);
    expect(signed.mediaUrls[0]).toMatch(/^https:\/\/api\.esempio\.it\/media\/[^/]+\/[^/]+\.jpg$/);
    expect(signed.mediaUrls[1]).toBe(body.mediaUrls[1]);
    expect(signed.message).toBe(body.message);
    expect(signed.createdAt).toBe(createdAt);
  });

  it("nei corpi un indirizzo firmato torna quello da salvare, anche scaduto", () => {
    const signed = signedPrivateMediaUrl(privateMediaRef(rawUrl("altro-utente"))!, { now: new Date("2020-01-01T00:00:00Z") });
    const plain = unsignPrivateMediaDeep({ mediaUrls: [signed] }, owner);
    expect(plain.mediaUrls[0]).toMatch(/^https:\/\/res\.cloudinary\.com\/demo\/image\/authenticated\/timeline-updates\/.+\.jpg$/);
    expect(privateMediaFromSignedUrl(signed)).not.toBeNull();
  });

  it("rifiuta l'indirizzo privato di un altro utente (non si fa firmare la foto altrui)", () => {
    expect(() => unsignPrivateMediaDeep({ message: rawUrl("altro-utente") }, owner)).toThrow(FOREIGN_PRIVATE_MEDIA_MESSAGE);
    const mine = rawUrl();
    expect(() => unsignPrivateMediaDeep({ mediaUrls: [mine] }, undefined)).toThrow(FOREIGN_PRIVATE_MEDIA_MESSAGE);
    expect(unsignPrivateMediaDeep({ mediaUrls: [mine] }, owner).mediaUrls[0]).toBe(mine);
  });

  it("una chiave __proto__ nel corpo resta un campo qualunque e non cambia il prototipo", () => {
    const signed = signedPrivateMediaUrl(privateMediaRef(rawUrl())!);
    const body = JSON.parse(`{"__proto__":{"mediaUrls":["${signed}"]},"other":["${signed}"]}`) as Record<string, unknown>;
    const plain = unsignPrivateMediaDeep(body, owner);
    expect(Object.getPrototypeOf(plain)).toBe(Object.prototype);
    expect(Object.prototype.hasOwnProperty.call(plain, "__proto__")).toBe(true);
    const back = signPrivateMediaDeep(plain);
    expect(Object.getPrototypeOf(back)).toBe(Object.prototype);
    expect(({} as Record<string, unknown>).mediaUrls).toBeUndefined();
  });

  it("larghezze dalla lista fissa", () => {
    expect(privateMediaWidth("300")).toBe(320);
    expect(privateMediaWidth("5000")).toBe(1600);
    expect(privateMediaWidth("abc")).toBeNull();
  });
});

describe("PrivateMediaController", () => {
  function response() {
    const res = {
      statusCode: 200,
      headers: {} as Record<string, string>,
      body: undefined as unknown,
      status(code: number) {
        res.statusCode = code;
        return res;
      },
      json(value: unknown) {
        res.body = value;
        return res;
      },
      setHeader(key: string, value: string) {
        res.headers[key.toLowerCase()] = value;
      },
      end: vi.fn(),
    };
    return res;
  }

  it("biglietto scaduto: 410 senza chiedere nulla a Cloudinary", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const signed = signedPrivateMediaUrl(privateMediaRef(rawUrl())!, { now: new Date("2020-01-01T00:00:00Z") });
    const [token, name] = signed.split("/media/")[1]!.split("/") as [string, string];
    const res = response();
    await new PrivateMediaController().show(token, name, { headers: {}, query: {} } as never, res as never);
    expect(res.statusCode).toBe(410);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("biglietto inventato: 404", async () => {
    const res = response();
    await new PrivateMediaController().show("abc.def", "x.jpg", { headers: {}, query: {} } as never, res as never);
    expect(res.statusCode).toBe(404);
  });

  it("biglietto valido: chiede la foto firmata a Cloudinary e la tiene in memoria solo nel browser", async () => {
    vi.stubEnv("CLOUDINARY_API_KEY", "key");
    vi.stubEnv("CLOUDINARY_API_SECRET", "secret");
    const { v2: cloudinary } = await import("cloudinary");
    cloudinary.config({ cloud_name: "demo", api_key: "key", api_secret: "secret" });
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 304, headers: { etag: '"x"' } }));
    const signed = signedPrivateMediaUrl(privateMediaRef(rawUrl())!);
    const [token, name] = signed.split("/media/")[1]!.split("/") as [string, string];
    const res = response();
    await new PrivateMediaController().show(token, name, { headers: { "if-none-match": '"x"' }, query: { w: "300" } } as never, res as never);
    const asked = String(fetchSpy.mock.calls[0]![0]);
    expect(asked).toMatch(/^https:\/\/res\.cloudinary\.com\/demo\/image\/authenticated\/s--[^/]+--\/c_limit,w_320,q_auto,f_auto\//);
    expect(res.statusCode).toBe(304);
    expect(res.headers["cache-control"]).toMatch(/^private, max-age=\d+$/);
    expect(res.headers["cross-origin-resource-policy"]).toBe("cross-origin");
  });
});
