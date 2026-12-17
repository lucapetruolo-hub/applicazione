import { z } from "zod";
import "./zod";

/**
 * "Segnala un fatto grave" (proposta 6, Luca 17/12/2026,
 * docs/changelog/2026-12-17-segnala-un-fatto-grave.md): un fatto di sicurezza
 * durante un lavoro (una persona o un animale feriti, un animale perso, un
 * furto, un comportamento violento). Per tutti i mestieri, in evidenza per
 * Babysitter e Dogsitter. Prima il 112, poi una persona del nostro team esamina
 * entro 24 ore; se segnala il cliente, le richieste nuove del professionista
 * restano ferme fino alla decisione (al massimo `SERIOUS_INCIDENT_HOLD_DAYS`).
 */
export const SERIOUS_INCIDENT_KINDS = [
  { value: "HURT", label: "Una persona si è fatta male" },
  { value: "ANIMAL", label: "Un animale si è perso, si è ferito o ha morso" },
  { value: "THEFT", label: "Un furto o un danno voluto" },
  { value: "VIOLENCE", label: "Violenza, molestie o minacce" },
  { value: "OTHER", label: "Un altro fatto grave" },
] as const;
export type SeriousIncidentKind = (typeof SERIOUS_INCIDENT_KINDS)[number]["value"];

/** Ore entro cui una persona del nostro team esamina la segnalazione (promessa scritta nei testi). */
export const SERIOUS_INCIDENT_REVIEW_HOURS = 24;
/** Entro quanti giorni dal lavoro si segnala (dopo, dalla pagina Contatti). */
export const SERIOUS_INCIDENT_REPORT_DAYS = 30;
/** Tetto delle richieste ferme se la decisione tardasse: poi ripartono da sole. */
export const SERIOUS_INCIDENT_HOLD_DAYS = 7;

/** Inizio del motivo salvato sulla segnalazione: la distingue dalle altre (cercato con startsWith, non cambiarlo). */
export const SERIOUS_INCIDENT_REPORT_PREFIX = "Fatto grave: ";

export function seriousIncidentLabel(kind: string): string {
  return SERIOUS_INCIDENT_KINDS.find((item) => item.value === kind)?.label ?? kind;
}

export function isSeriousIncidentReason(reason: string | null | undefined): boolean {
  return Boolean(reason?.startsWith(SERIOUS_INCIDENT_REPORT_PREFIX));
}

/** Fine delle richieste ferme per una segnalazione arrivata adesso. */
export function seriousIncidentHoldUntil(now: Date): Date {
  return new Date(now.getTime() + SERIOUS_INCIDENT_HOLD_DAYS * 24 * 60 * 60_000);
}

export const SERIOUS_INCIDENT_GOOD_FAITH_MISSING = "Conferma che racconti i fatti come li ricordi.";

export const reportSeriousIncidentSchema = z.object({
  kind: z.enum(SERIOUS_INCIDENT_KINDS.map((item) => item.value) as [SeriousIncidentKind, ...SeriousIncidentKind[]]),
  description: z.string().trim().min(20, "Racconta cosa è successo (almeno 20 caratteri).").max(2000),
  goodFaith: z.literal(true, { message: SERIOUS_INCIDENT_GOOD_FAITH_MISSING }),
});
export type ReportSeriousIncidentInput = z.infer<typeof reportSeriousIncidentSchema>;

/**
 * Si può segnalare un fatto grave su un lavoro fissato da un'ora prima dell'inizio
 * (si arriva prima) fino a `SERIOUS_INCIDENT_REPORT_DAYS` giorni dopo.
 */
export function seriousIncidentReportable(booking: { status: string; scheduledAt: Date | string }, now: Date): boolean {
  if (booking.status === "PENDING") return false;
  const start = new Date(booking.scheduledAt).getTime();
  return start - now.getTime() <= 60 * 60_000 && now.getTime() - start <= SERIOUS_INCIDENT_REPORT_DAYS * 24 * 60 * 60_000;
}

/**
 * Admin "Da fare" (Luca 17/12/2026, docs/changelog/2026-12-17-mestieri-di-cura-migliorie.md):
 * un fatto grave ha la scadenza di 24 ore dalla segnalazione; passata, va in
 * cima in rosso finché qualcuno non decide.
 */
export function seriousIncidentDue(createdAt: Date, now: Date = new Date()): { dueAt: Date; overdue: boolean } {
  const dueAt = new Date(createdAt.getTime() + SERIOUS_INCIDENT_REVIEW_HOURS * 3_600_000);
  return { dueAt, overdue: now.getTime() > dueAt.getTime() };
}
