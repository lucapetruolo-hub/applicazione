import { careTimeLabel } from "./careJobs";

/**
 * Orari degli appuntamenti (docs/CHANGELOG.md §287). `Booking.scheduledAt`,
 * `Quote.estimatedStartDate`, `ExternalJob.scheduledAt` e le fasce
 * dell'agenda sono salvati come ora "di parete" italiana scritta in UTC: un
 * lavoro alle 09:00 è `...T09:00:00.000Z`, d'estate come d'inverno. Si
 * mostrano quindi sempre in UTC, mai nel fuso del browser (che li sposterebbe
 * di un'ora o due). Per confrontarli con "adesso" si usa `wallClockNow()`,
 * l'ora italiana di questo momento scritta allo stesso modo.
 */

type DateLike = Date | string;

const TIME = new Intl.DateTimeFormat("it-IT", { timeZone: "UTC", hour: "2-digit", minute: "2-digit" });
const ROME_PARTS = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Rome",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

function toDate(value: DateLike): Date {
  return value instanceof Date ? value : new Date(value);
}

/** "09:00" */
export function formatAppointmentTime(value: DateLike): string {
  return TIME.format(toDate(value));
}

/** "09:00–13:00", o solo "09:00" senza fine. */
export function formatAppointmentTimeRange(start: DateLike, end?: DateLike | null): string {
  // La sera "fino a mezzanotte" finisce alle 23:59: si legge 24:00 (Luca 17/12/2026).
  return end ? `${formatAppointmentTime(start)}–${careTimeLabel(formatAppointmentTime(end))}` : formatAppointmentTime(start);
}

/** Giorno dell'appuntamento con le opzioni di `toLocaleDateString` (fuso fisso). */
export function formatAppointmentDate(value: DateLike, options: Omit<Intl.DateTimeFormatOptions, "timeZone">): string {
  return toDate(value).toLocaleDateString("it-IT", { ...options, timeZone: "UTC" });
}

/** L'ora italiana di `now` scritta come ora di parete in UTC, per confrontarla con gli appuntamenti. */
export function wallClockNow(now: Date = new Date()): Date {
  const parts = Object.fromEntries(ROME_PARTS.formatToParts(now).map((p) => [p.type, p.value]));
  return new Date(
    Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second)),
  );
}

/** Mezzanotte del giorno di oggi in Italia, nella stessa convenzione. */
export function wallClockToday(now: Date = new Date()): Date {
  const today = wallClockNow(now);
  today.setUTCHours(0, 0, 0, 0);
  return today;
}

const DAY_MONTH = new Intl.DateTimeFormat("it-IT", { timeZone: "UTC", day: "numeric", month: "long" });
const DAY_ONLY = new Intl.DateTimeFormat("it-IT", { timeZone: "UTC", day: "numeric" });

/**
 * Giorni di un lavoro su più giorni (docs/CHANGELOG.md §310): "dal 4 al 6
 * novembre", "dal 30 ottobre al 2 novembre"; `null` se dura un giorno solo.
 */
