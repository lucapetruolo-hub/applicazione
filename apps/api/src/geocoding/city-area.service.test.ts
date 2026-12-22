import { afterEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@professionisti/database";
import { CityAreaService, cityAreaPositionKey, cleanCityAreaName, pickCityArea } from "./city-area.service";

// docs/changelog/2026-12-20-quartiere-sulle-schede.md
const comp = (long_name: string, ...types: string[]) => ({ long_name, types });

describe("pickCityArea", () => {
  it("prende il quartiere nel comune del profilo", () => {
    const results = [{ address_components: [comp("Trastevere", "neighborhood", "political"), comp("Roma", "locality"), comp("Roma", "administrative_area_level_3")] }];
    expect(pickCityArea(results, "Roma")).toBe("Trastevere");
  });
  it("prende la frazione e salta i nomi amministrativi", () => {
    const results = [
      { address_components: [comp("Municipio X", "sublocality_level_1"), comp("Lido di Ostia", "locality"), comp("Roma", "administrative_area_level_3")] },
    ];
    expect(pickCityArea(results, "Roma")).toBe("Lido di Ostia");
  });
  it("niente se il risultato è nel comune accanto o è il comune stesso", () => {
    expect(pickCityArea([{ address_components: [comp("Fregene", "locality"), comp("Fiumicino", "administrative_area_level_3")] }], "Roma")).toBeNull();
    expect(pickCityArea([{ address_components: [comp("Roma", "locality"), comp("Roma", "administrative_area_level_3")] }], "Roma")).toBeNull();
    expect(pickCityArea([{ address_components: [comp("Zona 3", "sublocality_level_1"), comp("Milano", "administrative_area_level_3")] }], "Milano")).toBeNull();
  });
});

describe("cleanCityAreaName", () => {
  // Risposta vera di Google per Ostia (prova di Luca del 22/12/2026)
  it("toglie il prefisso amministrativo con il numero", () => {
    expect(cleanCityAreaName("Quartiere XXXIII Lido di Ostia Ponente")).toBe("Lido di Ostia Ponente");
    expect(cleanCityAreaName("Zona 3 Lorenteggio")).toBe("Lorenteggio");
  });
  it("lascia i nomi veri anche se iniziano con Quartiere o Rione", () => {
    expect(cleanCityAreaName("Quartiere Il Borgo")).toBe("Quartiere Il Borgo");
    expect(cleanCityAreaName("Rione Monti")).toBe("Rione Monti");
    expect(cleanCityAreaName("Trastevere")).toBe("Trastevere");
  });
  it("pickCityArea usa il nome pulito", () => {
    const results = [{ address_components: [comp("Quartiere XXXIII Lido di Ostia Ponente", "neighborhood"), comp("Roma", "administrative_area_level_3")] }];
    expect(pickCityArea(results, "Roma")).toBe("Lido di Ostia Ponente");
  });
});

describe("CityAreaService.refresh", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.GOOGLE_MAPS_API_KEY;
  });

  function service() {
    const update = vi.fn(async () => ({}));
    const prisma = { professionalProfile: { update } } as unknown as PrismaClient;
    return { svc: new CityAreaService(prisma), update };
  }

  it("chiede a Google solo la posizione arrotondata a ~1 km e salva il quartiere", async () => {
    process.env.GOOGLE_MAPS_API_KEY = "prova";
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ status: "OK", results: [{ address_components: [comp("Lido di Ostia", "locality"), comp("Roma", "administrative_area_level_3")] }] }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const { svc, update } = service();
    await svc.refresh({ id: "p1", city: "Roma", latitude: 41.732874, longitude: 12.278431 });
    const url = new URL(String((fetchMock.mock.calls[0] as unknown[])[0]));
    expect(url.searchParams.get("latlng")).toBe("41.73,12.28");
    expect(update).toHaveBeenCalledWith({ where: { id: "p1" }, data: { cityArea: "Lido di Ostia", cityAreaPosition: "41.73,12.28" } });
  });

  it("non richiede se la posizione pubblica non è cambiata, e senza risposta di Google non salva", async () => {
    process.env.GOOGLE_MAPS_API_KEY = "prova";
    const fetchMock = vi.fn(async () => ({ ok: false, json: async () => ({}) }));
    vi.stubGlobal("fetch", fetchMock);
    const { svc, update } = service();
    await svc.refresh({ id: "p1", city: "Roma", latitude: 41.7321, longitude: 12.2789, cityAreaPosition: cityAreaPositionKey({ latitude: 41.7321, longitude: 12.2789 }) });
    expect(fetchMock).not.toHaveBeenCalled();
    await svc.refresh({ id: "p1", city: "Roma", latitude: 41.9, longitude: 12.5 });
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(update).not.toHaveBeenCalled();
  });
});
