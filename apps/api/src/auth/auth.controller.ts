import { BadRequestException, Body, Controller, Delete, Get, Inject, Patch, Post, Req, UploadedFile, UseFilters, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Request } from "express";
import { Throttle } from "@nestjs/throttler";
import {
  changePasswordSchema,
  churnReasonBodySchema,
  emailPasswordSchema,
  emailStatusSchema,
  googleVerifySchema,
  normalizeAdminRoles,
  passwordResetCodeSchema,
  passwordResetConfirmSchema,
  passwordResetRequestSchema,
  registerSchema,
  updateAccountSchema,
  emailChangeUndoSchema,
  type EmailChangeUndoInput,
  updatePreferencesSchema,
  verifyEmailCodeSchema,
  verifyEmailSchema,
  agendaAttention,
  type AgendaAttention,
  type ChangePasswordInput,
  type ChurnReasonBody,
  type EmailPasswordInput,
  type EmailStatusInput,
  type GoogleVerifyInput,
  type PasswordResetCodeInput,
  type PasswordResetConfirmInput,
  type PasswordResetRequestInput,
  type RegisterInput,
  type UpdateAccountInput,
  type RequestListLayout,
  type UpdatePreferencesInput,
  type VerifyEmailCodeInput,
  type VerifyEmailInput,
} from "@professionisti/shared";
import { Prisma, type PrismaClient } from "@professionisti/database";
import { ZodValidationPipe } from "../common/zod-validation.pipe";
import { MulterExceptionFilter } from "../common/multer-exception.filter";
import { PRISMA } from "../prisma/prisma.module";
import { CloudinaryService } from "../cloudinary/cloudinary.service";
import { AuthService, emailCodeResendWait, emailCodeValidFor, emailLinkValidFor } from "./auth.service";
import { JwtAuthGuard, type AuthenticatedRequest } from "./jwt-auth.guard";
import { verifyEmailPerMinute } from "./link-rate-limit";
import { isEmailVerificationRequired } from "./verified-email.guard";
import { assertTurnstile } from "./turnstile";
import { EMAIL_STATUS_HOURLY_FREE, LOGIN_FAILURES_HOURLY_ALERT, countSiteWide, requireHumanDuringSurge, siteWideCount } from "../common/site-surge";
import { LOGIN_FAILURES_SURGE } from "./auth.service";
import { pdfResponse, renderDocumentPdf } from "../accounting/document-pdf";
import { dataExportPdfModel } from "./data-export-pdf";
import { issueGoogleNonce } from "./google-nonce";
import type { LoginDeviceInfo } from "./login-device";
import { clientIp } from "../common/client-ip";

const MAX_IMAGE_SIZE_BYTES = 8 * 1024 * 1024;

/** Codice del dispositivo mandato dal sito e browser, per l'email "Nuovo accesso" (§289). */
function loginDevice(req: Request): LoginDeviceInfo {
  return { id: req.get("x-device-id") ?? undefined, userAgent: req.get("user-agent") ?? undefined };
}

