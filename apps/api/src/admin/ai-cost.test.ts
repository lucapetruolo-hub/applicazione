import { describe, expect, it, vi } from "vitest";
import { AiCostService, aiBudgetLevel, previousMonthDay } from "./ai-cost.service";

/** Avviso della spesa dell'IA (docs/changelog/2026-11-30-costi-ia-admin.md). */
describe("avviso della spesa dell'IA", () => {
  it("all'80% un avviso, al tetto un altro, a tetto zero nessuno", () => {
    expect(aiBudgetLevel(10, 20)).toBeNull();
    expect(aiBudgetLevel(16, 20)).toBe("WARN");
    expect(aiBudgetLevel(20, 20)).toBe("CLOSED");
    expect(aiBudgetLevel(5, 0)).toBeNull();
  });

  it("il mese prima, anche a gennaio", () => {
    expect(previousMonthDay("2026-11")).toBe("2026-10-01");
    expect(previousMonthDay("2027-01")).toBe("2026-12-01");
  });

  function service(spentMicroUsd: number, sent: unknown[] = []) {
    const notify = vi.fn().mockResolvedValue(undefined);
    const prisma = {
      adminCaseAdvice: { count: vi.fn().mockImplementation(({ where }: { where: { model: unknown; ruleDecision?: unknown } }) => Promise.resolve(where.ruleDecision ? 1 : where.model === "regole" ? 7 : 3)) },
      aiUsageDay: { groupBy: vi.fn().mockResolvedValue([{ feature: "ADMIN_ADVICE", _sum: { calls: 10, costMicroUsd: spentMicroUsd } }]) },
      notification: { findMany: vi.fn().mockResolvedValue(sent.map((payload) => ({ payload }))) },
      user: {
        findMany: vi.fn().mockResolvedValue([
          { id: "super", adminRoles: ["SUPER"] },
          { id: "moderatore", adminRoles: ["MODERATOR"] },
        ]),
      },
    };
    return { s: new AiCostService(prisma as never, { notify } as never), notify };
  }

  it("all'80% scrive solo ai super admin, una volta al mese", async () => {
    // 18 $ ≈ 16,56 €: oltre l'80% di 20 €.
    const { s, notify } = service(18_000_000);
    expect(await s.checkBudget(new Date("2026-11-30T10:00:00Z"))).toBe("WARN");
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify.mock.calls[0]?.[0]).toBe("super");

    const again = service(18_000_000, [{ month: "2026-11", level: "WARN" }]);
    expect(await again.s.checkBudget(new Date("2026-11-30T11:00:00Z"))).toBeNull();
    expect(again.notify).not.toHaveBeenCalled();
  });

  it("conta le proposte del mese: regole, IA e chieste all'IA dopo le regole", async () => {
    const { s } = service(1_000_000);
    const o = await s.overview(new Date("2026-11-30T10:00:00Z"));
    expect(o.proposals).toEqual({ rules: 7, ai: 3, askedAi: 1 });
  });

  it("dopo l'avviso dell'80% arriva comunque quello del tetto", async () => {
    const { s, notify } = service(30_000_000, [{ month: "2026-11", level: "WARN" }]);
    expect(await s.checkBudget(new Date("2026-11-30T10:00:00Z"))).toBe("CLOSED");
    expect(notify).toHaveBeenCalledTimes(1);
  });
});
