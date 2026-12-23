"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Cloud, CloudFog, CloudLightning, CloudRain, CloudSun, Repeat, Snowflake, Sun, Wind } from "lucide-react";
import { WEATHER_CONDITION_LABEL, type WeatherCondition, type WeatherDayAlert } from "@professionisti/shared";
import { isSameDateUtc, toIsoDate, weekdayShortLabel } from "@/lib/calendarDates";

export type AgendaEventKind = "conf" | "pending" | "done" | "wait" | "ext" | "canceled";

/** Un blocco nella griglia oraria: minuti dalla mezzanotte, ora italiana. */
export type AgendaGridEvent = {
  key: string;
  date: string;
  start: number;
  end: number;
  title: string;
  detail: string;
  kind: AgendaEventKind;
  label: string;
  /** Visita di un lavoro ricorrente: piccola icona nel riquadro (docs/changelog/2026-11-09-lavori-ricorrenti.md). */
  recurring?: boolean;
  /** Stesso lavoro su più giorni: una sola voce nei conteggi. */
  groupKey?: string;
  /** Orario scritto nel riquadro al posto di inizio–fine, per esempio "verso le 10:00 · fascia 08:00–19:00". */
  timeLabel?: string;
  /** Indirizzo del lavoro confermato, mostrato nel riquadro in basso della Settimana sul telefono. */
  place?: string | null;
  /** Oltre i posti della fascia: bordo rosso (docs/changelog/2026-11-10-appuntamenti-sovrapposti.md). */
  conflict?: boolean;
  /**
   * Appuntamento con un'altra data proposta (docs/changelog/2026-11-18-spostamento-in-oggi.md):
   * "asked" = lo chiede il cliente, "waiting" = l'ha proposto il professionista. Pillola ambra per
   * tutti e due, con "dal cliente" o "da te" (scelta di Luca del 18/11). "skip" = in un lavoro su
   * più giorni il cliente non c'è un giorno e aspetta la risposta (stessa pillola,
   * docs/changelog/2026-12-09-lavori-piu-giorni-promemoria-ogni-giorno.md).
   */
  move?: "asked" | "waiting" | "skip" | "interrupt" | "withdrawn";
  onPress: () => void;
};

/** Scritta della pillola dello spostamento, uguale a quella di Oggi. */
export function moveLabel(move: "asked" | "waiting" | "skip" | "interrupt" | "withdrawn"): string {
  if (move === "withdrawn") return "Il cliente ci ha ripensato: scrivi quanto vale la parte fatta";
  if (move === "interrupt") return "Il cliente chiede di interrompere il lavoro";
  if (move === "skip") return "Il cliente non c'è un giorno: aspetta la tua risposta";
  return move === "asked" ? "Spostamento chiesto dal cliente" : "Spostamento chiesto da te: in attesa del cliente";
}

export type AgendaFreeBand = { date: string; start: number; end: number };

export type AgendaDayNote = { text: string; tone: "free" | "full" | "off" };

// Da computer un'ora più bassa per vedere più giornata; sul telefono resta
// più alta per il dito (docs/changelog/2026-10-28-agenda-orari-in-vista.md).
const HOUR_PX_COMPUTER = 44;
const HOUR_PX_PHONE = 52;
const PHONE_QUERY = "(max-width: 640px)";
// Senza orari né lavori si mostra 08-20; prima partiva dalle 7, un'ora sempre vuota.
const DEFAULT_FROM = 8;
const DEFAULT_TO = 20;
// Spazio lasciato sotto la griglia quando riempie lo schermo.
const BOTTOM_GAP_PX = 16;
const MIN_SCROLL_HEIGHT_PX = 320;

const WEATHER_ICONS: Record<WeatherCondition, typeof CloudRain> = {
  clear: Sun,
  partly: CloudSun,
  cloudy: Cloud,
  rain: CloudRain,
  storm: CloudLightning,
  snow: Snowflake,
  wind: Wind,
  fog: CloudFog,
};

/** Bel tempo in grigio chiaro, maltempo a colori: l'occhio va solo ai giorni a rischio (docs/changelog/2026-11-18-meteo-tre-giorni.md). */
const CALM_WEATHER = new Set<WeatherCondition>(["clear", "partly", "cloudy"]);

/** "Pioggia · Roma": tempo e comune, così è chiaro di dove è il meteo. */
export function weatherText(alert: WeatherDayAlert): string {
  const label = WEATHER_CONDITION_LABEL[alert.kind];
  return alert.place ? `${label} · ${alert.place}` : label;
}

