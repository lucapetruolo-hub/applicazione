import { wallClockNow } from "./appointmentTime";
import { jobOccurrences } from "./agendaTools";


/**
 * Segnalazioni di un problema sul lavoro da parte del cliente (decisione
 * dell'utente del 29/09/2026, docs/CHANGELOG.md §164):
 * - "Il professionista non si è presentato": dall'orario di fine
 *   dell'appuntamento, entro 7 giorni, finché il cliente non ha confermato
 *   che il lavoro è terminato;
 * - "Il lavoro non è andato bene": dall'inizio dell'appuntamento, entro 7
 *   giorni dall'ultimo tra fine appuntamento e chiusura del professionista,
 *   finché il cliente non conferma che è terminato: la conferma vale come
 *   accettazione del lavoro (decisione di Luca del 30/10/2026, collaudo P-04,
 *   regola di Upwork e Fiverr). Così si segnala solo mentre i soldi online
 *   sono ancora fermi (ONLINE_RELEASE_DAYS) e un rimborso non tocca mai noi.
 * Una sola segnalazione per lavoro. Prima fase (§165, decisione
 * dell'utente): cliente e professionista provano a risolvere in chat
 * (`CHAT`); se si accordano la segnalazione si chiude (`RESOLVED`), se no il
 * cliente la passa al nostro team (`OPEN`), che decide. Una mancata
 * presentazione accolta abbassa l'affidabilità del professionista, e la
 * recensione si può lasciare dopo la chiusura.
 */

export const jobIssueTypes = ["NO_SHOW", "BAD_WORK"] as const;
export type JobIssueType = (typeof jobIssueTypes)[number];
export type JobIssueStatus = "CHAT" | "RESOLVED" | "OPEN" | "UPHELD" | "REJECTED" | "UNRESOLVED";

export const NO_SHOW_REPORT_DAYS = 7;
export const BAD_WORK_REPORT_DAYS = 7;
/**
 * Segnalazione dopo il termine (decisione di Luca del 30/10/2026): passati i
 * 7 giorni o dopo "Lavoro terminato" il cliente può ancora segnalare un lavoro
 * non andato bene per 2 anni (garanzia di legge sui beni installati, la più
 * lunga che di solito si applica), ma senza rimborso né decisione nostra: la
 * segnalazione resta tra le parti come con il pagamento diretto, e il
 * professionista resta tenuto alla garanzia di legge.
 */
export const JOB_ISSUE_LATE_DAYS = 730;
export const JOB_ISSUE_LATE_NOTE =
  "Sono passati i giorni per chiedere un rimborso dal sito: ti mettiamo in contatto con il professionista in chat. Per legge il professionista risponde comunque dei difetti del suo lavoro.";

export const JOB_ISSUE_LABEL: Record<JobIssueType, string> = {
  NO_SHOW: "Il professionista non si è presentato",
  BAD_WORK: "Il lavoro non è andato bene",
};

export const JOB_ISSUE_STATUS_LABEL: Record<JobIssueStatus, string> = {
  CHAT: "In chat con il professionista",
  RESOLVED: "Risolta con il professionista",
  OPEN: "In esame dal nostro team",
  UPHELD: "Accolta",
  REJECTED: "Respinta",
  UNRESOLVED: "Non risolta tra voi (pagamento diretto)",
};

/**
 * Controversie standard (decisioni dell'utente del 29/09/2026,
 * docs/CHANGELOG.md §167), sul modello della Garanzia dalla A alla Z di
 * Amazon adattato al nostro contesto, con le stesse tempistiche:
 * 1. contatto diretto in chat: il professionista ha 48 ore per rispondere e
 *    provare a risolvere; se non scrive, la segnalazione passa da sola al
 *    nostro team; se risponde ma non si trova un accordo, il cliente la
 *    passa al team;
 * 2. dal passaggio al team il professionista ha 72 ore per dare la sua
 *    versione con le prove: se non risponde, la segnalazione è accolta
 *    automaticamente;
 * 3. se servono altre informazioni, l'admin le chiede e il professionista ha
 *    72 ore per rispondere, altrimenti la segnalazione è accolta;
 * 4. con le prove complete l'admin decide entro 2 giorni lavorativi
 *    (decisione dell'utente; lavorativi dal 2/12/2026). Ogni scadenza che
 *    cade di notte si sposta alle 9 del mattino;
 * 5. contro una decisione "accolta" il professionista può fare ricorso entro
 *    30 giorni; lo esamina un admin diverso.
 */
export const JOB_ISSUE_PRO_REPLY_HOURS = 48;
export const JOB_ISSUE_EVIDENCE_HOURS = 72;
export const JOB_ISSUE_INFO_HOURS = 72;
/** La decisione si conta in giorni lavorativi (decisione di Luca del 2/12/2026). */
export const JOB_ISSUE_DECISION_WORKING_DAYS = 2;
export const JOB_ISSUE_APPEAL_DAYS = 30;
/** Finestra in cui si contano le segnalazioni accolte per le misure progressive. */
export const JOB_ISSUE_SANCTION_WINDOW_DAYS = 30;
/** Durata di abbassamento nel ranking e di blocco delle nuove richieste. */
export const JOB_ISSUE_SANCTION_DAYS = 14;

export type JobIssueEscalationReason = "CLIENT" | "PRO_NO_REPLY" | "CLIENT_ACCOUNT_CLOSED";
export const JOB_ISSUE_ESCALATION_LABEL: Record<JobIssueEscalationReason, string> = {
  CLIENT: "Il cliente ha indicato che non avete risolto",
  CLIENT_ACCOUNT_CLOSED: "Il cliente ha chiuso l'account mentre la chat era aperta",
  PRO_NO_REPLY: "Il professionista non ha risposto in chat entro 48 ore",
};

/** Decisione automatica a favore del cliente per mancata risposta del professionista. */
export type JobIssueAutoDecision = "NO_EVIDENCE" | "NO_INFO";
export const JOB_ISSUE_AUTO_DECISION_NOTE: Record<JobIssueAutoDecision, string> = {
  NO_EVIDENCE: `Il professionista non ha inviato la sua versione entro ${JOB_ISSUE_EVIDENCE_HOURS} ore dal passaggio al nostro team. La segnalazione è accolta automaticamente.`,
  NO_INFO: `Il professionista non ha inviato le informazioni richieste entro ${JOB_ISSUE_INFO_HOURS} ore. La segnalazione è accolta automaticamente.`,
};

/** Lavoro pagato online con Stripe (§168): ha la nostra assistenza e il rimborso se la segnalazione è accolta. */
export function jobPaidOnline(jobPayment: { paymentMethod: string } | null | undefined): boolean {
  return !!jobPayment && jobPayment.paymentMethod === "MANOVIA";
}

