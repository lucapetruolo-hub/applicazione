import type {
  AdminMonthlyAccounts,
  MonthlyCostLine,
  CashbookOverview,
  CashbookSettings,
  ExpenseInput,
  FreeSpreadsheetSignupInput,
  BoardPage,
  BoardMapBounds,
  BoardMapResult,
  BoardNearMe,
  BoardSummary,
  BoardReplyResult,
  BoardAlertInput,
  ProfessionalClient,
  ReviewHoldReason,
  AgendaAttention,
  AppointmentReplyAction,
  AppointmentReplyState,
  BookingDateChange,
  ProfessionalKind,
  EmailStatus,
  ProfessionalEntityTypeValue,
  MySubscription,
  MyPersonalLink,
  InviteSender,
  AdminInvitePartner,
  InvitePartnerCreateInput,
  SubscriptionCheckoutResult,
  SubscriptionTier,
  BillingInterval,
  PROFESSIONAL_CATEGORIES,
  AvailabilitySlotInput,
  BookAgendaSlotInput,
  CancelBookingByProfessionalInput,
  ChangePasswordInput,
  ChatAwaitingReply,
  ClientChatToDo,
  ChatThreadSummary,
  ClientConfirmCompleteInput,
  CompleteBookingInput,
  ContactMessageInput,
  ConversationEvent,
  CreateFeeRuleInput,
  CreateContentReportInput,
  ReportProfessionalJobProblemInput,
  DecideRefundInput,
  ExternalJob,
  ExternalJobInput,
  ExternalJobUpdateInput,
  GuidedRequestInput,
  TrafficSource,
  CategoryPriceStats,
  ServicePriceIndexEntry,
  GuidedRequestMyState,
  GuidedRequestStatusSummary,
  GuidedRequestUserStateInput,
  GuidedRequestUpdateInput,
  MyAvailability,
  MyProfessionalProfile,
  MyProfilePreview,
  OpenDisputeInput,
  ProfessionalAgenda,
  ProfessionalAvailableSlot,
  ProfessionalBooking,
  BookingExtraItem,
  BookingDayLog,
  JobStage,
  AgendaWeekTemplate,
  AgendaWeekTemplateState,
  WeekTemplatePreview,
  CalendarFeedStatus,
  DayRoute,
  WeatherDayAlert,
  DayAhead,
  ZoneDemand,
  ProfessionalDetail,
  ProfessionalFiscalProfileInput,
  ProfessionalInsights,
  ProfessionalStats,
  ProfessionalStatusKey,
  AdminUserSignal,
  AdminSuspiciousUsers,
  AdminSignalAdvice,
  AdminSignalArchive,
  AdminModerateInput,
  NotificationPreferences,
  ProfessionalLead,
  ProfessionalLeadHistoryPage,
  ProfessionalProfileSelfInput,
  ProfessionalSearchResult,
  ProfessionalNewestResult,
  ProfessionalDirectoryEntry,
  ProposeQuoteDateInput,
  RejectQuoteInput,
  QuoteSelfInput,
  RequestRefundInput,
  ResolveDisputeInput,
  ResolveContentReportInput,
  ReviewInput,
  ReviewUpdateInput,
  SetDac7RuleInput,
  PlatformDac7SettingsInput,
  PayoutIbanInput,
  RequestWithdrawReason,
  PayoutIbanStripeCheck,
  Dac7YearSummary,
  SetFiscalVerificationInput,
  TimelineUpdateInput,
  UpdateAccountInput,
  UpdatePreferencesInput,
  RequestListLayout,
  UpdateBookingMeetingLinkInput,
  UpdateBookingNoteInput,
  UpdateEngagementRadiusInput,
  JobIssueResponseInput,
  JobIssueSummary,
  JobPaymentSummary,
  AdminBankDispute,
  AdminBankDisputeArchiveRow,
  BankDisputeEvidenceInput,
  BankDisputeProNoteInput,
  ProfessionalBankDispute,
  AdminUnpaidBalance,
  JobPaymentChoice,
  JobIssueType,
  ReportJobIssueInput,
  ResolveJobIssueInput,
  ResolveJobIssueAppealInput,
  AcceptProfileInviteInput,
  OperatorProfileInviteInput,
  PendingProfileInvite,
  AdminSubscriptionWithdrawal,
  SubscriptionWithdrawalOption,
  LaunchOffer,
  AdminSubscriptionOffer,
  AdminProfessionalWithoutCard,
  AdminSignupFunnel,
  AdminProfessionalStats,
  AdminRegisteredCounts,
  AdminSiteStats,
  ChurnReason,
  AccountClosureCheck,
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
  MyVerificationStatus,
  RepresentativeVerificationView,
  AddressSuggestion,
  AddressPlace,
  TaxIdCheckView,
  GeneralRequestAvailability,
  GuidedRequestReach,
  UrgencyMetrics,
  WhatsAppAdminSummary,
  WhatsAppStatus,
  RequestTiming,
  GeneralRequestsAdminOverview,
  GeneralRequestThresholds,
  CloseGeneralRequestsInput,
  ProfileInviteLink,
  ProfileInvitePreview,
  ProfessionalPayoutTotals,
  ProblemMatchRequest,
  ProblemReportInput,
  ProblemMatchResult,
  ProblemPhotoResult,
  ProblemExample,
  ProblemExamplesResponse,
  PopularJobsResponse,
  PopularJobsAdminView,
  PopularJobInput,
  MovePopularJobInput,
  ProblemTakeoverInput,
  ProblemMatchAdminOverview,
  ProblemWordAdmin,
  TeachProblemWordInput,
  ServiceNamesAdminOverview,
  StandardServiceAdmin,
  StandardServicesByCategory,
  MergeServiceNameInput,
  ProblemTakeoverAdmin,
  WaitingRequestsAdmin,
  ClientInvoiceRequestInput,
  SeenCancellationTerms,
  ClientInvoiceRequestView,
  AccountantSettingsInput,
  CourtesyCopyView,
  JobDocumentsView,
  CourtesyDetailsInput,
  DocumentsOverview,
  MonthlyStatement,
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
  RecurringFrequency,
  RecurringVisitInfo,
  ProfessionalPin,
  ProfessionalSearchPage,
  LastUpdate,
} from "@professionisti/shared";

export type BookingStatus = "PENDING" | "CONFIRMED" | "COMPLETED" | "CANCELED" | "NO_SHOW";

export type ClientBooking = {
  id: string;
  /** Segnalazione di un problema già inviata dal cliente (docs/CHANGELOG.md §164). */
  issue: JobIssueSummary | null;
  /** Problemi che il cliente può segnalare adesso (finestre di 7 e 14 giorni). */
  issueTypesAllowed: JobIssueType[];
  /** Passato il termine: "Segnala un problema" resta, senza rimborso né decisione nostra. */
  issueLate: boolean;
  /** Ultimo giorno per segnalare un problema con rimborso (ora di parete); null se non serve. Facoltativo solo per un'API non ancora aggiornata. */
  issueRefundDeadline?: string | null;
  /** Pagamento del lavoro (§168): online con acconto e saldo, o diretto. Null per prenotazioni senza scelta. */
  payment: JobPaymentSummary | null;
  /** Può lasciare la recensione (anche dopo la decisione su una segnalazione). */
  canReview: boolean;
  scheduledAt: string;
  /** Fine della fascia (richiesta esplicita dell'utente), null se non nota (data indicata a mano o prenotazione precedente a questa funzionalità). */
  scheduledEndAt: string | null;
  /** Giorni in mezzo senza lavoro (docs/changelog/2026-12-09-lavori-piu-giorni-giorni-a-scelta.md). */
  skippedDays?: string[];
  /** Ora indicativa di arrivo dentro la fascia, "HH:MM" (docs/changelog/2026-11-11-fasce-ampie.md). */
  arrivalTime: string | null;
  /** Per l'ordinamento "per data di ricezione"/"per ultimo aggiornamento" nelle liste. */
  createdAt: string;
  updatedAt: string;
  status: BookingStatus;
  businessName: string;
  /** Foto profilo del professionista, mostrata accanto al nome; null se assente o profilo eliminato. */
  professionalImageUrl: string | null;
  professionalProfileId: string;
  /** Richiesta guidata di origine, per il bottone "Vai alla cronologia della richiesta" (richiesta esplicita dell'utente) — null per le prenotazioni dirette da agenda pubblica. */
  guidedRequestId: string | null;
  hasReview: boolean;
  /** Recensione aggiornabile una volta, dopo una segnalazione a lavoro chiuso senza accordo. */
  canUpdateReview: boolean;
  reviewCorrectionRequested?: boolean;
  myReview: { id: string; rating: number; comment: string | null; photoUrls: string[]; /** Foto di fine lavoro in "Lavori fatti" sul profilo, con il suo ok. */ showcase: boolean } | null;
  /**
   * Conferma del cliente che il lavoro è davvero terminato dal suo lato
   * (richiesta esplicita dell'utente: "servono i completed da entrambi") —
   * `null` finché non ha ancora confermato. Sblocca la possibilità di
   * scrivere la propria recensione.
   */
  clientConfirmedCompletedAt: string | null;
  /** Il professionista dice che il lavoro è già finito, prima del giorno fissato (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md). */
  earlyCompletionAskedAt?: string | null;
  /** Foto/video del lavoro terminato allegate da ciascuna parte (richiesta esplicita dell'utente). */
  professionalCompletionPhotoUrls: string[];
  clientCompletionPhotoUrls: string[];
  /**
   * Titolo/categoria, descrizione e foto della richiesta guidata originale
   * — richiesta esplicita dell'utente ("i dati del preventivo da lui
   * inviato all'inizio come la descrizione dell'evento con il titolo, le
   * foto"). `null`/`[]` per le prenotazioni dirette da agenda pubblica.
   */
  categorySlug: string | null;
  categoryLabel: string | null;
  description: string | null;
  photoUrls: string[];
  /** Voci e note del preventivo accettato (range concordato, distinto da finalItems sotto). */
  quoteItems: { id: string; name: string; priceMinEurCents: number | null; priceMaxEurCents: number | null }[];
  quoteNotes: string | null;
  /** Importo finale esatto (voci del preventivo + eventuali extra), valorizzato solo a lavoro terminato. */
  finalAmountEurCents: number | null;
  finalItems: { id: string; name: string; priceEurCents: number }[];
  /** "Aggiungi al lavoro" (docs/changelog/2026-12-10-lavori-aggiungi-al-lavoro.md): voci proposte durante il lavoro, senza le ritirate. */
  extraItems?: BookingExtraItem[];
  /** Diario del giorno, dal più vecchio (docs/changelog/2026-12-10-lavori-diario-del-giorno.md). */
  dayLogs?: BookingDayLog[];
  /** Tappe del pagamento (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md). */
  jobStages?: JobStage[];
  /** Motivo scritto dal professionista quando l'importo finale esce dal preventivo, null altrimenti. */
  completionChangeReason: string | null;
  /** Nota lasciata dal professionista se ha annullato l'intervento (facoltativa). */
  cancellationNote: string | null;
  /** Chi ha annullato — richiesta esplicita dell'utente, mostrato accanto all'etichetta "Annullata". `null` finché non CANCELED, o per righe annullate prima di questo campo. */
  canceledBy: "CLIENT" | "PROFESSIONAL" | null;
  /** Quando è stato annullato (ISO), null per i lavori annullati prima di questo dato (docs/changelog/2026-11-24-chi-ha-annullato-e-quando.md). */
  canceledAt: string | null;
  /** Chi ha chiesto di riaprire l'appuntamento annullato, in attesa della risposta dell'altro (collaudo F-08). */
  reopenRequestedBy: "CLIENT" | "PROFESSIONAL" | null;
  /** Dati di contatto del professionista, per il popup "Non presentato" (contatta oppure chiedi il rimborso). */
  professionalPhone: string | null;
  professionalEmail: string | null;
  professionalAddress: string | null;
  /** Vero se il cliente ha già segnalato un no-show per questa prenotazione. */
  refundRequested: boolean;
  /** Quando il professionista ha premuto "Sto arrivando" (docs/CHANGELOG.md §346), null se non ancora. */
  onTheWayAt: string | null;
  /** Ha chiesto di interrompere il lavoro su più giorni / il professionista l'ha interrotto (docs/changelog/2026-12-09-lavori-piu-giorni-interrompere.md). */
  interruptRequestedAt?: string | null;
  interruptedAt?: string | null;
  /** "Domani non ci sono" in attesa del professionista. */
  skipDayRequestedFor?: string | null;
  /** Preavviso per annullare valido per questo lavoro, in ore: 24, 48 o 72 (docs/CHANGELOG.md §347). */
  cancellationNoticeHours: number;
  /** Annullando dentro il preavviso l'acconto online resta al professionista (docs/CHANGELOG.md §348). */
  lateCancelKeepsDeposit: boolean;
  /** Altra data proposta per l'appuntamento, in attesa di risposta. */
  dateChange: BookingDateChange | null;
  /** Visita di un lavoro ricorrente (docs/changelog/2026-11-09-lavori-ricorrenti.md), null per un lavoro di una volta. */
  recurring: RecurringVisitInfo | null;
  /** Link per una consulenza video (Meet/Zoom/ecc.), impostato dal professionista — richiesta esplicita dell'utente. */
  meetingLink: string | null;
  /** A domicilio o online (docs/changelog/2026-11-25-orari-di-arrivo-validi.md): "Arrivo" o "Ti contatta" davanti all'ora; null per i lavori di prima. */
  serviceMode: "HOME" | "ONLINE" | null;
  /** Il professionista ha eliminato l'account (soft-delete) — richiesta esplicita dell'utente, mostra "Account eliminato" con possibilità di eliminare la prenotazione dalla lista. */
  professionalAccountDeleted: boolean;
  /** Copia del documento pronta e non ancora scaricata dal cliente: pallino su "Documenti" (docs/changelog/2026-12-01-colonna-documenti.md). Facoltativa solo per un'API non ancora aggiornata. */
  newDocument?: boolean;
};

/** Valutazione di un professionista: media con una cifra decimale (`null` senza recensioni) e numero di recensioni. */
export type ProfessionalReviewSummary = { rating: number | null; count: number };

/** Indirizzo dell'ultima richiesta a domicilio (GET /guided-requests/me/last-address). */
export type LastRequestAddress = {
  street: string;
  houseNumber: string | null;
  addressExtra: string | null;
  postalCode: string | null;
  city: string;
  province: string | null;
};

