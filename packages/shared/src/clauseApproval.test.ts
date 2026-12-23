import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CLAUSES_APPROVAL_TEXT, HEAVY_CLAUSES, HEAVY_CLAUSE_POINTS, clausesApplyTo } from "./clauseApproval";

describe("clausole da approvare a parte", () => {
  it("elenca i punti dei Termini uno per uno, con i 20 € scritti", () => {
    assert.equal(HEAVY_CLAUSE_POINTS, "2, 4, 5, 6, 9 e 10");
    assert.match(CLAUSES_APPROVAL_TEXT, /in modo specifico i punti 2, 4, 5, 6, 9 e 10/);
    assert.match(HEAVY_CLAUSES.find((c) => c.point === 5)!.lines.join(" "), /20 €/);
  });

  it("vale con partita IVA e per le aziende, non per chi lavora come privato", () => {
    assert.equal(clausesApplyTo("SOLE_PROPRIETOR"), true);
    assert.equal(clausesApplyTo("BUSINESS"), true);
    assert.equal(clausesApplyTo("PRIVATE_INDIVIDUAL"), false);
    assert.equal(clausesApplyTo(null), false);
  });
});