export function formatJobDays(start: DateLike, end?: DateLike | null, skipped?: readonly string[] | null): string | null {
  const range = formatJobDayRange(start, end);
  if (!range || !skipped || skipped.length === 0) return range;
  // Giorni saltati (docs/changelog/2026-12-09-lavori-piu-giorni-giorni-a-scelta.md):
  // "dal 4 al 12 dicembre, sabato e domenica esclusi" o "..., tranne il 9".
  const isWeekend = (date: string) => {
    const day = new Date(`${date}T12:00:00.000Z`).getUTCDay();
    return day === 0 || day === 6;
  };
  // Tutti i sabati e le domeniche del lavoro saltati: si dice in breve, e a parte gli altri giorni.
  const first = toDate(start).toISOString().slice(0, 10);
  const last = new Date(toDate(end!).getTime() - 1).toISOString().slice(0, 10);
  const weekends: string[] = [];
  for (let day = first; day <= last; day = new Date(Date.parse(`${day}T12:00:00.000Z`) + 86_400_000).toISOString().slice(0, 10)) {
    if (isWeekend(day)) weekends.push(day);
  }
  const allWeekends = weekends.length > 0 && weekends.every((day) => skipped.includes(day));
  // Solo i giorni dentro il lavoro: uno interrotto prima finisce prima di un
  // giorno saltato ("dal 16 al 17, tranne il 19", seconda prova alla cieca del 18/12/2026).
  const inside = skipped.filter((date) => date >= first && date <= last);
  const others = allWeekends ? inside.filter((date) => !isWeekend(date)) : inside;
  const days = others.map((date) => DAY_ONLY.format(new Date(`${date}T12:00:00.000Z`)));
  const except = days.length === 0 ? "" : `, tranne ${days.length === 1 ? `${/^(8|11)\b/.test(days[0]!) ? "l'" : "il "}${days[0]}` : `i giorni ${days.slice(0, -1).join(", ")} e ${days.at(-1)}`}`;
  return `${range}${except}${allWeekends ? ", sabato e domenica esclusi" : ""}`;
}

function formatJobDayRange(start: DateLike, end?: DateLike | null): string | null {
  if (!end) return null;
  const startDate = toDate(start);
  const endDate = toDate(end);
  if (!(endDate.getTime() > startDate.getTime())) return null;
  const last = new Date(endDate.getTime() - 1);
  const first = startDate.toISOString().slice(0, 10);
  if (first === last.toISOString().slice(0, 10)) return null;
  const sameMonth = first.slice(0, 7) === last.toISOString().slice(0, 7);
  return `dal ${sameMonth ? DAY_ONLY.format(startDate) : DAY_MONTH.format(startDate)} al ${DAY_MONTH.format(last)}`;
}

/** Quanti giorni dura un lavoro (1 se finisce lo stesso giorno). */
export function jobDayCount(start: DateLike, end?: DateLike | null, skipped?: readonly string[] | null): number {
  const span = jobSpanDays(start, end);
  return span > 2 && skipped ? Math.max(2, span - new Set(skipped).size) : span;
}

/** Giorni di calendario dal primo all'ultimo, saltati compresi. */
export function jobSpanDays(start: DateLike, end?: DateLike | null): number {
  if (!end) return 1;
  const startDay = Date.parse(toDate(start).toISOString().slice(0, 10));
  const endDate = toDate(end);
  if (!(endDate.getTime() > toDate(start).getTime())) return 1;
  const lastDay = Date.parse(new Date(endDate.getTime() - 1).toISOString().slice(0, 10));
  return Math.round((lastDay - startDay) / 86_400_000) + 1;
}

/**
 * Momento dell'appuntamento visto dal cliente (docs/CHANGELOG.md §346): la
 * scheda del lavoro accettato cambia la riga in cima e il pulsante
 * principale a seconda di quanto manca. `onTheWayAt` è l'ora vera in cui il
 * professionista ha premuto "Sto arrivando" (non un'ora di parete).
 */
export type AppointmentMoment =
  | { kind: "days"; days: number }
  | { kind: "tomorrow" }
  | { kind: "today" }
  | { kind: "onTheWay"; since: string }
  | { kind: "inProgress" }
  | { kind: "over" };

/**
 * "Sto arrivando" già premuto oggi: in un lavoro su più giorni l'avviso vale
 * per un giorno solo, e il giorno dopo il pulsante torna
 * (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md).
 */
export function onTheWaySentToday(onTheWayAt: DateLike | null | undefined, now: Date = new Date()): boolean {
  if (!onTheWayAt) return false;
  return wallClockNow(toDate(onTheWayAt)).toISOString().slice(0, 10) === wallClockToday(now).toISOString().slice(0, 10);
}

/** Per quanto resta in cima "sta arrivando" dopo l'avviso. */
const ON_THE_WAY_MS = 3 * 60 * 60 * 1000;

