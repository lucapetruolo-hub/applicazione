import { describe, expect, it, vi } from "vitest";
import { CASE_ADVICE_DECISIONS } from "@professionisti/shared";
import {
  CaseAdviceService,
  MONEY_RULES,
  adviceCaseId,
  adviceInstructions,
  cleanAnswer,
  jobIssueAdviceId,
  kindStats,
  moneyAdminDecision,
  moneyAgrees,
  unpaidAdviceId,
  nextAdviceTry,
  type AdviceCase,
} from "./case-advice.service";

/** L'IA propone la decisione nei casi di Da fare (docs/changelog/2026-11-13-admin-ia-propone.md). */
const report: AdviceCase = { kind: "CONTENT_REPORT", caseId: "r1", text: "", allowed: ["DISMISS", "WARN", "HIDE_CONTENT"] };

describe("cleanAnswer", () => {
  it("scarta una decisione fuori elenco", () => {
    expect(cleanAnswer(report, { decision: "SUSPEND_USER", reason: "x" })).toBeNull();
  });

  it("con Lascia toglie regola e spiegazione", () => {
    expect(cleanAnswer(report, { decision: "DISMISS", reason: " ok ", ground: "recensione-falsa-truffa", note: "testo" })).toEqual({ decision: "DISMISS", reason: "ok", ground: null, note: null, draft: null });
  });

  it("con una conseguenza tiene regola e spiegazione", () => {
    const a = cleanAnswer(report, { decision: "HIDE_CONTENT", reason: "insulto", ground: "insulti-minacce", note: "Hai scritto un insulto." });
    expect(a).toMatchObject({ ground: "insulti-minacce", note: "Hai scritto un insulto." });
  });

  it("nei casi di soldi tiene la motivazione e mai una regola", () => {
    const c: AdviceCase = { kind: "JOB_ISSUE", caseId: "i1", text: "", allowed: CASE_ADVICE_DECISIONS.JOB_ISSUE };
    expect(cleanAnswer(c, { decision: "ASK_INFO", reason: "mancano le foto", ground: "insulti-minacce", note: "Manda le foto del lavoro finito." })).toMatchObject({
      ground: null,
      note: "Manda le foto del lavoro finito.",
    });
    const refund: AdviceCase = { kind: "REFUND", caseId: "f1", text: "", allowed: CASE_ADVICE_DECISIONS.REFUND };
    expect(cleanAnswer(refund, { decision: "REFUND_APPROVED", reason: "d'accordo", note: "Accordo tra le parti." })?.note).toBe("Accordo tra le parti.");
  });

  it("per i messaggi solo la bozza, mai una spiegazione", () => {
    const c: AdviceCase = { kind: "CONTACT_MESSAGE", caseId: "m1", text: "", allowed: CASE_ADVICE_DECISIONS.CONTACT_MESSAGE };
    expect(cleanAnswer(c, { decision: "REPLY", reason: "domanda", draft: " Ciao! ", note: "x" })).toMatchObject({ draft: "Ciao!", note: null });
    expect(cleanAnswer(c, { decision: "NO_REPLY", reason: "pubblicità", draft: "Ciao" })?.draft).toBeNull();
  });
});

describe("istruzioni", () => {
  it("i casi di soldi hanno le nostre regole", () => {
    for (const kind of ["JOB_ISSUE", "JOB_ISSUE_APPEAL", "REFUND", "DISPUTE", "BANK_DISPUTE", "UNPAID_BALANCE"] as const) {
      expect(adviceInstructions({ kind, caseId: "x", text: "", allowed: CASE_ADVICE_DECISIONS[kind] })).toContain(MONEY_RULES);
    }
    expect(MONEY_RULES).toContain("100%");
    expect(MONEY_RULES).toContain("le conferma una persona del team");
    // Ripensamento di 14 giorni e tetto del 30% (docs/changelog/2026-12-23-ripensamento-14-giorni-soldi.md).
    expect(MONEY_RULES).toContain("entro 14 giorni");
    expect(MONEY_RULES).toContain("al massimo il 30% del prezzo");
  });
});

describe("problemi sul lavoro: un giro per volta", () => {
  it("dopo le informazioni chieste serve una proposta nuova", () => {
    expect(jobIssueAdviceId({ id: "i1", infoRespondedAt: null })).toBe("i1");
    const id = jobIssueAdviceId({ id: "i1", infoRespondedAt: new Date("2026-11-13T10:00:00Z") });
    expect(id).not.toBe("i1");
    expect(adviceCaseId(id)).toBe("i1");
  });
});

