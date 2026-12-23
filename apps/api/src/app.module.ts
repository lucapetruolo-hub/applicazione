import { PrivateMediaInterceptor } from "./cloudinary/private-media.interceptor";
import { Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, DiscoveryModule, Reflector } from "@nestjs/core";
import { SentryGlobalFilter, SentryModule } from "@sentry/nestjs/setup";
import { ThrottlerModule } from "@nestjs/throttler";
import { ClientIpThrottlerGuard, tooManyRequestsMessage } from "./common/client-ip";
import { SharedThrottlerStorage } from "./common/shared-throttler-storage";
import { TemporaryUploadCleanupInterceptor } from "./common/media-upload";
import { ScheduleModule } from "@nestjs/schedule";
import { CronRunsService } from "./health/cron-runs.service";
import { HealthController } from "./health/health.controller";
import { ScheduledCatchUpService } from "./health/scheduled-catch-up.service";
import { CategoriesModule } from "./categories/categories.module";
import { PhoneNumbersModule } from "./phone-numbers/phone-numbers.module";
import { PrismaModule } from "./prisma/prisma.module";
import { CloudinaryModule } from "./cloudinary/cloudinary.module";
import { GeocodingModule } from "./geocoding/geocoding.module";
import { AuthModule } from "./auth/auth.module";
import { ProfessionalsModule } from "./professionals/professionals.module";
import { GuidedRequestsModule } from "./guided-requests/guided-requests.module";
import { QuotesModule } from "./quotes/quotes.module";
import { BookingsModule } from "./bookings/bookings.module";
import { ReviewsModule } from "./reviews/reviews.module";
import { BillingModule } from "./billing/billing.module";
import { SavedProfessionalsModule } from "./saved-professionals/saved-professionals.module";
import { AdminModule } from "./admin/admin.module";
import { JobContentRetentionModule } from "./job-content-retention/job-content-retention.module";
import { SiteCountsModule } from "./site-counts/site-counts.module";
import { NotificationsModule } from "./notifications/notifications.module";
import { StatsModule } from "./stats/stats.module";
import { ExternalJobsModule } from "./external-jobs/external-jobs.module";
import { CashbookModule } from "./cashbook/cashbook.module";
import { FreeSpreadsheetModule } from "./free-spreadsheet/free-spreadsheet.module";
import { ProfessionalClientsModule } from "./professional-clients/professional-clients.module";
import { ContentReportsModule } from "./content-reports/content-reports.module";
import { ContactModule } from "./contact/contact.module";
import { AuditLogModule } from "./audit-log/audit-log.module";
import { PlatformFeeRulesModule } from "./platform-fee-rules/platform-fee-rules.module";
import { ProfessionalFiscalModule } from "./professional-fiscal/professional-fiscal.module";
import { JobPaymentsModule } from "./job-payments/job-payments.module";
import { Dac7Module } from "./dac7/dac7.module";
import { RevenueAnalyticsModule } from "./revenue-analytics/revenue-analytics.module";
import { RealtimeModule } from "./realtime/realtime.module";
import { SubscriptionsModule } from "./subscriptions/subscriptions.module";
import { ProfileInvitesModule } from "./profile-invites/profile-invites.module";
import { TestAccountsModule } from "./test-accounts/test-accounts.module";
import { TaxIdCheckModule } from "./tax-id-check/tax-id-check.module";
import { ClauseApprovalModule } from "./clause-approval/clause-approval.module";
import { IdentityVerificationModule } from "./identity-verification/identity-verification.module";
import { ProfessionalVerificationModule } from "./professional-verification/professional-verification.module";
import { ClientInvoiceRequestsModule } from "./client-invoice-requests/client-invoice-requests.module";
import { AccountingModule } from "./accounting/accounting.module";
import { AdminProposalsModule } from "./admin-proposals/admin-proposals.module";
import { AiLearningModule } from "./ai-learning/ai-learning.module";
import { GeneralRequestsAdminModule } from "./general-requests/general-requests-admin.module";
import { WhatsAppModule } from "./whatsapp/whatsapp.module";
import { ClientToDoModule } from "./client-to-do/client-to-do.module";
import { UrgencyMetricsModule } from "./urgency-metrics/urgency-metrics.module";
import { BookingRemindersModule } from "./booking-reminders/booking-reminders.module";
import { TermsNoticeModule } from "./terms-notice/terms-notice.module";
import { AgendaRemindersModule } from "./agenda-reminders/agenda-reminders.module";
import { AgendaModule } from "./agenda/agenda.module";
import { ProblemMatchModule } from "./problem-match/problem-match.module";
import { PhotoHandoffModule } from "./photo-handoff/photo-handoff.module";
import { PopularJobsModule } from "./popular-jobs/popular-jobs.module";
import { RequestBoardModule } from "./request-board/request-board.module";

