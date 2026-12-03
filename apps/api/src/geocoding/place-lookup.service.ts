import { Inject, Injectable, Logger } from "@nestjs/common";
import type { PrismaClient } from "@professionisti/database";
import { FRAZIONI, findComuneByName, type Comune } from "@professionisti/shared";
import { DailyBudget } from "../common/daily-budget";
import { opsAlert } from "../common/ops-alert";
import { PRISMA } from "../prisma/prisma.module";
import { normalizePlaceName } from "./geocoding.service";

/** Solo testi dall'aspetto di un nome di luogo: finiscono nella domanda a Google. */
const PLACE_TEXT = /^[\p{L}' .-]{2,40}$/u;

/** Tetto giornaliero dei nomi nuovi chiesti a Google (rotta aperta a tutti, §293). */
const PLACE_DAILY_LIMIT = 300;

/** Un nome non trovato si richiede dopo 30 giorni (Google può averlo imparato). */
const MISS_RETRY_DAYS = 30;

/** Risultati che sono una regione, una provincia o l'Italia intera, non un luogo dove abitare. */
const TOO_WIDE = ["country", "administrative_area_level_1", "administrative_area_level_2"];

type GoogleGeocodeResponse = {
  status: string;
  results: {
    types?: string[];
    partial_match?: boolean;
    address_components?: { long_name: string; short_name: string; types: string[] }[];
  }[];
};

/**
 * Quartieri e frazioni scritti nel campo città (docs/changelog/2026-12-02-nomi-dei-comuni.md):
 * "Ostia" → Roma, "Mestre" → Venezia. Prima il nostro elenco dei comuni e
 * delle frazioni, poi Google dal nostro server, con il risultato salvato
 * (ogni nome si chiede una volta sola) e un tetto giornaliero. Si cerca nel
 * comune trovato, misurando dal suo centro come per le richieste: lista e
 * smistamento restano uguali.
 */
@Injectable()
export class PlaceLookupService {
  private readonly logger = new Logger(PlaceLookupService.name);
  private readonly budget = new DailyBudget(PLACE_DAILY_LIMIT, () => {
    const message = "Tetto giornaliero dei quartieri cercati raggiunto: fino a mezzanotte un quartiere nuovo non si riconosce.";
    this.logger.error(message);
    opsAlert("place-lookup-budget", message);
  }, undefined, "google-quartieri-cercati");

  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  /** Il comune del luogo scritto, o `null` se non si sa. Non lancia mai errori. */
  async comuneFor(text: string): Promise<Comune | null> {
    const trimmed = text.trim().replace(/\s+/g, " ");
    if (!PLACE_TEXT.test(trimmed)) return null;
    const known = findComuneByName(trimmed);
    if (known) return known;
    const key = normalizePlaceName(trimmed);
    const frazione = FRAZIONI.find((item) => normalizePlaceName(item.name) === key);
    if (frazione) return findComuneByName(frazione.city) ?? null;
    try {
      const saved = await this.prisma.placeLookup.findUnique({ where: { key } });
      const fresh = saved && (saved.comune || Date.now() - saved.createdAt.getTime() < MISS_RETRY_DAYS * 86_400_000);
      if (saved && fresh) return saved.comune ? (findComuneByName(saved.comune) ?? null) : null;
      const apiKey = process.env.GOOGLE_MAPS_API_KEY?.trim();
      if (!apiKey || !(await this.budget.take())) return null;
      const found = await this.askGoogle(trimmed, apiKey);
      if (found === undefined) return null;
      await this.prisma.placeLookup.upsert({
        where: { key },
        create: { key, comune: found?.name ?? null },
        update: { comune: found?.name ?? null, createdAt: new Date() },
      });
      return found;
    } catch (error) {
      this.logger.warn(`Quartiere non riconosciuto per un errore: ${error instanceof Error ? error.message : error}`);
      return null;
    }
  }

  /** `null` = Google dice che non c'è; `undefined` = Google non ha risposto (non si salva). */
  private async askGoogle(text: string, apiKey: string): Promise<Comune | null | undefined> {
    const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
    url.searchParams.set("address", text);
    url.searchParams.set("components", "country:IT");
    url.searchParams.set("language", "it");
    url.searchParams.set("key", apiKey);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) return undefined;
      const data = (await response.json()) as GoogleGeocodeResponse;
      if (data.status === "ZERO_RESULTS") return null;
      if (data.status !== "OK") {
        this.logger.error(`Quartiere cercato: Google ha risposto ${data.status}`);
        return undefined;
      }
      const result = data.results[0];
      // Un risultato "simile" (partial_match) è spesso un altro posto: meglio nessuno.
      if (!result || result.partial_match || result.types?.some((type) => TOO_WIDE.includes(type))) return null;
      const component = (type: string, short = false) => {
        const item = result.address_components?.find((c) => c.types.includes(type));
        return short ? item?.short_name : item?.long_name;
      };
      const name = component("administrative_area_level_3") ?? component("locality");
      const province = component("administrative_area_level_2", true)?.toUpperCase();
      if (!name) return null;
      // Con la sigla prima: due comuni con lo stesso nome (Castro BG e LE).
      // Poi il nome da solo: in Sardegna le sigle del nostro elenco sono
      // quelle vecchie (OT, CI…) e Google dà quelle nuove.
      return (province ? findComuneByName(`${name} (${province})`) : undefined) ?? findComuneByName(name) ?? null;
    } catch (error) {
      this.logger.warn(`Quartiere cercato: Google non raggiungibile (${error instanceof Error ? error.message : error})`);
      return undefined;
    } finally {
      clearTimeout(timeout);
    }
  }
}
