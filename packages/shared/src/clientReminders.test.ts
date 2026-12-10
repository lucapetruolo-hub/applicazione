import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { clientBookingToDos, clientHeldEmailKind, clientReminderKind, clientToDoEmailTap, clientToDoPath, clientToDos, type ClientToDoBooking, type ClientToDoRequest } from "./clientToDo";

// Email di promemoria e "Tocca a te" dallo stesso calcolo (docs/changelog/2026-12-02-email-e-tocca-a-te.md).
const NOW = new Date("2026-12-10T10:00:00Z");
const REQUEST: ClientToDoRequest = { id: "r1", categoryLabel: "Idraulico", status: "MATCHED", myState: { archivedAt: null }, quotes: [] };

function booking(extra: Partial<ClientToDoBooking> = {}): ClientToDoBooking {
  return {
    id: "b1",
    guidedRequestId: "r1",
    status: "COMPLETED",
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
    issueTypesAllowed: ["BAD_WORK"],
    ...extra,
  };
}

describe("clientReminderKind", () => {
  it("lega ogni promemoria alla sua voce", () => {
    assert.equal(clientReminderKind("JOB_CONFIRM_REMINDER", { bookingId: "b1" }), "CONFIRM_DONE");
    assert.equal(clientReminderKind("REVIEW_REMINDER", { bookingId: "b1" }), "REVIEW");
    assert.equal(clientReminderKind("JOB_EARLY_DONE_ASKED", { bookingId: "b1", reminder: true }), "EARLY_DONE");
    assert.equal(clientReminderKind("QUOTE_DATE_CHANGED", { bookingId: "b1", booked: true, reminder: true }), "DATE_CHANGE");
    assert.equal(clientReminderKind("BOOKING_DATE_CHANGE_UNANSWERED", { bookingId: "b1", audience: "client", proposedBy: "PROFESSIONAL" }), "DATE_CHANGE");
  });

  it("lascia stare gli avvisi di un fatto nuovo e quelli al professionista", () => {
    assert.equal(clientReminderKind("JOB_EARLY_DONE_ASKED", { bookingId: "b1" }), null);
    assert.equal(clientReminderKind("QUOTE_DATE_CHANGED", { bookingId: "b1", booked: true }), null);
    assert.equal(clientReminderKind("BOOKING_DATE_CHANGE_UNANSWERED", { bookingId: "b1", audience: "professional", proposedBy: "PROFESSIONAL" }), null);
    assert.equal(clientReminderKind("BOOKING_DATE_CHANGE_UNANSWERED", { bookingId: "b1", audience: "client", proposedBy: "CLIENT" }), null);
    assert.equal(clientReminderKind("JOB_CONFIRM_REMINDER", {}), null);
    assert.equal(clientReminderKind("NEW_QUOTE", { bookingId: "b1" }), null);
  });
});

describe("clientBookingToDos", () => {
  it("dà tutte le voci del lavoro: il riquadro mostra la prima, l'email controlla la sua", () => {
    const job = booking({ payment: { method: "ONLINE", stage: "AWAITING_BALANCE", balanceDueEurCents: 5000, balanceAutoChargeAt: null, balanceDirect: false, depositEurCents: 2000 } });
    const kinds = clientBookingToDos(REQUEST, job, NOW).map((todo) => todo.kind);
    assert.deepEqual(kinds, ["BALANCE", "CONFIRM_DONE"]);
    // Il riquadro resta com'era: una voce per richiesta, la più urgente.
    assert.deepEqual(clientToDos({ requests: [REQUEST], jobs: new Map([["r1", job]]), now: NOW }).map((todo) => todo.kind), ["BALANCE"]);
  });

  it("lavoro già confermato: niente voce da confermare, quindi niente promemoria", () => {
    const kinds = clientBookingToDos(REQUEST, booking({ clientConfirmedCompletedAt: "2026-12-05T10:00:00.000Z", canReview: true }), NOW).map((todo) => todo.kind);
    assert.deepEqual(kinds, ["REVIEW"]);
  });

  it("recensione già lasciata: nessuna voce", () => {
    assert.deepEqual(clientBookingToDos(REQUEST, booking({ clientConfirmedCompletedAt: "2026-12-05T10:00:00.000Z", hasReview: true }), NOW), []);
  });
});

describe("clientToDoPath", () => {
  it("lo stesso indirizzo per il riquadro e per il pulsante dell'email", () => {
    const todo = { guidedRequestId: "r1", bookingId: "b1", professionalProfileId: null, action: "complete" as const };
    assert.equal(clientToDoPath(todo), "/le-mie-richieste?open=r1&terminato=b1");
    assert.equal(clientToDoPath(todo, true), "/le-mie-richieste?open=r1&problema=b1");
    assert.equal(clientToDoPath({ ...todo, action: "review" }), "/le-mie-richieste?open=r1&recensione=b1");
    assert.equal(clientToDoPath({ ...todo, action: "open" }), "/le-mie-richieste?open=r1");
  });
});

describe("tocchi dalle email", () => {
  it("il link dell'email porta il tipo di voce e la pagina sa cosa contare", () => {
    const todo = { guidedRequestId: "r1", bookingId: "b1", professionalProfileId: null, action: "complete" as const };
    const allGood = new URLSearchParams(clientToDoPath(todo, false, "CONFIRM_DONE").split("?")[1]);
    assert.deepEqual(clientToDoEmailTap(allGood), { kind: "CONFIRM_DONE", event: "EMAIL" });
    const problem = new URLSearchParams(clientToDoPath(todo, true, "CONFIRM_DONE").split("?")[1]);
    assert.deepEqual(clientToDoEmailTap(problem), { kind: "CONFIRM_DONE", event: "EMAIL_PROBLEMA" });
    assert.equal(clientToDoEmailTap(new URLSearchParams("open=r1&terminato=b1")), null);
    assert.equal(clientToDoEmailTap(new URLSearchParams("da=email&voce=INVENTATA")), null);
  });
});

describe("clientHeldEmailKind", () => {
  it("le email dei soldi rimandate guardano il saldo, quella col prezzo da controllare no", () => {
    assert.equal(clientHeldEmailKind("JOB_BALANCE_DUE", { bookingId: "b1", audience: "CLIENT" }), "BALANCE");
    assert.equal(clientHeldEmailKind("JOB_BALANCE_UNPAID", { bookingId: "b1", audience: "CLIENT" }), "BALANCE");
    assert.equal(clientHeldEmailKind("JOB_BALANCE_DUE", { bookingId: "b1", audience: "CLIENT", autoChargeAt: "2026-12-10T10:00:00Z" }), null);
    assert.equal(clientHeldEmailKind("REVIEW_REMINDER", { bookingId: "b1" }), "REVIEW");
    assert.equal(clientReminderKind("JOB_BALANCE_DUE", { bookingId: "b1", audience: "CLIENT" }), null);
  });
});
