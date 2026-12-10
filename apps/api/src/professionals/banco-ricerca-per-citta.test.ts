import { describe, expect, it, vi } from "vitest";
import { findComuneByName } from "@professionisti/shared";
import { ProfessionalsService } from "./professionals.service";
import { GuidedRequestsService } from "../guided-requests/guided-requests.service";
import { parseReachPoint } from "../guided-requests/guided-requests.controller";

/**
 * Banco di prova della ricerca per città
 * (docs/changelog/2026-12-02-zona-di-lavoro-nella-ricerca.md): una mappa finta
 * di professionisti con zone di lavoro diverse e, per ogni città cercata, chi
 * deve comparire "a" quella città. La stessa risposta deve venire dalla lista
 * dei risultati e dallo smistamento delle richieste: prima la lista guardava
 * 25 km fissi e cercando a Roma si vedevano professionisti a cui la richiesta
 * non arrivava.
 */
type FakePro = { id: string; comune: string; radiusKm: number; urgentRadiusKm?: number; remote?: boolean };

const MAPPA: FakePro[] = [
  { id: "latina-35", comune: "Latina", radiusKm: 35 },
  { id: "latina-10", comune: "Latina", radiusKm: 10 },
  { id: "latina-25", comune: "Latina", radiusKm: 25 },
  { id: "velletri-35", comune: "Velletri", radiusKm: 35 },
  { id: "roma-5", comune: "Roma", radiusKm: 5 },
  { id: "roma-25", comune: "Roma", radiusKm: 25, urgentRadiusKm: 10 },
  { id: "fiumicino-15", comune: "Fiumicino", radiusKm: 15 },
  { id: "milano-25", comune: "Milano", radiusKm: 25 },
  { id: "monza-1", comune: "Monza", radiusKm: 1 },
  { id: "bari-30", comune: "Bari", radiusKm: 30 },
  { id: "senza-posizione", comune: "", radiusKm: 35 },
];

/** Città cercata → chi ci lavora (in qualunque ordine). Distanze tra i centri dei comuni. */
const CASI: { citta: string; lavoranoQui: string[]; nota: string }[] = [
  { citta: "Roma", lavoranoQui: ["velletri-35", "roma-5", "roma-25"], nota: "Velletri a circa 32 km entra col suo raggio di 35; Latina (circa 58 km) e Fiumicino (raggio 15, oltre 15 km) no" },
  { citta: "Latina", lavoranoQui: ["latina-35", "latina-10", "latina-25", "velletri-35"], nota: "Velletri-Latina circa 28 km" },
  { citta: "Aprilia", lavoranoQui: ["latina-35", "velletri-35"], nota: "Latina-Aprilia circa 25 km: il raggio 10 non arriva; Roma-Aprilia circa 38 km, oltre i 25 di roma-25" },
  { citta: "Fiumicino", lavoranoQui: ["roma-25", "fiumicino-15"], nota: "Roma-Fiumicino circa 23 km" },
  { citta: "Sabaudia", lavoranoQui: ["latina-35", "latina-25"], nota: "Latina-Sabaudia circa 20 km" },
  { citta: "Milano", lavoranoQui: ["milano-25"], nota: "Monza ha 1 km di raggio" },
  { citta: "Monza", lavoranoQui: ["milano-25", "monza-1"], nota: "Milano-Monza circa 15 km" },
  { citta: "Bari", lavoranoQui: ["bari-30"], nota: "" },
  { citta: "Napoli", lavoranoQui: [], nota: "nessuno: la lista mostra il più vicino entro 100 km, la richiesta non parte" },
];

function profileOf(pro: FakePro) {
  const comune = pro.comune ? findComuneByName(pro.comune)! : { lat: 0, lon: 0 };
  return {
    id: pro.id,
    latitude: comune.lat,
    longitude: comune.lon,
    publicOffice: false,
    engagementRadiusKm: pro.radiusKm,
    urgentEngagementRadiusKm: pro.urgentRadiusKm ?? Math.min(pro.radiusKm, 25),
    remoteAvailable: Boolean(pro.remote),
    city: pro.comune,
  };
}

const profiles = MAPPA.map(profileOf);

async function listaA(citta: string): Promise<{ inZona: string[]; outsideArea: boolean; shown: string[] }> {
  const prisma = { professionalProfile: { findMany: vi.fn().mockResolvedValue(profiles) } };
  const service = new ProfessionalsService(prisma as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never);
  const scope = await (
    service as unknown as { searchScope: (p: { city: string }) => Promise<{ distanceById: Map<string, number>; outsideArea: boolean }> }
  ).searchScope({ city: citta });
  const shown = [...scope.distanceById.keys()];
  return { inZona: scope.outsideArea ? [] : shown, outsideArea: scope.outsideArea, shown };
}

type Point = { lat: number; lon: number };