export type ClientGuidedRequest = {
  id: string;
  /** Colonna "Ultimo aggiornamento": l'ultimo passo con uno dei professionisti, quando e cosa (docs/changelog/2026-12-01-ultimo-aggiornamento.md). Facoltativa solo per un'API non ancora aggiornata. */
  lastUpdate?: LastUpdate | null;
  /** Altre richieste dello stesso invio con più categorie (docs/CHANGELOG.md §259). */
  sentWith?: { id: string; categoryLabel: string }[];
  categorySlug: string;
  /** Il mestiere in attesa al posto della categoria, se la richiesta è in attesa di un mestiere. */
  categoryLabel: string;
  /**
   * Mestiere che nessuno faceva vicino al cliente quando l'ha mandata
   * (docs/changelog/2026-11-17-richieste-in-attesa.md): nome e chiave dei
   * lavori fuori servizio, per "Ripeti la richiesta". Null per le altre.
   */
  waitingTrade?: { name: string; key: string | null } | null;
  /** In "Lavori cercati" adesso (docs/changelog/2026-11-18-bacheca-cliente.md). */
  onBoard?: boolean;
  /** Il cliente ha tolto la richiesta da "Lavori cercati". */
  boardOptOut?: boolean;
  /** Richiesta a un professionista scelto che dopo l'inoltro può entrare in "Lavori cercati". */
  boardAfterForward?: boolean;
  description: string;
  city: string;
  /** Via, dove il professionista dovrà andare a svolgere il lavoro. */
  address: string | null;
  /** Valorizzato solo se la richiesta è diretta al profilo di un professionista specifico, `null` per una richiesta generica (fan-out categoria+città) — richiesta esplicita dell'utente: "prezzo totale medio" si mostra solo su queste ultime. */
  professionalProfileId: string | null;
  /** I 2-5 professionisti scelti nei risultati (docs/CHANGELOG.md §393), vuoto per le altre richieste: "Ripeti la richiesta" li ripropone. */
  chosenProfileIds: string[];
  /**
   * Destinatario + resto dell'indirizzo strutturato, raccolti fin dalla
   * richiesta (richiesta esplicita dell'utente) — visibili solo al
   * cliente stesso qui: il professionista li vede solo dopo la conferma
   * (vedi ProfessionalBooking, valorizzati lì al momento dell'accettazione).
   */
  recipientName: string | null;
  recipientSurname: string | null;
  recipientPhone: string | null;
  houseNumber: string | null;
  addressExtra: string | null;
  postalCode: string | null;
  province: string | null;
  /** Foto caricate insieme alla richiesta (fino a 5), modificabili in /le-mie-richieste. */
  photoUrls: string[];
  /** Tipo di intervento (richiesta esplicita dell'utente) — `null` per le richieste create prima di questo campo. */
  serviceMode: "HOME" | "ONLINE" | null;
  isUrgent: boolean;
  /** Quando serve, scelto dal cliente (docs/CHANGELOG.md §344): null per le richieste di prima. */
  timing: RequestTiming | null;
  status: "OPEN" | "MATCHED" | "CLOSED";
  /**
   * Perché è CLOSED (`null` finché non lo è) — richiesta esplicita
   * dell'utente ("rendi la pagina le mie richieste simile a quella delle
   * richieste ricevute"): serve a distinguere lato client una richiesta
   * scaduta (nessuna risposta in tempo) da una annullata volontariamente,
   * stesso principio già in uso lato professionista per `RequestStage`
   * ("scaduta" vs "chiusa"). Già presente sullo schema (`GuidedRequest.
   * closedReason`), prima mai esposto a questo endpoint.
   */
  closedReason: "EXPIRED" | "CANCELED_BY_CLIENT" | "COMPLETED" | null;
  /**
   * Fino a quando la richiesta resta aperta ai preventivi (docs/CHANGELOG.md
   * §224): `null` se chiusa, già accettata o senza scadenza.
   */
  openUntil: string | null;
  createdAt: string;
  /** Per l'ordinamento "per ultimo aggiornamento" nelle liste (richiesta esplicita dell'utente). */
  updatedAt: string;
  /** Valorizzati solo se la richiesta è nata da una fascia generica dell'agenda (vedi packages/shared/src/availability.ts). */
  preferredDate: string | null;
  preferredTimeSlot: string | null;
  /** Professionisti a cui è stata inoltrata la richiesta (fan-out o singolo, vedi GuidedRequestsService.listForClient). */
  sentTo: {
    id: string;
    businessName: string;
    imageUrl: string | null;
    categorySlug: string;
    categoryLabel: string;
    city: string;
    verified: boolean;
    /** Media e numero delle recensioni (docs/CHANGELOG.md §342); null se il profilo è stato eliminato. */
    reviews: ProfessionalReviewSummary | null;
    /** True se questo professionista ha rifiutato la richiesta prima di inviare un preventivo. */
    declined: boolean;
    /** Nota facoltativa lasciata dal professionista con il rifiuto. */
    declineNote: string | null;
  }[];
  quotes: {
    id: string;
    professionalProfileId: string;
    businessName: string;
    /** Città del profilo, per il link all'indirizzo leggibile `professionalPath` (docs/CHANGELOG.md §367). */
    city: string | null;
    /** Foto profilo del professionista, mostrata accanto al nome; null se assente o profilo eliminato. */
    imageUrl: string | null;
    /** Media e numero delle recensioni (docs/CHANGELOG.md §342); null se il profilo è stato eliminato. */
    reviews: ProfessionalReviewSummary | null;
    /** Privato, partita IVA o azienda, badge accanto al nome (docs/CHANGELOG.md §338); null se non ancora indicato. */
    professionalKind: ProfessionalKind | null;
    /** Identità verificata (documento e selfie): bollino "Verificato" accanto al nome (06/11/2026). */
    verified?: boolean;
    /**
     * Chi esegue il lavoro, detto prima di accettare (collaudo M-02, Codice
     * del consumo art. 49): ragione sociale o nome, partita IVA e sede. null
     * per chi lavora come privato o senza dati fiscali.
     */
    executor?: { name: string; vatNumber: string | null; seat: string | null } | null;
    /** Applica l'IVA: "IVA inclusa" accanto al totale, altrimenti "Tutto compreso" (docs/CHANGELOG.md §378). */
    chargesVat?: boolean | null;
    /** Fattura chiesta a questo professionista (docs/CHANGELOG.md §378). */
    invoiceRequest?: ClientInvoiceRequestView | null;
    items: { id: string; name: string; priceMinEurCents: number | null; priceMaxEurCents: number | null }[];
    /** Data+ora di invio del preventivo (richiesta esplicita dell'utente), visibile sia al cliente che al professionista. */
    sentAt: string;
    estimatedStartDate: string;
    /** Fine della fascia (richiesta esplicita dell'utente: mostrare tutta la fascia oraria, non solo l'inizio), null se non nota. */
    estimatedEndDate: string | null;
    skippedDays?: string[];
    /** Ora indicativa di arrivo dentro la fascia, "HH:MM" (docs/changelog/2026-11-11-fasce-ampie.md). */
    arrivalTime: string | null;
    /** Valorizzata solo se il cliente ha proposto una data diversa (status MODIFICATION_REQUESTED), in attesa di conferma del professionista. */
    clientProposedDate: string | null;
    clientProposedEndDate: string | null;
    /** Dettagli facoltativi scritti dal cliente insieme alla data proposta. */
    clientProposedNote: string | null;
    /** Nota scritta dal cliente con "Modifica" senza cambiare data e orario: il preventivo resta accettabile (docs/CHANGELOG.md §196). */
    clientNote: string | null;
    /** Totale indicativo prima dell'ultima modifica dei prezzi del professionista, null se mai cambiato (docs/CHANGELOG.md §196). */
    previousPrice: { minEurCents: number | null; maxEurCents: number | null } | null;
    /** Il professionista ha accettato la data proposta dal cliente: ora il cliente accetta il preventivo (collaudo 08/11, E1-02). */
    proposedDateAccepted: boolean;
    /** Appuntamento sostituito da quello attuale (ultima modifica del professionista, o l'orario richiesto dal cliente se il preventivo non lo rispetta), per il "prima → ora" in UI. null se nulla è cambiato. */
    previousSchedule: { start: string; end: string | null } | null;
    /** Nota lasciata dal professionista quando modifica direttamente l'orario proposto dal cliente durante la trattativa ("Modifica"), invece di limitarsi a confermarlo/rifiutarlo. */
    professionalCounterNote: string | null;
    /** Nota facoltativa scritta dal cliente rifiutando il preventivo (solo in REJECTED, docs/CHANGELOG.md §188). */
    rejectionNote: string | null;
    /** Modi di pagamento offerti dal professionista e percentuale dell'acconto online (docs/CHANGELOG.md §237). */
    paymentOptions: JobPaymentChoice[];
    depositPercent: number;
    /** Tappe tra acconto e saldo (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md); vuoto = nessuna. */
    stagePercents?: number[];
    /** Preavviso per annullare scelto dal professionista in questo preventivo, in ore: 24, 48 o 72 (docs/CHANGELOG.md §347, §348). */
    cancellationNoticeHours: number;
    /** Annullando dentro il preavviso l'acconto online resta al professionista (docs/CHANGELOG.md §348). */
    lateCancelKeepsDeposit: boolean;
    /** Lavoro ricorrente proposto, prezzo a visita (docs/changelog/2026-11-09-lavori-ricorrenti.md); null = una volta sola. */
    repeatEvery: RecurringFrequency | null;
    /** Quando il professionista ha inviato un nuovo preventivo dopo un rifiuto, null se mai. */
    resentAt: string | null;
    notes: string | null;
    status: "SENT" | "ACCEPTED" | "REJECTED" | "MODIFICATION_REQUESTED" | "WITHDRAWN";
    /** Stato della prenotazione nata da questo preventivo (solo se accettato) — richiesta esplicita dell'utente, stepper di stato "Richiesta → Preventivo inviato → Preventivo accettato → Completato". `null` finché non accettato. */
    bookingStatus: "PENDING" | "CONFIRMED" | "COMPLETED" | "CANCELED" | "NO_SHOW" | null;
  }[];
  /** Stato personale del cliente sulla scheda: archiviata, silenziata, da leggere, promemoria (docs/CHANGELOG.md §130). */
  myState: GuidedRequestMyState;
};

export type ApiClientConfig = {
  baseUrl: string;
  /**
   * Codice casuale del dispositivo, mandato con registrazione e accesso
   * (intestazione `X-Device-Id`): da un dispositivo nuovo il professionista
   * che incassa online riceve un'email (docs/CHANGELOG.md §289).
   */
  deviceId?: () => string | null;
  /**
   * Da dove è arrivata la visita (Google, social...), mandata con una nuova
   * registrazione: dice da dove arrivano i professionisti (docs/CHANGELOG.md §372).
   */
  trafficSource?: () => TrafficSource | undefined;
  /** Codice del link d'invito aperto prima di iscriversi (docs/changelog/2026-11-09-passaparola.md). */
  inviteCode?: () => string | undefined;
  /** Passato da "Lavori cercati" in questa visita (docs/changelog/2026-11-20-misure-lavori-cercati.md). */
  fromBoard?: () => boolean;
  /**
   * Chiamata quando una richiesta all'API non riesce (rete assente o
   * risposta d'errore): il sito conta gli invii falliti per modulo, mai chi
   * è la persona (§372). `status` è `null` se la rete non ha risposto.
   */
  onFailure?: (failure: { method: string; path: string; status: number | null }) => void;
  /**
   * Intestazioni in più su ogni chiamata, solo dal server del sito: la chiave
   * che dice all'API "sono le pagine del sito" (docs/changelog/2026-11-16-traffico-elevato.md).
   */
  extraHeaders?: () => Record<string, string>;
};

export type AuthResult = { token: string; isNewUser: boolean };

export type AdminUserRow = {
  id: string;
  email: string | null;
  name: string | null;
  surname: string | null;
  role: "CLIENT" | "PROFESSIONAL" | "ADMIN";
  adminRoles: AdminRoleName[];
  businessName: string | null;
  professionalProfileId: string | null;
  profileSuspended: boolean;
  /** Il profilo è nella ricerca? Se no, perché (docs/changelog/2026-10-30-admin-persone.md). null per chi non è professionista. */
  searchStatus: ProfessionalStatusKey | null;
  createdAt: string;
  deletedAt: string | null;
  suspendedAt: string | null;
  /** Segnato "Account di prova": fuori dai numeri (docs/CHANGELOG.md §395). */
  testAccountAt: string | null;
};
export type AdminRoleName = "SUPER" | "MODERATOR" | "FINANCE";

type AdminReportRow = {
  id: string;
  targetType: "PROFESSIONAL_PROFILE" | "REVIEW" | "GUIDED_REQUEST" | "CHAT_MESSAGE";
  reason: string;
  status: "OPEN" | "RESOLVED" | "DISMISSED";
  action: ModerationActionValue | null;
  createdAt: string;
  revertedAt: string | null;
};

/** Scheda utente admin (docs/CHANGELOG.md §145). */
export type AdminUserDetail = {
  id: string;
  email: string | null;
  name: string | null;
  surname: string | null;
  phone: string | null;
  role: "CLIENT" | "PROFESSIONAL" | "ADMIN";
  adminRoles: AdminRoleName[];
  createdAt: string;
  deletedAt: string | null;
  suspendedAt: string | null;
  suspensionNote: string | null;
  /** Regola o legge violata della sospensione o della chiusura (codice di MODERATION_GROUNDS, E4-03). */
  suspensionGround: string | null;
  /** Chiusura con preavviso fissata (o già fatta, se c'è anche `suspendedAt`): E4-03. */
  closureScheduledAt: string | null;
  /** Segnato "Account di prova": fuori dai numeri (docs/CHANGELOG.md §395). */
  testAccountAt: string | null;
  /** Verifica in due passaggi attiva (solo per gli admin, docs/CHANGELOG.md §359). */
  adminTwoFactorEnabled: boolean;
  professionalProfile: {
    id: string;
    businessName: string;
    categoryLabel: string;
    city: string;
    suspendedAt: string | null;
    /** Nella ricerca o, se no, perché (docs/changelog/2026-10-30-admin-persone.md). */
    searchStatus: ProfessionalStatusKey;
    /** La decisione che l'ha tolto dalla ricerca, da annullare con "Rimetti nella ricerca". */
    hiddenBy: { reportId: string; note: string | null } | null;
  } | null;
  counts: {
    requests: number;
    bookings: number;
    reviewsWritten: number;
    reviewsReceived: number;
    /** Quelle che si vedono sul profilo pubblico: la differenza sono le nascoste. */
    reviewsReceivedVisible: number;
    /** Recensioni (scritte o ricevute) in controllo prima della pubblicazione. */
    reviewsHeld: number;
    reportsMade: number;
    reportsReceived: number;
  };
  signals: AdminUserSignal[];
  /** Cosa conviene fare, dal controllo del mattino; `null` se nessun segnale. */
  advice: AdminSignalAdvice | null;
  /** Archivio dei segnali ("Va bene così", gestito, spariti, scaduti), finché non arriva un segnale nuovo. */
  signalsArchived: AdminSignalArchive | null;
  requests: { id: string; categoryLabel: string; city: string; description: string; status: string; hidden: boolean; createdAt: string }[];
  jobs: {
    id: string;
    /** Questa persona nel lavoro: cliente o professionista. */
    as: "CLIENT" | "PROFESSIONAL";
    other: string;
    otherUserId: string | null;
    categoryLabel: string | null;
    scheduledAt: string;
    status: string;
    issueStatus: string | null;
    paymentLabel: string;
    paidOnline: boolean;
  }[];
  reviewsWritten: AdminUserReview[];
  reviewsReceived: AdminUserReview[];
  reportsMade: AdminReportRow[];
  reportsReceived: AdminReportRow[];
  timeline: { at: string; kind: string; text: string }[];
};

export type AdminUserReview = {
  id: string;
  rating: number;
  comment: string | null;
  other: string;
  createdAt: string;
  /** In controllo prima della pubblicazione (collaudo P-01): "Pubblica" o "Nascondi". */
  heldAt: string | null;
  heldReasons: ReviewHoldReason[];
  hiddenAt: string | null;
  /** La decisione che la tiene nascosta, da annullare con "Rimetti visibile". */
  hiddenBy: { reportId: string; note: string | null } | null;
};

export type AdminAuditLogPage = {
  total: number;
  page: number;
  pageSize: number;
  rows: {
    id: string;
    createdAt: string;
    entityType: string;
    entityId: string;
    entityLabel: string | null;
    fieldName: string | null;
    oldValue: string | null;
    newValue: string | null;
    label: string;
    reason: string | null;
    changedByEmail: string | null;
  }[];
};

export type AdminSearchResult = {
  users: AdminUserRow[];
  reports: { id: string; reason: string; targetType: AdminReportRow["targetType"]; status: AdminReportRow["status"]; createdAt: string }[];
  /** Lavori trovati col codice L-XXXXXX (docs/changelog/2026-12-02-documenti-quadratura.md). */
  jobs?: { bookingId: string; code: string; category: string | null; client: string | null; professional: string; scheduledAt: string }[];
};

export type AdminTrends = {
  weekStarts: string[];
  series: { newClients: number[]; newProfessionals: number[]; requests: number[]; bookings: number[]; reports: number[] };
};

/** Provenienza delle richieste di preventivo, ultimi 30 giorni (docs/CHANGELOG.md §296). */
export type AdminTrafficSources = {
  days: number;
  total: number;
  bySource: { source: TrafficSource | "unknown"; count: number }[];
  /** Richieste partite dal link personale di un professionista (docs/changelog/2026-11-08-canale-del-professionista.md). */
  fromProfessionalLink: number;
  /** Professionisti che negli stessi giorni hanno portato almeno un cliente col loro link. */
  professionalsUsingLink: number;
};

/** Quante persone spengono ogni avviso (docs/changelog/2026-10-29-notifiche-email-riassunto-e-notte.md). */
export type AdminNotificationOptOutGroup = {
  role: "professional" | "client";
  people: number;
  digestOff: number;
  quietNightOff: number;
  urgentAtNight: number;
  morningApartOff: number;
  rows: {
    key: string;
    label: string;
    level: "topic" | "item";
    siteOff: number;
    emailOff: number;
    emailOffByDefault: boolean;
    emailOn: number;
    hasSite: boolean;
    hasEmail: boolean;
  }[];
};

export type AdminReportTarget =
  | { exists: false }
  | { exists: true; title: string; author: string | null; text: string | null; photos: string[]; rating: number | null; state: string; ownerUserId: string };

/** Pagina di `/admin/users` con ricerca e filtri (docs/CHANGELOG.md §144). */
export type AdminUsersPage = { total: number; page: number; pageSize: number; rows: AdminUserRow[] };
export type AdminUsersQuery = {
  q?: string;
  role?: "CLIENT" | "PROFESSIONAL" | "ADMIN";
  status?: "active" | "suspended" | "deleted" | "test";
  /** Solo professionisti di questa categoria o città (docs/CHANGELOG.md §368). */
  category?: string;
  city?: string;
  page?: number;
};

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

/** Contatori della home admin (docs/CHANGELOG.md §144). */
export type AdminOverview = {
  openReports: number;
  pendingAppeals: number;
  openMessages: number;
  pendingRefunds: number;
  openDisputes: number;
  newUsers7d: number;
  clients: number;
  professionals: number;
  suspendedUsers: number;
  hiddenLeads: number;
  openJobIssues: number;
  /** Ricorsi dei professionisti da decidere (docs/CHANGELOG.md §167). */
  jobIssueAppeals: number;
  /** Pagamenti online attivi (chiave Stripe presente). */
  paymentsEnabled: boolean;
  /** Saldi dei pagamenti online non pagati entro 7 giorni (§168). */
  unpaidBalances: number;
  /** Professionisti che hanno chiesto la verifica (docs/CHANGELOG.md §201). */
  verificationRequests: number;
  /** Zone con le richieste generali chiuse (docs/CHANGELOG.md §213). */
  closedGeneralRequestZones: number;
  /** Richieste di prima da seguire (§392) più quelle in attesa di un mestiere senza nessuno (docs/changelog/2026-11-17-richieste-in-attesa.md). */
  openProblemTakeovers: number;
  /** Contestazioni in banca a cui rispondere e la scadenza più vicina (docs/changelog/2026-10-28-stripe-prova.md). */
  bankDisputesToAnswer: number;
  nextBankDisputeDueBy: string | null;
  /** Nostre fatture scartate dallo SdI, da correggere e rimandare. */
  sdiRejectedInvoices: number;
  /** Recessi dall'abbonamento da decidere (docs/changelog/2026-11-26-recesso-abbonamento.md). */
  pendingSubscriptionWithdrawals?: number;
};

export type ModerationActionValue = "WARN" | "REQUEST_CORRECTION" | "HIDE_CONTENT" | "SUSPEND_PROFILE" | "SUSPEND_USER";

/** Pagina /segnalazioni: decisioni sui propri contenuti, aperta dall'email (docs/CHANGELOG.md §144, §319). */
export type MyContentReports = {
  received: {
    id: string;
    targetType: AdminContentReport["targetType"];
    action: ModerationActionValue | null;
    /** Codice di `MODERATION_GROUNDS`: legge o punto dei Termini violato (DSA art. 17 c. 3 lett. d-e). */
    ground: string | null;
    resolvedAt: string | null;
    resolutionNote: string | null;
    revertedAt: string | null;
    revertNote: string | null;
    appealText: string | null;
    appealedAt: string | null;
    appealRejectedAt: string | null;
    appealRejectNote: string | null;
  }[];
};

/** Rimborso / contestazione su un pagamento, vista admin (CLAUDE.md §88). */
type AdminJobPaymentRef = {
  id: string;
  amountEurCents?: number;
  booking: { id: string; scheduledAt?: string; professionalProfile: { id: string; businessName: string }; client?: { name: string | null; surname: string | null; deletedAt: string | null } };
};
export type AdminRefund = {
  id: string;
  amountEurCents: number;
  reason: string | null;
  status: "REQUESTED" | "APPROVED" | "PROCESSED" | "REJECTED";
  createdAt: string;
  processedAt: string | null;
  jobPayment: AdminJobPaymentRef;
};
export type AdminDispute = {
  id: string;
  reason: string;
  status: "OPEN" | "UNDER_REVIEW" | "RESOLVED_CLIENT" | "RESOLVED_PROFESSIONAL" | "CLOSED";
  resolutionNote: string | null;
  createdAt: string;
  resolvedAt: string | null;
  jobPayment: AdminJobPaymentRef;
};

/** Segnalazione contenuti (richiesta esplicita dell'utente, "Verbale di Conformità" — DSA art. 16), vista admin. */
export type AdminContentReport = {
  id: string;
  /** Decisioni già prese contro l'autore, solo per i casi da decidere: "Già avvisato N volte". */
  ownerHistory: { warnings: number; otherMeasures: number } | null;
  targetType: "PROFESSIONAL_PROFILE" | "REVIEW" | "GUIDED_REQUEST" | "CHAT_MESSAGE";
  targetId: string;
  targetLabel: string | null;
  /** Profilo professionista su cui è raggiungibile il contenuto segnalato (`null` per una recensione sul cliente, priva di pagina pubblica). */
  linkedProfessionalProfileId: string | null;
  /** Chat in Admin dove si trova il messaggio segnalato (solo CHAT_MESSAGE). */
  linkedChatPath?: string | null;
  reason: string;
  details: string | null;
  /** Chi segnala dice che il contenuto è illegale (DSA art. 16, docs/CHANGELOG.md §319). */
  claimsIllegal: boolean;
  goodFaithAt: string | null;
  /** Codice di `MODERATION_GROUNDS` scelto alla decisione. */
  ground: string | null;
  /** Foto/video allegati alla segnalazione (solo "Qualcosa è andato male" del professionista, §197). */
  photoUrls: string[];
  status: "OPEN" | "RESOLVED" | "DISMISSED";
  createdAt: string;
  resolvedAt: string | null;
  /** Motivazione scritta della decisione admin (DSA art. 17, "statement of reasons") — `null` finché non è ancora stata decisa, o per una decisione presa prima dell'introduzione di questo campo. */
  resolutionNote: string | null;
  /** Testo del contenuto segnalato (recensione, descrizione richiesta, bio profilo), per decidere senza aprirlo. */
  targetExcerpt: string | null;
  /** Misura applicata (docs/CHANGELOG.md §144). */
  action: ModerationActionValue | null;
  authoritiesNotifiedAt: string | null;
  revertedAt: string | null;
  revertNote: string | null;
  appealText: string | null;
  appealedAt: string | null;
  appealRejectedAt: string | null;
  appealRejectNote: string | null;
  reporterEmail: string | null;
  reporterName: string | null;
};