/**
 * Icona meteo di un giorno (docs/changelog/2026-11-18-meteo-tre-giorni.md).
 * - `title`: spiegazione del browser al passaggio del mouse (striscia dei giorni);
 * - `tip`: nuvoletta subito al passaggio, disegnata dall'intestazione del giorno
 *   (`WeatherTip`), qui solo il nome per il lettore di schermo;
 * - `label`: icona e testo per esteso, nel giorno aperto (è la spiegazione al tocco).
 */
export function WeatherIcon({ alert, size = 15, mode = "title" }: { alert: WeatherDayAlert; size?: number; mode?: "title" | "tip" | "label" }) {
  const IconComponent = WEATHER_ICONS[alert.kind];
  const text = weatherText(alert);
  const className = `ag-weather${CALM_WEATHER.has(alert.kind) ? " calm" : ""}${mode === "label" ? " labeled" : ""}`;
  if (mode === "label") {
    return (
      <span className={className}>
        <IconComponent size={size} strokeWidth={2} aria-hidden />
        {text}
      </span>
    );
  }
  return (
    <span className={className} title={mode === "title" ? text : undefined} role="img" aria-label={text}>
      <IconComponent size={size} strokeWidth={2} aria-hidden />
    </span>
  );
}

/** Nuvoletta sotto l'intestazione del giorno: compare subito passando sull'icona. */
function WeatherTip({ alert }: { alert: WeatherDayAlert }) {
  return (
    <span className="ag-weather-tip" aria-hidden>
      {WEATHER_CONDITION_LABEL[alert.kind]}
      {alert.place ? <small>{alert.place}</small> : null}
    </span>
  );
}

// Prima gli impegni presi, poi quelli in attesa: a parità d'orario il lavoro confermato sta a sinistra.
const KIND_ORDER: Record<AgendaEventKind, number> = { conf: 0, pending: 0, done: 1, ext: 2, wait: 3, canceled: 4 };

/**
 * Impegni nella stessa fascia affiancati come in Google Calendar, invece che
 * uno sopra l'altro (richiesta di Luca, docs/changelog/2026-11-10-appuntamenti-sovrapposti.md).
 * Ogni gruppo di impegni che si toccano divide la colonna in tante corsie
 * quante ne servono; `minDuration` tiene conto dell'altezza minima del riquadro.
 */
export function layoutLanes(events: AgendaGridEvent[], minDuration = 0): Map<string, { lane: number; lanes: number }> {
  const sorted = [...events].sort((a, b) => a.start - b.start || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || b.end - a.end);
  const result = new Map<string, { lane: number; lanes: number }>();
  let group: { key: string; lane: number }[] = [];
  let laneEnds: number[] = [];
  let groupEnd = -1;
  const close = () => {
    for (const item of group) result.set(item.key, { lane: item.lane, lanes: laneEnds.length });
    group = [];
    laneEnds = [];
  };
  for (const event of sorted) {
    const end = Math.max(event.end, event.start + minDuration);
    if (event.start >= groupEnd) close();
    let lane = laneEnds.findIndex((laneEnd) => laneEnd <= event.start);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(end);
    } else laneEnds[lane] = end;
    group.push({ key: event.key, lane });
    groupEnd = Math.max(groupEnd, end);
  }
  close();
  return result;
}

// Altezza minima di una riga quando i lavori della stessa fascia stanno uno sotto l'altro.
const STACK_MIN_ROW_PX = 34;

/**
 * Lavori con la stessa identica fascia (per esempio tre prenotazioni
 * 08:00-19:00 prese dalle pillole del preventivo) uno sotto l'altro come un
 * elenco, invece che in colonne strette uguali (scelta di Luca,
 * docs/changelog/2026-11-11-fasce-ampie.md). Solo se ogni riga resta alta
 * almeno STACK_MIN_ROW_PX: `fits(evento)` dice quante righe ci stanno.
 * `routeOrder`: posizione di ogni lavoro nel Giro intelligente del giorno.
 */
