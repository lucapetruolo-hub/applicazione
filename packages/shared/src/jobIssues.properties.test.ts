import { test } from "node:test";
import assert from "node:assert/strict";
import fc from "fast-check";
import {
  italianWorkingDay,
  jobIssueChatReplyDueAt,
  jobIssueEvidenceDueAt,
  jobIssueInfoDueAt,
  jobIssueProReminder,
  jobIssueReviewPhase,
} from "./jobIssues";
import { wallClockNow } from "./appointmentTime";

/**
 * Prove a proprietà dei tempi delle segnalazioni
 * (docs/changelog/2026-12-10-tempi-segnalazioni-migliorie.md): migliaia di
 * orari a caso, con le funzioni vere. Hanno trovato i promemoria di notte e la
 * decisione di sabato.
 */
const H = 3_600_000;
const D = 24 * H;
const hourOf = (t: Date) => wallClockNow(t).getUTCHours();
const isNight = (t: Date) => hourOf(t) >= 21 || hourOf(t) < 8;
const anyTime = fc.integer({ min: Date.UTC(2026, 0, 1), max: Date.UTC(2030, 11, 31) }).map((t) => new Date(Math.floor(t / 60_000) * 60_000));

test("nessuna scadenza cade di notte e la decisione cade in un giorno lavorativo", () => {
  fc.assert(
    fc.property(anyTime, (from) => {
      for (const due of [jobIssueChatReplyDueAt(from), jobIssueEvidenceDueAt(from), jobIssueInfoDueAt(from)]) if (isNight(due)) return false;
      const decision = jobIssueReviewPhase({ status: "OPEN", escalatedAt: from, professionalRespondedAt: from, infoRequestedAt: null, infoRespondedAt: null }, from)!.dueAt;
      return !isNight(decision) && italianWorkingDay(wallClockNow(decision));
    }),
    { numRuns: 20_000 },
  );
});

test("i promemoria partono prima della scadenza, mai di notte, al massimo due e una volta sola", () => {
  fc.assert(
    fc.property(anyTime, (created) => {
      const due = jobIssueChatReplyDueAt(created).getTime();
      const sent: string[] = [];
      let key: string | null = null;
      for (let now = Math.ceil(created.getTime() / H) * H; now < due + 2 * H; now += H) {
        const r = jobIssueProReminder(
          { status: "CHAT", assisted: true, createdAt: created, proRepliedAt: null, escalatedAt: null, professionalRespondedAt: null, infoRequestedAt: null, infoRespondedAt: null, proReminderKey: key },
          new Date(now),
        );
        if (!r) continue;
        if (now >= due || isNight(new Date(now))) return false;
        sent.push(r.key);
        key = r.key;
      }
      return new Set(sent).size === sent.length && sent.length <= 2;
    }),
    { numRuns: 2_000 },
  );
});

test("dal passaggio al team alla decisione non passano mai più di 14 giorni (feste comprese)", () => {
  fc.assert(
    fc.property(anyTime, fc.integer({ min: 0, max: 71 }), fc.integer({ min: 0, max: 80 }), (escalated, evidenceH, clientH) => {
      const evidence = new Date(escalated.getTime() + evidenceH * H);
      const asked = new Date(evidence.getTime() + H);
      const clientDue = jobIssueInfoDueAt(asked);
      const answered = asked.getTime() + clientH * H < clientDue.getTime() ? new Date(asked.getTime() + clientH * H) : null;
      const i = { status: "OPEN", escalatedAt: escalated, professionalRespondedAt: evidence, infoRequestedAt: null, infoRespondedAt: null, clientInfoRequestedAt: asked, clientInfoRespondedAt: answered };
      const phase = jobIssueReviewPhase(i, new Date((answered ?? clientDue).getTime() + 1))!;
      assert.equal(phase.phase, "TO_DECIDE");
      return phase.dueAt.getTime() - escalated.getTime() <= 14 * D;
    }),
    { numRuns: 5_000 },
  );
});