/** Misure progressive: 1ª accolta avvertimento, 2ª in 30 giorni più in basso, 3ª niente nuove richieste. */
/** Chi accoglie una segnalazione deve scegliere se applicare la conseguenza prevista. */
export const JOB_ISSUE_SANCTION_CHOICE_REQUIRED = "Scegli se applicare la conseguenza al professionista.";
export type JobIssueSanction = "WARNING" | "DEMOTED" | "BLOCKED";
export const JOB_ISSUE_SANCTION_LABEL: Record<JobIssueSanction, string> = {
  WARNING: "Avvertimento",
  DEMOTED: "Profilo più in basso nella ricerca e nello smistamento per 14 giorni",
  BLOCKED: "Nessuna nuova richiesta per 14 giorni",
};

export type JobIssueAppealDecision = "ACCEPTED" | "REJECTED";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/**
 * Scadenze che non finiscono di notte
 * (docs/changelog/2026-12-02-tempi-segnalazioni.md, decisione di Luca): una
 * scadenza che cade tra le 21 e le 8, ora italiana, si sposta alle 9 del
 * mattino. Nessuno perde una segnalazione perché dormiva.
 */
export const JOB_ISSUE_NIGHT_FROM_HOUR = 21;
export const JOB_ISSUE_NIGHT_UNTIL_HOUR = 8;
export const JOB_ISSUE_MORNING_HOUR = 9;

/** Differenza tra l'ora italiana e UTC in quel momento (1 o 2 ore). */
function romeOffsetMs(at: Date): number {
  return wallClockNow(at).getTime() - at.getTime();
}

/** Momento vero di un'ora italiana scritta come ora di parete in UTC. */
function fromRomeWallClock(wall: Date): Date {
  const guess = new Date(wall.getTime() - romeOffsetMs(wall));
  return new Date(wall.getTime() - romeOffsetMs(guess));
}

export function jobIssueDeadlineOutOfNight(due: Date): Date {
  const wall = wallClockNow(due);
  const hour = wall.getUTCHours();
  if (hour >= JOB_ISSUE_NIGHT_UNTIL_HOUR && hour < JOB_ISSUE_NIGHT_FROM_HOUR) return due;
  const morning = new Date(wall);
  if (hour >= JOB_ISSUE_NIGHT_FROM_HOUR) morning.setUTCDate(morning.getUTCDate() + 1);
  morning.setUTCHours(JOB_ISSUE_MORNING_HOUR, 0, 0, 0);
  return fromRomeWallClock(morning);
}

/** Domenica di Pasqua (calendario gregoriano), come ora di parete UTC a mezzanotte. */
function easterSunday(year: number): Date {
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
  return new Date(Date.UTC(year, month - 1, day));
}

/** Feste nazionali italiane, "MM-DD", più il Lunedì dell'Angelo. */
const ITALIAN_HOLIDAYS = ["01-01", "01-06", "04-25", "05-01", "06-02", "08-15", "11-01", "12-08", "12-25", "12-26"];

/** Il giorno (ora di parete italiana) è lavorativo: niente sabato, domenica e feste nazionali. */
export function italianWorkingDay(wall: Date): boolean {
  const weekday = wall.getUTCDay();
  if (weekday === 0 || weekday === 6) return false;
  const key = `${String(wall.getUTCMonth() + 1).padStart(2, "0")}-${String(wall.getUTCDate()).padStart(2, "0")}`;
  if (ITALIAN_HOLIDAYS.includes(key)) return false;
  const easterMonday = easterSunday(wall.getUTCFullYear());
  easterMonday.setUTCDate(easterMonday.getUTCDate() + 1);
  return !(wall.getUTCMonth() === easterMonday.getUTCMonth() && wall.getUTCDate() === easterMonday.getUTCDate());
}

/**
 * `days` giorni lavorativi dopo `from`, alla stessa ora. Se `from` cade in
 * un giorno non lavorativo si parte dalle 9 del primo giorno lavorativo dopo.
 */
export function addItalianWorkingDays(from: Date, days: number): Date {
  const wall = wallClockNow(from);
  if (!italianWorkingDay(wall)) {
    do wall.setUTCDate(wall.getUTCDate() + 1);
    while (!italianWorkingDay(wall));
    wall.setUTCHours(JOB_ISSUE_MORNING_HOUR, 0, 0, 0);
  }
  let left = days;
  while (left > 0) {
    wall.setUTCDate(wall.getUTCDate() + 1);
    if (italianWorkingDay(wall)) left -= 1;
  }
  return fromRomeWallClock(wall);
}

/**
 * `assisted`: il lavoro è pagato online, quindi ha la nostra assistenza
 * (§168). Con il pagamento diretto la segnalazione resta tra cliente e
 * professionista: niente passaggio al team, né automatico né su richiesta.
 */
type ChatIssue = { status: string; createdAt: Date; proRepliedAt: Date | null; assisted?: boolean };

/** In chat il professionista non ha scritto entro 48 ore: la segnalazione passa da sola al team. */
export function jobIssueAutoEscalation(issue: ChatIssue, now: Date): JobIssueEscalationReason | null {
  if (issue.status !== "CHAT" || issue.proRepliedAt || issue.assisted === false) return null;
  return now.getTime() >= jobIssueChatReplyDueAt(issue.createdAt).getTime() ? "PRO_NO_REPLY" : null;
}

/**
 * Il cliente può passare la segnalazione al team: dopo che il professionista
 * ha risposto (risposta non soddisfacente) o passate le 48 ore. Prima gli
 * lasciamo il tempo di rispondere, come il contatto diretto di Amazon.
 */
export function jobIssueCanEscalate(issue: ChatIssue, now: Date): boolean {
  if (issue.status !== "CHAT") return false;
  // Pagamento diretto: "Non abbiamo risolto" chiude la segnalazione tra le parti, in qualunque momento.
  if (issue.assisted === false) return true;
  return !!issue.proRepliedAt || now.getTime() >= jobIssueChatReplyDueAt(issue.createdAt).getTime();
}

/** Quando il professionista può essere considerato "senza risposta" in chat (48 ore, mai di notte). */
export function jobIssueChatReplyDueAt(createdAt: Date): Date {
  return jobIssueDeadlineOutOfNight(new Date(createdAt.getTime() + JOB_ISSUE_PRO_REPLY_HOURS * HOUR_MS));
}

export type JobIssueDeadlineInput = {
  status: string;
  escalatedAt: Date | null;
  professionalRespondedAt: Date | null;
  infoRequestedAt: Date | null;
  infoRespondedAt: Date | null;
  /** Informazioni chieste al cliente (assenti nelle letture che non le selezionano). */
  clientInfoRequestedAt?: Date | null;
  clientInfoRespondedAt?: Date | null;
};

/** Entro quando il professionista deve dare la sua versione (72 ore dal passaggio al team, mai di notte). */
export function jobIssueEvidenceDueAt(escalatedAt: Date): Date {
  return jobIssueDeadlineOutOfNight(new Date(escalatedAt.getTime() + JOB_ISSUE_EVIDENCE_HOURS * HOUR_MS));
}

