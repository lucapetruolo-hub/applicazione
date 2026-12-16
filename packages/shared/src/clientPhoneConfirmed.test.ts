import { test } from "node:test";
import assert from "node:assert/strict";
import { clientPhoneConfirmed } from "./clientPhoneConfirmed";

test("telefono confermato: solo se il numero confermato è ancora quello dell'account e della richiesta", () => {
  const client = { phone: "+39 3331234567", phoneVerifiedNumber: "+39 3331234567" };
  assert.equal(clientPhoneConfirmed(client, null), true);
  // Lo stesso numero scritto in un altro modo nella richiesta.
  assert.equal(clientPhoneConfirmed(client, "333 1234567"), true);
  // Mai confermato.
  assert.equal(clientPhoneConfirmed({ phone: "+39 3331234567", phoneVerifiedNumber: null }, null), false);
  // Numero dell'account cambiato dopo la conferma.
  assert.equal(clientPhoneConfirmed({ phone: "+39 3409998877", phoneVerifiedNumber: "+39 3331234567" }, null), false);
  // La richiesta ha un altro numero di contatto: l'etichetta parlerebbe di un numero diverso.
  assert.equal(clientPhoneConfirmed(client, "+39 3409998877"), false);
  // Account eliminato.
  assert.equal(clientPhoneConfirmed({ ...client, deletedAt: new Date() }, null), false);
});
