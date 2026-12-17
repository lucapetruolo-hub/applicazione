import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { withFinalDot } from "./sentence";

describe("withFinalDot", () => {
  it("niente doppio punto dopo S.r.l.", () => {
    assert.equal(withFinalDot("Ricci Decorazioni S.r.l."), "Ricci Decorazioni S.r.l.");
    assert.equal(withFinalDot("Mario Rossi"), "Mario Rossi.");
    assert.equal(withFinalDot("Idraulica Rossi s.n.c. "), "Idraulica Rossi s.n.c.");
  });
});
