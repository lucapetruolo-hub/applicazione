import { ForbiddenException, UnauthorizedException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import { JwtAuthGuard } from "./jwt-auth.guard";

function contextWith(authorization?: string) {
  const request: { headers: Record<string, string | undefined>; user?: unknown } = { headers: { authorization } };
  return { request, context: { switchToHttp: () => ({ getRequest: () => request }) } as never };
}

describe("JwtAuthGuard — account sospesi (docs/CHANGELOG.md §144)", () => {
  const jwt = { verify: vi.fn().mockReturnValue({ sub: "user-1" }) };

  it("lascia passare un utente attivo", async () => {
    const prisma = { user: { findUnique: vi.fn().mockResolvedValue({ suspendedAt: null, sessionVersion: 0 }) } };
    const guard = new JwtAuthGuard(jwt as never, prisma as never);
    const { request, context } = contextWith("Bearer token");
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.user).toEqual({ userId: "user-1" });
  });

  it("blocca un utente sospeso anche con un token ancora valido", async () => {
    const prisma = { user: { findUnique: vi.fn().mockResolvedValue({ suspendedAt: new Date(), sessionVersion: 0 }) } };
    const guard = new JwtAuthGuard(jwt as never, prisma as never);
    await expect(guard.canActivate(contextWith("Bearer token").context)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("senza token risponde 401", async () => {
    const prisma = { user: { findUnique: vi.fn() } };
    const guard = new JwtAuthGuard(jwt as never, prisma as never);
    await expect(guard.canActivate(contextWith(undefined).context)).rejects.toBeInstanceOf(UnauthorizedException);
  });
});

describe("JwtAuthGuard — sessioni chiuse al cambio password (docs/CHANGELOG.md §292)", () => {
  const prisma = { user: { findUnique: vi.fn().mockResolvedValue({ suspendedAt: null, sessionVersion: 2 }) } };

  it("rifiuta un token emesso prima del cambio password", async () => {
    const guard = new JwtAuthGuard({ verify: vi.fn().mockReturnValue({ sub: "user-1", sv: 1 }) } as never, prisma as never);
    await expect(guard.canActivate(contextWith("Bearer token").context)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it("rifiuta un token vecchio senza versione dopo un cambio password", async () => {
    const guard = new JwtAuthGuard({ verify: vi.fn().mockReturnValue({ sub: "user-1" }) } as never, prisma as never);
    await expect(guard.canActivate(contextWith("Bearer token").context)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it("accetta il token nuovo", async () => {
    const guard = new JwtAuthGuard({ verify: vi.fn().mockReturnValue({ sub: "user-1", sv: 2 }) } as never, prisma as never);
    await expect(guard.canActivate(contextWith("Bearer token").context)).resolves.toBe(true);
  });
});

describe("JwtAuthGuard — account che non esiste più (controllo dell'08/11, E2-04)", () => {
  it("risponde 401 invece di lasciar passare", async () => {
    const prisma = { user: { findUnique: vi.fn().mockResolvedValue(null) } };
    const guard = new JwtAuthGuard({ verify: vi.fn().mockReturnValue({ sub: "user-gone", sv: 0 }) } as never, prisma as never);
    const { request, context } = contextWith("Bearer token");
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(request.user).toBeUndefined();
  });
});

describe("JwtAuthGuard — accesso chiuso con \"Esci\" (controllo dell'08/11)", () => {
  const user = { suspendedAt: null, sessionVersion: 0 };

  it("rifiuta il token il cui codice è tra gli accessi chiusi", async () => {
    const prisma = { user: { findUnique: vi.fn().mockResolvedValue(user) }, revokedSession: { findUnique: vi.fn().mockResolvedValue({ jti: "a" }) } };
    const guard = new JwtAuthGuard({ verify: vi.fn().mockReturnValue({ sub: "user-1", sv: 0, jti: "a" }) } as never, prisma as never);
    await expect(guard.canActivate(contextWith("Bearer token").context)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it("lascia passare un altro accesso dello stesso account e passa codice e scadenza alla rotta", async () => {
    const prisma = { user: { findUnique: vi.fn().mockResolvedValue(user) }, revokedSession: { findUnique: vi.fn().mockResolvedValue(null) } };
    const guard = new JwtAuthGuard({ verify: vi.fn().mockReturnValue({ sub: "user-1", sv: 0, jti: "b", exp: 123 }) } as never, prisma as never);
    const { request, context } = contextWith("Bearer token");
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.user).toEqual({ userId: "user-1", session: { jti: "b", exp: 123 } });
  });
});

describe("JwtAuthGuard — token a metà della verifica in due passaggi (docs/changelog/2026-12-11-attacchi-altri-siti.md)", () => {
  const prisma = { user: { findUnique: vi.fn().mockResolvedValue({ suspendedAt: null, sessionVersion: 0 }) } };
  const jwt = { verify: vi.fn().mockReturnValue({ sub: "user-1", sv: 0, mfa: "pending" }) };

  function pendingContext(method: string, path: string) {
    const request: { headers: Record<string, string>; method: string; path: string; user?: unknown } = { headers: { authorization: "Bearer token" }, method, path };
    return { request, context: { switchToHttp: () => ({ getRequest: () => request }) } as never };
  }

  it("apre solo le rotte per dare il codice", async () => {
    const guard = new JwtAuthGuard(jwt as never, prisma as never);
    const { request, context } = pendingContext("POST", "/auth/2fa/login");
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.user).toEqual({ userId: "user-1", secondStepPending: true });
  });

  it("rifiuta tutto il resto, anche il profilo", async () => {
    const guard = new JwtAuthGuard(jwt as never, prisma as never);
    for (const [method, path] of [["GET", "/auth/me"], ["POST", "/auth/2fa/disable"], ["GET", "/dashboard"]] as const) {
      await expect(guard.canActivate(pendingContext(method, path).context)).rejects.toBeInstanceOf(UnauthorizedException);
    }
  });
});