/** Entro quando rispondere alle informazioni chieste dal nostro team (72 ore, mai di notte): vale per tutti e due. */
export function jobIssueInfoDueAt(infoRequestedAt: Date): Date {
  return jobIssueDeadlineOutOfNight(new Date(infoRequestedAt.getTime() + JOB_ISSUE_INFO_HOURS * HOUR_MS));
}

/**
 * Entro quando decidiamo: 2 giorni lavorativi dalle prove complete, mai di
 * notte (decisione di Luca del 2/12/2026: l'Admin è una persona sola, il
 * fine settimana e le feste non contano).
 */
export function jobIssueDecisionDueAt(readyAt: Date): Date {
  return jobIssueWorkingDeadline(addItalianWorkingDays(readyAt, JOB_ISSUE_DECISION_WORKING_DAYS));
}

/**
 * Scadenza dell'Admin: mai di notte e mai in un giorno non lavorativo
 * (docs/changelog/2026-12-10-tempi-segnalazioni-migliorie.md). Prima una
 * scadenza del venerdì sera, spostata alle 9, finiva di sabato.
 */
export function jobIssueWorkingDeadline(due: Date): Date {
  const shifted = jobIssueDeadlineOutOfNight(due);
  const wall = wallClockNow(shifted);
  if (italianWorkingDay(wall)) return shifted;
  do wall.setUTCDate(wall.getUTCDate() + 1);
  while (!italianWorkingDay(wall));
  wall.setUTCHours(JOB_ISSUE_MORNING_HOUR, 0, 0, 0);
  return fromRomeWallClock(wall);
}

/**
 * Ora del promemoria: `hours` prima della scadenza; se cade dopo le 20 o
 * prima delle 8, alle 20 della sera prima (l'attività gira ogni ora: un
 * promemoria delle 20:30 partirebbe alle 21).
 */
export function jobIssueReminderSendAt(dueAt: Date, hours: number): Date {
  const at = new Date(dueAt.getTime() - hours * HOUR_MS);
  const wall = wallClockNow(at);
  const hour = wall.getUTCHours();
  if (hour >= JOB_ISSUE_NIGHT_UNTIL_HOUR && hour < JOB_ISSUE_NIGHT_FROM_HOUR - 1) return at;
  if (hour < JOB_ISSUE_NIGHT_UNTIL_HOUR) wall.setUTCDate(wall.getUTCDate() - 1);
  wall.setUTCHours(JOB_ISSUE_NIGHT_FROM_HOUR - 1, 0, 0, 0);
  return fromRomeWallClock(wall);
}

const infoPending = (i: JobIssueDeadlineInput) => !!i.infoRequestedAt && (!i.infoRespondedAt || i.infoRespondedAt < i.infoRequestedAt);
const clientInfoPending = (i: JobIssueDeadlineInput) =>
  !!i.clientInfoRequestedAt && (!i.clientInfoRespondedAt || i.clientInfoRespondedAt < i.clientInfoRequestedAt);

export type JobIssueReviewPhase = "AWAITING_EVIDENCE" | "AWAITING_INFO" | "AWAITING_CLIENT_INFO" | "TO_DECIDE";

/**
 * Fase di una segnalazione in esame: in attesa della versione del
 * professionista, delle informazioni chieste a lui o al cliente, oppure da
 * decidere. Con la scadenza di ciascuna. Se il cliente non risponde in 72
 * ore si decide con quello che c'è (niente decisione automatica contro di lui).
 */
export function jobIssueReviewPhase(i: JobIssueDeadlineInput, now: Date = new Date()): { phase: JobIssueReviewPhase; dueAt: Date } | null {
  if (i.status !== "OPEN" || !i.escalatedAt) return null;
  if (infoPending(i)) return { phase: "AWAITING_INFO", dueAt: jobIssueInfoDueAt(i.infoRequestedAt!) };
  // Anche la risposta alle informazioni richieste vale come versione del professionista.
  if (!i.professionalRespondedAt && !i.infoRespondedAt) return { phase: "AWAITING_EVIDENCE", dueAt: jobIssueEvidenceDueAt(i.escalatedAt) };
  const clientDue = i.clientInfoRequestedAt ? jobIssueInfoDueAt(i.clientInfoRequestedAt) : null;
  if (clientInfoPending(i) && clientDue && now.getTime() < clientDue.getTime()) return { phase: "AWAITING_CLIENT_INFO", dueAt: clientDue };
  const clientReady = clientInfoPending(i) ? (clientDue?.getTime() ?? 0) : (i.clientInfoRespondedAt?.getTime() ?? 0);
  const readyAt = Math.max(i.escalatedAt.getTime(), i.professionalRespondedAt?.getTime() ?? 0, i.infoRespondedAt?.getTime() ?? 0, clientReady);
  return { phase: "TO_DECIDE", dueAt: jobIssueDecisionDueAt(new Date(readyAt)) };
}

/** Il professionista non ha risposto in tempo: decisione automatica a favore del cliente. */
export function jobIssueAutoDecision(i: JobIssueDeadlineInput, now: Date): JobIssueAutoDecision | null {
  const phase = jobIssueReviewPhase(i, now);
  if (!phase || (phase.phase !== "AWAITING_EVIDENCE" && phase.phase !== "AWAITING_INFO") || now.getTime() < phase.dueAt.getTime()) return null;
  return phase.phase === "AWAITING_INFO" ? "NO_INFO" : "NO_EVIDENCE";
}

/**
 * Promemoria al professionista prima di una scadenza che, se passa, gli fa
 * perdere la segnalazione (decisione di Luca del 2/12/2026): 24 ore e 4 ore
 * prima della risposta in chat (solo pagamento online), della sua versione e
 * delle informazioni chieste. Mai su WhatsApp. `key` va salvata in
 * `JobIssue.proReminderKey`: lo stesso promemoria parte una volta sola.
 */
export const JOB_ISSUE_REMINDER_HOURS_BEFORE = [24, 4] as const;
export type JobIssueReminderKind = "CHAT" | "EVIDENCE" | "INFO";

