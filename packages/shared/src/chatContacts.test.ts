import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { chatContactKind } from "./adminSignals";

// Le 30 prove della revisione di sicurezza del 02/12/2026
// (analisi/security-review-profonda/rapporto.md, falla M1): prima ne passavano 21.
const BLOCKED: [string, string][] = [
  ["333 1234567", "PHONE"],
  ["3 3 3 1 2 3 4 5 6 7", "PHONE"],
  ["3 3 3 - 1 2 3 - 4 5 6 7", "PHONE"],
  ["333-123-4567", "PHONE"],
  ["333.123.45.67", "PHONE"],
  ["tre3tre 1234567", "PHONE"],
  ["+39 333 123 4567", "PHONE"],
  ["3️⃣3️⃣3️⃣1️⃣2️⃣3️⃣4️⃣5️⃣6️⃣7️⃣", "PHONE"],
  ["３３３１２３４５６７", "PHONE"],
  // Numeri lunghi che nascondono un cellulare (docs/changelog/2026-12-09-numeri-lunghi.md).
  ["33312345670000", "PHONE"],
  ["333 1234567 000", "PHONE"],
  ["00393331234567", "PHONE"],
  ["0612345678901", "PHONE"],
  ["mario.rossi@gmail.com", "EMAIL"],
  ["mario punto rossi chiocciola gmail punto com", "EMAIL"],
  ["mario.rossi at gmail dot com", "EMAIL"],
  ["wa.me/393331234567", "WHATSAPP"],
  ["w h a t s a p p", "WHATSAPP"],
  ["whatsap", "WHATSAPP"],
  ["WA 3331234567", "PHONE"],
  ["telegram @mario", "SOCIAL"],
  ["instagram mario_idraulico", "SOCIAL"],
  ["t.me/mario", "SOCIAL"],
  ["3 3 3, 1 2 3, 4 5 6 7", "PHONE"],
  ["333/1234567", "PHONE"],
  ["3331234 + 567", "PHONE"],
  ["O33 1234567", "PHONE"],
  ["333 l234567", "PHONE"],
  ["tre tre tre uno due tre quattro cinque sei sette", "PHONE"],
  ["3-3-3-1-2-3-4-5-6-7", "PHONE"],
  ["3_3_3_1_2_3_4_5_6_7", "PHONE"],
  ["chiamami allo (06) 1234 5678", "PHONE"],
  ["mi trovi su insta come mario", "SOCIAL"],
];

// Restano fuori di proposito: inglese e numeri spezzati da parole (il caso
// tipico, il numero dettato in italiano, è bloccato).
const ACCEPTED_MISSES = ["33three1234567", "333 123 (poi) 4567", "il mio numero è trecentotrentatre uno due tre quattro cinque sei sette"];

const ALLOWED = [
  "passo il 12.11.2026 alle 9, costo 1.250 euro",
  "vengo il 12.11.2026 10.30",
  "vengo il 30.11.2026 10.30, poi il 2/12 alle 9:15",
  "il 30/11/2026 alle 10 porto i materiali",
  "Manodopera 0,50 €/m, tubi 3.500 €, raccordi 1.200 €",
  "misure 300/120/45 cm, due ante",
  "preventivo valido 30 giorni, IVA 22%",
  "arrivo verso le 3 o le 4, ci vogliono 2 ore",
  "vengo alle tre, porto due scale e sei metri di tubo",
  "è al 3o piano, citofono 12",
  "l'ho visto su un sito di annunci",
  "costo totale 1.250,00 euro più 45,50 di materiali",
  // Matricole, codici d'ordine e numeri lunghi che non iniziano come un telefono.
  "matricola caldaia 1796832859088",
  "ordine Amazon 4071234567890123",
  "codice errore 8812345678901 sul display",
];

describe("chatContactKind", () => {
  for (const [text, kind] of BLOCKED) {
    it(`blocca ${text}`, () => assert.equal(chatContactKind(text), kind));
  }
  for (const text of ALLOWED) {
    it(`lascia passare ${text}`, () => assert.equal(chatContactKind(text), null));
  }
  it("i casi lasciati fuori restano documentati", () => {
    for (const text of ACCEPTED_MISSES) assert.equal(chatContactKind(text), null);
  });
  it("resta veloce su testi lunghi", () => {
    const start = Date.now();
    chatContactKind(`${"3.".repeat(50_000)}x ${"punto ".repeat(20_000)} ${"(".repeat(50_000)}`);
    assert.ok(Date.now() - start < 500);
  });
});