describe("com'è finito un caso di soldi", () => {
  const createdAt = new Date("2026-11-13T10:00:00Z");
  const issue = { kind: "JOB_ISSUE" as const, status: "OPEN", refundPercent: null, paidOnline: true, autoDecision: null, infoRequestedAt: null };

  it("problema sul lavoro", () => {
    expect(moneyAdminDecision(issue, createdAt)).toBeUndefined();
    expect(moneyAdminDecision({ ...issue, infoRequestedAt: new Date("2026-11-13T11:00:00Z") }, createdAt)).toBe("ASK_INFO");
    expect(moneyAdminDecision({ ...issue, infoRequestedAt: new Date("2026-11-13T09:00:00Z") }, createdAt)).toBeUndefined();
    expect(moneyAdminDecision({ ...issue, status: "UPHELD", refundPercent: 50 }, createdAt)).toBe("UPHELD_50");
    expect(moneyAdminDecision({ ...issue, status: "UPHELD", refundPercent: 100, paidOnline: false }, createdAt)).toBe("UPHELD");
    expect(moneyAdminDecision({ ...issue, status: "REJECTED" }, createdAt)).toBe("REJECTED");
    // Decisa dal sito perché il professionista non ha risposto: non si conta.
    expect(moneyAdminDecision({ ...issue, status: "UPHELD", autoDecision: "NO_EVIDENCE" }, createdAt)).toBeNull();
    expect(moneyAdminDecision({ ...issue, status: "RESOLVED" }, createdAt)).toBeNull();
    expect(moneyAdminDecision(null, createdAt)).toBeNull();
  });

  it("richiesta di rivedere, rimborso, contestazione", () => {
    expect(moneyAdminDecision({ kind: "JOB_ISSUE_APPEAL", appealDecision: null }, createdAt)).toBeUndefined();
    expect(moneyAdminDecision({ kind: "JOB_ISSUE_APPEAL", appealDecision: "ACCEPTED" }, createdAt)).toBe("APPEAL_ACCEPTED");
    expect(moneyAdminDecision({ kind: "REFUND", status: "REQUESTED" }, createdAt)).toBeUndefined();
    expect(moneyAdminDecision({ kind: "REFUND", status: "PROCESSED" }, createdAt)).toBe("REFUND_APPROVED");
    expect(moneyAdminDecision({ kind: "REFUND", status: "REJECTED" }, createdAt)).toBe("REFUND_REJECTED");
    expect(moneyAdminDecision({ kind: "DISPUTE", status: "UNDER_REVIEW" }, createdAt)).toBeUndefined();
    expect(moneyAdminDecision({ kind: "DISPUTE", status: "CLOSED" }, createdAt)).toBe("CLOSED");
  });

  it("contestazione in banca e saldo non pagato", () => {
    expect(moneyAdminDecision({ kind: "BANK_DISPUTE", evidenceSent: false, open: true }, createdAt)).toBeUndefined();
    expect(moneyAdminDecision({ kind: "BANK_DISPUTE", evidenceSent: true, open: false }, createdAt)).toBe("CONTEST");
    expect(moneyAdminDecision({ kind: "BANK_DISPUTE", evidenceSent: false, open: false }, createdAt)).toBe("DONT_CONTEST");
    expect(moneyAdminDecision({ kind: "UNPAID_BALANCE", stillUnpaid: true, paidByClient: false }, createdAt)).toBeUndefined();
    expect(moneyAdminDecision({ kind: "UNPAID_BALANCE", stillUnpaid: false, paidByClient: true }, createdAt)).toBe("WAIT");
    expect(moneyAdminDecision({ kind: "UNPAID_BALANCE", stillUnpaid: false, paidByClient: false }, createdAt)).toBe("CLOSE");
    const id = unpaidAdviceId({ id: "j1", balanceUnpaidAt: createdAt });
    expect(adviceCaseId(id)).toBe("j1");
  });

  it("con il pagamento diretto conta solo accogli o respingi", () => {
    expect(moneyAgrees("UPHELD_100", "UPHELD")).toBe(true);
    expect(moneyAgrees("UPHELD_50", "UPHELD_100")).toBe(false);
    expect(moneyAgrees("REJECTED", "UPHELD")).toBe(false);
  });
});

