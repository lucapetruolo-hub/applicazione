import { addItalianWorkingDays, jobIssueWorkingDeadline } from "./jobIssues";

/**
 * Selfie o controllo a mano: quanti scelgono cosa e quanto lavoro porta il
 * controllo a mano (docs/changelog/2026-12-11-motivo-e-coda-verifica-a-mano.md).
 * Ultimi 90 giorni dal lancio, senza account di prova, in Andamento del sito.
 */
export const IDENTITY_STATS_DAYS = 90;

/** Giorni lavorativi promessi per il controllo a mano (MANUAL_REVIEW_TIME). */
export const MANUAL_REVIEW_WORKING_DAYS = 2;

export type IdentityStatsRow = {
  professionalProfileId: string;
  manualReview: boolean;
  status: "STARTED" | "PROCESSING" | "APPROVED" | "NEEDS_REVIEW" | "DECLINED" | "EXPIRED";
  createdAt: Date;
  decidedAt: Date | null;
};

type Way = { professionals: number; attempts: number; approved: number; declined: number };

export type IdentityVerificationStats = {
  days: number;
  /** Professionisti che hanno avviato almeno una verifica. */
  professionals: number;
  /** Chi ha scelto almeno una volta il controllo a mano. */
  manualProfessionals: number;
  selfie: Way;
  manual: Way & {
    /** In attesa di una persona adesso. */
    waiting: number;
    /** Decisi, o ancora in attesa, dopo i 2 giorni lavorativi dall'avvio. */
    late: number;
  };
  signals: { manualShare: "GREEN" | "YELLOW" | "RED"; late: "GREEN" | "RED" };
};

/** Sopra questa quota il controllo a mano diventa un lavoro fisso per l'Admin. */
export const MANUAL_SHARE_YELLOW = 0.1;
export const MANUAL_SHARE_RED = 0.25;

export function identityVerificationStats(rows: readonly IdentityStatsRow[], now: Date = new Date()): IdentityVerificationStats {
  const way = (manual: boolean): Way => {
    const list = rows.filter((r) => r.manualReview === manual);
    return {
      professionals: new Set(list.map((r) => r.professionalProfileId)).size,
      attempts: list.length,
      approved: list.filter((r) => r.status === "APPROVED").length,
      declined: list.filter((r) => r.status === "DECLINED").length,
    };
  };
  const manualRows = rows.filter((r) => r.manualReview);
  const late = manualRows.filter((r) => {
    if (r.status !== "NEEDS_REVIEW" && r.status !== "APPROVED" && r.status !== "DECLINED") return false;
    const due = jobIssueWorkingDeadline(addItalianWorkingDays(r.createdAt, MANUAL_REVIEW_WORKING_DAYS));
    const end = r.status === "NEEDS_REVIEW" ? now : r.decidedAt;
    return !!end && end.getTime() > due.getTime();
  }).length;
  const professionals = new Set(rows.map((r) => r.professionalProfileId)).size;
  const manualProfessionals = new Set(manualRows.map((r) => r.professionalProfileId)).size;
  const share = professionals > 0 ? manualProfessionals / professionals : 0;
  return {
    days: IDENTITY_STATS_DAYS,
    professionals,
    manualProfessionals,
    selfie: way(false),
    manual: { ...way(true), waiting: manualRows.filter((r) => r.status === "NEEDS_REVIEW").length, late },
    signals: {
      manualShare: share >= MANUAL_SHARE_RED ? "RED" : share >= MANUAL_SHARE_YELLOW ? "YELLOW" : "GREEN",
      late: late > 0 ? "RED" : "GREEN",
    },
  };
}