/** Messaggio dal form "Contatti" del footer, vista admin (richiesta esplicita dell'utente). */
/** Richiesta "eliminata" da un professionista: nascosta a lui, visibile in /admin (docs/CHANGELOG.md §143). */
/** Lavoro terminato visto dall'admin (docs/CHANGELOG.md §163). */
export type AdminCompletedJob = {
  bookingId: string;
  guidedRequestId: string | null;
  categoryLabel: string | null;
  city: string | null;
  description: string | null;
  scheduledAt: string;
  updatedAt: string;
  professional: { profileId: string; userId: string; businessName: string };
  client: { userId: string; name: string | null; accountDeleted: boolean };
  professionalCompleted: boolean;
  clientConfirmedAt: string | null;
  quoteMinEurCents: number | null;
  quoteMaxEurCents: number | null;
  finalAmountEurCents: number | null;
  finalItems: { name: string; priceEurCents: number; added: boolean }[];
  direction: "ABOVE" | "BELOW" | null;
  changeReason: string | null;
  professionalNote: string | null;
  clientNote: string | null;
  professionalPhotoUrls: string[];
  clientPhotoUrls: string[];
  /** Come è stato pagato il lavoro, in una riga (docs/CHANGELOG.md §239). */
  paymentLabel: string;
  /** Ricevuta o copia di cortesia preparata dal professionista, es. "Ricevuta n. 4/2026" (§380). */
  courtesyDocumentLabel: string | null;
};

/** Chat tra cliente e professionista vista dall'admin (docs/CHANGELOG.md §166). */
export type AdminConversation = {
  guidedRequestId: string;
  professionalProfileId: string;
  categoryLabel: string;
  city: string;
  clientUserId: string;
  clientName: string | null;
  professionalUserId: string;
  businessName: string;
  lastMessage: string;
  lastActor: string;
  lastMessageAt: string;
  messageCount: number;
};

export type AdminConversationDetail = Omit<AdminConversation, "lastMessage" | "lastActor" | "lastMessageAt" | "messageCount"> & {
  requestDescription: string;
  issue: { type: JobIssueType; status: JobIssueSummary["status"] } | null;
  events: { id: string; actor: "CLIENT" | "PROFESSIONAL" | "SYSTEM"; message: string; mediaUrls: string[]; hidden?: boolean; createdAt: string }[];
};

/** Segnalazione di un problema vista dall'admin (docs/CHANGELOG.md §164). */
export type AdminJobIssue = {
  issue: JobIssueSummary;
  bookingId: string;
  guidedRequestId: string | null;
  categoryLabel: string | null;
  city: string | null;
  requestDescription: string | null;
  scheduledAt: string;
  bookingStatus: string;
  professional: { profileId: string; userId: string; businessName: string; personName: string | null; upheldLast30Days: number; lateUnresolvedLastYear: number; demoted: boolean; blocked: boolean };
  client: { userId: string; name: string | null; accountDeleted: boolean };
  /** L'admin corrente ha deciso la segnalazione: non può decidere il ricorso. */
  decidedByMe: boolean;
  finalAmountEurCents: number | null;
  /** Pagato online e non ancora rimborsato; `null` col pagamento diretto. */
  refundableEurCents: number | null;
  /** Contestazione in banca aperta sul pagamento: decide la banca, il sito non rimborsa. */
  bankDisputeOpen: boolean;
  professionalCompletedAt: string | null;
  clientConfirmedAt: string | null;
  professionalCompletionNote: string | null;
  completionChangeReason: string | null;
  clientCompletionNote: string | null;
  professionalCompletionPhotoUrls: string[];
  clientCompletionPhotoUrls: string[];
  courtesyDocumentLabel: string | null;
};

/** Richiesta eliminata da un cliente, nell'area admin (docs/CHANGELOG.md §343). */
export type AdminClientDeletedRequest = {
  guidedRequestId: string;
  categoryLabel: string;
  city: string;
  description: string;
  clientName: string | null;
  clientAccountDeleted: boolean;
  reasonLabel: string | null;
  wasOpen: boolean;
  professionalsReached: number;
  quotes: number;
  messages: number;
  reports: number;
  openReports: number;
  requestCreatedAt: string;
  deletedAt: string;
  /** Quando si cancella davvero; `null` se resta perché segnalata. */
  purgeAt: string | null;
};

export type AdminHiddenLead = {
  leadId: string;
  guidedRequestId: string;
  professionalProfileId: string;
  businessName: string;
  clientName: string | null;
  clientAccountDeleted: boolean;
  categoryLabel: string;
  city: string;
  description: string;
  reason: string;
  requestCreatedAt: string;
  hiddenAt: string;
};

export type AdminContactMessage = {
  id: string;
  role: "CLIENT" | "PROFESSIONAL" | "OTHER" | "REPORT_ILLEGAL";
  email: string;
  content: string;
  resolved: boolean;
  createdAt: string;
};

export type CurrentUser = {
  id: string;
  phone: string | null;
  email: string | null;
  name: string | null;
  surname: string | null;
  role: "CLIENT" | "PROFESSIONAL" | "ADMIN";
  /**
   * Vero se l'account gestisce un profilo professionista, a prescindere dal
   * `role` corrente — un professionista promosso ad ADMIN mantiene il
   * proprio `ProfessionalProfile` (la promozione tocca solo `role`), quindi
   * questo resta `true` per lui mentre `role === "PROFESSIONAL"` da solo non
   * lo sarebbe più. Unica fonte di verità per mostrare/nascondere
   * dashboard/agenda/profilo pubblico: preferire sempre questo a
   * `role === "PROFESSIONAL"`.
   */
  isProfessional: boolean;
  /** Categorie (da 1 a 3) scelte da un professionista in registrazione, per precompilare il primo profilo (docs/CHANGELOG.md §217). */
  signupCategorySlugs?: string[];
  /** Aree di competenza di un ADMIN, combinabili (docs/CHANGELOG.md §145-§146); vuota per gli altri ruoli. */
  adminRoles?: ("SUPER" | "MODERATOR" | "FINANCE")[];
  /** Segnato "Account di prova" in Admin: il browser non viene contato (docs/CHANGELOG.md §395). */
  testAccount?: boolean;
  hasPassword: boolean;
  /** Immagine profilo dell'account (facoltativa), indipendente da ProfessionalProfile.imageUrl — richiesta esplicita dell'utente. */
  imageUrl: string | null;
  /** Nome attività (ProfessionalProfile.businessName), null per un account cliente o un professionista senza profilo ancora creato. */
  businessName: string | null;
  /** Id del profilo professionista (null come `businessName`), per riconoscere il proprio profilo pubblico (§400). */
  professionalProfileId?: string | null;
  /** Immagine profilo pubblica (ProfessionalProfile.imageUrl), null per un account cliente o un professionista senza immagine caricata. */
  businessImageUrl: string | null;
  /** Agenda vuota o senza disponibilità nei prossimi 7 giorni: avviso in "Oggi" e pallino su "Agenda" (null se va bene). */
  agendaAttention?: AgendaAttention | null;
  /**
   * Indirizzo di default dell'account (richiesta esplicita dell'utente:
   * usato per pre-compilare GuidedRequestForm quando si invia una richiesta
   * di preventivo, sempre modificabile per singola richiesta).
   */
  street: string | null;
  houseNumber: string | null;
  addressExtra: string | null;
  postalCode: string | null;
  city: string | null;
  province: string | null;
  /** Indirizzo email confermato dal link ricevuto (docs/CHANGELOG.md §178). */
  emailVerified: boolean;
  /** Vero quando l'API blocca le azioni principali finché l'email non è confermata. */
  emailVerificationRequired: boolean;
  /** Secondi prima di poter chiedere un nuovo codice di conferma (docs/CHANGELOG.md §243). */
  emailCodeResendInSeconds: number;
  /** Secondi di validità del codice in corso: 0 se scaduto, finito o mai mandato. */
  emailCodeValidForSeconds: number;
  /** Secondi di validità del pulsante nell'email di conferma: 0 se scaduto o mai mandato. */
  emailLinkValidForSeconds: number;
  /** Privato, P.IVA o azienda scelto in registrazione: precompila /dashboard/fiscale. */
  signupEntityType: ProfessionalEntityTypeValue | null;
  /** Menu laterale ridotto a icone scelto dalla persona; null = decide lo schermo (docs/CHANGELOG.md §334). */
  sidebarCollapsed?: boolean | null;
  /** Colonne dell'Elenco di "Richieste e lavori"; null = di serie (docs/changelog/2026-12-01-colonne-sul-conto.md). */
  requestListLayout?: RequestListLayout | null;
};

/** Recensione scritta dal cliente a un professionista, vista dal cliente stesso. */
export type SentReview = {
  id: string;
  rating: number;
  comment: string | null;
  mediaUrls: string[];
  createdAt: string;
  /** Nascosta da un admin dopo una segnalazione. */
  hidden: boolean;
  /** In controllo prima della pubblicazione (collaudo P-01). */
  held?: boolean;
  /** `null` se il professionista ha eliminato il profilo. */
  professionalProfileId: string | null;
  businessName: string;
  /** Risposta pubblica del professionista, se c'è. */
  professionalReply?: string | null;
  updatedAfterIssueAt?: string | null;
};

/** Recensione ricevuta dal professionista, nella sua pagina "Recensioni". */
export type ReceivedReview = {
  id: string;
  rating: number;
  comment: string | null;
  photoUrls: string[];
  createdAt: string;
  clientName: string;
  jobLabel: string | null;
  guidedRequestId: string | null;
  professionalReply: string | null;
  professionalRepliedAt: string | null;
  updatedAfterIssueAt: string | null;
  /** Nascosta da un admin: non la vede nessun altro. */
  hidden: boolean;
};

// ---------------------------------------------------------------------------
// MANOVIA — dati fiscali professionista, pagamenti lavoro, commissioni,
// DAC7, rimborsi, contestazioni (CLAUDE.md §88).
// ---------------------------------------------------------------------------

export type JobPaymentMethod = "MANOVIA" | "DIRECT";
export type JobPaymentStatus = "PENDING" | "AWAITING_CONFIRMATION" | "CONFIRMED" | "DISPUTED" | "REFUNDED" | "FAILED";

export type JobPayment = {
  id: string;
  bookingId: string;
  paymentMethod: JobPaymentMethod;
  status: JobPaymentStatus;
  grossAmountEurCents: number;
  platformFeeEurCents: number;
  netAmountEurCents: number;
  currency: string;
  directReportedAt: string | null;
  directConfirmedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type FiscalVerificationStatus = "UNVERIFIED" | "PENDING_VERIFICATION" | "VERIFIED" | "REJECTED" | "REQUIRES_UPDATE";

export type ProfessionalFiscalProfile = {
  id: string;
  professionalProfileId: string;
  entityType: "PRIVATE_INDIVIDUAL" | "SOLE_PROPRIETOR" | "BUSINESS" | null;
  fiscalFirstName: string | null;
  fiscalLastName: string | null;
  fiscalCodiceFiscale: string | null;
  dateOfBirth: string | null;
  placeOfBirth: string | null;
  countryOfBirth: string | null;
  businessName: string | null;
  legalForm: string | null;
  vatNumber: string | null;
  businessRegistrationNumber: string | null;
  leiCode: string | null;
  additionalEuStates: string[];
  taxResidenceCountry: string | null;
  foreignTin: string | null;
  fiscalIdIssuingCountry: string | null;
  registeredStreet: string | null;
  registeredHouseNumber: string | null;
  registeredCity: string | null;
  registeredPostalCode: string | null;
  registeredProvince: string | null;
  registeredCountry: string | null;
  verificationStatus: FiscalVerificationStatus;
  verificationNote: string | null;
  verifiedAt: string | null;
  fiscalDeclarationAcceptedAt: string | null;
  /** Dati minimi per essere pubblici compilati (docs/CHANGELOG.md §241). */
  fiscalDataCompleteAt: string | null;
  /** Applica l'IVA nelle sue fatture (chi ha la P.IVA come persona, docs/CHANGELOG.md §378). */
  chargesVat: boolean | null;
  sdiRecipientCode: string | null;
  pecEmail: string | null;
  accountantEmail: string | null;
  accountantStatementsAt: string | null;
  stripeConnectAccountId: string | null;
  stripeChargesEnabled: boolean;
  stripePayoutsEnabled: boolean;
  stripeRequirementsStatus: string | null;
  representative: { firstName: string; lastName: string; codiceFiscale: string | null; role: string | null } | null;
  /** Controlli all'Agenzia delle Entrate / Registro Imprese (Openapi, docs/CHANGELOG.md §253). */
  taxIdChecks?: TaxIdCheckView[];
};

export type AuditLogEntry = {
  id: string;
  entityType: string;
  entityId: string;
  fieldName: string | null;
  oldValue: string | null;
  newValue: string | null;
  changedByUserId: string | null;
  reason: string | null;
  createdAt: string;
};

export type AdminFiscalView = { businessName: string; fiscalProfile: ProfessionalFiscalProfile | null; auditLog: AuditLogEntry[] };

export type PlatformFeeRule = {
  id: string;
  name: string;
  percentageBasisPoints: number;
  fixedFeeEurCents: number;
  minFeeEurCents: number | null;
  maxFeeEurCents: number | null;
  categoryId: string | null;
  professionalProfileId: string | null;
  effectiveFrom: string;
  effectiveTo: string | null;
};

export type Dac7ReportingStatus = "OPEN" | "DATA_COLLECTION" | "VALIDATION" | "READY" | "EXPORTED" | "SUBMITTED" | "REJECTED" | "CORRECTED";

export type Dac7ReportingPeriod = {
  id: string;
  year: number;
  quarter: number | null;
  status: Dac7ReportingStatus;
  reportVersion: number;
  generatedAt: string | null;
  submittedAt: string | null;
  /** Importi cambiati dopo l'invio: da correggere (docs/CHANGELOG.md §247). */
  needsCorrectionAt: string | null;
  /** Protocollo della ricevuta dell'Agenzia delle Entrate (docs/changelog/2026-11-02-admin-protezioni.md). */
  submissionProtocol: string | null;
};

export type Dac7Record = {
  id: string;
  professionalProfileId: string;
  considerationEurCents: number;
  numberOfTransactions: number;
  feesWithheldEurCents: number;
  /** Di cui pagati direttamente e online (docs/CHANGELOG.md §246). */
  directConsiderationEurCents: number;
  onlineConsiderationEurCents: number;
  missingFiscalData: boolean;
  sellerNotifiedAt: string | null;
  /** Solo nel dettaglio admin (docs/CHANGELOG.md §247). */
  businessName?: string;
  missingIban?: boolean;
};

/** IBAN per la DAC7, sempre mascherato (docs/CHANGELOG.md §246). */
export type PayoutIbanView = {
  maskedIban: string;
  holderName: string;
  stripeCheck: PayoutIbanStripeCheck | null;
  stripeCheckedAt: string | null;
  updatedAt: string;
  /** Ultime 4 cifre del conto su Stripe, solo quando non corrisponde. */
  stripeLast4?: string | null;
};

export type PlatformDac7Settings = {
  id: string;
  sendingEntityIn: string | null;
  platformName: string | null;
  platformIdValue: string | null;
  platformIdType: string;
  transmittingCountry: string;
  receivingCountry: string;
  messageSequence: number;
};

export type AdminFinanceSummary = {
  revenueBySource: { source: string; totalEurCents: number }[];
  jobPaymentsByMethod: { method: JobPaymentMethod; count: number; totalGrossEurCents: number }[];
  jobPaymentsByStatus: { status: JobPaymentStatus; count: number }[];
};

// Menu "Statistiche" (richiesta esplicita dell'utente) — valore lordo dei
// lavori completati "sia dal cliente che dal professionista" (CLAUDE.md §99),
// distinto da AdminFinanceSummary (ricavo di piattaforma/commissione).
export type RevenueMonthlyPoint = {
  month: string;
  label: string;
  totalEurCents: number;
  jobCount: number;
};

export type RevenueAnalyticsSummary = {
  currentYearTotalEurCents: number;
  currentYearJobCount: number;
  currentMonthTotalEurCents: number;
  currentMonthJobCount: number;
  previousMonthTotalEurCents: number;
  monthOverMonthChangePercent: number | null;
  allTimeTotalEurCents: number;
  allTimeJobCount: number;
  monthlySeries: RevenueMonthlyPoint[];
};

/**
 * Errore di una risposta dell'API con il codice HTTP: serve a distinguere
 * "non esiste" (404) da "API non raggiungibile o in errore", che prima
 * finivano entrambi in una pagina vuota o "non trovata" (docs/CHANGELOG.md §284).
 */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** Codice che l'API aggiunge per alcuni casi, es. "ADMIN_2FA_REQUIRED" (docs/CHANGELOG.md §359). */
    readonly code?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * Frase per quando la chiamata all'API non arriva proprio (rete caduta, API che
 * si riavvia dopo un aggiornamento): prima la persona leggeva il messaggio
 * inglese del browser, "Failed to fetch"
 * (docs/changelog/2026-11-19-errore-di-rete-in-italiano.md).
 */
export const NETWORK_ERROR_MESSAGE =
  "Non riusciamo a collegarci al sito. Controlla la connessione e riprova: se il sito si sta aggiornando, bastano pochi secondi.";

/**
 * Rete caduta prima di aprire la pagina di pagamento di Stripe: nessun soldo è
 * stato chiesto, e la persona deve saperlo per non temere un doppio addebito.
 */
export const PAYMENT_NETWORK_ERROR_MESSAGE =
  "Non riusciamo a collegarci al sito. Nessun pagamento è partito: controlla la connessione e riprova tra pochi secondi.";

/**
 * Rete caduta mentre si accetta un preventivo: la risposta non è arrivata, ma
 * l'accettazione può essere andata. La pagina ricontrolla da sola.
 */
export const ACCEPT_NETWORK_ERROR_MESSAGE =
  "La connessione si è interrotta: controlliamo se il preventivo è stato accettato. Se tra un attimo lo vedi tra gli appuntamenti è tutto a posto, altrimenti riprova. Nessun pagamento è partito.";

/** Codice di `ApiError` per la chiamata che non è arrivata all'API (stato 0). */
export const NETWORK_ERROR_CODE = "NETWORK";

