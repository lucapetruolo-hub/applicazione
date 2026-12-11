import assert from "node:assert/strict";
import { test } from "node:test";
import { identityVerificationStats, type IdentityStatsRow } from "./identityVerificationStats";

// docs/changelog/2026-12-11-motivo-e-coda-verifica-a-mano.md
const at = (iso: string) => new Date(iso);
const row = (over: Partial<IdentityStatsRow>): IdentityStatsRow => ({
  professionalProfileId: "p1",
  manualReview: false,
  status: "APPROVED",
  createdAt: at("2026-12-07T09:00:00Z"),
  decidedAt: at("2026-12-07T09:05:00Z"),
  ...over,
});

test("selfie e controllo a mano contati per persona e per tentativo", () => {
  const stats = identityVerificationStats(
    [
      row({ professionalProfileId: "p1" }),
      row({ professionalProfileId: "p2", status: "DECLINED" }),
      row({ professionalProfileId: "p2", manualReview: true, status: "APPROVED", createdAt: at("2026-12-07T10:00:00Z"), decidedAt: at("2026-12-08T10:00:00Z") }),
      row({ professionalProfileId: "p3", manualReview: true, status: "NEEDS_REVIEW", createdAt: at("2026-12-10T10:00:00Z"), decidedAt: null }),
    ],
    at("2026-12-11T10:00:00Z"),
  );
  assert.equal(stats.professionals, 3);
  assert.equal(stats.manualProfessionals, 2);
  assert.deepEqual(stats.selfie, { professionals: 2, attempts: 2, approved: 1, declined: 1 });
  assert.equal(stats.manual.attempts, 2);
  assert.equal(stats.manual.waiting, 1);
  assert.equal(stats.manual.late, 0);
  assert.equal(stats.signals.manualShare, "RED");
});

test("in ritardo: deciso o ancora in attesa dopo 2 giorni lavorativi (fine settimana e feste non contano)", () => {
  // Avviato venerdì 4/12 alle 10: sabato, domenica e l'8/12 (Immacolata) non contano, scade mercoledì 9/12 alle 10.
  const friday = at("2026-12-04T09:00:00Z");
  const onTime = identityVerificationStats([row({ manualReview: true, status: "DECLINED", createdAt: friday, decidedAt: at("2026-12-09T08:00:00Z") })]);
  assert.equal(onTime.manual.late, 0);
  const lateDecision = identityVerificationStats([row({ manualReview: true, status: "DECLINED", createdAt: friday, decidedAt: at("2026-12-09T12:00:00Z") })]);
  assert.equal(lateDecision.manual.late, 1);
  assert.equal(lateDecision.signals.late, "RED");
  const stillWaiting = identityVerificationStats([row({ manualReview: true, status: "NEEDS_REVIEW", createdAt: friday, decidedAt: null })], at("2026-12-10T09:00:00Z"));
  assert.equal(stillWaiting.manual.late, 1);
});

test("nessuna verifica: tutto a zero, segnali verdi", () => {
  const stats = identityVerificationStats([]);
  assert.equal(stats.professionals, 0);
  assert.equal(stats.signals.manualShare, "GREEN");
  assert.equal(stats.signals.late, "GREEN");
});
