import { describe, expect, it } from "vitest";
import { BOARD_REWRITE_INSTRUCTIONS } from "./request-board.service";

/**
 * Giro delle novità del 17/12/2026 (docs/changelog/2026-12-17-errori-giro-novita.md):
 * l'IA scriveva "senza ascensore", che il cliente non aveva scritto. Le
 * istruzioni nuove sono state provate su un banco di 20 richieste × 3 (risultati
 * nel changelog); qui si controlla che le regole chiave non spariscano.
 */
describe("istruzioni del riassunto per Lavori cercati", () => {
  it("solo fatti scritti dal cliente, con esempi di cosa non aggiungere", () => {
    expect(BOARD_REWRITE_INSTRUCTIONS).toMatch(/Usa solo fatti scritti dal cliente/);
    expect(BOARD_REWRITE_INSTRUCTIONS).toMatch(/ascensori/);
    expect(BOARD_REWRITE_INSTRUCTIONS).toMatch(/Non scrivere cosa manca nella richiesta/);
  });
  it("mai quando la casa è vuota né il piano", () => {
    expect(BOARD_REWRITE_INSTRUCTIONS).toMatch(/quando il cliente è in casa o fuori/);
    expect(BOARD_REWRITE_INSTRUCTIONS).toMatch(/il piano e l'interno della casa/);
  });
  it("una richiesta corta resta pubblicabile", () => {
    expect(BOARD_REWRITE_INSTRUCTIONS).toMatch(/anche se è corta/);
  });
});
