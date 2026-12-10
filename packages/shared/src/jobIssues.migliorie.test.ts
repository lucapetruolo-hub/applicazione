import { test } from "node:test";
import assert from "node:assert/strict";
import { jobIssueAdminReminder, jobIssueAppealDueAt, jobIssueClientNudge, jobIssueTypesAllowed } from "./jobIssues";
import { jobIssueStats, type JobIssueStatsRow } from "./jobIssueStats";

// Dicembre: ora di Roma = UTC + 1 (docs/changelog/2026-12-10-tempi-segnalazioni-migliorie.md).
const rome = (iso: string) => new Date(new Date(`${iso}Z`).getTime() - 3_600_000);

test("il ricorso si decide entro 5 giorni lavorativi", () => {
  // Venerdì 11/12 alle 10: lun 14, mar 15, mer 16, gio 17, ven 18.
  assert.equal(jobIssueAppealDueAt(rome("2026-12-11T10:00:00")).toISOString(), rome("2026-12-18T10:00:00").toISOString());
  // Lunedì 21/12: salta Natale e Santo Stefano (sabato 26).
  assert.equal(jobIssueAppealDueAt(rome("2026-12-21T10:00:00")).toISOString(), rome("2026-12-29T10:00:00").toISOString());
});

test("avviso agli admin 12 ore prima della scadenza del ricorso, alle 20 se cadrebbe di notte, una volta sola", () => {
  const base = {
    status: "UPHELD",
    escalatedAt: rome("2026-12-01T10:00:00"),
    professionalRespondedAt: null,
    infoRequestedAt: null,
    infoRespondedAt: null,
    appealedAt: rome("2026-12-11T10:00:00"),
    appealDecision: null,
    adminReminderKey: null,
  };
  // Scade venerdì 18 alle 10: 12 ore prima sono le 22 di giovedì, quindi alle 20.
  assert.equal(jobIssueAdminReminder(base, rome("2026-12-17T19:00:00")), null);
  const reminder = jobIssueAdminReminder(base, rome("2026-12-17T20:00:00"));
  assert.equal(reminder?.kind, "APPEAL");
  assert.equal(jobIssueAdminReminder({ ...base, adminReminderKey: reminder!.key }, rome("2026-12-17T21:00:00")), null);
  // Ricorso già deciso o scadenza passata: niente.
  assert.equal(jobIssueAdminReminder({ ...base, appealDecision: "REJECTED" }, rome("2026-12-17T20:00:00")), null);
  assert.equal(jobIssueAdminReminder(base, rome("2026-12-18T11:00:00")), null);
});

test("avviso agli admin anche sulla segnalazione da decidere", () => {
  const issue = {
    status: "OPEN",
    escalatedAt: rome("2026-12-07T10:00:00"),
    professionalRespondedAt: rome("2026-12-07T15:00:00"),
    infoRequestedAt: null,
    infoRespondedAt: null,
    appealedAt: null,
    appealDecision: null,
    adminReminderKey: null,
  };
  // Pronta lunedì 7 alle 15 (il 8 è festa): decisione entro giovedì 10 alle 15, avviso dalle 3 di notte, quindi dalle 20 di mercoledì.
  assert.equal(jobIssueAdminReminder(issue, rome("2026-12-09T19:00:00")), null);
  assert.equal(jobIssueAdminReminder(issue, rome("2026-12-09T20:00:00"))?.kind, "DECIDE");
});