export function jobIssueProReminder(
  i: JobIssueDeadlineInput & { createdAt: Date; proRepliedAt: Date | null; assisted: boolean; proReminderKey: string | null },
  now: Date,
): { key: string; kind: JobIssueReminderKind; dueAt: Date } | null {
  let kind: JobIssueReminderKind | null = null;
  let dueAt: Date | null = null;
  let stage = "";
  if (i.status === "CHAT") {
    if (!i.assisted || i.proRepliedAt) return null;
    kind = "CHAT";
    dueAt = jobIssueChatReplyDueAt(i.createdAt);
    stage = "CHAT";
  } else {
    const phase = jobIssueReviewPhase(i, now);
    if (phase?.phase === "AWAITING_EVIDENCE") {
      kind = "EVIDENCE";
      dueAt = phase.dueAt;
      stage = "EVIDENCE";
    } else if (phase?.phase === "AWAITING_INFO") {
      kind = "INFO";
      dueAt = phase.dueAt;
      stage = `INFO${i.infoRequestedAt!.getTime()}`;
    }
  }
  if (!kind || !dueAt) return null;
  if (dueAt.getTime() - now.getTime() <= 0) return null;
  // Dal più vicino: se mancano 3 ore parte solo quello delle 4, non anche quello delle 24.
  // Mai di notte: quello che cadrebbe tra le 21 e le 8 parte alle 20 della sera prima.
  const due = dueAt;
  const hours = [...JOB_ISSUE_REMINDER_HOURS_BEFORE].sort((a, b) => a - b).find((h) => now.getTime() >= jobIssueReminderSendAt(due, h).getTime());
  if (hours === undefined) return null;
  const key = `${stage}-${hours}`;
  if (i.proReminderKey === key) return null;
  // Quello delle 4 ore già partito: niente più quello delle 24 per la stessa scadenza.
  const sent = i.proReminderKey?.startsWith(`${stage}-`) ? Number(i.proReminderKey.slice(stage.length + 1)) : null;
  if (sent !== null && sent <= hours) return null;
  return { key, kind, dueAt };
}

/**
 * Avviso agli admin 12 ore prima che scada il tempo per decidere una
 * segnalazione o un ricorso (docs/changelog/2026-12-10-tempi-segnalazioni-migliorie.md),
 * mai di notte. Il ricorso ha 5 giorni lavorativi: prima non aveva scadenza.
 */
export const JOB_ISSUE_ADMIN_REMINDER_HOURS = 12;
export const JOB_ISSUE_APPEAL_DECISION_WORKING_DAYS = 5;

export function jobIssueAppealDueAt(appealedAt: Date): Date {
  return jobIssueWorkingDeadline(addItalianWorkingDays(appealedAt, JOB_ISSUE_APPEAL_DECISION_WORKING_DAYS));
}

export function jobIssueAdminReminder(
  i: JobIssueDeadlineInput & { appealedAt: Date | null; appealDecision: string | null; adminReminderKey: string | null },
  now: Date,
): { key: string; kind: "DECIDE" | "APPEAL"; dueAt: Date } | null {
  let kind: "DECIDE" | "APPEAL" | null = null;
  let dueAt: Date | null = null;
  if (i.appealedAt && !i.appealDecision) {
    kind = "APPEAL";
    dueAt = jobIssueAppealDueAt(i.appealedAt);
  } else {
    const phase = jobIssueReviewPhase(i, now);
    if (phase?.phase === "TO_DECIDE") {
      kind = "DECIDE";
      dueAt = phase.dueAt;
    }
  }
  if (!kind || !dueAt) return null;
  if (now.getTime() >= dueAt.getTime() || now.getTime() < jobIssueReminderSendAt(dueAt, JOB_ISSUE_ADMIN_REMINDER_HOURS).getTime()) return null;
  // La scadenza fa parte della chiave: se cambia (nuova risposta, nuovo ricorso) l'avviso riparte.
  const key = `${kind}-${dueAt.getTime()}`;
  return i.adminReminderKey === key ? null : { key, kind, dueAt };
}

/**
 * Promemoria al cliente "Il professionista ti ha risposto: avete risolto?"
 * 3 e 7 giorni dopo la prima risposta del professionista in chat
 * (docs/changelog/2026-12-10-tempi-segnalazioni-migliorie.md). La chat non
 * scade (decisione di Luca): è solo un promemoria, mai di notte, mai su
 * WhatsApp. `key` va in `JobIssue.clientReminderKey`.
 */
export const JOB_ISSUE_CLIENT_NUDGE_DAYS = [3, 7] as const;

export function jobIssueClientNudge(
  i: { status: string; proRepliedAt: Date | null; clientReminderKey: string | null },
  now: Date,
): { key: string; days: number } | null {
  if (i.status !== "CHAT" || !i.proRepliedAt) return null;
  const hour = wallClockNow(now).getUTCHours();
  if (hour < JOB_ISSUE_MORNING_HOUR || hour >= JOB_ISSUE_NIGHT_FROM_HOUR - 1) return null;
  const replied = i.proRepliedAt.getTime();
  const days = [...JOB_ISSUE_CLIENT_NUDGE_DAYS].sort((a, b) => b - a).find((d) => now.getTime() >= replied + d * DAY_MS);
  if (days === undefined) return null;
  const sent = i.clientReminderKey ? Number(i.clientReminderKey.slice(1)) : 0;
  if (sent >= days) return null;
  return { key: `D${days}`, days };
}

/** Misura per la n-esima segnalazione accolta negli ultimi 30 giorni (n ≥ 1, questa inclusa). */
export function jobIssueSanctionFor(upheldInWindow: number): JobIssueSanction {
  if (upheldInWindow >= 3) return "BLOCKED";
  if (upheldInWindow === 2) return "DEMOTED";
  return "WARNING";
}

/**
 * Testo dell'avviso di una misura progressiva al professionista
 * (docs/changelog/2026-12-01-avviso-misure-e-ricorso.md): DSA art. 17 e
 * regolamento P2B art. 4 chiedono fatti, uso di mezzi automatici, regola dei
 * Termini, durata e tutte le vie per contestare.
 */
export function jobIssueSanctionNotice(input: {
  sanction: JobIssueSanction;
  /** Segnalazioni accolte negli ultimi 30 giorni, questa inclusa. */
  count: number;
  issueType?: JobIssueType | null;
}): { why: string; next: string | null; appeal: string } {
  const ordinal = input.count >= 3 ? `${input.count}ª` : input.count === 2 ? "2ª" : "1ª";
  const what = input.issueType ? ` ("${JOB_ISSUE_LABEL[input.issueType].toLowerCase()}")` : "";
  const why =
    `Abbiamo accolto una segnalazione su un tuo lavoro${what}. È la ${ordinal} segnalazione accolta negli ultimi ${JOB_ISSUE_SANCTION_WINDOW_DAYS} giorni: ` +
    "la conseguenza dipende da questo numero, come dice il punto 6 dei Termini, e l'ha confermata una persona del nostro team.";
  const next =
    input.sanction === "WARNING"
      ? `Se entro ${JOB_ISSUE_SANCTION_WINDOW_DAYS} giorni ne viene accolta un'altra, il profilo scende nella ricerca per ${JOB_ISSUE_SANCTION_DAYS} giorni; alla terza non ricevi nuove richieste per ${JOB_ISSUE_SANCTION_DAYS} giorni.`
      : input.sanction === "DEMOTED"
        ? `Se entro ${JOB_ISSUE_SANCTION_WINDOW_DAYS} giorni ne viene accolta un'altra, non ricevi nuove richieste per ${JOB_ISSUE_SANCTION_DAYS} giorni.`
        : null;
  const appeal =
    `Puoi chiedere di rivedere la decisione entro ${JOB_ISSUE_APPEAL_DAYS} giorni dalla pagina del lavoro: la guarderà un'altra persona del nostro team e, se ti dà ragione, la conseguenza si toglie. ` +
    "Puoi anche scriverci dalla pagina Contatti, e resta sempre possibile andare da un ente di mediazione o dal giudice.";
  return { why, next, appeal };
}

