import { Inject, Injectable, Logger } from "@nestjs/common";
import type { PrismaClient } from "@professionisti/database";
import { publicCoordinate } from "@professionisti/shared";
import { DailyBudget } from "../common/daily-budget";
import { opsAlert } from "../common/ops-alert";
import { ScheduledJob } from "../common/scheduled-job";
import { PRISMA } from "../prisma/prisma.module";
import { normalizePlaceName } from "./geocoding.service";

/** Tetto giornaliero delle domande a Google per i quartieri dei profili. */
const CITY_AREA_DAILY_LIMIT = 300;

/** Profili senza quartiere richiesti a ogni giro (i profili salvati si chiedono subito). */
const BACKFILL_BATCH = 20;

/** Dal più preciso al più largo. "locality" dentro un comune è una frazione (Borgo Sabotino, Lido di Ostia). */
const AREA_TYPES = ["neighborhood", "sublocality_level_2", "sublocality_level_1", "sublocality", "locality"];

/** Nomi amministrativi che non dicono niente a chi legge: "Municipio X", "Zona 3", "Quartiere 12". */
const ADMIN_NAME = /^(municipio|municipalità|circoscrizione|quartiere|zona|settore|rione)\s+[\divxlc]+$/iu;

/** Prefisso amministrativo davanti al nome vero: "Quartiere XXXIII Lido di Ostia Ponente". */
const ADMIN_PREFIX = /^(?:municipio|municipalità|circoscrizione|quartiere|zona|settore|rione)\s+(\S+)\s+(?=\S)/iu;

/**
 * Toglie il prefisso amministrativo ("Quartiere XXXIII ", "Zona 3 ") e lascia il
 * nome che la gente usa: "Lido di Ostia Ponente". Il numero va scritto in cifre o
 * in numeri romani MAIUSCOLI, così "Quartiere Il Borgo" resta com'è.
 * Si usa al salvataggio e anche quando si mostrano i nomi già salvati.
 */
export function cleanCityAreaName(name: string): string {
  const trimmed = name.trim();
  const match = ADMIN_PREFIX.exec(trimmed);
  if (!match || !/^(?:[IVXLC]+|\d+)$/u.test(match[1] ?? "")) return trimmed;
  return trimmed.slice(match[0].length).trim();
}

type GoogleReverseResponse = {
  status: string;
  error_message?: string;
  results: { types?: string[]; address_components?: { long_name: string; types: string[] }[] }[];
};

/**
 * Il quartiere o la frazione da scrivere sulla scheda, dal risultato di Google.
 * Solo se il risultato è nel comune del profilo (vicino al confine la posizione
 * arrotondata può cadere nel comune accanto) e se il nome non è il comune
 * stesso né un nome amministrativo. `null` = niente da scrivere.
 */
export function pickCityArea(results: GoogleReverseResponse["results"], city: string): string | null {
  const cityKey = normalizePlaceName(city);
  for (const result of results) {
    const components = result.address_components ?? [];
    const comune = components.find((c) => c.types.includes("administrative_area_level_3"))?.long_name;
    if (!comune || normalizePlaceName(comune) !== cityKey) continue;
    for (const type of AREA_TYPES) {
      const raw = components.find((c) => c.types.includes(type))?.long_name;
      const name = raw ? cleanCityAreaName(raw) : undefined;
      if (!name || name.length > 40 || ADMIN_NAME.test(name) || /\d/.test(name)) continue;
      if (normalizePlaceName(name) === cityKey) continue;
      return name;
    }
  }
  return null;
}

/** La posizione pubblica arrotondata (~1 km) per cui si chiede il quartiere: mai quella esatta. */
export function cityAreaPositionKey(profile: { latitude: number; longitude: number }): string {
  return `${publicCoordinate(profile.latitude).toFixed(2)},${publicCoordinate(profile.longitude).toFixed(2)}`;
}

/**
 * Quartiere o frazione sulle schede dei risultati
 * (docs/changelog/2026-12-20-quartiere-sulle-schede.md): "Lido di Ostia
 * (Roma) · a 24 km dal centro" invece di "Roma · a 24 km dal centro di Roma".
 * Si chiede a Google (Geocoding inverso) dalla posizione pubblica arrotondata a
 * ~1 km, la stessa che la mappa mostra già a tutti, così il quartiere non dice
 * nulla di più preciso. Si chiede al salvataggio del profilo, se la posizione è
 * cambiata, e per i profili che non ce l'hanno con un giro ogni ora. Mai un
 * errore per il professionista: senza Google la scheda resta come prima.
 */
@Injectable()
export class CityAreaService {
  private readonly logger = new Logger(CityAreaService.name);
  private readonly budget = new DailyBudget(CITY_AREA_DAILY_LIMIT, () => {
    const message = "Tetto giornaliero dei quartieri dei profili raggiunto: fino a mezzanotte le schede nuove restano senza quartiere.";
    this.logger.error(message);
    opsAlert("city-area-budget", message);
  }, undefined, "google-quartieri-profili");

  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  /** Chiede il quartiere se la posizione pubblica è cambiata. Non lancia mai errori. */
  async refresh(profile: { id: string; city: string; latitude: number; longitude: number; cityAreaPosition?: string | null }): Promise<void> {
    if (profile.latitude === 0 && profile.longitude === 0) return;
    const position = cityAreaPositionKey(profile);
    if (profile.cityAreaPosition === position) return;
    try {
      const area = await this.lookup(position, profile.city);
      if (area === undefined) return;
      await this.prisma.professionalProfile.update({ where: { id: profile.id }, data: { cityArea: area, cityAreaPosition: position } });
    } catch (error) {
      this.logger.warn(`Quartiere del profilo non salvato: ${error instanceof Error ? error.message : error}`);
    }
  }

  /** Ogni ora: i profili che non hanno ancora chiesto il quartiere (quelli di prima di questa modifica). */
  @ScheduledJob("17 * * * *", { timeZone: "Europe/Rome" })
  async backfill(): Promise<number> {
    if (!process.env.GOOGLE_MAPS_API_KEY) return 0;
    const profiles = await this.prisma.professionalProfile.findMany({
      where: { cityAreaPosition: null, NOT: { latitude: 0, longitude: 0 } },
      select: { id: true, city: true, latitude: true, longitude: true, cityAreaPosition: true },
      take: BACKFILL_BATCH,
    });
    for (const profile of profiles) await this.refresh(profile);
    return profiles.length;
  }

  /** Il quartiere (`null` se non c'è), `undefined` se Google non ha risposto: si riprova dopo. */
  private async lookup(position: string, city: string): Promise<string | null | undefined> {
    const apiKey = process.env.GOOGLE_MAPS_API_KEY;
    if (!apiKey || !(await this.budget.take())) return undefined;
    const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
    url.searchParams.set("latlng", position);
    url.searchParams.set("result_type", AREA_TYPES.join("|"));
    url.searchParams.set("language", "it");
    url.searchParams.set("key", apiKey);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) return undefined;
      const data = (await response.json()) as GoogleReverseResponse;
      if (data.status === "ZERO_RESULTS") return null;
      if (data.status !== "OK") {
        this.logger.error(`Quartiere da Google rifiutato (${data.status}): ${data.error_message ?? "nessun dettaglio"}`);
        return undefined;
      }
      return pickCityArea(data.results, city);
    } catch (error) {
      this.logger.warn(`Quartiere da Google non arrivato: ${error instanceof Error ? error.message : error}`);
      return undefined;
    } finally {
      clearTimeout(timeout);
    }
  }
}