test("promemoria al cliente 3 e 7 giorni dopo la risposta del professionista, mai di notte", () => {
  const replied = rome("2026-12-01T10:00:00");
  const chat = { status: "CHAT", proRepliedAt: replied, clientReminderKey: null };
  assert.equal(jobIssueClientNudge(chat, rome("2026-12-03T11:00:00")), null);
  assert.deepEqual(jobIssueClientNudge(chat, rome("2026-12-04T11:00:00")), { key: "D3", days: 3 });
  assert.equal(jobIssueClientNudge({ ...chat, clientReminderKey: "D3" }, rome("2026-12-05T11:00:00")), null);
  assert.deepEqual(jobIssueClientNudge({ ...chat, clientReminderKey: "D3" }, rome("2026-12-08T11:00:00")), { key: "D7", days: 7 });
  assert.equal(jobIssueClientNudge({ ...chat, clientReminderKey: "D7" }, rome("2026-12-20T11:00:00")), null);
  // Di notte o dopo le 20 aspetta il mattino.
  assert.equal(jobIssueClientNudge(chat, rome("2026-12-04T22:00:00")), null);
  assert.equal(jobIssueClientNudge(chat, rome("2026-12-05T07:00:00")), null);
  // Professionista che non ha ancora risposto, o segnalazione non più in chat.
  assert.equal(jobIssueClientNudge({ ...chat, proRepliedAt: null }, rome("2026-12-04T11:00:00")), null);
  assert.equal(jobIssueClientNudge({ ...chat, status: "OPEN" }, rome("2026-12-04T11:00:00")), null);
});

test("lavoro su più giorni: \"Non si è presentato\" già dalla fine del primo giorno", () => {
  // Orari salvati come ora italiana in UTC: dal 7 al 9 dicembre, 8-17.
  const job = {
    status: "CONFIRMED",
    scheduledAt: new Date("2026-12-07T08:00:00Z"),
    scheduledEndAt: new Date("2026-12-09T17:00:00Z"),
    professionalCompletedAt: null,
    clientConfirmedCompletedAt: null,
    hasIssue: false,
    balanceAwaitingClient: false,
  };
  assert.ok(!jobIssueTypesAllowed(job, new Date("2026-12-07T12:00:00Z")).includes("NO_SHOW"));
  assert.ok(jobIssueTypesAllowed(job, new Date("2026-12-07T17:30:00Z")).includes("NO_SHOW"));
  assert.ok(jobIssueTypesAllowed(job, new Date("2026-12-12T10:00:00Z")).includes("NO_SHOW"));
  // Lavoro di un giorno: come prima, dalla fine.
  const oneDay = { ...job, scheduledEndAt: new Date("2026-12-07T17:00:00Z") };
  assert.ok(!jobIssueTypesAllowed(oneDay, new Date("2026-12-07T12:00:00Z")).includes("NO_SHOW"));
  assert.ok(jobIssueTypesAllowed(oneDay, new Date("2026-12-07T17:30:00Z")).includes("NO_SHOW"));
});

test("numeri delle segnalazioni con le soglie", () => {
  const row = (r: Partial<JobIssueStatsRow>): JobIssueStatsRow => ({
    status: "RESOLVED",
    escalatedAt: null,
    professionalRespondedAt: null,
    infoRespondedAt: null,
    clientInfoRespondedAt: null,
    resolvedAt: null,
    resolvedByUserId: null,
    autoDecision: null,
    appealedAt: null,
    appealDecision: null,
    ...r,
  });
  const escalated = rome("2026-12-01T10:00:00");
  const stats = jobIssueStats([
    row({}),
    row({}),
    // Decisa in tempo (entro giovedì 3 alle 10).
    row({ status: "UPHELD", escalatedAt: escalated, resolvedAt: rome("2026-12-02T10:00:00"), resolvedByUserId: "a" }),
    // Decisa in ritardo, poi ricorso accolto.
    row({ status: "REJECTED", escalatedAt: escalated, resolvedAt: rome("2026-12-04T10:00:00"), resolvedByUserId: "a", appealedAt: rome("2026-12-05T10:00:00"), appealDecision: "ACCEPTED" }),
  ]);
  assert.equal(stats.reported, 4);
  assert.equal(stats.resolvedInChat, 2);
  assert.equal(stats.toTeam, 2);
  assert.equal(stats.decidedByAdmin, 2);
  assert.equal(stats.lateDecisions, 1);
  assert.deepEqual(stats.signals, { team: "YELLOW", late: "RED", appeals: "YELLOW" });
  assert.deepEqual(jobIssueStats([row({})]).signals, { team: "GREEN", late: "GREEN", appeals: "GREEN" });
});
