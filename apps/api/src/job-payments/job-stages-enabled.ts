import { onlinePaymentsEnabled } from "./online-payments-enabled";

/**
 * Pagamento a tappe nei lavori lunghi (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md):
 * spento finché l'avvocato non risponde alla domanda A51. Si accende con
 * JOB_STAGES_ENABLED=true su Render, e serve anche il pagamento online.
 */
export function jobStagesEnabled(): boolean {
  return process.env.JOB_STAGES_ENABLED === "true" && onlinePaymentsEnabled();
}
