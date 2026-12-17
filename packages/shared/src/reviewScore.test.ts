import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { reviewScore } from "./reviewScore";

const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 0.005, `${actual} invece di ${expected}`);

describe("reviewScore", () => {
  it("poche recensioni pesano meno di tante", () => {
    // Gli esempi dati a Luca il 17/12.
    near(reviewScore(4.9, 40), 4.8);
    near(reviewScore(5, 5), 4.5);
    near(reviewScore(4.5, 10), 4.333);
    near(reviewScore(5, 1), 4.167);
    near(reviewScore(2, 3), 3.25);
    assert.ok(reviewScore(5, 1) < reviewScore(4.9, 40));
  });

  it("senza recensioni si parte da 4: dopo le buone, prima delle cattive", () => {
    assert.equal(reviewScore(null, 0), 4);
    assert.ok(reviewScore(null, 0) < reviewScore(4.5, 1));
    assert.ok(reviewScore(null, 0) > reviewScore(1, 1));
  });
});
