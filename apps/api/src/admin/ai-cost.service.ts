import { Inject, Injectable, Logger } from "@nestjs/common";
import type { PrismaClient } from "@professionisti/database";
import { AI_BUDGET_WARN_SHARE, AI_FEATURES, adminCan, type AdminRoleValue, type AiCostOverview, type AiFeature } from "@professionisti/shared";
import { PRISMA } from "../prisma/prisma.module";
import { ScheduledJob } from "../common/scheduled-job";
import { NotificationsService } from "../notifications/notifications.service";
import { romeMonthRange } from "../accounting/accounting-dates";
import { RULES_MODEL } from "./case-rules";
import { aiMonthlyBudgetEur, microUsdToEur, monthCostMicroUsd, romeDay } from "../common/ai-usage";

/** Livello dell'avviso: 80% del tetto, oppure tetto pieno (IA ferma). */
export type AiBudgetLevel = "WARN" | "CLOSED";

/** Quale avviso serve con questa spesa (null = nessuno). */
export function aiBudgetLevel(spentEur: number, budgetEur: number): AiBudgetLevel | null {
  if (budgetEur <= 0) return null;
  if (spentEur >= budgetEur) return "CLOSED";
  if (spentEur >= budgetEur * AI_BUDGET_WARN_SHARE) return "WARN";
  return null;
}

/** Il mese prima di "AAAA-MM", come giorno "AAAA-MM-01". */
export function previousMonthDay(month: string): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return m === 1 ? `${y - 1}-12-01` : `${y}-${String(m - 1).padStart(2, "0")}-01`;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Quanto costa l'IA e avviso del tetto (docs/changelog/2026-11-30-costi-ia-admin.md,
 * scelta di Luca del 30/11/2026). Il conto lo scrive ogni chiamata
 * (`common/ai-usage.ts`); qui si legge per Impostazioni → Proposte dell'IA e
 * ogni ora si avvisano i super admin, una volta al mese per livello.
 */
@Injectable()
export class AiCostService {
  private readonly logger = new Logger(AiCostService.name);

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly notificationsService: NotificationsService,
  ) {}

  async overview(now: Date = new Date()): Promise<AiCostOverview> {
    const day = romeDay(now);
    const month = day.slice(0, 7);
    const first = new Date(`${month}-01T00:00:00Z`);
    const [rows, lastMonthMicro, proposals] = await Promise.all([
      this.prisma.aiUsageDay.groupBy({ by: ["feature"], where: { day: { gte: first } }, _sum: { calls: true, costMicroUsd: true } }),
      monthCostMicroUsd(previousMonthDay(month)),
      this.proposalCounts(romeMonthRange(month).start),
    ]);
    const features = rows
      .filter((r) => (AI_FEATURES as readonly string[]).includes(r.feature))
      .map((r) => ({ feature: r.feature as AiFeature, calls: r._sum.calls ?? 0, spentEur: round2(microUsdToEur(r._sum.costMicroUsd ?? 0)) }))
      .sort((a, b) => b.spentEur - a.spentEur || b.calls - a.calls);
    const spentMicro = rows.reduce((sum, r) => sum + (r._sum.costMicroUsd ?? 0), 0);
    const budgetEur = aiMonthlyBudgetEur();
    const spentEur = microUsdToEur(spentMicro);
    return {
      month,
      spentEur: round2(spentEur),
      budgetEur,
      closed: budgetEur <= 0 || spentEur >= budgetEur,
      features,
      lastMonthEur: round2(microUsdToEur(lastMonthMicro)),
      proposals,
    };
  }

  /** Proposte dell'Admin create da `since`: dalle regole, dall'IA, chieste all'IA dopo le regole. */
  private async proposalCounts(since: Date): Promise<AiCostOverview["proposals"]> {
    const where = { createdAt: { gte: since } };
    const [rules, ai, askedAi] = await Promise.all([
      this.prisma.adminCaseAdvice.count({ where: { ...where, model: RULES_MODEL } }),
      this.prisma.adminCaseAdvice.count({ where: { ...where, model: { not: RULES_MODEL } } }),
      this.prisma.adminCaseAdvice.count({ where: { ...where, model: { not: RULES_MODEL }, ruleDecision: { not: null } } }),
    ]);
    return { rules, ai, askedAi };
  }

  /** Ogni ora: all'80% del tetto e a tetto pieno, un avviso ai super admin (una volta al mese per livello). */
  @ScheduledJob("5 * * * *", { timeZone: "Europe/Rome" })
  async checkBudget(now: Date = new Date()): Promise<AiBudgetLevel | null> {
    const cost = await this.overview(now);
    const level = aiBudgetLevel(cost.spentEur, cost.budgetEur);
    if (!level) return null;
    const sent = await this.prisma.notification.findMany({
      where: { type: "ADMIN_AI_BUDGET", createdAt: { gte: new Date(now.getTime() - 32 * 24 * 60 * 60_000) } },
      select: { payload: true },
      take: 200,
    });
    // A tetto pieno non serve anche l'avviso dell'80%, ma dopo l'80% quello del tetto sì.
    const already = sent.some((row) => {
      const p = row.payload as { month?: unknown; level?: unknown } | null;
      return p?.month === cost.month && (p.level === level || p.level === "CLOSED");
    });
    if (already) return null;
    const admins = await this.prisma.user.findMany({ where: { role: "ADMIN", deletedAt: null }, select: { id: true, adminRoles: true } });
    const payload = { month: cost.month, level, spentEur: cost.spentEur, budgetEur: cost.budgetEur };
    for (const admin of admins) {
      if (!adminCan(admin.adminRoles as AdminRoleValue[], "SUPER")) continue;
      await this.notificationsService.notify(admin.id, "ADMIN_AI_BUDGET", payload);
    }
    this.logger.warn(`Spesa dell'IA del mese: ${cost.spentEur} € su ${cost.budgetEur} € (${level === "CLOSED" ? "tetto pieno, IA ferma" : "oltre l'80%"}).`);
    return level;
  }
}
