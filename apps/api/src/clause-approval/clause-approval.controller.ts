import { Body, Controller, Get, HttpCode, Post, Req, UseGuards } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { approveClausesSchema, type ApproveClausesInput } from "@professionisti/shared";
import { JwtAuthGuard, type AuthenticatedRequest } from "../auth/jwt-auth.guard";
import { VerifiedEmailGuard } from "../auth/verified-email.guard";
import { ZodValidationPipe } from "../common/zod-validation.pipe";
import { ClauseApprovalService } from "./clause-approval.service";

/** Clausole pesanti dei Termini approvate a parte (docs/changelog/2026-12-23-clausole-da-approvare.md). */
@Controller("professionals/me/clauses")
export class ClauseApprovalController {
  constructor(private readonly clauseApprovalService: ClauseApprovalService) {}

  @UseGuards(JwtAuthGuard)
  @Get()
  status(@Req() req: AuthenticatedRequest) {
    return this.clauseApprovalService.status(req.user.userId);
  }

  @UseGuards(JwtAuthGuard, VerifiedEmailGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post("code")
  @HttpCode(200)
  sendCode(@Req() req: AuthenticatedRequest) {
    return this.clauseApprovalService.sendCode(req.user.userId);
  }

  @UseGuards(JwtAuthGuard, VerifiedEmailGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post("approve")
  @HttpCode(200)
  approve(@Req() req: AuthenticatedRequest, @Body(new ZodValidationPipe(approveClausesSchema)) body: ApproveClausesInput) {
    return this.clauseApprovalService.approve(req.user.userId, body);
  }
}
