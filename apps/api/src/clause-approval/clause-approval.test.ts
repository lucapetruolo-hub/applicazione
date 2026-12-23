import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CLAUSES_APPROVAL_TEXT, CLAUSES_VERSION } from "@professionisti/shared";
import { clauseApprovalNeeded } from "./clause-approval-needed";
import { ClauseApprovalService } from "./clause-approval.service";

/** Clausole pesanti approvate a parte con un codice via email (docs/changelog/2026-12-23-clausole-da-approvare.md). */
type Row = { id: string; version: string; text: string; codeHash: string | null; codeExpiresAt: Date | null; codeAttempts: number; codeSentAt: Date | null; approvedAt: Date | null };

function build(entityType: string | null = "SOLE_PROPRIETOR") {
  const profile = {
    id: "p-1",
    isDemo: false,
    deletedAt: null,
    clausesApprovedVersion: null as string | null,
    clausesApprovedAt: null as Date | null,
    fiscalProfile: entityType ? { entityType } : null,
    clauseApprovals: [] as Row[],
    user: { email: "mario@example.it", name: "Mario" },
  };
  const prisma = {
    professionalProfile: {
      findUnique: vi.fn(async () => ({ ...profile, clauseApprovals: profile.clauseApprovals.map((r) => ({ ...r })) })),
      update: vi.fn(async ({ data }: { data: object }) => Object.assign(profile, data)),
    },
    clauseApproval: {
      upsert: vi.fn(async ({ create, update }: { create: Row; update: Partial<Row> }) => {
        if (profile.clauseApprovals[0]) Object.assign(profile.clauseApprovals[0], update);
        else profile.clauseApprovals.push({ ...create, id: "c-1", approvedAt: null });
      }),
      updateMany: vi.fn(async ({ where }: { where: { codeAttempts: { lt: number } } }) => {
        const row = profile.clauseApprovals[0]!;
        if (row.codeAttempts >= where.codeAttempts.lt) return { count: 0 };
        row.codeAttempts += 1;
        return { count: 1 };
      }),
      update: vi.fn(async ({ data }: { data: object }) => Object.assign(profile.clauseApprovals[0]!, data)),
    },
    $transaction: vi.fn(async (steps: Promise<unknown>[]) => Promise.all(steps)),
  };
  const emailService = { send: vi.fn().mockResolvedValue(true) };
  const service = new ClauseApprovalService(prisma as never, emailService as never);
  const code = () => /\b(\d{6})\b/.exec(emailService.send.mock.calls.at(-1)![0].text as string)![1]!;
  return { service, profile, emailService, code };
}

describe("clausole da approvare a parte", () => {
  beforeEach(() => {
    process.env.EMAIL_VERIFICATION_REQUIRED = "true";
  });
  afterEach(() => {
    delete process.env.EMAIL_VERIFICATION_REQUIRED;
  });

  it("servono con partita IVA o azienda, non a chi lavora come privato né ai profili dimostrativi", () => {
    const profile = { isDemo: false, clausesApprovedVersion: null };
    expect(clauseApprovalNeeded(profile, "SOLE_PROPRIETOR")).toBe(true);
    expect(clauseApprovalNeeded(profile, "BUSINESS")).toBe(true);
    expect(clauseApprovalNeeded(profile, "PRIVATE_INDIVIDUAL")).toBe(false);
    expect(clauseApprovalNeeded(profile, null)).toBe(false);
    expect(clauseApprovalNeeded({ ...profile, isDemo: true }, "BUSINESS")).toBe(false);
    expect(clauseApprovalNeeded({ ...profile, clausesApprovedVersion: CLAUSES_VERSION }, "BUSINESS")).toBe(false);
    // Una versione vecchia non basta: si riapprovano.
    expect(clauseApprovalNeeded({ ...profile, clausesApprovedVersion: "2020-01-01" }, "BUSINESS")).toBe(true);
  });

  it("senza email che arrivano a tutti il passo è spento", () => {
    delete process.env.EMAIL_VERIFICATION_REQUIRED;
    expect(clauseApprovalNeeded({ isDemo: false, clausesApprovedVersion: null }, "BUSINESS")).toBe(false);
  });

  it("il codice dell'email approva e salva testo, versione, data e ora", async () => {
    const { service, profile, emailService, code } = build();
    const sent = await service.sendCode("u-1");
    expect(sent.codeValidForSeconds).toBeGreaterThan(800);
    expect(emailService.send.mock.calls[0]![0].to).toBe("mario@example.it");
    expect(emailService.send.mock.calls[0]![0].text).toContain("20 €");
    // Mandare il codice non approva nulla.
    expect((await service.status("u-1")).needed).toBe(true);
    // Nel database solo l'impronta.
    expect(profile.clauseApprovals[0]!.codeHash).not.toContain(code());

    const done = await service.approve("u-1", { accepted: true, version: CLAUSES_VERSION, code: code() });
    expect(done.needed).toBe(false);
    expect(done.approvedAt).not.toBeNull();
    expect(profile.clauseApprovals[0]).toMatchObject({ version: CLAUSES_VERSION, codeHash: null, approvedAt: expect.any(Date) });
    expect(profile.clauseApprovals[0]!.text).toContain(CLAUSES_APPROVAL_TEXT);
    expect(profile.clauseApprovals[0]!.text).toContain("Punto 9 dei Termini");
  });

  it("cinque codici sbagliati bloccano anche quello giusto", async () => {
    const { service, code } = build();
    await service.sendCode("u-1");
    const right = code();
    const wrong = right === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) await expect(service.approve("u-1", { accepted: true, version: CLAUSES_VERSION, code: wrong })).rejects.toThrow(/Codice non corretto/);
    await expect(service.approve("u-1", { accepted: true, version: CLAUSES_VERSION, code: right })).rejects.toThrow(/troppe volte/);
  });

  it("rifiuta un codice scaduto, una versione vecchia e un secondo invio subito dopo", async () => {
    const { service, profile, code } = build();
    await service.sendCode("u-1");
    await expect(service.sendCode("u-1")).rejects.toThrow(/appena mandato/);
    await expect(service.approve("u-1", { accepted: true, version: "2020-01-01", code: code() })).rejects.toThrow(/cambiate/);
    profile.clauseApprovals[0]!.codeExpiresAt = new Date(Date.now() - 1000);
    await expect(service.approve("u-1", { accepted: true, version: CLAUSES_VERSION, code: code() })).rejects.toThrow(/scaduto/);
  });

  it("chi lavora come privato non riceve nessun codice", async () => {
    const { service, emailService } = build("PRIVATE_INDIVIDUAL");
    await expect(service.sendCode("u-1")).rejects.toThrow(/partita IVA/);
    expect(emailService.send).not.toHaveBeenCalled();
  });
});
