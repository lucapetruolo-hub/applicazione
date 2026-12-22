import type { PrismaClient } from "@professionisti/database";
import { entityTypeChangeBlockers, formatEurCents } from "@professionisti/shared";
import { professionalHeldEurCents } from "../job-payments/held-money";

/**
 * Quello che è ancora aperto e ferma il passaggio a privato o ad azienda
 * (`entityTypeChangeNeedsClosure`): lavori accettati, segnalazioni e ricorsi,
 * contestazioni in banca, soldi online non ancora arrivati o da restituire.
 */
export async function typeChangeBlockers(prisma: PrismaClient, professionalProfileId: string): Promise<string[]> {
  const mine = { booking: { professionalProfileId } };
  const [jobs, issues, disputes, bankDisputes, held, debt] = await Promise.all([
    prisma.booking.count({ where: { professionalProfileId, status: { in: ["PENDING", "CONFIRMED"] } } }),
    prisma.jobIssue.count({ where: { ...mine, OR: [{ status: { in: ["CHAT", "OPEN"] } }, { appealedAt: { not: null }, appealResolvedAt: null }] } }),
    prisma.dispute.count({ where: { status: { in: ["OPEN", "UNDER_REVIEW"] }, jobPayment: mine } }),
    prisma.jobPayment.count({ where: { ...mine, stripeDisputeId: { not: null }, stripeDisputeClosedAt: null } }),
    professionalHeldEurCents(prisma, professionalProfileId),
    prisma.jobPayment.aggregate({ where: mine, _sum: { professionalDebtEurCents: true } }),
  ]);
  const owed = debt._sum.professionalDebtEurCents ?? 0;
  return entityTypeChangeBlockers({
    jobs,
    issues: issues + disputes,
    bankDisputes,
    heldLabel: held > 0 ? formatEurCents(held) : null,
    owedLabel: owed > 0 ? formatEurCents(owed) : null,
  });
}