describe("kindStats", () => {
  it("conta le decisioni e tiene le ultime diverse", () => {
    const at = new Date("2026-11-13T10:00:00Z");
    const stats = kindStats("REFUND", [
      { caseId: "a", decision: "REFUND_APPROVED", adminDecision: "REFUND_APPROVED", agrees: true, reason: "r", adminDecidedAt: at },
      { caseId: "b", decision: "REFUND_APPROVED", adminDecision: "REFUND_REJECTED", agrees: false, reason: "r", adminDecidedAt: at },
      { caseId: "c", decision: "REFUND_APPROVED", adminDecision: null, agrees: null, reason: "r", adminDecidedAt: at },
    ]);
    expect(stats).toMatchObject({ decided: 2, agreed: 1 });
    expect(stats.disagreements.map((d) => d.caseId)).toEqual(["b"]);
  });
});

describe("chi vede le proposte", () => {
  it("la finanza vede rimborsi e problemi sul lavoro, non le segnalazioni", async () => {
    const prisma = { user: { findUnique: vi.fn().mockResolvedValue({ adminRoles: ["FINANCE"] }) } };
    const kinds = await new CaseAdviceService(prisma as never).kindsFor("u1");
    expect(kinds).toEqual(expect.arrayContaining(["REFUND", "DISPUTE", "BANK_DISPUTE", "UNPAID_BALANCE", "JOB_ISSUE", "JOB_ISSUE_APPEAL"]));
    expect(kinds).not.toContain("CONTENT_REPORT");
  });
});