@Controller("auth")
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly cloudinaryService: CloudinaryService,
    @Inject(PRISMA) private readonly prisma: PrismaClient,
  ) {}

  // Limiti più stretti del default globale (60/min): creazione account e
  // login sono i bersagli classici di bot/credential-stuffing — un IP che
  // prova decine di combinazioni al minuto non è un utente reale.
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post("register")
  async register(@Body(new ZodValidationPipe(registerSchema)) body: RegisterInput, @Req() req: Request) {
    await assertTurnstile(body.turnstileToken, clientIp(req));
    // `acceptedLegalTerms`/`declaredAdult` sono già garantite `=== true` da
    // `registerSchema` stesso (Zod `.refine`) prima di arrivare qui —
    // `register()` registra sempre il consenso, nessun controllo aggiuntivo.
    return this.authService.register(body.email, body.password, body.name, body.role, body.categorySlugs, body.entityType, loginDevice(req), body.signupSource, body.inviteCode, body.fromBoard);
  }

  // Rivela se un'email è registrata (docs/CHANGELOG.md §176): limite stretto
  // per rendere lenta la raccolta di email da parte di un bot.
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post("email-status")
  // Oltre un tetto orario di tutto il sito serve anche Turnstile (docs/changelog/2026-12-11-attacchi-altri-siti.md):
  // chi usa migliaia di indirizzi resta sotto il limite per indirizzo.
  async emailStatus(@Body(new ZodValidationPipe(emailStatusSchema)) body: EmailStatusInput, @Req() req: Request) {
    const surge = (await countSiteWide("email-status")) > EMAIL_STATUS_HOURLY_FREE;
    await requireHumanDuringSurge(surge, body.turnstileToken, clientIp(req));
    return { status: await this.authService.emailStatus(body.email) };
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post("login")
  async login(@Body(new ZodValidationPipe(emailPasswordSchema)) body: EmailPasswordInput, @Req() req: Request) {
    // Troppi accessi sbagliati in un'ora su tutto il sito: credenziali rubate provate in massa
    // (docs/changelog/2026-12-11-attacchi-altri-siti.md). Finché dura, l'accesso chiede Turnstile.
    const surge = (await siteWideCount(LOGIN_FAILURES_SURGE)) > LOGIN_FAILURES_HOURLY_ALERT;
    await requireHumanDuringSurge(surge, body.turnstileToken, clientIp(req));
    return this.authService.login(body.email, body.password, loginDevice(req));
  }

  // `nonce` per la pagina di accesso di Google, controllato poi in
  // `verifyGoogleToken` (google-nonce.ts): firmato, 30 minuti, una volta sola.
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post("google/nonce")
  googleNonce() {
    return { nonce: issueGoogleNonce() };
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post("google/verify")
  async verifyGoogle(@Body(new ZodValidationPipe(googleVerifySchema)) body: GoogleVerifyInput, @Req() req: Request) {
    return this.authService.verifyGoogleToken(body.idToken, body.role, body.createIfMissing, {
      acceptedLegalTerms: body.acceptedLegalTerms === true,
      declaredAdult: body.declaredAdult === true,
    }, body.categorySlugs, body.entityType, loginDevice(req), body.signupSource, body.inviteCode, body.fromBoard);
  }

  // Recupero password (docs/CHANGELOG.md §185): stessa risposta che
  // l'account esista o no; limite stretto contro chi riempie di email una
  // casella altrui.
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @Post("password-reset/request")
  async requestPasswordReset(@Body(new ZodValidationPipe(passwordResetRequestSchema)) body: PasswordResetRequestInput, @Req() req: Request) {
    await assertTurnstile(body.turnstileToken, clientIp(req));
    await this.authService.requestPasswordReset(body.email);
    return { success: true };
  }

  // Codice di 6 cifre al posto del link (§245): limite stretto, oltre ai 5
  // tentativi per codice.
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post("password-reset/code")
  async exchangePasswordResetCode(@Body(new ZodValidationPipe(passwordResetCodeSchema)) body: PasswordResetCodeInput) {
    return this.authService.exchangePasswordResetCode(body.email, body.code);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post("password-reset/confirm")
  async confirmPasswordReset(@Body(new ZodValidationPipe(passwordResetConfirmSchema)) body: PasswordResetConfirmInput) {
    return this.authService.confirmPasswordReset(body.token, body.password);
  }

  // Conferma email (docs/CHANGELOG.md §178): pubblica, il codice nel link
  // basta a identificare l'account.
  @Throttle({ default: { limit: verifyEmailPerMinute(), ttl: 60_000 } })
  @Post("verify-email")
  async verifyEmail(@Body(new ZodValidationPipe(verifyEmailSchema)) body: VerifyEmailInput) {
    return this.authService.verifyEmail(body.token);
  }

  // Codice di 6 cifre (docs/CHANGELOG.md §243): solo da account già
  // entrato; i 5 tentativi per codice sono contati in AuthService.
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseGuards(JwtAuthGuard)
  @Post("verify-email/code")
  async verifyEmailCode(@Req() req: AuthenticatedRequest, @Body(new ZodValidationPipe(verifyEmailCodeSchema)) body: VerifyEmailCodeInput) {
    return this.authService.verifyEmailCode(req.user.userId, body.code);
  }

  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @UseGuards(JwtAuthGuard)
  @Post("verify-email/resend")
  async resendVerificationEmail(@Req() req: AuthenticatedRequest) {
    return this.authService.resendVerificationEmail(req.user.userId);
  }

  @UseGuards(JwtAuthGuard)
  @Get("me")
  async me(@Req() req: AuthenticatedRequest) {
    const user = await this.prisma.user.findUnique({ where: { id: req.user.userId } });
    // Bug reale segnalato dall'utente: un JWT emesso prima della
    // cancellazione dell'account resta valido fino a scadenza naturale
    // (CLAUDE.md §16, `JwtAuthGuard` resta stateless apposta) — senza
    // questo controllo, `/auth/me` restituiva comunque la riga
    // anonimizzata (email sintetica "deleted-...@deleted.invalid"),
    // mostrata in header come se l'utente fosse ancora loggato. Trattato
    // come account inesistente: il frontend (`AuthContext.loadUser`) già
    // interpreta `null` come "non più autenticato".
    if (!user || user.deletedAt !== null) return null;
    return this.withBusinessName(user);
  }

  @UseGuards(JwtAuthGuard)
  @Patch("me")
  async updateMe(@Req() req: AuthenticatedRequest, @Body(new ZodValidationPipe(updateAccountSchema)) body: UpdateAccountInput) {
    const user = await this.authService.updateAccount(req.user.userId, body, { issuedAt: req.user.issuedAt });
    return this.withBusinessName(user);
  }

  /** "Blocca l'account" dall'avviso di cambio email (docs/changelog/2026-12-11-attacchi-altri-siti.md): senza accesso, link firmato. */
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post("email-change/undo")
  async undoEmailChange(@Body(new ZodValidationPipe(emailChangeUndoSchema)) body: EmailChangeUndoInput) {
    return this.authService.undoEmailChange(body.token);
  }

  /** Preferenze dell'interfaccia (menu laterale ridotto, docs/CHANGELOG.md §334). */
  @UseGuards(JwtAuthGuard)
  @Patch("me/preferences")
  async updatePreferences(@Req() req: AuthenticatedRequest, @Body(new ZodValidationPipe(updatePreferencesSchema)) body: UpdatePreferencesInput) {
    // Si cambia solo ciò che arriva: menu laterale e colonne dell'Elenco si salvano ognuno per conto suo
    // (docs/changelog/2026-12-01-colonne-sul-conto.md).
    const data: Prisma.UserUpdateInput = {};
    if (body.sidebarCollapsed !== undefined) data.sidebarCollapsed = body.sidebarCollapsed;
    if (body.requestListLayout !== undefined) data.requestListLayout = body.requestListLayout ?? Prisma.DbNull;
    const user = await this.prisma.user.update({ where: { id: req.user.userId }, data, select: { sidebarCollapsed: true, requestListLayout: true } });
    return { sidebarCollapsed: user.sidebarCollapsed, requestListLayout: (user.requestListLayout as RequestListLayout | null) ?? null };
  }

  /**
   * Nome attività al posto del nome personale nell'header (AccountMenu),
   * richiesta esplicita dell'utente: un professionista è identificato dalla
   * propria attività, non dal nome dell'intestatario dell'account. `User`
   * non ha un campo `businessName` (vive su `ProfessionalProfile`, entità
   * separata) — recuperato qui con una query dedicata solo per i
   * professionisti, invece di duplicare il campo su `User`.
   */
  private async withBusinessName(user: {
    id: string;
    phone: string | null;
    email: string | null;
    name: string | null;
    surname: string | null;
    role: "CLIENT" | "PROFESSIONAL" | "ADMIN";
    adminRoles?: ("SUPER" | "MODERATOR" | "FINANCE")[];
    passwordHash: string | null;
    imageUrl: string | null;
    street: string | null;
    houseNumber: string | null;
    addressExtra: string | null;
    postalCode: string | null;
    city: string | null;
    province: string | null;
    emailVerifiedAt: Date | null;
    emailCodeSentAt: Date | null;
    emailCodeHash: string | null;
    emailCodeExpiresAt: Date | null;
    emailCodeAttempts: number;
    emailTokenExpiresAt: Date | null;
    signupCategorySlugs: string[];
    signupEntityType: "PRIVATE_INDIVIDUAL" | "SOLE_PROPRIETOR" | "BUSINESS" | null;
    sidebarCollapsed?: boolean | null;
    requestListLayout?: Prisma.JsonValue | null;
    testAccountAt?: Date | null;
  }) {
    const { id, phone, email, name, surname, role, passwordHash, imageUrl, street, houseNumber, addressExtra, postalCode, city, province } = user;
    // Bug reale corretto (richiesta esplicita dell'utente: "quando faccio
    // admin una email scompare il campo agenda dal suo menu"): promuovere un
    // professionista ad ADMIN (AdminService.promoteToAdmin) sovrascrive
    // `role` a "ADMIN" — il `ProfessionalProfile` collegato resta intatto sul
    // DB (la promozione non lo tocca), ma ogni punto che leggeva
    // `role === "PROFESSIONAL"` per decidere se mostrare la dashboard/agenda/
    // profilo pubblico smetteva di trovarlo, come se il professionista avesse
    // perso il proprio profilo. La query va quindi tentata per qualunque
    // ruolo diverso da CLIENT (un CLIENT non ha mai un ProfessionalProfile
    // per costruzione), non solo per PROFESSIONAL.
    const professionalProfile =
      role !== "CLIENT"
        ? await this.prisma.professionalProfile.findUnique({ where: { userId: id }, select: { id: true, businessName: true, imageUrl: true } })
        : null;
    // Agenda vuota o senza disponibilità nei prossimi giorni: avviso in
    // "Oggi" e pallino su "Agenda" nel menu (docs/CHANGELOG.md §273-§274).
    let agenda: AgendaAttention | null = null;
    if (professionalProfile) {
      const startOfToday = new Date();
      startOfToday.setUTCHours(0, 0, 0, 0);
      const slots = await this.prisma.availabilitySlot.findMany({
        where: { professionalProfileId: professionalProfile.id, OR: [{ date: null }, { date: { gte: startOfToday } }] },
        select: { date: true },
      });
      agenda = agendaAttention(slots);
    }
    return {
      id,
      phone,
      email,
      name,
      surname,
      role,
      // Vero per un account PROFESSIONAL "normale" (anche senza ancora un
      // profilo creato — un professionista appena registrato deve poter
      // raggiungere /dashboard/profilo per crearne uno, esattamente come
      // prima), oppure per un ADMIN che ne aveva già uno al momento della
      // promozione. Non basta "il profilo esiste": un ADMIN promosso da un
      // CLIENT (mai stato professionista) deve restare fuori, altrimenti
      // baserebbe l'accesso alla dashboard su un side-effect della query
      // invece che sul suo status reale.
      isProfessional: role === "PROFESSIONAL" || (role === "ADMIN" && professionalProfile !== null),
      // Area di competenza admin (docs/CHANGELOG.md §145): decide le voci del
      // menu admin. `null` su un ADMIN vale come SUPER.
      adminRoles: role === "ADMIN" ? normalizeAdminRoles(user.adminRoles) : [],
      // Account di prova (docs/CHANGELOG.md §395): il sito smette da solo di contare questo browser.
      testAccount: Boolean(user.testAccountAt),
      hasPassword: Boolean(passwordHash),
      imageUrl,
      businessName: professionalProfile?.businessName ?? null,
      // Per riconoscere il proprio profilo pubblico (niente barra "Richiedi un preventivo", docs/CHANGELOG.md §400).
      professionalProfileId: professionalProfile?.id ?? null,
      // Immagine profilo pubblica del professionista, richiesta esplicita
      // dell'utente: mostrata al posto delle iniziali nell'icona
      // dell'header (AccountMenu) quando disponibile — `User.imageUrl`
      // resta sempre null per un professionista (upload disabilitato in
      // /account per quel ruolo, vedi nota altrove in CLAUDE.md).
      businessImageUrl: professionalProfile?.imageUrl ?? null,
      agendaAttention: agenda,
      street,
      houseNumber,
      addressExtra,
      postalCode,
      city,
      province,
      // Conferma email (docs/CHANGELOG.md §178): il sito mostra l'avviso solo
      // quando la conferma è davvero richiesta (solo professionisti); al
      // cliente è facoltativa, proposta da un riquadro in /account.
      emailVerified: user.emailVerifiedAt !== null,
      emailVerificationRequired: isEmailVerificationRequired(),
      // Secondi prima di poter chiedere un nuovo codice (docs/CHANGELOG.md §243).
      emailCodeResendInSeconds: user.emailVerifiedAt ? 0 : emailCodeResendWait(user.emailCodeSentAt),
      // Secondi di validità del codice in corso, 0 se scaduto o mai mandato.
      emailCodeValidForSeconds: user.emailVerifiedAt ? 0 : emailCodeValidFor(user),
      // Secondi di validità del pulsante dell'email, 0 se scaduto o mai mandato
      // (docs/changelog/2026-10-28-verifica-email-con-link.md).
      emailLinkValidForSeconds: user.emailVerifiedAt ? 0 : emailLinkValidFor(user.emailTokenExpiresAt),
      // Categorie scelte in registrazione (docs/CHANGELOG.md §217): solo per
      // precompilare il primo profilo in /dashboard/profilo.
      signupCategorySlugs: user.signupCategorySlugs,
      // Privato, P.IVA o azienda scelto in registrazione (§243): precompila /dashboard/fiscale.
      signupEntityType: user.signupEntityType,
      sidebarCollapsed: user.sidebarCollapsed ?? null,
      requestListLayout: (user.requestListLayout as RequestListLayout | null | undefined) ?? null,
    };
  }

  /**
   * Immagine profilo per l'account cliente (richiesta esplicita
   * dell'utente: prima solo ProfessionalProfile.imageUrl esisteva) — stesso
   * pattern di ProfessionalsController.uploadMyImage, stessa cartella
   * Cloudinary condivisa ("professionisti"): non è un dato specifico del
   * profilo professionale, è la stessa "immagine profilo" per qualunque
   * ruolo, non serve separarla per cartella.
   */
  @UseGuards(JwtAuthGuard)
  @UseFilters(MulterExceptionFilter)
  @Post("me/image")
  @UseInterceptors(
    FileInterceptor("image", {
      limits: { fileSize: MAX_IMAGE_SIZE_BYTES },
      fileFilter: (_req, file, callback) => {
        if (!file.mimetype.startsWith("image/")) {
          callback(new BadRequestException("Il file caricato deve essere un'immagine."), false);
          return;
        }
        callback(null, true);
      },
    }),
  )
  async uploadMyImage(@Req() req: AuthenticatedRequest, @UploadedFile() file?: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException("Nessuna immagine caricata.");
    }
    const imageUrl = await this.cloudinaryService.uploadImage(file, "professionisti", req.user.userId);
    await this.prisma.user.update({ where: { id: req.user.userId }, data: { imageUrl } });
    return { imageUrl };
  }

  @UseGuards(JwtAuthGuard)
  @Post("change-password")
  async changePassword(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe(changePasswordSchema)) body: ChangePasswordInput,
  ) {
    // Token nuovo per questo dispositivo: quelli vecchi non valgono più (§292).
    const { token } = await this.authService.changePassword(req.user.userId, body.currentPassword, body.newPassword);
    return { success: true, token };
  }

  // "Esci" che chiude davvero questo accesso sul server (controllo dell'08/11).
  @UseGuards(JwtAuthGuard)
  @Post("logout")
  async logout(@Req() req: AuthenticatedRequest) {
    await this.authService.logout(req.user.userId, req.user.session);
    return { success: true };
  }

  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post("logout-others")
  logoutOtherDevices(@Req() req: AuthenticatedRequest) {
    return this.authService.logoutOtherDevices(req.user.userId);
  }

  /** Cosa resta aperto e cosa si annulla prima di chiudere l'account (collaudo B-01, P-06). */
  @UseGuards(JwtAuthGuard)
  @Get("me/closure-check")
  accountClosureCheck(@Req() req: AuthenticatedRequest) {
    return this.authService.accountClosureCheck(req.user.userId);
  }

  @UseGuards(JwtAuthGuard)
  @Delete("me")
  async deleteMe(@Req() req: AuthenticatedRequest, @Body(new ZodValidationPipe(churnReasonBodySchema)) body: ChurnReasonBody) {
    await this.authService.deleteAccount(req.user.userId, body.reason);
    return { success: true };
  }

  /**
   * Esportazione dati personali (richiesta esplicita dell'utente, "Verbale
   * di Conformità" — diritto alla portabilità, art. 20 GDPR).
   */
  @UseGuards(JwtAuthGuard)
  @Get("me/export")
  async exportMe(@Req() req: AuthenticatedRequest) {
    return this.authService.exportMyData(req.user.userId);
  }

  /** Gli stessi dati in un PDF leggibile (GDPR art. 15 c. 3, controllo pre-lancio 08/11, E4-09). */
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @UseGuards(JwtAuthGuard)
  @Get("me/export/pdf")
  async exportMePdf(@Req() req: AuthenticatedRequest) {
    const data = await this.authService.exportMyData(req.user.userId);
    const day = new Date().toISOString().slice(0, 10);
    return pdfResponse(await renderDocumentPdf(dataExportPdfModel(data as Record<string, unknown>)), `i-miei-dati-${day}.pdf`);
  }
}