/**
 * Misura che resta dopo un ricorso accolto
 * (docs/changelog/2026-12-01-avviso-misure-e-ricorso.md): si riconta come se
 * la segnalazione annullata non ci fosse mai stata. Conta l'ultima
 * segnalazione ancora accolta e quelle accolte nei 30 giorni prima di lei;
 * la scadenza resta quella che aveva, mai più lunga.
 */
export function jobIssueSanctionAfterAppeal(upheldResolvedAt: Date[], now: Date): { sanction: JobIssueSanction | null; until: Date | null } {
  if (upheldResolvedAt.length === 0) return { sanction: null, until: null };
  const latest = upheldResolvedAt.reduce((a, b) => (b.getTime() > a.getTime() ? b : a));
  const from = latest.getTime() - JOB_ISSUE_SANCTION_WINDOW_DAYS * DAY_MS;
  const count = upheldResolvedAt.filter((d) => d.getTime() >= from && d.getTime() <= latest.getTime()).length;
  const sanction = jobIssueSanctionFor(count);
  if (sanction === "WARNING") return { sanction, until: null };
  const until = new Date(latest.getTime() + JOB_ISSUE_SANCTION_DAYS * DAY_MS);
  return until.getTime() > now.getTime() ? { sanction, until } : { sanction: null, until: null };
}

/** Il professionista può ancora fare ricorso? */
export function jobIssueCanAppeal(
  issue: { status: string; resolvedAt: Date | null; appealedAt: Date | null },
  now: Date,
): boolean {
  if (issue.status !== "UPHELD" || !issue.resolvedAt || issue.appealedAt) return false;
  return now.getTime() <= issue.resolvedAt.getTime() + JOB_ISSUE_APPEAL_DAYS * DAY_MS;
}

/**
 * Restrizioni in corso su un profilo (misure delle segnalazioni). Con
 * `awayUntil` (pausa scelta dal professionista, collaudo C-16) anche la pausa
 * conta come "non riceve richieste": `blocked` vale per entrambe, `away` dice
 * se è la pausa.
 */
export function professionalRestrictions(
  p: { demotedUntil: Date | null; requestsBlockedUntil: Date | null; awayUntil?: Date | null },
  now: Date,
): { demoted: boolean; blocked: boolean; away: boolean } {
  const away = !!p.awayUntil && p.awayUntil.getTime() > now.getTime();
  return {
    demoted: !!p.demotedUntil && p.demotedUntil.getTime() > now.getTime(),
    blocked: away || (!!p.requestsBlockedUntil && p.requestsBlockedUntil.getTime() > now.getTime()),
    away,
  };
}

/**
 * Quanto si rimborsa al cliente di ciò che ha pagato online quando la
 * segnalazione è accolta (decisione dell'utente del 19/10/2026,
 * docs/CHANGELOG.md §267): tre livelli fissi, così casi uguali hanno lo
 * stesso rimborso. La mancata presentazione e le decisioni automatiche (il
 * professionista non risponde) rimborsano sempre tutto.
 */
export const JOB_ISSUE_REFUND_PERCENTS = [100, 50, 20] as const;
export type JobIssueRefundPercent = (typeof JOB_ISSUE_REFUND_PERCENTS)[number];
export const JOB_ISSUE_REFUND_LABEL: Record<JobIssueRefundPercent, string> = {
  100: "Tutto (100%): lavoro non fatto o da rifare",
  50: "Metà (50%): difetti seri",
  20: "Una parte (20%): difetti piccoli",
};

/** Rimborso di una segnalazione accolta: sempre 100% per la mancata presentazione, altrimenti quello scelto (100% se manca). */
export function jobIssueRefundPercent(type: JobIssueType, chosen?: number | null): JobIssueRefundPercent {
  if (type === "NO_SHOW") return 100;
  return (JOB_ISSUE_REFUND_PERCENTS as readonly number[]).includes(chosen ?? 100) ? ((chosen ?? 100) as JobIssueRefundPercent) : 100;
}

/**
 * Esiti standard: motivazioni già scritte che l'admin sceglie e può
 * ritoccare, così casi uguali ricevono la stessa decisione.
 */
export const JOB_ISSUE_DECISION_TEMPLATES: Record<JobIssueType, { decision: "UPHELD" | "REJECTED"; label: string; note: string; noReply?: true }[]> = {
  NO_SHOW: [
    {
      decision: "UPHELD",
      label: "Il professionista non ha risposto",
      noReply: true,
      note: "Il professionista non ha risposto alla segnalazione né ha dimostrato di essersi presentato. La segnalazione è accolta.",
    },
    {
      decision: "UPHELD",
      label: "Assenza confermata in chat",
      note: "Dalla chat risulta che il professionista non si è presentato all'appuntamento concordato. La segnalazione è accolta.",
    },
    {
      decision: "REJECTED",
      label: "Presenza dimostrata",
      note: "Il professionista ha dimostrato di essersi presentato all'appuntamento (messaggi o prove fornite). La segnalazione è respinta.",
    },
    {
      decision: "REJECTED",
      label: "Appuntamento spostato d'accordo",
      note: "Dalla chat risulta che l'appuntamento era stato spostato o annullato d'accordo tra le parti. La segnalazione è respinta.",
    },
  ],
  BAD_WORK: [
    {
      decision: "UPHELD",
      label: "Difetti evidenti dalle foto",
      note: "Le foto mostrano difetti evidenti rispetto al lavoro concordato e il professionista non ha proposto una soluzione. La segnalazione è accolta.",
    },
    {
      decision: "UPHELD",
      label: "Il professionista non ha risposto",
      noReply: true,
      note: "Il professionista non ha risposto alla segnalazione né ha proposto una soluzione. La segnalazione è accolta.",
    },
    {
      decision: "REJECTED",
      label: "Lavoro conforme al preventivo",
      note: "Il lavoro risulta conforme a quanto concordato nel preventivo e le foto non mostrano difetti. La segnalazione è respinta.",
    },
    // Babysitter e Dogsitter: niente foto del lavoro, si decide da descrizione e chat
    // (docs/changelog/2026-12-17-mestieri-di-cura-bacheca-foto.md).
    {
      decision: "UPHELD",
      label: "Babysitter e dogsitter: servizio NON svolto come concordato",
      note: "Dalla descrizione e dalla chat risulta che il servizio di cura non è stato svolto come concordato (orari, attenzioni o istruzioni ricevute). La segnalazione è accolta.",
    },
    {
      decision: "REJECTED",
      label: "Babysitter e dogsitter: servizio svolto come concordato",
      note: "Dalla chat e dalle informazioni raccolte il servizio di cura risulta svolto come concordato. La segnalazione è respinta.",
    },
    {
      decision: "REJECTED",
      label: "Soluzione offerta e rifiutata",
      note: "Il professionista ha proposto di rimediare in modo ragionevole e il cliente non ha accettato. La segnalazione è respinta.",
    },
  ],
};