/** La chiamata non è arrivata all'API: si può riprovare, il server non ha risposto. */
export function isNetworkError(err: unknown): boolean {
  return err instanceof ApiError && err.status === 0 && err.code === NETWORK_ERROR_CODE;
}

function networkError(cause: unknown): ApiError {
  const error = new ApiError(NETWORK_ERROR_MESSAGE, 0, NETWORK_ERROR_CODE);
  (error as Error & { cause?: unknown }).cause = cause;
  return error;
}

/**
 * Il `fetch` del browser fallisce con un `TypeError` ("Failed to fetch",
 * "Load failed" su Safari, "NetworkError when attempting to fetch resource" su
 * Firefox) quando la rete o l'API non rispondono: diventa un `ApiError` con la
 * frase italiana. Un annullamento voluto (`AbortError`) resta com'è.
 */
async function fetchOrNetworkError(input: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(input, init);
  } catch (err) {
    throw err instanceof TypeError ? networkError(err) : err;
  }
}

/**
 * Ripete una volta, dopo `delayMs`, un'azione fallita perché la chiamata non è
 * arrivata all'API. Solo per azioni che si possono ripetere senza danni
 * (accesso; la registrazione gestisce da sé il caso dell'account già creato).
 */
export async function retryOnNetworkError<T>(action: () => Promise<T>, delayMs = 2000): Promise<T> {
  try {
    return await action();
  } catch (err) {
    if (!isNetworkError(err)) throw err;
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    return action();
  }
}

/** Parametri di una ricerca di professionisti, uguali per la lista, la pagina e i puntini. */
export type ProfessionalSearchQuery = {
  category?: string;
  city?: string;
  /** Quartiere o frazione scritti nel campo città: si misura da lì (docs/changelog/2026-12-09-ricerca-migliorie.md). */
  place?: string;
  q?: string;
  remote?: boolean;
  service?: string;
  excludeDemo?: boolean;
  track?: boolean;
  /** Dalla descrizione del problema: niente boost (docs/CHANGELOG.md §392). */
  merit?: boolean;
  /** Lavoro fuori dalle categorie: chi lo dichiara. */
  offers?: string;
  /** Descrizione del problema: prima chi ha quella prestazione. */
  problem?: string;
  /** Prestazione scelta dall'IA per quel problema (docs/changelog/2026-11-06-ia-conosce-i-servizi.md). */
  problemService?: string;
};

function searchQueryParams(params: ProfessionalSearchQuery): URLSearchParams {
  const query = new URLSearchParams();
  if (params.merit) query.set("merito", "1");
  if (params.offers) query.set("offre", params.offers);
  if (params.problem) query.set("problema", params.problem);
  if (params.problem && params.problemService) query.set("prestazione", params.problemService);
  if (params.category) query.set("category", params.category);
  if (params.city) query.set("city", params.city);
  if (params.city && params.place) query.set("luogo", params.place);
  if (params.q) query.set("q", params.q);
  // Nome di una prestazione, dalle voci di "Quanto costa in media" (docs/CHANGELOG.md §398).
  if (params.service) query.set("service", params.service);
  if (params.remote) query.set("remote", "1");
  if (params.excludeDemo) query.set("excludeDemo", "1");
  // Conta la ricerca per i lavori più cercati (docs/CHANGELOG.md §281): solo dalla pagina dei risultati, una volta.
  if (params.track) query.set("track", "1");
  return query;
}

function extractErrorCode(body: unknown): string | undefined {
  if (body && typeof body === "object" && typeof (body as Record<string, unknown>).code === "string") {
    return (body as Record<string, string>).code;
  }
  return undefined;
}

/** Stato della verifica in due passaggi dell'admin collegato (docs/CHANGELOG.md §359). */
export type AdminTwoFactorStatus = { enabled: boolean; verified: boolean; email: string | null };
export type AdminTwoFactorSetup = { secret: string; otpauthUrl: string; qrCode: string };

function extractErrorMessage(body: unknown, fallback: string): string {
  if (body && typeof body === "object") {
    const record = body as Record<string, unknown>;
    if (typeof record.message === "string") {
      return record.message;
    }
    if (record.fieldErrors && typeof record.fieldErrors === "object") {
      const firstError = Object.values(record.fieldErrors as Record<string, string[]>).flat()[0];
      if (firstError) return firstError;
    }
  }
  return fallback;
}

/**
 * Client tipizzato unico per chiamare apps/api da apps/web e apps/mobile —
 * niente logica di business duplicata nei due frontend (CLAUDE.md §3).
 */
