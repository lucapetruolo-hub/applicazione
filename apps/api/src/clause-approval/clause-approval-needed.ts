import { CLAUSES_VERSION, clausesApplyTo } from "@professionisti/shared";
import { isEmailVerificationRequired } from "../auth/verified-email.guard";

/**
 * Clausole pesanti dei Termini da approvare a parte prima di un preventivo
 * nuovo (docs/changelog/2026-12-23-clausole-da-approvare.md). Si confermano
 * con un codice via email: finché le email non arrivano a tutti
 * (`EMAIL_VERIFICATION_REQUIRED`, come la conferma dell'indirizzo) il passo è
 * spento, altrimenti nessuno potrebbe più lavorare. I profili dimostrativi
 * restano liberi, come per la verifica dell'identità.
 */
export function clauseApprovalNeeded(
  profile: { isDemo: boolean; clausesApprovedVersion: string | null },
  entityType: string | null | undefined,
): boolean {
  return isEmailVerificationRequired() && !profile.isDemo && clausesApplyTo(entityType) && profile.clausesApprovedVersion !== CLAUSES_VERSION;
}
