import type {
  AdminMonthlyAccounts,
  MonthlyCostLine,
  ProfessionalEntityTypeValue,
  AdminInvitePartner,
  InvitePartnerCreateInput,
  CreateFeeRuleInput,
  DecideRefundInput,
  AdminSuspiciousUsers,
  AdminModerateInput,
  ResolveDisputeInput,
  ResolveContentReportInput,
  SetDac7RuleInput,
  PlatformDac7SettingsInput,
  SetFiscalVerificationInput,
  AdminBankDispute,
  AdminBankDisputeArchiveRow,
  BankDisputeEvidenceInput,
  AdminUnpaidBalance,
  ResolveJobIssueInput,
  ReviewJobIssueSanctionInput,
  ResolveJobIssueAppealInput,
  OperatorProfileInviteInput,
  PendingProfileInvite,
  AdminSubscriptionWithdrawal,
  AdminSubscriptionOffer,
  AdminProfessionalWithoutCard,
  AdminSignupFunnel,
  AdminProfessionalStats,
  AdminRegisteredCounts,
  AdminSiteStats,
  SiteNoteInput,
  SiteHealth,
  CaseAdviceOverview,
  AiLearningOverview,
  AiCostOverview,
  AiBankArea,
  CaseAdvice,
  CaseAdviceKind,
  SiteDeadline,
  SiteDeadlineInput,
  SiteAdviceDoneInput,
  ProfessionalVerificationFilter,
  ProfessionalVerificationRow,
  IdentityDocumentCheck,
  IdentityManualDecisionInput,
  TaxIdCheckView,
  UrgencyMetrics,
  WhatsAppAdminSummary,
  GeneralRequestsAdminOverview,
  GeneralRequestThresholds,
  CloseGeneralRequestsInput,
  ProfileInviteLink,
  ProblemExample,
  PopularJobsAdminView,
  PopularJobInput,
  MovePopularJobInput,
  ProblemMatchAdminOverview,
  ProblemWordAdmin,
  TeachProblemWordInput,
  ServiceNamesAdminOverview,
  StandardServiceAdmin,
  MergeServiceNameInput,
  ProblemTakeoverAdmin,
  WaitingRequestsAdmin,
  AccountantSettingsInput,
  PlatformInvoiceAdminRow,
  PlatformInvoiceSettingsInput,
  FiscalSendRow,
  PlatformInvoiceSettingsView,
  PlatformInvoiceView,
  FeeReconciliation,
  SdiSandboxTestResult,
  AdminCourtesyDocumentRow,
  AdminProposalAction,
  AdminProposalDecision,
  AdminProposalList,
  AdminProposalRestore,
  AdminRejectedProposal,
  AdminQueue,
  AccountMeasure,
  ModerationGroundCode,
} from "@professionisti/shared";
import { createTransport, fetchOrNetworkError, type ApiClientConfig } from "./client";
import type {
  AdminAuditLogPage,
  AdminClientDeletedRequest,
  AdminCompletedJob,
  AdminContactMessage,
  AdminContentReport,
  AdminConversation,
  AdminConversationDetail,
  AdminDispute,
  AdminFinanceSummary,
  AdminFiscalView,
  AdminHiddenLead,
  AdminJobIssue,
  AdminNotificationOptOutGroup,
  AdminOverview,
  AdminRefund,
  AdminReportTarget,
  AdminRoleName,
  AdminSearchResult,
  AdminTrafficSources,
  AdminTrends,
  AdminTwoFactorSetup,
  AdminTwoFactorStatus,
  AdminUserDetail,
  AdminUsersPage,
  AdminUsersQuery,
  Dac7Record,
  Dac7ReportingPeriod,
  JobPayment,
  ModerationActionValue,
  PlatformDac7Settings,
  PlatformFeeRule,
  ProfessionalFiscalProfile,
  RevenueAnalyticsSummary,
} from "./client";

function adminUsersParams(query: AdminUsersQuery): URLSearchParams {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.role) params.set("role", query.role);
  if (query.status) params.set("status", query.status);
  if (query.category) params.set("category", query.category);
  if (query.city) params.set("city", query.city);
  if (query.page && query.page > 1) params.set("page", String(query.page));
  return params;
}

/**
 * Chiamate dell'Admin, in un file suo: le pagine di tutti non le scaricano
 * (docs/changelog/2026-12-10-client-api-diviso.md). Stesso collegamento del
 * client principale (`createTransport`).
 */
