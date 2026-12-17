import type { Prisma, PrismaClient } from "@professionisti/database";
import { jobDayIntervals, spansMultipleDays } from "@professionisti/shared";
import { slotAppliesOnDate } from "../common/availability.util";

/**
 * Impegni del professionista nell'agenda (docs/CHANGELOG.md §310): le
 * prenotazioni e i lavori presi fuori dalla piattaforma. Servono a decidere
 * quali fasce sono ancora libere per i clienti e se un nuovo lavoro si
 * sovrappone a uno già preso.
 *
 * Prima contava solo l'ora di inizio della prenotazione (un lavoro 09-12
 * lasciava libera la fascia 10-11) e i lavori esterni non contavano (D2 e
 * D3 della verifica, §309).
 *
 * Un lavoro su più giorni occupa gli orari di ognuno dei suoi giorni, se il
 * professionista tiene acceso "I lavori di più giorni occupano i miei orari"
 * (di serie, decisione di Luca del 9/12,
 * docs/changelog/2026-12-10-lavori-piu-giorni-agenda-occupata.md). Spento,
 * come prima (§310): compare in agenda ogni giorno ma non occupa nulla.
 * `loadCommitments` lo divide già in un impegno per giorno.
 */
export type Commitment = {
  scheduledAt: Date;
  scheduledEndAt?: Date | null;
  /** Modalità della prenotazione; un lavoro esterno occupa ogni modalità. */
  serviceMode?: string | null;
  external?: boolean;
};

/** Stati delle prenotazioni che occupano l'agenda: un annullamento libera la fascia da solo. */
export const AGENDA_BOOKING_STATUSES = ["PENDING", "CONFIRMED", "COMPLETED"] as const;
const AGENDA_EXTERNAL_STATUSES = ["SCHEDULED", "COMPLETED"] as const;

/**
 * Due impegni si sovrappongono se hanno un momento in comune. Senza orario
 * di fine (o con una fine non dopo l'inizio) l'impegno è un solo istante:
 * occupa l'intervallo in cui cade il suo inizio, come prima di §310.
 */
export function commitmentsOverlap(aStart: Date, aEnd: Date | null | undefined, bStart: Date, bEnd: Date | null | undefined): boolean {
  const as = aStart.getTime();
  const bs = bStart.getTime();
  const ae = aEnd && aEnd.getTime() > as ? aEnd.getTime() : as;
  const be = bEnd && bEnd.getTime() > bs ? bEnd.getTime() : bs;
  if (as === bs) return true;
  if (as < bs) return bs < ae;
  return as < be;
}

function occupies(commitment: Commitment, mode: "HOME" | "ONLINE" | undefined): boolean {
  if (spansMultipleDays(commitment.scheduledAt, commitment.scheduledEndAt)) return false;
  return !mode || commitment.external === true || commitment.serviceMode === mode;
}

/**
 * Quanti impegni toccano questa data+fascia: un lavoro lungo occupa tutte
 * le fasce che attraversa.
 *
 * `mode` opzionale: conta solo le prenotazioni di quel tipo, perché la
 * capienza a domicilio e online è indipendente (CLAUDE.md §22); i lavori
 * esterni contano sempre.
 */
export function countBookingsInSlot(commitments: Commitment[], dateStr: string, startTime: string, endTime: string, mode?: "HOME" | "ONLINE"): number {
  const slotStart = new Date(`${dateStr}T${startTime}:00.000Z`);
  const slotEnd = new Date(`${dateStr}T${endTime}:00.000Z`);
  return commitments.filter((c) => occupies(c, mode) && commitmentsOverlap(slotStart, slotEnd, c.scheduledAt, c.scheduledEndAt)).length;
}

/** Quanti impegni si sovrappongono a un nuovo lavoro di quella modalità; nessuno se il nuovo lavoro dura più giorni. */
export function countOverlapping(commitments: Commitment[], start: Date, end: Date | null | undefined, mode: "HOME" | "ONLINE" | null | undefined): number {
  if (spansMultipleDays(start, end)) return 0;
  return commitments.filter((c) => occupies(c, mode ?? undefined) && commitmentsOverlap(start, end, c.scheduledAt, c.scheduledEndAt)).length;
}

type Db = PrismaClient | Prisma.TransactionClient;

/** Filtro Prisma per prenotazioni e lavori esterni che toccano [from, to), anche iniziati prima (lavori su più giorni). */
export function touchingWindow(from: Date, to: Date) {
  return { scheduledAt: { lt: to }, OR: [{ scheduledAt: { gte: from } }, { scheduledEndAt: { gt: from } }] };
}

/**
 * Quanti lavori di quella modalità il professionista accetta insieme
 * all'ora di inizio: la capienza della fascia dell'agenda in cui cade,
 * altrimenti uno (CLAUDE.md §22).
 */
