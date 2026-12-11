import { createHmac } from "node:crypto";
import { API_URL } from "../fixtures/env";

/** Finto Didit di finto-didit.mjs (docs/changelog/2026-12-11-motivo-e-coda-verifica-a-mano.md). */
export const FINTO_DIDIT_URL = `http://localhost:${process.env.FINTO_DIDIT_PORT ?? 3019}`;
export const DIDIT_WEBHOOK_SECRET = "segreto-webhook-finto";

type Review = { user: string; new_status: string; comment: string; created_at: string };

/** Decide l'esito della sessione sul finto Didit e manda all'API il webhook firmato, come Didit. */
export async function diditOutcome(
  sessionId: string,
  outcome: { status: string; reviews?: Review[]; id_verifications?: Record<string, string>[] },
): Promise<void> {
  const set = await fetch(`${FINTO_DIDIT_URL}/prova/${sessionId}`, { method: "POST", body: JSON.stringify(outcome) });
  if (!set.ok) throw new Error(`Finto Didit: ${set.status}`);
  const body = JSON.stringify({ session_id: sessionId, status: outcome.status, webhook_type: "status.updated" });
  const signature = createHmac("sha256", DIDIT_WEBHOOK_SECRET).update(body, "utf8").digest("hex");
  const response = await fetch(`${API_URL}/identity-verification/webhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-signature": signature, "x-timestamp": String(Math.floor(Date.now() / 1000)) },
    body,
  });
  if (!response.ok) throw new Error(`Webhook rifiutato: ${response.status} ${await response.text()}`);
}

export async function diditSession(sessionId: string): Promise<{ workflow_id: string; status: string }> {
  const response = await fetch(`${FINTO_DIDIT_URL}/prova/${sessionId}`);
  return response.json();
}
