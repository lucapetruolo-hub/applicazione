import { MOVING_CATEGORY, movingRequestAllowed } from "@professionisti/shared";
import type { PrismaClient } from "@professionisti/database";

/**
 * Chi può ricevere una richiesta di "Traslochi e sgomberi": da privato solo i
 * lavori senza trasporto spuntati, sgomberi e smaltimento solo con il numero
 * dell'Albo (docs/changelog/2026-12-23-traslochi-senza-partita-iva.md).
 */
export const MOVING_WORKER_SELECT = {
  id: true,
  wasteRegisterNumber: true,
  services: { select: { name: true, categorySlug: true } },
  fiscalProfile: { select: { entityType: true } },
  user: { select: { signupEntityType: true } },
} as const;

export type MovingWorkerRow = {
  id: string;
  wasteRegisterNumber: string | null;
  services: { name: string; categorySlug: string | null }[];
  fiscalProfile: { entityType: string | null } | null;
  user: { signupEntityType: string | null };
};

export function movingWorkerOf(row: MovingWorkerRow) {
  return {
    isPrivate: (row.fiscalProfile?.entityType ?? row.user.signupEntityType) === "PRIVATE_INDIVIDUAL",
    wasteRegisterNumber: row.wasteRegisterNumber,
    // Le prestazioni di un altro mestiere (es. "Montaggio mobili" da falegname) non contano.
    serviceNames: row.services.filter((service) => service.categorySlug === null || service.categorySlug === MOVING_CATEGORY).map((service) => service.name),
  };
}

/** Tra i profili dati, quelli che possono fare il lavoro descritto. Per gli altri mestieri nessuna domanda al database. */
export async function movingEligibleIds(prisma: PrismaClient, categorySlug: string, description: string, ids: string[]): Promise<Set<string>> {
  if (categorySlug !== MOVING_CATEGORY || ids.length === 0) return new Set(ids);
  const rows = await prisma.professionalProfile.findMany({ where: { id: { in: ids } }, select: MOVING_WORKER_SELECT });
  return new Set(rows.filter((row) => movingRequestAllowed(description, movingWorkerOf(row))).map((row) => row.id));
}
