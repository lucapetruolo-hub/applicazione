
/**
 * Strumenti della nuova agenda (docs/CHANGELOG.md §288): settimana tipo,
 * calendario collegato, meteo e giro del giorno.
 */

import type { AgendaWeekTemplate, WeekTemplateSlot } from "./agendaToolsSchemas";
import { isCareCategory } from "./careJobs";
/**
 * Settimana tipo con il suo stato (docs/CHANGELOG.md §323): `active` dopo il
 * primo "Salva la settimana", da lì vale per tutte le settimane;
 * `changedDays` = giorni aggiornati dall'ultimo salvataggio; `starter` finché
 * il nuovo professionista non ha confermato o cambiato gli orari di partenza
 * (docs/CHANGELOG.md §364).
 */
export type AgendaWeekTemplateState = {
  template: AgendaWeekTemplate;
  active: boolean;
  changedDays: number;
  starter: boolean;
  /** Il profilo offre anche la consulenza online: senza, la settimana non propone "Online" (§365). */
  online: boolean;
  /**
   * "I lavori di più giorni occupano i miei orari" (acceso di serie,
   * docs/changelog/2026-12-10-lavori-piu-giorni-agenda-occupata.md). Solo nella lettura.
   */
  multiDayBlocks?: boolean;
};

/** Clienti per fascia negli orari di partenza, a domicilio e online: 4 (decisione di Luca dell'11/11, prima 5 da §364; docs/changelog/2026-11-11-fasce-ampie.md). */
export const STARTER_SLOT_CAPACITY = 4;

/**
 * Orari di partenza di ogni nuovo profilo (richiesta dell'utente,
 * docs/CHANGELOG.md §364): dal lunedì al sabato 8–13 e 14–20, 4 clienti a
 * domicilio e 4 online per fascia (prima 5). Online solo per chi lavora anche online.
 */
export function starterWeekTemplate(online: boolean, homeMax: number = STARTER_SLOT_CAPACITY): AgendaWeekTemplate {
  const slot = (start: string, end: string) => ({
    start,
    end,
    allowsHome: true,
    allowsOnline: online,
    homeMax,
    onlineMax: online ? STARTER_SLOT_CAPACITY : null,
  });
  return { days: [0, 1, 2, 3, 4, 5, 6].map((day) => (day === 0 ? [] : [slot("08:00", "13:00"), slot("14:00", "20:00")])) };
}

/**
 * Orari di partenza di Babysitter e Dogsitter (proposta 9, Luca 17/12/2026,
 * docs/changelog/2026-12-17-babysitter-orari-esatti.md): tutti i giorni,
 * domenica compresa, con la sera fino a mezzanotte (19–23:59), perché le
 * famiglie li cercano soprattutto la sera e nel fine settimana.
 */
export function careStarterWeekTemplate(online: boolean, homeMax: number = STARTER_SLOT_CAPACITY): AgendaWeekTemplate {
  const slot = (start: string, end: string) => ({
    start,
    end,
    allowsHome: true,
    allowsOnline: online,
    homeMax,
    onlineMax: online ? STARTER_SLOT_CAPACITY : null,
  });
  return { days: [0, 1, 2, 3, 4, 5, 6].map(() => [slot("08:00", "13:00"), slot("14:00", "19:00"), slot("19:00", "23:59")]) };
}

/** Orari di partenza secondo i mestieri: con un mestiere di cura (Babysitter, Dogsitter) anche sera e domenica. */
export function starterWeekTemplateFor(online: boolean, categorySlugs: readonly string[]): AgendaWeekTemplate {
  const homeMax = starterHomeCapacity(categorySlugs);
  return categorySlugs.some((slug) => isCareCategory(slug)) ? careStarterWeekTemplate(online, homeMax) : starterWeekTemplate(online, homeMax);
}

/**
 * Mestieri in cui si segue un cliente alla volta, per ore (collaudo C-15):
 * negli orari di partenza 1 cliente a domicilio per fascia invece di 4.
 */
export const ONE_CLIENT_AT_A_TIME_CATEGORIES: readonly string[] = ["babysitter"];

/** Clienti a domicilio per fascia negli orari di partenza, secondo i mestieri del profilo. */
export function starterHomeCapacity(categorySlugs: readonly string[]): number {
  return categorySlugs.some((slug) => ONE_CLIENT_AT_A_TIME_CATEGORIES.includes(slug)) ? 1 : STARTER_SLOT_CAPACITY;
}

/** Settimana tipo proposta a chi non l'ha mai salvata: gli stessi orari di partenza dei nuovi profili. */
export const DEFAULT_WEEK_TEMPLATE: AgendaWeekTemplate = starterWeekTemplate(true);

