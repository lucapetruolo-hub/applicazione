import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  SERIOUS_INCIDENT_HOLD_DAYS,
  SERIOUS_INCIDENT_REPORT_PREFIX,
  isSeriousIncidentReason,
  reportSeriousIncidentSchema,
  seriousIncidentHoldUntil,
  seriousIncidentLabel,
  seriousIncidentReportable,
} from "./seriousIncident";

// docs/changelog/2026-12-17-segnala-un-fatto-grave.md
describe("Segnala un fatto grave", () => {
  const now = new Date("2026-12-17T15:00:00Z");

  it("si segnala da un'ora prima dell'inizio fino a 30 giorni dopo, mai su un lavoro non fissato", () => {
    assert.equal(seriousIncidentReportable({ status: "CONFIRMED", scheduledAt: "2026-12-17T15:30:00Z" }, now), true);
    assert.equal(seriousIncidentReportable({ status: "CONFIRMED", scheduledAt: "2026-12-17T17:00:00Z" }, now), false);
    assert.equal(seriousIncidentReportable({ status: "COMPLETED", scheduledAt: "2026-11-18T15:00:00Z" }, now), true);
    assert.equal(seriousIncidentReportable({ status: "COMPLETED", scheduledAt: "2026-11-16T15:00:00Z" }, now), false);
    assert.equal(seriousIncidentReportable({ status: "PENDING", scheduledAt: "2026-12-17T14:00:00Z" }, now), false);
    assert.equal(seriousIncidentReportable({ status: "CANCELED", scheduledAt: "2026-12-17T14:00:00Z" }, now), true);
  });

  it("le richieste restano ferme al massimo 7 giorni", () => {
    assert.equal(seriousIncidentHoldUntil(now).getTime() - now.getTime(), SERIOUS_INCIDENT_HOLD_DAYS * 24 * 60 * 60_000);
  });

  it("racconto di almeno 20 caratteri e dichiarazione di verità obbligatori", () => {
    const ok = { kind: "HURT", description: "Il bambino è caduto dalle scale del parco.", goodFaith: true };
    assert.equal(reportSeriousIncidentSchema.safeParse(ok).success, true);
    assert.equal(reportSeriousIncidentSchema.safeParse({ ...ok, description: "È caduto." }).success, false);
    assert.equal(reportSeriousIncidentSchema.safeParse({ ...ok, goodFaith: false }).success, false);
    assert.equal(reportSeriousIncidentSchema.safeParse({ ...ok, kind: "ALTRO" }).success, false);
  });

  it("il motivo salvato si riconosce dal prefisso", () => {
    assert.equal(isSeriousIncidentReason(`${SERIOUS_INCIDENT_REPORT_PREFIX}${seriousIncidentLabel("ANIMAL")}`), true);
    assert.equal(isSeriousIncidentReason("Problema sull'intervento: Altro"), false);
    assert.equal(isSeriousIncidentReason(null), false);
  });
});

it("fatto grave in Da fare: scadenza a 24 ore, poi in ritardo", async () => {
  const { seriousIncidentDue } = await import("./seriousIncident");
  const created = new Date("2026-12-17T10:00:00Z");
  assert.equal(seriousIncidentDue(created, new Date("2026-12-18T09:59:00Z")).overdue, false);
  assert.equal(seriousIncidentDue(created, new Date("2026-12-18T10:01:00Z")).overdue, true);
  assert.equal(seriousIncidentDue(created).dueAt.toISOString(), "2026-12-18T10:00:00.000Z");
});
