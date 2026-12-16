import { DiditIdentityProvider } from "./didit.provider";
import type { IdentityProvider } from "./identity-provider";

/** Il fornitore configurato su questo ambiente (chiavi su Render), o `null`. */
export function identityProviderFromEnv(): IdentityProvider | null {
  const apiKey = process.env.DIDIT_API_KEY?.trim();
  const workflowId = process.env.DIDIT_WORKFLOW_ID?.trim();
  if (!apiKey || !workflowId) return null;
  return new DiditIdentityProvider(
    apiKey,
    workflowId,
    process.env.DIDIT_WEBHOOK_SECRET?.trim() || null,
    process.env.DIDIT_SANDBOX?.trim() === "true",
    process.env.DIDIT_MANUAL_WORKFLOW_ID?.trim() || null,
    e2eDiditUrl(process.env.E2E_DIDIT_URL),
    diditConsoleApp(process.env.DIDIT_ORG_ID, process.env.DIDIT_APP_ID),
  );
}

/** Organizzazione e applicazione della console Didit: solo codici UUID, altrimenti il link resta quello generico. */
export function diditConsoleApp(orgId: string | undefined, appId: string | undefined): { orgId: string; appId: string } | null {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const org = orgId?.trim();
  const app = appId?.trim();
  return org && app && uuid.test(org) && uuid.test(app) ? { orgId: org, appId: app } : null;
}

/**
 * Finto Didit delle prove nel browser (e2e/verifica,
 * docs/changelog/2026-12-11-motivo-e-coda-verifica-a-mano.md): vale solo un
 * indirizzo su questa macchina, così la variabile non può mandare le chiavi
 * altrove anche se finisse per sbaglio su Render.
 */
export function e2eDiditUrl(value: string | undefined): string | undefined {
  const url = value?.trim();
  if (!url) return undefined;
  return /^http:\/\/(localhost|127\.0\.0\.1):\d+(\/[\w/-]*)?$/.test(url) ? url.replace(/\/$/, "") : undefined;
}

/**
 * Documento e selfie obbligatori prima di inviare preventivi (decisione
 * dell'utente, docs/CHANGELOG.md §253): solo dove la verifica è attiva,
 * altrimenti nessuno potrebbe più lavorare. I profili dimostrativi e quelli
 * già verificati a mano restano liberi.
 */
export function identityVerificationRequired(): boolean {
  return Boolean(process.env.DIDIT_API_KEY?.trim() && process.env.DIDIT_WORKFLOW_ID?.trim());
}

/** Con il documento scaduto (`identityExpiredAt`, §338) si toglie il badge ma si continua a lavorare. */
export function identityVerificationNeeded(profile: { isDemo: boolean; verified: boolean; identityExpiredAt: Date | null }): boolean {
  return identityVerificationRequired() && !profile.isDemo && !profile.verified && !profile.identityExpiredAt;
}