@Module({
  imports: [
    // Error tracking (src/instrument.ts): inerte senza SENTRY_DSN.
    SentryModule.forRoot(),
    // Limite globale prudente (60 richieste/minuto per IP): protegge da
    // scraping/flood senza intralciare l'uso normale (una pagina di ricerca
    // può fare più chiamate ravvicinate). Endpoint pubblici ad alto rischio
    // di abuso (registrazione, login, richieste guidate,
    // recensioni) hanno un limite più stretto via @Throttle sul singolo
    // controller — CLAUDE.md §10/docs/archivio/2026-09-audit-fase0.md §6, punto rimandato alla Fase 6.
    // `RATE_LIMIT_PER_MINUTE` serve solo alle prove nel browser, che fanno
    // tutte le chiamate dallo stesso indirizzo (docs/CHANGELOG.md §311).
    // Limiti stretti nel database, condivisi tra le copie dell'API
    // (docs/changelog/2026-11-25-correzioni-test-sicurezza.md).
    ThrottlerModule.forRoot({
      throttlers: [{ name: "default", ttl: 60_000, limit: Number(process.env.RATE_LIMIT_PER_MINUTE) || 60 }],
      storage: new SharedThrottlerStorage(),
      errorMessage: (_context, detail) => tooManyRequestsMessage(detail),
    }),
    // Scadenza/espansione automatica dei Lead e delle richieste guidate
    // (CLAUDE.md §14, GuidedRequestsService.runExpiryCheck): nessuna coda
    // reale nello stack (Redis/BullMQ restano solo nella tabella §2, mai
    // effettivamente collegati — vedi nota lì) — @nestjs/schedule gira un
    // cron in-process, senza infrastruttura nuova da provisionare. Se in
    // futuro l'API girerà su più istanze andrà rivista (rischio di doppia
    // esecuzione), non un problema alla scala attuale (CLAUDE.md §7, singola
    // città).
    ScheduleModule.forRoot(),
    // Recupero all'avvio delle attività saltate (ScheduledCatchUpService).
    DiscoveryModule,
    PrismaModule,
    CloudinaryModule,
    GeocodingModule,
    CategoriesModule,
    PhoneNumbersModule,
    AuthModule,
    ProfessionalsModule,
    GuidedRequestsModule,
    QuotesModule,
    BookingsModule,
    ReviewsModule,
    BillingModule,
    SavedProfessionalsModule,
    AdminModule,
    JobContentRetentionModule,
    SiteCountsModule,
    NotificationsModule,
    StatsModule,
    ExternalJobsModule,
    CashbookModule,
    FreeSpreadsheetModule,
    ProfessionalClientsModule,
    ContentReportsModule,
    ContactModule,
    // MANOVIA — fiscale, pagamenti, DAC7 (CLAUDE.md §88).
    AuditLogModule,
    PlatformFeeRulesModule,
    ProfessionalFiscalModule,
    JobPaymentsModule,
    Dac7Module,
    // Menu "Statistiche" / Revenue Analytics (richiesta esplicita
    // dell'utente): valore lordo dei lavori completati "sia dal cliente che
    // dal professionista" — distinto dal ricavo di piattaforma già in
    // JobPaymentsModule/Dac7Module.
    RevenueAnalyticsModule,
    // Push in tempo reale (SSE) — chat + notifiche, CTO: "socket.io vs
    // websocket vs alternative" (vedi RealtimeService per il verdetto).
    RealtimeModule,
    // Promemoria automatici anti no-show (Resend) — CEO, tattico:
    // "prima di considerare l'MVP davvero completo" (CLAUDE.md §1).
    BookingRemindersModule,
    TermsNoticeModule,
    AgendaRemindersModule,
    AgendaModule,
    ProblemMatchModule,
    PhotoHandoffModule,
    PopularJobsModule,
    RequestBoardModule,
    SubscriptionsModule,
    // Profili creati al telefono da un operatore (docs/CHANGELOG.md §170).
    ProfileInvitesModule,
    TestAccountsModule,
    ProfessionalVerificationModule,
    ClientInvoiceRequestsModule,
    // Fatture, estratti e copie di cortesia (docs/CHANGELOG.md §378).
    AccountingModule,
    // Verifica fiscale (Openapi) e d'identità (Didit), docs/CHANGELOG.md §253.
    TaxIdCheckModule,
    ClauseApprovalModule,
    IdentityVerificationModule,
    GeneralRequestsAdminModule,
    AdminProposalsModule,
    AiLearningModule,
    UrgencyMetricsModule,
    WhatsAppModule,
    ClientToDoModule,
  ],
  controllers: [HealthController],
  // Reflector esplicito nei provider (non solo APP_GUARD): senza, il DI di
  // Nest falliva a runtime nel risolvere il terzo parametro del costruttore
  // di ThrottlerGuard ("Reflector at index [2]") pur essendo Reflector
  // normalmente un provider implicito del framework — la guardia falliva in
  // silenzio (nessun crash, ma nessun rate limiting applicato: verificato
  // con richieste ripetute a un endpoint pubblico, sempre 201 oltre il limite).
  // Workaround noto per questa combinazione @nestjs/throttler + build tsc.
  providers: [
    Reflector,
    { provide: APP_GUARD, useClass: ClientIpThrottlerGuard },
    // Foto e video scritti sul disco da Multer: tolti a fine richiesta (docs/changelog/2026-11-16-traffico-elevato.md).
    { provide: APP_INTERCEPTOR, useClass: TemporaryUploadCleanupInterceptor },
    // Foto private: indirizzi firmati che scadono (docs/changelog/2026-12-11-foto-private.md).
    { provide: APP_INTERCEPTOR, useClass: PrivateMediaInterceptor },
    // Invia a Sentry le eccezioni non gestite (i 4xx voluti no), poi
    // risponde come il filtro di default di Nest.
    { provide: APP_FILTER, useClass: SentryGlobalFilter },
    CronRunsService,
    ScheduledCatchUpService,
  ],
})
export class AppModule {}
