/**
 * Numeri delle segnalazioni sul lavoro in Admin → Andamento, ultimi 90 giorni
 * dal lancio (docs/changelog/2026-12-10-tempi-segnalazioni-migliorie.md).
 * Solo conteggi, mai chi è la persona. Le soglie dicono quando guardarci.
 */
import { jobIssueDecisionDueAt } from "./jobIssues";

export const JOB_ISSUE_STATS_DAYS = 90;
/** Oltre questa quota passate al nostro team, la chat non funziona: i professionisti rispondono poco. */
export const JOB_ISSUE_TEAM_SHARE_WARN = 0.3;
/** Oltre questa quota di ricorsi accolti, le decisioni sono da rivedere. */
export const JOB_ISSUE_APPEAL_ACCEPTED_WARN = 0.2;

export type JobIssueStatsRow = {
  status: string;
  escalatedAt: Date | null;
  professionalRespondedAt: Date | null;
  infoRespondedAt: Date | null;
  clientInfoRespondedAt: Date | null;
  resolvedAt: Date | null;
  resolvedByUserId: string | null;
  autoDecision: string | null;
  appealedAt: Date | null;
  appealDecision: string | null;
};

export type JobIssueSignal = "GREEN" | "YELLOW" | "RED";

export type JobIssueStats = {
  days: number;
  reported: number;
  /** Chiuse in chat con "Abbiamo risolto". */
  resolvedInChat: number;
  /** Passate al nostro team (dal cliente, perché il professionista non ha risposto, o per account chiuso). */
  toTeam: number;
  upheld: number;
  rejected: number;
  /** Decise in automatico perché il professionista non ha risposto in tempo. */
  autoDecided: number;
  /** Decise da una persona del team. */
  decidedByAdmin: number;
  /** Decise da una persona dopo la scadenza promessa (2 giorni lavorativi). */
  lateDecisions: number;
  appeals: number;
  appealsAccepted: number;
  signals: { team: JobIssueSignal; late: JobIssueSignal; appeals: JobIssueSignal };
};

export function jobIssueStats(rows: readonly JobIssueStatsRow[]): JobIssueStats {
  const reported = rows.length;
  const resolvedInChat = rows.filter((r) => r.status === "RESOLVED" && !r.escalatedAt).length;
  const toTeam = rows.filter((r) => r.escalatedAt).length;
  const upheld = rows.filter((r) => r.status === "UPHELD").length;
  const rejected = rows.filter((r) => r.status === "REJECTED").length;
  const autoDecided = rows.filter((r) => r.autoDecision).length;
  const byAdmin = rows.filter((r) => r.resolvedByUserId && r.escalatedAt && r.resolvedAt && (r.status === "UPHELD" || r.status === "REJECTED"));
  const lateDecisions = byAdmin.filter((r) => {
    const ready = Math.max(r.escalatedAt!.getTime(), r.professionalRespondedAt?.getTime() ?? 0, r.infoRespondedAt?.getTime() ?? 0, r.clientInfoRespondedAt?.getTime() ?? 0);
    return r.resolvedAt!.getTime() > jobIssueDecisionDueAt(new Date(ready)).getTime();
  }).length;
  const appeals = rows.filter((r) => r.appealedAt).length;
  const appealsAccepted = rows.filter((r) => r.appealDecision === "ACCEPTED").length;
  const appealsDecided = rows.filter((r) => r.appealDecision).length;
  const share = (part: number, total: number) => (total > 0 ? part / total : 0);
  return {
    days: JOB_ISSUE_STATS_DAYS,
    reported,
    resolvedInChat,
    toTeam,
    upheld,
    rejected,
    autoDecided,
    decidedByAdmin: byAdmin.length,
    lateDecisions,
    appeals,
    appealsAccepted,
    signals: {
      team: share(toTeam, reported) > JOB_ISSUE_TEAM_SHARE_WARN ? "YELLOW" : "GREEN",
      // Una sola decisione in ritardo è già una promessa dei Termini non mantenuta.
      late: lateDecisions > 0 ? "RED" : "GREEN",
      appeals: share(appealsAccepted, appealsDecided) > JOB_ISSUE_APPEAL_ACCEPTED_WARN ? "YELLOW" : "GREEN",
    },
  };
}
