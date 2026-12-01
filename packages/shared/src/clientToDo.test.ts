import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { clientToDos, nextClientAppointment, type ClientToDoBooking, type ClientToDoRequest } from "./clientToDo";

const NOW = new Date("2026-12-01T10:00:00Z"); // 11:00 a Roma

function request(id: string, extra: Partial<ClientToDoRequest> = {}): ClientToDoRequest {
  return { id, categoryLabel: "Idraulico", status: "OPEN", myState: { archivedAt: null }, quotes: [], ...extra };
}

function booking(id: string, extra: Partial<ClientToDoBooking> = {}): ClientToDoBooking {
  return {
    id: `b-${id}`,
    guidedRequestId: id,
    status: "CONFIRMED",
    businessName: "Mario Rossi",
    professionalProfileId: "p1",
    scheduledAt: "2026-12-03T09:00:00.000Z",
    scheduledEndAt: "2026-12-03T11:00:00.000Z",
    onTheWayAt: null,
    canReview: false,
    hasReview: false,
    clientConfirmedCompletedAt: null,
    reopenRequestedBy: null,
    issue: null,
    payment: null,
    dateChange: null,
    ...extra,
  };
}

const quote = (status: "SENT" | "REJECTED", min: number, who = "Mario Rossi") => ({
  professionalProfileId: who,
  businessName: who,
  status,
  items: [{ priceMinEurCents: min, priceMaxEurCents: min + 2000 }],
});

describe("clientToDos", () => {
  it("preventivi da guardare: quanti e il prezzo più basso", () => {
    const [todo] = clientToDos({ requests: [request("r1", { quotes: [quote("SENT", 8000, "A"), quote("SENT", 9000, "B"), quote("REJECTED", 5000, "C")] })], jobs: new Map(), now: NOW });
    assert.equal(todo?.kind, "QUOTES");
    assert.equal(todo?.title, "Idraulico · 2 preventivi");
    assert.match(todo!.text, /^Da 80,00 €/);
    assert.equal(todo?.actionLabel, "Confronta i preventivi");
  });

  it("niente da fare per un appuntamento futuro senza novità, né per le richieste archiviate", () => {
    const requests = [request("r1"), request("r2", { myState: { archivedAt: "2026-11-30T10:00:00Z" }, quotes: [quote("SENT", 8000)] })];
    assert.deepEqual(clientToDos({ requests, jobs: new Map([["r1", booking("r1")]]), now: NOW }), []);
  });

  it("lavoro finito da confermare, poi recensione", () => {
    const past = { scheduledAt: "2026-11-30T09:00:00.000Z", scheduledEndAt: "2026-11-30T10:00:00.000Z" };
    assert.equal(clientToDos({ requests: [request("r1")], jobs: new Map([["r1", booking("r1", past)]]), now: NOW })[0]?.action, "complete");
    assert.equal(clientToDos({ requests: [request("r1")], jobs: new Map([["r1", booking("r1", { ...past, status: "COMPLETED", canReview: true })]]), now: NOW })[0]?.action, "review");
    // Lavoro in corso: non si chiede ancora di confermarlo.
    const inProgress = { scheduledAt: "2026-12-01T09:00:00.000Z", scheduledEndAt: "2026-12-01T13:00:00.000Z" };
    assert.deepEqual(clientToDos({ requests: [request("r1")], jobs: new Map([["r1", booking("r1", inProgress)]]), now: NOW }), []);
  });

  it("saldo online da pagare, non quando parte da solo sulla carta", () => {
    const payment = { method: "ONLINE" as const, stage: "AWAITING_BALANCE" as const, balanceDueEurCents: 12000, balanceAutoChargeAt: null, balanceDirect: false, depositEurCents: 2000 };
    const due = clientToDos({ requests: [request("r1")], jobs: new Map([["r1", booking("r1", { status: "COMPLETED", hasReview: true, payment })]]), now: NOW });
    assert.equal(due[0]?.actionLabel, "Paga 120,00 €");
    const auto = clientToDos({ requests: [request("r1")], jobs: new Map([["r1", booking("r1", { status: "COMPLETED", hasReview: true, payment: { ...payment, balanceAutoChargeAt: "2026-12-02T10:00:00Z" } })]]), now: NOW });
    assert.deepEqual(auto, []);
  });

  it("una voce per richiesta, la più urgente prima", () => {
    const requests = [request("r1", { quotes: [quote("SENT", 8000)] }), request("r2")];
    const jobs = new Map([["r2", booking("r2", { dateChange: { proposedBy: "PROFESSIONAL", start: "2026-12-05T08:00:00.000Z", end: "2026-12-05T10:00:00.000Z" } })]]);
    const chats = [{ guidedRequestId: "r2", professionalProfileId: "p1", businessName: "Mario Rossi", messageCount: 2 }];
    const list = clientToDos({ requests, jobs, chats, now: NOW });
    assert.deepEqual(list.map((t) => t.kind), ["DATE_CHANGE", "QUOTES"]);
    assert.match(list[0]!.text, /sabato 5 dicembre, 08:00–10:00/);
  });

  it("messaggio senza risposta quando non c'è altro da fare", () => {
    const chats = [{ guidedRequestId: "r1", professionalProfileId: "p1", businessName: "Mario Rossi", messageCount: 1 }];
    const [todo] = clientToDos({ requests: [request("r1")], jobs: new Map(), chats, now: NOW });
    assert.equal(todo?.action, "chat");
    assert.equal(todo?.professionalProfileId, "p1");
  });

  it("problema: rimborso proposto dal professionista", () => {
    const issue = { status: "CHAT" as const, refundOfferEurCents: 3000, proRepliedInChat: true };
    const [todo] = clientToDos({ requests: [request("r1")], jobs: new Map([["r1", booking("r1", { status: "COMPLETED", issue })]]), now: NOW });
    assert.equal(todo?.kind, "ISSUE");
    assert.match(todo!.text, /30,00 €/);
  });
});

describe("nextClientAppointment", () => {
  it("il primo appuntamento confermato non ancora finito", () => {
    const jobs = new Map([
      ["r1", booking("r1", { scheduledAt: "2026-12-09T14:00:00.000Z", scheduledEndAt: "2026-12-09T15:00:00.000Z" })],
      ["r2", booking("r2")],
      ["r3", booking("r3", { scheduledAt: "2026-11-20T09:00:00.000Z", scheduledEndAt: null })],
    ]);
    const next = nextClientAppointment({ requests: [request("r1"), request("r2"), request("r3")], jobs }, NOW);
    assert.equal(next?.guidedRequestId, "r2");
    assert.equal(next?.when, "Giovedì 3 dicembre, 09:00–11:00");
  });
});