export function createApiClient({ baseUrl: rawBaseUrl, deviceId, trafficSource, inviteCode, fromBoard, onFailure, extraHeaders }: ApiClientConfig) {
  // Senza barra finale: "https://api/" + "/path" darebbe "//path" e 404 (docs/changelog/2026-11-05-render-francoforte.md).
  // Ciclo e non una regex: CodeQL segnala /\/+$/ come lenta su tante barre.
  let baseUrl = rawBaseUrl;
  while (baseUrl.endsWith("/")) baseUrl = baseUrl.slice(0, -1);
  function deviceHeaders(): Record<string, string> {
    const id = deviceId?.();
    return id ? { "X-Device-Id": id } : {};
  }

  function reportFailure(init: RequestInit | undefined, path: string, status: number | null) {
    try {
      onFailure?.({ method: init?.method ?? "GET", path, status });
    } catch {
      // Contare un errore non deve mai cambiare l'errore che vede la persona.
    }
  }

  /**
   * Corpo della risposta: `null` se è vuoto (`/auth/me` di un account
   * eliminato, risposte senza dati) o non è JSON, come sempre. Una lettura
   * interrotta invece è un errore di rete e si rilancia: succede quando si
   * cambia pagina mentre la risposta arriva, e prima diventava `null`, cioè
   * "accesso non più valido", con il token cancellato dal browser
   * (docs/changelog/2026-11-10-accesso-perso-cambiando-pagina.md).
   */
  async function readBody(response: Response, init: RequestInit | undefined, path: string): Promise<unknown> {
    let text: string;
    try {
      text = await response.text();
    } catch (err) {
      reportFailure(init, path, null);
      throw err instanceof TypeError ? networkError(err) : err;
    }
    if (!text) return null;
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return null;
    }
  }

  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    // Le letture (GET) si riprovano da sole due volte, dopo 1,5 e 3 secondi, se l'API non
    // risponde o risponde 502/503/504: succede per pochi secondi quando Render riavvia il
    // servizio dopo un aggiornamento, e prima compariva "Non riusciamo a caricare le richieste"
    // (prova da utente nuovo, docs/changelog/2026-11-05-prova-utente-nuovo.md). Mai le scritture:
    // non si sa se la prima è arrivata.
    const canRetry = (init?.method ?? "GET").toUpperCase() === "GET";
    let response: Response;
    for (let attempt = 0; ; attempt++) {
      try {
        response = await fetchOrNetworkError(`${baseUrl}${path}`, {
          ...init,
          headers: {
            "Content-Type": "application/json",
            ...extraHeaders?.(),
            ...init?.headers,
          },
        });
        if (!(canRetry && attempt < 2 && [502, 503, 504].includes(response.status))) break;
      } catch (err) {
        if (!(canRetry && attempt < 2) || init?.signal?.aborted) {
          reportFailure(init, path, null);
          throw err;
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
    }

    const body = await readBody(response, init, path);

    if (!response.ok) {
      reportFailure(init, path, response.status);
      throw new ApiError(extractErrorMessage(body, `Richiesta API fallita: ${response.status} ${response.statusText}`), response.status, extractErrorCode(body));
    }

    return body as T;
  }

  /** Come `request`, ma un errore di rete dice la frase data (pagamenti, accettazione). */
  async function requestWithNetworkMessage<T>(message: string, path: string, init?: RequestInit): Promise<T> {
    try {
      return await request<T>(path, init);
    } catch (err) {
      if (isNetworkError(err)) throw new ApiError(message, 0, NETWORK_ERROR_CODE);
      throw err;
    }
  }

  /** Un file fatto dal server (i PDF dei documenti, docs/CHANGELOG.md §379), da salvare col browser. */
  async function downloadFile(path: string, token: string): Promise<Blob> {
    const response = await fetchOrNetworkError(`${baseUrl}${path}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new ApiError(extractErrorMessage(body, "Non riusciamo a preparare il PDF: riprova tra poco."), response.status, extractErrorCode(body));
    }
    return response.blob();
  }

  async function uploadFile<T>(path: string, token: string, file: Blob, fieldName: string): Promise<T> {
    const formData = new FormData();
    formData.append(fieldName, file);

    let response: Response;
    try {
      response = await fetchOrNetworkError(`${baseUrl}${path}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
    } catch (err) {
      reportFailure({ method: "POST" }, path, null);
      throw err;
    }

    const body = await readBody(response, { method: "POST" }, path);

    if (!response.ok) {
      reportFailure({ method: "POST" }, path, response.status);
      throw new ApiError(extractErrorMessage(body, `Richiesta API fallita: ${response.status} ${response.statusText}`), response.status);
    }

    return body as T;
  }

  /**
   * Come `uploadFile`, ma dice quanto manca (da 0 a 1) e si può fermare: `fetch`
   * non sa dire a che punto è un invio, `XMLHttpRequest` sì. Serve per i video
   * della richiesta di preventivo, che da telefono possono metterci un minuto
   * (docs/changelog/2026-11-18-video-che-carica-ancora.md). Un errore di rete ha
   * stato 0.
   */
  function uploadFileWithProgress<T>(
    path: string,
    token: string,
    file: Blob,
    fieldName: string,
    onProgress?: (fraction: number) => void,
    signal?: AbortSignal,
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const formData = new FormData();
      formData.append(fieldName, file);
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `${baseUrl}${path}`);
      xhr.setRequestHeader("Authorization", `Bearer ${token}`);
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) onProgress?.(Math.min(1, event.loaded / event.total));
      };
      xhr.onload = () => {
        let body: unknown = null;
        try {
          body = xhr.responseText ? (JSON.parse(xhr.responseText) as unknown) : null;
        } catch {
          body = null;
        }
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(body as T);
          return;
        }
        reportFailure({ method: "POST" }, path, xhr.status);
        reject(new ApiError(extractErrorMessage(body, `Caricamento non riuscito (${xhr.status}).`), xhr.status));
      };
      xhr.onerror = () => {
        reportFailure({ method: "POST" }, path, null);
        reject(new ApiError(NETWORK_ERROR_MESSAGE, 0, NETWORK_ERROR_CODE));
      };
      xhr.onabort = () => reject(new ApiError("Caricamento annullato.", 0, "ABORTED"));
      if (signal) {
        if (signal.aborted) {
          reject(new ApiError("Caricamento annullato.", 0, "ABORTED"));
          return;
        }
        signal.addEventListener("abort", () => xhr.abort(), { once: true });
      }
      xhr.send(formData);
    });
  }

  return {
    health: () => request<{ status: string }>("/health"),
    /** Funzioni attive sul server (docs/CHANGELOG.md §170): oggi solo il pagamento online dei lavori. */
    getFeatures: () => request<{ onlinePayments: boolean; jobStages?: boolean }>("/health/features"),
    getCategories: () => request<typeof PROFESSIONAL_CATEGORIES>("/categories"),
    /** Richieste per categoria, per mettere prima i lavori più cercati (docs/CHANGELOG.md §280). */
    /** "Lavori più cercati" in home: nomi dell'elenco suggerito, già in ordine. */
    getPopularJobs: () => request<PopularJobsResponse>("/popular-jobs"),
    /** Bacheca "Lavori cercati" (docs/changelog/2026-11-17-bacheca-lavori-cercati.md): schede anonime, 20 per pagina. */
    getRequestBoard: (trade: string, province?: string | null, page = 1) =>
      request<BoardPage>(
        `/request-board?mestiere=${encodeURIComponent(trade)}${province ? `&provincia=${encodeURIComponent(province)}` : ""}${page > 1 ? `&pagina=${page}` : ""}`,
        { cache: "no-store" },
      ),
    /** Mappa dei "Lavori cercati" (analisi/bacheca-mappa-piano.md): punti per comune e schede dell'area. */
    getRequestBoardMap: (filter: { trade?: string | null; timing?: string | null; bounds?: BoardMapBounds | null }) => {
      const params = new URLSearchParams();
      if (filter.trade) params.set("mestiere", filter.trade);
      if (filter.timing) params.set("quando", filter.timing);
      if (filter.bounds) {
        params.set("nord", filter.bounds.north.toFixed(3));
        params.set("sud", filter.bounds.south.toFixed(3));
        params.set("est", filter.bounds.east.toFixed(3));
        params.set("ovest", filter.bounds.west.toFixed(3));
      }
      const query = params.toString();
      return request<BoardMapResult>(`/request-board/map${query ? `?${query}` : ""}`, { cache: "no-store" });
    },
    /** Riquadro "Lavori cercati" nella pagina Oggi: richieste a cui il professionista può rispondere. */
    getBoardNearMe: (token: string) => request<BoardNearMe>("/request-board/near-me", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),
    /** Mestiere e provincia con almeno una scheda, per i link e per Google. */
    getRequestBoardSummary: () => request<BoardSummary>("/request-board/summary", { cache: "no-store" }),
    /** Richieste del mese per mestiere e provincia (null sotto le 10), per le pagine /cerca. */
    getRequestDemand: (category: string, province: string) =>
      request<{ count: number | null }>(`/request-board/demand?categoria=${encodeURIComponent(category)}&provincia=${encodeURIComponent(province)}`, { cache: "no-store" }),
    /** "Rispondi" dalla bacheca: la richiesta entra nell'elenco, o resta da parte finché il profilo non è visibile. */
    replyToBoardRequest: (token: string, requestId: string) =>
      request<BoardReplyResult>("/request-board/reply", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ requestId }) }),
    /** "Avvisami alla prima richiesta" su una pagina della bacheca vuota, senza account. */
    addBoardAlert: (input: BoardAlertInput) => request<{ ok: true }>("/request-board/alerts", { method: "POST", body: JSON.stringify(input) }),
    adminPopularJobs: (token: string) =>
      request<PopularJobsAdminView>("/admin/popular-jobs", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),
    adminAddPopularJob: (token: string, input: PopularJobInput) =>
      request<PopularJobsAdminView>("/admin/popular-jobs", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(input) }),
    adminRemovePopularJob: (token: string, service: string) =>
      request<PopularJobsAdminView>("/admin/popular-jobs/remove", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ service }) }),
    adminMovePopularJob: (token: string, input: MovePopularJobInput) =>
      request<PopularJobsAdminView>("/admin/popular-jobs/move", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(input) }),

    getCategoryPopularity: (city?: string) =>
      request<{ scope: "CITY" | "ALL"; counts: { slug: string; count: number }[] }>(
        `/categories/popular${city ? `?city=${encodeURIComponent(city)}` : ""}`,
      ),

    /** Professionisti visibili per categoria, per mettere prima i lavori più scelti (docs/changelog/2026-11-02-categorie-telefono.md). */
    getCategoryProfessionalCounts: (city?: string) =>
      request<{ scope: "CITY" | "ALL"; counts: { slug: string; count: number }[] }>(
        `/professionals/category-counts${city ? `?city=${encodeURIComponent(city)}` : ""}`,
        { cache: "no-store" },
      ),

    /**
     * Stream SSE in tempo reale (CTO — "socket.io vs websocket vs
     * alternative", scelta SSE). `EventSource` prende un URL grezzo, senza
     * header `Authorization`: prima si chiede con il token un biglietto
     * monouso da 60 secondi, poi lo si mette nell'indirizzo (docs/CHANGELOG.md §293).
     */
    realtimeTicket: (token: string) =>
      request<{ ticket: string }>("/realtime/ticket", { method: "POST", headers: { Authorization: `Bearer ${token}` } }),

    realtimeStreamUrl: (ticket: string) => `${baseUrl}/realtime/stream?ticket=${encodeURIComponent(ticket)}`,

    register: (
      email: string,
      password: string,
      name: string | undefined,
      role: "CLIENT" | "PROFESSIONAL" | undefined,
      acceptedLegalTerms: boolean,
      declaredAdult: boolean,
      turnstileToken?: string,
      categorySlugs?: string[],
      entityType?: ProfessionalEntityTypeValue,
    ) =>
      request<AuthResult>("/auth/register", {
        method: "POST",
        headers: deviceHeaders(),
        body: JSON.stringify({ email, password, name, role, acceptedLegalTerms, declaredAdult, turnstileToken, categorySlugs, entityType, signupSource: trafficSource?.(), inviteCode: inviteCode?.(), fromBoard: fromBoard?.() || undefined }),
      }),

    emailStatus: (email: string) =>
      request<{ status: EmailStatus }>("/auth/email-status", {
        method: "POST",
        body: JSON.stringify({ email }),
      }),

    login: (email: string, password: string) =>
      request<AuthResult>("/auth/login", {
        method: "POST",
        headers: deviceHeaders(),
        body: JSON.stringify({ email, password }),
      }),

    /** `nonce` firmato dal server per la pagina di accesso di Google: vale 30 minuti e una volta sola. */
    googleNonce: () => request<{ nonce: string }>("/auth/google/nonce", { method: "POST" }),

    /**
     * `createIfMissing` (default true): /accedi lo passa esplicitamente a
     * `false` per non iscrivere silenziosamente un account nuovo su
     * un'email mai registrata — vedi googleVerifySchema.
     */
    verifyGoogle: (
      idToken: string,
      role?: "CLIENT" | "PROFESSIONAL",
      createIfMissing?: boolean,
      acceptedLegalTerms?: boolean,
      declaredAdult?: boolean,
      categorySlugs?: string[],
      entityType?: ProfessionalEntityTypeValue,
    ) =>
      request<AuthResult>("/auth/google/verify", {
        method: "POST",
        headers: deviceHeaders(),
        body: JSON.stringify({ idToken, role, createIfMissing, acceptedLegalTerms, declaredAdult, categorySlugs, entityType, signupSource: trafficSource?.(), inviteCode: inviteCode?.(), fromBoard: fromBoard?.() || undefined }),
      }),

    /** Recupero password (docs/CHANGELOG.md §185): risponde sempre `success`, che l'account esista o no. */
    requestPasswordReset: (email: string, turnstileToken?: string) =>
      request<{ success: boolean }>("/auth/password-reset/request", { method: "POST", body: JSON.stringify({ email, turnstileToken }) }),

    /** Codice di 6 cifre della stessa email (§245): se è giusto dà il link per la nuova password. */
    exchangePasswordResetCode: (email: string, code: string) =>
      request<{ token: string }>("/auth/password-reset/code", { method: "POST", body: JSON.stringify({ email, code }) }),

    confirmPasswordReset: (token: string, password: string) =>
      request<AuthResult>("/auth/password-reset/confirm", { method: "POST", body: JSON.stringify({ token, password }) }),

    /** Pagina dei pulsanti "Ci sarò" e "Non posso più" dell'email del promemoria (link firmato, senza accesso). */
    getAppointmentReply: (token: string) => request<AppointmentReplyState>(`/booking-replies/${encodeURIComponent(token)}`),
    sendAppointmentReply: (token: string, action: AppointmentReplyAction) =>
      request<AppointmentReplyState>(`/booking-replies/${encodeURIComponent(token)}`, { method: "POST", body: JSON.stringify({ action }) }),

    /** "Non posso più": il cliente propone un'altra data per l'appuntamento fissato; il professionista accetta o rifiuta. */

    verifyEmail: (token: string) =>
      request<{ email: string; alreadyVerified: boolean }>("/auth/verify-email", { method: "POST", body: JSON.stringify({ token }) }),

    /** Codice di 6 cifre arrivato con l'email di conferma (docs/CHANGELOG.md §243). */
    verifyEmailCode: (token: string, code: string) =>
      request<{ email: string }>("/auth/verify-email/code", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ code }),
      }),

    resendVerificationEmail: (token: string) =>
      request<{ alreadyVerified: boolean }>("/auth/verify-email/resend", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }),

    me: (token: string) => request<CurrentUser | null>("/auth/me", { headers: { Authorization: `Bearer ${token}` } }),

    updateAccount: (token: string, input: UpdateAccountInput) =>
      request<CurrentUser>("/auth/me", {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    updatePreferences: (token: string, input: UpdatePreferencesInput) =>
      request<{ sidebarCollapsed: boolean | null; requestListLayout: RequestListLayout | null }>("/auth/me/preferences", {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    // `token`: il nuovo accesso per questo dispositivo, gli altri si chiudono (docs/CHANGELOG.md §292).
    changePassword: (token: string, input: ChangePasswordInput) =>
      request<{ success: boolean; token: string }>("/auth/change-password", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    // Gli altri dispositivi escono; `token` è il nuovo accesso per questo (docs/CHANGELOG.md §294).
    /** "Esci": chiude questo accesso anche sul server (controllo dell'08/11). `keepalive` perché la pagina può cambiare subito dopo. */
    logout: (token: string) =>
      request<{ success: boolean }>("/auth/logout", { method: "POST", keepalive: true, headers: { Authorization: `Bearer ${token}` } }),

    logoutOtherDevices: (token: string) =>
      request<{ token: string }>("/auth/logout-others", { method: "POST", headers: { Authorization: `Bearer ${token}` } }),

    /** Cosa resta aperto e cosa si annulla chiudendo l'account (collaudo B-01, P-06). */
    accountClosureCheck: (token: string) =>
      request<AccountClosureCheck>("/auth/me/closure-check", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    /** `reason`: motivo scelto da un elenco, facoltativo (docs/CHANGELOG.md §372). */
    deleteAccount: (token: string, reason?: ChurnReason) =>
      request<{ success: boolean }>("/auth/me", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ reason }),
      }),

    /**
     * Esportazione dei propri dati personali (diritto alla portabilità, art.
     * 20 GDPR) — forma libera (non tipizzata riga per riga qui: copre più
     * entità diverse, il consumatore lo scarica com'è senza doverne leggere
     * la struttura).
     */
    exportMyData: (token: string) =>
      request<Record<string, unknown>>("/auth/me/export", { headers: { Authorization: `Bearer ${token}` } }),
    /** Gli stessi dati in PDF leggibile (controllo pre-lancio 08/11, E4-09). */
    exportMyDataPdf: (token: string) => downloadFile("/auth/me/export/pdf", token),

    /** Immagine profilo dell'account (cliente o professionista) — indipendente da uploadMyProfessionalImage. */
    uploadMyAccountImage: (token: string, file: Blob) => uploadFile<{ imageUrl: string }>("/auth/me/image", token, file, "image"),

    saveProfessional: (token: string, professionalProfileId: string) =>
      request<{ saved: boolean }>(`/saved-professionals/${professionalProfileId}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }),

    unsaveProfessional: (token: string, professionalProfileId: string) =>
      request<{ saved: boolean }>(`/saved-professionals/${professionalProfileId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      }),

    mySavedProfessionals: (token: string) =>
      request<ProfessionalSearchResult[]>("/saved-professionals/me", { headers: { Authorization: `Bearer ${token}` } }),

    /** Campo "Città": più cercate e comuni con professionisti vicini per un lavoro (docs/CHANGELOG.md §383). */
    getCityHints: (category?: string) =>
      request<{ popular: string[]; covered: string[] }>(`/professionals/city-hints${category ? `?category=${encodeURIComponent(category)}` : ""}`),
    searchProfessionals: (params: ProfessionalSearchQuery = {}) => {
      const queryString = searchQueryParams(params).toString();
      // cache: "no-store" esplicito: senza questo, in Next.js il Data Cache
      // può mantenere in cache questa fetch indipendentemente da
      // `export const dynamic = "force-dynamic"` sulla pagina chiamante —
      // un professionista eliminato o modificato restava visibile in
      // ricerca anche dopo il fix della pagina, finché non si toccava
      // esplicitamente anche la fetch stessa.
      return request<ProfessionalSearchResult[]>(`/professionals/search${queryString ? `?${queryString}` : ""}`, {
        cache: "no-store",
      });
    },

    /**
     * Una pagina di risultati con filtri e ordine calcolati dall'API
     * (docs/changelog/2026-11-16-pagine-da-20.md). Con `bounds` la pagina
     * mostra chi sta nell'inquadratura della mappa.
     */
    // `pageQuery` arriva già pronto da `resultsPageQuery` di packages/shared:
    // il client non importa valori da shared, che porterebbero nel browser
    // tutto il pacchetto (zod e l'elenco dei comuni) a ogni pagina pubblica.
    searchProfessionalsPage: (params: ProfessionalSearchQuery, pageQuery: [string, string][]) => {
      const query = searchQueryParams(params);
      for (const [name, value] of pageQuery) query.set(name, value);
      return request<ProfessionalSearchPage>(`/professionals/search-page?${query.toString()}`, { cache: "no-store" });
    },

    /** Tutti i trovati come puntini leggeri per la mappa, con gli stessi filtri della pagina (`resultsPageQuery` senza pagina). */
    getProfessionalPins: (params: ProfessionalSearchQuery, filterQuery: [string, string][]) => {
      const query = searchQueryParams({ ...params, track: false });
      for (const [name, value] of filterQuery) query.set(name, value);
      return request<ProfessionalPin[]>(`/professionals/pins?${query.toString()}`, { cache: "no-store" });
    },

    /** "Nuovi profili" della home: pochi e leggeri (docs/changelog/2026-11-16-traffico-elevato.md). */
    getNewestProfessionals: (limit: number) =>
      request<ProfessionalNewestResult[]>(`/professionals/newest?limit=${encodeURIComponent(String(limit))}`, { cache: "no-store" }),

    /** Elenco leggero dei profili visibili, per la sitemap. */
    getProfessionalDirectory: () => request<ProfessionalDirectoryEntry[]>("/professionals/directory", { cache: "no-store" }),

    /** Micro-tool "Quanto costa in media" (homepage): prezzi veri per prestazione, mai un dato finto (docs/CHANGELOG.md §398). */
    getServicePriceIndex: () =>
      request<ServicePriceIndexEntry[]>(
        "/professionals/services/price-index",
        { cache: "no-store" },
      ),

    /** Prezzi veri della pagina "Quanto costa" di una categoria (docs/CHANGELOG.md §296); null sotto le soglie. */
    getCategoryPrices: (categorySlug: string, city?: string) =>
      request<CategoryPriceStats>(
        `/professionals/prices/${encodeURIComponent(categorySlug)}${city ? `?city=${encodeURIComponent(city)}` : ""}`,
        { cache: "no-store" },
      ),

    /** Conteggio reale di quante volte ogni lingua è già stata inserita da un professionista — alimenta l'elenco selezionabile in /dashboard/profilo. */
    getLanguagePopularity: () =>
      request<{ name: string; count: number }[]>("/professionals/languages/popular", { cache: "no-store" }),

    /** Riprova sociale reale per la home: ultime recensioni pubbliche (doppio cieco), mai dati finti. Con `place`, solo quel mestiere in quella città (pagine città, collaudo N-04). */
    getRecentReviews: (place?: { category: string; city: string }) =>
      request<
        {
          id: string;
          rating: number;
          comment: string | null;
          createdAt: string;
          /** Foto del cliente controllate da Haiku, solo immagini (docs/changelog/2026-11-19-foto-recensioni-in-home.md). Facoltativo: un'API non ancora aggiornata non lo manda. */
          photoUrls?: string[];
          clientName: string;
          professional: { id: string; businessName: string; categoryLabel: string; categorySlug: string; city: string; imageUrl: string | null };
        }[]
      >(`/reviews/recent${place ? `?${new URLSearchParams(place).toString()}` : ""}`, { cache: "no-store" }),

    getProfessional: (id: string) => request<ProfessionalDetail>(`/professionals/${id}`, { cache: "no-store" }),

    /** Conta una visita al profilo pubblico (docs/CHANGELOG.md §147); il token serve solo a non contare il proprietario. */
    recordProfileView: (id: string, token?: string | null, fromLink = false) =>
      request<{ ok: true }>(`/professionals/${id}/views`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        // Arrivato dal link personale: "N persone hanno aperto il tuo link" (docs/changelog/2026-11-09-passaparola.md).
        ...(fromLink ? { body: JSON.stringify({ fromLink: true }) } : {}),
      }),

    /** Numeri della Home "Oggi" del professionista (docs/CHANGELOG.md §147). */
    getMyInsights: (token: string) =>
      request<ProfessionalInsights>("/professionals/me/insights", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    getProfessionalAgenda: (id: string) =>
      request<ProfessionalAgenda>(`/professionals/${id}/agenda`, { cache: "no-store" }),

    getMyAvailability: (token: string) =>
      request<MyAvailability>("/professionals/me/availability", { headers: { Authorization: `Bearer ${token}` } }),

    upsertMyAvailability: (token: string, slots: AvailabilitySlotInput[]) =>
      request<MyAvailability>("/professionals/me/availability", {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ slots }),
      }),

    addAvailabilityException: (token: string, date: string) =>
      request<{ exceptionDates: string[] }>("/professionals/me/availability/exceptions", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ date }),
      }),

    removeAvailabilityException: (token: string, date: string) =>
      request<{ exceptionDates: string[] }>(`/professionals/me/availability/exceptions/${date}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      }),

    bookAgendaSlot: (token: string, professionalId: string, input: BookAgendaSlotInput) =>
      request<{ bookingId: string }>(`/professionals/${professionalId}/agenda/book`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    createGuidedRequest: (token: string, input: GuidedRequestInput) =>
      request<{
        guidedRequestId: string;
        matchedProfessionals: number;
        /** Una richiesta per categoria (docs/CHANGELOG.md §259). */
        requests: { guidedRequestId: string; categorySlug: string; matchedProfessionals: number }[];
      }>("/guided-requests", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    /** Indirizzo dell'ultima richiesta a domicilio del cliente, per precompilare. */
    lastGuidedRequestAddress: (token: string) =>
      request<{ address: LastRequestAddress | null }>("/guided-requests/me/last-address", {
        headers: { Authorization: `Bearer ${token}` },
      }),

    myGuidedRequests: (token: string) =>
      request<ClientGuidedRequest[]>("/guided-requests/me", { headers: { Authorization: `Bearer ${token}` } }),

    updateGuidedRequest: (token: string, id: string, input: GuidedRequestUpdateInput) =>
      request<{
        id: string;
        description: string;
        city: string;
        address: string | null;
        recipientName: string | null;
        recipientSurname: string | null;
        recipientPhone: string | null;
        houseNumber: string | null;
        addressExtra: string | null;
        postalCode: string | null;
        province: string | null;
        photoUrls: string[];
        preferredDate: string | null;
        preferredTimeSlot: string | null;
      }>(`/guided-requests/${id}`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    /** "Elimina richiesta": sparisce per il cliente, i professionisti la vedono ritirata (docs/CHANGELOG.md §343). */
    deleteGuidedRequest: (token: string, id: string, reason?: RequestWithdrawReason) =>
      request<null>(`/guided-requests/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ reason }),
      }),

    /** "Togli dai lavori cercati" (allowed false) o "Mostra in Lavori cercati" (true). */
    setGuidedRequestBoard: (token: string, id: string, allowed: boolean) =>
      request<null>(`/guided-requests/${id}/board`, { method: "PATCH", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ allowed }) }),
    /** "Annulla" pochi secondi dopo l'eliminazione. */
    restoreGuidedRequest: (token: string, id: string) =>
      request<null>(`/guided-requests/${id}/restore`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }),

    /** Stato personale della scheda (archivia, silenzia, letta/da leggere, promemoria) — cliente o professionista. */
    updateGuidedRequestMyState: (token: string, id: string, input: GuidedRequestUserStateInput) =>
      request<GuidedRequestMyState>(`/guided-requests/${id}/my-state`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    /** Stato aggregato (contattati/risposto/in attesa) di una richiesta guidata — CLAUDE.md §14. */
    guidedRequestStatus: (token: string, id: string) =>
      request<GuidedRequestStatusSummary>(`/guided-requests/${id}/status`, { headers: { Authorization: `Bearer ${token}` } }),

    /** Stato di tutte le richieste del cliente in una sola chiamata, per id. */
    myGuidedRequestStatuses: (token: string) =>
      request<Record<string, GuidedRequestStatusSummary>>("/guided-requests/me/statuses", { headers: { Authorization: `Bearer ${token}` } }),

    uploadGuidedRequestPhoto: (token: string, file: Blob) =>
      uploadFile<{ imageUrl: string }>("/guided-requests/photos", token, file, "image"),
    /**
     * Permesso firmato per mandare un video direttamente a Cloudinary
     * (docs/changelog/2026-11-18-video-che-carica-ancora.md). `forChat`: cartella della chat.
     * 503 se Cloudinary non è configurato: allora si carica dal nostro server.
     */
    getVideoUploadTicket: (token: string, forChat = false) =>
      request<{ uploadUrl: string; fields: Record<string, string> }>("/guided-requests/video-upload", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ forChat }),
      }),
    /** Allegato della chat con l'avanzamento da 0 a 1. */
    uploadTimelinePhotoWithProgress: (token: string, file: Blob, onProgress?: (fraction: number) => void, signal?: AbortSignal) =>
      uploadFileWithProgress<{ imageUrl: string }>("/guided-requests/timeline-photos", token, file, "image", onProgress, signal),
    /** Stesso caricamento, con l'avanzamento da 0 a 1 e la possibilità di fermarlo (video lunghi). */
    uploadGuidedRequestPhotoWithProgress: (token: string, file: Blob, onProgress?: (fraction: number) => void, signal?: AbortSignal) =>
      uploadFileWithProgress<{ imageUrl: string }>("/guided-requests/photos", token, file, "image", onProgress, signal),

    /**
     * Cronologia completa cliente↔professionista di una richiesta guidata
     * (richiesta esplicita dell'utente) — accessibile sia dal cliente
     * proprietario della richiesta sia dal professionista del thread
     * indicato (verificato server-side).
     */
    guidedRequestTimeline: (token: string, guidedRequestId: string, professionalProfileId: string) =>
      request<ConversationEvent[]>(
        `/guided-requests/${guidedRequestId}/timeline?professionalProfileId=${encodeURIComponent(professionalProfileId)}`,
        { headers: { Authorization: `Bearer ${token}` } },
      ),

    /** Aggiornamento scritto a mano (testo e/o foto/video) da cliente o professionista sulla cronologia. */
    addTimelineUpdate: (token: string, guidedRequestId: string, input: TimelineUpdateInput) =>
      request<ConversationEvent>(`/guided-requests/${guidedRequestId}/timeline`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    uploadTimelinePhoto: (token: string, file: Blob) =>
      uploadFile<{ imageUrl: string }>("/guided-requests/timeline-photos", token, file, "image"),

    /**
     * Scarica un allegato documento della chat (PDF/Word/Excel) tramite il
     * proxy del nostro stesso backend — mai un link diretto a Cloudinary,
     * cross-origine (bug reale segnalato dall'utente: "mi apre una pagina
     * web, invece deve farti scaricare direttamente il file", vedi
     * `apps/api/src/cloudinary/cloudinary.service.ts`,
     * `fetchAttachmentForDownload`). Il chiamante crea un URL `blob:` dal
     * risultato e lo scarica da lì — sempre trattato come "stessa origine"
     * da qualunque browser, a differenza di un URL Cloudinary diretto.
     */
    downloadTimelineAttachment: async (token: string, url: string): Promise<{ blob: Blob; filename: string }> => {
      const response = await fetchOrNetworkError(`${baseUrl}/guided-requests/timeline-photos/download?url=${encodeURIComponent(url)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(extractErrorMessage(body, "Download del file non riuscito."));
      }
      const blob = await response.blob();
      const disposition = response.headers.get("content-disposition") ?? "";
      const match = /filename="([^"]*)"/.exec(disposition);
      const filename = match?.[1] ? decodeURIComponent(match[1]) : "allegato";
      return { blob, filename };
    },

    /** Inbox "Chat" (richiesta esplicita dell'utente): tutti i thread a cui l'utente partecipa, con solo l'ultimo messaggio come anteprima. */
    myChatThreads: (token: string) => request<ChatThreadSummary[]>("/guided-requests/chat-threads", { headers: { Authorization: `Bearer ${token}` } }),

    /** Chat in cui il cliente aspetta la risposta del professionista, per "Ti stanno aspettando" in Oggi. */
    myChatsAwaitingReply: (token: string) =>
      request<ChatAwaitingReply[]>("/guided-requests/chat-threads/awaiting-reply", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    /** "Non serve risposta": la chat esce da Oggi finché il cliente non scrive di nuovo. */
    dismissChatAwaitingReply: (token: string, guidedRequestId: string) =>
      request<void>(`/guided-requests/${guidedRequestId}/no-reply-needed`, { method: "POST", headers: { Authorization: `Bearer ${token}` } }),

    /** Chat in cui il professionista aspetta la risposta del cliente, per "Tocca a te" in Le mie richieste. */
    myChatsAwaitingMyReply: (token: string) =>
      request<ClientChatToDo[]>("/guided-requests/chat-threads/awaiting-my-reply", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    /** "Non serve risposta" del cliente: la chat esce da "Tocca a te" finché il professionista non scrive di nuovo. */
    dismissChatAwaitingMyReply: (token: string, guidedRequestId: string, professionalProfileId: string) =>
      request<void>(`/guided-requests/${guidedRequestId}/chat/${professionalProfileId}/no-reply-needed`, { method: "POST", headers: { Authorization: `Bearer ${token}` } }),

    getMyProfessionalProfile: (token: string) =>
      request<MyProfessionalProfile | null>("/professionals/me", { headers: { Authorization: `Bearer ${token}` } }),

    /** Il proprio profilo come lo vedono i clienti, anche se non è ancora pubblico. */
    getMyProfilePreview: (token: string) =>
      request<MyProfilePreview | null>("/professionals/me/preview", { headers: { Authorization: `Bearer ${token}` } }),

    upsertMyProfessionalProfile: (token: string, input: ProfessionalProfileSelfInput) =>
      request<MyProfessionalProfile>("/professionals/me", {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    /** Raggio di ingaggio (standard/urgente, 1-25 km): salvato a parte dal resto del profilo, vedi EngagementRadiusMap. */
    /** "Metti in pausa" fino al giorno `until` (AAAA-MM-GG), `null` per riprendere (collaudo C-16). */
    setAway: (token: string, until: string | null) =>
      request<{ awayUntil: string | null }>("/professionals/me/away", {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ until }),
      }),

    updateEngagementRadius: (token: string, input: UpdateEngagementRadiusInput) =>
      request<{ engagementRadiusKm: number; urgentEngagementRadiusKm: number }>("/professionals/me/engagement-radius", {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    uploadMyProfessionalImage: (token: string, file: Blob) =>
      uploadFile<{ imageUrl: string }>("/professionals/me/image", token, file, "image"),

    /** Copertina caricata: controllata dall'IA prima di pubblicarla (docs/changelog/2026-11-13-copertina-profilo.md). */
    uploadMyCover: (token: string, file: Blob) =>
      uploadFile<{ coverImageUrl: string; coverPreset: null }>("/professionals/me/cover", token, file, "image"),

    /** Copertina pronta per mestiere, o null per non averne. */
    setMyCoverPreset: (token: string, preset: string | null) =>
      request<{ coverImageUrl: null; coverPreset: string | null }>("/professionals/me/cover", {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ preset }),
      }),

    uploadMyPortfolioPhoto: (token: string, file: Blob) =>
      uploadFile<{ imageUrl: string }>("/professionals/me/portfolio-photos", token, file, "image"),

    /** `recent`: senza lo storico (lavori finiti e fermi da più di 3 mesi), che si carica con `myLeadHistory`. */
    myLeads: (token: string, opts: { recent?: boolean } = {}) =>
      request<ProfessionalLead[]>(`/professionals/me/leads${opts.recent ? "?recenti=1" : ""}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    /** Storico di Richieste e lavori a pezzi (docs/changelog/2026-11-30-storico-a-pezzi.md); `take` 0 = solo il numero. */
    myLeadHistory: (token: string, opts: { before?: string | null; take?: number; guidedRequestId?: string } = {}) => {
      const params = new URLSearchParams();
      if (opts.before) params.set("prima", opts.before);
      if (opts.take !== undefined) params.set("quanti", String(opts.take));
      if (opts.guidedRequestId) params.set("richiesta", opts.guidedRequestId);
      const query = params.toString();
      return request<ProfessionalLeadHistoryPage>(`/professionals/me/leads/storico${query ? `?${query}` : ""}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
    },

    myProfessionalBookings: (token: string) =>
      request<ProfessionalBooking[]>("/professionals/me/bookings", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    /** Lavori presi al di fuori della piattaforma, inseriti a mano dal professionista nella propria agenda (richiesta esplicita dell'utente). */
    createExternalJob: (token: string, input: ExternalJobInput) =>
      request<ExternalJob>("/external-jobs", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    myExternalJobs: (token: string) =>
      request<ExternalJob[]>("/external-jobs/me", { headers: { Authorization: `Bearer ${token}` } }),

    updateExternalJob: (token: string, id: string, input: ExternalJobUpdateInput) =>
      request<ExternalJob>(`/external-jobs/${id}`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    updateExternalJobStatus: (token: string, id: string, status: "SCHEDULED" | "COMPLETED" | "CANCELED") =>
      request<ExternalJob>(`/external-jobs/${id}/status`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status }),
      }),

    deleteExternalJob: (token: string, id: string) =>
      request<void>(`/external-jobs/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      }),

    /** Rubrica "I miei clienti": clienti del sito e dei lavori aggiunti in agenda, con storico e nota. */
    myClients: (token: string) =>
      request<ProfessionalClient[]>("/professional-clients/me", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    /** Nota privata su un cliente della rubrica; vuota la toglie. */
    setClientNote: (token: string, clientKey: string, note: string) =>
      request<{ note: string | null }>("/professional-clients/me/note", {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ clientKey, note }),
      }),

    myAvailableSlots: (token: string) =>
      request<ProfessionalAvailableSlot[]>("/professionals/me/available-slots", { headers: { Authorization: `Bearer ${token}` } }),

    createQuote: (token: string, input: QuoteSelfInput) =>
      request<{ id: string; status: string }>("/quotes", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    /**
     * Accetta un preventivo: crea la prenotazione. L'indirizzo di lavoro
     * strutturato (destinatario, via, civico, CAP, provincia) non viene più
     * raccolto qui — arriva dalla GuidedRequest, compilata fin dall'invio
     * della richiesta (richiesta esplicita dell'utente). Con il metodo di
     * pagamento scelto dal cliente (§168).
     */
    acceptQuote: (token: string, quoteId: string, paymentMethod: JobPaymentChoice, invoiceRequest?: ClientInvoiceRequestInput, seen?: SeenCancellationTerms) =>
      requestWithNetworkMessage<{ bookingId: string | null; paymentMethod: JobPaymentChoice; checkoutUrl: string | null }>(ACCEPT_NETWORK_ERROR_MESSAGE, `/bookings/from-quote/${quoteId}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        // Cosa leggeva il cliente su annullare e acconto (docs/changelog/2026-11-13-annullare-pagina-aperta.md).
        body: JSON.stringify({ paymentMethod, invoiceRequest, ...(seen ? { seenCancellationPhase: seen.phase, seenTermsAt: seen.at } : {}) }),
      }),

    /** Fattura chiesta al professionista (docs/CHANGELOG.md §378): ultimi dati usati, per precompilare. */
    lastClientInvoiceRequest: (token: string) =>
      request<{ invoiceRequest: ClientInvoiceRequestView | null }>("/client-invoice-requests/last", {
        headers: { Authorization: `Bearer ${token}` },
      }),

    /** Chiede la fattura per un lavoro già accettato, o cambia i dati: il professionista viene avvisato. */
    saveClientInvoiceRequest: (token: string, quoteId: string, input: ClientInvoiceRequestInput) =>
      request<ClientInvoiceRequestView>(`/client-invoice-requests/${quoteId}`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    /** Il professionista segna come fatta la fattura chiesta dal cliente (o lo annulla). */
    markClientInvoiceDone: (token: string, bookingId: string, done: boolean) =>
      request<{ doneAt: string | null }>(`/client-invoice-requests/booking/${bookingId}/done`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ done }),
      }),

    removeClientInvoiceRequest: (token: string, quoteId: string) =>
      request<{ ok: true }>(`/client-invoice-requests/${quoteId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      }),

    // --- Fatture e documenti del professionista (docs/CHANGELOG.md §378) ---
    documentsOverview: (token: string) =>
      request<DocumentsOverview>("/documents", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    documentsInvoice: (token: string, id: string) =>
      request<PlatformInvoiceView>(`/documents/invoices/${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    /** La fattura elettronica (XML) come testo, da salvare. */
    documentsInvoiceXml: (token: string, id: string) =>
      request<{ fileName: string; xml: string }>(`/documents/invoices/${encodeURIComponent(id)}/xml`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    documentsInvoicePdf: (token: string, id: string) => downloadFile(`/documents/invoices/${encodeURIComponent(id)}/pdf`, token),

    documentsStatement: (token: string, month: string) =>
      request<MonthlyStatement>(`/documents/statements/${encodeURIComponent(month)}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    documentsStatementCsv: (token: string, month: string) =>
      request<{ fileName: string; csv: string }>(`/documents/statements/${encodeURIComponent(month)}/csv`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    documentsStatementPdf: (token: string, month: string) => downloadFile(`/documents/statements/${encodeURIComponent(month)}/pdf`, token),

    updateAccountant: (token: string, input: AccountantSettingsInput) =>
      request<{ email: string | null; enabled: boolean }>("/documents/accountant", { method: "PUT", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(input) }),

    courtesyCopy: (token: string, bookingId: string) =>
      request<CourtesyCopyView>(`/documents/courtesy/${encodeURIComponent(bookingId)}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    /** Quello che il professionista scrive sulla copia: numero e data della fattura, cliente, aliquota, ritenuta (collaudo del 29/10/2026). */
    saveCourtesyDetails: (token: string, bookingId: string, input: CourtesyDetailsInput) =>
      request<CourtesyCopyView>(`/documents/courtesy/${encodeURIComponent(bookingId)}/details`, { method: "PUT", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(input) }),

    courtesyCopyPdf: (token: string, bookingId: string) => downloadFile(`/documents/courtesy/${encodeURIComponent(bookingId)}/pdf`, token),
    /** Riepilogo dell'anno dei documenti dati ai clienti, per il commercialista (docs/CHANGELOG.md §382). */
    clientDocumentsYearPdf: (token: string, year: number) => downloadFile(`/documents/client-documents/${year}/pdf`, token),
    clientDocumentsYearCsv: (token: string, year: number) =>
      request<{ fileName: string; csv: string }>(`/documents/client-documents/${year}/csv`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),
    /** I documenti di un lavoro, dal menu della richiesta, per il professionista o il cliente (docs/CHANGELOG.md §386). */
    jobDocuments: (token: string, bookingId: string) =>
      request<JobDocumentsView>(`/documents/jobs/${encodeURIComponent(bookingId)}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),
    /** La copia del documento del professionista, per il cliente (§386). */
    jobDocumentCopyPdf: (token: string, bookingId: string) => downloadFile(`/documents/jobs/${encodeURIComponent(bookingId)}/copy/pdf`, token),
    /** Riepilogo dei pagamenti del lavoro, per il cliente (docs/changelog/2026-11-05-scheda-preventivo-semplice.md). */
    jobPaymentsPdf: (token: string, bookingId: string) => downloadFile(`/documents/jobs/${encodeURIComponent(bookingId)}/payments/pdf`, token),
    jobFeesPdf: (token: string, bookingId: string) => downloadFile(`/documents/jobs/${encodeURIComponent(bookingId)}/fees/pdf`, token),
    /** Il preventivo in PDF, per il cliente e per il professionista che l'ha mandato. */
    quotePdf: (token: string, quoteId: string) => downloadFile(`/documents/quotes/${encodeURIComponent(quoteId)}/pdf`, token),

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

    /** Checkout Stripe dell'acconto o del saldo di un lavoro pagato online. */
    jobPaymentCheckout: (token: string, bookingId: string, part: "deposit" | "balance") =>
      requestWithNetworkMessage<{ url: string | null }>(PAYMENT_NETWORK_ERROR_MESSAGE, `/bookings/${bookingId}/job-payment/checkout/${part}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }),

    /** Il cliente propone una data diversa per un preventivo ricevuto, tra le fasce libere dell'agenda del professionista. */
    proposeQuoteDate: (token: string, quoteId: string, input: ProposeQuoteDateInput) =>
      request<{ id: string; status: string; clientProposedDate: string | null; clientProposedEndDate: string | null; clientProposedNote: string | null }>(`/quotes/${quoteId}/propose-date`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    /**
     * Il professionista accetta la data proposta dal cliente. Su un appuntamento
     * già fissato lo sposta; prima dell'accettazione il preventivo torna da
     * accettare con quella data (`bookingId` null, collaudo 08/11, E1-02).
     */
    confirmProposedQuoteDate: (token: string, quoteId: string) =>
      request<{ bookingId: string | null }>(`/quotes/${quoteId}/confirm-proposed-date`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }),

    /** Il professionista rifiuta la data proposta dal cliente: il preventivo torna SENT con la data originale. */
    rejectProposedQuoteDate: (token: string, quoteId: string) =>
      request<{ id: string; status: string }>(`/quotes/${quoteId}/reject-proposed-date`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }),

    /** Il professionista modifica direttamente l'orario proposto dal cliente (invece di confermarlo/rifiutarlo), con una nota facoltativa. */
    counterProposeQuoteDate: (token: string, quoteId: string, input: ProposeQuoteDateInput) =>
      request<{ id: string; status: string; estimatedStartDate: string; estimatedEndDate: string | null }>(`/quotes/${quoteId}/counter-propose-date`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    /** Il cliente rifiuta interamente un preventivo ricevuto (oltre ad accettarlo), con una nota facoltativa per il professionista. */
    rejectQuote: (token: string, quoteId: string, input: RejectQuoteInput = {}) =>
      request<{ id: string; status: string }>(`/quotes/${quoteId}/reject`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    /** Il professionista ritira un preventivo già inviato, prima che il cliente lo accetti. */
    withdrawQuote: (token: string, quoteId: string) =>
      request<{ id: string; status: string }>(`/quotes/${quoteId}/withdraw`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }),

    /** Il professionista rifiuta una richiesta ricevuta prima di inviare un preventivo, con una nota facoltativa. */
    declineLead: (token: string, leadId: string, note?: string) =>
      request<void>(`/professionals/me/leads/${leadId}/decline`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ note }),
      }),

    /** Il professionista elimina dalla propria lista una richiesta scaduta o chiusa (nascosta, resta visibile agli admin). */
    deleteLead: (token: string, leadId: string) =>
      request<void>(`/professionals/me/leads/${leadId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      }),

    /** Nota privata del professionista su una richiesta ricevuta, mai vista dal cliente. */
    updateLeadNote: (token: string, leadId: string, note: string) =>
      request<{ leadId: string; professionalNote: string | null }>(`/professionals/me/leads/${leadId}/note`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ note }),
      }),

    /** Ritorno dalla pagina dell'acconto: se Stripe dice pagato, il lavoro nasce subito senza aspettare il webhook (collaudo 08/11, E3-06). */
    verifyQuoteDeposit: (token: string, quoteId: string) =>
      request<{ bookingId: string | null }>(`/bookings/from-quote/${encodeURIComponent(quoteId)}/verify-deposit`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }),

    /** Solo conferma o annullamento: il lavoro si chiude con `completeBooking` (collaudo 08/11, E1-03). */
    updateBookingStatus: (token: string, bookingId: string, status: "CONFIRMED" | "CANCELED") =>
      request<{ bookingId: string; status: string }>(`/bookings/${bookingId}/status`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status }),
      }),

    /** "Interrompi" un lavoro ricorrente, da cliente o professionista (docs/changelog/2026-11-09-lavori-ricorrenti.md). */
    stopRecurringJob: (token: string, seriesId: string) =>
      request<{ stoppedAt: string; canceledVisits: number }>(`/bookings/recurring/${seriesId}/stop`, { method: "POST", headers: { Authorization: `Bearer ${token}` } }),

    cancelMyBooking: (token: string, bookingId: string) =>
      request<{ bookingId: string; status: string }>(`/bookings/${bookingId}/cancel`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
      }),

    /** Riapre una prenotazione annullata — disponibile a entrambe le parti. */
    reopenBooking: (token: string, bookingId: string) =>
      request<{ bookingId: string; status: string }>(`/bookings/${bookingId}/reopen`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
      }),

    /** Risposta alla richiesta di riaprire un appuntamento annullato (collaudo F-08). */
    answerReopenBooking: (token: string, bookingId: string, accept: boolean) =>
      request<{ bookingId: string; status: string }>(`/bookings/${bookingId}/reopen/${accept ? "accept" : "decline"}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }),

    /** Il professionista segnala un "Lavoro accettato" come terminato, con l'importo preciso. */
    completeBooking: (token: string, bookingId: string, input: CompleteBookingInput) =>
      request<{ bookingId: string; status: string; finalAmountEurCents: number }>(`/bookings/${bookingId}/complete`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    /** "Lavoro terminato" prima del giorno fissato: chiede al cliente di confermare (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md). */
    askEarlyCompletion: (token: string, bookingId: string) =>
      request<{ bookingId: string }>(`/bookings/${bookingId}/ask-early-completion`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
      }),

    /** Il cliente conferma dal proprio lato che il lavoro è terminato (richiesta esplicita dell'utente: "servono i completed da entrambi"), con foto facoltative. */
    clientConfirmComplete: (token: string, bookingId: string, input: ClientConfirmCompleteInput) =>
      request<{ bookingId: string }>(`/bookings/${bookingId}/client-confirm-complete`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    /** Il professionista annulla un intervento già confermato, con una nota facoltativa per il cliente. */
    cancelBookingByProfessional: (token: string, bookingId: string, input: CancelBookingByProfessionalInput) =>
      request<{ bookingId: string; status: string }>(`/bookings/${bookingId}/cancel-by-professional`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    /** Nota privata del professionista su una prenotazione (mai vista dal cliente). */
    updateBookingNote: (token: string, bookingId: string, input: UpdateBookingNoteInput) =>
      request<{ bookingId: string; professionalNote: string | null }>(`/bookings/${bookingId}/note`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    /** Link per una consulenza video (Meet/Zoom/ecc.) su una prenotazione, visibile al cliente. */
    updateBookingMeetingLink: (token: string, bookingId: string, input: UpdateBookingMeetingLinkInput) =>
      request<{ bookingId: string; meetingLink: string | null }>(`/bookings/${bookingId}/meeting-link`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    /** "Aggiungi al calendario" del cliente (docs/CHANGELOG.md §346): link di Google Calendar e link firmato al file .ics sul sito. */
    bookingCalendar: (token: string, bookingId: string) =>
      request<{ googleUrl: string | null; icsUrl: string | null }>(`/bookings/${bookingId}/calendar`, { headers: { Authorization: `Bearer ${token}` } }),

    /** "Sto arrivando" (docs/CHANGELOG.md §288): avvisa il cliente, una volta sola. */
    notifyOnTheWay: (token: string, bookingId: string) =>
      request<{ bookingId: string; onTheWayAt: string }>(`/bookings/${bookingId}/on-the-way`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }),

    /** "No, solo per oggi" in un lavoro su più giorni: il cliente sa che si continua domani (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md). */
    markBookingDayDone: (token: string, bookingId: string, log: { note?: string; photoUrls?: string[] } = {}) =>
      request<{ bookingId: string; dayDoneAt: string; nextDay: string; nextTime: string }>(`/bookings/${bookingId}/day-done`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ note: log.note || undefined, photoUrls: log.photoUrls ?? [] }),
      }),

    /** Il cliente chiede di interrompere un lavoro su più giorni (docs/changelog/2026-12-09-lavori-piu-giorni-interrompere.md). */
    requestBookingInterrupt: (token: string, bookingId: string, note?: string) =>
      request<{ bookingId: string; interruptRequestedAt: string }>(`/bookings/${bookingId}/interrupt-request`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(note ? { note } : {}),
      }),

    /** "Domani non ci sono": il cliente chiede di saltare un giorno del lavoro (docs/changelog/2026-12-09-lavori-piu-giorni-promemoria-ogni-giorno.md). */
    requestBookingSkipDay: (token: string, bookingId: string, date: string, note?: string) =>
      request<{ bookingId: string; skipDayRequestedFor: string }>(`/bookings/${bookingId}/skip-day-request`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(note ? { date, note } : { date }),
      }),

    /** Il professionista sposta in fondo il giorno chiesto dal cliente, o gli serve. */
    answerBookingSkipDay: (token: string, bookingId: string, accept: boolean) =>
      request<{ bookingId: string; scheduledEndAt: string | null }>(`/bookings/${bookingId}/skip-day-answer`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ accept }),
      }),

    /** "Aggiungi al lavoro": il professionista propone una voce con il prezzo (docs/changelog/2026-12-10-lavori-aggiungi-al-lavoro.md). */
    proposeBookingExtraItem: (token: string, bookingId: string, name: string, priceEurCents: number, photoUrls: string[] = []) =>
      request<BookingExtraItem>(`/bookings/${bookingId}/extra-items`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name, priceEurCents, photoUrls }),
      }),

    /** Il professionista ritira una voce a cui il cliente non ha ancora risposto. */
    withdrawBookingExtraItem: (token: string, bookingId: string, itemId: string) =>
      request<BookingExtraItem>(`/bookings/${bookingId}/extra-items/${itemId}/withdraw`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }),

    /** Il cliente accetta o rifiuta la voce aggiunta al lavoro. */
    answerBookingExtraItem: (token: string, bookingId: string, itemId: string, accept: boolean) =>
      request<BookingExtraItem>(`/bookings/${bookingId}/extra-items/${itemId}/answer`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ accept }),
      }),

    /** Pagamento a tappe (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md): "Tappa finita" del professionista. */
    markJobStageDone: (token: string, bookingId: string, stageId: string) =>
      request<JobStage>(`/bookings/${bookingId}/stages/${stageId}/done`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }),
    /** Il cliente conferma la tappa (parte l'addebito) o dice cosa manca. */
    answerJobStage: (token: string, bookingId: string, stageId: string, answer: { accept: boolean; note?: string }) =>
      request<JobStage & { paid: boolean }>(`/bookings/${bookingId}/stages/${stageId}/answer`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(answer),
      }),
    /** Tappa che la carta non ha pagato: pagina di pagamento Stripe. */
    createJobStageCheckout: (token: string, bookingId: string, stageId: string) =>
      requestWithNetworkMessage<{ url: string | null }>(PAYMENT_NETWORK_ERROR_MESSAGE, `/bookings/${bookingId}/job-payment/stages/${stageId}/checkout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }),

    /** "Serve un giorno in più" dall'ultimo giorno del lavoro: il cliente accetta o rifiuta (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md). */
    proposeExtraDay: (token: string, bookingId: string, days = 1) =>
      request<{ bookingId: string; end: string }>(`/quotes/bookings/${bookingId}/extra-day`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ days }),
      }),

    // Ora indicativa di arrivo dei lavori di domani, da "Oggi" (docs/changelog/2026-11-11-fasce-ampie.md).
    updateBookingArrivalTime: (token: string, bookingId: string, arrivalTime: string | null) =>
      request<{ bookingId: string; arrivalTime: string | null }>(`/bookings/${bookingId}/arrival-time`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ arrivalTime }),
      }),

    // Strumenti della nuova agenda (docs/CHANGELOG.md §288).
    agendaWeekTemplate: (token: string) => request<AgendaWeekTemplateState>("/agenda/week-template", { headers: { Authorization: `Bearer ${token}` } }),
    /** "I lavori di più giorni occupano i miei orari" (docs/changelog/2026-12-10-lavori-piu-giorni-agenda-occupata.md). */
    setAgendaMultiDayBlocks: (token: string, enabled: boolean) =>
      request<{ multiDayBlocks: boolean }>("/agenda/multi-day-blocks", { method: "PUT", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ enabled }) }),
    saveAgendaWeekTemplate: (token: string, template: AgendaWeekTemplate, applyToManual: boolean | string[] = false) =>
      request<AgendaWeekTemplateState>("/agenda/week-template", { method: "PUT", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ template, applyToManual }) }),
    /** Giorni cambiati a mano che la settimana nuova cambierebbe, prima di salvarla (docs/changelog/2026-11-10-eccezioni-settimana.md). */
    previewAgendaWeekTemplate: (token: string, template: AgendaWeekTemplate, month: string | null = null) =>
      request<WeekTemplatePreview>("/agenda/week-template/preview", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ template, month }) }),
    saveAgendaWeekTemplateForMonth: (token: string, template: AgendaWeekTemplate, month: string, applyToManual: boolean | string[] = false) =>
      request<AgendaWeekTemplateState>("/agenda/week-template/month", {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ month, template, applyToManual }),
      }),
    keepAgendaStarterHours: (token: string) =>
      request<AgendaWeekTemplateState>("/agenda/week-template/starter/keep", { method: "POST", headers: { Authorization: `Bearer ${token}` } }),
    agendaOnlineSlots: (token: string) => request<{ count: number }>("/agenda/online-slots", { headers: { Authorization: `Bearer ${token}` } }),
    removeAgendaOnlineSlots: (token: string) =>
      request<{ count: number }>("/agenda/online-slots/remove", { method: "POST", headers: { Authorization: `Bearer ${token}` } }),
    enableAgendaOnline: (token: string) =>
      request<{ online: true }>("/agenda/online/enable", { method: "POST", headers: { Authorization: `Bearer ${token}` } }),
    agendaWeather: (token: string) => request<WeatherDayAlert[]>("/agenda/weather", { headers: { Authorization: `Bearer ${token}` } }),
    agendaDaysAhead: (token: string) => request<DayAhead[]>("/agenda/days-ahead", { headers: { Authorization: `Bearer ${token}` } }),
    agendaZoneDemand: (token: string) => request<ZoneDemand>("/agenda/zone-demand", { headers: { Authorization: `Bearer ${token}` } }),
    /** `skip`: chiavi delle tappe tolte dal giro (caselle per fascia). */
    agendaDayRoute: (token: string, date: string, skip: string[] = []) =>
      request<DayRoute>(`/agenda/route?date=${encodeURIComponent(date)}${skip.length > 0 ? `&skip=${encodeURIComponent(skip.join(","))}` : ""}`, { headers: { Authorization: `Bearer ${token}` } }),
    calendarFeedStatus: (token: string) => request<CalendarFeedStatus>("/agenda/calendar-feed", { headers: { Authorization: `Bearer ${token}` } }),
    enableCalendarFeed: (token: string) => request<CalendarFeedStatus>("/agenda/calendar-feed", { method: "POST", headers: { Authorization: `Bearer ${token}` } }),
    disableCalendarFeed: (token: string) => request<CalendarFeedStatus>("/agenda/calendar-feed", { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }),
    /** Indirizzo del calendario collegato, da dare a Google o all'iPhone. */
    calendarFeedUrl: (feedToken: string) => `${baseUrl}/calendar/${feedToken}.ics`,

    myClientBookings: (token: string) =>
      request<ClientBooking[]>("/bookings/me", { headers: { Authorization: `Bearer ${token}` } }),

    /** Il cliente segnala che il professionista non si è presentato (una segnalazione come le altre, §164). */
    reportBookingNoShow: (token: string, bookingId: string) =>
      request<{ bookingId: string; issueId: string; status: string }>(`/bookings/${bookingId}/report-no-show`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
      }),

    /** Il cliente elimina dalla propria lista una prenotazione il cui professionista ha eliminato l'account. */
    deleteBooking: (token: string, bookingId: string) =>
      request<void>(`/bookings/${bookingId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      }),

    /** Foto/video del lavoro terminato, sia lato professionista che cliente (richiesta esplicita dell'utente). */
    uploadBookingCompletionPhoto: (token: string, file: Blob) =>
      uploadFile<{ imageUrl: string }>("/bookings/completion-photos", token, file, "image"),

    /** `showcase`: ok a mostrare le foto di fine lavoro in "Lavori fatti" (spento se non indicato). */
    createReview: (token: string, input: Omit<ReviewInput, "showcase"> & { showcase?: boolean }) =>
      request<{ id: string; held?: boolean }>("/reviews", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    /** Aggiornamento una volta sola, dopo una segnalazione a lavoro chiuso senza accordo. */
    updateReview: (token: string, reviewId: string, input: ReviewUpdateInput) =>
      request<{ id: string }>(`/reviews/${reviewId}`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    /** Il cliente toglie o rimette le foto del lavoro da "Lavori fatti" sul profilo del professionista. */
    setReviewShowcase: (token: string, reviewId: string, showcase: boolean) =>
      request<{ showcase: boolean }>(`/reviews/${reviewId}/showcase`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ showcase }),
      }),

    /** Risposta pubblica del professionista a una recensione, scritta o modificata. */
    replyToReview: (token: string, reviewId: string, reply: string) =>
      request<{ id: string }>(`/reviews/${reviewId}/reply`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ reply }),
      }),

    uploadReviewPhoto: (token: string, file: Blob) => uploadFile<{ imageUrl: string }>("/reviews/photos", token, file, "image"),

    /** Recensioni scritte dal cliente ai professionisti (scheda "Inviate", docs/CHANGELOG.md §180). */
    mySentReviews: (token: string) => request<SentReview[]>("/reviews/me", { headers: { Authorization: `Bearer ${token}` } }),

    /** Recensioni ricevute dal professionista, per rispondere. */
    receivedReviews: (token: string) =>
      request<ReceivedReview[]>("/reviews/received", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    /** "Il tuo link": link personale, QR e clienti arrivati da lì (docs/changelog/2026-11-08-canale-del-professionista.md). */
    getMyPersonalLink: (token: string) =>
      request<MyPersonalLink>("/professionals/me/personal-link", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    /** Dal codice di `/p/<codice>` al profilo da aprire. */
    resolvePersonalLink: (code: string) =>
      request<{ id: string; businessName: string; city: string | null; rating: number | null; reviewCount: number }>(`/professionals/link/${encodeURIComponent(code)}`, { cache: "no-store" }),

    /** Chi ha mandato un invito "Porta un collega" o di un partner (docs/changelog/2026-11-09-passaparola.md). */
    resolveInvite: (code: string) => request<InviteSender>(`/professionals/invite/${encodeURIComponent(code)}`, { cache: "no-store" }),

    getMySubscription: (token: string) =>
      request<MySubscription>("/professionals/me/subscription", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    /** Recesso entro 14 giorni (docs/changelog/2026-11-26-recesso-abbonamento.md): null se non si può chiedere. */
    getSubscriptionWithdrawal: (token: string) =>
      request<{ withdrawal: SubscriptionWithdrawalOption | null }>("/professionals/me/subscription/withdrawal", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),
    requestSubscriptionWithdrawal: (token: string, reason?: string) =>
      request<{ withdrawal: SubscriptionWithdrawalOption }>("/professionals/me/subscription/withdrawal", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ reason: reason || undefined }),
      }),

    /** Scelta o passaggio di livello; `interval` conta solo per un abbonamento nuovo (il passaggio tiene il rinnovo scelto). */
    createSubscriptionCheckout: (token: string, plan: SubscriptionTier, interval?: BillingInterval) =>
      requestWithNetworkMessage<SubscriptionCheckoutResult>(PAYMENT_NETWORK_ERROR_MESSAGE, "/billing/subscription/checkout", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ plan, interval }),
      }),

    /** Annulla il rinnovo automatico (resta attivo fino alla scadenza) o lo riattiva. */
    setSubscriptionRenewal: (token: string, renew: boolean, reason?: ChurnReason) =>
      request<{ ok: true }>(`/billing/subscription/${renew ? "resume" : "cancel"}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(renew ? {} : { reason }),
      }),

    /** Mesi gratis dell'offerta attiva e posti dell'offerta di lancio (pubblico, §363): etichetta del piano in registrazione. */
    launchOffer: () => request<LaunchOffer>("/subscriptions/founders"),

    /** "Torna a Base" da Plus o Pro alla scadenza, con i mesi gratis in attesa (docs/changelog/2026-10-29-offerta-mesi-gratis.md). */
    setSubscriptionReturnToBase: (token: string, on: boolean) =>
      request<{ ok: true }>("/billing/subscription/return-to-base", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ on }),
      }),

    /** Customer Portal di Stripe: carta e fatture di abbonamento e boost. */
    /** Carta dell'abbonamento: marca, ultime 4 cifre e scadenza (null senza carta). */
    getSavedCard: (token: string) =>
      request<{ card: { brand: string; last4: string; expMonth: number; expYear: number; wallet: string | null } | null }>("/billing/card", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }),
    createBillingPortal: (token: string) =>
      request<{ url: string }>("/billing/portal", { method: "POST", headers: { Authorization: `Bearer ${token}` } }),

    createBoostCheckout: (token: string, type: "BOOST_LOCALE" | "BADGE_REPUTAZIONE" | "STORIA_SUCCESSO") =>
      requestWithNetworkMessage<{ url: string | null }>(PAYMENT_NETWORK_ERROR_MESSAGE, "/billing/boost/checkout", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ type }),
      }),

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
    /** Richieste generali aperte per questa categoria in questa città (docs/CHANGELOG.md §211). */
    generalRequestAvailability: (categorySlug?: string, city?: string) => {
      const params = new URLSearchParams();
      if (categorySlug) params.set("categoria", categorySlug);
      if (city?.trim()) params.set("citta", city.trim());
      return request<GeneralRequestAvailability>(`/general-requests/availability?${params.toString()}`, { cache: "no-store" });
    },
    /** A quanti professionisti arriverebbe la richiesta, senza e con "Urgente" (docs/CHANGELOG.md §344). */
    guidedRequestReach: (input: {
      categorySlugs: string[];
      city?: string;
      serviceMode?: string;
      professionalProfileId?: string;
      /** Punto dell'indirizzo scelto, arrotondato a ~100 m: conta da lì e non dal centro del comune. */
      point?: { lat: number; lon: number } | null;
    }) => {
      const params = new URLSearchParams({ categoria: input.categorySlugs.join(",") });
      if (input.city?.trim()) params.set("citta", input.city.trim());
      if (input.point && input.city?.trim()) {
        params.set("lat", input.point.lat.toFixed(3));
        params.set("lon", input.point.lon.toFixed(3));
      }
      if (input.serviceMode) params.set("modalita", input.serviceMode);
      if (input.professionalProfileId) params.set("professionista", input.professionalProfileId);
      return request<GuidedRequestReach>(`/guided-requests/reach?${params.toString()}`, { cache: "no-store" });
    },
    adminWhatsApp: (token: string, month?: string) =>
      request<WhatsAppAdminSummary>(`/admin/whatsapp${month ? `?month=${encodeURIComponent(month)}` : ""}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    adminUrgencyMetrics: (token: string) =>
      request<UrgencyMetrics>("/admin/urgency-metrics", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),
    /** Dal problema scritto ai mestieri (docs/CHANGELOG.md §392). */
    matchProblem: (input: ProblemMatchRequest) =>
      request<ProblemMatchResult>("/problem-match", { method: "POST", body: JSON.stringify(input), cache: "no-store" }),
    /** "Segnala un errore" sotto la proposta dell'IA (docs/changelog/2026-11-13-segnala-risposta-ia.md). */
    reportProblemMatch: (input: ProblemReportInput) =>
      request<{ ok: true }>("/problem-match/report", { method: "POST", body: JSON.stringify(input), cache: "no-store" }),
    /** Se la ricerca con foto è accesa (docs/changelog/2026-11-13-ricerca-con-foto.md). */
    getPhotoSearchStatus: () => request<{ enabled: boolean }>("/problem-match/photo", { cache: "no-store" }),
    /** Foto del problema (già rimpicciolita) con il testo facoltativo: l'IA dice cosa si vede, la foto non si salva. */
    analyzeProblemPhoto: async (photo: Blob, input: { description?: string; city?: string; turnstileToken?: string }): Promise<ProblemPhotoResult> => {
      const path = "/problem-match/photo";
      const formData = new FormData();
      formData.append("image", photo, "foto.jpg");
      if (input.description?.trim()) formData.append("description", input.description.trim());
      if (input.city?.trim()) formData.append("city", input.city.trim());
      if (input.turnstileToken) formData.append("turnstileToken", input.turnstileToken);
      let response: Response;
      try {
        response = await fetchOrNetworkError(`${baseUrl}${path}`, { method: "POST", body: formData });
      } catch (err) {
        reportFailure({ method: "POST" }, path, null);
        throw err;
      }
      const body = await readBody(response, { method: "POST" }, path);
      if (!response.ok) {
        reportFailure({ method: "POST" }, path, response.status);
        throw new ApiError(extractErrorMessage(body, "Non riusciamo a leggere la foto: scrivi il problema con parole tue."), response.status);
      }
      return body as ProblemPhotoResult;
    },
    /**
     * "Scatta dal telefono" (docs/changelog/2026-11-16-scatta-dal-telefono.md): il computer
     * apre un codice QR, il telefono manda la foto, il computer la prende.
     */
    /** `maxPhotos`: quante foto può mandare il telefono (1-10, docs/changelog/2026-11-17-piu-foto-dal-telefono.md). */
    createPhotoHandoff: (maxPhotos = 1) =>
      request<{ code: string; key: string; url: string; qrSvg: string; maxPhotos: number; expiresAt: string }>("/photo-handoff", {
        method: "POST",
        body: JSON.stringify({ maxPhotos }),
        cache: "no-store",
      }),
    openPhotoHandoff: (code: string) =>
      request<{ status: "opened" | "sent" | "expired"; sent: number; max: number }>(`/photo-handoff/${encodeURIComponent(code)}/open`, {
        method: "POST",
        cache: "no-store",
      }),
    sendPhotoHandoff: async (code: string, photo: Blob): Promise<{ sent: number; max: number }> => {
      const path = `/photo-handoff/${encodeURIComponent(code)}/photo`;
      const formData = new FormData();
      formData.append("image", photo, "foto.jpg");
      let response: Response;
      try {
        response = await fetchOrNetworkError(`${baseUrl}${path}`, { method: "POST", body: formData });
      } catch (err) {
        reportFailure({ method: "POST" }, path, null);
        throw err;
      }
      if (!response.ok) {
        const body = await readBody(response, { method: "POST" }, path);
        reportFailure({ method: "POST" }, path, response.status);
        throw new ApiError(extractErrorMessage(body, "Non riusciamo a mandare la foto. Riprova."), response.status);
      }
      const body = (await readBody(response, { method: "POST" }, path)) as { sent?: number; max?: number };
      return { sent: body?.sent ?? 1, max: body?.max ?? 1 };
    },
    /** Una foto se è arrivata (ognuna una volta sola), altrimenti a che punto è il telefono; "done" quando le ha prese tutte. */
    takePhotoHandoff: async (
      code: string,
      key: string,
    ): Promise<{ status: "waiting" | "opened" | "expired" | "done" } | { status: "sent"; photo: Blob }> => {
      const path = `/photo-handoff/${encodeURIComponent(code)}/take`;
      const response = await fetchOrNetworkError(`${baseUrl}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key }),
        cache: "no-store",
      });
      if (!response.ok) throw new ApiError(`Richiesta API fallita: ${response.status}`, response.status);
      if ((response.headers.get("content-type") ?? "").startsWith("image/")) return { status: "sent", photo: await response.blob() };
      return (await response.json()) as { status: "waiting" | "opened" | "expired" | "done" };
    },
    /** Il computer toglie una foto arrivata: il posto torna libero per il telefono (docs/changelog/2026-11-18-foto-dal-telefono-anteprime.md). */
    releasePhotoHandoff: (code: string, key: string) =>
      request<{ sent: number; max: number }>(`/photo-handoff/${encodeURIComponent(code)}/release`, {
        method: "POST",
        body: JSON.stringify({ key }),
        cache: "no-store",
      }),
    cancelPhotoHandoff: (code: string, key: string) =>
      fetch(`${baseUrl}/photo-handoff/${encodeURIComponent(code)}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key }),
        keepalive: true,
      }).then(
        () => undefined,
        () => undefined,
      ),
    /** Frasi d'esempio della home (docs/changelog/2026-11-03-luci-che-accelerano.md). */
    getProblemExamples: () => request<ProblemExamplesResponse>("/problem-match/examples"),
    adminProblemExamples: (token: string) =>
      request<{ custom: boolean; examples: ProblemExample[] }>("/admin/problem-match/examples", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }),
    adminAddProblemExample: (token: string, text: string) =>
      request<ProblemExample>("/admin/problem-match/examples", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ text }) }),
    adminRemoveProblemExample: (token: string, text: string) =>
      request<{ ok: true }>("/admin/problem-match/examples/remove", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ text }) }),
    createProblemTakeover: (token: string, input: ProblemTakeoverInput) =>
      request<{ id: string }>("/problem-match/takeover", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(input) }),
    adminProblemMatch: (token: string, filter?: string) =>
      request<ProblemMatchAdminOverview>(`/admin/problem-match${filter ? `?filtro=${encodeURIComponent(filter)}` : ""}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }),
    adminTeachProblemWord: (token: string, input: TeachProblemWordInput) =>
      request<ProblemWordAdmin>("/admin/problem-match/words", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(input) }),
    adminForgetProblemWord: (token: string, id: string) =>
      request<void>(`/admin/problem-match/words/${encodeURIComponent(id)}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }),
    /** Prestazioni standard aggiunte dall'admin (§388), da unire a `POPULAR_SERVICES`. */
    standardServices: () => request<StandardServicesByCategory>("/service-names/standard", { cache: "no-store" }),
    /** Prestazioni più cercate dai clienti per mestiere, in ordine (docs/changelog/2026-11-17-prestazioni-veloci.md). */
    searchedServices: (token: string) =>
      request<StandardServicesByCategory>("/service-names/searched", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),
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
    /** Richieste in attesa dei mestieri scritti dal professionista, vicino alla sua città (solo mestiere e numero). */
    waitingRequestsNearby: (token: string, city: string, text: string) =>
      request<{ trade: string; count: number }[]>(`/guided-requests/waiting-nearby?${new URLSearchParams({ citta: city, testo: text }).toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }),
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
    /** Suggerimenti di indirizzo (Italia) chiesti a Google dal nostro server (docs/CHANGELOG.md §264). */
    /** Se i suggerimenti di indirizzo funzionano, senza chiamare Google (docs/CHANGELOG.md §324). */
    addressStatus: () => request<{ available: boolean }>("/address/status", { cache: "no-store" }),
    addressSuggestions: (params: { q: string; session: string; latitude?: number; longitude?: number }) => {
      const query = new URLSearchParams({ q: params.q, session: params.session });
      if (params.latitude !== undefined && params.longitude !== undefined) {
        query.set("lat", String(params.latitude));
        query.set("lng", String(params.longitude));
      }
      return request<AddressSuggestion[]>(`/address/suggestions?${query.toString()}`, { cache: "no-store" });
    },
    /**
     * Indirizzo dell'immagine fissa della mappa preparata dal nostro server
     * (docs/CHANGELOG.md §265), per chi non ha accettato i servizi Google.
     */
    staticMapUrl: (spec: {
      width: number;
      height: number;
      markers: [number, number][];
      center?: [number, number];
      zoom?: number;
      radiiKm?: number[];
    }) => {
      const point = ([lat, lng]: [number, number]) => `${lat.toFixed(5)},${lng.toFixed(5)}`;
      const query = new URLSearchParams({ size: `${Math.round(spec.width)}x${Math.round(spec.height)}` });
      if (spec.markers.length > 0) query.set("m", spec.markers.slice(0, 60).map(point).join(";"));
      if (spec.center) query.set("c", point(spec.center));
      if (spec.zoom !== undefined) query.set("z", String(spec.zoom));
      if (spec.radiiKm?.length) query.set("r", spec.radiiKm.join(","));
      return `${baseUrl}/maps/static?${query.toString()}`;
    },
    /** Dettagli dell'indirizzo scelto: coordinate e pezzi (via, civico, CAP, comune, provincia). */
    /** CAP di via e civico; `null` se non si trova (§357). */
    addressPostalCode: (params: { street: string; houseNumber: string; city: string }) =>
      request<{ postalCode: string | null }>(
        `/address/postal-code?${new URLSearchParams({ street: params.street, number: params.houseNumber, city: params.city }).toString()}`,
        { cache: "no-store" },
      ),
    /** Il CAP è della città? `null` se non si sa (§357). */
    addressPostalCodeCheck: (params: { postalCode: string; city: string }) =>
      request<{ matches: boolean | null }>(`/address/postal-code/check?${new URLSearchParams(params).toString()}`, { cache: "no-store" }),
    /** Comune di un quartiere o di una frazione scritti nel campo città, `null` se non si sa (docs/changelog/2026-12-02-nomi-dei-comuni.md). */
    placeComune: (q: string) => request<{ comune: string | null }>(`/places/comune?${new URLSearchParams({ q }).toString()}`, { cache: "no-store" }),
    addressPlace: (id: string, session: string) =>
      request<AddressPlace>(`/address/place/${encodeURIComponent(id)}?session=${encodeURIComponent(session)}`, { cache: "no-store" }),
    /** Stato dei tre passi: dati fiscali, controllo Agenzia delle Entrate, documento e selfie (docs/CHANGELOG.md §253). */
    myVerificationStatus: (token: string) =>
      request<MyVerificationStatus>("/professionals/me/verification", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),
    /** Avvia la verifica di documento e selfie: torna il link della pagina del fornitore. */
    startIdentityVerification: (token: string) =>
      request<{ url: string | null; standby: boolean }>("/professionals/me/verification/identity", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ biometricConsent: true }),
      }),
    /** Azienda: link da mandare al legale rappresentante, che fa la verifica dal suo telefono (collaudo E-03). */
    createRepresentativeVerificationLink: (token: string) =>
      request<{ url: string; expiresAt: string; name: string }>("/professionals/me/verification/representative-link", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }),
    /** Pagina del legale rappresentante, aperta dal link firmato: senza accesso. */
    representativeVerificationStatus: (linkToken: string) =>
      request<RepresentativeVerificationView>(`/identity-verification/representative/${encodeURIComponent(linkToken)}`, { cache: "no-store" }),
    startRepresentativeVerification: (linkToken: string) =>
      request<{ url: string | null; standby: boolean }>(`/identity-verification/representative/${encodeURIComponent(linkToken)}/start`, {
        method: "POST",
        body: JSON.stringify({ biometricConsent: true }),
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
    getProfileInvite: (code: string) => request<ProfileInvitePreview>(`/auth/invite/${encodeURIComponent(code)}`, { cache: "no-store" }),
    acceptProfileInvite: (input: AcceptProfileInviteInput) =>
      request<AuthResult>("/auth/invite/accept", { method: "POST", body: JSON.stringify(input) }),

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

    /** Le mie segnalazioni e le decisioni sui miei contenuti (pagina /segnalazioni). */
    getMyContentReports: (token: string) =>
      request<MyContentReports>("/reports/mine", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    /** Contesta una decisione su un proprio contenuto (reclamo interno, DSA art. 20). */
    appealContentReport: (token: string, id: string, text: string) =>
      request<{ id: string; appealedAt: string }>(`/reports/${id}/appeal`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ text }),
      }),

    /** Segnalare un profilo/recensione come illecito o inappropriato (richiesta esplicita dell'utente, "Verbale di Conformità" — notice-and-action, DSA art. 16). */
    createContentReport: (token: string, input: CreateContentReportInput) =>
      request<{ id: string }>("/reports", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    /** Form "Contatti" del footer (richiesta esplicita dell'utente). `website`: honeypot anti-spam. */
    sendContactMessage: (input: ContactMessageInput) =>
      request<{ ok: true }>("/contact", {
        method: "POST",
        body: JSON.stringify(input),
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
    adminListJobIssues: (token: string, view: "open" | "chat" | "appeals" | "closed", q = "") =>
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

    /** Il professionista risponde alla richiesta di informazioni (72 ore). */
    answerJobIssueInfo: (token: string, bookingId: string, response: string) =>
      request<{ bookingId: string }>(`/bookings/${bookingId}/issue/info`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ response }),
      }),

    /** Il cliente risponde alla richiesta di informazioni del nostro team (72 ore). */
    answerJobIssueClientInfo: (token: string, bookingId: string, response: string, photoUrls: string[] = []) =>
      request<{ bookingId: string }>(`/bookings/${bookingId}/issue/client-info`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ response, photoUrls }),
      }),

    /** Ricorso del professionista entro 30 giorni da una decisione accolta. */
    appealJobIssue: (token: string, bookingId: string, text: string) =>
      request<{ bookingId: string }>(`/bookings/${bookingId}/issue/appeal`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ text }),
      }),

    /** Mancata presentazione accolta: stessa richiesta inviata ad altri professionisti. */
    redispatchJobIssue: (token: string, bookingId: string) =>
      request<{ guidedRequestId: string }>(`/bookings/${bookingId}/issue/redispatch`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }),

    reportJobIssue: (token: string, bookingId: string, input: ReportJobIssueInput) =>
      request<{ id: string; status: string }>(`/bookings/${bookingId}/issue`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    /** Il professionista segnala un problema sull'intervento (§197). */
    /** Spiegazione e foto del professionista su una contestazione in banca. */
    saveBankDisputeNote: (token: string, bookingId: string, input: BankDisputeProNoteInput) =>
      request<ProfessionalBankDispute>(`/bookings/${encodeURIComponent(bookingId)}/job-payment/bank-dispute-note`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    reportProfessionalJobProblem: (token: string, bookingId: string, input: ReportProfessionalJobProblemInput) =>
      request<{ id: string }>(`/bookings/${bookingId}/professional-problem`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    closeJobIssueChat: (token: string, bookingId: string, outcome: "RESOLVED" | "ESCALATE") =>
      request<{ bookingId: string; status: string }>(`/bookings/${bookingId}/issue/chat-outcome`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ outcome }),
      }),

    /** Rimborso proposto dal professionista in chat (collaudo F-03). */
    offerJobIssueRefund: (token: string, bookingId: string, amountEurCents: number) =>
      request<{ bookingId: string; refundOfferEurCents: number }>(`/bookings/${bookingId}/issue/refund-offer`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ amountEurCents }),
      }),

    acceptJobIssueRefund: (token: string, bookingId: string) =>
      request<{ bookingId: string; status: string; agreedRefundEurCents: number }>(`/bookings/${bookingId}/issue/accept-refund`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }),

    respondToJobIssue: (token: string, bookingId: string, input: JobIssueResponseInput) =>
      request<{ bookingId: string }>(`/bookings/${bookingId}/issue/response`, {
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

    /** Numeri reali della piattaforma (richiesta esplicita dell'utente, "social proof" in homepage) — mai finti. */
    /** `reviewCount`/`averageRating` facoltativi: un'API non ancora aggiornata non li manda. */
    platformStats: () => request<{ totalUsers: number; totalProfessionals: number; reviewCount?: number; averageRating?: number | null }>("/stats/platform", { cache: "no-store" }),

    /** Conteggio notifiche non lette, per il numeretto badge nell'header (CLAUDE.md §13). */
    unreadNotificationsCount: (token: string) =>
      request<{ count: number }>("/notifications/unread-count", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    /** Contenuto delle notifiche non lette (tipo/payload), per il popup "toast" all'arrivo di un nuovo evento. */
    unreadNotifications: (token: string) =>
      request<{ id: string; type: string; payload: unknown; createdAt: string }[]>("/notifications/unread", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }),

    /** Segna tutte le notifiche dell'utente come lette — chiamato all'apertura di /dashboard o /le-mie-richieste. */
    markNotificationsRead: (token: string) =>
      request<void>("/notifications/mark-all-read", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      }),

    /** Cronologia completa (lette + non lette), per il pulsante a campanella nell'header. */
    /** Preferenze di notifica per argomento e canale (docs/CHANGELOG.md §152). */
    notificationPreferences: (token: string) =>
      request<NotificationPreferences>("/notifications/preferences", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    updateNotificationPreferences: (token: string, prefs: NotificationPreferences) =>
      request<NotificationPreferences>("/notifications/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(prefs),
      }),

    /** Promemoria su WhatsApp: numero confermato e interruttore (docs/changelog/2026-10-28-promemoria-whatsapp.md). */
    whatsAppStatus: (token: string) => request<WhatsAppStatus>("/whatsapp/me", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    sendWhatsAppCode: (token: string) =>
      request<WhatsAppStatus>("/whatsapp/me/code", { method: "POST", headers: { Authorization: `Bearer ${token}` } }),

    confirmWhatsAppCode: (token: string, code: string) =>
      request<WhatsAppStatus>("/whatsapp/me/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ code }),
      }),

    setWhatsAppEnabled: (token: string, enabled: boolean) =>
      request<WhatsAppStatus>(enabled ? "/whatsapp/me/enable" : "/whatsapp/me/disable", { method: "POST", headers: { Authorization: `Bearer ${token}` } }),

    /** "Non ricevere più email come questa" dal link dell'email, senza accedere (docs/changelog/2026-10-29-notifiche-email-riassunto-e-notte.md). */
    notificationEmailOff: (token: string, off?: boolean) =>
      request<{ label: string; off: boolean }>("/notifications/email-off", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, off }),
      }),

    notificationHistory: (token: string) =>
      request<{ id: string; type: string; payload: unknown; createdAt: string; readAt: string | null }[]>("/notifications/history", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      }),

    /** Elimina una singola notifica dalla cronologia (swipe o pulsante nel dropdown della campanella). */
    deleteNotification: (token: string, id: string) =>
      request<void>(`/notifications/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      }),

    /** Elimina tutte le notifiche in un colpo. */
    deleteAllNotifications: (token: string) =>
      request<void>("/notifications", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      }),

    // -------------------------------------------------------------------
    // MANOVIA — dati fiscali, pagamento del lavoro, commissioni, DAC7,
    // rimborsi, contestazioni (CLAUDE.md §88).
    // -------------------------------------------------------------------

    myFiscalProfile: (token: string) =>
      request<ProfessionalFiscalProfile | null>("/professionals/me/fiscal-profile", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    updateMyFiscalProfile: (token: string, input: ProfessionalFiscalProfileInput) =>
      request<ProfessionalFiscalProfile>("/professionals/me/fiscal-profile", {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    /** Onboarding Stripe Connect (gated — vedi CLAUDE.md §88): torna l'URL Stripe a cui reindirizzare, o lancia un errore chiaro se non configurato. */
    createStripeConnectLink: (token: string) =>
      request<{ url: string }>("/professionals/me/fiscal-profile/stripe-connect", { method: "POST", headers: { Authorization: `Bearer ${token}` } }),
    /** Accesso alla Dashboard Express di Stripe del professionista (accrediti, bonifici, IBAN). */
    createStripeDashboardLink: (token: string) =>
      request<{ url: string }>("/professionals/me/fiscal-profile/stripe-dashboard", { method: "POST", headers: { Authorization: `Bearer ${token}` } }),

    myPayoutIban: (token: string) =>
      request<PayoutIbanView | null>("/professionals/me/payout-iban", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    saveMyPayoutIban: (token: string, input: PayoutIbanInput) =>
      request<PayoutIbanView>("/professionals/me/payout-iban", { method: "PUT", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(input) }),

    myDac7Summary: (token: string) =>
      request<{ years: Dac7YearSummary[]; maskedIban: string | null }>("/professionals/me/dac7", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    myDac7Pdf: (token: string, year: number) => downloadFile(`/professionals/me/dac7/${year}/pdf`, token),

    adminFiscalProfile: (token: string, professionalProfileId: string) =>
      request<AdminFiscalView>(`/admin/professionals/${professionalProfileId}/fiscal`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    adminSetFiscalVerification: (token: string, professionalProfileId: string, input: SetFiscalVerificationInput) =>
      request<ProfessionalFiscalProfile>(`/admin/professionals/${professionalProfileId}/fiscal/verification`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    /** Pagamenti online del professionista per stato del bonifico (docs/CHANGELOG.md §249). */
    professionalPayoutSummary: (token: string) =>
      request<ProfessionalPayoutTotals>("/professionals/me/online-payments/summary", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    bookingJobPayment: (token: string, bookingId: string) =>
      request<JobPaymentSummary | null>(`/bookings/${bookingId}/job-payment`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),



    requestJobRefund: (token: string, bookingId: string, input: RequestRefundInput) =>
      request<{ id: string }>(`/bookings/${bookingId}/job-payment/refund`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
      }),

    openJobDispute: (token: string, bookingId: string, input: OpenDisputeInput) =>
      request<{ id: string }>(`/bookings/${bookingId}/job-payment/dispute`, {
        method: "POST",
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

    // Stesse forme (RevenueAnalyticsSummary), scoped ai soli lavori del
    // professionista autenticato — CLAUDE.md §103.
    myRevenueAnalytics: (token: string) =>
      request<RevenueAnalyticsSummary>("/professionals/me/revenue-analytics", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    /** Statistiche sul periodo scelto (date "YYYY-MM-DD"), docs/CHANGELOG.md §149. */
    myProfessionalStats: (token: string, from: string, to: string) =>
      request<ProfessionalStats>(`/professionals/me/stats?from=${from}&to=${to}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    /** Entrate e uscite dell'anno (docs/changelog/2026-11-19-entrate-e-uscite.md). */
    cashbook: (token: string, year: number) =>
      request<CashbookOverview>(`/cashbook/${year}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    cashbookYearCsv: (token: string, year: number) =>
      request<{ fileName: string; csv: string }>(`/cashbook/${year}/csv`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }),

    updateCashbookSettings: (token: string, input: CashbookSettings) =>
      request<CashbookSettings>("/cashbook/settings", { method: "PUT", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(input) }),

    createExpense: (token: string, input: ExpenseInput) =>
      request<{ id: string }>("/cashbook/expenses", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(input) }),

    updateExpense: (token: string, id: string, input: ExpenseInput) =>
      request<{ id: string }>(`/cashbook/expenses/${encodeURIComponent(id)}`, { method: "PUT", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(input) }),

    deleteExpense: (token: string, id: string) =>
      request<{ ok: true }>(`/cashbook/expenses/${encodeURIComponent(id)}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } }),

    uploadReceiptPhoto: (token: string, file: Blob) => uploadFile<{ imageUrl: string }>("/cashbook/receipt-photo", token, file, "image"),

    /** Excel gratuito: l'email riceve il link per scaricarlo. */
    freeSpreadsheetSignup: (input: FreeSpreadsheetSignupInput) =>
      request<{ ok: true }>("/free-spreadsheet", { method: "POST", body: JSON.stringify(input) }),

    freeSpreadsheetConfirm: (token: string) =>
      request<{ fileUrl: string }>("/free-spreadsheet/confirm", { method: "POST", body: JSON.stringify({ token }) }),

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

export type ApiClient = ReturnType<typeof createApiClient>;
