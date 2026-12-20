import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { clientHeldEmailKind, jobName, clientReminderKind, clientToDoKey, clientToDos, nextClientAppointment, refundDeadlineDay, type ClientToDoBooking, type ClientToDoRequest } from "./clientToDo";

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

  it("da quando aspettano i preventivi, in giorni di calendario italiani", () => {
    const sent = (sentAt: string, who: string) => ({ ...quote("SENT", 8000, who), sentAt });
    const one = (sentAt: string) => clientToDos({ requests: [request("r1", { quotes: [sent(sentAt, "A")] })], jobs: new Map(), now: NOW })[0]!.text;
    assert.match(one("2026-12-01T07:00:00Z"), /^Arrivato oggi\. Prezzo da 80,00 €/);
    // Conta il giorno in Italia, non in UTC: le 23:30 UTC del 30/11 sono già il 1/12 in Italia.
    assert.match(one("2026-11-30T23:30:00Z"), /^Arrivato oggi\./);
    assert.match(one("2026-11-30T22:30:00Z"), /^Arrivato ieri\./);
    assert.match(one("2026-11-27T10:00:00Z"), /^Aspetta da 4 giorni\./);
    const two = clientToDos({ requests: [request("r1", { quotes: [sent("2026-11-29T10:00:00Z", "A"), sent("2026-12-01T08:00:00Z", "B")] })], jobs: new Map(), now: NOW })[0]!.text;
    assert.match(two, /^Il primo aspetta da 2 giorni\. Da 80,00 €/);
  });

  it("Com'è andata?: la data entro cui chiedere un rimborso e la conseguenza", () => {
    const past = { scheduledAt: "2026-11-30T09:00:00.000Z", scheduledEndAt: "2026-11-30T10:00:00.000Z", issueRefundDeadline: "2026-12-07T10:00:00.000Z" };
    const text = (extra: Partial<ClientToDoBooking>) => clientToDos({ requests: [request("r1")], jobs: new Map([["r1", booking("r1", { ...past, ...extra })]]), now: NOW })[0]!.text;
    assert.match(text({}), /per un problema puoi chiedere un rimborso fino a lunedì 7 dicembre\.$/);
    assert.match(text({ status: "COMPLETED" }), /Se non rispondi entro lunedì 7 dicembre il lavoro si considera confermato e non potrai più chiedere un rimborso\.$/);
    // Data passata o assente: niente frase sulla scadenza.
    assert.equal(text({ issueRefundDeadline: "2026-11-30T10:00:00.000Z" }), "Com'è andata? Se è tutto a posto conferma che il lavoro è terminato.");
    assert.equal(text({ issueRefundDeadline: null }), "Com'è andata? Se è tutto a posto conferma che il lavoro è terminato.");
  });

  // Giro delle novità del 17/12/2026: un lavoro interrotto non è "terminato".
  it("lavoro interrotto: Tocca a te dice che l'ha interrotto, mai terminato", () => {
    const past = { scheduledAt: "2026-11-30T09:00:00.000Z", scheduledEndAt: "2026-11-30T10:00:00.000Z", issueRefundDeadline: null };
    const todo = clientToDos({ requests: [request("r1")], jobs: new Map([["r1", booking("r1", { ...past, status: "COMPLETED", interruptedAt: "2026-11-30T09:30:00.000Z" })]]), now: NOW })[0]!;
    assert.equal(todo.text, "Ha interrotto il lavoro prima della fine. Com'è andata?");
    assert.equal(todo.tag, "Lavoro interrotto");
    assert.doesNotMatch(todo.text, /terminato/);
  });

  it("Com'è andata?: Tutto bene, e C'è stato un problema solo se si può ancora segnalare", () => {
    const past = { scheduledAt: "2026-11-30T09:00:00.000Z", scheduledEndAt: "2026-11-30T10:00:00.000Z" };
    const [withIssue] = clientToDos({ requests: [request("r1")], jobs: new Map([["r1", booking("r1", { ...past, issueTypesAllowed: ["NOT_DONE_WELL"] })]]), now: NOW });
    assert.equal(withIssue?.actionLabel, "Tutto bene");
    assert.equal(withIssue?.problemLabel, "C'è stato un problema");
    assert.match(withIssue!.text, /Com'è andata\?/);
    const [noIssue] = clientToDos({ requests: [request("r1")], jobs: new Map([["r1", booking("r1", past)]]), now: NOW });
    assert.equal(noIssue?.problemLabel, undefined);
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

  it("nuova data o giorni in più: frase giusta, mai \"spostare a dal\" (giro delle novità del 17/12)", () => {
    const moved = clientToDos({ requests: [request("r1")], jobs: new Map([["r1", booking("r1", { dateChange: { proposedBy: "PROFESSIONAL", start: "2026-12-16T07:00:00.000Z", end: "2026-12-21T15:00:00.000Z" } })]]), now: NOW });
    assert.equal(moved[0]!.tag, "Nuova data proposta");
    assert.match(moved[0]!.text, /^Propone una nuova data: dal/);
    assert.doesNotMatch(moved[0]!.text, /a dal/);
    const longer = clientToDos({ requests: [request("r1")], jobs: new Map([["r1", booking("r1", { dateChange: { proposedBy: "PROFESSIONAL", start: "2026-12-16T07:00:00.000Z", end: "2026-12-21T15:00:00.000Z", extraDay: true } })]]), now: NOW });
    assert.equal(longer[0]!.tag, "Giorni in più");
    assert.match(longer[0]!.text, /^Gli servono più giorni: il lavoro diventerebbe dal/);
  });

  it("voce in più da accettare (docs/changelog/2026-12-10-lavori-aggiungi-al-lavoro-migliorie.md)", () => {
    const one = clientToDos({ requests: [request("r1")], jobs: new Map([["r1", booking("r1", { extraItems: [{ status: "PROPOSED", name: "Rubinetto", priceEurCents: 4500 }, { status: "ACCEPTED", name: "Sifone", priceEurCents: 3000 }] })]]), now: NOW });
    assert.equal(one[0]?.kind, "EXTRA_ITEM");
    assert.match(one[0]!.text, /"Rubinetto" per 45,00 €/);
    const two = clientToDos({ requests: [request("r1")], jobs: new Map([["r1", booking("r1", { extraItems: [{ status: "PROPOSED", name: "A", priceEurCents: 1000 }, { status: "PROPOSED", name: "B", priceEurCents: 2000 }] })]]), now: NOW });
    assert.equal(two[0]?.tag, "2 voci in più");
    assert.match(two[0]!.text, /30,00 € in tutto/);
    const closed = clientToDos({ requests: [request("r1")], jobs: new Map([["r1", booking("r1", { status: "COMPLETED", hasReview: true, extraItems: [{ status: "PROPOSED", name: "A", priceEurCents: 1000 }] })]]), now: NOW });
    assert.equal(closed.some((t) => t.kind === "EXTRA_ITEM"), false);
  });

  it("tappa da confermare o da pagare (docs/changelog/2026-12-11-lavori-tappe-migliorie.md)", () => {
    const done = clientToDos({ requests: [request("r1")], jobs: new Map([["r1", booking("r1", { jobStages: [{ status: "PAID", number: 1, amountEurCents: 10000 }, { status: "DONE", number: 2, amountEurCents: 20000 }] })]]), now: NOW });
    assert.equal(done[0]?.kind, "STAGE");
    assert.equal(done[0]?.tag, "Tappa 2 finita");
    assert.match(done[0]!.text, /200,00 €/);
    const due = clientToDos({ requests: [request("r1")], jobs: new Map([["r1", booking("r1", { jobStages: [{ status: "AWAITING_PAYMENT", number: 1, amountEurCents: 10000 }] })]]), now: NOW });
    assert.equal(due[0]?.tag, "Tappa 1 da pagare");
    assert.equal(due[0]?.actionLabel, "Paga la tappa");
    const none = clientToDos({ requests: [request("r1")], jobs: new Map([["r1", booking("r1", { jobStages: [{ status: "PENDING", number: 1, amountEurCents: 10000 }] })]]), now: NOW });
    assert.equal(none.some((t) => t.kind === "STAGE"), false);
    assert.equal(clientReminderKind("JOB_STAGE_DONE", { bookingId: "b1", reminder: true }), "STAGE");
    assert.equal(clientReminderKind("JOB_STAGE_DONE", { bookingId: "b1" }), null);
    assert.equal(clientHeldEmailKind("JOB_STAGE_PAYMENT_DUE", { bookingId: "b1" }), "STAGE");
  });

  it("messaggio senza risposta quando non c'è altro da fare", () => {
    const chats = [{ guidedRequestId: "r1", professionalProfileId: "p1", businessName: "Mario Rossi", messageCount: 1 }];
    const [todo] = clientToDos({ requests: [request("r1")], jobs: new Map(), chats, now: NOW });
    assert.equal(todo?.action, "chat");
    assert.equal(todo?.professionalProfileId, "p1");
  });

  it("una voce per ogni professionista che aspetta una risposta, anche sulla stessa richiesta", () => {
    const chats = [
      { guidedRequestId: "r1", professionalProfileId: "p2", businessName: "Luigi Bianchi", messageCount: 1 },
      { guidedRequestId: "r1", professionalProfileId: "p3", businessName: "Anna Verdi", messageCount: 2 },
      // Doppione dello stesso professionista: una voce sola.
      { guidedRequestId: "r1", professionalProfileId: "p3", businessName: "Anna Verdi", messageCount: 2 },
    ];
    const list = clientToDos({ requests: [request("r1", { quotes: [quote("SENT", 8000, "p2")] })], jobs: new Map(), chats, now: NOW });
    // p2 ha già la voce del preventivo: niente seconda voce per lui; p3 ha la sua.
    assert.deepEqual(list.map((t) => t.kind), ["QUOTES", "CHAT"]);
    assert.equal(list[1]!.professionalProfileId, "p3");
    const two = clientToDos({ requests: [request("r1")], jobs: new Map(), chats, now: NOW });
    assert.deepEqual(two.map((t) => t.professionalProfileId), ["p2", "p3"]);
    assert.equal(new Set(two.map(clientToDoKey)).size, 2);
  });

  it("problema: rimborso proposto dal professionista", () => {
    const issue = { status: "CHAT" as const, refundOfferEurCents: 3000, proRepliedInChat: true };
    const [todo] = clientToDos({ requests: [request("r1")], jobs: new Map([["r1", booking("r1", { status: "COMPLETED", issue })]]), now: NOW });
    assert.equal(todo?.kind, "ISSUE");
    assert.match(todo!.text, /30,00 €/);
  });
});

describe("refundDeadlineDay", () => {
  it("il giorno per esteso, niente se manca o è passato", () => {
    assert.equal(refundDeadlineDay("2026-12-07T10:00:00.000Z", NOW), "lunedì 7 dicembre");
    assert.equal(refundDeadlineDay("2026-11-30T10:00:00.000Z", NOW), null);
    assert.equal(refundDeadlineDay(null, NOW), null);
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
  // Prova alla cieca del 17/12/2026 (docs/changelog/2026-12-17-dubbi-prova-alla-cieca.md).
  it("recensione a una ditta con un altro lavoro da fare: dice quale lavoro", () => {
    const done = booking("r1", { status: "COMPLETED", canReview: true, clientConfirmedCompletedAt: "2026-11-25T12:00:00.000Z", scheduledAt: "2026-11-24T09:00:00.000Z", scheduledEndAt: "2026-11-24T11:00:00.000Z" });
    const alone = clientToDos({ requests: [request("r1")], jobs: new Map([["r1", done]]), now: NOW }).find((t) => t.kind === "REVIEW");
    assert.equal(alone?.text, "Com'è andata? La tua recensione aiuta gli altri a scegliere.");
    const next = booking("r2");
    const both = clientToDos({ requests: [request("r1"), request("r2")], jobs: new Map([["r1", done], ["r2", next]]), now: NOW }).find((t) => t.kind === "REVIEW");
    assert.equal(both?.text, "Com'è andato il lavoro di martedì 24 novembre? La tua recensione aiuta gli altri a scegliere.");
    const other = clientToDos({ requests: [request("r1"), request("r2")], jobs: new Map([["r1", done], ["r2", booking("r2", { professionalProfileId: "p2" })]]), now: NOW }).find((t) => t.kind === "REVIEW");
    assert.equal(other?.text, alone?.text);
  });
  // Quarta prova alla cieca, Luca sì il 20/12 (docs/changelog/2026-12-20-meno-di-48-ore-e-recensione.md).
  it("recensione di un lavoro interrotto: si può lasciare anche più avanti", () => {
    const done = booking("r1", { status: "COMPLETED", canReview: true, interruptedAt: "2026-11-24T10:00:00.000Z", clientConfirmedCompletedAt: "2026-11-25T12:00:00.000Z", scheduledAt: "2026-11-24T09:00:00.000Z", scheduledEndAt: "2026-11-24T11:00:00.000Z" });
    const todo = clientToDos({ requests: [request("r1")], jobs: new Map([["r1", done]]), now: NOW }).find((t) => t.kind === "REVIEW");
    assert.equal(todo?.text, "Com'è andata? La tua recensione aiuta gli altri a scegliere. Se il lavoro riprenderà, puoi lasciarla anche più avanti.");
    // Con un altro lavoro della stessa ditta (foto del 20/12: la frase spariva).
    const both = clientToDos({ requests: [request("r1"), request("r2")], jobs: new Map([["r1", done], ["r2", booking("r2")]]), now: NOW }).find((t) => t.kind === "REVIEW");
    assert.equal(both?.text, "Com'è andato il lavoro di martedì 24 novembre? La tua recensione aiuta gli altri a scegliere. Se il lavoro riprenderà, puoi lasciarla anche più avanti.");
  });
  // Seconda prova alla cieca, Luca sì il 18/12 (docs/changelog/2026-12-18-migliorie-prova-alla-cieca.md).
  it("nome del lavoro nelle voci: l'inizio della descrizione", () => {
    assert.equal(jobName({ categoryLabel: "Imbianchino", description: null }), "Imbianchino");
    assert.equal(jobName({ categoryLabel: "Imbianchino", description: "Tinteggiatura del soggiorno. Colore bianco." }), "Tinteggiatura del soggiorno");
    assert.equal(
      jobName({ categoryLabel: "Imbianchino", description: "Imbiancare tutto l'appartamento (tre stanze, cucina, bagno e corridoio), circa 85 mq." }),
      "Imbiancare tutto l'appartamento",
    );
    assert.equal(jobName({ categoryLabel: "Idraulico", description: "Sostituire la caldaia murale a condensazione della cucina con una nuova" }), "Sostituire la caldaia murale a…");
    const [todo] = clientToDos({ requests: [request("r1", { description: "Perdita sotto il lavello." })], jobs: new Map([["r1", booking("r1", { dateChange: { proposedBy: "PROFESSIONAL", start: "2026-12-04T09:00:00.000Z", end: "2026-12-04T11:00:00.000Z" } })]]), now: NOW });
    assert.equal(todo?.title, "Mario Rossi · Perdita sotto il lavello");
  });
});
