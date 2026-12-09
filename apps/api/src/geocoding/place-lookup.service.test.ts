import { afterEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@professionisti/database";
import { PlaceLookupService } from "./place-lookup.service";

// docs/changelog/2026-12-02-nomi-dei-comuni.md
function fakePrisma(saved: { key: string; comune: string | null; createdAt: Date; latitude?: number | null; longitude?: number | null }[] = []) {
  const rows = new Map(saved.map((row) => [row.key, row]));
  const upsert = vi.fn(async ({ create }: { create: { key: string; comune: string | null; latitude?: number | null; longitude?: number | null } }) => {
    rows.set(create.key, { latitude: null, longitude: null, ...create, createdAt: new Date() });
  });
  const prisma = {
    placeLookup: { findUnique: vi.fn(async ({ where }: { where: { key: string } }) => rows.get(where.key) ?? null), upsert },
  } as unknown as PrismaClient;
  return { prisma, upsert, rows };
}

function google(result: object | null, status = "OK") {
  return vi.fn().mockResolvedValue({ ok: true, json: async () => ({ status, results: result ? [result] : [] }) });
}

const ostia = {
  geometry: { location: { lat: 41.7317, lng: 12.2786 } },
  types: ["locality", "political"],
  address_components: [
    { long_name: "Ostia", short_name: "Ostia", types: ["locality"] },
    { long_name: "Roma", short_name: "Roma", types: ["administrative_area_level_3"] },
    { long_name: "Città Metropolitana di Roma Capitale", short_name: "RM", types: ["administrative_area_level_2"] },
  ],
};

describe("PlaceLookupService", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("un comune scritto in un altro modo non chiede niente a Google", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { prisma } = fakePrisma();
    expect((await new PlaceLookupService(prisma).comuneFor("Forli"))?.name).toBe("Forlì");
    expect((await new PlaceLookupService(prisma).comuneFor("Borgo Sabotino"))?.name).toBe("Latina");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("Ostia → Roma, chiesto a Google una volta sola", async () => {
    vi.stubEnv("GOOGLE_MAPS_API_KEY", "test-key");
    const fetchMock = google(ostia);
    vi.stubGlobal("fetch", fetchMock);
    const { prisma, upsert } = fakePrisma();
    const service = new PlaceLookupService(prisma);
    expect((await service.comuneFor("Ostia"))?.name).toBe("Roma");
    expect((await service.comuneFor("  ostia "))?.name).toBe("Roma");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(upsert).toHaveBeenCalledTimes(1);
    const url = new URL(String(fetchMock.mock.calls[0]![0]));
    expect(url.searchParams.get("components")).toBe("country:IT");
  });

  it("con la sigla di Google sceglie il comune omonimo giusto", async () => {
    vi.stubEnv("GOOGLE_MAPS_API_KEY", "test-key");
    vi.stubGlobal(
      "fetch",
      google({
        types: ["locality"],
        address_components: [
          { long_name: "Castro Marina", short_name: "Castro Marina", types: ["locality"] },
          { long_name: "Castro", short_name: "Castro", types: ["administrative_area_level_3"] },
          { long_name: "Provincia di Lecce", short_name: "LE", types: ["administrative_area_level_2"] },
        ],
      }),
    );
    const comune = await new PlaceLookupService(fakePrisma().prisma).comuneFor("Castro Marina");
    expect(comune?.province).toBe("LE");
  });

  it("risultati simili, troppo larghi o assenti: nessun comune, e si ricorda", async () => {
    vi.stubEnv("GOOGLE_MAPS_API_KEY", "test-key");
    for (const fetchMock of [google({ ...ostia, partial_match: true }), google({ ...ostia, types: ["administrative_area_level_2"] }), google(null, "ZERO_RESULTS")]) {
      vi.stubGlobal("fetch", fetchMock);
      const { prisma, rows } = fakePrisma();
      expect(await new PlaceLookupService(prisma).comuneFor("Posto strano")).toBeNull();
      expect(rows.get("posto strano")?.comune).toBeNull();
    }
  });

  it("Google che non risponde, senza chiave o testo strano: nessun comune, niente salvato", async () => {
    vi.stubEnv("GOOGLE_MAPS_API_KEY", "test-key");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("rete")));
    const { prisma, upsert } = fakePrisma();
    expect(await new PlaceLookupService(prisma).comuneFor("Ostia")).toBeNull();
    expect(await new PlaceLookupService(prisma).comuneFor("3331234567")).toBeNull();
    expect(upsert).not.toHaveBeenCalled();
    vi.stubEnv("GOOGLE_MAPS_API_KEY", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await new PlaceLookupService(prisma).comuneFor("Ostia")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("un nome non trovato si richiede dopo 30 giorni, uno trovato mai", async () => {
    vi.stubEnv("GOOGLE_MAPS_API_KEY", "test-key");
    const fetchMock = google(ostia);
    vi.stubGlobal("fetch", fetchMock);
    const old = new Date(Date.now() - 31 * 86_400_000);
    const { prisma } = fakePrisma([
      { key: "ostia", comune: null, createdAt: old },
      { key: "mestre", comune: "Venezia", createdAt: old },
    ]);
    const service = new PlaceLookupService(prisma);
    expect((await service.comuneFor("Mestre"))?.name).toBe("Venezia");
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await service.comuneFor("Ostia"))?.name).toBe("Roma");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("salva la posizione del quartiere e la ricerca la usa solo nel suo comune", async () => {
    vi.stubEnv("GOOGLE_MAPS_API_KEY", "test-key");
    vi.stubGlobal("fetch", google(ostia));
    const { prisma, rows } = fakePrisma();
    const service = new PlaceLookupService(prisma);
    await service.comuneFor("Ostia");
    expect(rows.get("ostia")).toMatchObject({ comune: "Roma", latitude: 41.7317, longitude: 12.2786 });
    expect(await service.savedPoint("Ostia", "Roma")).toEqual({ lat: 41.7317, lon: 12.2786 });
    expect(await service.savedPoint("Ostia", "Latina")).toBeNull();
    expect(await service.savedPoint("Mai cercato", "Roma")).toBeNull();
  });

  it("una posizione oltre 30 km dal comune non si usa", async () => {
    const { prisma } = fakePrisma([{ key: "lido strano", comune: "Roma", createdAt: new Date(), latitude: 45.46, longitude: 9.19 }]);
    expect(await new PlaceLookupService(prisma).savedPoint("Lido strano", "Roma")).toBeNull();
  });
});
