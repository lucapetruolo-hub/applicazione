import type { PrismaClient } from "@professionisti/database";

/**
 * Soldi online pagati al professionista e non ancora sbloccati: finché ce ne
 * sono non può chiudere l'account (docs/changelog/2026-12-03-perdite-a-stripe-senza-tetto.md;
 * prima stava con il tetto ai pagamenti online, che non c'è più).
 */
export async function professionalHeldEurCents(prisma: PrismaClient, professionalProfileId: string): Promise<number> {
  const rows = await prisma.jobPayment.findMany({
    where: { paymentMethod: "MANOVIA", booking: { professionalProfileId }, releasedAt: null, paidEurCents: { gt: 0 } },
    select: { paidEurCents: true, refundedEurCents: true },
  });
  return rows.reduce((sum, row) => sum + Math.max(0, row.paidEurCents - row.refundedEurCents), 0);
}