/** Calendario collegato (Google, iPhone): `token` serve a comporre il link, `null` se spento. */
export type CalendarFeedStatus = { token: string | null };

/** Fenomeni che meritano un'icona sul giorno (decisione dell'utente: solo un'icona, niente testo). */
export type WeatherAlertKind = "rain" | "storm" | "snow" | "wind" | "fog";

export const WEATHER_ALERT_LABEL: Record<WeatherAlertKind, string> = {
  rain: "Pioggia",
  storm: "Temporale",
  snow: "Neve",
  wind: "Vento forte",
  fog: "Nebbia",
};

/** Tempo del giorno per l'icona in "Oggi" (docs/CHANGELOG.md §333): sempre un'icona, anche col sereno. */
export type WeatherCondition = "clear" | "partly" | "cloudy" | WeatherAlertKind;

export const WEATHER_CONDITION_LABEL: Record<WeatherCondition, string> = {
  clear: "Sereno",
  partly: "Poco nuvoloso",
  cloudy: "Nuvoloso",
  ...WEATHER_ALERT_LABEL,
};

/**
 * Icona meteo di un giorno nell'agenda: oggi, domani e dopodomani sempre (anche
 * col sereno), più avanti solo col maltempo (richiesta di Luca,
 * docs/changelog/2026-11-18-meteo-tre-giorni.md).
 */
export type WeatherDayAlert = {
  date: string;
  kind: WeatherCondition;
  /** Comune del meteo: del primo lavoro a domicilio del giorno, o della zona del profilo. */
  place?: string;
};

/** Giorni con l'icona meteo sempre, anche col bel tempo: oggi e i due successivi. */
export const WEATHER_ALWAYS_DAYS = 3;

export type DayForecast = { date: string; condition: WeatherCondition; tempMax: number | null; tempMin: number | null };

/**
 * Meteo di un giorno in "Oggi": del comune del primo lavoro a domicilio del
 * giorno, o della zona del profilo se non ce ne sono (`place` è quel comune).
 */
export type DayAhead = {
  date: string;
  /** `away`: il comune è diverso da quello del profilo (da computer si scrive accanto al tempo). */
  weather: (DayForecast & { place: string; away: boolean }) | null;
};

/** Una tappa del giro del giorno. */
export type DayRouteStop = {
  /** `booking-<id>` o `external-<id>`, per aprire l'appuntamento dal giro. */
  key: string;
  start: string;
  end: string | null;
  title: string;
  address: string | null;
  latitude: number;
  longitude: number;
  /** `true` se la posizione è solo il centro del comune (indirizzo non trovato). */
  approximate: boolean;
  /** "Arrivo verso le" scritto dal professionista ("HH:MM"), solo se vale per quel giorno. */
  arrivalTime?: string | null;
};

/** Tratto tra una tappa e la successiva. */
export type DayRouteLeg = {
  minutes: number;
  km: number;
  /** `true` se è una stima dalla distanza, non un percorso calcolato. */
  estimated: boolean;
  /** Minuti tra la fine della tappa prima (un'ora dopo l'inizio, se non ha un orario di fine) e l'inizio della successiva. */
  gapMinutes: number;
  /** Non c'è abbastanza tempo per arrivare. */
  tight: boolean;
};

/**
 * `skipped`: le tappe tolte dal giro dal professionista (caselle per fascia,
 * docs/changelog/2026-11-18-orari-oggi-e-giro.md), per rimetterle.
 */
export type DayRoute = { date: string; stops: DayRouteStop[]; legs: DayRouteLeg[]; skipped?: DayRouteStop[] };

/** Al massimo tante tappe tolte in una richiesta del giro. */
export const DAY_ROUTE_MAX_SKIPPED = 60;

/** Chiavi delle tappe tolte, lette dal parametro `skip` ("booking-<id>,external-<id>"): quelle non valide si ignorano. */
export function parseDayRouteSkip(value: string | null | undefined): Set<string> {
  if (!value) return new Set();
  const keys = value
    .split(",")
    .map((key) => key.trim())
    .filter((key) => /^(booking|external)-[A-Za-z0-9_-]{1,64}$/.test(key));
  return new Set(keys.slice(0, DAY_ROUTE_MAX_SKIPPED));
}

