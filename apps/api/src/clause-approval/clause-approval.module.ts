import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { EmailModule } from "../email/email.module";
import { ClauseApprovalController } from "./clause-approval.controller";
import { ClauseApprovalService } from "./clause-approval.service";

/** Clausole pesanti dei Termini approvate a parte (docs/changelog/2026-12-23-clausole-da-approvare.md). */
@Module({
  imports: [AuthModule, EmailModule],
  controllers: [ClauseApprovalController],
  providers: [ClauseApprovalService],
})
export class ClauseApprovalModule {}
