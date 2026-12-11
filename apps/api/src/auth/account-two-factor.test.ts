import { BadRequestException, ConflictException, ForbiddenException, HttpException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import { encryptFiscal } from "../common/fiscal-crypto";
import { newTotpSecret, totpCode, totpStep } from "../admin/admin-two-factor";
import { AccountTwoFactorService } from "./account-two-factor.service";

process.env.FISCAL_DATA_KEY ??= "a".repeat(64);

function setup(overrides: Record<string, unknown> = {}) {
  const secret = newTotpSecret();
  const user = {
    id: "u1",
    email: "mario.rossi@gmail.com",
    name: "Mario",
    role: "PROFESSIONAL",
    sessionVersion: 3,
    loginLockedUntil: null as Date | null,
    adminTotpSecret: encryptFiscal(secret),
    adminTotpEnabledAt: new Date("2026-12-01T10:00:00Z") as Date | null,
    adminTotpLastStep: null as number | null,
    adminResetCodeHash: null,
    adminResetCodeExpiresAt: null,
    adminResetCodeSentAt: null,
    ...overrides,
  };
  const prisma = {
    user: {
      findUnique: vi.fn().mockResolvedValue(user),
      update: vi.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve({ sessionVersion: data.sessionVersion ? user.sessionVersion + 1 : user.sessionVersion, failedLoginCount: 1 }),
      ),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const jwt = { sign: vi.fn((payload: Record<string, unknown>) => JSON.stringify(payload)) };
  const email = { send: vi.fn().mockResolvedValue(undefined) };
  const service = new AccountTwoFactorService(prisma as never, jwt as never, email as never);
  return { service, prisma, jwt, email, user, code: totpCode(secret, totpStep()) };
}

describe("Verifica in due passaggi a scelta (docs/changelog/2026-12-11-attacchi-altri-siti.md)", () => {
  it("con il codice giusto dell'app dà un accesso completo, senza mfa", async () => {
    const { service, code } = setup();
    const { token } = await service.completeLogin("u1", true, code);
    const payload = JSON.parse(token) as Record<string, unknown>;
    expect(payload.sub).toBe("u1");
    expect(payload.mfa).toBeUndefined();
  });

  it("con un codice sbagliato non entra", async () => {
    const { service } = setup();
    await expect(service.completeLogin("u1", true, "000000")).rejects.toBeInstanceOf(BadRequestException);
  });

  it("un codice già usato non vale una seconda volta", async () => {
    const { service, code } = setup({ adminTotpLastStep: totpStep() + 1 });
    await expect(service.completeLogin("u1", true, code)).rejects.toBeInstanceOf(BadRequestException);
  });

  it("le rotte dell'accesso non servono a chi è già entrato", async () => {
    const { service, code } = setup();
    await expect(service.completeLogin("u1", undefined, code)).rejects.toBeInstanceOf(BadRequestException);
  });

  it("account fermo per troppi codici sbagliati: risponde 429 anche con il codice giusto", async () => {
    const { service, code } = setup({ loginLockedUntil: new Date(Date.now() + 60_000) });
    await expect(service.completeLogin("u1", true, code)).rejects.toBeInstanceOf(HttpException);
  });

  it("gli admin usano la verifica dell'area admin", async () => {
    const { service } = setup({ role: "ADMIN" });
    await expect(service.status("u1")).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("attivarla fa uscire gli altri dispositivi e manda un'email", async () => {
    const { service, prisma, email, code } = setup({ adminTotpEnabledAt: null });
    const { token } = await service.enable("u1", code, "Mozilla/5.0 (iPhone)");
    expect(prisma.user.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ sessionVersion: { increment: 1 } }) }));
    expect((JSON.parse(token) as { sv: number }).sv).toBe(4);
    expect(email.send).toHaveBeenCalledWith(expect.objectContaining({ subject: "Verifica in due passaggi attivata" }));
  });

  it("non si attiva due volte", async () => {
    const { service, code } = setup();
    await expect(service.enable("u1", code, undefined)).rejects.toBeInstanceOf(ConflictException);
  });

  it("toglierla chiede il codice dell'app", async () => {
    const { service, email, code } = setup();
    await expect(service.disable("u1", "000000", undefined)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.disable("u1", code, undefined)).resolves.toEqual({ enabled: false });
    expect(email.send).toHaveBeenCalledWith(expect.objectContaining({ subject: "Verifica in due passaggi tolta" }));
  });

  it("telefono perso: il codice via email arriva all'indirizzo dell'account, mascherato a schermo", async () => {
    const { service, email } = setup();
    await expect(service.sendLoginEmailCode("u1", true)).resolves.toEqual({ email: "ma•••@gmail.com" });
    expect(email.send).toHaveBeenCalledWith(expect.objectContaining({ to: "mario.rossi@gmail.com" }));
  });
});
