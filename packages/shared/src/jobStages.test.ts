import { test } from "node:test";
import assert from "node:assert/strict";
import { currentStage, jobStagesAllowed, stageAmountsEurCents, stagePercentsError, stagePlanLine } from "./jobStages";

test("tappe: controlli delle percentuali", () => {
  assert.equal(stagePercentsError([], 30), null);
  assert.equal(stagePercentsError([40], 30), null);
  assert.equal(stagePercentsError([30, 30], 30), null);
  assert.match(stagePercentsError([30, 30, 10], 10) ?? "", /Al massimo 2/);
  assert.match(stagePercentsError([5], 20) ?? "", /almeno il 10%/);
  assert.match(stagePercentsError([40, 30], 30) ?? "", /100%.*almeno il 10%/);
});

test("tappe: importi sul prezzo minimo e quando si possono usare", () => {
  assert.deepEqual(stageAmountsEurCents(100_000, [40, 25]), [40_000, 25_000]);
  assert.equal(jobStagesAllowed({ workDays: 5, paymentOptions: ["ONLINE", "DIRECT"] }), true);
  assert.equal(jobStagesAllowed({ workDays: 4, paymentOptions: ["ONLINE"] }), false);
  assert.equal(jobStagesAllowed({ workDays: 6, paymentOptions: ["MIXED", "DIRECT"] }), false);
  assert.equal(stagePlanLine(30, [40]), "Acconto 30% all'accettazione · tappa 1 40% durante il lavoro · saldo alla fine");
});

test("tappe: la prossima è la prima non pagata né chiusa", () => {
  const s = currentStage([
    { number: 2, status: "PENDING" as const },
    { number: 1, status: "PAID" as const },
  ]);
  assert.equal(s?.number, 2);
  assert.equal(currentStage([{ number: 1, status: "CANCELED" as const }]), null);
});