/** Link a Google Maps con tutte le tappe, nell'ordine (al massimo 9 intermedie, limite di Google). */
export function dayRouteMapsUrl(stops: Pick<DayRouteStop, "latitude" | "longitude" | "address">[]): string | null {
  if (stops.length === 0) return null;
  const place = (stop: Pick<DayRouteStop, "latitude" | "longitude" | "address">) => stop.address?.trim() || `${stop.latitude},${stop.longitude}`;
  const params = new URLSearchParams({ api: "1", destination: place(stops[stops.length - 1]!), travelmode: "driving" });
  const waypoints = stops.slice(0, -1).slice(0, 9).map(place);
  if (waypoints.length > 0) params.set("waypoints", waypoints.join("|"));
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

/** Link "Naviga" a un solo indirizzo. */
export function navigateUrl(destination: string): string {
  return `https://www.google.com/maps/dir/?${new URLSearchParams({ api: "1", destination, travelmode: "driving" }).toString()}`;
}

/**
 * Richieste in zona (docs/CHANGELOG.md §290-§291, scelta dell'utente): i
 * momenti della settimana in cui i clienti dei comuni nel raggio di lavoro
 * chiedono più spesso i lavori del professionista, da confrontare con la sua settimana tipo.
 * Solo conteggi: nessun dato del singolo cliente.
 */
export type DayPart = "morning" | "afternoon" | "evening";

export const DAY_PART_RANGE: Record<DayPart, { start: string; end: string; label: string }> = {
  morning: { start: "08:00", end: "13:00", label: "mattina" },
  afternoon: { start: "14:00", end: "18:00", label: "pomeriggio" },
  evening: { start: "18:00", end: "21:00", label: "sera" },
};

/** Sotto questo numero di richieste in 30 giorni i consigli sono "in arrivo". */
export const ZONE_DEMAND_MIN_REQUESTS = 10;

export type ZoneDemandTip = { weekday: number; part: DayPart; count: number };

export type ZoneDemand =
  | { status: "coming" }
  | {
      status: "ready";
      city: string;
      /** Raggio di lavoro del professionista: le richieste contate sono dei comuni entro questa distanza. */
      radiusKm: number | null;
      categoryLabel: string | null;
      total: number;
      tips: ZoneDemandTip[];
    };

/** Parte del giorno di un orario "HH:MM". */
export function dayPartOf(time: string): DayPart {
  const hour = Number(time.slice(0, 2));
  if (hour < 13) return "morning";
  if (hour < 18) return "afternoon";
  return "evening";
}

/** True se la settimana tipo ha già una fascia in quella parte del giorno. */
export function weekTemplateCovers(template: AgendaWeekTemplate, weekday: number, part: DayPart): boolean {
  const range = DAY_PART_RANGE[part];
  return (template.days[weekday] ?? []).some((slot) => slot.start < range.end && slot.end > range.start);
}

/** Fascia nata dalla settimana tipo per una data precisa. */
export type WeekTemplateDateSlot = WeekTemplateSlot & { dayOfWeek: number; date: string };

/**
 * Settimana tipo applicata a un mese (docs/CHANGELOG.md §288): riempie solo
 * i giorni da `fromDate` in poi, non chiusi e ancora senza orari; i giorni
 * che hanno già orari restano com'erano. `monthDates` in AAAA-MM-GG.
 */
export function weekTemplateMonthFill(
  template: AgendaWeekTemplate,
  monthDates: string[],
  existing: { dayOfWeek: number; date?: string | null }[],
  options: { fromDate: string; closedDates: ReadonlySet<string> },
): { added: WeekTemplateDateSlot[]; filledDays: number; skippedDays: number } {
  const added: WeekTemplateDateSlot[] = [];
  let filledDays = 0;
  let skippedDays = 0;
  for (const date of monthDates) {
    if (date < options.fromDate || options.closedDates.has(date)) continue;
    const dayOfWeek = new Date(`${date}T00:00:00.000Z`).getUTCDay();
    const templateSlots = template.days[dayOfWeek] ?? [];
    if (templateSlots.length === 0) continue;
    if (existing.some((slot) => (slot.date ? slot.date === date : slot.dayOfWeek === dayOfWeek))) {
      skippedDays++;
      continue;
    }
    filledDays++;
    for (const slot of templateSlots) added.push({ ...slot, dayOfWeek, date });
  }
  return { added, filledDays, skippedDays };
}

/** Una fascia già salvata, come la vede la settimana tipo continua. */
export type WeekTemplateExistingSlot = WeekTemplateSlot & {
  id: string;
  dayOfWeek: number;
  /** AAAA-MM-GG, `null` per le vecchie fasce ricorrenti. */
  date: string | null;
  fromWeekTemplate: boolean;
};

function sameSlots(a: WeekTemplateSlot[], b: WeekTemplateSlot[]): boolean {
  const key = (s: WeekTemplateSlot) => `${s.start}|${s.end}|${s.allowsHome}|${s.allowsOnline}|${s.homeMax}|${s.onlineMax}`;
  const ka = a.map(key).sort();
  const kb = b.map(key).sort();
  return ka.length === kb.length && ka.every((k, i) => k === kb[i]);
}

/** Orario di una fascia come lo mostra l'elenco dei giorni cambiati a mano. */
export type WeekTemplateSlotTimes = { start: string; end: string };

/** Giorno cambiato a mano che la settimana nuova cambierebbe: orari di oggi e quelli nuovi. */
export type WeekTemplateManualDay = { date: string; current: WeekTemplateSlotTimes[]; wanted: WeekTemplateSlotTimes[] };

/**
 * Prima di salvare la settimana di tutti i mesi (docs/changelog/2026-11-10-eccezioni-settimana.md):
 * i giorni cambiati a mano che cambierebbero e quanti giorni con lavori fissati restano com'erano.
 */
export type WeekTemplatePreview = { manualDays: WeekTemplateManualDay[]; bookedDaysKept: number };

export type WeekTemplateSyncResult = {
  deleteIds: string[];
  /** Fasce cambiate a mano ma di nuovo uguali alla settimana tipo: tornano sue, senza bollino "eccezione". */
  adoptIds: string[];
  /** Fasce della settimana tipo rimaste diverse da lei per un lavoro fissato: diventano un'eccezione. */
  demoteIds: string[];
  added: WeekTemplateDateSlot[];
  changedDays: number;
  /** Giorni cambiati a mano diversi dalla settimana nuova (cambiati solo con `applyToManual`). */
  manualDays: WeekTemplateManualDay[];
  /** Giorni con orari diversi dalla settimana nuova che restano com'erano perché hanno lavori fissati. */
  bookedDaysKept: number;
};

const slotTimes = (s: WeekTemplateSlot): WeekTemplateSlotTimes => ({ start: s.start, end: s.end });
const byStart = (a: WeekTemplateSlotTimes, b: WeekTemplateSlotTimes) => a.start.localeCompare(b.start);

/**
 * Settimana tipo che vale per tutte le settimane (decisione dell'utente,
 * docs/CHANGELOG.md §323). Le fasce restano per data: qui si decide, per
 * ogni giorno da oggi in poi, cosa togliere e cosa aggiungere.
 * - Giorno chiuso, con vecchie fasce ricorrenti o con lavori già fissati: resta com'è.
 * - Giorno con le sole fasce della settimana tipo: prende quelle nuove.
 * - Giorno con orari cambiati a mano: resta com'è, salvo "Applica anche a
 *   questi" (`applyToManual`); se è di nuovo uguale alla settimana tipo torna suo.
 * - Giorno vuoto mai riempito (dopo `filledUntil`): prende la settimana tipo.
 * - Giorno vuoto già riempito in passato: si riempie solo se era vuoto per
 *   la settimana tipo di prima (giorno libero), non se è stato svuotato a mano.
 */
export function weekTemplateSync(input: {
  template: AgendaWeekTemplate;
  previous: AgendaWeekTemplate | null;
  dates: string[];
  filledUntil: string | null;
  existing: WeekTemplateExistingSlot[];
  closedDates: ReadonlySet<string>;
  bookedDates: ReadonlySet<string>;
  /**
   * "Cambia anche questi": i giorni cambiati a mano che prendono la settimana
   * nuova, tutti (`true`) o solo quelli spuntati (docs/changelog/2026-11-10-eccezioni-settimana.md).
   */
  applyToManual?: boolean | ReadonlySet<string>;
}): WeekTemplateSyncResult {
  const { template, previous, filledUntil, existing, closedDates, bookedDates, applyToManual = false } = input;
  const applies = (date: string) => (typeof applyToManual === "boolean" ? applyToManual : applyToManual.has(date));
  const recurringDays = new Set(existing.filter((s) => s.date === null).map((s) => s.dayOfWeek));
  const byDate = new Map<string, WeekTemplateExistingSlot[]>();
  for (const slot of existing) {
    if (!slot.date) continue;
    byDate.set(slot.date, [...(byDate.get(slot.date) ?? []), slot]);
  }
  const deleteIds: string[] = [];
  const adoptIds: string[] = [];
  const demoteIds: string[] = [];
  const added: WeekTemplateDateSlot[] = [];
  const manualDays: WeekTemplateManualDay[] = [];
  let bookedDaysKept = 0;
  let changedDays = 0;
  for (const date of input.dates) {
    const dayOfWeek = new Date(`${date}T00:00:00.000Z`).getUTCDay();
    if (closedDates.has(date) || recurringDays.has(dayOfWeek)) continue;
    const wanted = template.days[dayOfWeek] ?? [];
    const current = byDate.get(date) ?? [];
    if (current.length > 0) {
      const manual = !current.every((s) => s.fromWeekTemplate);
      if (sameSlots(current, wanted)) {
        // Un'eccezione tornata uguale alla settimana tipo non è più un'eccezione.
        if (manual) adoptIds.push(...current.filter((s) => !s.fromWeekTemplate).map((s) => s.id));
        continue;
      }
      if (bookedDates.has(date)) {
        bookedDaysKept++;
        // Resta con gli orari di prima per il lavoro fissato: ora è un'eccezione e si vede.
        demoteIds.push(...current.filter((s) => s.fromWeekTemplate).map((s) => s.id));
        continue;
      }
      if (manual) {
        manualDays.push({ date, current: current.map(slotTimes).sort(byStart), wanted: wanted.map(slotTimes).sort(byStart) });
        if (!applies(date)) continue;
      }
      deleteIds.push(...current.map((s) => s.id));
      for (const slot of wanted) added.push({ ...slot, dayOfWeek, date });
      changedDays++;
      continue;
    }
    if (wanted.length === 0) continue;
    const neverFilled = filledUntil === null || date > filledUntil;
    const wasFreeDay = previous !== null && (previous.days[dayOfWeek] ?? []).length === 0;
    if (!neverFilled && !wasFreeDay) continue;
    for (const slot of wanted) added.push({ ...slot, dayOfWeek, date });
    changedDays++;
  }
  return { deleteIds, adoptIds, demoteIds, added, changedDays, manualDays, bookedDaysKept };
}

/**
 * Salvataggio di "Giorno per giorno": una fascia resta "della settimana tipo"
 * solo se il suo giorno ha ancora esattamente le fasce della settimana tipo;
 * con `template`, anche un giorno cambiato a mano che torna uguale a lei.
 * Restituisce le date (AAAA-MM-GG) che restano della settimana tipo.
 */
export function weekTemplateDatesKept(
  previous: { date: string | null; fromWeekTemplate: boolean; slot: WeekTemplateSlot }[],
  incoming: { date: string | null; slot: WeekTemplateSlot }[],
  /** Settimana di tutti i mesi, se attiva: un giorno con le sue stesse fasce è suo anche se era cambiato a mano. */
  template: AgendaWeekTemplate | null = null,
): Set<string> {
  const group = <T extends { date: string | null }>(list: T[]) => {
    const map = new Map<string, T[]>();
    for (const item of list) if (item.date) map.set(item.date, [...(map.get(item.date) ?? []), item]);
    return map;
  };
  const before = group(previous);
  const after = group(incoming);
  const kept = new Set<string>();
  for (const [date, slots] of before) {
    if (!slots.every((s) => s.fromWeekTemplate)) continue;
    const next = after.get(date);
    if (next && sameSlots(slots.map((s) => s.slot), next.map((s) => s.slot))) kept.add(date);
  }
  if (template) {
    for (const [date, slots] of after) {
      const wanted = template.days[new Date(`${date}T00:00:00.000Z`).getUTCDay()] ?? [];
      if (sameSlots(slots.map((s) => s.slot), wanted)) kept.add(date);
    }
  }
  return kept;
}

/**
 * Lavoro su più giorni (decisione dell'utente, docs/CHANGELOG.md §310): la
 * fine cade in un giorno di calendario dopo l'inizio. Gli orari sono ora
 * italiana salvata come UTC (§287); una fine alle 00:00 conta come fine del
 * giorno prima.
 */
export function spansMultipleDays(start: Date | string, end: Date | string | null | undefined, skipped?: readonly string[] | null): boolean {
  if (!end) return false;
  return multiDayDates(start, end, skipped).length > 1;
}

/**
 * I giorni (AAAA-MM-GG) di un lavoro, dal primo all'ultimo; uno solo se non ha
 * una fine in un altro giorno. `skipped`: giorni in mezzo in cui non si lavora
 * (sabato e domenica, un giorno chiuso: docs/changelog/2026-12-09-lavori-piu-giorni-giorni-a-scelta.md);
 * il primo e l'ultimo restano sempre.
 */
export function multiDayDates(start: Date | string, end: Date | string | null | undefined, skipped?: readonly string[] | null): string[] {
  const all = consecutiveDates(start, end);
  if (!skipped || skipped.length === 0 || all.length < 3) return all;
  const skip = new Set(skipped);
  return all.filter((date, index) => index === 0 || index === all.length - 1 || !skip.has(date));
}

/**
 * Gli orari di ogni giorno di un lavoro: stesso orario tutti i giorni, nei soli
 * giorni in cui si lavora. Un lavoro di un giorno resta com'è.
 */
export function jobDayIntervals(start: Date | string, end: Date | string | null | undefined, skipped?: readonly string[] | null): { date: string; start: Date; end: Date | null }[] {
  const first = new Date(start);
  if (!end || !spansMultipleDays(start, end, skipped)) return [{ date: first.toISOString().slice(0, 10), start: first, end: end ? new Date(end) : null }];
  const startTime = first.toISOString().slice(11, 23);
  const endTime = new Date(end).toISOString().slice(11, 23);
  return multiDayDates(start, end, skipped).map((date) => ({ date, start: new Date(`${date}T${startTime}Z`), end: new Date(`${date}T${endTime}Z`) }));
}

function consecutiveDates(start: Date | string, end: Date | string | null | undefined): string[] {
  const startMs = new Date(start).getTime();
  const first = new Date(startMs).toISOString().slice(0, 10);
  if (!end) return [first];
  const endMs = new Date(end).getTime();
  if (!(endMs > startMs)) return [first];
  const last = new Date(endMs - 1).toISOString().slice(0, 10);
  const dates: string[] = [];
  for (let day = new Date(`${first}T00:00:00.000Z`); day.toISOString().slice(0, 10) <= last; day.setUTCDate(day.getUTCDate() + 1)) {
    dates.push(day.toISOString().slice(0, 10));
  }
  return dates;
}

/** Al massimo tanti giorni per un lavoro su più giorni. */
export const MAX_JOB_DAYS = 30;

/**
 * Le giornate di un lavoro, una per giorno con lo stesso orario (decisione
 * dell'utente, §310: "comparirà il lavoro per *numero* giorni e nell'orario
 * inserito"). Un lavoro di un solo giorno ha una sola giornata, uguale a sé.
 */
export function jobOccurrences(start: Date | string, end: Date | string | null | undefined, skipped?: readonly string[] | null): { date: string; start: Date; end: Date | null }[] {
  const startDate = new Date(start);
  const endDate = end ? new Date(end) : null;
  const dates = multiDayDates(startDate, endDate, skipped);
  if (dates.length === 1) return [{ date: dates[0]!, start: startDate, end: endDate }];
  const startTime = startDate.toISOString().slice(11, 23);
  // Fine alle 00:00: la giornata finisce a mezzanotte del giorno stesso.
  const endTime = endDate!.toISOString().slice(11, 23);
  return dates.map((date) => {
    const dayStart = new Date(`${date}T${startTime}Z`);
    let dayEnd = new Date(`${date}T${endTime}Z`);
    if (dayEnd <= dayStart) dayEnd = new Date(dayEnd.getTime() + 86_400_000);
    return { date, start: dayStart, end: dayEnd };
  });
}

/**
 * Lavoro su più giorni, visto da un suo giorno (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md):
 * "giorno 2 di 4", se è l'ultimo e quali giorni restano dopo. `null` se il
 * lavoro dura un giorno solo o non tocca quella data (AAAA-MM-GG).
 */
export function jobDayOf(
  start: Date | string,
  end: Date | string | null | undefined,
  date: string,
  skipped?: readonly string[] | null,
): { day: number; total: number; isLast: boolean; daysAfter: string[] } | null {
  const dates = multiDayDates(start, end, skipped);
  const index = dates.indexOf(date);
  if (dates.length < 2 || index < 0) return null;
  return { day: index + 1, total: dates.length, isLast: index === dates.length - 1, daysAfter: dates.slice(index + 1) };
}

const DAY_OF_MONTH = new Intl.DateTimeFormat("it-IT", { timeZone: "UTC", day: "numeric" });
const DAY_AND_MONTH = new Intl.DateTimeFormat("it-IT", { timeZone: "UTC", day: "numeric", month: "long" });

/**
 * Giorni (AAAA-MM-GG, in ordine) scritti per una frase: "il giorno 7
 * dicembre", "i giorni 6 e 7 dicembre", "i giorni dal 6 al 9 dicembre",
 * "i giorni 30 novembre e 1 dicembre".
 */
export function jobDaysText(dates: string[]): string {
  if (dates.length === 0) return "";
  const at = (date: string) => new Date(`${date}T12:00:00.000Z`);
  const first = dates[0]!;
  const last = dates[dates.length - 1]!;
  const lastText = DAY_AND_MONTH.format(at(last));
  if (dates.length === 1) return `il giorno ${lastText}`;
  const firstText = first.slice(0, 7) === last.slice(0, 7) ? DAY_OF_MONTH.format(at(first)) : DAY_AND_MONTH.format(at(first));
  // "dall'8", "all'11": davanti a una vocale l'articolo si apostrofa.
  const vowel = (text: string) => /^(8|11)\b/.test(text);
  return dates.length === 2
    ? `i giorni ${firstText} e ${lastText}`
    : `i giorni ${vowel(firstText) ? "dall'" : "dal "}${firstText} ${vowel(lastText) ? "all'" : "al "}${lastText}`;
}

/** Stessa fine di ogni giornata, ma in quella data: il lavoro finito prima finisce oggi. */
export function jobEndOn(end: Date | string, date: string): Date {
  return new Date(`${date}T${new Date(end).toISOString().slice(11, 23)}Z`);
}

/**
 * "Serve un giorno in più": stesso inizio, la fine passa al giorno dopo con
 * lo stesso orario (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md).
 * Senza fine nota la giornata dura un'ora, come nel calendario.
 */
export function jobEndPlusOneDay(start: Date | string, end: Date | string | null | undefined): Date {
  const startDate = new Date(start);
  const endDate = end && new Date(end).getTime() > startDate.getTime() ? new Date(end) : new Date(startDate.getTime() + 60 * 60 * 1000);
  return new Date(endDate.getTime() + 86_400_000);
}

/** La proposta tiene l'inizio e allunga la fine: è "Serve un giorno in più", non uno spostamento. */
export function isExtraDayProposal(booking: { start: Date | string; end?: Date | string | null }, proposal: { start: Date | string; end?: Date | string | null }): boolean {
  if (!proposal.end) return false;
  const bookingEnd = booking.end ? new Date(booking.end).getTime() : new Date(booking.start).getTime() + 60 * 60 * 1000;
  return new Date(proposal.start).getTime() === new Date(booking.start).getTime() && new Date(proposal.end).getTime() > bookingEnd;
}

/** La giornata di un lavoro in quella data (AAAA-MM-GG), se il lavoro la tocca. */
export function jobOccurrenceOn(start: Date | string, end: Date | string | null | undefined, date: string, skipped?: readonly string[] | null): { start: Date; end: Date | null } | null {
  return jobOccurrences(start, end, skipped).find((occurrence) => occurrence.date === date) ?? null;
}

/** Sabato o domenica (AAAA-MM-GG). */
export function isWeekendDate(date: string): boolean {
  const day = new Date(`${date}T12:00:00.000Z`).getUTCDay();
  return day === 0 || day === 6;
}

/** Il giorno dopo (AAAA-MM-GG). */
export function nextDate(date: string): string {
  const day = new Date(`${date}T12:00:00.000Z`);
  day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}

/** Al massimo tanti giorni di calendario dal primo all'ultimo, saltati compresi. */
export const MAX_JOB_SPAN_DAYS = 60;

/**
 * I giorni di lavoro scelti nel preventivo
 * (docs/changelog/2026-12-09-lavori-piu-giorni-giorni-a-scelta.md): `count`
 * giorni dal primo, saltando sabato e domenica se richiesto e i giorni tolti
 * a mano (il primo non si salta mai). Si ferma a MAX_JOB_SPAN_DAYS.
 */
export function pickWorkDates(first: string, count: number, opts: { skipWeekend?: boolean; removed?: readonly string[] } = {}): string[] {
  const removed = new Set(opts.removed ?? []);
  const dates: string[] = [first];
  let day = first;
  for (let i = 1; dates.length < count && i < MAX_JOB_SPAN_DAYS; i++) {
    day = nextDate(day);
    if (opts.skipWeekend && isWeekendDate(day)) continue;
    if (removed.has(day)) continue;
    dates.push(day);
  }
  return dates;
}

/** I giorni saltati tra il primo e l'ultimo giorno di lavoro (in ordine). */
export function skippedBetween(workDates: readonly string[]): string[] {
  if (workDates.length < 2) return [];
  const work = new Set(workDates);
  const out: string[] = [];
  for (let day = nextDate(workDates[0]!); day < workDates[workDates.length - 1]!; day = nextDate(day)) {
    if (!work.has(day)) out.push(day);
  }
  return out;
}

/** Il lavoro di più giorni tocca un sabato o una domenica, giorni saltati esclusi. */
export function touchesWeekend(first: string, count: number): boolean {
  return pickWorkDates(first, count).some(isWeekendDate);
}

/**
 * Giorni saltati validi per un lavoro: dentro, mai il primo né l'ultimo,
 * senza doppioni, in ordine. `null` se non vanno bene.
 */
export function cleanSkippedDays(start: Date | string, end: Date | string | null | undefined, skipped: readonly string[] | null | undefined): string[] | null {
  if (!skipped || skipped.length === 0) return [];
  const all = consecutiveDates(start, end);
  const inside = new Set(all.slice(1, -1));
  const unique = [...new Set(skipped)].sort();
  if (unique.some((date) => !inside.has(date))) return null;
  return unique;
}

/**
 * Giorni saltati dopo uno spostamento del lavoro
 * (docs/changelog/2026-12-09-lavori-piu-giorni-giorni-a-scelta.md): se erano
 * solo sabati e domeniche restano sabati e domeniche delle date nuove,
 * altrimenti si spostano degli stessi giorni. Sempre dentro il lavoro.
 */
export function movedSkippedDays(oldStart: Date | string, oldSkipped: readonly string[] | null | undefined, newStart: Date | string, newEnd: Date | string | null | undefined): string[] {
  if (!oldSkipped || oldSkipped.length === 0) return [];
  const all = consecutiveDates(newStart, newEnd);
  const inside = all.slice(1, -1);
  if (oldSkipped.every(isWeekendDate)) return inside.filter(isWeekendDate);
  const offset = Math.round((Date.parse(new Date(newStart).toISOString().slice(0, 10)) - Date.parse(new Date(oldStart).toISOString().slice(0, 10))) / 86_400_000);
  const insideSet = new Set(inside);
  return oldSkipped
    .map((date) => {
      const day = new Date(`${date}T12:00:00.000Z`);
      day.setUTCDate(day.getUTCDate() + offset);
      return day.toISOString().slice(0, 10);
    })
    .filter((date) => insideSet.has(date))
    .sort();
}

/**
 * "Servono altri giorni" (docs/changelog/2026-12-09-lavori-piu-giorni-giorni-a-scelta.md):
 * `extra` giorni di lavoro dopo l'ultimo, saltando sabato e domenica se il
 * lavoro finora non ne ha. Restituisce l'ultimo giorno nuovo e tutti i giorni
 * saltati del lavoro allungato.
 */
export function addWorkDays(start: Date | string, end: Date | string, skipped: readonly string[] | null | undefined, extra: number): { lastDate: string; skipped: string[]; workDays: number } {
  const current = multiDayDates(start, end, skipped);
  // Sabato, domenica e festivi si saltano ognuno per conto suo, se finora non
  // si è lavorato in un giorno così: chi lavora il sabato non lavora per forza
  // la domenica (giro delle novità del 17/12/2026, "finirebbe domenica 20").
  const weekday = (date: string) => new Date(`${date}T12:00:00.000Z`).getUTCDay();
  const workedSaturday = current.some((date) => weekday(date) === 6);
  const workedSunday = current.some((date) => weekday(date) === 0);
  const workedHoliday = current.some(isItalianHoliday);
  const skip = (date: string) =>
    (weekday(date) === 6 && !workedSaturday) || (weekday(date) === 0 && !workedSunday) || (isItalianHoliday(date) && !workedHoliday);
  const out = [...(skipped ?? [])];
  let day = current[current.length - 1]!;
  let added = 0;
  while (added < extra) {
    day = nextDate(day);
    if (skip(day)) {
      out.push(day);
      continue;
    }
    added++;
  }
  return { lastDate: day, skipped: [...new Set(out)].sort(), workDays: current.length + extra };
}

/**
 * Giorni saltati allungando il lavoro, detti a parole: "saltando sabato e
 * domenica", "saltando domenica 20", "saltando venerdì 25 dicembre (festa)".
 * Vuoto se non si salta niente.
 */
export function skippedDaysPhrase(dates: readonly string[]): string {
  if (dates.length === 0) return "";
  const weekdays = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];
  const months = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
  const sorted = [...dates].sort();
  const day = (date: string) => new Date(`${date}T12:00:00.000Z`);
  const isPlainWeekend = sorted.length === 2 && day(sorted[0]!).getUTCDay() === 6 && nextDate(sorted[0]!) === sorted[1] && !sorted.some(isItalianHoliday);
  if (isPlainWeekend) return "saltando sabato e domenica";
  const words = sorted.map((date) => {
    const d = day(date);
    const holiday = isItalianHoliday(date);
    return `${weekdays[d.getUTCDay()]} ${d.getUTCDate()}${holiday ? ` ${months[d.getUTCMonth()]} (festa)` : ""}`;
  });
  const list = words.length === 1 ? words[0]! : `${words.slice(0, -1).join(", ")} e ${words[words.length - 1]}`;
  return `saltando ${list}`;
}

/** Pasqua (calendario gregoriano, metodo di Meeus/Jones/Butcher) come AAAA-MM-GG. */
function easterDate(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

const ITALIAN_FIXED_HOLIDAYS = ["01-01", "01-06", "04-25", "05-01", "06-02", "08-15", "11-01", "12-08", "12-25", "12-26"];

/** Festa nazionale italiana (Pasquetta compresa); i santi patroni sono locali e restano fuori. */
export function isItalianHoliday(date: string): boolean {
  if (ITALIAN_FIXED_HOLIDAYS.includes(date.slice(5, 10))) return true;
  return date.slice(0, 10) === nextDate(easterDate(Number(date.slice(0, 4))));
}
