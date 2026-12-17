import { test } from "node:test";
import assert from "node:assert/strict";
import { choiceReminderCreatedBefore, requestChoiceReminderAt, requestCloseLimits, requestOpenUntil } from "./requestOpenUntil";

const sent = new Date("2026-12-14T10:00:00Z");

test("con il giorno scelto: fino a 15 giorni dopo, non due mesi dall'invio", () => {
  const until = requestOpenUntil({ expiresAt: new Date("2027-02-12T10:00:00Z"), preferredDate: new Date("2026-12-15T00:00:00Z"), createdAt: sent });
  assert.equal(until?.toISOString(), "2026-12-31T00:00:00.000Z");
});

test("con il giorno scelto lontano: resta aperta fino a 15 giorni dopo anche oltre i 60", () => {
  const until = requestOpenUntil({ expiresAt: new Date("2027-02-12T10:00:00Z"), preferredDate: new Date("2027-03-01T00:00:00Z"), createdAt: sent });
  assert.equal(until?.toISOString(), "2027-03-17T00:00:00.000Z");
});

test("urgente: una settimana dall'invio", () => {
  const until = requestOpenUntil({ expiresAt: new Date("2027-01-13T10:00:00Z"), isUrgent: true, preferredDate: new Date("2026-12-14T00:00:00Z"), createdAt: sent });
  assert.equal(until?.toISOString(), "2026-12-21T10:00:00.000Z");
});

test("senza giorno scelto: 30 giorni dall'invio; mai arrivata a nessuno: niente scadenza", () => {
  const expiresAt = new Date("2027-02-12T10:00:00Z");
  assert.equal(requestOpenUntil({ expiresAt, createdAt: sent })?.toISOString(), "2027-01-13T10:00:00.000Z");
  assert.equal(requestOpenUntil({ expiresAt: null, preferredDate: new Date("2026-12-15T00:00:00Z") }), null);
});

test("limiti per chiudere adesso", () => {
  const limits = requestCloseLimits(new Date("2026-12-31T00:00:01Z"));
  assert.ok(new Date("2026-12-15T00:00:00Z") < limits.preferredDateBefore);
  assert.ok(!(new Date("2026-12-16T00:00:00Z") < limits.preferredDateBefore));
  assert.equal(limits.urgentCreatedBefore.toISOString(), "2026-12-24T00:00:01.000Z");
  assert.equal(limits.undatedCreatedBefore.toISOString(), "2026-12-01T00:00:01.000Z");
  assert.equal(limits.weekCreatedBefore.toISOString(), "2026-12-16T00:00:01.000Z");
});

test("mestiere che nessuno fa ancora: restano i 60 giorni promessi", () => {
  const expiresAt = new Date("2027-02-12T10:00:00Z");
  assert.equal(requestOpenUntil({ expiresAt, createdAt: sent, preferredDate: new Date("2026-12-15T00:00:00Z"), waitingTrade: "parquettista" }), expiresAt);
});

test("senza giorno ma \"In settimana\": 15 giorni dall'invio", () => {
  const until = requestOpenUntil({ expiresAt: new Date("2027-02-12T10:00:00Z"), createdAt: sent, timing: "WEEK" });
  assert.equal(until?.toISOString(), "2026-12-29T10:00:00.000Z");
});

const sentDec1 = new Date("2026-12-01T09:00:00.000Z");

test("Hai trovato qualcuno? senza giorno, con calma: dopo 15 giorni dei 30", () => {
    const at = requestChoiceReminderAt({ expiresAt: new Date("2027-01-30T09:00:00.000Z"), createdAt: sentDec1, timing: "CALM" });
    assert.equal(at?.toISOString(), "2026-12-16T09:00:00.000Z");
});
test("Hai trovato qualcuno? urgente: dopo tre giorni e mezzo", () => {
    const at = requestChoiceReminderAt({ expiresAt: new Date("2026-12-08T09:00:00.000Z"), createdAt: sentDec1, isUrgent: true });
    assert.equal(at?.toISOString(), "2026-12-04T21:00:00.000Z");
    assert.ok(at!.getTime() >= sentDec1.getTime() + 3.5 * 24 * 3600 * 1000 - 1);
    assert.equal(choiceReminderCreatedBefore(new Date("2026-12-04T21:00:00.000Z")).toISOString(), sentDec1.toISOString());
});
test("Hai trovato qualcuno? mestiere che nessuno fa o senza scadenza: niente avviso", () => {
    assert.equal(requestChoiceReminderAt({ expiresAt: new Date("2027-01-30T09:00:00.000Z"), createdAt: sentDec1, waitingTrade: "Parquettista" }), null);
    assert.equal(requestChoiceReminderAt({ expiresAt: null, createdAt: sentDec1 }), null);
});
