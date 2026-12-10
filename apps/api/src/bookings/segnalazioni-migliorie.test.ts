import { describe, expect, it, vi } from "vitest";
import { BadRequestException } from "@nestjs/common";
import { BookingsService, CANCEL_WITH_OPEN_ISSUE } from "./bookings.service";

/** Migliorie sui tempi delle segnalazioni (docs/changelog/2026-12-10-tempi-segnalazioni-migliorie.md). */
function buildService(issue: { status: string } | null, issues: unknown[] = []) {
  const prisma = {
    professionalProfile: { findUnique: vi.fn().mockResolvedValue({ id: "pro-1" }) },
    jobIssue: { findUnique: vi.fn().mockResolvedValue(issue), findMany: vi.fn().mockResolvedValue(issues), updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    booking: {
      findUnique: vi.fn().mockResolvedValue({
        id: "bk-1",
        professionalProfileId: "pro-1",
        clientId: "client-1",
        status: "CONFIRMED",
        scheduledAt: new Date("2026-12-01T09:00:00Z"),
        scheduledEndAt: new Date("2026-12-01T12:00:00Z"),
        recurringJobId: null,
        recurringJob: null,
        quote: { guidedRequestId: "gr-1" },
      }),
      update: vi.fn(),
    },
  };
  const notify = vi.fn();
  const timeline = { log: vi.fn() };
  const outcome = { notifyIssueAdmins: vi.fn() };
  const service = new BookingsService(
    prisma as never,
    { notify } as never,
    {} as never,
    timeline as never,
    { refundOnCancel: vi.fn() } as never,
    {} as never,
    outcome as never,
  );
  return { service, prisma, notify, timeline, outcome };
}

describe("con una segnalazione aperta il professionista non annulla il lavoro", () => {
  for (const status of ["CHAT", "OPEN"]) {
    it(`segnalazione ${status}: "Annulla" e il calendario si fermano`, async () => {
      const { service, prisma } = buildService({ status });
      await expect(service.cancelByProfessional("pro-user-1", "bk-1", {})).rejects.toThrow(new BadRequestException(CANCEL_WITH_OPEN_ISSUE));
      await expect(service.updateStatus("pro-user-1", "bk-1", "CANCELED")).rejects.toThrow(CANCEL_WITH_OPEN_ISSUE);
      expect(prisma.booking.update).not.toHaveBeenCalled();
    });
  }
});

describe("il cliente chiude l'account con la chat della segnalazione aperta", () => {
  const issue = (paymentMethod: string) => ({
    id: "is-1",
    type: "BAD_WORK",
    late: false,
    booking: { id: "bk-1", professionalProfileId: "pro-1", professionalProfile: { userId: "pro-user-1" }, quote: { guidedRequestId: "gr-1" }, jobPayment: { paymentMethod } },
  });
  it("pagata sul sito: passa al nostro team, con l'avviso al professionista e agli admin", async () => {
    const { service, prisma, notify, outcome } = buildService(null, [issue("MANOVIA")]);
    expect(await service.closeIssueChatsOfClosedClient("client-1")).toBe(1);
    expect(prisma.jobIssue.updateMany).toHaveBeenCalledWith({
      where: { id: "is-1", status: "CHAT" },
      data: expect.objectContaining({ status: "OPEN", escalationReason: "CLIENT_ACCOUNT_CLOSED" }),
    });
    expect(notify).toHaveBeenCalledWith("pro-user-1", "JOB_ISSUE_ESCALATED", expect.objectContaining({ accountClosed: true }));
    expect(outcome.notifyIssueAdmins).toHaveBeenCalled();
  });
  it("pagamento diretto: si chiude tra le parti, senza il nostro team", async () => {
    const { service, prisma, notify, outcome } = buildService(null, [issue("DIRECT")]);
    await service.closeIssueChatsOfClosedClient("client-1");
    expect(prisma.jobIssue.updateMany).toHaveBeenCalledWith({ where: { id: "is-1", status: "CHAT" }, data: expect.objectContaining({ status: "UNRESOLVED" }) });
    expect(notify).not.toHaveBeenCalled();
    expect(outcome.notifyIssueAdmins).not.toHaveBeenCalled();
  });
});