export function createAdminApiClient(config: ApiClientConfig) {
  const { baseUrl, request, downloadFile } = createTransport(config);
  return {
    adminPopularJobs: (token: string) =>
      request<PopularJobsAdminView>("/admin/popular-jobs", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),
    adminAddPopularJob: (token: string, input: PopularJobInput) =>
      request<PopularJobsAdminView>("/admin/popular-jobs", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(input) }),
    adminRemovePopularJob: (token: string, service: string) =>
      request<PopularJobsAdminView>("/admin/popular-jobs/remove", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ service }) }),
    adminMovePopularJob: (token: string, input: MovePopularJobInput) =>
      request<PopularJobsAdminView>("/admin/popular-jobs/move", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(input) }),

    // --- Admin → Finanza: le nostre fatture ---
    adminFiscalSends: (token: string) =>
      request<FiscalSendRow[]>("/admin/invoices/sends", { headers: { Authorization: `Bearer ${token}` } }),

    adminInvoiceSettings: (token: string) =>
      request<PlatformInvoiceSettingsView>("/admin/invoices/settings", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    adminUpdateInvoiceSettings: (token: string, input: PlatformInvoiceSettingsInput) =>
      request<PlatformInvoiceSettingsView>("/admin/invoices/settings", { method: "PUT", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(input) }),

    adminUpdateCompanyAccountant: (token: string, input: AccountantSettingsInput) =>
      request<PlatformInvoiceSettingsView["accountant"]>("/admin/invoices/accountant", { method: "PUT", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(input) }),

    adminSendCompanyAccountantZip: (token: string, month: string) =>
      request<{ result: "off" | "already" | "empty" | "too-big" | "failed" | "sent"; accountant: PlatformInvoiceSettingsView["accountant"] }>(
        `/admin/invoices/accountant/send/${encodeURIComponent(month)}`,
        { method: "POST", headers: { Authorization: `Bearer ${token}` } },
      ),

    adminInvoices: (token: string, month?: string) =>
      request<PlatformInvoiceAdminRow[]>(`/admin/invoices${month ? `?month=${encodeURIComponent(month)}` : ""}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    adminInvoice: (token: string, id: string) =>
      request<PlatformInvoiceView>(`/admin/invoices/${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    /** Fatture del mese (XML e PDF) in un file zip per il commercialista (docs/changelog/2026-11-24-fatture-del-mese-zip.md). */
    adminInvoicesMonthZip: (token: string, month: string) => downloadFile(`/admin/invoices/month/${encodeURIComponent(month)}/zip`, token),
    adminInvoiceXml: (token: string, id: string) =>
      request<{ fileName: string; xml: string }>(`/admin/invoices/${encodeURIComponent(id)}/xml`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    adminRunInvoiceMonth: (token: string, month: string) =>
      request<{ issued: number; notified: number; statements: number; late: boolean; abroad: number }>(`/admin/invoices/run/${encodeURIComponent(month)}`, { method: "POST", headers: { Authorization: `Bearer ${token}` } }),

    adminFeeReconciliation: (token: string, month: string) =>
      request<FeeReconciliation>(`/admin/invoices/reconciliation/${encodeURIComponent(month)}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    /** Prova d'invio allo SdI nella prova di Openapi (docs/CHANGELOG.md §379). */
    adminSdiSandboxTest: (token: string) =>
      request<SdiSandboxTestResult>("/admin/invoices/sdi-test", { method: "POST", headers: { Authorization: `Bearer ${token}` } }),

    adminResendInvoice: (token: string, id: string) =>
      request<PlatformInvoiceAdminRow>(`/admin/invoices/${encodeURIComponent(id)}/resend`, { method: "POST", headers: { Authorization: `Bearer ${token}` } }),

    /** Admin → Documenti ai clienti (docs/CHANGELOG.md §380). */
    adminCourtesyDocuments: (token: string, filter: { q?: string; year?: number; bookingId?: string } = {}) => {
      const params = new URLSearchParams();
      if (filter.q?.trim()) params.set("q", filter.q.trim());
      if (filter.year) params.set("year", String(filter.year));
      if (filter.bookingId) params.set("bookingId", filter.bookingId);
      const query = params.toString();
      return request<AdminCourtesyDocumentRow[]>(`/admin/courtesy-documents${query ? `?${query}` : ""}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    },

    adminCourtesyDocumentPdf: (token: string, bookingId: string) => downloadFile(`/admin/courtesy-documents/${encodeURIComponent(bookingId)}/pdf`, token),

    adminListUsers: (token: string, query: AdminUsersQuery = {}) => {
      const qs = adminUsersParams(query).toString();
      return request<AdminUsersPage>(`/admin/users${qs ? `?${qs}` : ""}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    },

    adminOverview: (token: string) => request<AdminOverview>("/admin/overview", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),
    // Coda "Da fare" (docs/changelog/2026-10-30-admin-riordino.md).
    adminQueue: (token: string) => request<AdminQueue>("/admin/queue", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),
    // Proposte da approvare in cima a Da fare (docs/changelog/2026-11-03-automazioni-admin.md).
    adminProposals: (token: string) => request<AdminProposalList>("/admin/proposals", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),
    adminRejectedProposals: (token: string) =>
      request<AdminRejectedProposal[]>("/admin/proposals/rejected", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),
    adminRestoreProposal: (token: string, id: string) =>
      request<AdminProposalRestore>(`/admin/proposals/${encodeURIComponent(id)}/restore`, { method: "POST", headers: { Authorization: `Bearer ${token}` } }),
    adminDecideProposal: (token: string, id: string, action: AdminProposalAction) =>
      request<AdminProposalDecision>(`/admin/proposals/${encodeURIComponent(id)}/decision`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action }),
      }),
    adminClaimCase: (token: string, caseKey: string, claim: boolean) =>
      request<void>(`/admin/queue/${claim ? "claim" : "release"}`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ caseKey }) }),

    adminTrends: (token: string) => request<AdminTrends>("/admin/trends", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    adminTrafficSources: (token: string) =>
      request<AdminTrafficSources>("/admin/traffic-sources", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    adminNotificationOptOuts: (token: string) =>
      request<AdminNotificationOptOutGroup[]>("/admin/notification-opt-outs", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    adminSearch: (token: string, q: string) =>
      request<AdminSearchResult>(`/admin/search?q=${encodeURIComponent(q)}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    adminGetUser: (token: string, id: string) => request<AdminUserDetail>(`/admin/users/${id}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    /** Sospensione subito o chiusura con 30 giorni di preavviso, con fatti e regola violata (controllo pre-lancio 08/11, E4-03). */
    adminSuspendUser: (token: string, id: string, input: { measure: AccountMeasure; ground: ModerationGroundCode; note: string }) =>
      request<{ id: string }>(`/admin/users/${id}/suspend`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(input) }),

    /** "Nascondi la recensione" / "Togli dalla ricerca" dalla scheda (docs/changelog/2026-10-30-admin-persone.md). */
    adminModerateFromUser: (token: string, id: string, input: AdminModerateInput) =>
      request<{ id: string }>(`/admin/users/${id}/moderate`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(input) }),

    /** Pubblica una recensione in controllo (collaudo P-01). */
    adminPublishHeldReview: (token: string, reviewId: string) =>
      request<{ id: string }>(`/admin/reviews/${reviewId}/publish`, { method: "POST", headers: { Authorization: `Bearer ${token}` } }),

    adminSuspiciousUsers: (token: string) =>
      request<AdminSuspiciousUsers>("/admin/suspicious-users", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    /** "Controlla ora": rifà il controllo degli account sospetti e restituisce l'elenco aggiornato. */
    adminCheckSuspiciousUsers: (token: string) =>
      request<AdminSuspiciousUsers>("/admin/suspicious-users/check", { method: "POST", headers: { Authorization: `Bearer ${token}` } }),

    adminDismissSuspiciousUser: (token: string, id: string, note: string) =>
      request<void>(`/admin/suspicious-users/${encodeURIComponent(id)}/dismiss`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ note }) }),

    adminUndismissSuspiciousUser: (token: string, id: string) =>
      request<void>(`/admin/suspicious-users/${encodeURIComponent(id)}/dismiss`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }),

    adminReactivateUser: (token: string, id: string, note: string) =>
      request<{ id: string }>(`/admin/users/${id}/reactivate`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ note }) }),

    /** Ruoli admin combinabili (docs/CHANGELOG.md §146); lista vuota = non più admin. */
    adminSetAdminRoles: (token: string, id: string, adminRoles: AdminRoleName[], reason: string) =>
      request<{ id: string }>(`/admin/users/${id}/admin-role`, { method: "PATCH", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ adminRoles, reason }) }),

    adminAuditLog: (token: string, page = 1, entityType?: string) =>
      request<AdminAuditLogPage>(`/admin/audit-log?page=${page}${entityType ? `&entityType=${encodeURIComponent(entityType)}` : ""}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }),

    adminReportTarget: (token: string, id: string) =>
      request<AdminReportTarget>(`/admin/reports/${id}/target`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    /** Scarica un CSV admin (utenti con filtri) come testo. */
    adminDownloadCsv: async (token: string, _kind: "users", query: Omit<AdminUsersQuery, "page"> = {}) => {
      const params = adminUsersParams(query);
      const path = "/admin/users/export.csv";
      const response = await fetchOrNetworkError(`${baseUrl}${path}${params.toString() ? `?${params}` : ""}`, { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) throw new Error(`Esportazione non riuscita (${response.status}).`);
      return response.text();
    },

    /** Iscritti in cima all'Admin (docs/changelog/2026-12-10-contatore-iscritti.md). */
    adminRegisteredCounts: (token: string) => request<AdminRegisteredCounts>("/admin/registered-counts", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    /** Professionisti in numeri, con i filtri per categoria e città (docs/CHANGELOG.md §368). */
    adminProfessionalStats: (token: string, filters: { category?: string; city?: string } = {}) => {
      const qs = adminUsersParams(filters).toString();
      return request<AdminProfessionalStats>(`/admin/professionals/stats${qs ? `?${qs}` : ""}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    },

    /** Andamento del sito e consigli della settimana (docs/CHANGELOG.md §372). */
    adminSiteStats: (token: string) => request<AdminSiteStats>("/admin/site-stats", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    /** Link d'invito dei partner (docs/changelog/2026-11-09-passaparola.md). */
    adminInvitePartners: (token: string) => request<AdminInvitePartner[]>("/admin/invite-partners", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    adminCreateInvitePartner: (token: string, input: InvitePartnerCreateInput) =>
      request<AdminInvitePartner>("/admin/invite-partners", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(input) }),

    /** Scheda in PDF da stampare o mandare al partner, con il suo link e il QR. */
    adminInvitePartnerSheetPdf: (token: string, id: string) => downloadFile(`/admin/invite-partners/${encodeURIComponent(id)}/sheet.pdf`, token),

    adminArchiveInvitePartner: (token: string, id: string) =>
      request<void>(`/admin/invite-partners/${encodeURIComponent(id)}/archive`, { method: "POST", headers: { Authorization: `Bearer ${token}` } }),

    adminAddSiteNote: (token: string, input: SiteNoteInput) =>
      request<{ id: string }>("/admin/site-notes", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(input) }),

    /** "Fatto" su un consiglio della settimana: non torna per 14 giorni (solo super admin). */
    adminMarkSiteAdviceDone: (token: string, input: SiteAdviceDoneInput) =>
      request<void>("/admin/site-advice/done", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(input) }),

    adminUndoSiteAdviceDone: (token: string, key: string) =>
      request<void>("/admin/site-advice/undo", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ key }) }),

    /** "Rimetti quelle di partenza" per le tre domande in Contatti (docs/changelog/2026-11-16-domande-frequenti.md). */
    adminResetContactFaq: (token: string) =>
      request<void>("/admin/proposals/contact-faq/reset", { method: "POST", headers: { Authorization: `Bearer ${token}` } }),

    /** Scadenze del sito e controllo della notte (docs/changelog/2026-11-13-admin-scadenze-controlli.md), solo super admin. */
    adminCaseAdvice: (token: string) =>
      request<CaseAdviceOverview>("/admin/case-advice", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),
    /** Il sito impara: banco di prova, regole approvate, misura mese per mese (docs/changelog/2026-11-27-il-sito-impara.md). */
    /** Quanto costa l'IA questo mese e tetto, solo super admin (docs/changelog/2026-11-30-costi-ia-admin.md). */
    adminAiCost: (token: string) => request<AiCostOverview>("/admin/ai-cost", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),
    adminAiLearning: (token: string) =>
      request<AiLearningOverview>("/admin/ai-learning", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),
    adminRemoveAiBankCase: (token: string, id: string) =>
      request<void>(`/admin/ai-learning/cases/${encodeURIComponent(id)}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }),
    adminRemoveAiRule: (token: string, id: string) =>
      request<void>(`/admin/ai-learning/rules/${encodeURIComponent(id)}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }),
    adminRunAiBank: (token: string) =>
      request<{ area: AiBankArea; total: number; correct: number }[]>("/admin/ai-learning/run", { method: "POST", headers: { Authorization: `Bearer ${token}` } }),
    adminApproveCaseAdvice: (token: string, kind: CaseAdviceKind, caseId: string) =>
      request<unknown>(`/admin/case-advice/${kind}/${encodeURIComponent(caseId)}/approve`, { method: "POST", headers: { Authorization: `Bearer ${token}` } }),
    adminAskCaseAdvice: (token: string, kind: CaseAdviceKind, caseId: string, opts: { ai?: boolean } = {}) =>
      request<{ ok: true; advice: CaseAdvice } | { ok: false; error: string }>(`/admin/case-advice/${kind}/${encodeURIComponent(caseId)}/ask${opts.ai ? "?ia=1" : ""}`, { method: "POST", headers: { Authorization: `Bearer ${token}` } }),
    adminSiteHealth: (token: string) =>
      request<SiteHealth>("/admin/site-health", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),
    adminSiteHealthCheckNow: (token: string) =>
      request<SiteHealth>("/admin/site-health/check-now", { method: "POST", headers: { Authorization: `Bearer ${token}` } }),
    adminAddSiteDeadline: (token: string, input: SiteDeadlineInput) =>
      request<SiteDeadline>("/admin/site-deadlines", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(input) }),
    adminSiteDeadlineDone: (token: string, id: string) =>
      request<void>(`/admin/site-deadlines/${id}/done`, { method: "POST", headers: { Authorization: `Bearer ${token}` } }),
    adminDeleteSiteDeadline: (token: string, id: string) =>
      request<void>(`/admin/site-deadlines/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }),

    adminDeleteSiteNote: (token: string, id: string) =>
      request<void>(`/admin/site-notes/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }),

    /** Elimina per sempre un account di prova e tutto quello che ha creato (solo super admin). */
    /** "Account di prova" acceso o spento (docs/CHANGELOG.md §395), solo super admin. */
    adminSetTestAccount: (token: string, id: string, testAccount: boolean) =>
      request<{ id: string; testAccountAt: string | null }>(`/admin/users/${id}/test-account`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ testAccount }),
      }),

    adminDeleteTestAccount: (token: string, id: string) =>
      request<{ id: string; deleted: true }>(`/admin/users/${id}/test-account`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }),

    /** "Fai passare il tempo" sui lavori di un account di prova (docs/changelog/2026-10-29-collaudo-tempo.md). */
    adminMoveTestTime: (token: string, id: string, days: number) =>
      request<{ requests: number; bookings: number; trial: "MOVED" | "NOT_LAUNCHED" | "STRIPE" | null }>(`/admin/users/${id}/test-time`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ days }),
      }),

    /** Richieste di recesso dall'abbonamento, col rimborso calcolato (docs/changelog/2026-11-26-recesso-abbonamento.md). */
    adminSubscriptionWithdrawals: (token: string) =>
      request<AdminSubscriptionWithdrawal[]>("/admin/subscription-withdrawals", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),
    adminApproveSubscriptionWithdrawal: (token: string, id: string, input: { refundEurCents?: number; note?: string }) =>
      request<AdminSubscriptionWithdrawal[]>(`/admin/subscription-withdrawals/${encodeURIComponent(id)}/approve`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(input) }),

    /** Offerta dei mesi gratis (docs/changelog/2026-10-29-offerta-mesi-gratis.md): la cambia solo il super admin. */
    /** Profili senza la carta per i mesi gratis (docs/changelog/2026-10-30-iscrizione-carta-solida.md). */
    adminProfessionalsWithoutCard: (token: string) =>
      request<AdminProfessionalWithoutCard[]>("/admin/subscription-offer/without-card", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),
    /** Imbuto dell'iscrizione per settimana. */
    adminSignupFunnel: (token: string) => request<AdminSignupFunnel>("/admin/professionals/signup-funnel", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),
    adminGetSubscriptionOffer: (token: string) =>
      request<AdminSubscriptionOffer>("/admin/subscription-offer", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),
    adminStopSubscriptionOffer: (token: string) =>
      request<AdminSubscriptionOffer>("/admin/subscription-offer/stop", { method: "POST", headers: { Authorization: `Bearer ${token}` } }),
    adminStartSubscriptionOffer: (token: string, freeMonths: number) =>
      request<AdminSubscriptionOffer>("/admin/subscription-offer", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ freeMonths }),
      }),

    /** Profili creati al telefono da un operatore (docs/CHANGELOG.md §170). */
    adminListProfileInvites: (token: string) =>
      request<PendingProfileInvite[]>("/admin/professional-invites", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),
    adminCreateProfileInvite: (token: string, input: OperatorProfileInviteInput) =>
      request<ProfileInviteLink>("/admin/professional-invites", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),
    adminViewProfileInviteLink: (token: string, userId: string) =>
      request<ProfileInviteLink>(`/admin/professional-invites/${encodeURIComponent(userId)}/link`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }),
    adminDeleteProfileInvite: (token: string, userId: string) =>
      request<{ success: boolean }>(`/admin/professional-invites/${encodeURIComponent(userId)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      }),
    adminWhatsApp: (token: string, month?: string) =>
      request<WhatsAppAdminSummary>(`/admin/whatsapp${month ? `?month=${encodeURIComponent(month)}` : ""}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    adminUrgencyMetrics: (token: string) =>
      request<UrgencyMetrics>("/admin/urgency-metrics", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),
    adminProblemExamples: (token: string) =>
      request<{ custom: boolean; examples: ProblemExample[] }>("/admin/problem-match/examples", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }),
    adminAddProblemExample: (token: string, text: string) =>
      request<ProblemExample>("/admin/problem-match/examples", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ text }) }),
    adminRemoveProblemExample: (token: string, text: string) =>
      request<{ ok: true }>("/admin/problem-match/examples/remove", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ text }) }),
    adminProblemMatch: (token: string, filter?: string) =>
      request<ProblemMatchAdminOverview>(`/admin/problem-match${filter ? `?filtro=${encodeURIComponent(filter)}` : ""}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }),
    adminTeachProblemWord: (token: string, input: TeachProblemWordInput) =>
      request<ProblemWordAdmin>("/admin/problem-match/words", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(input) }),
    adminForgetProblemWord: (token: string, id: string) =>
      request<void>(`/admin/problem-match/words/${encodeURIComponent(id)}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }),
    adminAddStandardService: (token: string, input: { name: string; categorySlug: string }) =>
      request<StandardServiceAdmin>("/admin/problem-match/service-names/standard", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(input) }),
    adminRemoveStandardService: (token: string, id: string) =>
      request<void>(`/admin/problem-match/service-names/standard/${encodeURIComponent(id)}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }),
    adminServiceNames: (token: string) =>
      request<ServiceNamesAdminOverview>("/admin/problem-match/service-names", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),
    adminMergeServiceName: (token: string, input: MergeServiceNameInput) =>
      request<void>("/admin/problem-match/service-names/merge", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(input) }),
    adminUnmergeServiceName: (token: string, key: string) =>
      request<void>(`/admin/problem-match/service-names/${encodeURIComponent(key)}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }),
    /** Richieste in attesa di un mestiere (docs/changelog/2026-11-17-richieste-in-attesa.md). */
    adminWaitingRequests: (token: string) =>
      request<WaitingRequestsAdmin>("/admin/problem-match/waiting-requests", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }),
    adminProblemTakeovers: (token: string, done?: boolean) =>
      request<ProblemTakeoverAdmin[]>(`/admin/problem-match/takeovers${done ? "?stato=fatte" : ""}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }),
    adminMarkProblemTakeover: (token: string, id: string, done: boolean) =>
      request<void>(`/admin/problem-match/takeovers/${encodeURIComponent(id)}/${done ? "done" : "reopen"}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }),

    adminGeneralRequests: (token: string) =>
      request<GeneralRequestsAdminOverview>("/admin/general-requests", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),
    adminCloseGeneralRequests: (token: string, input: CloseGeneralRequestsInput) =>
      request<void>("/admin/general-requests/close", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(input) }),
    adminUpdateGeneralRequestThresholds: (token: string, input: GeneralRequestThresholds) =>
      request<GeneralRequestThresholds>("/admin/general-requests/thresholds", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(input) }),
    adminReopenGeneralRequests: (token: string, blockId: string) =>
      request<void>(`/admin/general-requests/${encodeURIComponent(blockId)}/reopen`, { method: "POST", headers: { Authorization: `Bearer ${token}` } }),

    /** Verifica manuale dei professionisti (docs/CHANGELOG.md §200). */
    adminListProfessionalVerifications: (token: string, filter: ProfessionalVerificationFilter, q = "") =>
      request<ProfessionalVerificationRow[]>(
        `/admin/professional-verifications?stato=${filter === "verified" ? "verificati" : "da-verificare"}&q=${encodeURIComponent(q)}`,
        { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" },
      ),
    /** "Ricontrolla ora": rifà subito la verifica di codice fiscale e partita IVA (docs/CHANGELOG.md §254). */
    adminRecheckTaxIds: (token: string, professionalProfileId: string) =>
      request<TaxIdCheckView[]>(`/admin/professional-verifications/${encodeURIComponent(professionalProfileId)}/tax-recheck`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }),
    /** Controllo a mano: dati del documento accanto a quelli scritti (docs/changelog/2026-12-15-controllo-a-mano-dati-documento.md). */
    adminIdentityDocumentCheck: (token: string, professionalProfileId: string) =>
      request<IdentityDocumentCheck>(`/admin/professional-verifications/${encodeURIComponent(professionalProfileId)}/document-check`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }),
    adminDecideIdentity: (token: string, professionalProfileId: string, input: IdentityManualDecisionInput) =>
      request<{ status: "APPROVED" | "DECLINED" }>(`/admin/professional-verifications/${encodeURIComponent(professionalProfileId)}/identity-decision`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),
    adminChangeProfessionalEntityType: (token: string, professionalProfileId: string, entityType: ProfessionalEntityTypeValue, note: string) =>
      request<{ professionalProfileId: string; entityType: ProfessionalEntityTypeValue }>(
        `/admin/professional-verifications/${encodeURIComponent(professionalProfileId)}/entity-type`,
        { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ entityType, note }) },
      ),

    adminUnverifyProfessional: (token: string, professionalProfileId: string, note: string) =>
      request<{ professionalProfileId: string; verified: boolean }>(
        `/admin/professional-verifications/${encodeURIComponent(professionalProfileId)}/unverify`,
        { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ note }) },
      ),
    /** Verifica in due passaggi dell'area admin (docs/CHANGELOG.md §359). */
    adminTwoFactorStatus: (token: string) =>
      request<AdminTwoFactorStatus>("/admin/2fa", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),
    adminTwoFactorSetup: (token: string) =>
      request<AdminTwoFactorSetup>("/admin/2fa/setup", { method: "POST", headers: { Authorization: `Bearer ${token}` } }),
    adminTwoFactorEnable: (token: string, code: string) =>
      request<{ token: string }>("/admin/2fa/enable", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ code }),
      }),
    adminTwoFactorVerify: (token: string, code: string) =>
      request<{ token: string }>("/admin/2fa/verify", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ code }) }),
    /** Telefono perso: codice via email, poi la verifica si azzera e si ricollega l'app. */
    adminTwoFactorSendResetCode: (token: string) =>
      request<{ email: string | null }>("/admin/2fa/reset-code", { method: "POST", headers: { Authorization: `Bearer ${token}` } }),
    adminTwoFactorConfirmResetCode: (token: string, code: string) =>
      request<{ token: string }>("/admin/2fa/reset-code/confirm", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ code }),
      }),
    adminTwoFactorReset: (token: string, userId: string) =>
      request<{ ok: boolean }>(`/admin/2fa/reset/${userId}`, { method: "POST", headers: { Authorization: `Bearer ${token}` } }),

    adminBootstrapPromote: (email: string, secret: string) =>
      request<{ email: string; role: string }>("/admin/bootstrap", {
        method: "POST",
        body: JSON.stringify({ email, secret }),
      }),

    /** Segnalazioni contenuti (richiesta esplicita dell'utente, "Verbale di Conformità" — DSA art. 16), vista admin. */
    adminListContentReports: (token: string, status?: "OPEN" | "RESOLVED" | "DISMISSED") =>
      request<AdminContentReport[]>(`/admin/reports${status ? `?status=${status}` : ""}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }),

    adminResolveContentReport: (token: string, id: string, input: ResolveContentReportInput) =>
      request<{ id: string; status: string; action: ModerationActionValue | null; resolutionNote: string | null }>(`/admin/reports/${id}`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    /** "Annulla misura" (ricorso accolto o errore). */
    adminRevertContentReport: (token: string, id: string, note: string) =>
      request<{ id: string; revertedAt: string }>(`/admin/reports/${id}/revert`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ note }),
      }),

    adminRejectAppeal: (token: string, id: string, note: string) =>
      request<{ id: string; appealRejectedAt: string }>(`/admin/reports/${id}/reject-appeal`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ note }),
      }),

    /** Messaggi dal form "Contatti", vista admin. */
    adminListContactMessages: (token: string, resolved = false) =>
      request<AdminContactMessage[]>(`/admin/contact-messages${resolved ? "?resolved=true" : ""}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }),

    adminListConversations: (token: string, q?: string) =>
      request<AdminConversation[]>(`/admin/conversations${q ? `?q=${encodeURIComponent(q)}` : ""}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }),

    adminGetConversation: (token: string, guidedRequestId: string, professionalProfileId: string) =>
      request<AdminConversationDetail>(`/admin/conversations/${guidedRequestId}/${professionalProfileId}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }),

    /** Con `q` cerca in tutte le segnalazioni, aperte e chiuse. */
    adminListJobIssues: (token: string, view: "open" | "sanctions" | "chat" | "appeals" | "closed", q = "") =>
      request<AdminJobIssue[]>(`/admin/job-issues?view=${view}${q.trim() ? `&q=${encodeURIComponent(q.trim())}` : ""}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }),

    adminResolveJobIssue: (token: string, id: string, input: ResolveJobIssueInput) =>
      request<{ id: string; status: string }>(`/admin/job-issues/${id}`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    /** Applica o no la conseguenza di una segnalazione accolta da sola. */
    adminReviewJobIssueSanction: (token: string, id: string, input: ReviewJobIssueSanctionInput) =>
      request<{ id: string }>(`/admin/job-issues/${id}/sanction`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    /** Domanda del nostro team al professionista (di serie) o al cliente: 72 ore per rispondere. */
    adminRequestJobIssueInfo: (token: string, id: string, text: string, to: "PROFESSIONAL" | "CLIENT" = "PROFESSIONAL") =>
      request<{ id: string }>(`/admin/job-issues/${id}/request-info`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ text, to }),
      }),

    adminDecideJobIssueAppeal: (token: string, id: string, input: ResolveJobIssueAppealInput) =>
      request<{ id: string; appealDecision: string }>(`/admin/job-issues/${id}/appeal`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    adminListCompletedJobs: (token: string, filter: "all" | "changes" | "notes") =>
      request<AdminCompletedJob[]>(`/admin/completed-jobs?filter=${filter}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    adminListHiddenLeads: (token: string) =>
      request<AdminHiddenLead[]>("/admin/hidden-leads", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    adminListClientDeletedRequests: (token: string) =>
      request<AdminClientDeletedRequest[]>("/admin/client-deleted-requests", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    adminResolveContactMessage: (token: string, id: string) =>
      request<{ id: string; resolved: boolean }>(`/admin/contact-messages/${id}`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
      }),
    adminReopenContactMessage: (token: string, id: string) =>
      request<{ id: string; resolved: boolean }>(`/admin/contact-messages/${id}/reopen`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
      }),

    adminFiscalProfile: (token: string, professionalProfileId: string) =>
      request<AdminFiscalView>(`/admin/professionals/${professionalProfileId}/fiscal`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    adminSetFiscalVerification: (token: string, professionalProfileId: string, input: SetFiscalVerificationInput) =>
      request<ProfessionalFiscalProfile>(`/admin/professionals/${professionalProfileId}/fiscal/verification`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    /** Admin → Numeri → Conti del mese (docs/changelog/2026-11-25-conti-del-mese.md). */
    adminMonthlyAccounts: (token: string, month?: string) =>
      request<AdminMonthlyAccounts>(`/admin/monthly-accounts${month ? `?month=${encodeURIComponent(month)}` : ""}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    adminSaveMonthlyCosts: (token: string, lines: MonthlyCostLine[]) =>
      request<MonthlyCostLine[]>("/admin/monthly-accounts/costs", {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ lines }),
      }),
    adminSaveProfitTarget: (token: string, yearEurCents: number) =>
      request<{ yearEurCents: number }>("/admin/monthly-accounts/target", {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ yearEurCents }),
      }),

    adminFinanceSummary: (token: string) => request<AdminFinanceSummary>("/admin/finance/summary", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    /** Contestazioni in banca (docs/changelog/2026-10-28-stripe-prova.md). */
    adminListBankDisputes: (token: string) =>
      request<AdminBankDispute[]>("/admin/bank-disputes", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    adminBankDisputePdf: (token: string, jobPaymentId: string) => downloadFile(`/admin/bank-disputes/${encodeURIComponent(jobPaymentId)}/pdf`, token),

    /** Archivio di tutte le contestazioni in banca, con la ricerca. */
    adminBankDisputesArchive: (token: string, q = "") =>
      request<AdminBankDisputeArchiveRow[]>(`/admin/bank-disputes/archive${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }),

    adminBankDisputeSentPdf: (token: string, jobPaymentId: string) => downloadFile(`/admin/bank-disputes/${encodeURIComponent(jobPaymentId)}/sent-pdf`, token),

    adminSaveBankDisputeEvidence: (token: string, jobPaymentId: string, input: BankDisputeEvidenceInput) =>
      request<AdminBankDispute>(`/admin/bank-disputes/${encodeURIComponent(jobPaymentId)}`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    adminListUnpaidBalances: (token: string) =>
      request<AdminUnpaidBalance[]>("/admin/unpaid-balances", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    adminCloseUnpaidBalance: (token: string, jobPaymentId: string, note: string) =>
      request<void>(`/admin/unpaid-balances/${jobPaymentId}`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ note }),
      }),

    adminListJobPayments: (token: string) => request<JobPayment[]>("/admin/job-payments", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    adminListRefunds: (token: string, q = "") =>
      request<AdminRefund[]>(`/admin/refunds${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    adminDecideRefund: (token: string, id: string, input: DecideRefundInput) =>
      request<unknown>(`/admin/refunds/${id}`, { method: "PATCH", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(input) }),

    adminListDisputes: (token: string, q = "") =>
      request<AdminDispute[]>(`/admin/disputes${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    adminResolveDispute: (token: string, id: string, input: ResolveDisputeInput) =>
      request<unknown>(`/admin/disputes/${id}`, { method: "PATCH", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(input) }),

    adminListFeeRules: (token: string) => request<PlatformFeeRule[]>("/admin/fee-rules", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    adminCreateFeeRule: (token: string, input: CreateFeeRuleInput) =>
      request<PlatformFeeRule>("/admin/fee-rules", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(input) }),

    adminCloseFeeRule: (token: string, id: string) =>
      request<PlatformFeeRule>(`/admin/fee-rules/${id}/close`, { method: "PATCH", headers: { Authorization: `Bearer ${token}` } }),

    adminGetDac7Rule: (token: string) => request<{ includeDirectPayments: boolean }>("/admin/dac7/rule", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    adminSetDac7Rule: (token: string, input: SetDac7RuleInput) =>
      request<{ includeDirectPayments: boolean }>("/admin/dac7/rule", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(input) }),

    adminGetDac7Settings: (token: string) => request<PlatformDac7Settings>("/admin/dac7/settings", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    adminSetDac7Settings: (token: string, input: PlatformDac7SettingsInput) =>
      request<PlatformDac7Settings>("/admin/dac7/settings", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(input) }),

    adminListDac7Periods: (token: string) => request<Dac7ReportingPeriod[]>("/admin/dac7/periods", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    adminGetDac7Period: (token: string, id: string) =>
      request<Dac7ReportingPeriod & { records: Dac7Record[] }>(`/admin/dac7/periods/${id}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    adminAggregateDac7Now: (token: string) =>
      request<{ quarterPeriod: Dac7ReportingPeriod; yearPeriod: Dac7ReportingPeriod }>("/admin/dac7/periods/aggregate-now", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }),

    adminRevenueAnalytics: (token: string) =>
      request<RevenueAnalyticsSummary>("/admin/revenue-analytics", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    adminExportDac7Period: (token: string, id: string) =>
      request<unknown>(`/admin/dac7/periods/${id}/export`, { method: "POST", headers: { Authorization: `Bearer ${token}` } }),

    adminMarkDac7Submitted: (token: string, id: string, protocol: string) =>
      request<Dac7ReportingPeriod>(`/admin/dac7/periods/${id}/mark-submitted`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ protocol }) }),

    adminNotifyDac7Sellers: (token: string, id: string) =>
      request<{ sent: number }>(`/admin/dac7/periods/${id}/notify-sellers`, { method: "POST", headers: { Authorization: `Bearer ${token}` } }),

    adminCorrectDac7Period: (token: string, id: string) =>
      request<Dac7ReportingPeriod>(`/admin/dac7/periods/${id}/correct`, { method: "POST", headers: { Authorization: `Bearer ${token}` } }),
  };
}

export type AdminApiClient = ReturnType<typeof createAdminApiClient>;
