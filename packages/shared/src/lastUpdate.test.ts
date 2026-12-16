import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { lastUpdateOf, lastUpdateText } from "./lastUpdate";

describe("lastUpdateText", () => {
  it("passi automatici: il testo della cronologia senza il punto finale", () => {
    assert.equal(lastUpdateText({ actor: "CLIENT", automatic: true, hidden: false, message: "Il cliente ha accettato il preventivo." }, "PROFESSIONAL"), "Il cliente ha accettato il preventivo");
    assert.equal(lastUpdateText({ actor: "SYSTEM", automatic: false, hidden: false, message: "La richiesta è stata chiusa per scadenza." }, "CLIENT"), "La richiesta è stata chiusa per scadenza");
  });
  it("al cliente i suoi passi in seconda persona, come in chat", () => {
    const sent = { actor: "CLIENT" as const, automatic: true, hidden: false, message: "Il cliente ha inviato una richiesta di preventivo direttamente a te." };
    assert.equal(lastUpdateText(sent, "CLIENT"), "Hai inviato la richiesta di preventivo");
    assert.equal(lastUpdateText(sent, "PROFESSIONAL"), "Il cliente ha inviato una richiesta di preventivo direttamente a te");
    assert.equal(lastUpdateText({ ...sent, message: "Il cliente ha accettato il preventivo: lavoro fissato, pagamento diretto al professionista." }, "CLIENT"), "Hai accettato il preventivo");
  });
  it("passi lunghi: solo la parte prima dei due punti", () => {
    assert.equal(lastUpdateText({ actor: "CLIENT", automatic: true, hidden: false, message: "Il cliente ha accettato il preventivo e pagato l'acconto online: lavoro fissato, saldo online a lavoro finito." }, "PROFESSIONAL"), "Il cliente ha accettato il preventivo e pagato l'acconto online");
  });
  it("messaggi a mano: mai il testo, solo chi l'ha scritto", () => {
    const fromClient = { actor: "CLIENT" as const, automatic: false, hidden: false, message: "Il mio numero è..." };
    assert.equal(lastUpdateText(fromClient, "PROFESSIONAL"), "Messaggio del cliente");
    assert.equal(lastUpdateText(fromClient, "CLIENT"), "Tuo messaggio");
    assert.equal(lastUpdateText({ ...fromClient, actor: "PROFESSIONAL" }, "CLIENT"), "Messaggio del professionista");
  });
  it("messaggio nascosto da una segnalazione", () => {
    assert.equal(lastUpdateText({ actor: "CLIENT", automatic: true, hidden: true, message: "x" }, "PROFESSIONAL"), "Messaggio nascosto");
  });
  it("senza eventi niente colonna", () => {
    assert.equal(lastUpdateOf(null, "CLIENT"), null);
    assert.deepEqual(lastUpdateOf({ actor: "SYSTEM", automatic: true, hidden: false, message: "Ok.", createdAt: new Date("2026-12-01T09:00:00Z") }, "CLIENT"), { at: "2026-12-01T09:00:00.000Z", text: "Ok" });
  });
});
