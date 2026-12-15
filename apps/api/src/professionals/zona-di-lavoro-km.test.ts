import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_ENGAGEMENT_RADIUS_KM,
  DEFAULT_URGENT_ENGAGEMENT_RADIUS_KM,
  MAX_ENGAGEMENT_RADIUS_KM,
  MAX_URGENT_ENGAGEMENT_RADIUS_KM,
  findComuneByName,
  updateEngagementRadiusSchema,
} from "@professionisti/shared";
import { ProfessionalsService } from "./professionals.service";
import { GuidedRequestsService } from "../guided-requests/guided-requests.service";
import { coveredComuni } from "./search-area";

/**
 * I km scelti nella zona di lavoro valgono davvero, da 1 a 50
 * (decisione di Luca del 15/12/2026, docs/changelog/2026-12-15-zona-di-lavoro-35-km.md):
 * un professionista di Latina con un raggio dato compare nella ricerca, riceve
 * la richiesta e conta nei comuni coperti esattamente nei comuni entro quei
 * km, mai oltre. Distanze in linea d'aria tra i centri dei comuni (ISTAT).
 */
const COMUNI_DA_LATINA: { comune: string; km: number }[] = [
  { comune: "Latina", km: 0 },
  { comune: "Sezze", km: 13.4 },
  { comune: "Sabaudia", km: 21.3 },
  { comune: "Aprilia", km: 25.4 },
  { comune: "Colleferro", km: 30.4 },
  { comune: "Terracina", km: 34.9 },
  { comune: "Pomezia", km: 40.2 },
  { comune: "Fondi", km: 45.8 },
  { comune: "Roma", km: 58.7 },
];

/** Raggio scelto → comuni dove arriva (scritto a mano, non ricalcolato). */
const ATTESI: Record<number, string[]> = {
  1: ["Latina"],
  10: ["Latina"],
  25: ["Latina", "Sezze", "Sabaudia"],
  35: ["Latina", "Sezze", "Sabaudia", "Aprilia", "Colleferro", "Terracina"],
  // Pomezia è a 40,2 km: con 40 resta fuori, per 200 metri.
  40: ["Latina", "Sezze", "Sabaudia", "Aprilia", "Colleferro", "Terracina"],
  50: ["Latina", "Sezze", "Sabaudia", "Aprilia", "Colleferro", "Terracina", "Pomezia", "Fondi"],
};

const latina = findComuneByName("Latina")!;

function proDiLatina(radiusKm: number) {
  return {
    id: `latina-${radiusKm}`,
    latitude: latina.lat,
    longitude: latina.lon,
    publicOffice: false,
    engagementRadiusKm: radiusKm,
    urgentEngagementRadiusKm: Math.min(radiusKm, MAX_URGENT_ENGAGEMENT_RADIUS_KM),
    remoteAvailable: false,
    city: "Latina",
  };
}

async function inListaA(citta: string, pro: ReturnType<typeof proDiLatina>): Promise<boolean> {
  const prisma = { professionalProfile: { findMany: vi.fn().mockResolvedValue([pro]) } };
  const service = new ProfessionalsService(prisma as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never);
  const scope = await (
    service as unknown as { searchScope: (p: { city: string }) => Promise<{ distanceById: Map<string, number>; outsideArea: boolean }> }
  ).searchScope({ city: citta });
  return !scope.outsideArea && scope.distanceById.has(pro.id);
}

async function riceveDa(citta: string, pro: ReturnType<typeof proDiLatina>, urgent = false): Promise<boolean> {
  const prisma = { professionalProfile: { findMany: vi.fn().mockResolvedValue([pro]) } };
  const service = new GuidedRequestsService(prisma as never, {} as never, {} as never, {} as never, {} as never);
  const matches = await (
    service as unknown as { matchProfilesForFanOut: (categoryId: string, city: string, urgent: boolean) => Promise<{ profile: { id: string } }[]> }
  ).matchProfilesForFanOut("cat", citta, urgent);
  return matches.some((match) => match.profile.id === pro.id);
}