export function stackSameBand(
  events: AgendaGridEvent[],
  fits: (event: AgendaGridEvent) => number,
  routeOrder: ReadonlyMap<string, number> = new Map(),
): Map<string, { index: number; count: number; leaderKey: string }> {
  const groups = new Map<string, AgendaGridEvent[]>();
  for (const event of events) {
    if (event.kind === "canceled") continue;
    const id = `${event.start}-${event.end}`;
    groups.set(id, [...(groups.get(id) ?? []), event]);
  }
  const result = new Map<string, { index: number; count: number; leaderKey: string }>();
  for (const group of groups.values()) {
    if (group.length < 2 || fits(group[0]!) < group.length) continue;
    // Nell'ordine del Giro intelligente quando c'è (scelta di Luca), poi per tipo e nome.
    const place = (event: AgendaGridEvent) => routeOrder.get(event.groupKey ?? event.key) ?? Number.MAX_SAFE_INTEGER;
    const sorted = [...group].sort((a, b) => place(a) - place(b) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.title.localeCompare(b.title, "it"));
    sorted.forEach((event, index) => result.set(event.key, { index, count: sorted.length, leaderKey: sorted[0]!.key }));
  }
  return result;
}

// Un preventivo in attesa lungo almeno così diventa una striscia sottile se nella stessa fascia c'è già un lavoro.
const STRIP_MIN_MINUTES = 180;

/**
 * Preventivi in attesa su tutta una fascia lunga (senza ora di arrivo) che
 * toccano un lavoro già preso: una striscia sottile a destra invece di metà
 * colonna, così il lavoro vero resta largo e leggibile (scelta di Luca,
 * docs/changelog/2026-11-11-fasce-ampie.md). Da solo nella fascia resta un riquadro.
 */
export function waitStrips(events: AgendaGridEvent[]): Set<string> {
  const taken = events.filter((event) => event.kind !== "wait" && event.kind !== "canceled");
  return new Set(
    events
      .filter(
        (event) =>
          event.kind === "wait" &&
          !event.timeLabel &&
          event.end - event.start >= STRIP_MIN_MINUTES &&
          taken.some((other) => other.start < event.end && other.end > event.start),
      )
      .map((event) => event.key),
  );
}

/** Orario del riquadro: quello scritto apposta (ora di arrivo) o inizio–fine. */
function eventTime(event: AgendaGridEvent): string {
  return event.timeLabel ?? `${minutesToLabel(event.start)}–${minutesToLabel(event.end)}`;
}

