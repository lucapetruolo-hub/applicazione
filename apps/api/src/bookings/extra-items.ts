import type { JobStage, JobStageStatus } from "@professionisti/shared";

/** Voce di "Aggiungi al lavoro" come la vedono il professionista e il cliente (docs/changelog/2026-12-10-lavori-aggiungi-al-lavoro.md). */
export function serializeExtraItem(item: { id: string; name: string; priceEurCents: number; photoUrls?: string[] | null; status: string; proposedAt: Date; answeredAt: Date | null }) {
  return {
    id: item.id,
    name: item.name,
    priceEurCents: item.priceEurCents,
    photoUrls: item.photoUrls ?? [],
    status: item.status as "PROPOSED" | "ACCEPTED" | "REJECTED" | "WITHDRAWN",
    proposedAt: item.proposedAt.toISOString(),
    answeredAt: item.answeredAt?.toISOString() ?? null,
  };
}

/** Tappa del pagamento come la vedono cliente e professionista (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md). */
export function serializeJobStage(stage: {
  id: string;
  number: number;
  percent: number;
  amountEurCents: number;
  status: JobStageStatus;
  doneAt: Date | null;
  autoConfirmAt: Date | null;
  paidAt: Date | null;
  rejectNote: string | null;
}): JobStage {
  return {
    id: stage.id,
    number: stage.number,
    percent: stage.percent,
    amountEurCents: stage.amountEurCents,
    status: stage.status,
    doneAt: stage.doneAt?.toISOString() ?? null,
    autoConfirmAt: stage.autoConfirmAt?.toISOString() ?? null,
    paidAt: stage.paidAt?.toISOString() ?? null,
    rejectNote: stage.rejectNote,
  };
}