/**
 * Testo standard dell'esito per cliente e professionista: sempre lo stesso
 * schema, con la motivazione dell'admin e le vie che restano aperte (la
 * decisione non vincola nessuno: mediazione e giudice restano sempre
 * possibili).
 */
/**
 * Le strade del cliente dopo una segnalazione respinta, uguali nell'email, nella scheda e in "Problemi e rimborsi"
 * (`#se-non-sei-d-accordo`). La nostra decisione non vincola nessuno: restano l'accordo diretto, la mediazione,
 * un'associazione dei consumatori e il giudice.
 */
export const CLIENT_REJECTED_ISSUE_ROUTES =
  "La nostra decisione non toglie nessun tuo diritto: fuori dal sito puoi cercare un accordo con il professionista, rivolgerti a un organismo di mediazione o a un'associazione dei consumatori, o andare dal giudice.";

export function jobIssueOutcomeText(input: {
  type: JobIssueType;
  decision: "UPHELD" | "REJECTED";
  note: string;
  audience: "client" | "professional";
  paidOnline?: boolean;
  /** Percentuale rimborsata al cliente (§267); 100 se manca. */
  refundPercent?: number | null;
  /** false dove il ricorso ha già il suo modulo sotto (pannello del professionista). */
  withAppealHint?: boolean;
}): string {
  const esito = input.decision === "UPHELD" ? "accolta" : "respinta";
  const upheld = input.decision === "UPHELD";
  const percent = input.refundPercent ?? 100;
  const quanto = percent >= 100 ? "l'importo del lavoro" : `il ${percent}% di quanto hai pagato`;
  const rimborso =
    upheld && input.paidOnline
      ? input.audience === "client"
        ? ` Hai pagato sul sito: ti ridiamo ${quanto} sulla carta o sul conto che hai usato.`
        : ` Il cliente aveva pagato sul sito: gli ridiamo ${percent >= 100 ? "tutto l'importo" : `il ${percent}% di quanto ha pagato`}. La nostra trattenuta sul pagamento resta a tuo carico.`
      : "";
  const rimedi =
    input.audience === "professional" && upheld && input.withAppealHint !== false
      ? ` Puoi chiedere di rivedere la decisione entro ${JOB_ISSUE_APPEAL_DAYS} giorni. La guarderà un'altra persona del nostro team.`
      : "";
  // Al cliente con la segnalazione respinta: cosa può ancora fare, fuori dal sito. Il ricorso sul sito c'è solo per il
  // professionista; Luca (22/12/2026) non vuole decidere di nuovo noi, ma dire le strade che restano
  // (docs/changelog/2026-12-22-dopo-la-conferma-quattro-migliorie.md).
  const vie =
    input.audience === "client" && !upheld
      ? ` Ha deciso una persona del nostro team e sul sito la segnalazione è chiusa. Non sei d'accordo? ${CLIENT_REJECTED_ISSUE_ROUTES}`
      : " Anche dopo la nostra decisione puoi andare da un ente di mediazione o dal giudice.";
  return `La segnalazione "${JOB_ISSUE_LABEL[input.type].toLowerCase()}" è stata ${esito}. Motivazione: ${input.note}${rimborso}${rimedi}${vie}`;
}

export type JobIssueSummary = {
  id: string;
  type: JobIssueType;
  status: JobIssueStatus;
  description: string;
  photoUrls: string[];
  createdAt: string;
  professionalResponse: string | null;
  professionalRespondedAt: string | null;
  resolutionNote: string | null;
  resolvedAt: string | null;
  escalatedAt: string | null;
  escalationReason: JobIssueEscalationReason | null;
  /** In chat: il professionista ha scritto? Entro quando deve farlo, e se il cliente può già passarla al team. */
  proRepliedInChat: boolean;
  chatReplyDueAt: string | null;
  canEscalate: boolean;
  /** In esame: in attesa della versione del professionista, di informazioni, o da decidere, con la scadenza. */
  reviewPhase: JobIssueReviewPhase | null;
  phaseDueAt: string | null;
  infoRequestText: string | null;
  infoRequestedAt: string | null;
  infoResponse: string | null;
  infoRespondedAt: string | null;
  /** Informazioni chieste dal nostro team al cliente (docs/changelog/2026-12-02-tempi-segnalazioni.md). */
  clientInfoRequestText: string | null;
  clientInfoRequestedAt: string | null;
  clientInfoResponse: string | null;
  clientInfoRespondedAt: string | null;
  clientInfoPhotoUrls: string[];
  /** Il cliente deve ancora rispondere, ed entro quando. */
  clientInfoDueAt: string | null;
  autoDecision: JobIssueAutoDecision | null;
  /** Lavoro pagato sul sito con Stripe: se la segnalazione è accolta il cliente è rimborsato. */
  paidOnline: boolean;
  /** Percentuale rimborsata al cliente se accolta (§267), null finché non è decisa. */
  refundPercent: number | null;
  /** Pagamento online scelto: la segnalazione ha la nostra assistenza. False con il pagamento diretto (§168) o dopo il termine. */
  assisted: boolean;
  /** Segnalata dopo il termine: niente rimborso né decisione nostra, resta tra le parti. */
  late: boolean;
  /** Rimborso proposto dal professionista in chat, da accettare dal cliente (collaudo F-03). */
  refundOfferEurCents: number | null;
  /** Rimborso concordato e partito: la segnalazione si è chiusa così. */
  agreedRefundEurCents: number | null;
  sanction: JobIssueSanction | null;
  /** Accolta da sola: una persona deve ancora decidere se applicare la conseguenza. */
  sanctionPending: boolean;
  appealedAt: string | null;
  appealText: string | null;
  appealDecision: JobIssueAppealDecision | null;
  appealNote: string | null;
  /** Il professionista può ancora fare ricorso (entro 30 giorni da "accolta"). */
  canAppeal: boolean;
  /** Il cliente può inviare la richiesta ad altri (mancata presentazione accolta, non ancora fatto). */
  canRedispatch: boolean;
  redispatchedGuidedRequestId: string | null;
};

export type JobIssueWindowInput = {
  status: string;
  scheduledAt: Date;
  scheduledEndAt: Date | null;
  professionalCompletedAt: Date | null;
  clientConfirmedCompletedAt: Date | null;
  /** Conferma d'ufficio allo scadere del termine (§190): non riapre la finestra. */
  completionAutoClosedAt?: Date | null;
  hasIssue: boolean;
  /**
   * Saldo in attesa delle 48 ore sul prezzo finale (`JobPayment.balanceAutoChargeAt`,
   * docs/changelog/2026-11-13-tutto-online-forbice.md): il cliente può dire "Non sono
   * d'accordo" anche se aveva già confermato "Lavoro terminato" prima del prezzo.
   */
  balanceAwaitingClient?: boolean;
};

