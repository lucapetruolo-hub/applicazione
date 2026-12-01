import { afterEach, describe, expect, it, vi } from "vitest";
import { AddressSuggestionsService, anyMatchesWords, comuneNamedIn, placeFromGoogle, rankSuggestions } from "./address-suggestions.service";

describe("suggerimenti di indirizzo dal server (§264)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.GOOGLE_MAPS_API_KEY;
  });

  it("ricava via, civico, CAP, comune e provincia", () => {
    const place = placeFromGoogle({
      formattedAddress: "Via Appia Nuova, 120, 00183 Roma RM, Italia",
      location: { latitude: 41.88, longitude: 12.51 },
      addressComponents: [
        { longText: "120", shortText: "120", types: ["street_number"] },
        { longText: "Via Appia Nuova", shortText: "Via Appia Nuova", types: ["route"] },
        { longText: "Roma", shortText: "Roma", types: ["locality", "political"] },
        { longText: "Roma", shortText: "Roma", types: ["administrative_area_level_3", "political"] },
        { longText: "Città Metropolitana di Roma Capitale", shortText: "RM", types: ["administrative_area_level_2", "political"] },
        { longText: "00183", shortText: "00183", types: ["postal_code"] },
      ],
    });
    expect(place).toEqual({
      address: "Via Appia Nuova, 120, 00183 Roma RM",
      latitude: 41.88,
      longitude: 12.51,
      comune: "Roma",
      locality: "Roma",
      street: "Via Appia Nuova",
      houseNumber: "120",
      postalCode: "00183",
      province: "RM",
    });
  });

  it("chiede a Google solo indirizzi in Italia e restituisce testo principale e secondario", async () => {
    process.env.GOOGLE_MAPS_API_KEY = "k";
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        suggestions: [{ placePrediction: { placeId: "abc", structuredFormat: { mainText: { text: "Via Roma, 5" }, secondaryText: { text: "Bari BA" } } } }],
      }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const result = await new AddressSuggestionsService().suggest({ q: "via roma 5", session: "sess-12345" });
    expect(result).toEqual([{ id: "abc", main: "Via Roma, 5", secondary: "Bari BA" }]);
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body as string);
    expect(body.includedRegionCodes).toEqual(["it"]);
    expect(body.sessionToken).toBe("sess-12345");
  });

  it("riconosce il comune scritto dopo il civico o la virgola, mai da solo (collaudo 0-09)", () => {
    expect(comuneNamedIn("Via Roma 10 Latina")?.name).toBe("Latina");
    expect(comuneNamedIn("Via Roma, Latina LT")?.name).toBe("Latina");
    expect(comuneNamedIn("Via Emanuele Filiberto 10 Latina")?.name).toBe("Latina");
    expect(comuneNamedIn("Via Roma")).toBeNull();
    expect(comuneNamedIn("Via Isonzo 30")).toBeNull();
  });

  it("riconosce il comune in qualunque ordine, mai dentro il nome della via (2026-12-01)", () => {
    expect(comuneNamedIn("marcianise via giulio foglia")?.name).toBe("Marcianise");
    expect(comuneNamedIn("Marcianise, via Giulio Foglia 10")?.name).toBe("Marcianise");
    expect(comuneNamedIn("via giulio foglia marcianise")?.name).toBe("Marcianise");
    expect(comuneNamedIn("viale piave reggio nell'emilia")?.name).toBe("Reggio nell'Emilia");
    expect(comuneNamedIn("Via Vittorio Veneto")).toBeNull();
    expect(comuneNamedIn("Via Leonardo da Vinci")).toBeNull();
    expect(comuneNamedIn("Via Monte Bianco")).toBeNull();
    expect(comuneNamedIn("Corso Roma")).toBeNull();
    expect(comuneNamedIn("via giulio foglia")).toBeNull();
  });

  it("riconosce i suggerimenti con tutte le parole scritte", () => {
    expect(anyMatchesWords([{ main: "Via Giulio Krall" }, { main: "Via Giulia" }], ["giulio", "foglia"])).toBe(false);
    expect(anyMatchesWords([{ main: "Via Giulio Foglia, 10" }], ["giulio", "fogl"])).toBe(true);
    expect(anyMatchesWords([{ main: "Via Roma" }], [])).toBe(true);
  });

  it("con la città del modulo a Roma e una via di Marcianise cerca anche fuori zona e la mette prima", async () => {
    process.env.GOOGLE_MAPS_API_KEY = "k";
    const pred = (id: string, main: string, secondary: string, distanceMeters: number) => ({ placePrediction: { placeId: id, distanceMeters, structuredFormat: { mainText: { text: main }, secondaryText: { text: secondary } } } });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ suggestions: [pred("r1", "Via Giulio Krall", "Roma, RM, Italia", 3000), pred("r2", "Via Giulia", "Roma, RM, Italia", 1000)] }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ suggestions: [pred("m1", "Via Giulio Foglia", "Marcianise, CE, Italia", 180000)] }) });
    vi.stubGlobal("fetch", fetchMock);
    const result = await new AddressSuggestionsService().suggest({ q: "via giulio foglia", session: "sess-12345", latitude: 41.89, longitude: 12.49 });
    expect(result[0]!.id).toBe("m1");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("il comune scritto prima della via vale più della città del modulo", async () => {
    process.env.GOOGLE_MAPS_API_KEY = "k";
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ suggestions: [{ placePrediction: { placeId: "m1", distanceMeters: 300, structuredFormat: { mainText: { text: "Via Giulio Foglia" }, secondaryText: { text: "Marcianise, CE, Italia" } } } }, { placePrediction: { placeId: "m2", distanceMeters: 900, structuredFormat: { mainText: { text: "Via Giulio Foglia, 10" }, secondaryText: { text: "Marcianise, CE, Italia" } } } }] }),
    });
    vi.stubGlobal("fetch", fetchMock);
    await new AddressSuggestionsService().suggest({ q: "marcianise via giulio foglia", session: "sess-12345", latitude: 41.89, longitude: 12.49 });
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body as string);
    expect(body.locationRestriction.circle.center.latitude).toBeCloseTo(41.03, 1);
    expect(body.locationRestriction.circle.radius).toBe(15000);
  });

  it("mette prima le vie del comune scritto, poi le più vicine (collaudo 0-09, C-20)", () => {
    const items = [
      { id: "1", secondary: "Cisterna di Latina LT, Italia", distance: 15000 },
      { id: "2", secondary: "Roccasecca dei Volsci LT, Italia", distance: 30000 },
      { id: "3", secondary: "04100 Latina LT, Italia", distance: 800 },
    ];
    expect(rankSuggestions(items, "Latina").map((i) => i.id)).toEqual(["3", "1", "2"]);
    expect(rankSuggestions([{ id: "a", secondary: "Nettuno RM", distance: 25000 }, { id: "b", secondary: "Latina LT", distance: 1000 }], null).map((i) => i.id)).toEqual(["b", "a"]);
  });

  it("con una zona cerca solo lì e, se non trova quasi nulla, in tutta Italia", async () => {
    process.env.GOOGLE_MAPS_API_KEY = "k";
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ suggestions: [] }) })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ suggestions: [{ placePrediction: { placeId: "x", distanceMeters: 50000, structuredFormat: { mainText: { text: "Via Isonzo" }, secondaryText: { text: "Roma RM" } } } }] }),
      });
    vi.stubGlobal("fetch", fetchMock);
    const result = await new AddressSuggestionsService().suggest({ q: "via isonzo 30", session: "sess-12345", latitude: 41.47, longitude: 12.9 });
    expect(result).toEqual([{ id: "x", main: "Via Isonzo", secondary: "Roma RM" }]);
    const first = JSON.parse(fetchMock.mock.calls[0]![1].body as string);
    const second = JSON.parse(fetchMock.mock.calls[1]![1].body as string);
    expect(first.locationRestriction.circle.radius).toBe(30000);
    expect(first.origin).toEqual({ latitude: 41.47, longitude: 12.9 });
    expect(second.locationBias).toBeDefined();
    expect(second.locationRestriction).toBeUndefined();
  });

  it("senza chiave o con testo troppo corto non chiama Google", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const service = new AddressSuggestionsService();
    await expect(service.suggest({ q: "vi", session: "sess-12345" })).resolves.toEqual([]);
    await expect(service.suggest({ q: "via roma", session: "sess-12345" })).rejects.toThrow("non disponibili");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("dice se i suggerimenti funzionano senza chiamare Google (§324)", async () => {
    const service = new AddressSuggestionsService();
    expect(await service.available()).toBe(false);
    process.env.GOOGLE_MAPS_API_KEY = "k";
    expect(await service.available()).toBe(true);
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 403, text: async () => "API key not valid" });
    vi.stubGlobal("fetch", fetchMock);
    await expect(service.suggest({ q: "via roma", session: "sess-12345" })).rejects.toThrow("non disponibili");
    expect(await service.available()).toBe(false);
    expect(await service.available(Date.now() + 6 * 60_000)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  describe("CAP di via e civico (§357)", () => {
    const reply = (place: object) => ({ ok: true, json: async () => ({ places: [place] }) });
    const comp = (text: string, types: string[]) => ({ longText: text, shortText: text, types });

    it("trova il CAP con il testo nel corpo della richiesta, non nell'indirizzo", async () => {
      process.env.GOOGLE_MAPS_API_KEY = "k";
      const fetchMock = vi.fn().mockResolvedValue(reply({ types: ["street_address"], addressComponents: [comp("Roma", ["administrative_area_level_3"]), comp("00187", ["postal_code"])] }));
      vi.stubGlobal("fetch", fetchMock);
      expect(await new AddressSuggestionsService().postalCodeFor({ street: "Via Cesare Battisti", houseNumber: "12", city: "Roma" })).toBe("00187");
      expect(String(fetchMock.mock.calls[0]![0])).toBe("https://places.googleapis.com/v1/places:searchText");
      expect(JSON.parse(String(fetchMock.mock.calls[0]![1].body)).textQuery).toBe("Via Cesare Battisti 12, Roma");
    });

    it("nessun CAP per un altro comune, senza chiave o se Google non risponde", async () => {
      process.env.GOOGLE_MAPS_API_KEY = "k";
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply({ types: ["street_address"], addressComponents: [comp("Fonte Nuova", ["administrative_area_level_3"]), comp("00013", ["postal_code"])] })));
      const service = new AddressSuggestionsService();
      expect(await service.postalCodeFor({ street: "Via Roma", houseNumber: "1", city: "Roma" })).toBeNull();
      vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("rete")));
      expect(await service.postalCodeFor({ street: "Via Roma", houseNumber: "1", city: "Roma" })).toBeNull();
      delete process.env.GOOGLE_MAPS_API_KEY;
      expect(await service.postalCodeFor({ street: "Via Roma", houseNumber: "1", city: "Roma" })).toBeNull();
    });
  });
});
