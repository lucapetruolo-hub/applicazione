import { z } from "zod";
import { CLIENT_TODO_EVENTS, CLIENT_TODO_KINDS } from "./clientToDo";
import "./zod";
import {
  BOARD_USE_ACTIONS,
  CHURN_REASONS,
  DEVICE_KINDS,
  PRICE_TOOL_STEP_KEYS,
  PROFILE_REQUEST_SOURCES,
  REQUEST_ORIGINS,
  REQUEST_STEP_KEYS,
  SUBMIT_FAILURE_KINDS,
  SUBMIT_FORM_KEYS,
} from "./siteStats";

// Schemi zod dell'andamento del sito, separati da siteStats.ts: le pagine
// pubbliche usano costanti di quel file (PROFILE_REQUEST_SOURCE_PARAM) e
// con gli schemi nello stesso file caricavano tutto zod
// (docs/changelog/2026-11-09-meno-javascript-comune.md).

export const churnReasonSchema = z.enum(CHURN_REASONS);

/** Motivo facoltativo quando si elimina l'account o si annulla l'abbonamento (§372). */
export const churnReasonBodySchema = z.object({ reason: churnReasonSchema.optional() }).default({});
export type ChurnReasonBody = z.infer<typeof churnReasonBodySchema>;

export const siteStepEventSchema = z.object({
  step: z.enum(REQUEST_STEP_KEYS),
  categorySlug: z.string().max(60).optional(),
  origin: z.enum(REQUEST_ORIGINS).optional(),
  /** Solo con origin PROFILE (§402). */
  source: z.enum(PROFILE_REQUEST_SOURCES).optional(),
  device: z.enum(DEVICE_KINDS).optional(),
});
export type SiteStepEvent = z.infer<typeof siteStepEventSchema>;

export const priceToolStepEventSchema = z.object({ step: z.enum(PRICE_TOOL_STEP_KEYS) });
export type PriceToolStepEvent = z.infer<typeof priceToolStepEventSchema>;

/** Una voce di "Tocca a te" mostrata, toccata o fatta (docs/changelog/2026-12-02-tocca-a-te-piu-professionisti.md). */
export const clientToDoUseEventSchema = z.object({ kind: z.enum(CLIENT_TODO_KINDS), event: z.enum(CLIENT_TODO_EVENTS) });
export type ClientToDoUseEvent = z.infer<typeof clientToDoUseEventSchema>;

/** Un'azione in "Lavori cercati" (docs/changelog/2026-11-20-misure-lavori-cercati.md). */
export const boardUseEventSchema = z.object({ action: z.enum(BOARD_USE_ACTIONS) });
export type BoardUseEvent = z.infer<typeof boardUseEventSchema>;

export const siteFailureEventSchema = z.object({
  form: z.enum(SUBMIT_FORM_KEYS),
  kind: z.enum(SUBMIT_FAILURE_KINDS),
});
export type SiteFailureEvent = z.infer<typeof siteFailureEventSchema>;

/** Profilo pubblico aperto, solo il dispositivo (§402). */
export const siteProfileViewEventSchema = z.object({ device: z.enum(DEVICE_KINDS) });
export type SiteProfileViewEvent = z.infer<typeof siteProfileViewEventSchema>;

/** "Ti è stata utile?" sotto una domanda frequente: l'id va controllato contro FAQ dall'API. */
export const faqFeedbackEventSchema = z.object({ faqId: z.string().regex(/^[a-z0-9-]{1,60}$/), helpful: z.boolean() });
export type FaqFeedbackEvent = z.infer<typeof faqFeedbackEventSchema>;

/**
 * "Non c'è il tuo lavoro? Scrivilo" sotto "Cerca il tuo lavoro"
 * (docs/changelog/2026-12-15-cerca-il-tuo-lavoro.md): una parola corta, contata
 * come le ricerche senza risultato (`recordUnknownJobSearch`), che si vede in
 * Admin solo se ripetuta in più giorni.
 */
export const missingJobEventSchema = z.object({ term: z.string().trim().min(3).max(40) });
export type MissingJobEvent = z.infer<typeof missingJobEventSchema>;

export const siteNoteSchema = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data non valida."),
  text: z.string().trim().min(2, "Scrivi la nota.").max(140, "Al massimo 140 caratteri."),
});
export type SiteNoteInput = z.infer<typeof siteNoteSchema>;

export const siteAdviceDoneSchema = z.object({
  key: z.string().trim().min(1).max(200),
  title: z.string().trim().min(1).max(300),
});
export type SiteAdviceDoneInput = z.infer<typeof siteAdviceDoneSchema>;
export const siteAdviceUndoSchema = z.object({ key: z.string().trim().min(1).max(200) });
export type SiteAdviceUndoInput = z.infer<typeof siteAdviceUndoSchema>;
