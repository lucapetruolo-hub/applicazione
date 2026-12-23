import { describe, expect, it, vi } from "vitest";
import { JOB_ISSUE_AUTO_DECISION_NOTE, resolveJobIssueSchema } from "@professionisti/shared";
import { JobIssueOutcomeService } from "./job-issue-outcome.service";

/**
 * Le conseguenze per il professionista partono solo dopo la conferma di una
 * persona (docs/changelog/2026-12-23-misure-confermate-da-una-persona.md).
 */
function buildService({ others = 0, claimed = 1, sanction = null as string | null } = {}) {
  const issue = {
    id: "is-1",
    type: "BAD_WORK",
    sanction,
    appealedAt: new Date(),
    appealDecision: null,
    resolvedByUserId: null,
    booking: {
      id: "bk-1",
      clientId: "client-1",
      status: "COMPLETED",
      professionalProfileId: "pro-1",
      professionalProfile: { userId: "pro-user-1", demotedUntil: null, requestsBlockedUntil: null },
      quote: { guidedRequestId: "gr-1" },
      jobPayment: null,
    },
  };
  const prisma = {
    user: { findMany: vi.fn().mockResolvedValue([{ id: "admin-1" }]), count: vi.fn().mockResolvedValue(0) },
    jobIssue: {
      findUnique: vi.fn().mockResolvedValue(issue),
      findMany: vi.fn().mockResolvedValue([]),
      updateMany: vi.fn().mockResolvedValue({ count: claimed }),
      count: vi.fn().mockResolvedValue(others),
      update: vi.fn(),
    },
    professionalProfile: { update: vi.fn() },
  };
  const notify = vi.fn();
  const metrics = { recordNoShowConfirmed: vi.fn(), revertNoShowConfirmed: vi.fn() };
  const record = vi.fn();
  const service = new JobIssueOutcomeService(prisma as never, { notify } as never, metrics as never, { record } as never, {} as never, {} as never, {} as never);
  return { service, prisma, notify, metrics, record };
}
const sent = (notify: ReturnType<typeof vi.fn>, type: string) => notify.mock.calls.filter((call) => call[1] === type);

describe("conseguenze confermate da una persona", () => {
  it("accolta da sola: nessuna conseguenza, resta in attesa e l'Admin è avvisato", async () => {
    const { service, prisma, notify, metrics } = buildService({ others: 2 });

    const result = await service.decide("is-1", { decision: "UPHELD", note: JOB_ISSUE_AUTO_DECISION_NOTE.NO_EVIDENCE, byUserId: null, autoDecision: "NO_EVIDENCE" });

    expect(result.sanction).toBeNull();
    expect(prisma.professionalProfile.update).not.toHaveBeenCalled();
    expect(metrics.recordNoShowConfirmed).not.toHaveBeenCalled();
    expect(sent(notify, "JOB_ISSUE_SANCTION")).toHaveLength(0);
    expect(prisma.jobIssue.updateMany.mock.calls[0]![0].data.sanctionPendingAt).toBeInstanceOf(Date);
    expect(sent(notify, "ADMIN_JOB_ISSUE_TO_REVIEW")[0]![2]).toMatchObject({ stage: "SANCTION" });
  });

  it("una persona la conferma: parte la conseguenza prevista, con chi l'ha decisa nel registro", async () => {
    const { service, prisma, notify, metrics, record } = buildService({ others: 1 });

    await expect(service.reviewSanction("admin-1", "is-1", { apply: true, note: "Nessuna risposta, prove chiare." })).resolves.toMatchObject({ sanction: "DEMOTED" });

    expect(prisma.professionalProfile.update).toHaveBeenCalledWith({ where: { id: "pro-1" }, data: { demotedUntil: expect.any(Date) } });
    expect(metrics.recordNoShowConfirmed).toHaveBeenCalledTimes(1);
    expect(sent(notify, "JOB_ISSUE_SANCTION")).toHaveLength(1);
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ fieldName: "jobIssueSanction", changedByUserId: "admin-1" }));
    // Le segnalazioni senza conseguenza confermata non contano.
    expect(prisma.jobIssue.count).toHaveBeenCalledWith({ where: expect.objectContaining({ sanction: { not: null } }) });
  });

  it("una persona non la applica: niente cambia per il professionista", async () => {
    const { service, prisma, notify, metrics } = buildService({ others: 2 });

    await expect(service.reviewSanction("admin-1", "is-1", { apply: false, note: "Era in ospedale." })).resolves.toMatchObject({ sanction: null });

    expect(prisma.professionalProfile.update).not.toHaveBeenCalled();
    expect(metrics.recordNoShowConfirmed).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });

  it("due conferme insieme: la seconda non fa nulla", async () => {
    const { service, prisma } = buildService({ claimed: 0 });

    await expect(service.reviewSanction("admin-2", "is-1", { apply: true, note: "Prove chiare." })).rejects.toThrow("non c'è una conseguenza");
    expect(prisma.professionalProfile.update).not.toHaveBeenCalled();
  });

  it("chi accoglie dall'Admin sceglie se applicarla", async () => {
    const applied = buildService();
    await applied.service.decide("is-1", { decision: "UPHELD", note: "Difetti seri.", byUserId: "admin-1", applySanction: true });
    expect(sent(applied.notify, "JOB_ISSUE_SANCTION")).toHaveLength(1);

    const waived = buildService();
    await waived.service.decide("is-1", { decision: "UPHELD", note: "Difetti seri.", byUserId: "admin-1", applySanction: false });
    expect(sent(waived.notify, "JOB_ISSUE_SANCTION")).toHaveLength(0);

    expect(resolveJobIssueSchema.safeParse({ decision: "UPHELD", note: "Difetti seri." }).success).toBe(false);
    expect(resolveJobIssueSchema.safeParse({ decision: "REJECTED", note: "Lavoro a posto." }).success).toBe(true);
  });

  it("ricorso accolto: l'affidabilità torna su solo se la conseguenza era stata applicata", async () => {
    const never = buildService();
    await never.service.decideAppeal("admin-1", "is-1", { decision: "ACCEPTED", note: "Ha ragione." });
    expect(never.metrics.revertNoShowConfirmed).not.toHaveBeenCalled();
    expect(never.prisma.jobIssue.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ sanctionPendingAt: null }) }));

    const had = buildService({ sanction: "WARNING" });
    await had.service.decideAppeal("admin-1", "is-1", { decision: "ACCEPTED", note: "Ha ragione." });
    expect(had.metrics.revertNoShowConfirmed).toHaveBeenCalledTimes(1);
  });
});
