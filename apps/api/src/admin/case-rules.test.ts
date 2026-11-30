import { describe, expect, it } from "vitest";
import { bankDisputeRule, heldReviewRule, refundRule } from "./case-rules";

/** Casi del banco (analisi/admin-automatico/banco/, risposte di Luca): le regole danno la sua decisione finale o non decidono. */
describe("regole: recensioni fermate", () => {
  it("caso 17: stesso telefono, non pubblicare", () => {
    expect(heldReviewRule({ reasons: ["SAME_PHONE"], comment: "Ottimo lavoro, consigliatissimo.", photoCount: 0 })).toMatchObject({ decision: "HIDE", ground: "legge-recensione-falsa" });
  });
  it("caso 18: cliente nuovo, testo che racconta il lavoro e foto, pubblica", () => {
    expect(heldReviewRule({ reasons: ["NEW_CLIENT_DIRECT"], comment: "Gentile e veloce, ha sistemato la tapparella in mezz'ora.", photoCount: 1 })).toMatchObject({ decision: "PUBLISH", ground: null, note: null });
  });
  it("caso 19: lavoro inserito a orario passato e 'Tutto bene.', non pubblicare", () => {
    expect(heldReviewRule({ reasons: ["BOOKED_AFTER_APPOINTMENT"], comment: "Tutto bene.", photoCount: 0 })?.decision).toBe("HIDE");
  });
  it("caso 20: stesso indirizzo, non pubblicare", () => {
    const advice = heldReviewRule({ reasons: ["SAME_ADDRESS"], comment: "Mio figlio è bravissimo, chiamatelo.", photoCount: 0 });
    expect(advice?.decision).toBe("HIDE");
    expect(advice?.reason).toContain("lo stesso indirizzo");
  });
  it("nei dubbi non decide: decide l'IA", () => {
    expect(heldReviewRule({ reasons: ["NEW_CLIENT_DIRECT"], comment: "Bravo.", photoCount: 0 })).toBeNull();
    expect(heldReviewRule({ reasons: ["NEW_CLIENT_DIRECT", "BOOKED_AFTER_APPOINTMENT"], comment: "Gentile e veloce, ha sistemato la tapparella in mezz'ora.", photoCount: 2 })).toBeNull();
    expect(heldReviewRule({ reasons: ["BOOKED_AFTER_APPOINTMENT"], comment: "Ha cambiato il miscelatore della cucina e controllato le perdite.", photoCount: 0 })).toBeNull();
    expect(heldReviewRule({ reasons: [], comment: "Gentile e veloce, ha sistemato la tapparella in mezz'ora.", photoCount: 2 })).toBeNull();
  });
});

const job = { bookingStatus: "COMPLETED", professionalCompleted: true, clientConfirmed: true, autoClosed: false, photoCount: 4, issue: null, paidEurCents: 8000, refundedEurCents: 0 };

describe("regole: contestazioni in banca", () => {
  it("caso soldi 1: lavoro finito, confermato, con foto: mandare le prove", () => {
    const advice = bankDisputeRule(job);
    expect(advice?.decision).toBe("CONTEST");
    expect(advice?.note).toContain("le 4 foto");
  });
  it("chiuso senza segnalazioni del cliente: mandare le prove", () => {
    expect(bankDisputeRule({ ...job, clientConfirmed: false, autoClosed: true, photoCount: 0 })?.note).toContain("chiusura del lavoro senza segnalazioni");
  });
  it("annullato, già rimborsato o problema accolto: non mandare le prove", () => {
    expect(bankDisputeRule({ ...job, bookingStatus: "CANCELED" })?.decision).toBe("DONT_CONTEST");
    expect(bankDisputeRule({ ...job, refundedEurCents: 8000 })?.decision).toBe("DONT_CONTEST");
    expect(bankDisputeRule({ ...job, issue: { status: "UPHELD" } })?.decision).toBe("DONT_CONTEST");
  });
  it("caso soldi 2 e problemi aperti: non decide, decide l'IA", () => {
    expect(bankDisputeRule({ ...job, bookingStatus: "CONFIRMED", professionalCompleted: false, clientConfirmed: false, photoCount: 0 })).toBeNull();
    expect(bankDisputeRule({ ...job, issue: { status: "OPEN" } })).toBeNull();
    expect(bankDisputeRule({ ...job, clientConfirmed: false })).toBeNull();
  });
  it("un problema respinto non ferma la regola", () => {
    expect(bankDisputeRule({ ...job, issue: { status: "REJECTED" } })?.decision).toBe("CONTEST");
  });
});

describe("regole: rimborsi chiesti", () => {
  it("caso soldi 6: lo chiede il professionista (pagato due volte), approvato", () => {
    expect(refundRule({ byProfessional: true, amountEurCents: 8000, paidEurCents: 16000, refundedEurCents: 0 })?.decision).toBe("REFUND_APPROVED");
  });
  it("caso soldi 7 e importi troppo alti: non decide", () => {
    expect(refundRule({ byProfessional: false, amountEurCents: 8000, paidEurCents: 8000, refundedEurCents: 0 })).toBeNull();
    expect(refundRule({ byProfessional: true, amountEurCents: 8000, paidEurCents: 8000, refundedEurCents: 1000 })).toBeNull();
    expect(refundRule({ byProfessional: true, amountEurCents: 0, paidEurCents: 8000, refundedEurCents: 0 })).toBeNull();
  });
});
