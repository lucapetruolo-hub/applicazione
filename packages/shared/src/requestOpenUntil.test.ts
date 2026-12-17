import { test } from "node:test";
import assert from "node:assert/strict";
import { pastPreferredDateLimit, requestOpenUntil } from "./requestOpenUntil";

test("una richiesta per il 15/12 non resta aperta fino a febbraio", () => {
  const expiresAt = new Date("2027-02-13T10:00:00Z");
  const preferred = new Date("2026-12-15T00:00:00Z");
  assert.equal(requestOpenUntil(expiresAt, preferred)?.toISOString(), "2026-12-23T00:00:00.000Z");
});

test("la scadenza di sempre resta il tetto, e senza data non cambia nulla", () => {
  const expiresAt = new Date("2027-01-10T10:00:00Z");
  assert.equal(requestOpenUntil(expiresAt, new Date("2027-03-01T00:00:00Z")), expiresAt);
  assert.equal(requestOpenUntil(expiresAt, null), expiresAt);
});

test("si chiude dall'ottavo giorno dopo quello scelto", () => {
  const limit = pastPreferredDateLimit(new Date("2026-12-23T00:00:01Z"));
  assert.ok(new Date("2026-12-15T00:00:00Z") < limit);
  assert.ok(!(new Date("2026-12-16T00:00:00Z") < limit));
});
