import { Body, Controller, Get, HttpCode, Param, Post, Req, UseGuards } from "@nestjs/common";
import { SkipThrottle, Throttle } from "@nestjs/throttler";
import type { Request } from "express";
import { identityManualDecisionSchema, startIdentityVerificationSchema, type IdentityManualDecisionInput, type StartIdentityVerificationInput } from "@professionisti/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe";
import { JwtAuthGuard, type AuthenticatedRequest } from "../auth/jwt-auth.guard";
import { AdminGuard, RequireAdminScope } from "../admin/admin.guard";
import { IdentityVerificationService } from "./identity-verification.service";
import { TaxIdCheckService, toTaxIdCheckView } from "../tax-id-check/tax-id-check.service";

/** Verifica fiscale e d'identità del professionista (docs/CHANGELOG.md §253). */
@Controller("professionals/me/verification")
export class IdentityVerificationController {
  constructor(private readonly identityVerificationService: IdentityVerificationService) {}

  @UseGuards(JwtAuthGuard)
  @Get()
  status(@Req() req: AuthenticatedRequest) {
    return this.identityVerificationService.myStatus(req.user.userId);
  }

  /**
   * Con il selfie il consenso al confronto del volto è obbligatorio; in
   * alternativa il controllo a mano (docs/changelog/2026-12-10-verifica-a-mano.md).
   */
  @UseGuards(JwtAuthGuard)
  @Post("identity")
  start(@Req() req: AuthenticatedRequest, @Body(new ZodValidationPipe(startIdentityVerificationSchema)) body: StartIdentityVerificationInput) {
    return this.identityVerificationService.start(req.user.userId, body.manualReview === true);
  }

  /** Azienda: link per il legale rappresentante, che fa la verifica dal suo telefono (collaudo E-03, M-07). */
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post("representative-link")
  representativeLink(@Req() req: AuthenticatedRequest) {
    return this.identityVerificationService.representativeLink(req.user.userId);
  }
}

/**
 * Pagina del legale rappresentante: pubblica, aperta dal link firmato che
 * gli manda l'azienda. Il consenso al volto lo dà lui (GDPR art. 9).
 */
@Controller("identity-verification/representative")
export class RepresentativeVerificationController {
  constructor(private readonly identityVerificationService: IdentityVerificationService) {}

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get(":token")
  status(@Param("token") token: string) {
    return this.identityVerificationService.representativeStatus(token);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post(":token/start")
  start(@Param("token") token: string, @Body(new ZodValidationPipe(startIdentityVerificationSchema)) body: StartIdentityVerificationInput) {
    return this.identityVerificationService.representativeStart(token, body.manualReview === true);
  }
}

/** Webhook del fornitore (Didit): pubblico, firma verificata nel service sul body raw (main.ts). */
@Controller("identity-verification")
export class IdentityVerificationWebhookController {
  constructor(private readonly identityVerificationService: IdentityVerificationService) {}

  @SkipThrottle()
  @Post("webhook")
  @HttpCode(200)
  webhook(@Req() req: Request) {
    return this.identityVerificationService.handleWebhook(req.body as Buffer, req.headers);
  }
}

/** Verifica profili in Admin: confronto del documento e decisione sui controlli a mano. */
@UseGuards(JwtAuthGuard, AdminGuard)
@Controller("admin/professional-verifications")
export class AdminIdentityVerificationController {
  constructor(
    private readonly taxIdCheckService: TaxIdCheckService,
    private readonly identityVerificationService: IdentityVerificationService,
  ) {}

  /** Controllo a mano: dati del documento accanto a quelli scritti, avvisi e suggerimento (docs/changelog/2026-12-15-controllo-a-mano-dati-documento.md). */
  @RequireAdminScope("MODERATION")
  @Get(":id/document-check")
  documentCheck(@Param("id") id: string) {
    return this.identityVerificationService.documentCheck(id);
  }

  /** Controllo a mano: "Approva" o "Rifiuta" con il motivo per il professionista (docs/changelog/2026-12-15-controllo-a-mano-dati-documento.md). */
  @RequireAdminScope("MODERATION")
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post(":id/identity-decision")
  @HttpCode(200)
  decide(@Req() req: AuthenticatedRequest, @Param("id") id: string, @Body(new ZodValidationPipe(identityManualDecisionSchema)) body: IdentityManualDecisionInput) {
    return this.identityVerificationService.adminDecide(req.user.userId, id, body);
  }

  /** "Ricontrolla ora": rifà subito la verifica di codice fiscale e partita IVA (§254). */
  @RequireAdminScope("MODERATION")
  @Post(":id/tax-recheck")
  async recheckTaxIds(@Req() req: AuthenticatedRequest, @Param("id") id: string) {
    const checks = await this.taxIdCheckService.recheckNow(id, req.user.userId);
    return checks.map(toTaxIdCheckView);
  }
}