async function richiestaA(citta: string, urgent = false, point?: Point): Promise<string[]> {
  const prisma = { professionalProfile: { findMany: vi.fn().mockResolvedValue(profiles) } };
  const service = new GuidedRequestsService(prisma as never, {} as never, {} as never, {} as never, {} as never);
  type Opts = { point?: { matchLatitude: number; matchLongitude: number } };
  const matches = await (
    service as unknown as { matchProfilesForFanOut: (categoryId: string, city: string, urgent: boolean, opts?: Opts) => Promise<{ profile: { id: string } }[]> }
  ).matchProfilesForFanOut("cat", citta, urgent, point ? { point: { matchLatitude: point.lat, matchLongitude: point.lon } } : {});
  return matches.map((match) => match.profile.id);
}

async function listaDa(citta: string, point: Point): Promise<string[]> {
  const prisma = { professionalProfile: { findMany: vi.fn().mockResolvedValue(profiles) } };
  const service = new ProfessionalsService(prisma as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never);
  const scope = await (
    service as unknown as { searchScope: (p: { city: string; point: Point }) => Promise<{ distanceById: Map<string, number>; outsideArea: boolean }> }
  ).searchScope({ city: citta, point });
  return scope.outsideArea ? [] : [...scope.distanceById.keys()];
}

describe("banco della ricerca per città: chi lavora qui", () => {
  for (const caso of CASI) {
    it(`${caso.citta}: ${caso.lavoranoQui.length ? caso.lavoranoQui.join(", ") : "nessuno"}`, async () => {
      const lista = await listaA(caso.citta);
      const richiesta = await richiestaA(caso.citta);
      // La lista mostra "in zona" esattamente chi riceve la richiesta.
      expect(lista.inZona.sort()).toEqual(richiesta.sort());
      expect(richiesta.sort()).toEqual([...caso.lavoranoQui].sort());
      // Senza nessuno in zona la lista lo dice (i più vicini, "fuori zona").
      expect(lista.outsideArea).toBe(caso.lavoranoQui.length === 0);
      // Mai chi non ha la posizione, mai Milano cercando a Roma.
      expect(lista.shown).not.toContain("senza-posizione");
      if (caso.citta === "Roma") expect(lista.shown).not.toContain("milano-25");
    });
  }

  it("a Napoli nessuno lavora: la lista mostra solo il più vicino entro 100 km, mai Milano o Roma", async () => {
    const lista = await listaA("Napoli");
    expect(lista.outsideArea).toBe(true);
    // Bari è a circa 220 km, Latina a circa 160: oltre i 100 km non si propone nessuno.
    expect(lista.shown).toEqual([]);
  });

  it("urgente: conta il raggio urgente, più stretto", async () => {
    // roma-25 ha 10 km di raggio urgente: Fiumicino (circa 23 km) per le urgenze no.
    expect((await richiestaA("Fiumicino", true)).sort()).toEqual(["fiumicino-15"]);
  });

  // docs/changelog/2026-12-09-ricerca-migliorie.md
  it("da Ostia (quartiere di Roma) si misura da Ostia: entra Fiumicino, esce chi lavora solo in centro", async () => {
    const ostia = { lat: 41.7317, lon: 12.2786 };
    const lista = await listaDa("Roma", ostia);
    const richiesta = await richiestaA("Roma", false, ostia);
    expect(lista.sort()).toEqual(richiesta.sort());
    expect(richiesta).toContain("fiumicino-15");
    expect(richiesta).not.toContain("roma-5");
    expect(richiesta).not.toContain("velletri-35");
  });

  it("\"Arriva a N\" conta dall'indirizzo scelto, come lo smistamento", async () => {
    const ostia = { lat: 41.7317, lon: 12.2786 };
    const prisma = {
      category: { findMany: vi.fn().mockResolvedValue([{ id: "cat" }]) },
      professionalProfile: { findMany: vi.fn().mockResolvedValue(profiles) },
    };
    const service = new GuidedRequestsService(prisma as never, {} as never, {} as never, {} as never, {} as never);
    const daOstia = await service.reach({ categorySlugs: ["idraulico"], city: "Roma", point: parseReachPoint("41.732", "12.279") });
    expect(daOstia.standard).toBe((await richiestaA("Roma", false, ostia)).length);
    const dalCentro = await service.reach({ categorySlugs: ["idraulico"], city: "Roma" });
    expect(dalCentro.standard).toBe((await richiestaA("Roma")).length);
    expect(daOstia.standard).not.toBe(dalCentro.standard);
  });

  it("i numeri fuori dall'Italia o non numeri non valgono come punto", () => {
    expect(parseReachPoint("41.732", "12.279")).toEqual({ matchLatitude: 41.732, matchLongitude: 12.279 });
    expect(parseReachPoint("51.5", "-0.1")).toBeNull();
    expect(parseReachPoint("abc", "12")).toBeNull();
    expect(parseReachPoint(undefined, "12")).toBeNull();
  });

  it("un punto assurdamente lontano dal comune non conta: si misura dal centro", async () => {
    const milano = findComuneByName("Milano")!;
    expect((await richiestaA("Roma", false, { lat: milano.lat, lon: milano.lon })).sort()).toEqual((await richiestaA("Roma")).sort());
  });
});
