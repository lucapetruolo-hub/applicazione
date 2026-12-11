import { describe, expect, it, vi } from "vitest";
import * as bcrypt from "bcryptjs";
import { AuthService } from "./auth.service";
import { emailChangeUndoToken, isRecentLogin, maskEmail, readEmailChangeUndoToken } from "./email-change";

/** Cambio email protetto (docs/changelog/2026-12-11-attacchi-altri-siti.md). */
function buildService(current: Record<string, unknown>) {
  const prisma = {
    user: {
      findUnique: vi.fn(async ({ where }: { where: { id?: string; email?: string } }) => {
        if (where.email) return null; // nessun altro account con l'email nuova
        return current;
      }),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: "u-1", role: "CLIENT", name: "Mario", ...data })),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const emailService = { send: vi.fn().mockResolvedValue(true) };
  const jwt = { sign: vi.fn().mockReturnValue("jwt-token") };
  const service = new AuthService(prisma as never, jwt as never, {} as never, emailService as never, {} as never);
  return { service, prisma, emailService };
}

describe("cambio dell'email dell'account", () => {
  it("un'email confermata non si cambia senza la password attuale", async () => {
    const hash = await bcrypt.hash("password1", 4);
    const { service, prisma } = buildService({ email: "mario@example.it", name: "Mario", emailVerifiedAt: new Date(), passwordHash: hash });
    await expect(service.updateAccount("u-1", { email: "ladro@example.it" })).rejects.toThrow("Per cambiare email scrivi la tua password attuale.");
    await expect(service.updateAccount("u-1", { email: "ladro@example.it", currentPassword: "sbagliata1" })).rejects.toThrow("La password attuale non è giusta.");
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it("con la password giusta cambia e avvisa la vecchia email con il link per bloccare", async () => {
    const hash = await bcrypt.hash("password1", 4);
    const { service, prisma, emailService } = buildService({ email: "mario@example.it", name: "Mario", emailVerifiedAt: new Date(), passwordHash: hash });
    await service.updateAccount("u-1", { email: "nuova@example.it", currentPassword: "password1" });
    const data = prisma.user.update.mock.calls[0]![0].data;
    expect(data.email).toBe("nuova@example.it");
    expect(data).not.toHaveProperty("currentPassword");
    const notice = emailService.send.mock.calls.find((call) => call[0].to === "mario@example.it")![0];
    expect(notice.subject).toBe("L'email del tuo account è cambiata");
    expect(notice.html).toContain("nu•••@example.it");
    const token = decodeURIComponent(/blocca-account\?token=([^"&]+)/.exec(notice.html)![1]!);
    expect(readEmailChangeUndoToken(token)).toMatchObject({ userId: "u-1", oldEmail: "mario@example.it", newEmail: "nuova@example.it" });
  });

  it("chi entra solo con Google deve essere rientrato da poco", async () => {
    const { service } = buildService({ email: "mario@example.it", name: "Mario", emailVerifiedAt: new Date(), passwordHash: null });
    const old = Math.floor(Date.now() / 1000) - 3600;
    await expect(service.updateAccount("u-1", { email: "nuova@example.it" }, { issuedAt: old })).rejects.toThrow(/rientra con Google/);
    await expect(service.updateAccount("u-1", { email: "nuova@example.it" }, { issuedAt: Math.floor(Date.now() / 1000) })).resolves.toBeTruthy();
  });

  it("un'email mai confermata si corregge senza password e senza avvisare nessuno", async () => {
    const { service, emailService } = buildService({ email: "mario@exmaple.it", name: "Mario", emailVerifiedAt: null, passwordHash: "x" });
    await service.updateAccount("u-1", { email: "mario@example.it" });
    expect(emailService.send.mock.calls.some((call) => call[0].to === "mario@exmaple.it")).toBe(false);
  });

  it("le altre modifiche non chiedono la password", async () => {
    const { service, prisma } = buildService({ email: "mario@example.it", emailVerifiedAt: new Date(), passwordHash: "x" });
    await service.updateAccount("u-1", { name: "Mario" });
    expect(prisma.user.update).toHaveBeenCalled();
  });
});

describe("Blocca l'account", () => {
  it("rimette l'email di prima, fa uscire tutti e manda il link per la password", async () => {
    const token = emailChangeUndoToken({ userId: "u-1", oldEmail: "mario@example.it", newEmail: "ladro@example.it" });
    const { service, prisma, emailService } = buildService({ id: "u-1", email: "ladro@example.it", deletedAt: null, name: "Mario" });
    // Prima ricerca: l'account; poi l'email di prima è libera; poi il recupero password la trova.
    prisma.user.findUnique
      .mockResolvedValueOnce({ id: "u-1", email: "ladro@example.it", deletedAt: null })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: "u-1", email: "mario@example.it", name: "Mario", deletedAt: null });
    await expect(service.undoEmailChange(token)).resolves.toEqual({ email: "mario@example.it" });
    const data = prisma.user.update.mock.calls[0]![0].data;
    expect(data).toMatchObject({ email: "mario@example.it", passwordHash: null, googleId: null, sessionVersion: { increment: 1 } });
    expect(emailService.send).toHaveBeenCalledWith(expect.objectContaining({ to: "mario@example.it" }));
  });

  it("non vale più se l'email è cambiata di nuovo", async () => {
    const token = emailChangeUndoToken({ userId: "u-1", oldEmail: "mario@example.it", newEmail: "ladro@example.it" });
    const { service, prisma } = buildService({});
    prisma.user.findUnique.mockResolvedValueOnce({ id: "u-1", email: "altra@example.it", deletedAt: null });
    await expect(service.undoEmailChange(token)).rejects.toThrow(/già stato bloccato/);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it("rifiuta un link modificato o scaduto", () => {
    const token = emailChangeUndoToken({ userId: "u-1", oldEmail: "a@b.it", newEmail: "c@d.it" });
    expect(readEmailChangeUndoToken(`${token}x`)).toBeNull();
    expect(readEmailChangeUndoToken(token, Date.now() + 8 * 86_400_000)).toBeNull();
  });
});

describe("aiuti", () => {
  it("accesso recente e email nascosta", () => {
    expect(isRecentLogin(undefined)).toBe(false);
    expect(isRecentLogin(Math.floor(Date.now() / 1000) - 60)).toBe(true);
    expect(maskEmail("mario.rossi@gmail.com")).toBe("ma•••@gmail.com");
  });
});