describe("zona di lavoro: i km scelti valgono davvero", () => {
  for (const [raggio, attesi] of Object.entries(ATTESI)) {
    it(`${raggio} km da Latina: ${attesi.join(", ")}`, async () => {
      const pro = proDiLatina(Number(raggio));
      for (const { comune } of COMUNI_DA_LATINA) {
        const dentro = attesi.includes(comune);
        // Ricerca per città e smistamento della richiesta danno la stessa risposta.
        expect({ comune, lista: await inListaA(comune, pro) }).toEqual({ comune, lista: dentro });
        expect({ comune, richiesta: await riceveDa(comune, pro) }).toEqual({ comune, richiesta: dentro });
      }
      // I comuni suggeriti nella ricerca ("dove lavora qualcuno").
      const coperti = new Set(
        coveredComuni(
          COMUNI_DA_LATINA.map(({ comune }) => findComuneByName(comune)!),
          [{ latitude: pro.latitude, longitude: pro.longitude, radiusKm: pro.engagementRadiusKm }],
        ).map((comune) => comune.name),
      );
      expect([...coperti].sort()).toEqual([...attesi].sort());
    });
  }

  it("le urgenti seguono il loro raggio, al massimo 25 km anche con 50 per le standard", async () => {
    const pro = proDiLatina(50);
    expect(await riceveDa("Aprilia", pro)).toBe(true);
    expect(await riceveDa("Aprilia", pro, true)).toBe(false);
    expect(await riceveDa("Sabaudia", pro, true)).toBe(true);
  });

  it("il salvataggio accetta da 1 a 50 km per le standard e da 1 a 25 per le urgenti", () => {
    expect(MAX_ENGAGEMENT_RADIUS_KM).toBe(50);
    expect(updateEngagementRadiusSchema.safeParse({ engagementRadiusKm: 50, urgentEngagementRadiusKm: 25 }).success).toBe(true);
    expect(updateEngagementRadiusSchema.safeParse({ engagementRadiusKm: 1, urgentEngagementRadiusKm: 1 }).success).toBe(true);
    expect(updateEngagementRadiusSchema.safeParse({ engagementRadiusKm: 51, urgentEngagementRadiusKm: 25 }).success).toBe(false);
    expect(updateEngagementRadiusSchema.safeParse({ engagementRadiusKm: 0, urgentEngagementRadiusKm: 25 }).success).toBe(false);
    expect(updateEngagementRadiusSchema.safeParse({ engagementRadiusKm: 35, urgentEngagementRadiusKm: 26 }).success).toBe(false);
  });

  it("si salvano proprio i km scelti", async () => {
    const update = vi.fn().mockResolvedValue({ engagementRadiusKm: 47, urgentEngagementRadiusKm: 12 });
    const prisma = { professionalProfile: { findUnique: vi.fn().mockResolvedValue({ id: "p1" }), findFirst: vi.fn().mockResolvedValue({ id: "p1" }), update } };
    const service = new ProfessionalsService(prisma as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never);
    (service as unknown as { requireMyProfileId: () => Promise<string> }).requireMyProfileId = async () => "p1";
    await service.updateEngagementRadius("u1", { engagementRadiusKm: 47, urgentEngagementRadiusKm: 12 });
    expect(update.mock.calls[0]?.[0]?.data).toMatchObject({ engagementRadiusKm: 47, urgentEngagementRadiusKm: 12 });
  });
});

describe("zona di lavoro di partenza", () => {
  it("35 km per le standard e 25 per le urgenti, uguale nello schema del database", () => {
    expect(DEFAULT_ENGAGEMENT_RADIUS_KM).toBe(35);
    expect(DEFAULT_URGENT_ENGAGEMENT_RADIUS_KM).toBe(25);
    const schema = readFileSync(resolve(__dirname, "../../../../packages/database/prisma/schema.prisma"), "utf8");
    expect(schema).toMatch(new RegExp(`\\bengagementRadiusKm\\s+Float\\s+@default\\(${DEFAULT_ENGAGEMENT_RADIUS_KM}\\)`));
    expect(schema).toMatch(new RegExp(`\\burgentEngagementRadiusKm\\s+Float\\s+@default\\(${DEFAULT_URGENT_ENGAGEMENT_RADIUS_KM}\\)`));
  });
});