export function minutesToLabel(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/**
 * Griglia oraria di Giorno e Settimana (docs/CHANGELOG.md §288): orari
 * liberi come fasce verdi chiare dietro agli appuntamenti, linea rossa
 * dell'ora attuale, giorni chiusi in pesca scuro, icona meteo accanto al
 * giorno. Gli orari sono "di parete" (vedi appointmentTime.ts).
 */
export function AgendaTimeGrid({
  days,
  events,
  free,
  closedDates,
  weather,
  today,
  nowMinutes,
  selectedKey,
  dayNote,
  onDayPress,
  onEmptyPress,
  loadRouteOrder,
}: {
  days: Date[];
  events: AgendaGridEvent[];
  free: AgendaFreeBand[];
  closedDates: Set<string>;
  weather: Map<string, WeatherDayAlert>;
  today: Date;
  nowMinutes: number;
  selectedKey: string | null;
  dayNote: (date: string) => AgendaDayNote | null;
  onDayPress?: (date: Date) => void;
  /** Tocco su un orario vuoto: data e minuti (alla mezz'ora) per aggiungere un lavoro lì. */
  onEmptyPress?: (date: Date, minutes: number) => void;
  /** Ordine delle tappe del Giro intelligente di un giorno (chiavi `booking-<id>`/`external-<id>`), per le pile della stessa fascia. */
  loadRouteOrder?: (date: string) => Promise<string[]>;
}) {
  // La griglia nasce solo nel browser (dopo il caricamento dei lavori): la misura dello schermo è già nota.
  const [phone] = useState(() => typeof window !== "undefined" && window.matchMedia(PHONE_QUERY).matches);
  const HOUR_PX = phone ? HOUR_PX_PHONE : HOUR_PX_COMPUTER;
  const [showEarly, setShowEarly] = useState(false);
  // Settimana sul telefono: il primo tocco su un lavoro mostra in basso il nome intero, "Apri" lo apre.
  const [peek, setPeek] = useState<AgendaGridEvent | null>(null);
  const peekOpenRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!peek) return;
    peekOpenRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPeek(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [peek]);
  // Settimana sul telefono: sette colonne strette, le scritte si accorciano.
  const narrowWeek = phone && days.length > 1;
  const dateStrs = days.map(toIsoDate);
  const visible = events.filter((e) => dateStrs.includes(e.date));
  // Giorni con almeno due lavori presi nella stessa fascia: si chiede il loro ordine al Giro intelligente.
  const stackDates = (() => {
    const seen = new Map<string, number>();
    for (const event of visible) {
      if (event.kind === "canceled" || event.kind === "wait") continue;
      const id = `${event.date}|${event.start}|${event.end}`;
      seen.set(id, (seen.get(id) ?? 0) + 1);
    }
    return [...new Set([...seen].filter(([, count]) => count >= 2).map(([id]) => id.split("|")[0]!))].sort().join(",");
  })();
  const [routeOrders, setRouteOrders] = useState<Record<string, ReadonlyMap<string, number>>>({});
  useEffect(() => {
    if (!loadRouteOrder || !stackDates) return;
    let cancelled = false;
    for (const date of stackDates.split(",")) {
      loadRouteOrder(date)
        .then((keys) => {
          if (!cancelled) setRouteOrders((prev) => ({ ...prev, [date]: new Map(keys.map((key, index) => [key, index])) }));
        })
        // Senza giro restano in ordine di tipo e nome.
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [loadRouteOrder, stackDates]);
  const visibleFree = free.filter((f) => dateStrs.includes(f.date));
  const earliest = Math.min(DEFAULT_FROM * 60, ...visible.map((e) => e.start), ...visibleFree.map((f) => f.start));
  const latest = Math.max(DEFAULT_TO * 60, ...visible.map((e) => e.end), ...visibleFree.map((f) => f.end));
  const dataFromHour = Math.floor(earliest / 60);
  const toHour = Math.min(24, Math.ceil(latest / 60));
  const todayStr = toIsoDate(today);
  const showsToday = dateStrs.includes(todayStr);
  // Sul telefono la giornata scorre con la pagina, quindi oggi le ore già
  // passate si raccolgono in una riga: si parte da un'ora prima di adesso.
  const foldHour = phone && days.length === 1 && showsToday && !showEarly ? Math.min(Math.floor(nowMinutes / 60) - 1, toHour - 2) : null;
  const fromHour = foldHour !== null && foldHour > dataFromHour ? foldHour : dataFromHour;
  const earlyEvents = fromHour > dataFromHour ? visible.filter((e) => e.start < fromHour * 60 && e.kind !== "canceled") : [];
  const height = (toHour - fromHour) * HOUR_PX;
  const y = (minutes: number) => ((minutes - fromHour * 60) / 60) * HOUR_PX;
  const columns = `52px repeat(${days.length}, minmax(0, 1fr))`;

  // All'apertura la griglia scorre all'ora attuale (o al primo appuntamento), non a mezzanotte.
  const scrollRef = useRef<HTMLDivElement>(null);
  const firstStart = visible.length > 0 ? Math.min(...visible.map((e) => e.start)) : null;
  const firstFree = visibleFree.length > 0 ? Math.min(...visibleFree.map((f) => f.start)) : null;
  const anchor = showsToday ? nowMinutes : (firstStart ?? firstFree ?? DEFAULT_FROM * 60);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = Math.max(0, y(anchor) - HOUR_PX);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateStrs.join(",")]);

  // Da computer la griglia arriva fino in fondo allo schermo e scorre al suo
  // interno: aprendo l'agenda si vede tutta l'altezza disponibile, senza
  // dover scorrere la pagina. Misurata prima di disegnare: nessuno spostamento.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || phone) return;
    const fit = () => {
      const top = el.getBoundingClientRect().top + window.scrollY;
      el.style.maxHeight = `${Math.max(MIN_SCROLL_HEIGHT_PX, window.innerHeight - top - BOTTOM_GAP_PX)}px`;
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [phone, days.length]);

  return (
    <div className="ag-card ag-cal">
      <div className={days.length === 1 ? "ag-days ag-days-single" : "ag-days"} style={{ gridTemplateColumns: columns }}>
        <div aria-hidden />
        {days.map((date, index) => {
          const dateStr = dateStrs[index]!;
          const note = closedDates.has(dateStr) ? ({ text: "Chiuso", tone: "off" } as const) : dayNote(dateStr);
          const alert = weather.get(dateStr);
          const content = (
            <>
              {weekdayShortLabel(date)}{" "}
              <span className="ag-day-num">{date.getUTCDate()}</span>
              {note || alert ? (
                <span className={`ag-day-note ${note?.tone ?? ""}${narrowWeek ? " narrow" : ""}`}>
                  {narrowWeek && note?.tone === "free" ? note.text.replace(/ libere$/, "").replace(/ /g, "") : note?.text}
                  {narrowWeek && note?.tone === "free" ? <span className="sr-only"> libere</span> : null}
                  {alert ? <WeatherIcon alert={alert} size={13} mode="tip" /> : null}
                </span>
              ) : days.length > 1 ? (
                // Riga vuota della stessa altezza: un giorno senza fasce resta allineato agli altri (richiesta di Luca, docs/changelog/2026-11-09-chiudi-riapri-pulsanti.md).
                <span className={`ag-day-note${narrowWeek ? " narrow" : ""}`} aria-hidden>
                  {"\u00a0"}
                </span>
              ) : null}
              {alert ? <WeatherTip alert={alert} /> : null}
            </>
          );
          const className = isSameDateUtc(date, today) ? "today" : "";
          return onDayPress && days.length > 1 ? (
            <button key={dateStr} type="button" className={className} onClick={() => onDayPress(date)}>
              {content}
              {/* Il nome comincia col testo visibile, "lun 26" (A3, §310). */}
              <span className="sr-only">, apri il giorno</span>
            </button>
          ) : (
            <div key={dateStr} className={className}>
              {content}
            </div>
          );
        })}
      </div>
      {fromHour > dataFromHour ? (
        <button type="button" className="ag-early" onClick={() => setShowEarly(true)}>
          Prima delle {String(fromHour).padStart(2, "0")}:00
          {earlyEvents.length > 0 ? ` · ${earlyEvents.length} ${earlyEvents.length === 1 ? "lavoro" : "lavori"}` : ""}
          <span aria-hidden> ›</span>
          <span className="sr-only">, mostra le ore prima</span>
        </button>
      ) : null}
      <div className="ag-grid-scroll" ref={scrollRef}>
        <div className="ag-grid" style={{ gridTemplateColumns: columns }}>
          <div className="ag-hours" aria-hidden>
            {Array.from({ length: toHour - fromHour }, (_, i) => (
              <div key={i} style={{ height: HOUR_PX }}>
                {i === 0 ? "" : `${String(fromHour + i).padStart(2, "0")}:00`}
              </div>
            ))}
          </div>
          {days.map((date, index) => {
            const dateStr = dateStrs[index]!;
            const closed = closedDates.has(dateStr);
            const past = dateStr < todayStr;
            return (
              // Toccando un orario vuoto si aggiunge un lavoro a quell'ora (docs/changelog/2026-10-28-agenda-orari-in-vista.md).
              // Da tastiera resta il pulsante "Aggiungi lavoro", che fa la stessa cosa.
              // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
              <div
                key={dateStr}
                className={`ag-col${closed ? " closed" : past ? " past" : ""}${onEmptyPress ? " addable" : ""}`}
                style={{ height }}
                onClick={
                  onEmptyPress
                    ? (e) => {
                        if ((e.target as HTMLElement).closest(".ag-ev, .ag-now")) return;
                        const offset = e.clientY - e.currentTarget.getBoundingClientRect().top;
                        const minutes = fromHour * 60 + Math.floor((offset / HOUR_PX) * 2) * 30;
                        onEmptyPress(date, Math.min(Math.max(minutes, fromHour * 60), toHour * 60 - 30));
                      }
                    : undefined
                }
              >
                {Array.from({ length: toHour - fromHour - 1 }, (_, i) => (
                  <div key={i} className="hl" style={{ top: (i + 1) * HOUR_PX }} />
                ))}
                {closed ? <div className="closed-label">Chiuso</div> : null}
                {visibleFree
                  .filter((band) => band.date === dateStr && band.end > fromHour * 60)
                  .map((band) => {
                    const start = Math.max(band.start, fromHour * 60);
                    return (
                      <div key={`${band.start}-${band.end}`} className="ag-free" style={{ top: y(start) + 2, height: Math.max(8, y(band.end) - y(start) - 4) }}>
                        {y(band.end) - y(start) >= 30 ? <span>Libero</span> : null}
                      </div>
                    );
                  })}
                {(() => {
                  const shown = visible.filter((event) => event.date === dateStr && event.end > fromHour * 60);
                  const strips = waitStrips(shown);
                  const dayEvents = shown.filter((event) => !strips.has(event.key));
                  const stripEvents = shown.filter((event) => strips.has(event.key));
                  const stripPx = narrowWeek ? 8 : 12;
                  // Posto a destra lasciato alle strisce che toccano il lavoro.
                  const reserveFor = (event: AgendaGridEvent) =>
                    stripEvents.filter((strip) => strip.start < event.end && strip.end > event.start).length * (stripPx + 2);
                  // Altezza minima del riquadro (26 px) in minuti, così due impegni brevi vicini non si coprono.
                  const stackOf = stackSameBand(dayEvents, (event) => (y(event.end) - y(Math.max(event.start, fromHour * 60))) / STACK_MIN_ROW_PX, routeOrders[dateStr]);
                  // Una pila di lavori con la stessa fascia occupa una sola corsia, col posto del primo.
                  const lanesOf = layoutLanes(
                    dayEvents.filter((event) => (stackOf.get(event.key)?.index ?? 0) === 0),
                    Math.ceil(((26 + 4) / HOUR_PX) * 60),
                  );
                  const stripButtons = stripEvents.map((event, index) => {
                    const start = Math.max(event.start, fromHour * 60);
                    return (
                      <button
                        key={event.key}
                        type="button"
                        className={`ag-ev ${event.kind} strip${event.key === selectedKey ? " selected" : ""}`}
                        title={`${event.title}, ${eventTime(event)}`}
                        style={{ top: y(start) + 2, height: Math.max(26, y(event.end) - y(start) - 4), right: (narrowWeek ? 2 : 4) + index * (stripPx + 2), width: stripPx, left: "auto" }}
                        onClick={narrowWeek ? () => setPeek(event) : event.onPress}
                      >
                        <span className="sr-only">
                          {event.title}, {eventTime(event)}, {event.label}, nella stessa fascia di un altro impegno
                        </span>
                      </button>
                    );
                  });
                  return [...stripButtons, ...dayEvents.map((event) => {
                    const stack = stackOf.get(event.key) ?? null;
                    const bandStart = Math.max(event.start, fromHour * 60);
                    const bandHeight = Math.max(26, y(event.end) - y(bandStart) - 4);
                    // In pila ogni lavoro ha una riga della fascia, uno sotto l'altro.
                    const rowHeight = stack ? (bandHeight + 4) / stack.count : 0;
                    const top = stack ? y(bandStart) + 2 + stack.index * rowHeight : y(bandStart) + 2;
                    const blockHeight = stack ? rowHeight - 4 : bandHeight;
                    const { lane, lanes } = lanesOf.get(stack?.leaderKey ?? event.key) ?? { lane: 0, lanes: 1 };
                    const side = narrowWeek ? 3 : 5;
                    const gap = narrowWeek ? 1 : 3;
                    // Nella Settimana del telefono due corsie sono troppo strette per l'ora: restano le strisce colorate.
                    const tight = narrowWeek && lanes > 1;
                    const reserve = reserveFor(event);
                    return (
                      <button
                        key={event.key}
                        type="button"
                        className={`ag-ev ${event.kind}${narrowWeek ? " narrow" : ""}${tight ? " tight" : ""}${lanes > 1 ? " shared" : ""}${stack ? " stacked" : ""}${event.conflict ? " conflict" : ""}${event.key === selectedKey ? " selected" : ""}`}
                        style={{
                          top,
                          height: blockHeight,
                          ...(lanes > 1
                            ? {
                                left: `calc(${side}px + (100% - ${side * 2 + reserve}px) * ${lane} / ${lanes})`,
                                width: `calc((100% - ${side * 2 + reserve}px) / ${lanes} - ${lane < lanes - 1 ? gap : 0}px)`,
                                right: "auto",
                              }
                            : reserve > 0
                              ? { right: side + reserve }
                              : null),
                        }}
                        onClick={narrowWeek ? () => setPeek(event) : event.onPress}
                      >
                        {tight && !(stack && lanes === 1) ? (
                          <span className="sr-only">
                            {event.title}, {eventTime(event)}
                          </span>
                        ) : narrowWeek && stack ? (
                          // In pila tutti hanno la stessa ora: al posto dell'ora l'inizio del nome.
                          <>
                            <span className="sr-only">
                              {event.title}, {eventTime(event)}
                            </span>
                            <b aria-hidden="true">{event.title}</b>
                          </>
                        ) : narrowWeek ? (
                          // Settimana sul telefono: colonne troppo strette per il nome, si vede l'ora d'inizio.
                          // Il lettore di schermo legge ancora nome e orario completo.
                          <>
                            <span className="sr-only">
                              {event.title}, {eventTime(event)}
                            </span>
                            <b aria-hidden="true">
                              {event.recurring ? <Repeat className="ag-ev-repeat" size={10} strokeWidth={2.5} /> : null}
                              {minutesToLabel(event.start)}
                              {event.move ? <span className="ag-ev-move-dot" /> : null}
                            </b>
                          </>
                        ) : (
                          <>
                            {/* Il nome letto dal lettore di schermo parte dal testo visibile (WCAG 2.5.3, A3 di §309). */}
                            <b>
                              {event.recurring ? <Repeat className="ag-ev-repeat" size={11} strokeWidth={2.5} aria-hidden /> : null}
                              {event.title}
                            </b>
                            {stack ? (
                              // In pila l'orario è uguale per tutti: si legge la città e il lavoro.
                              <span>
                                <span className="sr-only">
                                  , {eventTime(event)}
                                  {blockHeight >= 40 && event.detail && event.detail !== event.label ? ", " : ""}
                                </span>
                                {blockHeight >= 40 && event.detail !== event.label ? event.detail : null}
                              </span>
                            ) : blockHeight >= 40 ? (
                              <span>
                                <span className="sr-only">, </span>
                                {eventTime(event)}
                                {blockHeight > 60 && event.detail ? ` · ${event.detail}` : ""}
                              </span>
                            ) : (
                              <span className="sr-only">
                                , {eventTime(event)}
                              </span>
                            )}
                            {event.move && blockHeight >= 40 ? (
                              <span className="today-move is-asked ag-ev-move" aria-hidden="true">
                                {event.move === "withdrawn" ? "Ci ha ripensato" : event.move === "interrupt" ? "Interrompere" : event.move === "skip" ? "Un giorno" : "Spostamento"}
                                <small>{event.move === "withdrawn" ? "scrivi la parte fatta" : event.move === "interrupt" ? "lo chiede il cliente" : event.move === "skip" ? "il cliente non c'è" : event.move === "asked" ? "dal cliente" : "da te"}</small>
                              </span>
                            ) : null}
                          </>
                        )}
                        <span className="sr-only">
                          {event.move ? `, ${moveLabel(event.move)}` : ""}
                          , {event.label}
                          {event.recurring ? ", lavoro ricorrente" : ""}
                          {event.conflict
                            ? ", sovrapposto: più lavori dei posti della fascia"
                            : stack
                              ? `, ${stack.index + 1} di ${stack.count} nella stessa fascia`
                              : lanes > 1
                                ? ", nella stessa fascia di un altro impegno"
                                : ""}
                        </span>
                      </button>
                    );
                  })];
                })()}
              </div>
            );
          })}
          {showsToday && nowMinutes >= fromHour * 60 && nowMinutes <= toHour * 60 ? (
            <div
              className="ag-now"
              style={{
                top: y(nowMinutes),
                left: `calc(52px + (100% - 52px) * ${dateStrs.indexOf(todayStr)} / ${days.length})`,
                width: `calc((100% - 52px) / ${days.length})`,
              }}
              aria-hidden
            />
          ) : null}
        </div>
      </div>
      {/* Cambiando settimana il foglio sparisce. */}
      {peek && dateStrs.includes(peek.date) ? (
        <div className="ag-peek" role="dialog" aria-modal="false" aria-labelledby="ag-peek-title">
          <div className="ag-peek-text">
            <b id="ag-peek-title">{peek.title}</b>
            <span>{eventTime(peek)}</span>
            {peek.detail && peek.detail !== peek.label ? <span>{peek.detail}</span> : null}
            {peek.place ? <span>{peek.place}</span> : null}
            {peek.move ? <span className="today-move is-asked">{moveLabel(peek.move)}</span> : null}
            <span className="ag-peek-label">{peek.label}</span>
          </div>
          <div className="ag-peek-actions">
            <button
              ref={peekOpenRef}
              type="button"
              className="ag-peek-open"
              onClick={() => {
                const event = peek;
                setPeek(null);
                event.onPress();
              }}
            >
              Apri
            </button>
            <button type="button" className="ag-peek-close" aria-label="Chiudi" onClick={() => setPeek(null)}>
              ×
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