/** Proposte sempre visibili, anche col piano gratuito di Render (docs/changelog/2026-11-24-proposte-ia-sempre.md). */
describe("giro delle proposte", () => {
  const caseA: AdviceCase = { kind: "CONTENT_REPORT", caseId: "a", text: "", allowed: ["DISMISS", "HIDE_CONTENT"] };
  const caseB: AdviceCase = { kind: "CONTACT_MESSAGE", caseId: "b", text: "", allowed: ["REPLY", "NO_REPLY"] };

  function service(answers: Record<string, unknown>) {
    const upsert = vi.fn().mockResolvedValue({});
    const attempts = {
      findUnique: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([]),
      upsert: vi.fn().mockResolvedValue({}),
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
    };
    const prisma = { adminCaseAdvice: { upsert, findMany: vi.fn().mockResolvedValue([]), findFirst: vi.fn().mockResolvedValue(null) }, adminCaseAdviceAttempt: attempts };
    const s = new CaseAdviceService(prisma as never);
    vi.spyOn(s, "reconcileMoney").mockResolvedValue();
    (s as unknown as { ask: (c: AdviceCase) => Promise<unknown> }).ask = async (c) => answers[c.caseId];
    return { s, upsert, prisma, attempts };
  }

  // Prima un caso su cui l'IA rispondeva male si richiedeva ogni 10 minuti (docs/changelog/2026-11-30-costi-ia-admin.md).
  it("l'IA risponde male: il caso aspetta prima di riprovare", async () => {
    process.env.ANTHROPIC_API_KEY = "prova";
    const { s, attempts } = service({ a: { ok: false, answered: true, error: "risposta non leggibile" } });
    vi.spyOn(s, "casesWithoutAdvice").mockResolvedValue([caseA]);
    vi.spyOn((s as unknown as { logger: { log: (m: string) => void } }).logger, "log").mockImplementation(() => undefined);
    await s.runAdvice("prova");
    expect(attempts.upsert).toHaveBeenCalledTimes(1);
    const data = attempts.upsert.mock.calls[0]?.[0] as { create: { failures: number; nextTryAt: Date } };
    expect(data.create.failures).toBe(1);
    expect(data.create.nextTryAt.getTime()).toBeGreaterThan(Date.now());
  });

  it("l'IA non risponde (rete, credito): niente attesa, la chiamata non si paga", async () => {
    process.env.ANTHROPIC_API_KEY = "prova";
    const { s, attempts } = service({ a: { ok: false, error: "l'IA non risponde" } });
    vi.spyOn(s, "casesWithoutAdvice").mockResolvedValue([caseA]);
    vi.spyOn((s as unknown as { logger: { log: (m: string) => void } }).logger, "log").mockImplementation(() => undefined);
    await s.runAdvice("prova");
    expect(attempts.upsert).not.toHaveBeenCalled();
  });

  it("proposta pronta: il tentativo vecchio si dimentica", async () => {
    process.env.ANTHROPIC_API_KEY = "prova";
    const { s, attempts } = service({ b: { ok: true, answer: { decision: "NO_REPLY", reason: "pubblicità", draft: null } } });
    vi.spyOn(s, "casesWithoutAdvice").mockResolvedValue([caseB]);
    vi.spyOn((s as unknown as { logger: { log: (m: string) => void } }).logger, "log").mockImplementation(() => undefined);
    await s.runAdvice("prova");
    expect(attempts.deleteMany).toHaveBeenCalledWith({ where: { kind: "CONTACT_MESSAGE", caseId: "b" } });
  });

  it("tetto della spesa pieno: propongono solo le regole, senza chiamare l'IA", async () => {
    process.env.ANTHROPIC_API_KEY = "prova";
    process.env.AI_MONTHLY_BUDGET_EUR = "0";
    try {
      const { s, upsert } = service({});
      const ask = vi.fn();
      (s as unknown as { ask: unknown }).ask = ask;
      const ruled: AdviceCase = { kind: "HELD_REVIEW", caseId: "r", text: "", allowed: ["PUBLISH", "HIDE"], rule: { decision: "HIDE", reason: "stesso telefono", ground: "legge-recensione-falsa", note: "nota" } };
      vi.spyOn(s, "casesWithoutAdvice").mockResolvedValue([caseA, ruled]);
      expect(await s.runAdvice("prova")).toBe(1);
      expect(ask).not.toHaveBeenCalled();
      expect(upsert).toHaveBeenCalledTimes(1);
      expect(upsert.mock.calls[0]?.[0].create).toMatchObject({ caseId: "r", model: "regole", decision: "HIDE", ground: "legge-recensione-falsa" });
    } finally {
      delete process.env.AI_MONTHLY_BUDGET_EUR;
    }
  });

  it("\"Chiedi all'IA\" su una proposta delle regole: risponde l'IA e le regole restano per il confronto", async () => {
    process.env.ANTHROPIC_API_KEY = "prova";
    const { s, upsert, prisma } = service({ r: { ok: true, answer: { decision: "PUBLISH", reason: "parenti diversi", ground: null, note: null, draft: null } } });
    const rule = { decision: "HIDE", reason: "stesso telefono", ground: "legge-recensione-falsa", note: "nota" };
    const ruled: AdviceCase = { kind: "HELD_REVIEW", caseId: "r", text: "", allowed: ["PUBLISH", "HIDE"], rule };
    const row = { kind: "HELD_REVIEW", caseId: "r", decision: "HIDE", reason: "stesso telefono", ground: null, note: null, draft: null, model: "regole", ruleDecision: null, createdAt: new Date() };
    const deleteMany = vi.fn().mockResolvedValue({ count: 1 });
    Object.assign(prisma.adminCaseAdvice, { deleteMany, findFirst: vi.fn().mockResolvedValueOnce(row).mockResolvedValueOnce({ ...row, decision: "PUBLISH", model: "ai", ruleDecision: "HIDE" }) });
    vi.spyOn(s, "casesWithoutAdvice").mockResolvedValue([ruled]);
    const result = await s.adviseNow("HELD_REVIEW", "r", { ai: true });
    expect(deleteMany).toHaveBeenCalledWith({ where: { kind: "HELD_REVIEW", caseId: "r", model: "regole", adminDecidedAt: null } });
    expect(upsert.mock.calls[0]?.[0].create).toMatchObject({ caseId: "r", decision: "PUBLISH", ruleDecision: "HIDE" });
    expect(upsert.mock.calls[0]?.[0].create.model).not.toBe("regole");
    expect(result).toMatchObject({ ok: true, advice: { source: "AI", decision: "PUBLISH", ruleDecision: "HIDE" } });
  });

  it("\"Chiedi all'IA\" e l'IA non risponde: torna la proposta delle regole", async () => {
    process.env.ANTHROPIC_API_KEY = "prova";
    const { s, upsert, prisma } = service({ r: { ok: false, error: "l'IA non risponde" } });
    const ruled: AdviceCase = { kind: "HELD_REVIEW", caseId: "r", text: "", allowed: ["PUBLISH", "HIDE"], rule: { decision: "HIDE", reason: "stesso telefono", ground: "legge-recensione-falsa", note: "nota" } };
    const row = { kind: "HELD_REVIEW", caseId: "r", decision: "HIDE", reason: "stesso telefono", ground: null, note: null, draft: null, model: "regole", ruleDecision: null, createdAt: new Date() };
    Object.assign(prisma.adminCaseAdvice, { deleteMany: vi.fn().mockResolvedValue({ count: 1 }), findFirst: vi.fn().mockResolvedValue(row) });
    vi.spyOn(s, "casesWithoutAdvice").mockResolvedValue([ruled]);
    expect(await s.adviseNow("HELD_REVIEW", "r", { ai: true })).toEqual({ ok: false, error: "l'IA non risponde" });
    expect(upsert).toHaveBeenCalledTimes(1);
    expect(upsert.mock.calls[0]?.[0].create).toMatchObject({ model: "regole", decision: "HIDE" });
  });

  it("con l'IA accesa la regola vince lo stesso: nessuna chiamata per quel caso", async () => {
    process.env.ANTHROPIC_API_KEY = "prova";
    const { s, upsert } = service({ a: { ok: true, answer: { decision: "DISMISS", reason: "ok", ground: null, note: null, draft: null } } });
    const ruled: AdviceCase = { kind: "BANK_DISPUTE", caseId: "j", text: "", allowed: ["CONTEST", "DONT_CONTEST"], rule: { decision: "DONT_CONTEST", reason: "annullato", ground: null, note: "non mandare" } };
    vi.spyOn(s, "casesWithoutAdvice").mockResolvedValue([caseA, ruled]);
    expect(await s.runAdvice("prova")).toBe(2);
    const models = upsert.mock.calls.map((c) => [c[0].create.caseId, c[0].create.model]);
    expect(models).toContainEqual(["j", "regole"]);
    expect(models.find((m) => m[0] === "a")?.[1]).not.toBe("regole");
  });

  it("un caso che non va non ferma gli altri e il giro dice com'è andata", async () => {
    process.env.ANTHROPIC_API_KEY = "prova";
    const { s, upsert } = service({ a: { ok: false, error: "l'IA non risponde" }, b: { ok: true, answer: { decision: "NO_REPLY", reason: "pubblicità", draft: null } } });
    vi.spyOn(s, "casesWithoutAdvice").mockResolvedValue([caseA, caseB]);
    const log = vi.spyOn((s as unknown as { logger: { log: (m: string) => void } }).logger, "log").mockImplementation(() => undefined);
    expect(await s.runAdvice("prova")).toBe(1);
    expect(upsert).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0]?.[0]).toContain("2 casi senza proposta, 1 pronte, 1 non riuscite");
  });

  it("un giro alla volta: la seconda chiamata aspetta la prima", async () => {
    process.env.ANTHROPIC_API_KEY = "prova";
    const { s } = service({});
    const cases = vi.spyOn(s, "casesWithoutAdvice").mockResolvedValue([]);
    await Promise.all([s.runAdvice("uno"), s.runAdvice("due")]);
    expect(cases).toHaveBeenCalledTimes(1);
  });

  it("chiesta a mano: senza proposta dice il perché", async () => {
    process.env.ANTHROPIC_API_KEY = "prova";
    const { s } = service({ a: { ok: false, error: "l'IA ha proposto \"SUSPEND_USER\", che per questo caso non si può scegliere" } });
    vi.spyOn(s, "casesWithoutAdvice").mockResolvedValue([caseA]);
    expect(await s.adviseNow("CONTENT_REPORT", "a")).toEqual({ ok: false, error: "l'IA ha proposto \"SUSPEND_USER\", che per questo caso non si può scegliere" });
  });

  it("chiesta a mano su un caso già deciso", async () => {
    process.env.ANTHROPIC_API_KEY = "prova";
    const { s } = service({});
    vi.spyOn(s, "casesWithoutAdvice").mockResolvedValue([]);
    expect(await s.adviseNow("CONTENT_REPORT", "x")).toEqual({ ok: false, error: "il caso non è più da decidere, oppure il contenuto non c'è più" });
  });
});

describe("giro all'apertura di Admin", () => {
  it("non parte se un giro è partito da meno di 5 minuti", () => {
    process.env.ANTHROPIC_API_KEY = "prova";
    const s = new CaseAdviceService({} as never);
    const run = vi.spyOn(s, "runAdvice").mockResolvedValue(0);
    s.kickIfIdle(new Date(Date.now() - 60_000));
    expect(run).not.toHaveBeenCalled();
  });
});

describe("quando riprovare un caso", () => {
  it("al giro dopo, poi dopo un'ora, poi una volta al giorno", () => {
    const now = new Date("2026-11-30T10:00:00Z");
    const minutes = (n: number) => (nextAdviceTry(n, now).getTime() - now.getTime()) / 60_000;
    expect([minutes(1), minutes(2), minutes(3), minutes(7)]).toEqual([10, 60, 1440, 1440]);
  });
});
