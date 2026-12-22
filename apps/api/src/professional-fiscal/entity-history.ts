import type { Prisma, PrismaClient } from "@professionisti/database";
import { recipientFromFiscal, type RecipientSnapshot } from "../accounting/invoice-documents";
import { encryptFiscal, readFiscal } from "../common/fiscal-crypto";

/**
 * Il tipo (privato, partita IVA, azienda) che il professionista aveva in un
 * dato momento (docs/changelog/2026-12-22-cambio-tipo-privato-partita-iva.md).
 * Ricevute, estratti e conti dei lavori già fatti guardano qui, mai solo il
 * tipo di oggi: chi apre la partita IVA dopo trovava le vecchie ricevute con
 * la partita IVA accanto a "senza partita IVA".
 */
type EntityTypeValue = "PRIVATE_INDIVIDUAL" | "SOLE_PROPRIETOR" | "BUSINESS";
type PeriodRow = { entityType: string; endedAt: Date; chargesVat?: boolean | null; issuer?: Prisma.JsonValue };
type FiscalWithPeriods<P extends PeriodRow = PeriodRow> = { entityType: string | null; chargesVat?: boolean | null; entityPeriods?: P[] } | null | undefined;

/** Da mettere nel `select` del profilo fiscale. */
export const ENTITY_TYPE_HISTORY_SELECT = { entityType: true, chargesVat: true, entityPeriods: { select: { entityType: true, chargesVat: true, endedAt: true } } } as const;

/** Il periodo passato in cui cade `at`, o null se vale il tipo di oggi (`at` vuoto = oggi). */
function periodAt<P extends PeriodRow>(fiscal: FiscalWithPeriods<P>, at: Date | null): P | null {
  if (!at) return null;
  const later = (fiscal?.entityPeriods ?? []).filter((period) => period.endedAt.getTime() > at.getTime());
  return later.reduce<P | null>((first, period) => (!first || period.endedAt.getTime() < first.endedAt.getTime() ? period : first), null);
}

export function entityTypeAt(fiscal: FiscalWithPeriods, at: Date | null): EntityTypeValue | null {
  return ((periodAt(fiscal, at) ?? fiscal)?.entityType ?? null) as EntityTypeValue | null;
}

export function chargesVatAt(fiscal: FiscalWithPeriods, at: Date | null): boolean | null {
  return (periodAt(fiscal, at) ?? fiscal)?.chargesVat ?? null;
}

/** Quando un lavoro è stato fatto: da qui in poi il suo tipo non cambia più. Null se è ancora da finire. */
export function jobDoneAt(booking: { status: string; professionalCompletedAt: Date | null; scheduledAt: Date } | null | undefined): Date | null {
  return booking?.status === "COMPLETED" ? (booking.professionalCompletedAt ?? booking.scheduledAt) : null;
}

export function workedAsPrivateAt(fiscal: FiscalWithPeriods, at: Date | null): boolean {
  return entityTypeAt(fiscal, at) === "PRIVATE_INDIVIDUAL";
}

/** Ha lavorato senza partita IVA, oggi o in passato. */
export function everWorkedAsPrivate(fiscal: FiscalWithPeriods): boolean {
  return fiscal?.entityType === "PRIVATE_INDIVIDUAL" || (fiscal?.entityPeriods ?? []).some((period) => period.entityType === "PRIVATE_INDIVIDUAL");
}

/** Lo stesso filtro per il database: chi ha lavorato senza partita IVA, oggi o in passato. */
export const EVER_PRIVATE_WHERE = {
  OR: [{ entityType: "PRIVATE_INDIVIDUAL" }, { entityPeriods: { some: { entityType: "PRIVATE_INDIVIDUAL" } } }],
} satisfies Prisma.ProfessionalFiscalProfileWhereInput;

/** L'intestazione salvata per quel momento; null se vale quella di oggi. */
export function issuerSnapshotAt(fiscal: FiscalWithPeriods, at: Date | null): RecipientSnapshot | null {
  const saved = periodAt(fiscal, at)?.issuer;
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) return null;
  const issuer = saved as unknown as RecipientSnapshot;
  return { ...issuer, taxCode: readFiscal(issuer.taxCode ?? null) };
}

/** L'intestazione di chi ha fatto il lavoro, com'era in quel momento. */
export function issuerAt(fiscal: (NonNullable<Parameters<typeof recipientFromFiscal>[0]> & { entityPeriods?: PeriodRow[] }) | null, fallbackName: string, at: Date | null): RecipientSnapshot {
  return issuerSnapshotAt(fiscal, at) ?? recipientFromFiscal(fiscal, fallbackName);
}

/** La riga da salvare quando il tipo cambia; null se prima non ne aveva uno. */
export function closedPeriod(
  prisma: PrismaClient,
  fiscal: NonNullable<Parameters<typeof recipientFromFiscal>[0]> & { id: string },
  profileName: string,
): Prisma.PrismaPromise<unknown> | null {
  if (!fiscal.entityType) return null;
  const issuer = recipientFromFiscal(fiscal, profileName);
  return prisma.fiscalEntityPeriod.create({
    data: {
      fiscalProfileId: fiscal.id,
      entityType: fiscal.entityType as EntityTypeValue,
      chargesVat: fiscal.chargesVat ?? null,
      issuer: { ...issuer, taxCode: issuer.taxCode ? encryptFiscal(issuer.taxCode) : null } as unknown as Prisma.InputJsonValue,
    },
  });
}
