import { Body, Controller, Get, Post, Req, UseGuards } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { adminTwoFactorCodeSchema, type AdminTwoFactorCodeInput } from "@professionisti/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe";
import { JwtAuthGuard, type AuthenticatedRequest } from "./jwt-auth.guard";
import { AccountTwoFactorService } from "./account-two-factor.service";

/**
 * Verifica in due passaggi a scelta (docs/changelog/2026-12-11-attacchi-altri-siti.md).
 * Le rotte `login*` sono le sole aperte al token "a metà" (ACCOUNT_2FA_PENDING_ROUTES):
 * le altre chiedono un accesso completo.
 */
@UseGuards(JwtAuthGuard)
@Controller("auth/2fa")
export class AccountTwoFactorController {
  constructor(private readonly twoFactor: AccountTwoFactorService) {}

  @Get()
  status(@Req() req: AuthenticatedRequest) {
    return this.twoFactor.status(req.user.userId);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post("setup")
  setup(@Req() req: AuthenticatedRequest) {
    return this.twoFactor.setup(req.user.userId);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post("enable")
  enable(@Req() req: AuthenticatedRequest, @Body(new ZodValidationPipe(adminTwoFactorCodeSchema)) body: AdminTwoFactorCodeInput) {
    return this.twoFactor.enable(req.user.userId, body.code, req.headers["user-agent"]);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post("disable")
  disable(@Req() req: AuthenticatedRequest, @Body(new ZodValidationPipe(adminTwoFactorCodeSchema)) body: AdminTwoFactorCodeInput) {
    return this.twoFactor.disable(req.user.userId, body.code, req.headers["user-agent"]);
  }

  @Get("login")
  loginStatus(@Req() req: AuthenticatedRequest) {
    return this.twoFactor.loginStatus(req.user.userId, req.user.secondStepPending);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post("login")
  completeLogin(@Req() req: AuthenticatedRequest, @Body(new ZodValidationPipe(adminTwoFactorCodeSchema)) body: AdminTwoFactorCodeInput) {
    return this.twoFactor.completeLogin(req.user.userId, req.user.secondStepPending, body.code);
  }

  /** Telefono perso: codice via email, poi si entra e la verifica si toglie. */
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @Post("login/email-code")
  sendLoginEmailCode(@Req() req: AuthenticatedRequest) {
    return this.twoFactor.sendLoginEmailCode(req.user.userId, req.user.secondStepPending);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post("login/email-code/confirm")
  confirmLoginEmailCode(@Req() req: AuthenticatedRequest, @Body(new ZodValidationPipe(adminTwoFactorCodeSchema)) body: AdminTwoFactorCodeInput) {
    return this.twoFactor.confirmLoginEmailCode(req.user.userId, req.user.secondStepPending, body.code, req.headers["user-agent"]);
  }
}