export async function capacityAt(db: Db, professionalProfileId: string, start: Date, mode: "HOME" | "ONLINE" | null | undefined): Promise<number> {
  const day = new Date(start);
  day.setUTCHours(0, 0, 0, 0);
  const time = start.toISOString().slice(11, 16);
  const slots = await db.availabilitySlot.findMany({
    where: { professionalProfileId, OR: [{ date: day }, { date: null, dayOfWeek: day.getUTCDay() }] },
    select: { dayOfWeek: true, date: true, startTime: true, endTime: true, homeMaxBookings: true, onlineMaxBookings: true },
  });
  const slot = slots.find((s) => slotAppliesOnDate(s, day) && time >= s.startTime && time < s.endTime);
  return (mode === "ONLINE" ? slot?.onlineMaxBookings : slot?.homeMaxBookings) ?? 1;
}

/**
 * Impegni dei professionisti che toccano [from, to), compresi quelli
 * iniziati prima di `from` e non ancora finiti.
 */
export async function loadCommitments(db: Db, professionalProfileIds: string[], from: Date, to: Date): Promise<Map<string, Commitment[]>> {
  const window = touchingWindow(from, to);
  const [bookings, externalJobs] = await Promise.all([
    db.booking.findMany({
      where: { professionalProfileId: { in: professionalProfileIds }, status: { in: [...AGENDA_BOOKING_STATUSES] }, ...window },
      select: { professionalProfileId: true, scheduledAt: true, scheduledEndAt: true, serviceMode: true, skippedDays: true },
    }),
    db.externalJob.findMany({
      where: { professionalProfileId: { in: professionalProfileIds }, status: { in: [...AGENDA_EXTERNAL_STATUSES] }, ...window },
      select: { professionalProfileId: true, scheduledAt: true, scheduledEndAt: true },
    }),
  ]);
  const result = new Map<string, Commitment[]>();
  const add = (profileId: string, commitment: Commitment) => {
    const list = result.get(profileId) ?? [];
    list.push(commitment);
    result.set(profileId, list);
  };
  // Chi tiene acceso "I lavori di più giorni occupano i miei orari": un impegno per giorno, stesso orario.
  // Solo se c'è un lavoro su più giorni: di solito nessuna lettura in più.
  const multiDayOwners = [
    ...new Set(
      [...bookings.filter((b) => spansMultipleDays(b.scheduledAt, b.scheduledEndAt, b.skippedDays)), ...externalJobs.filter((j) => spansMultipleDays(j.scheduledAt, j.scheduledEndAt))].map(
        (row) => row.professionalProfileId,
      ),
    ),
  ];
  const blocking = new Set(
    multiDayOwners.length === 0
      ? []
      : (
          await db.professionalProfile.findMany({
            where: { id: { in: multiDayOwners }, multiDayJobsBlockAgenda: true },
            select: { id: true },
          })
        ).map((profile) => profile.id),
  );
  const addEachDay = (profileId: string, commitment: Commitment, skipped: readonly string[] = []) => {
    if (!blocking.has(profileId) || !spansMultipleDays(commitment.scheduledAt, commitment.scheduledEndAt, skipped)) return add(profileId, commitment);
    for (const day of jobDayIntervals(commitment.scheduledAt, commitment.scheduledEndAt, skipped)) add(profileId, { ...commitment, scheduledAt: day.start, scheduledEndAt: day.end });
  };
  for (const { skippedDays, ...booking } of bookings) addEachDay(booking.professionalProfileId, booking, skippedDays);
  for (const job of externalJobs) addEachDay(job.professionalProfileId, { ...job, external: true });
  return result;
}

/**
 * Quanti impegni occupano già una fascia dell'agenda in una data: la stessa
 * regola dell'agenda mostrata al cliente (`countBookingsInSlot` su
 * `loadCommitments`). Una richiesta di preventivo non occupa la fascia, solo
 * un lavoro fissato o un lavoro esterno: prima l'invio contava anche le
 * richieste, perfino chiuse o annullate, e rifiutava all'ultimo passo una
 * fascia che l'agenda mostrava libera (giro delle novità del 17/12/2026,
 * docs/changelog/2026-12-17-errori-giro-novita.md).
 */
export async function takenInSlot(db: Db, professionalProfileId: string, date: Date, timeSlot: string, mode: "HOME" | "ONLINE"): Promise<number> {
  const [startTime = "", endTime = ""] = timeSlot.split("-");
  const dateStr = date.toISOString().slice(0, 10);
  const from = new Date(`${dateStr}T00:00:00.000Z`);
  const to = new Date(from.getTime() + 24 * 60 * 60 * 1000);
  const commitments = (await loadCommitments(db, [professionalProfileId], from, to)).get(professionalProfileId) ?? [];
  return countBookingsInSlot(commitments, dateStr, startTime, endTime, mode);
}

/**
 * Blocca l'agenda del professionista fino alla fine della transazione: due
 * accettazioni nello stesso istante passano una alla volta, e la seconda
 * vede il lavoro creato dalla prima (D1 e D4 della verifica, §309).
 */
export async function lockProfessionalAgenda(tx: Prisma.TransactionClient, professionalProfileId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`agenda:${professionalProfileId}`}))`;
}

/** Messaggio al cliente quando il professionista ha già un impegno a quell'ora. */
export const PROFESSIONAL_BUSY_MESSAGE = "Il professionista non è più libero a quell'ora: scrivigli in chat per scegliere un altro momento.";