/**
 * La segnalazione ha la nostra assistenza (team, rimborso): solo con il
 * pagamento online e dentro il termine. Una segnalazione dopo il termine resta
 * tra le parti come con il pagamento diretto (§168).
 */
export function jobIssueAssisted(paymentMethod: string | null | undefined, late: boolean | null | undefined): boolean {
  return paymentMethod !== "DIRECT" && !late;
}

/**
 * Il cliente può aggiornare la sua recensione una volta, dopo una segnalazione
 * a lavoro chiuso finita senza accordo (decisione di Luca del 30/10/2026).
 */
export function clientCanUpdateReview(b: {
  hasReview: boolean;
  reviewUpdatedAt: Date | string | null;
  issue: { late?: boolean | null; status: string } | null;
  /** Un admin ha chiesto all'autore di correggerla (docs/changelog/2026-11-13-admin-ia-propone.md). */
  correctionRequestedAt?: Date | string | null;
}): boolean {
  if (b.hasReview && b.correctionRequestedAt) return true;
  return b.hasReview && !b.reviewUpdatedAt && !!b.issue?.late && b.issue.status === "UNRESOLVED";
}

/** Il cliente può segnalare un lavoro non andato bene dopo il termine (senza rimborso)? */
export function jobIssueLateAllowed(b: JobIssueWindowInput, now: Date): boolean {
  if (b.hasIssue) return false;
  if (b.status !== "CONFIRMED" && b.status !== "COMPLETED") return false;
  if (jobIssueTypesAllowed(b, now).includes("BAD_WORK")) return false;
  const t = now.getTime();
  const end = (b.scheduledEndAt ?? b.scheduledAt).getTime();
  const lastEvent = Math.max(end, b.professionalCompletedAt?.getTime() ?? 0, b.clientConfirmedCompletedAt?.getTime() ?? 0);
  return t >= b.scheduledAt.getTime() && t <= lastEvent + JOB_ISSUE_LATE_DAYS * DAY_MS;
}

/**
 * Fino a quando il cliente può segnalare un problema chiedendo un rimborso
 * (le stesse regole di `jobIssueTypesAllowed` per "Lavoro non andato bene"):
 * 7 giorni dalla fine dell'appuntamento o da "Lavoro terminato" del
 * professionista, se viene dopo. È anche il giorno della conferma d'ufficio
 * quando il professionista ha già chiuso. Null se non serve più: segnalazione
 * aperta, lavoro già confermato dal cliente o non in corso. Ora di parete come
 * gli appuntamenti ("Tocca a te", docs/changelog/2026-12-02-tocca-a-te-piu-professionisti.md).
 */
export function jobIssueRefundDeadline(b: JobIssueWindowInput): Date | null {
  if (b.hasIssue || b.clientConfirmedCompletedAt) return null;
  if (b.status !== "CONFIRMED" && b.status !== "COMPLETED") return null;
  const end = (b.scheduledEndAt ?? b.scheduledAt).getTime();
  const lastEvent = Math.max(end, b.professionalCompletedAt?.getTime() ?? 0);
  return new Date(lastEvent + BAD_WORK_REPORT_DAYS * DAY_MS);
}

/** Quali problemi il cliente può segnalare adesso su questo lavoro (vuoto = nessuno). */
export function jobIssueTypesAllowed(b: JobIssueWindowInput, now: Date): JobIssueType[] {
  if (b.hasIssue) return [];
  if (b.status !== "CONFIRMED" && b.status !== "COMPLETED") return [];
  const t = now.getTime();
  const end = (b.scheduledEndAt ?? b.scheduledAt).getTime();
  // Lavoro su più giorni: "Non si è presentato" già dalla fine del primo giorno,
  // non solo dopo l'ultimo (docs/changelog/2026-12-10-tempi-segnalazioni-migliorie.md).
  const firstDay = jobOccurrences(b.scheduledAt, b.scheduledEndAt)[0];
  const noShowFrom = (firstDay?.end ?? firstDay?.start ?? b.scheduledAt).getTime();
  const allowed: JobIssueType[] = [];
  if (!b.clientConfirmedCompletedAt && t >= Math.min(noShowFrom, end) && t <= end + NO_SHOW_REPORT_DAYS * DAY_MS) {
    allowed.push("NO_SHOW");
  }
  // "Lavoro terminato" del cliente vale come accettazione (collaudo P-04); la conferma d'ufficio chiude comunque il termine.
  const clientAccepted = !!b.clientConfirmedCompletedAt;
  const lastEvent = Math.max(end, b.professionalCompletedAt?.getTime() ?? 0);
  if (b.balanceAwaitingClient || (!clientAccepted && t >= b.scheduledAt.getTime() && t <= lastEvent + BAD_WORK_REPORT_DAYS * DAY_MS)) {
    allowed.push("BAD_WORK");
  }
  return allowed;
}

/**
 * Il cliente può recensire: subito dopo aver cliccato "Lavoro terminato",
 * anche se il professionista non l'ha ancora fatto (docs/CHANGELOG.md §189:
 * la recensione resta nascosta finché entrambi non hanno chiuso e
 * recensito); oppure dopo la decisione dell'admin su una sua segnalazione, anche
 * se il lavoro non è mai stato chiuso (es. mancata presentazione), o dopo
 * un accordo in chat. Mai mentre la segnalazione è aperta (in chat o in esame).
 */
export function clientCanReview(b: {
  status: string;
  clientConfirmedCompletedAt: Date | string | null;
  hasReview: boolean;
  issueStatus: JobIssueStatus | null;
}): boolean {
  if (b.hasReview) return false;
  if (b.issueStatus === "OPEN" || b.issueStatus === "CHAT") return false;
  if (b.issueStatus === "UPHELD" || b.issueStatus === "REJECTED" || b.issueStatus === "RESOLVED" || b.issueStatus === "UNRESOLVED") return true;
  return (b.status === "COMPLETED" || b.status === "CONFIRMED") && b.clientConfirmedCompletedAt !== null;
}

type IssueRow = {
  id: string;
  type: JobIssueType;
  status: JobIssueStatus;
  description: string;
  photoUrls: string[];
  createdAt: Date;
  professionalResponse: string | null;
  professionalRespondedAt: Date | null;
  resolutionNote: string | null;
  resolvedAt: Date | null;
  escalatedAt: Date | null;
  escalationReason: string | null;
  infoRequestText: string | null;
  infoRequestedAt: Date | null;
  infoResponse: string | null;
  infoRespondedAt: Date | null;
  /** Assenti nelle letture che non li selezionano. */
  clientInfoRequestText?: string | null;
  clientInfoRequestedAt?: Date | null;
  clientInfoResponse?: string | null;
  clientInfoRespondedAt?: Date | null;
  clientInfoPhotoUrls?: string[];
  autoDecision: string | null;
  sanction: string | null;
  /** Assente nelle letture che non lo selezionano. */
  sanctionPendingAt?: Date | null;
  /** Assente nelle letture che non lo selezionano: vale 100%. */
  refundPercent?: number | null;
  /** Assenti nelle letture che non li selezionano (collaudo F-03). */
  refundOfferEurCents?: number | null;
  refundOfferedAt?: Date | null;
  agreedRefundEurCents?: number | null;
  appealedAt: Date | null;
  appealText: string | null;
  appealDecision: string | null;
  appealNote: string | null;
  redispatchedGuidedRequestId: string | null;
  /** Assente nelle letture che non lo selezionano: dentro il termine. */
  late?: boolean;
};