export function appointmentMoment(start: DateLike, end: DateLike | null | undefined, onTheWayAt: DateLike | null | undefined, now: Date = new Date()): AppointmentMoment {
  const wallNow = wallClockNow(now);
  const startDate = toDate(start);
  // Senza fine nota l'appuntamento dura un'ora, come nel calendario.
  const endDate = end && toDate(end).getTime() > startDate.getTime() ? toDate(end) : new Date(startDate.getTime() + 60 * 60 * 1000);
  if (wallNow.getTime() >= endDate.getTime()) return { kind: "over" };
  if (onTheWayAt && now.getTime() - toDate(onTheWayAt).getTime() < ON_THE_WAY_MS) {
    return { kind: "onTheWay", since: formatAppointmentTime(wallClockNow(toDate(onTheWayAt))) };
  }
  if (wallNow.getTime() >= startDate.getTime()) return { kind: "inProgress" };
  const days = Math.round((Date.parse(startDate.toISOString().slice(0, 10)) - wallClockToday(now).getTime()) / 86_400_000);
  if (days <= 0) return { kind: "today" };
  if (days === 1) return { kind: "tomorrow" };
  return { kind: "days", days };
}

/**
 * Momento di un lavoro visto dal cliente: nessuno per un annullato, "finito"
 * appena il professionista lo chiude (anche interrotto o prima dell'ora di
 * fine). Prima un lavoro interrotto alle 10 restava "In corso" fino all'ora di
 * fine scritta (giro delle novità del 17/12/2026,
 * docs/changelog/2026-12-17-errori-giro-novita.md).
 */
export function bookingMoment(
  booking: { status: string; scheduledAt: DateLike; scheduledEndAt?: DateLike | null; onTheWayAt?: DateLike | null },
  now: Date = new Date(),
): AppointmentMoment | null {
  if (booking.status === "CANCELED" || booking.status === "NO_SHOW") return null;
  if (booking.status === "COMPLETED") return { kind: "over" };
  return appointmentMoment(booking.scheduledAt, booking.scheduledEndAt, booking.onTheWayAt, now);
}

const HOUR_MS = 60 * 60 * 1000;

/**
 * Le 23:00 italiane del giorno di `from`, o del giorno dopo se `from` è già più tardi: un momento vero (non
 * un'ora di parete). Per gli addebiti da soli sulla carta (Luca 22/12/2026,
 * docs/changelog/2026-12-22-addebito-a-fine-giornata.md): le email e la scheda scrivono solo il giorno, quindi
 * l'addebito non deve partire prima che quel giorno sia finito. Prima partiva all'ora esatta dopo le 48 ore
 * ("giovedì alle 07:01", che ai lettori sembrava strano).
 */
export function endOfItalianDayFrom(from: Date, endHour = 23): Date {
  const offsetAt = (instant: number): number => Math.round((wallClockNow(new Date(instant)).getTime() - instant) / 60000) * 60000;
  const wall = from.getTime() + offsetAt(from.getTime());
  const day = new Date(wall);
  let end = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), endHour, 0, 0);
  if (wall > end) end += 24 * HOUR_MS;
  // L'ora legale può cambiare tra `from` e la fine del giorno: lo scarto si riprende in quel momento.
  return new Date(end - offsetAt(end - offsetAt(end)));
}

/** "giovedì 24 dicembre" in ora italiana, per un momento vero (non un'ora di parete). */
export function formatItalianDay(value: DateLike): string {
  return toDate(value).toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Rome" });
}

/**
 * "giovedì 24 dicembre alle 23": quando parte un addebito da solo (`endOfItalianDayFrom`). Il solo giorno, e poi
 * "a fine giornata", lasciavano il dubbio se quel giorno fosse compreso e fino a che ora (due giri di prova alla
 * cieca del 22/12/2026); un'ora tonda non sembra strana come "alle 07:01".
 */
export function formatAutoChargeDay(value: DateLike): string {
  const date = toDate(value);
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Europe/Rome" }).format(date));
  return `${formatItalianDay(date)} alle ${hour}`;
}
