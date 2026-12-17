import assert from "node:assert/strict";
import { test } from "node:test";
import { FAQ, VERIFIED_BADGE_PROMISE } from "./index";

/**
 * Cosa promette "Verificato" a chi cerca (docs/changelog/2026-12-17-cosa-ti-serve-e-altre-scelte.md):
 * dal 10/12/2026 c'è anche il controllo a mano, senza selfie. La promessa ai
 * clienti deve valere per tutti e due i percorsi.
 */
test("la promessa del badge Verificato ai clienti non nomina il selfie", () => {
  assert.equal(VERIFIED_BADGE_PROMISE, "identità del professionista controllata con un documento");
  const answer = FAQ.find((item) => item.id === "verificato")!.answer;
  assert.match(answer, /con un documento\./);
  assert.doesNotMatch(answer, /selfie/i);
});