/**
 * `extra.proRepliedAt`: primo messaggio del professionista in chat dopo la
 * segnalazione (o la sua risposta); `extra.paidOnline`: lavoro pagato sul
 * sito con Stripe.
 */
export function toJobIssueSummary(
  issue: IssueRow | null,
  extra: { proRepliedAt?: Date | null; paidOnline?: boolean; assisted?: boolean } = {},
  now: Date = new Date(),
): JobIssueSummary | null {
  if (!issue) return null;
  const escalatedAt = issue.escalatedAt ?? (issue.status === "OPEN" ? issue.createdAt : null);
  const proRepliedAt = extra.proRepliedAt ?? issue.professionalRespondedAt;
  const assisted = extra.assisted !== false && !issue.late;
  const chat = { status: issue.status, createdAt: issue.createdAt, proRepliedAt, assisted };
  const phase = jobIssueReviewPhase({ ...issue, escalatedAt }, now);
  const clientInfoOpen =
    issue.status === "OPEN" &&
    !!issue.clientInfoRequestedAt &&
    (!issue.clientInfoRespondedAt || issue.clientInfoRespondedAt < issue.clientInfoRequestedAt);
  const clientInfoDue = clientInfoOpen ? jobIssueInfoDueAt(issue.clientInfoRequestedAt!) : null;
  return {
    id: issue.id,
    type: issue.type,
    status: issue.status,
    description: issue.description,
    photoUrls: issue.photoUrls,
    createdAt: issue.createdAt.toISOString(),
    professionalResponse: issue.professionalResponse,
    professionalRespondedAt: issue.professionalRespondedAt?.toISOString() ?? null,
    resolutionNote: issue.resolutionNote,
    resolvedAt: issue.resolvedAt?.toISOString() ?? null,
    escalatedAt: issue.escalatedAt?.toISOString() ?? null,
    escalationReason: (issue.escalationReason as JobIssueEscalationReason | null) ?? null,
    proRepliedInChat: !!proRepliedAt,
    chatReplyDueAt: issue.status === "CHAT" && assisted ? jobIssueChatReplyDueAt(issue.createdAt).toISOString() : null,
    canEscalate: jobIssueCanEscalate(chat, now),
    reviewPhase: phase?.phase ?? null,
    phaseDueAt: phase?.dueAt.toISOString() ?? null,
    infoRequestText: issue.infoRequestText,
    infoRequestedAt: issue.infoRequestedAt?.toISOString() ?? null,
    infoResponse: issue.infoResponse,
    infoRespondedAt: issue.infoRespondedAt?.toISOString() ?? null,
    clientInfoRequestText: issue.clientInfoRequestText ?? null,
    clientInfoRequestedAt: issue.clientInfoRequestedAt?.toISOString() ?? null,
    clientInfoResponse: issue.clientInfoResponse ?? null,
    clientInfoRespondedAt: issue.clientInfoRespondedAt?.toISOString() ?? null,
    clientInfoPhotoUrls: issue.clientInfoPhotoUrls ?? [],
    clientInfoDueAt: clientInfoDue && clientInfoDue.getTime() > now.getTime() ? clientInfoDue.toISOString() : null,
    autoDecision: (issue.autoDecision as JobIssueAutoDecision | null) ?? null,
    paidOnline: !!extra.paidOnline,
    refundPercent: issue.status === "UPHELD" ? jobIssueRefundPercent(issue.type, issue.refundPercent) : null,
    assisted,
    late: !!issue.late,
    refundOfferEurCents: issue.status === "CHAT" ? (issue.refundOfferEurCents ?? null) : null,
    agreedRefundEurCents: issue.agreedRefundEurCents ?? null,
    sanction: (issue.sanction as JobIssueSanction | null) ?? null,
    sanctionPending: issue.status === "UPHELD" && !issue.sanction && !!issue.sanctionPendingAt,
    appealedAt: issue.appealedAt?.toISOString() ?? null,
    appealText: issue.appealText,
    appealDecision: (issue.appealDecision as JobIssueAppealDecision | null) ?? null,
    appealNote: issue.appealNote,
    canAppeal: jobIssueCanAppeal(issue, now),
    // Anche con il pagamento diretto, se non vi siete accordati (§168).
    canRedispatch: issue.type === "NO_SHOW" && (issue.status === "UPHELD" || issue.status === "UNRESOLVED") && !issue.redispatchedGuidedRequestId,
    redispatchedGuidedRequestId: issue.redispatchedGuidedRequestId,
  };
}

/**
 * Il professionista segnala un problema sull'intervento (richiesta esplicita
 * dell'utente, docs/CHANGELOG.md §197): motivi suoi, diversi da quelli del
 * cliente. Finisce nelle segnalazioni del nostro team (stesso percorso di
 * "Segnala richiesta") e come messaggio nella chat col cliente; non tocca
 * pagamenti né decisioni automatiche.
 */
export const PROFESSIONAL_JOB_PROBLEM_REASONS = [
  { value: "CLIENT_ABSENT", label: "Il cliente non era presente" },
  { value: "NOT_PAID", label: "Il cliente non ha pagato" },
  { value: "JOB_DIFFERENT", label: "Il lavoro era diverso da quello descritto" },
  { value: "BEHAVIOR", label: "Comportamento scorretto del cliente" },
  // Babysitter e Dogsitter (proposta 13, Luca 17/12/2026): la famiglia non rientra o il
  // proprietario non torna a riprendere il cane (docs/changelog/2026-12-17-mestieri-di-cura-bacheca-foto.md).
  { value: "NOT_BACK_ON_TIME", label: "Il cliente non è rientrato all'orario concordato", careOnly: true },
  { value: "OTHER", label: "Altro" },
] as const;

/** I motivi da mostrare per un lavoro: quelli dei mestieri di cura solo a Babysitter e Dogsitter. */
export function professionalJobProblemReasonsFor(careJob: boolean) {
  return PROFESSIONAL_JOB_PROBLEM_REASONS.filter((reason) => careJob || !("careOnly" in reason));
}
export type ProfessionalJobProblemReason = (typeof PROFESSIONAL_JOB_PROBLEM_REASONS)[number]["value"];
/** Inizio del motivo salvato sulla segnalazione: distingue queste da "Segnala richiesta". */
// Testo salvato nel database e cercato con startsWith: non cambiarlo (glossario: eccezione voluta).
export const PROFESSIONAL_JOB_PROBLEM_REPORT_PREFIX = "Problema sull'intervento: "; // glossario: ok
