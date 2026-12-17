import { test } from "node:test";
import assert from "node:assert/strict";
import { boardSignupNote, boardSignupUntil, boardUncoveredAd } from "./requestBoard";
import { boardUncoveredInviteHref } from "./requestBoardPlaces";
import { BOARD_FROM_VALUES, BOARD_USE_ACTIONS, BOARD_USE_LABEL } from "./siteStats";

// Migliorie di Lavori cercati (docs/changelog/2026-11-20-migliorie-lavori-cercati.md).
test("annuncio di 'Dove mancano professionisti': mestiere, provincia, numero e link alla pagina", () => {
  const text = boardUncoveredAd({ province: "MB", provinceName: "Monza e Brianza", trade: "idraulico", tradeLabel: "Idraulico", count: 5 }, "https://esempio.it/");
  assert.match(text, /^Fai il lavoro di idraulico in provincia di Monza e Brianza\?/);
  assert.match(text, /5 clienti aspettano/);
  assert.match(text, /il prezzo lo decidi tu/);
  assert.ok(text.endsWith("https://esempio.it/lavora-con-noi/idraulico/monza-e-brianza"));
});

test("annuncio al singolare con una sola richiesta", () => {
  const text = boardUncoveredAd({ province: "LT", provinceName: "Latina", trade: "elettricista", tradeLabel: "Elettricista", count: 1 }, "https://esempio.it");
  assert.match(text, /1 cliente aspetta un preventivo/);
});

test("ogni 'da' dei link Rispondi ha il suo contatore e la sua scritta, avviso compreso", () => {
  assert.equal(BOARD_FROM_VALUES.avviso, "RISPONDI_AVVISO");
  for (const action of Object.values(BOARD_FROM_VALUES)) {
    assert.ok((BOARD_USE_ACTIONS as readonly string[]).includes(action));
    assert.ok(BOARD_USE_LABEL[action].length > 0);
  }
});

test("invito da 'Dove mancano professionisti': città solo se la provincia è anche un comune", () => {
  assert.equal(boardUncoveredInviteHref({ provinceName: "Latina", tradeLabel: "Idraulico" }), "/admin/professionisti?mestiere=Idraulico&citta=Latina");
  assert.equal(boardUncoveredInviteHref({ provinceName: "Monza e Brianza", tradeLabel: "Idraulico" }), "/admin/professionisti?mestiere=Idraulico");
});

// Prova alla cieca del 17/12/2026 (docs/changelog/2026-12-17-dubbi-prova-alla-cieca.md).
test("iscrizione da Lavori cercati: quale richiesta e fino a quando", () => {
  const boardAt = new Date("2026-12-10T09:00:00.000Z");
  // Senza scadenza: 30 giorni in bacheca.
  assert.equal(boardSignupUntil(boardAt, null).toISOString(), "2027-01-09T09:00:00.000Z");
  // Scade prima: vale la scadenza.
  assert.equal(boardSignupUntil(boardAt, new Date("2026-12-25T09:00:00.000Z")).toISOString(), "2026-12-25T09:00:00.000Z");
  assert.equal(
    boardSignupNote({ tradeLabel: "Idraulico", place: "Bormio", until: "2026-12-25T09:00:00.000Z" }),
    "Idraulico a Bormio: la richiesta resta aperta fino a venerdì 25 dicembre. Appena finisci l'iscrizione puoi mandare il preventivo.",
  );
  assert.match(boardSignupNote({ tradeLabel: "Pulizie", place: "Provincia di Sondrio", until: "2026-12-25T09:00:00.000Z" }), /^Pulizie in provincia di Sondrio:/);
  assert.match(boardSignupNote(null), /La richiesta che hai scelto ti aspetta/);
});
