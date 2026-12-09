import { describe, expect, it } from "vitest";
import { GOOGLE_NONCE_TTL_MS, checkGoogleNonce, issueGoogleNonce, redeemGoogleNonce } from "./google-nonce";
import { fakeGoogleNonceStore } from "./google-nonce-store.fake";

describe("nonce dell'accesso con Google", () => {
  it("vale una volta sola", async () => {
    const store = fakeGoogleNonceStore();
    const nonce = issueGoogleNonce();
    expect(await redeemGoogleNonce(store, nonce)).toBe(true);
    expect(await redeemGoogleNonce(store, nonce)).toBe(false);
  });

  // 09/12/2026: nel database, non in memoria. Un'altra copia dell'API (o la
  // stessa dopo un riavvio) vede lo stesso nonce già usato.
  it("già usato resta usato anche per un'altra copia dell'API", async () => {
    const store = fakeGoogleNonceStore();
    const nonce = issueGoogleNonce();
    expect(await redeemGoogleNonce(store, nonce)).toBe(true);
    const otherCopy = { usedGoogleNonce: store.usedGoogleNonce };
    expect(await checkGoogleNonce(otherCopy, nonce)).toBe(false);
    expect(await redeemGoogleNonce(otherCopy, nonce)).toBe(false);
  });

  it("il controllo non lo consuma", async () => {
    const store = fakeGoogleNonceStore();
    const nonce = issueGoogleNonce();
    expect(await checkGoogleNonce(store, nonce)).toBe(true);
    expect(await checkGoogleNonce(store, nonce)).toBe(true);
    expect(await redeemGoogleNonce(store, nonce)).toBe(true);
  });

  it("scade dopo 30 minuti, e quelli scaduti si tolgono dalla tabella", async () => {
    const store = fakeGoogleNonceStore();
    const now = Date.now();
    const nonce = issueGoogleNonce(now);
    expect(await redeemGoogleNonce(store, nonce, now)).toBe(true);
    expect(await redeemGoogleNonce(store, nonce, now + GOOGLE_NONCE_TTL_MS + 1)).toBe(false);
    expect(await redeemGoogleNonce(store, issueGoogleNonce(now + GOOGLE_NONCE_TTL_MS + 1), now + GOOGLE_NONCE_TTL_MS + 1)).toBe(true);
    expect(store.rows.size).toBe(1);
  });

  it("rifiuta un nonce modificato o non firmato da noi", async () => {
    const store = fakeGoogleNonceStore();
    const [expires, random, signature] = issueGoogleNonce().split(".") as [string, string, string];
    const later = (parseInt(expires, 36) + 86_400_000).toString(36);
    expect(await redeemGoogleNonce(store, `${later}.${random}.${signature}`)).toBe(false);
    expect(await redeemGoogleNonce(store, `${expires}.${random}.${signature.slice(1)}x`)).toBe(false);
    expect(await redeemGoogleNonce(store, crypto.randomUUID().replace(/-/g, ""))).toBe(false);
    expect(await redeemGoogleNonce(store, undefined)).toBe(false);
    expect(store.rows.size).toBe(0);
  });
});
