"use client";

import { useMinuteClock } from "@/lib/useMinuteClock";
import { HighlightMatch } from "@/lib/requestSearch";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { retryOnNetworkError } from "@professionisti/api-client";
import Link from "next/link";
import { CancelRulesText } from "@/components/CancelRulesText";
import { OnlinePaymentProNote } from "@/components/OnlinePaymentHow";
import { useRouter } from "next/navigation";
import {
  arrivalWindowText, arrivalWindowEndBefore, arrivalTimeChoices,
  CLIENT_PHONE_CONFIRMED_LABEL,
  DEFAULT_QUOTE_PAYMENT_OPTIONS,
  formatPhoneForDisplay,
  MAX_DEPOSIT_PERCENT,
  MAX_JOB_DAYS,
  formatAppointmentTimeRange,
  formatJobDays,
  multiDayDates,
  jobDayCount,
  MIN_DEPOSIT_PERCENT,
  ONLINE_DEPOSIT_PERCENT,
  JOB_STAGES_MIN_DAYS,
  MAX_JOB_STAGES,
  stageAmountsEurCents,
  stagePercentsError,
  QUOTE_ONLINE_OPTION_HINT,
  QUOTE_PAYMENT_OPTION_LABEL,
  jobPaymentChoices,
  onlineDepositTooLowProblem,
  depositPercentIsFull,
  depositPreviewLine,
  paymentChoiceIsOnline,
  ONLINE_FEE_QUOTE_NOTE,
  type JobPaymentChoice,
  buildWhatsAppLink,
  formatBookingAddress,
  formatEur,
  formatEurCents,
  formatEurRange,
  quotePriceHelp,
  quotePriceTotals,
  scheduleChangeBetween,
  scheduleChangeOf,
  type CompleteBookingInput,
  type ProfessionalAvailableSlot,
  type ProfessionalBooking,
  type ProfessionalLead,
  requestTimingNote,
  CANCELLATION_NOTICE_OPTIONS,
  DEFAULT_CANCELLATION_NOTICE_HOURS,
  cancellationNoticeLabel,
  bookingCancellationMoney,
  rescheduleCancellationLine,
  cancellationPhase,
  cancellationTerms,
  isLateCancellation,
  isCancellationNoticeHours,
  type CancellationNoticeHours,
  type MySubscription,
  wallClockToday,
  bookingToClose,
  wallClockNow,
  jobDayOf,
  pickWorkDates,
  skippedBetween,
  touchesWeekend,
  formatAppointmentDate,
  appointmentStillAhead,
  RECURRING_FREQUENCIES,
  RECURRING_FREQUENCY_LABELS,
  recurringAllowedForCategory,
  recurringSummary,
  type RecurringFrequency,
  type QuickQuoteService,
  type SimilarQuote,
  seriousIncidentReportable,
  rescheduleFreeCancelText,
  isCareCategory,
  careMeetingLine,
  CARE_MEETING_PRO_NOTE,
  PET_DECLARATION_PRO_NOTE,
  emergencyInfoAsked,
  EMERGENCY_TITLE,
  emergencyContactProLabel,
  EMERGENCY_VET_LABEL,
  EMERGENCY_PRO_EMPTY,
  EMERGENCY_112_FIRST,
  EMERGENCY_112_LINK,
  emergency112First,
  VET_CONSENT_PRO,
  careStartChoices,
  careEndChoices,
  careTimeLabel,
  CARE_EXACT_TIMES_ERROR,
  timeSlotLabel,
  MAX_KEPT_DEPOSIT_PERCENT,
  WITHDRAWAL_KEEP_DEPOSIT_NOTE,
} from "@professionisti/shared";
import { Avatar, Badge, Chip, Icon, Surface, Text, XStack, YStack, brand, radiusDoc, type IconName } from "@professionisti/ui";
import { apiClient } from "@/lib/apiClient";
import { useJobStagesEnabled, useOnlinePayments } from "@/lib/onlinePayments";
import { formatCompetitors, leadDeadlines } from "@/lib/leadDeadline";
import { CancellationTermsLines } from "@/components/CancellationTermsLines";
import { ClientProfileModal } from "@/components/ClientProfileModal";
import { TimelineModal } from "@/components/TimelineModal";
import { PhotoLightbox } from "@/components/PhotoLightbox";
import { MediaPreview } from "@/components/MediaPreview";
import { CompleteJobModal, completeJobSummary } from "@/components/CompleteJobModal";
import { personalLinkNudgeAfterJob } from "@/components/PersonalLinkNudge";
import { JobIssuePanel } from "@/components/JobIssuePanel";
import { JobPaymentStatus } from "@/components/JobPaymentStatus";
import { BankDisputeNotePanel } from "@/components/BankDisputeNotePanel";
import { CancelBookingModal } from "@/components/CancelBookingModal";
import { professionalNews } from "@/lib/requestNewsLabel";
import { TO_CLOSE_STYLE, closedStageLabel, describeClosedReason, professionalStageLabel, type RequestStage } from "@/lib/requestStage";
import { UnreadDot } from "@/components/UnreadDot";
import { useDismissableUnreadCount } from "@/lib/useDismissableUnreadCount";
import { CardActionsMenu, type CardAction } from "@/components/CardActionsMenu";
import { ArchivedRestoreBar, buildPersonalStateActions, RequestStateIndicators } from "@/components/RequestCardPersonalActions";
import { ReportContentModal } from "@/components/ReportContentModal";
import { ProfessionalProblemModal } from "@/components/ProfessionalProblemModal";
import { SeriousIncidentModal } from "@/components/SeriousIncidentModal";
import { CardButton } from "@/components/CardButton";
import { RecurringVisitsBox } from "@/components/RecurringVisitsBox";
import { ContactButton } from "@/components/ContactButton";
import { ContactTile } from "@/components/ContactTile";
import { DateRoundsHint } from "@/components/DateRoundsHint";
import { ScheduleChangeBox } from "@/components/ScheduleChangeBox";
import { ProfessionalInvoiceRequestBox } from "@/components/ProfessionalInvoiceRequestBox";
import { JobDocumentsModal } from "@/components/JobDocumentsModal";
import { AppointmentReplyStatus } from "./AppointmentReplyStatus";
import { QuoteQuickFill } from "./QuoteQuickFill";
import { WeekSlotPicker } from "@/components/WeekSlotPicker";
import { AudienceBadge, DeadlinePill, MiniTimeline, QuoteItemDraft, STAGE_STYLE, ServiceBadge, StagePill, formatDateTime, formatSlotRange, slotKey, smallInputStyle, bookingsOverlapping, BusyTimeNotice, hasRoomAt } from "./requestHelpers";
import { ItalianDateInput } from "@/components/ItalianDateInput";
import { ItalianTimeInput } from "@/components/ItalianTimeInput";
import { JobLimitModal } from "@/components/JobLimitModal";
import { CanceledInfo } from "@/components/CanceledInfo";
import { canceledInfoForProfessional } from "@/lib/canceledInfo";

/** "Prima di inviare: se al cliente…" con la minuscola dopo i due punti. */
const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** Orari liberi mostrati subito nel modulo del preventivo, gli altri con "Altri orari". */
/** Durate a pillola; oltre resta un menu (docs/CHANGELOG.md §349). */
const JOB_DAY_PILLS = [1, 2, 3, 4, 5];

const QUOTE_CHECKBOX_STYLE = { accentColor: brand.verificato, width: 22, height: 22, flexShrink: 0, margin: 0 } as const;
/** Rientro di una riga sotto un quadratino: la sua larghezza più lo spazio prima della scritta. */
const QUOTE_CHECKBOX_INDENT = 30;

/** Da quanti minuti di fascia si chiede l'ora indicativa di arrivo (docs/changelog/2026-11-11-fasce-ampie.md). */
const ARRIVAL_MIN_RANGE_MIN = 180;

export function RequestCard({
  lead,
  stage,
  booking,
  token,
  availableSlots,
  bookings = [],
  myProfileId,
  defaultPaymentOffer,
  defaultCancellationNoticeHours,
  defaultLateCancelKeepsDeposit = false,
  stripeVerified = true,
  clauseApprovalNeeded = false,
  identityVerificationNeeded = false,
  subscription = null,
  onSubscriptionChanged,
  isOpen,
  onToggle,
  onChanged,
  unreadCount,
  unreadTypes,
  autoOpenChat,
  onChatAutoOpenHandled,
  autoOpenDocuments,
  onAutoDocumentsHandled,
  onMarkedRead,
  myServices = [],
  similarQuote = null,
  laborPrice = null,
}: {
  lead: ProfessionalLead;
  stage: RequestStage;
  /** Prenotazione collegata (se il preventivo è stato accettato), per intervento/importo finale. */
  booking: ProfessionalBooking | null;
  token: string;
  availableSlots: ProfessionalAvailableSlot[];
  /** Tutti i lavori del professionista: avviso quando propone un orario già preso (collaudo C-15). */
  bookings?: readonly ProfessionalBooking[];
  myProfileId: string | null;
  /** Modi di pagamento proposti di serie nei nuovi preventivi (docs/CHANGELOG.md §239); null = valori di sistema. */
  defaultPaymentOffer?: { paymentOptions: JobPaymentChoice[]; depositPercent: number } | null;
  /** Preavviso per annullare standard del profilo, già scelto nei nuovi preventivi (docs/CHANGELOG.md §348). */
  defaultCancellationNoticeHours?: number | null;
  /** Scelta di partenza sull'acconto trattenuto, dal Profilo (docs/changelog/2026-11-11-rosso-solo-errori.md). */
  defaultLateCancelKeepsDeposit?: boolean;
  /** Verifica su Stripe completata: senza, l'acconto online non si può offrire (docs/CHANGELOG.md §241). */
  stripeVerified?: boolean;
  /** Documento e selfie ancora da fare: il primo preventivo è bloccato (docs/CHANGELOG.md §253). */
  clauseApprovalNeeded?: boolean;
  identityVerificationNeeded?: boolean;
  /** Abbonamento: con i lavori esauriti un preventivo nuovo apre la finestra del livello superiore (docs/CHANGELOG.md §362). */
  subscription?: MySubscription | null;
  /** Il professionista è passato al livello superiore senza lasciare il sito: il genitore ricarica l'abbonamento. */
  onSubscriptionChanged?: () => void;
  isOpen: boolean;
  onToggle: () => void;
  onChanged: () => void;
  /** Numero di aggiornamenti non letti per questa richiesta — pallino rosso accanto a "Contatta/Cronologia", stesso significato già in uso su /dashboard e /le-mie-richieste. */
  unreadCount?: number;
  /** Tipi delle notifiche non lette di questa richiesta, dal più recente: l'etichetta dice cosa è successo. */
  unreadTypes?: string[];
  /** True se questa card arriva da una notifica di nuovo messaggio in chat (richiesta esplicita dell'utente: "quando c'è un nuovo messaggio, porta direttamente nella chat aperta") — apre subito il TimelineModal invece di aspettare un click. */
  autoOpenChat?: boolean;
  /** Richiamata subito dopo aver aperto la chat per `autoOpenChat` — il genitore azzera il proprio stato "in sospeso" così un eventuale rimontaggio successivo (es. la card esce/rientra da un filtro) non la riapre da sola (bug reale corretto). */
  onChatAutoOpenHandled?: () => void;
  /** Arriva dall'email del pagamento online (`?documenti=1`, docs/changelog/2026-11-26-avviso-trattenuta.md): apre subito i documenti del lavoro, dove c'è l'avviso di trattenuta. */
  autoOpenDocuments?: boolean;
  /** Richiamata dopo aver gestito `autoOpenDocuments`. */
  onAutoDocumentsHandled?: () => void;
  /** "Segna come letta" dal menu: azzera subito i pallini locali del genitore. */
  onMarkedRead: () => void;
  /** Prestazioni del profilo, da aggiungere al preventivo con un tocco (docs/changelog/2026-11-08-preventivo-in-30-secondi.md). */
  myServices?: readonly QuickQuoteService[];
  /** Ultimo preventivo mandato per lo stesso mestiere su un'altra richiesta, da usare come modello. */
  similarQuote?: SimilarQuote | null;
  /** Prezzo della "Manodopera" dell'ultimo preventivo: la riga con cui si apre il modulo parte da lì. */
  laborPrice?: { priceMinEurCents: number | null; priceMaxEurCents: number | null } | null;
}) {
  // Ora aggiornata ogni minuto: le frasi su annullare cambiano da sole (docs/changelog/2026-11-13-annullare-pagina-aperta.md).
  const now = useMinuteClock();
  const gr = lead.guidedRequest;
  const canRepeat = recurringAllowedForCategory(gr.categorySlug);
  const isOnline = gr.serviceMode === "ONLINE";
  const timingNote = requestTimingNote(gr.timing, { open: ["da_quotare", "in_attesa", "modifica_richiesta"].includes(stage), preferredDate: gr.preferredDate });
  // Una richiesta online può non avere la città: niente "Idraulico ·" né "Zona:" vuoti
  // (docs/changelog/2026-11-24-domicilio-online-nelle-notifiche.md).
  const hasCity = Boolean(gr.city?.trim());
  const jobAndCity = hasCity ? `${gr.categoryLabel} · ${gr.city}` : gr.categoryLabel;
  const router = useRouter();
  const s = STAGE_STYLE[stage];
  const priceRange = lead.quote ? quotePriceTotals(lead.quote.items) : null;
  const deadlines = leadDeadlines(lead);
  const competitorsLabel = formatCompetitors(lead.competitors);
  // Importo nell'intestazione: finale a lavoro completato, altrimenti la forbice del preventivo.
  const headerAmount =
    stage === "completata" && booking?.finalAmountEurCents != null
      ? formatEur(booking.finalAmountEurCents)
      : priceRange && (priceRange.totalMinEurCents > 0 || priceRange.totalMaxEurCents > 0)
        ? formatEurRange(priceRange.totalMinEurCents, priceRange.totalMaxEurCents)
        : null;

  const [showQuoteForm, setShowQuoteForm] = useState(false);
  const startingItem: QuoteItemDraft = {
    name: "Manodopera",
    priceMin: laborPrice?.priceMinEurCents != null ? (laborPrice.priceMinEurCents / 100).toString() : "",
    priceMax: laborPrice?.priceMaxEurCents != null ? (laborPrice.priceMaxEurCents / 100).toString() : "",
  };
  const [items, setItems] = useState<QuoteItemDraft[]>([startingItem]);
  const modeAvailableSlots = availableSlots.filter((sl) => (isOnline ? sl.onlineAvailable : sl.homeAvailable));
  // Orario chiesto dal cliente, già scelto aprendo il preventivo (collaudo
  // C-07, 0-07): prima era già scelto il primo libero, spesso oggi, e il
  // lavoro finiva in agenda nel giorno sbagliato.
  const requestedSlotText =
    gr.preferredDate && gr.preferredTimeSlot
      ? `${new Date(`${gr.preferredDate}T00:00:00Z`).toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })} · ${timeSlotLabel(gr.preferredTimeSlot)}`
      : null;
  const requestedSlot = gr.preferredDate && gr.preferredTimeSlot ? modeAvailableSlots.find((sl) => sl.date === gr.preferredDate && `${sl.startTime}-${sl.endTime}` === gr.preferredTimeSlot) : undefined;
  const [selectedSlotKey, setSelectedSlotKey] = useState(requestedSlot ? slotKey(requestedSlot) : "");
  // Il cliente cambia l'orario mentre il modulo del preventivo è aperto
  // (docs/changelog/2026-12-01-cambiare-orario-richiesta.md, scelta di Luca):
  // la richiesta si ricarica da sola, qui si dice e il pallino "chiesto dal
  // cliente" passa sull'orario nuovo, anche la scelta se era su quello vecchio.
  const requestedKey = gr.preferredDate && gr.preferredTimeSlot ? `${gr.preferredDate}|${gr.preferredTimeSlot}` : "";
  const [seenRequested, setSeenRequested] = useState({ key: requestedKey, slot: requestedSlot ? slotKey(requestedSlot) : "" });
  const [slotChangedWhileOpen, setSlotChangedWhileOpen] = useState(false);
  if (seenRequested.key !== requestedKey) {
    const newSlotKey = requestedSlot ? slotKey(requestedSlot) : "";
    setSeenRequested({ key: requestedKey, slot: newSlotKey });
    if (showQuoteForm) {
      setSlotChangedWhileOpen(true);
      if (selectedSlotKey === seenRequested.slot) setSelectedSlotKey(newSlotKey);
    }
  }
  // Data/orario inserita a mano (richiesta esplicita dell'utente: "dai la
  // possibilità di inserire una data orario manualmente"), non solo come
  // ripiego quando l'agenda non ha fasce — sempre disponibile tramite il
  // link "Inserisci data e orario manualmente" anche quando la tendina è
  // popolata. Nessuna validazione contro AvailabilitySlot lato server per
  // questo campo (mai stata presente, `QuotesService.createOrUpdate`
  // accetta già qualunque data/ora — solo il form obbligava a scegliere da
  // una fascia reale): a differenza della contro-proposta
  // (`counterProposeDate`, che invece rivalida contro l'agenda reale via
  // `resolveFreeExactSlot`), qui resta volutamente libero.
  const [useManualDateTime, setUseManualDateTime] = useState(false);
  const [manualDate, setManualDate] = useState("");
  const [manualStartTime, setManualStartTime] = useState("");
  const [manualEndTime, setManualEndTime] = useState("");
  // Ora indicativa di arrivo dentro una fascia lunga (docs/changelog/2026-11-11-fasce-ampie.md).
  const [arrivalTime, setArrivalTime] = useState(lead.quote?.arrivalTime ?? "");
  // Lavoro su più giorni (docs/CHANGELOG.md §310): stesso orario ogni giorno.
  const [jobDays, setJobDays] = useState(1);
  // Campo "Di più" della durata (collaudo dell'8/11, E6-23): il testo scritto, valido o no.
  const [moreJobDays, setMoreJobDays] = useState(false);
  const [jobDaysText, setJobDaysText] = useState("");
  // Giorni a scelta (docs/changelog/2026-12-09-lavori-piu-giorni-giorni-a-scelta.md):
  // sabato e domenica saltati di serie, e giorni tolti a mano dall'anteprima.
  const [skipWeekend, setSkipWeekend] = useState(true);
  const [removedDays, setRemovedDays] = useState<string[]>([]);
  const [quoteNotes, setQuoteNotes] = useState("");
  // Modi di pagamento offerti al cliente e acconto online (docs/CHANGELOG.md §237).
  const onlinePaymentsActive = useOnlinePayments();
  // L'acconto online lo offre solo chi ha completato la verifica su Stripe (§241).
  const onlinePayments = onlinePaymentsActive && stripeVerified;
  const [paymentOptions, setPaymentOptions] = useState<JobPaymentChoice[]>(defaultPaymentOffer?.paymentOptions ?? DEFAULT_QUOTE_PAYMENT_OPTIONS);
  const [depositPercentDraft, setDepositPercentDraft] = useState(String(defaultPaymentOffer?.depositPercent ?? ONLINE_DEPOSIT_PERCENT));
  const [rememberPaymentOffer, setRememberPaymentOffer] = useState(false);
  // Il profilo arriva dopo la scheda: si applicano i valori di serie finché il modulo non è aperto.
  const [appliedPaymentOffer, setAppliedPaymentOffer] = useState(defaultPaymentOffer);
  if (defaultPaymentOffer !== appliedPaymentOffer) {
    setAppliedPaymentOffer(defaultPaymentOffer);
    if (defaultPaymentOffer && !showQuoteForm) {
      setPaymentOptions(defaultPaymentOffer.paymentOptions);
      setDepositPercentDraft(String(defaultPaymentOffer.depositPercent));
    }
  }
  // Preavviso per annullare e acconto trattenuto, scelti a ogni preventivo (docs/CHANGELOG.md §348).
  const standardNotice = isCancellationNoticeHours(defaultCancellationNoticeHours) ? defaultCancellationNoticeHours : DEFAULT_CANCELLATION_NOTICE_HOURS;
  const [noticeHours, setNoticeHours] = useState<CancellationNoticeHours>(standardNotice);
  const [keepDeposit, setKeepDeposit] = useState(defaultLateCancelKeepsDeposit);
  // Lavoro ricorrente, prezzo a visita (docs/changelog/2026-11-09-lavori-ricorrenti.md).
  const [repeatEvery, setRepeatEvery] = useState<RecurringFrequency | null>(null);
  const repeatChosen = canRepeat && repeatEvery !== null;
  // Pagamento a tappe nei lavori lunghi (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md).
  const jobStagesOn = useJobStagesEnabled();
  const [stageDrafts, setStageDrafts] = useState<string[]>([]);
  const [appliedNotice, setAppliedNotice] = useState(standardNotice);
  if (standardNotice !== appliedNotice) {
    setAppliedNotice(standardNotice);
    if (!showQuoteForm) setNoticeHours(standardNotice);
  }
  const [appliedKeepDeposit, setAppliedKeepDeposit] = useState(defaultLateCancelKeepsDeposit);
  if (defaultLateCancelKeepsDeposit !== appliedKeepDeposit) {
    setAppliedKeepDeposit(defaultLateCancelKeepsDeposit);
    if (!showQuoteForm) setKeepDeposit(defaultLateCancelKeepsDeposit);
  }
  const [quoteError, setQuoteError] = useState<string | null>(null);
  // Inizio scelto nel modulo, per l'avviso sul preavviso (collaudo C-08).
  const chosenQuoteStart = (() => {
    if (modeAvailableSlots.length > 0 && !useManualDateTime) {
      const slot = modeAvailableSlots.find((sl) => slotKey(sl) === selectedSlotKey);
      return slot ? `${slot.date}T${slot.startTime}:00.000Z` : null;
    }
    return manualDate && manualStartTime ? `${manualDate}T${manualStartTime}:00.000Z` : null;
  })();
  const [isSubmittingQuote, setIsSubmittingQuote] = useState(false);
  // Primo giorno scelto e giorni di lavoro di un lavoro su più giorni.
  const chosenFirstDay = (() => {
    const slot = modeAvailableSlots.length > 0 && !useManualDateTime ? modeAvailableSlots.find((sl) => slotKey(sl) === selectedSlotKey) : null;
    return slot
      ? { date: slot.date, start: slot.startTime, end: slot.endTime }
      : manualDate && manualStartTime && manualEndTime > manualStartTime
        ? { date: manualDate, start: manualStartTime, end: manualEndTime }
        : null;
  })();
  const weekendInRange = jobDays > 1 && !!chosenFirstDay && touchesWeekend(chosenFirstDay.date, jobDays);
  const workDates = chosenFirstDay && jobDays > 1 ? pickWorkDates(chosenFirstDay.date, jobDays, { skipWeekend: weekendInRange && skipWeekend, removed: removedDays }) : [];
  // Anteprima "Dal 4 al 10 novembre, sabato e domenica esclusi, ogni giorno 08:00–17:00".
  const jobDaysPreview = (() => {
    if (jobDays < 2) return null;
    if (!chosenFirstDay) return "Indica l'orario di ogni giorno, con l'ora di fine.";
    const start = `${chosenFirstDay.date}T${chosenFirstDay.start}:00.000Z`;
    const firstEnd = `${chosenFirstDay.date}T${chosenFirstDay.end}:00.000Z`;
    const end = `${workDates.at(-1)!}T${chosenFirstDay.end}:00.000Z`;
    const days = formatJobDays(start, end, skippedBetween(workDates)) ?? "";
    return `${days.charAt(0).toUpperCase()}${days.slice(1)}, ogni giorno ${formatAppointmentTimeRange(start, firstEnd)}.`;
  })();

  // Lavori già fissati nell'orario scelto (collaudo C-15).
  const quoteBusy = (() => {
    const slot = modeAvailableSlots.length > 0 && !useManualDateTime ? modeAvailableSlots.find((sl) => slotKey(sl) === selectedSlotKey) : null;
    const chosen = slot ? { date: slot.date, start: slot.startTime, end: slot.endTime } : manualDate && manualStartTime ? { date: manualDate, start: manualStartTime, end: manualEndTime } : null;
    // Lavoro nuovo su più giorni: si guarda ogni suo giorno.
    const withDays = chosen && workDates.length > 1 ? { ...chosen, dates: workDates } : chosen;
    return { bookings: bookingsOverlapping(bookings, withDays, booking?.id), roomLeft: hasRoomAt(modeAvailableSlots, chosen) };
  })();
  // Fascia scelta lunga almeno tre ore: si può dire verso che ora si passa.
  const arrivalRange = (() => {
    const slot = modeAvailableSlots.length > 0 && !useManualDateTime ? modeAvailableSlots.find((sl) => slotKey(sl) === selectedSlotKey) : null;
    const range = slot ? { start: slot.startTime, end: slot.endTime } : manualStartTime && manualEndTime > manualStartTime ? { start: manualStartTime, end: manualEndTime } : null;
    if (!range) return null;
    const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
    return minutes(range.end) - minutes(range.start) >= ARRIVAL_MIN_RANGE_MIN ? range : null;
  })();
  // Solo orari dentro la fascia, uno all'ora (docs/changelog/2026-11-25-orari-di-arrivo-validi.md):
  // cambiando fascia o data, un'ora che non ci cade più si toglie da sola.
  const arrivalChoices = arrivalRange ? arrivalTimeChoices(arrivalRange.start, arrivalRange.end, arrivalTime) : [];
  const arrivalRangeKey = arrivalRange ? `${arrivalRange.start}-${arrivalRange.end}` : "";
  const [seenArrivalRangeKey, setSeenArrivalRangeKey] = useState(arrivalRangeKey);
  if (seenArrivalRangeKey !== arrivalRangeKey) {
    setSeenArrivalRangeKey(arrivalRangeKey);
    if (arrivalTime && !arrivalChoices.includes(arrivalTime)) setArrivalTime("");
  }
  // Babysitter e Dogsitter: ora esatta di inizio e di fine dentro la fascia, al posto
  // di "Verso che ora passi?" (proposta 8, docs/changelog/2026-12-17-babysitter-orari-esatti.md).
  const careTimes = isCareCategory(gr.categorySlug);
  const careSlot = careTimes && modeAvailableSlots.length > 0 && !useManualDateTime ? (modeAvailableSlots.find((sl) => slotKey(sl) === selectedSlotKey) ?? null) : null;
  const [careStart, setCareStart] = useState("");
  const [careEnd, setCareEnd] = useState("");
  const careSlotKey = careSlot ? slotKey(careSlot) : "";
  const [seenCareSlotKey, setSeenCareSlotKey] = useState(careSlotKey);
  if (seenCareSlotKey !== careSlotKey) {
    setSeenCareSlotKey(careSlotKey);
    setCareStart("");
    setCareEnd("");
  }
  const careStarts = careSlot ? careStartChoices(careSlot.startTime, careSlot.endTime) : [];
  const careEnds = careSlot && careStart ? careEndChoices(careStart, careSlot.endTime) : [];

  const [showCounterForm, setShowCounterForm] = useState(false);
  // "Sposta" su una sola visita di un lavoro ricorrente (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md).
  const [moveVisitId, setMoveVisitId] = useState<string | null>(null);
  const [counterSlotKey, setCounterSlotKey] = useState(modeAvailableSlots[0] ? slotKey(modeAvailableSlots[0]) : "");
  // Data/orario libera anche qui (richiesta esplicita dell'utente: "ogni
  // volta che il professionista clicca su proponi un'altra data gli si
  // deve dare la possibilità di inserire un gruppo data orario che non è
  // presente in agenda") — stesso pattern del primo invio preventivo, ma
  // qui il backend (counterProposeDate) richiede il flag esplicito
  // `isManual` per saltare la validazione contro l'agenda reale, perché
  // altrimenti questo endpoint rivalida sempre via resolveFreeExactSlot.
  const [useManualCounterDateTime, setUseManualCounterDateTime] = useState(false);
  const [manualCounterDate, setManualCounterDate] = useState("");
  const [manualCounterStartTime, setManualCounterStartTime] = useState("");
  const [manualCounterEndTime, setManualCounterEndTime] = useState("");
  const counterBusy = (() => {
    const slot = modeAvailableSlots.length > 0 && !useManualCounterDateTime ? modeAvailableSlots.find((sl) => slotKey(sl) === counterSlotKey) : null;
    const chosen = slot
      ? { date: slot.date, start: slot.startTime, end: slot.endTime }
      : manualCounterDate && manualCounterStartTime
        ? { date: manualCounterDate, start: manualCounterStartTime, end: manualCounterEndTime }
        : null;
    return { bookings: bookingsOverlapping(bookings, chosen, booking?.id), roomLeft: hasRoomAt(modeAvailableSlots, chosen) };
  })();
  const [counterNote, setCounterNote] = useState("");
  const [counterError, setCounterError] = useState<string | null>(null);
  const [isCountering, setIsCountering] = useState(false);
  const [isConfirmingDate, setIsConfirmingDate] = useState(false);
  const [dateAnswerError, setDateAnswerError] = useState<string | null>(null);
  const [isRejectingDate, setIsRejectingDate] = useState(false);

  const [confirmingDecline, setConfirmingDecline] = useState(false);
  const [declineNoteDraft, setDeclineNoteDraft] = useState("");
  const [isDeclining, setIsDeclining] = useState(false);

  const [confirmingWithdraw, setConfirmingWithdraw] = useState(false);
  const [isWithdrawing, setIsWithdrawing] = useState(false);

  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // Stessi popup già in uso in /dashboard (LeadCard/AcceptedJobCard) per
  // "Lavoro terminato"/"Annulla intervento" —
  // richiesta esplicita dell'utente di implementarli qui identici.
  const [showCompleteModal, setShowCompleteModal] = useState(false);
  // "Interrompi il lavoro": stessa finestra, in modo interruzione (docs/changelog/2026-12-09-lavori-piu-giorni-interrompere.md).
  const [interruptMode, setInterruptMode] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);
  // "Lavoro terminato" prima del giorno fissato: si chiede al cliente di
  // confermare (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md).
  const [askingEarlyDone, setAskingEarlyDone] = useState(false);
  const [isAskingEarlyDone, setIsAskingEarlyDone] = useState(false);
  const [earlyDoneError, setEarlyDoneError] = useState<string | null>(null);

  const [showClientProfile, setShowClientProfile] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [showDocuments, setShowDocuments] = useState(false);
  const [showProblemModal, setShowProblemModal] = useState(false);
  const [showSeriousModal, setShowSeriousModal] = useState(false);
  const [menuError, setMenuError] = useState<string | null>(null);
  // "Nuovo": aggiornamenti non letti arrivati in questa pagina, o scheda
  // segnata a mano "da leggere" dal menu (docs/CHANGELOG.md §130).
  // Mai su una richiesta ritirata dal cliente: non c'è più niente da fare (collaudo B-09).
  // Nemmeno su un lavoro annullato, terminato, scaduto o chiuso: "Nuovo" lì
  // sembrava un lavoro nuovo (prova con persone simulate, punto 13,
  // docs/changelog/2026-11-08-prova-persone-simulate.md).
  const isNew =
    !lead.guidedRequest.withdrawnByClient &&
    stage !== "annullata" &&
    stage !== "completata" &&
    stage !== "scaduta" &&
    stage !== "chiusa" &&
    (Boolean(lead.myState.markedUnreadAt) || (unreadCount ?? 0) > 0);
  const [showTimeline, setShowTimeline] = useState(false);
  const [openPhotoIndex, setOpenPhotoIndex] = useState<number | null>(null);
  // Il pallino "Contatta/Cronologia" deve sparire non appena si apre la
  // conversazione (richiesta esplicita dell'utente) — vedi
  // useDismissableUnreadCount per il motivo del calcolo differenziale.
  // Un solo stato per l'intera card: qualunque bottone apra la cronologia
  // (Chat/Contatta/Cronologia, in stadi diversi) azzera lo stesso pallino.
  const [effectiveUnreadCount, dismissUnread] = useDismissableUnreadCount(unreadCount);
  // "Nuovo" solo su una richiesta da preventivare; dopo l'etichetta dice cosa
  // è successo ("Nuovo messaggio", "Data proposta"...) e sparisce a scheda
  // aperta se è solo un messaggio, già contato su "Messaggi"
  // (docs/changelog/2026-11-30-nuovo-sui-lavori-fissati.md,
  // docs/changelog/2026-11-30-etichetta-cosa-e-successo.md).
  const news = isNew
    ? professionalNews({
        stage,
        types: unreadTypes ?? Array.from({ length: unreadCount ?? 0 }, () => ""),
        markedUnread: Boolean(lead.myState.markedUnreadAt),
        isOpen,
        chatSeen: (unreadCount ?? 0) > 0 && effectiveUnreadCount === 0,
      })
    : null;
  // Segnalazione aperta: si vede anche a scheda chiusa, finché non si chiude,
  // non solo finché la notifica è da leggere
  // (docs/changelog/2026-12-10-tempi-segnalazioni-migliorie.md).
  const issueOpen = booking?.issue?.status === "CHAT" || booking?.issue?.status === "OPEN";
  const cardBadge = (news?.text === TO_CLOSE_STYLE.label ? null : news) ?? (issueOpen ? { text: "Problema segnalato", needsAction: true } : null);
  // Apre subito la chat quando arriva da un deep link di notifica
  // (richiesta esplicita dell'utente: "quando c'è un nuovo messaggio, porta
  // direttamente nella chat aperta") — mirror lato professionista dello
  // stesso comportamento già introdotto in /le-mie-richieste, qui più
  // semplice: una RequestCard è già scoped a un solo thread (il
  // professionista stesso), nessuna disambiguazione tra più destinatari.
  const autoOpenedChatRef = useRef(false);
  useEffect(() => {
    if (autoOpenChat && !autoOpenedChatRef.current) {
      autoOpenedChatRef.current = true;
      setShowTimeline(true);
      // Il guard "già aperta" vive ora nel genitore (pendingChatOpenLeadId,
      // bug reale corretto): questo ref locale resta solo per non aprire due
      // volte se questo stesso effetto scatta più volte prima che il
      // genitore riesca ad azzerare la prop — la vera fonte di verità è il
      // genitore, avvisato subito qui.
      onChatAutoOpenHandled?.();
    }
  }, [autoOpenChat, onChatAutoOpenHandled]);
  // Stesso principio per i documenti (link dell'email del pagamento online).
  useEffect(() => {
    if (!autoOpenDocuments) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setShowDocuments(true);
    onAutoDocumentsHandled?.();
  }, [autoOpenDocuments, onAutoDocumentsHandled]);
  function openTimeline() {
    setShowTimeline(true);
    dismissUnread();
  }

  const [noteDraft, setNoteDraft] = useState(lead.professionalNote ?? "");
  const [isSavingNote, setIsSavingNote] = useState(false);
  const noteChanged = noteDraft !== (lead.professionalNote ?? "");
  // La textarea "Note personali" si espandeva solo trascinando l'angolo
  // (CSS resize:vertical) — su mobile quel trascinamento non è
  // disponibile (nessun browser touch lo supporta), quindi il campo
  // restava bloccato a 2 righe. Corretto con un auto-grow via JS
  // (altezza = scrollHeight ad ogni digitazione/cambio nota), identico
  // su desktop e mobile — richiesta esplicita dell'utente.
  const noteTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const autoGrowNote = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  };
  useEffect(() => {
    autoGrowNote(noteTextareaRef.current);
  }, [noteDraft]);

  const clientName = gr.clientAccountDeleted ? "Account eliminato" : (gr.clientName ?? "Cliente");
  // Telefono/email/indirizzo NON arrivano più su `gr` (richiesta esplicita
  // dell'utente: visibili solo ad accettazione del lavoro) — quando esiste
  // una Booking (preventivo accettato) vengono letti da lì, dove sono
  // sempre stati disponibili (recipientPhone/street/ecc.), mai prima.
  const revealedPhone = booking ? (booking.recipientPhone ?? booking.clientPhone) : null;
  const revealedEmail = booking ? booking.clientEmail : null;
  const revealedAddress = booking ? (formatBookingAddress(booking) ?? (booking.address ? `${booking.address}, ${gr.city}` : null)) : null;
  const whatsAppLink = buildWhatsAppLink(revealedPhone);
  // Nome scritto nella richiesta (chi riceve il professionista sul lavoro).
  const recipientFullName = booking ? [booking.recipientName, booking.recipientSurname].filter(Boolean).join(" ").trim() : "";
  // Il nome scritto nella richiesta va sotto quello dell'account solo se è diverso (maiuscole e spazi a parte).
  const recipientNameDiffers =
    !gr.clientAccountDeleted && !!recipientFullName && recipientFullName.toLocaleLowerCase("it-IT").replace(/\s+/g, " ") !== clientName.toLocaleLowerCase("it-IT").replace(/\s+/g, " ").trim();
  const quoteWithdrawn = lead.quote?.status === "WITHDRAWN";
  const canResendQuote = lead.quote?.status === "REJECTED" && lead.quote.canResend;
  // Un preventivo nuovo (o rimandato) è fermo per la verifica dell'identità
  // (§253) o per i lavori esauriti (§362); quello già inviato resta modificabile.
  const newQuote = !lead.quote || canResendQuote;
  // Prima le clausole, poi l'identità: lo stesso ordine di "Completa il profilo"
  // (docs/changelog/2026-12-23-clausole-da-approvare.md).
  const clausesBlocked = clauseApprovalNeeded && newQuote;
  const identityBlocked = !clausesBlocked && identityVerificationNeeded && newQuote;
  // Un cliente del tuo link non conta nei lavori: a lui rispondi sempre.
  const limitBlocked = !clausesBlocked && !identityBlocked && !!subscription?.limitReached && newQuote && !gr.fromProfessionalLink;
  // "Elimina" su ogni richiesta scaduta o chiusa (docs/CHANGELOG.md §143):
  // la nasconde solo al professionista, resta visibile agli admin.
  const canDelete = stage === "scaduta" || stage === "chiusa";

  // Data/ora dell'intervento visibile già nell'anteprima non espansa
  // (richiesta esplicita dell'utente: "deve essere visualizzata già la
  // data e ora dell'intervento o la richiesta di quella specifica
  // data/intervento cosi che sia subito visibile") — priorità: la
  // prenotazione reale se esiste, altrimenti la data proposta nel
  // preventivo inviato, altrimenti la fascia richiesta dal cliente fin
  // dall'invio (se nata da una fascia generica dell'agenda pubblica,
  // stesso campo già mostrato in /le-mie-richieste).
  // Appuntamento scritto nei "Dettagli cliente" (allora in alto solo a scheda chiusa).
  const appointmentInDetails = Boolean(booking?.scheduledAt) && (stage === "accettata" || stage === "completata" || stage === "annullata");
  // Un lavoro annullato non ha più un appuntamento: "Era fissato", in grigio, o di fretta
  // ci si andava lo stesso (Luca sì, docs/changelog/2026-12-22-da-chiudere-annullato-prezzo.md).
  const jobCanceled = stage === "annullata";
  // Già passato e non ancora chiuso: stessa regola del riquadro Fissati, di Elenco e di Oggi.
  const toClose = stage === "accettata" && !!booking && bookingToClose(booking, wallClockNow(now));
  // L'orario è passato ma il lavoro non è finito: la data non si cambia più da
  // qui, ci si accorda in chat (docs/changelog/2026-12-22-annullato-prezzo-non-finito-stato.md).
  // Se il cliente ha già confermato che è finito, la riga lo contraddirebbe.
  const notFinishedLine =
    toClose && !booking.clientConfirmedCompletedAt ? (
      <Text fontSize={16} color={brand.grafite70}>
        Non hai ancora finito? Non premere &quot;Lavoro terminato&quot;: apri &quot;Messaggi&quot; e accordati con il cliente.
      </Text>
    ) : null;
  const collapsedDateTime = booking?.scheduledAt
    ? { label: jobCanceled ? "Era fissato" : "Appuntamento", text: formatSlotRange(booking.scheduledAt, booking.scheduledEndAt, booking.skippedDays) }
    : lead.quote?.estimatedStartDate
      ? { label: "Preventivo per", text: `${formatSlotRange(lead.quote.estimatedStartDate, lead.quote.estimatedEndDate, lead.quote.skippedDays)}${lead.quote.arrivalTime ? `, ${isOnline ? "contatto" : "arrivo"} ${arrivalWindowText(lead.quote.arrivalTime, lead.quote.estimatedStartDate, lead.quote.estimatedEndDate)}` : ""}` }
      : gr.preferredDate && gr.preferredTimeSlot
        ? {
            label: "Richiesta per",
            text: `${new Date(`${gr.preferredDate}T00:00:00Z`).toLocaleDateString("it-IT", {
              weekday: "long",
              day: "numeric",
              month: "long",
              timeZone: "UTC",
            })} · ${timeSlotLabel(gr.preferredTimeSlot)}`,
          }
        : null;

  // Totali delle voci mentre si scrivono, per l'importo dell'acconto sotto la percentuale:
  // un prezzo non valido conta zero, l'errore lo dà l'invio.
  const draftTotals = quotePriceTotals(
    items.map((item) => {
      const cents = (value: string) => {
        const n = Math.round(Number(value.trim().replace(",", ".")) * 100);
        return value.trim() && Number.isFinite(n) && n >= 0 ? n : null;
      };
      return { priceMinEurCents: cents(item.priceMin), priceMaxEurCents: cents(item.priceMax) };
    }),
  );
  const liveDepositPercent = Number(depositPercentDraft.trim() || "x");
  const depositPreview = depositPreviewLine(draftTotals, liveDepositPercent, { perVisit: repeatChosen });
  const stagesAvailable = jobStagesOn && onlinePayments && jobDays >= JOB_STAGES_MIN_DAYS && paymentOptions.includes("ONLINE") && !repeatChosen;
  const stagePercentsDraft = stageDrafts.map((d) => Number(d.trim() || "x"));
  const stageDraftProblem = stagesAvailable && stageDrafts.length > 0
    ? stagePercentsDraft.some((p) => !Number.isInteger(p))
      ? "Scrivi la percentuale di ogni tappa, senza decimali."
      : stagePercentsError(stagePercentsDraft, Number.isInteger(liveDepositPercent) ? liveDepositPercent : 0)
    : null;
  const stageAmountsDraft = stagesAvailable && !stageDraftProblem ? stageAmountsEurCents(draftTotals.totalMinEurCents, stagePercentsDraft) : [];

  function updateItem(index: number, field: "name" | "priceMin" | "priceMax", value: string) {
    setItems((prev) => prev.map((item, i) => (i === index ? { ...item, [field]: value } : item)));
  }
  function removeItem(index: number) {
    setItems((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSendQuote() {
    setQuoteError(null);
    const cleaned = items.map((it) => ({ ...it, name: it.name.trim() })).filter((it) => it.name.length > 0);
    if (cleaned.length === 0) {
      setQuoteError("Aggiungi almeno una voce al preventivo.");
      return;
    }
    const parsed: { name: string; priceMinEurCents?: number; priceMaxEurCents?: number }[] = [];
    for (const item of cleaned) {
      const priceMinEurCents = item.priceMin.trim() ? Math.round(Number(item.priceMin.replace(",", ".")) * 100) : undefined;
      const priceMaxEurCents = item.priceMax.trim() ? Math.round(Number(item.priceMax.replace(",", ".")) * 100) : undefined;
      if (item.priceMin.trim() && !Number.isFinite(priceMinEurCents)) return setQuoteError(`Prezzo minimo non valido per "${item.name}".`);
      if (item.priceMax.trim() && !Number.isFinite(priceMaxEurCents)) return setQuoteError(`Prezzo massimo non valido per "${item.name}".`);
      if (priceMinEurCents === undefined && priceMaxEurCents === undefined) return setQuoteError(`Indica almeno un prezzo per "${item.name}".`);
      if (priceMinEurCents !== undefined && priceMaxEurCents !== undefined && priceMaxEurCents < priceMinEurCents)
        return setQuoteError(`Il prezzo massimo di "${item.name}" dev'essere maggiore o uguale al minimo.`);
      parsed.push({ name: item.name, priceMinEurCents, priceMaxEurCents });
    }

    let estimatedStartDate: string;
    let estimatedEndDate: string | undefined;
    if (modeAvailableSlots.length > 0 && !useManualDateTime) {
      const slot = modeAvailableSlots.find((sl) => slotKey(sl) === selectedSlotKey);
      if (!slot) return setQuoteError("Scegli un orario dalla tua agenda.");
      if (careTimes && (!careStart || !careEnd)) return setQuoteError(CARE_EXACT_TIMES_ERROR);
      estimatedStartDate = new Date(`${slot.date}T${careTimes ? careStart : slot.startTime}:00.000Z`).toISOString();
      estimatedEndDate = new Date(`${slot.date}T${careTimes ? careEnd : slot.endTime}:00.000Z`).toISOString();
    } else {
      if (!manualDate) return setQuoteError("Indica una data di inizio stimata.");
      if (careTimes && (!manualStartTime || !manualEndTime)) return setQuoteError(CARE_EXACT_TIMES_ERROR);
      if (manualEndTime && !manualStartTime) return setQuoteError("Indica anche l'ora di inizio.");
      if (manualStartTime && manualEndTime && manualEndTime <= manualStartTime) return setQuoteError("L'ora di fine deve essere dopo l'ora di inizio.");
      if (manualStartTime) {
        estimatedStartDate = new Date(`${manualDate}T${manualStartTime}:00.000Z`).toISOString();
        estimatedEndDate = manualEndTime ? new Date(`${manualDate}T${manualEndTime}:00.000Z`).toISOString() : undefined;
      } else {
        estimatedStartDate = new Date(manualDate).toISOString();
      }
    }

    const arrival = !careTimes && arrivalRange && arrivalTime ? arrivalTime : null;
    if (arrival && arrivalRange && (arrival < arrivalRange.start || arrival >= arrivalRange.end)) {
      return setQuoteError(`L'ora di arrivo deve essere tra le ${arrivalRange.start} e le ${arrivalRange.end}.`);
    }

    // Lavoro su più giorni (§310): la fine cade nell'ultimo giorno di lavoro, alla stessa ora del primo;
    // i giorni in mezzo senza lavoro vanno a parte (docs/changelog/2026-12-09-lavori-piu-giorni-giorni-a-scelta.md).
    let skippedDays: string[] = [];
    if (jobDays > 1) {
      if (!estimatedEndDate) return setQuoteError("Per un lavoro su più giorni indica anche l'ora di fine.");
      const firstDate = estimatedEndDate.slice(0, 10);
      const dates = pickWorkDates(firstDate, jobDays, { skipWeekend: touchesWeekend(firstDate, jobDays) && skipWeekend, removed: removedDays });
      estimatedEndDate = `${dates.at(-1)!}${estimatedEndDate.slice(10)}`;
      skippedDays = skippedBetween(dates);
    }

    // Senza pagamenti online attivi resta solo il diretto (le altre caselle non si vedono).
    // Lavoro ricorrente: niente "acconto online e saldo diretto", ogni visita si paga come la prima.
    const offered = (onlinePayments ? paymentOptions : (["DIRECT"] as JobPaymentChoice[])).filter((choice) => !(repeatChosen && choice === "MIXED"));
    if (offered.length === 0) return setQuoteError("Scegli almeno un modo di pagamento.");
    const depositPercent = Number(depositPercentDraft.trim());
    if (offered.some(paymentChoiceIsOnline) && (!Number.isInteger(depositPercent) || depositPercent < MIN_DEPOSIT_PERCENT || depositPercent > MAX_DEPOSIT_PERCENT)) {
      return setQuoteError(`L'acconto online va da ${MIN_DEPOSIT_PERCENT} a ${MAX_DEPOSIT_PERCENT}%, senza decimali.`);
    }
    // Acconto online troppo basso: stesso controllo dell'API, detto prima di inviare.
    if (offered.some(paymentChoiceIsOnline)) {
      const { totalMinEurCents } = quotePriceTotals(parsed.map((item) => ({ priceMinEurCents: item.priceMinEurCents ?? null, priceMaxEurCents: item.priceMaxEurCents ?? null })));
      const lowProblem = onlineDepositTooLowProblem({ paymentOptions: offered, depositPercent, totalMinEurCents });
      if (lowProblem) return setQuoteError(lowProblem);
    }

    // Tappe: stesso controllo dell'API, detto prima di inviare.
    const stagePercents = stagesAvailable ? stagePercentsDraft : [];
    if (stagesAvailable && stageDraftProblem) return setQuoteError(stageDraftProblem);

    setIsSubmittingQuote(true);
    try {
      // Rete caduta: si riprova da soli una volta. Ripetere è sicuro: un secondo invio
      // uguale aggiorna lo stesso preventivo, senza crearne un altro né riavvisare il
      // cliente (docs/changelog/2026-11-19-errore-di-rete-in-italiano.md).
      await retryOnNetworkError(() => apiClient.createQuote(token, {
        requestId: gr.id,
        items: parsed,
        estimatedStartDate,
        estimatedEndDate,
        ...(skippedDays.length > 0 ? { skippedDays } : {}),
        arrivalTime: arrival,
        notes: quoteNotes.trim() || undefined,
        paymentOptions: offered,
        ...(offered.some(paymentChoiceIsOnline) ? { depositPercent } : {}),
        ...(stagePercents.length > 0 && offered.includes("ONLINE") ? { stagePercents } : {}),
        ...(rememberPaymentOffer ? { rememberPaymentOffer: true } : {}),
        cancellationNoticeHours: noticeHours,
        // Con l'incontro di conoscenza l'acconto torna sempre (lo decide anche il server).
        lateCancelKeepsDeposit: offered.some(paymentChoiceIsOnline) && keepDeposit && !gr.meetingMode,
        ...(canRepeat ? { repeatEvery } : {}),
      }));
      setRememberPaymentOffer(false);
      setShowQuoteForm(false);
      onChanged();
    } catch (err) {
      setQuoteError(err instanceof Error ? err.message : "Errore imprevisto, riprova.");
    } finally {
      setIsSubmittingQuote(false);
    }
  }

  async function handleConfirmDate() {
    if (!lead.quote) return;
    setIsConfirmingDate(true);
    setDateAnswerError(null);
    try {
      await apiClient.confirmProposedQuoteDate(token, lead.quote.id);
      onChanged();
    } catch (err) {
      // Per esempio la fascia intanto si è occupata: prima l'errore si perdeva.
      setDateAnswerError(err instanceof Error ? err.message : "Errore imprevisto, riprova.");
    } finally {
      setIsConfirmingDate(false);
    }
  }
  async function handleRejectDate() {
    if (!lead.quote) return;
    setIsRejectingDate(true);
    try {
      await apiClient.rejectProposedQuoteDate(token, lead.quote.id);
      onChanged();
    } finally {
      setIsRejectingDate(false);
    }
  }
  // Fascia proposta dal cliente, segnata col pallino nella contro-proposta.
  const clientProposedSlotKey = (() => {
    const iso = lead.quote?.clientProposedDate;
    if (!iso) return "";
    const endIso = lead.quote?.clientProposedEndDate;
    const matching = modeAvailableSlots.find((sl) => sl.date === iso.slice(0, 10) && sl.startTime === iso.slice(11, 16) && (!endIso || sl.endTime === endIso.slice(11, 16)));
    return matching ? slotKey(matching) : "";
  })();
  function toggleCounterForm() {
    if (!lead.quote?.clientProposedDate) {
      // "Proponi un'altra data" sul lavoro fissato: si parte da vuoto, la data
      // di adesso non è una proposta (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md).
      setCounterSlotKey("");
      setUseManualCounterDateTime(false);
      setManualCounterDate("");
      setManualCounterStartTime("");
      setManualCounterEndTime("");
    } else {
      presetSchedule(lead.quote.clientProposedDate, lead.quote.clientProposedEndDate, {
        slot: setCounterSlotKey,
        manual: setUseManualCounterDateTime,
        date: setManualCounterDate,
        start: setManualCounterStartTime,
        end: setManualCounterEndTime,
      });
    }
    setCounterNote("");
    setCounterError(null);
    setMoveVisitId(null);
    setShowCounterForm((v) => !v);
  }
  /** "Sposta" su una visita della serie: la solita proposta, da vuota, per quella visita. */
  function openMoveVisit(visitId: string) {
    setCounterSlotKey("");
    setUseManualCounterDateTime(false);
    setManualCounterDate("");
    setManualCounterStartTime("");
    setManualCounterEndTime("");
    setCounterNote("");
    setCounterError(null);
    setMoveVisitId(visitId);
    setShowCounterForm(true);
    // Il modulo sta più in basso nella scheda: lo si porta in vista.
    requestAnimationFrame(() => document.getElementById(`move-visit-form-${lead.id}`)?.scrollIntoView({ block: "center", behavior: "smooth" }));
  }
  async function handleCounterPropose() {
    if (!lead.quote) return;
    let payload: { date: string; startTime: string; endTime: string; isManual?: boolean };
    if (modeAvailableSlots.length > 0 && !useManualCounterDateTime) {
      const slot = modeAvailableSlots.find((sl) => slotKey(sl) === counterSlotKey);
      if (!slot) return setCounterError("Scegli un orario dalla tua agenda.");
      payload = { date: slot.date, startTime: slot.startTime, endTime: slot.endTime };
    } else {
      if (!manualCounterDate) return setCounterError("Indica una data.");
      if (!manualCounterStartTime || !manualCounterEndTime) return setCounterError("Indica sia l'ora di inizio sia l'ora di fine.");
      if (manualCounterEndTime <= manualCounterStartTime) return setCounterError("L'ora di fine deve essere dopo l'ora di inizio.");
      payload = { date: manualCounterDate, startTime: manualCounterStartTime, endTime: manualCounterEndTime, isManual: true };
    }
    setCounterError(null);
    setIsCountering(true);
    try {
      await apiClient.counterProposeQuoteDate(token, lead.quote.id, { ...payload, note: counterNote.trim() || undefined, bookingId: moveVisitId ?? undefined });
      setShowCounterForm(false);
      setMoveVisitId(null);
      onChanged();
    } catch (err) {
      setCounterError(err instanceof Error ? err.message : "Errore imprevisto, riprova.");
    } finally {
      setIsCountering(false);
    }
  }

  async function handleDecline() {
    setIsDeclining(true);
    try {
      await apiClient.declineLead(token, lead.id, declineNoteDraft.trim() || undefined);
      onChanged();
    } finally {
      setIsDeclining(false);
      setConfirmingDecline(false);
    }
  }

  async function handleWithdrawQuote() {
    if (!lead.quote) return;
    setIsWithdrawing(true);
    try {
      await apiClient.withdrawQuote(token, lead.quote.id);
      onChanged();
    } finally {
      setIsWithdrawing(false);
      setConfirmingWithdraw(false);
    }
  }

  async function handleAskEarlyDone() {
    if (!booking) return;
    setEarlyDoneError(null);
    setIsAskingEarlyDone(true);
    try {
      await apiClient.askEarlyCompletion(token, booking.id);
      setAskingEarlyDone(false);
      onChanged();
    } catch (err) {
      setEarlyDoneError(err instanceof Error ? err.message : "Errore imprevisto, riprova.");
    } finally {
      setIsAskingEarlyDone(false);
    }
  }

  async function handleComplete(input: CompleteBookingInput) {
    if (!booking) return;
    await apiClient.completeBooking(token, booking.id, input);
    setShowCompleteModal(false);
    setInterruptMode(false);
    personalLinkNudgeAfterJob(myProfileId);
    onChanged();
  }

  async function handleCancelBooking(note: string | undefined) {
    if (!booking) return;
    await apiClient.cancelBookingByProfessional(token, booking.id, { note });
    setShowCancelModal(false);
    onChanged();
  }

  // Riapertura di una prenotazione annullata (richiesta esplicita
  // dell'utente: "una volta annullata dai la possibilità di riaprirla") —
  // stesso endpoint condiviso già in uso in /dashboard e /le-mie-richieste.
  const [isReopening, setIsReopening] = useState(false);
  const [reopenError, setReopenError] = useState<string | null>(null);
  async function handleReopenBooking() {
    if (!booking) return;
    setReopenError(null);
    setIsReopening(true);
    try {
      await apiClient.reopenBooking(token, booking.id);
      onChanged();
    } catch (err) {
      setReopenError(err instanceof Error ? err.message : "Errore imprevisto, riprova.");
    } finally {
      setIsReopening(false);
    }
  }

  async function handleAnswerReopen(accept: boolean) {
    if (!booking) return;
    setReopenError(null);
    setIsReopening(true);
    try {
      await apiClient.answerReopenBooking(token, booking.id, accept);
      onChanged();
    } catch (err) {
      setReopenError(err instanceof Error ? err.message : "Errore imprevisto, riprova.");
    } finally {
      setIsReopening(false);
    }
  }

  async function handleDelete() {
    setIsDeleting(true);
    try {
      await apiClient.deleteLead(token, lead.id);
      onChanged();
    } finally {
      setIsDeleting(false);
      setConfirmingDelete(false);
    }
  }

  // Precompila data e orario di un modulo con l'ultima data proposta
  // (richiesta esplicita dell'utente, docs/CHANGELOG.md §223): la fascia
  // dell'agenda se coincide, altrimenti i campi manuali già riempiti.
  function presetSchedule(
    startIso: string,
    endIso: string | null,
    set: { slot: (key: string) => void; manual: (on: boolean) => void; date: (v: string) => void; start: (v: string) => void; end: (v: string) => void },
  ) {
    const date = startIso.slice(0, 10);
    const start = startIso.slice(11, 16);
    const end = endIso ? endIso.slice(11, 16) : "";
    const matching = modeAvailableSlots.find((sl) => sl.date === date && sl.startTime === start && (!end || sl.endTime === end));
    if (matching) {
      set.slot(slotKey(matching));
      set.manual(false);
    } else {
      set.manual(true);
      set.date(date);
      set.start(start);
      set.end(end);
    }
  }

  // Aprendo il modulo del preventivo il fuoco va sul suo titolo (E7-08 del
  // controllo dell'8/11): prima restava sul corpo della pagina.
  const quoteFormTitleRef = useRef<HTMLElement>(null);
  const [quoteFormOpenings, setQuoteFormOpenings] = useState(0);
  useEffect(() => {
    if (quoteFormOpenings > 0) quoteFormTitleRef.current?.focus();
  }, [quoteFormOpenings]);

  /** Nuovo preventivo: l'orario del cliente già scelto, se è libero; altrimenti nessuno. */
  function openNewQuoteForm() {
    setSlotChangedWhileOpen(false);
    setSelectedSlotKey(requestedSlot ? slotKey(requestedSlot) : "");
    setQuoteFormOpenings((n) => n + 1);
    setShowQuoteForm(true);
  }

  function startEditingQuote() {
    if (!lead.quote) return;
    presetSchedule(lead.quote.estimatedStartDate, lead.quote.estimatedEndDate, {
      slot: setSelectedSlotKey,
      manual: setUseManualDateTime,
      date: setManualDate,
      start: setManualStartTime,
      end: setManualEndTime,
    });
    setItems(lead.quote.items.map((it) => ({ name: it.name, priceMin: it.priceMinEurCents != null ? (it.priceMinEurCents / 100).toString() : "", priceMax: it.priceMaxEurCents != null ? (it.priceMaxEurCents / 100).toString() : "" })));
    setQuoteNotes(lead.quote.notes ?? "");
    setPaymentOptions(lead.quote.paymentOptions);
    setDepositPercentDraft(String(lead.quote.depositPercent));
    setStageDrafts((lead.quote.stagePercents ?? []).map(String));
    setNoticeHours(isCancellationNoticeHours(lead.quote.cancellationNoticeHours) ? lead.quote.cancellationNoticeHours : standardNotice);
    setKeepDeposit(lead.quote.lateCancelKeepsDeposit);
    setRepeatEvery(lead.quote.repeatEvery);
    setQuoteFormOpenings((n) => n + 1);
    setShowQuoteForm(true);
  }

  // Le azioni che mostrano un form inline (preventivo, rifiuto con nota)
  // vivono nella parte espansa della scheda: dal menu la si apre prima.
  function ensureOpen() {
    if (!isOpen) onToggle();
  }

  // Cosa cambia la proposta del cliente rispetto al preventivo: `null` se
  // data e orario restano uguali e ha solo aggiunto una nota
  // (docs/CHANGELOG.md §196).
  //
  // Sull'appuntamento già fissato (il cliente non può più esserci) la
  // proposta arriva allo stesso modo, sul preventivo: stessi riquadro e
  // pulsanti, e accettandola l'appuntamento si sposta
  // (docs/changelog/2026-10-28-promemoria-whatsapp.md).
  // La proposta può stare su una sola visita di un lavoro ricorrente
  // (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md).
  const seriesVisits = booking?.recurring ? bookings.filter((visit) => visit.recurring?.seriesId === booking.recurring?.seriesId) : [];
  const dateChangeBooking = seriesVisits.find((visit) => visit.dateChange) ?? booking;
  const movingVisit = moveVisitId ? (seriesVisits.find((visit) => visit.id === moveVisitId) ?? null) : null;
  const bookedDateChange = dateChangeBooking?.dateChange?.proposedBy === "CLIENT";
  // Con "Modifica" hai proposto tu un'altra data: aspetta il cliente.
  const myBookedDateChange = dateChangeBooking?.dateChange?.proposedBy === "PROFESSIONAL" ? dateChangeBooking.dateChange : null;
  const dateChangePending = (stage === "modifica_richiesta" || bookedDateChange) && Boolean(lead.quote?.clientProposedDate);
  const proposalChange = lead.quote?.clientProposedDate
    ? scheduleChangeBetween(
        bookedDateChange && dateChangeBooking ? { start: dateChangeBooking.scheduledAt, end: dateChangeBooking.scheduledEndAt } : { start: lead.quote.estimatedStartDate, end: lead.quote.estimatedEndDate },
        { start: lead.quote.clientProposedDate, end: lead.quote.clientProposedEndDate },
      )
    : null;
  // Data proposta già finita (docs/changelog/2026-11-11-fascia-in-corso.md):
  // niente "Accetta", resta "Modifica" per proporne un'altra. Prima l'errore
  // arrivava solo dopo il tocco.
  // Data chiesta dal cliente che tocca altri lavori: lo stesso avviso del preventivo,
  // prima di accettarla (docs/changelog/2026-12-10-lavori-aggiungi-al-lavoro-migliorie.md).
  const proposalBusy = (() => {
    const start = dateChangePending ? lead.quote?.clientProposedDate : null;
    if (!start) return [];
    const end = lead.quote?.clientProposedEndDate ?? null;
    const dates = multiDayDates(start, end);
    const chosen = { date: start.slice(0, 10), start: start.slice(11, 16), end: end ? end.slice(11, 16) : null, ...(dates.length > 1 ? { dates } : {}) };
    return bookingsOverlapping(bookings, chosen, dateChangeBooking?.id ?? booking?.id);
  })();
  const proposedDatePassed = dateChangePending && !!lead.quote?.clientProposedDate && !appointmentStillAhead(lead.quote.clientProposedDate, lead.quote.clientProposedEndDate);

  // Azioni del menu hamburger, filtrate per stadio: le stesse già
  // raggiungibili dai bottoni della scheda espansa, qui a portata di un
  // click anche a scheda chiusa.
  const menuActions: CardAction[] = [];
  if (myProfileId) menuActions.push({ icon: "message-circle", text: "Messaggi", onPress: openTimeline });
  if (!gr.clientAccountDeleted) menuActions.push({ icon: "user-round", text: "Profilo del cliente", onPress: () => setShowClientProfile(true) });
  if (stage === "da_quotare") {
    menuActions.push({
      icon: "send",
      text: "Prepara il preventivo",
      onPress: () => {
        ensureOpen();
        openNewQuoteForm();
      },
    });
    menuActions.push({
      icon: "x",
      text: "Rifiuta richiesta",
      tone: "danger",
      onPress: () => {
        ensureOpen();
        setConfirmingDecline(true);
      },
    });
  }
  if (stage === "in_attesa" && lead.quote) {
    menuActions.push({
      icon: "pencil",
      text: "Modifica preventivo",
      onPress: () => {
        ensureOpen();
        startEditingQuote();
      },
    });
    menuActions.push({
      icon: "rotate-ccw",
      text: "Ritira preventivo",
      tone: "danger",
      onPress: handleWithdrawQuote,
      confirm: { question: "Ritirare questo preventivo? Il cliente non potrà più accettarlo.", confirmLabel: "Conferma", busyLabel: "Ritiro..." },
    });
  }
  if (canResendQuote) {
    menuActions.push({
      icon: "send",
      text: "Invia un nuovo preventivo",
      onPress: () => {
        ensureOpen();
        startEditingQuote();
      },
    });
  }
  if (dateChangePending && !proposedDatePassed) {
    menuActions.push({ icon: "check", text: proposalChange ? "Accetta nuova data" : "Accetta la data", onPress: handleConfirmDate });
  }
  // "Lavoro terminato" dal giorno dell'appuntamento, come in Agenda (§311, collaudo F-01),
  // oppure prima se il cliente ha già confermato che è finito
  // (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md).
  const startsLater = !!booking && new Date(booking.scheduledAt).toISOString().slice(0, 10) > wallClockToday().toISOString().slice(0, 10);
  const canComplete = booking?.status === "CONFIRMED" && (!startsLater || !!booking.clientConfirmedCompletedAt || !!booking.withdrawnAt);
  // Prima del giorno, senza la conferma del cliente: si chiede a lui, una volta.
  const canAskEarlyDone = booking?.status === "CONFIRMED" && startsLater && !booking.clientConfirmedCompletedAt && !booking.withdrawnAt && !booking.recurring;
  const earlyDoneAsked = canAskEarlyDone && !!booking?.earlyCompletionAskedAt;
  // Il professionista propone un'altra data anche senza una proposta del cliente,
  // con lo stesso modulo di "Modifica" (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md).
  const canProposeBookedDate =
    booking?.status === "CONFIRMED" && !booking.dateChange && !booking.recurring && !!lead.quote && new Date(booking.scheduledAt).getTime() > wallClockNow(now).getTime();
  // Scheda aperta: c'è già il pulsante sotto, niente doppione nel menu (giro delle novità del 17/12).
  if (canProposeBookedDate && !isOpen) {
    menuActions.push({
      icon: "calendar",
      text: "Proponi un'altra data",
      onPress: () => {
        ensureOpen();
        if (!showCounterForm) toggleCounterForm();
      },
    });
  }
  // Lavoro su più giorni già cominciato: si può interrompere prima dell'ultimo
  // giorno, e dal secondo giorno non si annulla più
  // (docs/changelog/2026-12-09-lavori-piu-giorni-interrompere.md).
  const runningDay = booking?.status === "CONFIRMED" ? jobDayOf(booking.scheduledAt, booking.scheduledEndAt, wallClockToday().toISOString().slice(0, 10), booking.skippedDays) : null;
  // Ci ha ripensato (docs/changelog/2026-12-23-ripensamento-14-giorni-recedi.md): resta solo da scrivere la parte fatta.
  const withdrawn = booking?.status === "CONFIRMED" && !!booking.withdrawnAt;
  const completeLabel = withdrawn ? "Scrivi la parte fatta" : "Lavoro terminato";
  const canInterrupt = !withdrawn && !!runningDay && !runningDay.isLast;
  const canCancelJob = booking?.status === "CONFIRMED" && !withdrawn && !(runningDay && runningDay.day > 1);
  const interruptAsked = booking?.status === "CONFIRMED" && !!booking.interruptRequestedAt;
  const openInterrupt = () => {
    setInterruptMode(true);
    setShowCompleteModal(true);
  };
  if (canComplete) {
    menuActions.push({ icon: "check", text: completeLabel, onPress: () => setShowCompleteModal(true) });
  } else if (canAskEarlyDone && !earlyDoneAsked) {
    menuActions.push({
      icon: "check",
      text: "Lavoro terminato",
      onPress: () => {
        ensureOpen();
        setEarlyDoneError(null);
        setAskingEarlyDone(true);
      },
    });
  } else if (earlyDoneAsked) {
    // Già chiesto al cliente: la voce resta, grigia, così non sembra sparita
    // (richiesta di Luca, docs/changelog/2026-11-20-lavoro-terminato-in-attesa.md).
    menuActions.push({ icon: "clock", text: "Lavoro terminato", hint: "In attesa del cliente", waiting: true, onPress: () => {} });
  }
  if (canInterrupt) {
    menuActions.push({ icon: "x", text: "Interrompi il lavoro", onPress: openInterrupt });
  }
  if (booking && canCancelJob) {
    menuActions.push({ icon: "x", text: booking.recurring && !booking.recurring.stoppedAt ? "Salta questa volta" : "Annulla il lavoro", tone: "danger", onPress: () => setShowCancelModal(true) });
  }
  // Regola simmetrica (§197): ognuno riapre solo ciò che ha annullato lui.
  if (booking?.status === "CANCELED" && booking.canceledBy === "PROFESSIONAL" && !booking.reopenRequestedBy) {
    menuActions.push({ icon: "rotate-ccw", text: "Chiedi di riaprire", onPress: handleReopenBooking });
  }
  // Il professionista segnala un problema sull'intervento (§197): cliente
  // assente, mancato pagamento, ecc. Arriva al nostro team e in chat.
  if (booking && booking.status !== "PENDING") {
    menuActions.push({ icon: "flag", text: "Qualcosa è andato male", tone: "danger", onPress: () => setShowProblemModal(true) });
  }
  // "Segnala un fatto grave" (docs/changelog/2026-12-17-segnala-un-fatto-grave.md).
  if (booking && seriousIncidentReportable(booking, new Date())) {
    menuActions.push({ icon: "shield", text: "Segnala un fatto grave", hint: "Una persona ferita, un furto, violenza o minacce", tone: "danger", onPress: () => setShowSeriousModal(true) });
  }
  if (booking) {
    menuActions.push({ icon: "calendar", text: "Vedi in agenda", onPress: () => router.push(`/dashboard/agenda?booking=${booking.id}`) });
  }
  // Documenti: il preventivo mandato in PDF (05/11/2026) e quelli del lavoro (docs/CHANGELOG.md §386).
  if (booking || lead.quote) menuActions.push({ icon: "file-text", text: "Documenti", onPress: () => setShowDocuments(true) });
  if (canDelete) {
    menuActions.push({
      icon: "trash-2",
      text: quoteWithdrawn ? "Elimina preventivo ritirato" : "Elimina richiesta",
      tone: "danger",
      onPress: handleDelete,
      confirm: { question: "Eliminare questa richiesta dalla tua lista?", confirmLabel: "Sì, elimina", busyLabel: "Eliminazione..." },
    });
  }
  menuActions.push(
    ...buildPersonalStateActions({
      token,
      guidedRequestId: gr.id,
      myState: lead.myState,
      isNew,
      onMarkedRead,
      onChanged,
      onError: setMenuError,
    }),
  );
  if (!gr.clientAccountDeleted) {
    menuActions.push({ icon: "flag", text: "Segnala richiesta", tone: "danger", onPress: () => setShowReportModal(true) });
  }

  async function handleSaveNote() {
    setIsSavingNote(true);
    try {
      await apiClient.updateLeadNote(token, lead.id, noteDraft);
    } finally {
      setIsSavingNote(false);
    }
  }

  const canceledInfo = stage === "annullata" && booking?.status === "CANCELED" ? canceledInfoForProfessional(booking, "Annullata") : null;
  const severalItems = (lead.quote?.items.length ?? 0) > 1;

  return (
    <Surface borderLeftWidth={4} borderLeftColor={toClose ? TO_CLOSE_STYLE.border : s.border} gap="0" padding={0} overflow="hidden">
      {/* Tutta l'intestazione si apre con un clic; per tastiera e lettore di
          schermo il comando è la freccia in fondo: un pulsante che contiene
          altri pulsanti (il menu delle azioni) non si legge e non si usa
          (docs/changelog/2026-10-30-tastiera.md, collaudo L-01). */}
      <YStack padding="4" gap="2" cursor="pointer" onPress={onToggle}>
        <XStack justifyContent="space-between" alignItems="flex-start" gap="2" flexWrap="wrap">
          <XStack gap="2" flexWrap="wrap" flexShrink={1} minWidth={0}>
            {/* Le richieste urgenti (costo lead maggiore, scadenza breve —
                vedi guided-requests.service) erano indistinguibili dalle
                normali: il bollino rosso è la variante semantica prevista
                dal design system proprio per questo flusso. */}
            {gr.isUrgent ? <Badge variant="urgente">Urgente</Badge> : null}
            {/* Cliente arrivato dal tuo link personale: non conta nei lavori del mese
                (docs/changelog/2026-11-08-canale-del-professionista.md). */}
            {/* Altrimenti a chi è arrivata: solo a te, scelto tra pochi o a più
                professionisti (docs/changelog/2026-11-10-richiesta-solo-per-te.md).
                Senza il dato (API non ancora aggiornata durante un rilascio) nessun bollino. */}
            {gr.fromProfessionalLink ? <Badge variant="fatto">Dal tuo link · non conta nei lavori</Badge> : lead.audience ? <AudienceBadge audience={lead.audience} /> : null}
            {/* Ordine invertito su richiesta esplicita dell'utente: lo stato
                della richiesta (StagePill) precede il bollino di modalità
                (ServiceBadge, "A domicilio"/"Consulenza online"). */}
            {/* Chi ha annullato, quando e perché, al passaggio del mouse o con un tocco
                (docs/changelog/2026-11-24-chi-ha-annullato-e-quando.md). */}
            <CanceledInfo info={canceledInfo}>
              <StagePill stage={stage} label={stage === "chiusa" ? closedStageLabel(lead) : stage === "completata" || booking?.withdrawnAt ? professionalStageLabel(stage, booking) : undefined} moreInfo={canceledInfo !== null} interrupted={Boolean(booking?.interruptedAt || booking?.withdrawnAt)} toClose={toClose && !booking?.withdrawnAt} />
            </CanceledInfo>
            <ServiceBadge online={isOnline} />
            {/* Quando serve, scelto dal cliente (§344), solo finché la richiesta aspetta
                (docs/changelog/2026-12-17-pagine-che-si-capiscono.md). */}
            {timingNote ? (
              <Text fontSize={13} fontWeight="600" color={brand.grafite70} alignSelf="center">
                {timingNote}
              </Text>
            ) : null}
            {stage === "da_quotare" ? deadlines.map((deadline) => <DeadlinePill key={deadline.label} deadline={deadline} />) : null}
          </XStack>
          {/* Da telefono data e prezzo scendono sotto il nome (riga più in
              basso): qui andavano a capo prima del nome (docs/CHANGELOG.md §349). */}
          <YStack alignItems="flex-end" gap="1" display="xs:none">
            <Text fontSize={16} color={brand.grafite70}>
              Ricevuta {formatDateTime(lead.createdAt)}
            </Text>
            {/* Per una richiesta completata, l'importo finale (esatto, da
                "Lavoro terminato") sostituisce il range preventivato: è
                l'informazione rilevante a lavoro terminato — richiesta
                esplicita dell'utente. */}
            {stage === "completata" && booking?.finalAmountEurCents != null ? (
              <Text fontFamily="body" fontWeight="800" fontSize={18} color={brand.grafite}>
                {formatEur(booking.finalAmountEurCents)}
              </Text>
            ) : priceRange && (priceRange.totalMinEurCents > 0 || priceRange.totalMaxEurCents > 0) ? (
              // Su un lavoro annullato il prezzo in grassetto sembrava da incassare (docs/changelog/2026-12-22-annullato-prezzo-non-finito-stato.md).
              <Text fontFamily="body" fontWeight={jobCanceled ? "400" : "800"} fontSize={jobCanceled ? 16 : 18} color={jobCanceled ? brand.grafite70 : brand.grafite}>
                {formatEurRange(priceRange.totalMinEurCents, priceRange.totalMaxEurCents)}
              </Text>
            ) : null}
            {/* Sotto l'importo, come da telefono: data e importo si leggono insieme
                (docs/changelog/2026-11-30-etichetta-cosa-e-successo.md). */}
            {cardBadge ? <Badge variant={cardBadge.needsAction ? "dafare" : "nuovo"}>{cardBadge.text}</Badge> : null}
          </YStack>
        </XStack>

        {/* Menu hamburger sulla riga del nome, non su quella dei badge
            (richiesta esplicita dell'utente: Urgente + stadio + modalità +
            scadenza vanno a capo e il pulsante finiva in conflitto con
            loro). */}
        <XStack alignItems="flex-start" justifyContent="space-between" gap="2">
          {/* Foto del cliente accanto al nome (richiesta esplicita
              dell'utente: riconoscere a colpo d'occhio di chi si tratta),
              iniziali se manca; niente per un account eliminato. */}
          <XStack flex={1} minWidth={0} alignItems="center" gap="2">
            {gr.clientAccountDeleted ? null : <Avatar name={clientName} imageUrl={gr.clientImageUrl} size={40} />}
            <Text flex={1} minWidth={0} fontFamily="heading" fontWeight="800" fontSize={26} color={brand.grafite}>
              {clientName}
            </Text>
          </XStack>
          <CardActionsMenu aria-label="Azioni sulla richiesta" actions={menuActions} />
        </XStack>
        <XStack display="gtXs:none" alignItems="baseline" gap="2" flexWrap="wrap">
          <Text fontSize={16} color={brand.grafite70}>
            Ricevuta {formatDateTime(lead.createdAt)}
          </Text>
          {headerAmount ? (
            <Text fontFamily="body" fontWeight={jobCanceled ? "400" : "800"} fontSize={jobCanceled ? 16 : 18} color={jobCanceled ? brand.grafite70 : brand.grafite}>
              {headerAmount}
            </Text>
          ) : null}
          {cardBadge ? <Badge variant={cardBadge.needsAction ? "dafare" : "nuovo"}>{cardBadge.text}</Badge> : null}
        </XStack>
        {/* Accanto a "Email confermata", con lo stesso aspetto: il telefono confermato con il codice su
            WhatsApp, solo il fatto e mai il numero (docs/changelog/2026-12-16-telefono-confermato.md). */}
        {!gr.clientAccountDeleted && (gr.clientEmailVerified || gr.clientPhoneConfirmed) ? (
          <XStack alignItems="center" columnGap="3" rowGap={2} flexWrap="wrap">
            {gr.clientEmailVerified ? (
              <XStack alignItems="center" gap={4}>
                <Icon name="check" size={13} color={brand.verificato} strokeWidth={2.5} />
                <Text fontSize={13} fontWeight="700" color={brand.verificato}>
                  Email confermata
                </Text>
              </XStack>
            ) : null}
            {gr.clientPhoneConfirmed ? (
              <XStack alignItems="center" gap={4} data-testid="client-phone-confirmed">
                <Icon name="check" size={13} color={brand.verificato} strokeWidth={2.5} />
                <Text fontSize={13} fontWeight="700" color={brand.verificato}>
                  {CLIENT_PHONE_CONFIRMED_LABEL}
                </Text>
              </XStack>
            ) : null}
          </XStack>
        ) : null}
        <RequestStateIndicators myState={lead.myState} />
        {menuError ? (
          <Text color={brand.urgenza} fontSize={16}>
            {menuError}
          </Text>
        ) : null}
        {/* Data/ora dell'intervento spostata subito sotto il nome
            (richiesta esplicita dell'utente, con screenshot annotato) —
            prima stava in fondo, appena sopra la freccetta di
            apertura/chiusura scheda. */}
        {/* A scheda aperta l'appuntamento e l'indirizzo stanno già nei "Dettagli
            cliente": in alto restano solo a scheda chiusa
            (docs/changelog/2026-11-18-dettagli-cliente-chiari.md). */}
        {collapsedDateTime && !(isOpen && appointmentInDetails) ? (
          <XStack alignItems="center" gap="1">
            <Icon name="calendar" size={14} color={brand.grafite70} />
            <Text fontSize={16} fontWeight={jobCanceled ? "400" : "700"} color={jobCanceled ? brand.grafite70 : brand.grafite}>
              {collapsedDateTime.label}: {collapsedDateTime.text}
            </Text>
          </XStack>
        ) : null}
        {/* "Da chiudere" da solo non diceva come (prova alla cieca del 22/12/2026). */}
        {toClose && !isOpen ? (
          <YStack gap={2}>
            <Text fontSize={16} color={TO_CLOSE_STYLE.fg}>
              L&apos;orario è passato. Hai finito? Apri la scheda e premi &quot;Lavoro terminato&quot;.
            </Text>
            {notFinishedLine}
          </YStack>
        ) : null}
        <XStack alignItems="center" gap="1">
          <Icon name="wrench" size={15} color={brand.grafite70} />
          <Text fontSize={16} color={brand.grafite70}>
            <HighlightMatch text={jobAndCity} />
          </Text>
        </XStack>
        {/* A scheda aperta la descrizione è sotto "Descrizione lavoro": in alto
            solo a scheda chiusa (docs/changelog/2026-11-18-dettagli-cliente-chiari.md). */}
        {isOpen ? null : (
          <Text fontSize={16} color={brand.grafite} lineHeight="22px">
            <HighlightMatch text={gr.description} />
          </Text>
        )}
        {/* Sotto la descrizione con l'icona, non più piccolo in un angolo tra
            i bollini (docs/CHANGELOG.md §349): è ciò che fa rispondere prima. */}
        {stage === "da_quotare" && competitorsLabel ? (
          <XStack alignItems="center" gap="1">
            <Icon name="user-round" size={14} color={brand.grafite70} />
            <Text fontSize={16} fontWeight="600" color={brand.grafite70}>
              {competitorsLabel}
            </Text>
          </XStack>
        ) : null}
        {isOpen || (isOnline && !hasCity) ? null : (
          <XStack alignItems="center" gap="1">
            <Icon name="map-pin" size={14} color={brand.grafite70} />
            <Text fontSize={16} color={brand.grafite70}>
              {isOnline ? `Zona: ${gr.city}` : (revealedAddress ?? gr.city)}
            </Text>
          </XStack>
        )}

        <XStack
          alignSelf="center"
          width={44}
          height={44}
          marginBottom={-12}
          borderRadius={999}
          alignItems="center"
          justifyContent="center"
          onPress={(e: { stopPropagation: () => void }) => {
            e.stopPropagation();
            onToggle();
          }}
          role="button"
          aria-label={isOpen ? "Chiudi la richiesta" : "Apri la richiesta"}
          aria-expanded={isOpen}
        >
          <Icon name={isOpen ? "chevron-up" : "chevron-down"} size={18} color={brand.grafite70} />
        </XStack>
      </YStack>
      <ArchivedRestoreBar token={token} guidedRequestId={gr.id} myState={lead.myState} onChanged={onChanged} />

      {isOpen ? (
        <YStack paddingHorizontal="4" paddingBottom="4" gap="4" borderTopWidth={1} borderTopColor={brand.filetto}>
          {/* Babysitter e Dogsitter: "Segnala un fatto grave" in vista anche per il professionista
              (Luca 17/12/2026, docs/changelog/2026-12-17-mestieri-di-cura-migliorie.md). */}
          {booking && isCareCategory(gr.categorySlug) && seriousIncidentReportable(booking, new Date()) ? (
            <YStack marginTop="3" alignItems="flex-start">
              <CardButton tone="danger" onPress={() => setShowSeriousModal(true)}>
                Segnala un fatto grave
              </CardButton>
            </YStack>
          ) : null}
          {dateChangePending && lead.quote?.clientProposedDate ? (
            proposalChange ? (
              <ScheduleChangeBox
                marginTop="3"
                title={`Il cliente ha richiesto una modifica ${scheduleChangeOf(proposalChange)}`}
                beforeLabel="Data originale"
                beforeText={bookedDateChange && dateChangeBooking ? formatSlotRange(dateChangeBooking.scheduledAt, dateChangeBooking.scheduledEndAt, dateChangeBooking.skippedDays) : formatSlotRange(lead.quote.estimatedStartDate, lead.quote.estimatedEndDate, lead.quote.skippedDays)}
                afterLabel="Nuova data richiesta"
                afterText={formatSlotRange(lead.quote.clientProposedDate, lead.quote.clientProposedEndDate)}
                note={lead.quote.clientProposedNote}
                struck={!bookedDateChange}
              />
            ) : (
              // Stessa data e stesso orario: il cliente ha solo aggiunto una
              // nota, niente "prima → ora" (docs/CHANGELOG.md §196).
              <ScheduleChangeBox
                marginTop="3"
                title="Il cliente ha aggiunto una nota (data e orario invariati)"
                afterLabel="Appuntamento"
                afterText={formatSlotRange(lead.quote.clientProposedDate, lead.quote.clientProposedEndDate)}
                note={lead.quote.clientProposedNote}
              />
            )
          ) : lead.quote?.status === "SENT" && lead.quote.clientNote ? (
            // Nota del cliente senza cambio di data: il preventivo resta
            // accettabile, qui la si legge e basta (docs/CHANGELOG.md §196).
            <ScheduleChangeBox
              marginTop="3"
              title="Il cliente ha aggiunto una nota (data e orario invariati)"
              afterLabel="Appuntamento"
              afterText={formatSlotRange(lead.quote.estimatedStartDate, lead.quote.estimatedEndDate, lead.quote.skippedDays)}
              note={lead.quote.clientNote}
            />
          ) : null}
          {proposalBusy.length > 0 ? <BusyTimeNotice bookings={proposalBusy} accepting /> : null}
          {myBookedDateChange && dateChangeBooking ? (
            <ScheduleChangeBox
              marginTop="3"
              title={myBookedDateChange.extraDay ? "Hai chiesto un giorno in più: in attesa del cliente" : "Hai proposto un'altra data: in attesa del cliente"}
              beforeLabel={myBookedDateChange.extraDay ? "Adesso" : "Appuntamento di adesso"}
              beforeText={formatSlotRange(dateChangeBooking.scheduledAt, dateChangeBooking.scheduledEndAt, dateChangeBooking.skippedDays)}
              afterLabel={myBookedDateChange.extraDay ? "Con il giorno in più" : "Nuova data proposta"}
              afterText={formatSlotRange(myBookedDateChange.start, myBookedDateChange.end)}
              note={myBookedDateChange.note}
              struck={false}
            />
          ) : null}
          {dateChangeBooking?.dateChange ? <DateRoundsHint rounds={dateChangeBooking.dateChange.rounds} onMessage={myProfileId ? openTimeline : null} /> : null}

          <XStack flexWrap="wrap" gap="4" paddingTop="3">
            {/* Sezione 1 — Descrizione lavoro: prima il lavoro, poi chi lo chiede
                (richiesta di Luca, docs/changelog/2026-11-11-fascia-in-corso.md). */}
            <YStack flex={1} minWidth={260} gap="2">
              <Text fontSize={13} fontWeight="800" color={brand.grafite70} textTransform="uppercase">
                Descrizione lavoro
              </Text>
              <Text fontSize={16} color={brand.grafite} lineHeight="19px">
                <HighlightMatch text={gr.description} />
              </Text>
              {/* Babysitter e Dogsitter: incontro di conoscenza e dichiarazione del proprietario
                  (docs/changelog/2026-12-17-mestieri-di-cura-incontro-emergenze.md). */}
              {gr.meetingMode ? (
                <YStack gap={2} data-testid="care-meeting-pro">
                  <Text fontSize={15} fontWeight="700" color={brand.grafite}>
                    {careMeetingLine(gr.meetingMode)}
                  </Text>
                  <Text fontSize={13} color={brand.grafite70}>
                    {CARE_MEETING_PRO_NOTE}
                  </Text>
                </YStack>
              ) : null}
              {gr.petDeclared ? (
                <Text fontSize={13} color={brand.grafite70} data-testid="pet-declared-pro">
                  {PET_DECLARATION_PRO_NOTE}
                </Text>
              ) : null}
              {gr.photoUrls.length > 0 ? (
                <XStack gap="2" className="scroll-fade" style={{ overflowX: "auto" }}>
                  {gr.photoUrls.map((url, i) => (
                    <YStack
                      key={url}
                      width={72}
                      height={72}
                      borderRadius={10}
                      overflow="hidden"
                      borderWidth={1}
                      borderColor={brand.filetto}
                      cursor="pointer"
                      onPress={() => setOpenPhotoIndex(i)}
                      role="button"
                      aria-label={`Apri foto ${i + 1}`}
                    >
                      <MediaPreview url={url} />
                    </YStack>
                  ))}
                </XStack>
              ) : null}
            </YStack>

            {/* Sezione 2 — Dettagli cliente. Sfondo colorato (richiesta
                esplicita dell'utente: "fai visualizzare meglio la sezione
                dettagli cliente magari colorando lo sfondo") — stesso
                trattamento già in uso per "Sezione 3 — Preventivo" più
                sotto in questo file, per coerenza visiva tra le due
                sezioni "a riquadro" della card. */}
            <YStack
              flex={1}
              minWidth={260}
              gap="2"
              padding="3"
              borderRadius={radiusDoc}
              backgroundColor={brand.gesso}
              borderWidth={1}
              borderColor={brand.filetto}
            >
              <Text fontSize={13} fontWeight="800" color={brand.grafite70} textTransform="uppercase">
                Dettagli cliente
              </Text>
              {gr.clientAccountDeleted ? (
                <Text fontSize={16} color={brand.grafite70}>
                  L&apos;account di questo cliente è stato eliminato.
                </Text>
              ) : (
                <>
                  {/* Riquadro rifatto con un solo stile (docs/changelog/2026-11-18-dettagli-cliente-chiari.md,
                      richiesta esplicita dell'utente: "vari formati e varie scritte, non si
                      capiscono"): un nome in grassetto, righe con icona grigia, contatti come
                      pulsanti tutti uguali. Il nome cliccabile è sempre quello dell'account (apre
                      il profilo del cliente, con la freccia); se nella richiesta c'è un altro nome
                      (chi riceve il professionista sul lavoro) va sotto, non cliccabile (richiesta
                      di Luca, docs/changelog/2026-11-19-pagamento-scelto-al-professionista.md). */}
                  <YStack gap={2}>
                    <XStack
                      alignItems="center"
                      gap={4}
                      cursor="pointer"
                      alignSelf="flex-start"
                      minHeight={32}
                      role="button"
                      aria-label={`Vedi il profilo di ${clientName}`}
                      onPress={() => setShowClientProfile(true)}
                    >
                      <Text fontSize={18} fontWeight="800" color={brand.grafite}>
                        {clientName}
                      </Text>
                      <Icon name="chevron-right" size={16} color={brand.cianografiaScuro} strokeWidth={2.25} />
                    </XStack>
                    {recipientNameDiffers ? (
                      <Text fontSize={14} color={brand.grafite70}>
                        Nome sulla richiesta:{" "}
                        <Text fontSize={14} fontWeight="700" color={brand.grafite}>
                          {recipientFullName}
                        </Text>
                      </Text>
                    ) : null}
                  </YStack>
                  {appointmentInDetails && booking?.scheduledAt ? (
                    <ClientDetailRow icon="calendar">{jobCanceled ? "Era fissato: " : ""}{formatSlotRange(booking.scheduledAt, booking.scheduledEndAt, booking.skippedDays)}</ClientDetailRow>
                  ) : null}
                  {isOnline ? (
                    // Online non c'è un indirizzo da nascondere: solo la zona, se il cliente l'ha scritta.
                    hasCity ? <ClientDetailRow icon="map-pin">Zona: {gr.city}</ClientDetailRow> : null
                  ) : (
                    <ClientDetailRow icon="map-pin">{revealedAddress ?? gr.city}</ClientDetailRow>
                  )}
                  {revealedPhone || revealedEmail || (!isOnline && revealedAddress) ? (
                    <YStack gap="2" paddingTop="1">
                      <XStack gap={6}>
                        {revealedPhone ? <ContactTile href={`tel:${revealedPhone}`} icon="phone" label="Chiama" /> : null}
                        {whatsAppLink ? <ContactTile href={whatsAppLink} icon="message-circle" label="WhatsApp" external /> : null}
                        {revealedEmail ? <ContactTile href={`mailto:${revealedEmail}`} icon="mail" label="Email" /> : null}
                        {!isOnline && revealedAddress ? (
                          <ContactTile
                            href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(revealedAddress)}`}
                            icon="map-pin"
                            label="Mappa"
                            external
                          />
                        ) : null}
                      </XStack>
                      {/* Numero ed email da leggere o copiare, piccoli e senza link: i
                          pulsanti sopra fanno già chiamare e scrivere. */}
                      {revealedPhone || revealedEmail ? (
                        <Text fontSize={13} color={brand.grafite70} style={{ overflowWrap: "anywhere", userSelect: "text" }}>
                          {[revealedPhone ? formatPhoneForDisplay(revealedPhone) : null, revealedEmail].filter(Boolean).join(" · ")}
                        </Text>
                      ) : null}
                    </YStack>
                  ) : null}
                  {/* Babysitter e Dogsitter: contatto di emergenza (e veterinario, solo Dogsitter) scritti dal cliente, con gli altri contatti
                      (docs/changelog/2026-12-17-mestieri-di-cura-incontro-emergenze.md). */}
                  {booking && booking.status !== "CANCELED" && emergencyInfoAsked(gr.categorySlug) ? (
                    <YStack gap={2} paddingTop="1" data-testid="emergency-pro">
                      <Text fontSize={13} fontWeight="800" color={brand.grafite70} textTransform="uppercase">
                        {EMERGENCY_TITLE}
                      </Text>
                      {emergency112First(gr.categorySlug) ? (
                        <Text fontSize={15} fontWeight="700" color={brand.grafite} data-testid="emergency-112">
                          {EMERGENCY_112_FIRST}{" "}
                          <a href="tel:112" style={{ color: brand.cianografiaScuro, fontWeight: 700 }}>
                            {EMERGENCY_112_LINK}
                          </a>
                          .
                        </Text>
                      ) : null}
                      {booking.emergencyContactPhone || booking.vetPhone || booking.vetConsent ? (
                        <>
                          {booking.emergencyContactPhone ? (
                            <Text fontSize={15} color={brand.grafite} style={{ overflowWrap: "anywhere", userSelect: "text" }}>
                              {emergencyContactProLabel(gr.categorySlug)}: {[booking.emergencyContactName, formatPhoneForDisplay(booking.emergencyContactPhone)].filter(Boolean).join(" · ")}{" "}
                              <a href={`tel:${booking.emergencyContactPhone}`} style={{ color: brand.cianografiaScuro, fontWeight: 700 }}>
                                Chiama
                              </a>
                            </Text>
                          ) : null}
                          {booking.vetPhone ? (
                            <Text fontSize={15} color={brand.grafite} style={{ overflowWrap: "anywhere", userSelect: "text" }}>
                              {EMERGENCY_VET_LABEL}: {[booking.vetName, formatPhoneForDisplay(booking.vetPhone)].filter(Boolean).join(" · ")}{" "}
                              <a href={`tel:${booking.vetPhone}`} style={{ color: brand.cianografiaScuro, fontWeight: 700 }}>
                                Chiama
                              </a>
                            </Text>
                          ) : null}
                          {booking.vetConsent ? (
                            <Text fontSize={13} color={brand.grafite70}>
                              {VET_CONSENT_PRO}
                            </Text>
                          ) : null}
                        </>
                      ) : (
                        <Text fontSize={13} color={brand.grafite70}>
                          {EMERGENCY_PRO_EMPTY}
                        </Text>
                      )}
                    </YStack>
                  ) : null}
                  {!booking ? (
                    <Text fontSize={13} color={brand.grafite70} fontStyle="italic">
                      {/* Online non c'è un indirizzo (docs/changelog/2026-11-24-domicilio-online-nelle-notifiche.md). */}
                      {isOnline ? "Telefono ed email saranno visibili qui ad accettazione del preventivo." : "Telefono, email e indirizzo saranno visibili qui ad accettazione del preventivo."}
                    </Text>
                  ) : null}
                  {/* Tasto Chat in fondo ai "Dettagli cliente" (richiesta
                      esplicita dell'utente), solo quando le azioni in fondo
                      alla scheda non hanno già "Contatta/Cronologia", che apre
                      la stessa conversazione (docs/CHANGELOG.md §228). */}
                  {stage === "scaduta" || stage === "chiusa" ? (
                    <XStack gap="2" flexWrap="wrap" paddingTop="1">
                      <XStack paddingHorizontal="3" paddingVertical={8} borderRadius={10} backgroundColor={brand.cianografiaVelo} cursor="pointer" gap="1" alignItems="center" onPress={openTimeline}>
                        <Text fontSize={13} fontWeight="700" color={brand.cianografiaScuro}>
                          Chat
                        </Text>
                        <UnreadDot count={effectiveUnreadCount} />
                      </XStack>
                    </XStack>
                  ) : null}
                </>
              )}
            </YStack>
          </XStack>

          {/* Sezione 3 — Preventivo */}
          {lead.quote ? (
            <YStack gap="2" padding="3" borderRadius={20} backgroundColor={brand.gesso} borderWidth={1} borderColor={brand.filetto}>
              <Text fontSize={16} fontWeight="800" color={brand.grafite}>
                {stage === "accettata" || stage === "completata" || stage === "annullata" ? "Preventivo accettato" : "Il tuo preventivo"}
              </Text>
              {lead.quote.items.map((item) => (
                <XStack key={item.id} justifyContent="space-between" alignItems="baseline" gap="3">
                  {/* Nome in grigio e importo scuro, come nella scheda del cliente
                      (docs/changelog/2026-11-11-voci-prezzo-in-colonna.md). */}
                  <Text fontSize={16} color={brand.grafite70} flexShrink={1} minWidth={0}>
                    {item.name}
                  </Text>
                  {/* Con una voce sola niente importo: lo dice già "Prezzo" qui sotto, come per il
                      cliente (docs/changelog/2026-11-24-voce-unica-nel-preventivo.md). Con più voci
                      una riga a puntini porta l'occhio dal nome all'importo, che su computer è lontano
                      (docs/changelog/2026-11-24-chi-ha-annullato-e-quando.md). */}
                  {severalItems ? (
                    <>
                      <YStack className="price-leader" data-testid="price-leader" flex={1} minWidth={16} alignSelf="flex-end" marginBottom={5} borderBottomWidth={1} borderStyle="dotted" borderColor={brand.grafite70} opacity={0.45} aria-hidden />
                      <Text fontSize={16} color={brand.grafite} flexShrink={0} style={{ fontVariantNumeric: "tabular-nums" }}>
                        {formatEurRange(item.priceMinEurCents, item.priceMaxEurCents)}
                      </Text>
                    </>
                  ) : null}
                </XStack>
              ))}
              {stage === "completata" && booking?.finalAmountEurCents != null ? (
                <YStack borderTopWidth={1} borderTopColor={brand.filetto} paddingTop={6} marginTop={2} gap={2}>
                <XStack justifyContent="space-between">
                  <Text fontSize={16} fontWeight="800" color={brand.grafite}>
                    Importo finale
                  </Text>
                  <Text fontSize={16} fontWeight="800" color={brand.cianografiaScuro}>
                    {formatEurCents(booking.finalAmountEurCents)}
                  </Text>
                </XStack>
                {/* Il preventivo sotto l'importo finale, solo per confronto (Luca sì il 21/12,
                    docs/changelog/2026-12-21-annulla-date-prezzo-motivo.md). */}
                {priceRange && priceRange.totalMaxEurCents > 0 && (priceRange.totalMinEurCents !== booking.finalAmountEurCents || priceRange.totalMaxEurCents !== booking.finalAmountEurCents) ? (
                  <Text fontSize={13} color={brand.grafite70} data-testid="quote-price-compare">
                    Per confronto, il preventivo era {formatEurRange(priceRange.totalMinEurCents, priceRange.totalMaxEurCents)}.
                  </Text>
                ) : null}
                {/* L'importo confermato non si cambia più: se è sbagliato, la strada è dirlo al cliente
                    (Luca sì il 22/12, docs/changelog/2026-12-22-importo-sbagliato.md). */}
                {myProfileId ? (
                  <Text fontSize={13} color={brand.grafite70} data-testid="final-amount-mistake">
                    Hai sbagliato l&apos;importo? Non si cambia più:{" "}
                    <button
                      type="button"
                      onClick={openTimeline}
                      style={{ background: "none", border: "none", padding: 0, cursor: "pointer", color: brand.cianografiaScuro, fontWeight: 700, fontSize: "inherit", fontFamily: "inherit", textDecoration: "underline", textUnderlineOffset: 2 }}
                    >
                      scrivilo al cliente in Messaggi
                    </button>
                    .
                  </Text>
                ) : null}
                </YStack>
              ) : priceRange && (priceRange.totalMinEurCents > 0 || priceRange.totalMaxEurCents > 0) ? (
                <XStack justifyContent="space-between" borderTopWidth={1} borderTopColor={brand.filetto} paddingTop={6} marginTop={2}>
                  <Text fontSize={16} fontWeight="800" color={brand.grafite}>
                    Prezzo
                  </Text>
                  <Text fontSize={16} fontWeight="800" color={brand.grafite}>
                    {formatEurRange(priceRange.totalMinEurCents, priceRange.totalMaxEurCents)}
                  </Text>
                </XStack>
              ) : null}
              {stage !== "accettata" && stage !== "completata" && stage !== "annullata" ? (
                <Text fontSize={13} color={brand.grafite70}>
                  Pagamento offerto:{" "}
                  {lead.quote.paymentOptions
                    .map((choice) => QUOTE_PAYMENT_OPTION_LABEL[choice].toLowerCase())
                    .join("; ")}
                  {lead.quote.paymentOptions.some(paymentChoiceIsOnline) ? ` (acconto online ${lead.quote.depositPercent}%)` : ""}
                  {`. Preavviso per annullare: ${cancellationNoticeLabel(lead.quote.cancellationNoticeHours)}`}
                  {lead.quote.lateCancelKeepsDeposit ? ", poi l'acconto resta a te, al massimo il 30% del prezzo" : ""}
                </Text>
              ) : null}
              {lead.quote.repeatEvery ? (
                <Text fontSize={13} fontWeight="700" color={brand.verificato}>
                  {recurringSummary(lead.quote.repeatEvery)}
                </Text>
              ) : null}
            </YStack>
          ) : null}

          {/* Fattura o ricevuta chiesta dal cliente (docs/CHANGELOG.md §378): i dati da copiare e, senza partita IVA, la ricevuta. */}
          {booking?.invoiceRequest && booking.status !== "CANCELED" ? (
            <ProfessionalInvoiceRequestBox
              request={booking.invoiceRequest}
              receipt={booking.clientDocumentKind === "RECEIPT"}
              courtesyHref={booking.status === "COMPLETED" && booking.clientDocumentKind === "RECEIPT" ? `/dashboard/documenti/cortesia/${booking.id}` : undefined}
            />
          ) : null}
          {/* La ricevuta anche senza richiesta, a lavoro terminato (§378); con la partita IVA la fattura la fa col suo programma (docs/changelog/2026-10-30-documenti-snelli.md). */}
          {booking && !booking.invoiceRequest && booking.status === "COMPLETED" && booking.clientDocumentKind === "RECEIPT" ? (
            <Link href={`/dashboard/documenti/cortesia/${booking.id}`} style={{ color: brand.cianografiaScuro, fontWeight: 700, fontSize: 13 }}>
              {booking.courtesyDocument ? `Apri: ${booking.courtesyDocument.label}` : "Prepara la ricevuta per il cliente"}
            </Link>
          ) : null}
          {/* Importo cambiato dopo il PDF scaricato, per esempio per un rimborso: il documento va rifatto (§381). */}
          {booking?.courtesyDocument?.amountChanged && booking.courtesyDocument.kind === "RECEIPT" && booking.status !== "CANCELED" ? (
            <Link href={`/dashboard/documenti/cortesia/${booking.id}`} style={{ textDecoration: "none" }}>
              <Text fontSize={13} fontWeight="700" color={brand.ottoneScuro}>
                L&apos;importo è cambiato dopo il PDF: scarica di nuovo la ricevuta e ridalla al cliente →
              </Text>
            </Link>
          ) : null}
          {/* Segnalazione del professionista sul lavoro (§197): ultima inviata e a che punto è. */}
          {booking?.professionalProblemReport ? (
            <Text fontSize={13} color={brand.grafite70}>
              Hai segnalato un problema ({formatDateTime(booking.professionalProblemReport.createdAt)}): {booking.professionalProblemReport.reason.toLowerCase()}.{" "}
              {booking.professionalProblemReport.status === "OPEN"
                ? "Il nostro team la sta verificando."
                : booking.professionalProblemReport.status === "RESOLVED"
                  ? "Il nostro team l'ha accolta."
                  : "Il nostro team l'ha esaminata e chiusa senza misure."}
            </Text>
          ) : null}
          {/* Promemoria e risposta del cliente (docs/changelog/2026-10-28-promemoria-whatsapp.md). */}
          {/* Fino a quando il cliente annulla senza perdere niente, con giorno e ora (Luca, 11/11,
              docs/changelog/2026-11-11-rosso-solo-errori.md); dentro il preavviso, che l'acconto
              resta a lui (Luca, 13/11). Frasi da una sola fonte (docs/changelog/2026-11-13-annullare-una-fonte.md). */}
          {booking?.status === "CONFIRMED" && lead.quote ? (
            <CancellationTermsLines
              terms={cancellationTerms({
                phase: cancellationPhase(booking.scheduledAt, booking.scheduledEndAt, lead.quote.cancellationNoticeHours, now, booking.withdrawalUntil),
                start: booking.scheduledAt,
                hours: lead.quote.cancellationNoticeHours,
                money: bookingCancellationMoney(booking.payment, booking.depositKeptOnLateCancel, quotePriceTotals(lead.quote.items)),
                withdrawalUntil: booking.withdrawalUntil,
                now,
                stage: "booked",
                audience: "professional",
              })}
              testId="pro-cancel"
            />
          ) : null}
          {booking ? <AppointmentReplyStatus booking={booking} /> : null}
          {/* Annullato dal cliente dentro il preavviso che hai scelto (docs/CHANGELOG.md §347). */}
          {booking?.status === "CANCELED" && booking.canceledBy === "CLIENT" && booking.canceledLate ? (
            <Text fontSize={13} color={brand.ottoneScuro} fontWeight="600">
              Il cliente ha annullato con meno preavviso di quello che chiedi.
            </Text>
          ) : null}
          {/* Segnalazione del cliente sul lavoro (docs/CHANGELOG.md §164). */}
          {/* Pagamento del lavoro (docs/CHANGELOG.md §168). */}
          {booking?.payment && (booking.status !== "CANCELED" || booking.payment.paidEurCents > 0) ? (
            <JobPaymentStatus
              payment={booking.payment}
              audience="professional"
              issueOpen={issueOpen}
              // Totale e "resta a fine lavoro" solo su un lavoro ancora in piedi: su uno annullato contano i soldi presi, non il preventivo.
              priceRange={priceRange && booking.status !== "CANCELED" ? { minEurCents: priceRange.totalMinEurCents, maxEurCents: priceRange.totalMaxEurCents } : undefined}
            />
          ) : null}
          {/* Contestazione in banca: la sua spiegazione per le prove (docs/changelog/2026-10-28-stripe-prova.md). */}
          {booking?.payment?.bankDispute ? (
            <BankDisputeNotePanel
              dispute={booking.payment.bankDispute}
              onSave={async (input) => {
                await apiClient.saveBankDisputeNote(token, booking.id, input);
                onChanged();
              }}
              uploadPhoto={(file) => apiClient.uploadBookingCompletionPhoto(token, file).then((r) => r.imageUrl)}
            />
          ) : null}
          {booking?.issue ? (
            <JobIssuePanel
              issue={booking.issue}
              onOpenChat={myProfileId ? openTimeline : undefined}
              onRespond={async (response) => {
                await apiClient.respondToJobIssue(token, booking.id, { response });
                onChanged();
              }}
              onOfferRefund={async (amountEurCents) => {
                await apiClient.offerJobIssueRefund(token, booking.id, amountEurCents);
                onChanged();
              }}
              onAnswerInfo={async (response) => {
                await apiClient.answerJobIssueInfo(token, booking.id, response);
                onChanged();
              }}
              onAppeal={async (text) => {
                await apiClient.appealJobIssue(token, booking.id, text);
                onChanged();
              }}
            />
          ) : null}

          {/* Sezione 4 — Note personali */}
          <YStack gap="2">
            <Text fontSize={13} fontWeight="700" color={brand.grafite}>
              Note personali (solo per te)
            </Text>
            <textarea aria-label="Note personali"
              ref={(el) => {
                noteTextareaRef.current = el;
                autoGrowNote(el);
              }}
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              onBlur={() => noteChanged && handleSaveNote()}
              placeholder="Es. portare il pezzo di ricambio, citofono guasto..."
              rows={2}
              style={{ width: "100%", padding: 8, borderRadius: radiusDoc, border: `1px solid ${brand.bordoCampo}`, fontSize: 16, fontFamily: "inherit", color: brand.grafite, resize: "none", overflow: "hidden" }}
            />
            {noteChanged ? (
              <CardButton waitingLabel={isSavingNote ? "Salvataggio…" : undefined} alignSelf="flex-start" disabled={isSavingNote} opacity={1} onPress={handleSaveNote}>
                Salva
              </CardButton>
            ) : null}
          </YStack>

          {/* Sezione 5 — Timeline mini */}
          {stage !== "scaduta" && stage !== "chiusa" ? (
            <YStack gap="2">
              <Text fontSize={13} fontWeight="800" color={brand.grafite70} textTransform="uppercase">
                Andamento
              </Text>
              <MiniTimeline stage={stage} />
            </YStack>
          ) : null}

          {/* Sezione 6 — Azioni */}
          <YStack gap="3" borderTopWidth={1} borderTopColor={brand.filetto} paddingTop="3">
            {stage === "da_quotare" ? (
              <XStack gap="2" flexWrap="wrap">
                {/* "Prepara il preventivo", e sparisce a modulo aperto: due
                    "Invia preventivo" con esiti diversi (uno apriva, l'altro
                    inviava) erano un errore da un tocco (docs/CHANGELOG.md §349). */}
                {!showQuoteForm ? (
                  <CardButton tone="primary" onPress={openNewQuoteForm}>
                    Prepara il preventivo
                  </CardButton>
                ) : null}
                <ContactButton onPress={openTimeline} unreadCount={effectiveUnreadCount} />
                {!confirmingDecline ? (
                  <CardButton tone="danger" onPress={() => setConfirmingDecline(true)}>
                    Rifiuta
                  </CardButton>
                ) : null}
              </XStack>
            ) : null}

            {stage === "in_attesa" ? (
              <XStack gap="2" flexWrap="wrap" alignItems="center">
                {/* Richiesta esplicita dell'utente: reso "più simile a un
                    pulsante" (prima variant="ghost", quasi solo testo) —
                    ottone/giallo, stesso token semantico già in uso per lo
                    stadio "modifica_richiesta"/"in attesa di modifica" in
                    tutto il resto di questa pagina. */}
                <CardButton fill={brand.ottone} onPress={startEditingQuote}>
                  Modifica preventivo
                </CardButton>
                <ContactButton onPress={openTimeline} unreadCount={effectiveUnreadCount} />
                {confirmingWithdraw ? (
                  <>
                    <Text fontSize={13} color={brand.urgenza}>
                      Ritirare questo preventivo?
                    </Text>
                    <CardButton tone="dangerSolid" disabled={isWithdrawing} onPress={handleWithdrawQuote}>
                      {isWithdrawing ? "Ritiro..." : "Conferma"}
                    </CardButton>
                    <CardButton onPress={() => setConfirmingWithdraw(false)}>Annulla</CardButton>
                  </>
                ) : (
                  <CardButton tone="danger" onPress={() => setConfirmingWithdraw(true)}>
                    Ritira preventivo
                  </CardButton>
                )}
              </XStack>
            ) : null}

            {stage === "modifica_richiesta" ? (
              <XStack gap="2" flexWrap="wrap">
                {proposedDatePassed ? null : (
                  <CardButton fill={brand.verificato} disabled={isConfirmingDate} onPress={handleConfirmDate}>
                    {isConfirmingDate ? "Conferma..." : proposalChange ? "Accetta nuova data" : "Accetta la data"}
                  </CardButton>
                )}
                {/* "Modifica" con sfondo, come "Modifica preventivo" e come
                    il cliente (richiesta esplicita dell'utente, prima
                    "Proponi altra data" quasi solo testo). */}
                <CardButton
                  fill={brand.ottone}
                  onPress={toggleCounterForm}
                >
                  Modifica
                </CardButton>
                <ContactButton onPress={openTimeline} unreadCount={effectiveUnreadCount} />
                <CardButton tone="danger" disabled={isRejectingDate} onPress={handleRejectDate}>
                  {isRejectingDate ? "..." : "Rifiuta la proposta"}
                </CardButton>
              </XStack>
            ) : null}
            {(stage === "modifica_richiesta" || bookedDateChange) && proposedDatePassed && !dateAnswerError ? (
              <Text fontSize={13} color={brand.grafite70}>
                La data proposta è già passata: proponine un&apos;altra con &quot;Modifica&quot;.
              </Text>
            ) : stage === "modifica_richiesta" && !dateAnswerError ? (
              <Text fontSize={13} color={brand.grafite70}>
                Poi il cliente accetta il preventivo con quella data.
              </Text>
            ) : null}
            {(stage === "modifica_richiesta" || bookedDateChange) && dateAnswerError ? (
              <Text role="alert" color={brand.urgenza} fontSize={16}>
                {dateAnswerError}
              </Text>
            ) : null}

            {/* Con la data nuova il preavviso può essere già iniziato (docs/changelog/2026-11-13-annullare-spostamento.md). */}
            {bookedDateChange && booking && lead.quote?.clientProposedDate && !proposedDatePassed
              ? (() => {
                  const line = rescheduleCancellationLine({
                    start: lead.quote.clientProposedDate,
                    end: lead.quote.clientProposedEndDate,
                    hours: lead.quote.cancellationNoticeHours,
                    withdrawalUntil: booking.withdrawalUntil,
                    money: bookingCancellationMoney(booking.payment, booking.depositKeptOnLateCancel, quotePriceTotals(lead.quote.items)),
                    audience: "professional",
                    now,
                  });
                  return line ? (
                    <Text fontSize={13} color={brand.grafite70} data-testid="pro-reschedule-cancel">
                      {line.text}
                    </Text>
                  ) : null;
                })()
              : null}
            {bookedDateChange ? (
              // Stessi pulsanti della modifica di un preventivo; "Contatta" è già sotto, con il lavoro.
              <XStack gap="2" flexWrap="wrap">
                {proposedDatePassed ? null : (
                  <CardButton fill={brand.verificato} disabled={isConfirmingDate} onPress={handleConfirmDate}>
                    {isConfirmingDate ? "Conferma..." : "Accetta nuova data"}
                  </CardButton>
                )}
                <CardButton fill={brand.ottone} onPress={toggleCounterForm}>
                  Modifica
                </CardButton>
                <CardButton tone="danger" disabled={isRejectingDate} onPress={handleRejectDate}>
                  {isRejectingDate ? "..." : "Rifiuta la proposta"}
                </CardButton>
              </XStack>
            ) : null}

            {stage === "accettata" || stage === "completata" || stage === "annullata" ? (
              <XStack gap="2" flexWrap="wrap">
                {/* Stessi bottoni già in uso in /dashboard (AcceptedJobCard) —
                    richiesta esplicita dell'utente di implementarli identici
                    qui: "Lavoro terminato"/"Annulla intervento" finché la
                    prenotazione è CONFIRMED. */}
                {canComplete ? (
                  <>
                    {/* Turchese su richiesta esplicita dell'utente — stesso hex
                        già in uso per lo stato "Completata" in STAGE_STYLE
                        sopra, coerenza cromatica tra il bottone che porta a
                        quello stato e lo stato stesso. */}
                    <CardButton compactOnPhone fill="#0E7F7A" onPress={() => setShowCompleteModal(true)}>
                      {completeLabel}
                    </CardButton>
                  </>
                ) : null}
                {/* Chi ha annullato chiede di riaprire, l'altro accetta (collaudo F-08). */}
                {booking?.status === "CANCELED" && booking.canceledBy === "PROFESSIONAL" && !booking.reopenRequestedBy ? (
                  <CardButton compactOnPhone fill={brand.verificato} onPress={handleReopenBooking} disabled={isReopening}>
                    {isReopening ? "Invio..." : "Chiedi di riaprire"}
                  </CardButton>
                ) : null}
                {booking?.status === "CANCELED" && booking.reopenRequestedBy === "CLIENT" ? (
                  <>
                    <CardButton compactOnPhone fill={brand.verificato} onPress={() => handleAnswerReopen(true)} disabled={isReopening}>
                      Accetta di riaprire
                    </CardButton>
                    <CardButton compactOnPhone tone="danger" onPress={() => handleAnswerReopen(false)} disabled={isReopening}>
                      Non riaprire
                    </CardButton>
                  </>
                ) : null}
                {/* Bug reale corretto: il link portava sempre alla data odierna
                    del calendario "Prenotazioni" invece che alla data vera
                    dell'appuntamento (spesso settimane avanti/indietro),
                    facendola sembrare assente dall'agenda. Il parametro
                    `?booking=` (letto da /dashboard/agenda) naviga alla data
                    esatta e apre subito il pannello di dettaglio. */}
                {canProposeBookedDate && !showCounterForm ? (
                  <CardButton compactOnPhone onPress={toggleCounterForm}>
                    Proponi un&apos;altra data
                  </CardButton>
                ) : null}
                <Link href={booking ? `/dashboard/agenda?booking=${booking.id}` : "/dashboard/agenda"} style={{ textDecoration: "none" }}>
                  <CardButton compactOnPhone fill={brand.verificato}>Vedi in agenda</CardButton>
                </Link>
                <ContactButton compactOnPhone onPress={openTimeline} unreadCount={effectiveUnreadCount} />
                {/* Annulla sempre per ultimo (richiesta esplicita dell'utente).
                    Il giorno del lavoro resta solo nel menu ≡, lontano da
                    "Lavoro terminato" (collaudo D-07). */}
                {canCancelJob && !canComplete ? (
                  <CardButton compactOnPhone tone="danger" onPress={() => setShowCancelModal(true)}>
                    {booking.recurring && !booking.recurring.stoppedAt ? "Salta questa volta" : "Annulla il lavoro"}
                  </CardButton>
                ) : null}
              </XStack>
            ) : null}
            {/* Lavoro ricorrente: prossime visite, "Salta questa volta" e
                "Interrompi" (docs/changelog/2026-11-09-lavori-ricorrenti.md). */}
            {booking?.recurring ? (
              <RecurringVisitsBox side="PROFESSIONAL" visits={seriesVisits} token={token} onChanged={onChanged} onMove={lead.quote ? openMoveVisit : undefined} />
            ) : null}
            {withdrawn ? (
              <YStack gap="2" padding="3" borderRadius={radiusDoc} backgroundColor={brand.gesso} borderWidth={1} borderColor={brand.filetto} data-testid="withdrawn-card">
                <Text fontSize={16} fontWeight="700" color={brand.grafite}>
                  Il cliente ci ha ripensato
                </Text>
                <Text fontSize={13} color={brand.grafite70}>
                  Il lavoro si ferma: per legge può ripensarci nei primi 14 giorni. Premi &quot;Scrivi la parte fatta&quot; e indica quanto vale: ti paga quella.
                </Text>
              </YStack>
            ) : interruptAsked && booking ? (
              <YStack gap="2" padding="3" borderRadius={radiusDoc} backgroundColor={brand.gesso} borderWidth={1} borderColor={brand.filetto} data-testid="interrupt-requested-card">
                <Text fontSize={16} fontWeight="700" color={brand.grafite}>
                  Il cliente chiede di interrompere il lavoro
                </Text>
                {booking.interruptRequestNote ? (
                  <Text fontSize={16} color={brand.grafite}>
                    «{booking.interruptRequestNote}»
                  </Text>
                ) : null}
                <Text fontSize={13} color={brand.grafite70}>
                  {canInterrupt
                    ? "Se siete d'accordo, interrompi il lavoro e scrivi quanto vale quello fatto finora. Se serve, prima scrivigli."
                    : "Oggi è l'ultimo giorno: chiudi con \"Lavoro terminato\" e scrivi quanto vale il lavoro fatto."}
                </Text>
                {canInterrupt ? (
                  <XStack>
                    <CardButton compactOnPhone fill="#0E7F7A" onPress={openInterrupt}>
                      Interrompi il lavoro
                    </CardButton>
                  </XStack>
                ) : null}
              </YStack>
            ) : null}
            {/* A scheda aperta "Lavoro terminato" e "Messaggi" sono qui sopra. */}
            {toClose ? notFinishedLine : null}
            {/* Chi deve fare ancora cosa (collaudo A-17). */}
            {booking?.status === "CONFIRMED" && booking.clientConfirmedCompletedAt ? (
              <Text fontSize={16} fontWeight="600" color={brand.grafite}>
                Il cliente ha confermato che il lavoro è terminato: premi &quot;Lavoro terminato&quot; e scrivi l&apos;importo finale.
              </Text>
            ) : null}
            {earlyDoneAsked ? (
              <Text fontSize={16} color={brand.grafite70}>
                Hai chiesto al cliente di confermare che il lavoro è già finito. Appena conferma, premi &quot;Lavoro terminato&quot; e scrivi l&apos;importo.
              </Text>
            ) : null}
            {askingEarlyDone && canAskEarlyDone && !earlyDoneAsked && booking ? (
              <YStack gap="3" padding="3" borderRadius={radiusDoc} backgroundColor={brand.gesso} borderWidth={1} borderColor={brand.filetto}>
                <YStack gap={2}>
                  <Text fontSize={16} fontWeight="700" color={brand.grafite}>
                    Il lavoro è fissato per {formatSlotRange(booking.scheduledAt, booking.scheduledEndAt, booking.skippedDays)}
                  </Text>
                  <Text fontSize={16} color={brand.grafite70}>
                    Se l&apos;hai già finito, chiediamo al cliente di confermarlo. Appena conferma, lo chiudi con l&apos;importo e la data diventa quella di oggi.
                  </Text>
                </YStack>
                {earlyDoneError ? (
                  <Text fontSize={13} color={brand.urgenza} role="alert">
                    {earlyDoneError}
                  </Text>
                ) : null}
                <XStack gap="2" flexWrap="wrap">
                  <CardButton tone="primary" disabled={isAskingEarlyDone} onPress={() => void handleAskEarlyDone()}>
                    {isAskingEarlyDone ? "Invio..." : "Chiedi conferma al cliente"}
                  </CardButton>
                  <CardButton onPress={() => setAskingEarlyDone(false)}>Torna indietro</CardButton>
                </XStack>
              </YStack>
            ) : null}
            {booking?.status === "CANCELED" && booking.reopenRequestedBy ? (
              <Text fontSize={13} color={brand.grafite70}>
                {booking.reopenRequestedBy === "CLIENT"
                  ? "Il cliente chiede di riaprire il lavoro annullato: se accetti torna valido e in agenda."
                  : "Hai chiesto al cliente di riaprire il lavoro: aspetta la sua risposta."}
              </Text>
            ) : null}
            {reopenError ? (
              <Text fontSize={13} color={brand.urgenza}>
                {reopenError}
              </Text>
            ) : null}

            {canDelete ? (
              <Text fontSize={13} color={brand.grafite70}>
                {stage === "chiusa" ? describeClosedReason(lead) : "Questa richiesta è scaduta: la coda di riserva è stata già inoltrata ad altri professionisti."}
              </Text>
            ) : null}
            {/* Nuovo preventivo dopo il rifiuto del cliente (docs/CHANGELOG.md
                §188): possibile fino alla scadenza della richiesta, contata
                dal suo invio, mai dal rifiuto. */}
            {canResendQuote && !showQuoteForm ? (
              <YStack gap="2" alignItems="flex-start">
                <Text fontSize={13} color={brand.grafite70}>
                  {lead.quote?.resendUntil
                    ? `Puoi inviare un nuovo preventivo fino al ${formatDateTime(lead.quote.resendUntil)}, quando scade la richiesta.`
                    : "Puoi inviare un nuovo preventivo finché la richiesta è aperta."}
                </Text>
                <CardButton tone="primary" onPress={startEditingQuote}>
                  Invia un nuovo preventivo
                </CardButton>
              </YStack>
            ) : null}
            {canDelete ? (
              !confirmingDelete ? (
                <CardButton tone="danger" alignSelf="flex-start" onPress={() => setConfirmingDelete(true)}>
                  {quoteWithdrawn ? "Elimina preventivo ritirato" : "Elimina richiesta"}
                </CardButton>
              ) : (
                <XStack gap="2" alignItems="center" flexWrap="wrap">
                  <Text fontSize={13} color={brand.grafite70}>
                    Confermi l&apos;eliminazione?
                  </Text>
                  <CardButton tone="dangerSolid" disabled={isDeleting} onPress={handleDelete}>
                    {isDeleting ? "..." : "Sì, elimina"}
                  </CardButton>
                  <CardButton onPress={() => setConfirmingDelete(false)}>Annulla</CardButton>
                </XStack>
              )
            ) : null}
          </YStack>

          {/* Prima del primo preventivo serve la verifica dell'identità
              (docs/CHANGELOG.md §253): al posto del modulo, cosa fare. Un
              preventivo già inviato resta modificabile. */}
          {showQuoteForm && clausesBlocked ? (
            <YStack gap="2-5" padding="3" borderRadius={radiusDoc} backgroundColor={brand.ottoneVelo} borderWidth={1} borderColor={brand.ottone}>
              <XStack gap="2" alignItems="center">
                <Icon name="file-text" size={20} color={brand.grafite} strokeWidth={1.8} />
                <Text fontWeight="700" color={brand.grafite} flex={1}>
                  Approva le clausole per inviare il preventivo
                </Text>
              </XStack>
              <Text fontSize={16} color={brand.grafite70}>
                Serve una sola volta: leggi sei punti dei Termini e confermi con un codice via email, circa 2 minuti. Poi torni qui e invii il preventivo.
              </Text>
              <XStack gap="2" flexWrap="wrap">
                <CardButton tone="primary" onPress={() => router.push("/dashboard/clausole")}>
                  Leggi le clausole
                </CardButton>
                <CardButton onPress={() => setShowQuoteForm(false)}>Più tardi</CardButton>
              </XStack>
            </YStack>
          ) : null}
          {showQuoteForm && identityBlocked ? (
            <YStack gap="2-5" padding="3" borderRadius={radiusDoc} backgroundColor={brand.ottoneVelo} borderWidth={1} borderColor={brand.ottone}>
              <XStack gap="2" alignItems="center">
                <Icon name="id-card" size={20} color={brand.grafite} strokeWidth={1.8} />
                <Text fontWeight="700" color={brand.grafite} flex={1}>
                  Verifica la tua identità per inviare il preventivo
                </Text>
              </XStack>
              <Text fontSize={16} color={brand.grafite70}>
                Serve una sola volta: un documento e un selfie, circa 2 minuti. Poi torni qui e invii il preventivo.
              </Text>
              <XStack gap="2" flexWrap="wrap">
                <CardButton tone="primary" onPress={() => router.push("/dashboard/verifica-identita")}>
                  Verifica ora
                </CardButton>
                <CardButton onPress={() => setShowQuoteForm(false)}>Più tardi</CardButton>
              </XStack>
            </YStack>
          ) : null}
          {showQuoteForm && limitBlocked && subscription ? (
            <JobLimitModal
              sub={subscription}
              request={jobAndCity}
              onClose={() => setShowQuoteForm(false)}
              onUpgraded={() => onSubscriptionChanged?.()}
            />
          ) : null}
          {/* Form invio/modifica preventivo */}
          {showQuoteForm && !clausesBlocked && !identityBlocked && !limitBlocked ? (
            <YStack gap="3" padding="3" borderRadius={radiusDoc} backgroundColor={brand.gesso} borderWidth={1} borderColor={brand.filetto}>
              {slotChangedWhileOpen ? (
                <XStack gap="2" alignItems="flex-start" padding="2" borderRadius={10} backgroundColor={brand.ottoneVelo} role="status">
                  <Icon name="calendar" size={18} color={brand.ottoneScuro} strokeWidth={2} />
                  <Text flex={1} fontSize={15} fontWeight="600" color={brand.ottoneScuro}>
                    {requestedSlotText ? `Il cliente ha appena cambiato l'orario: ora chiede ${requestedSlotText}.` : "Il cliente ha appena tolto l'orario che aveva scelto: ora non ha preferenze."}
                  </Text>
                </XStack>
              ) : null}
              {/* Etichette scritte (docs/CHANGELOG.md §349): da telefono la voce
                  sta su una riga e "Da" / "A" affiancati sotto, prima "A €"
                  scendeva da solo a capo. */}
              <YStack gap={2}>
                <Text ref={quoteFormTitleRef as never} tabIndex={-1} className="step-focus-target" fontSize={13} fontWeight="700" color={brand.grafite}>
                  Voci del preventivo
                </Text>
                {/* Il cliente vede il prezzo finale, "IVA inclusa" solo se la applichi (docs/CHANGELOG.md §378). */}
                <Text fontSize={13} color={brand.grafite70}>
                  {quotePriceHelp(null)}
                </Text>
              </YStack>
              <QuoteQuickFill
                services={myServices}
                request={{ categoryLabel: gr.categoryLabel, description: gr.description }}
                similarQuote={similarQuote}
                startingItem={startingItem}
                items={items}
                setItems={setItems}
                notes={quoteNotes}
                setNotes={setQuoteNotes}
              />
              {items.map((item, index) => (
                <div key={index} className="quote-item-row">
                  <input aria-label="Voce del preventivo" className="quote-item-name" value={item.name} onChange={(e) => updateItem(index, "name", e.target.value)} placeholder="Es. Manodopera" style={smallInputStyle} />
                  <label className="quote-item-price">
                    <span>Da</span>
                    <input aria-label="Prezzo minimo in euro" value={item.priceMin} onChange={(e) => updateItem(index, "priceMin", e.target.value)} placeholder="€" inputMode="decimal" style={{ ...smallInputStyle, width: "100%" }} />
                  </label>
                  <label className="quote-item-price">
                    <span>A</span>
                    <input aria-label="Prezzo massimo in euro" value={item.priceMax} onChange={(e) => updateItem(index, "priceMax", e.target.value)} placeholder="€" inputMode="decimal" style={{ ...smallInputStyle, width: "100%" }} />
                  </label>
                  {items.length > 1 ? (
                    <XStack width={32} height={32} alignItems="center" justifyContent="center" borderWidth={1} borderColor={brand.urgenza} backgroundColor={brand.urgenzaVelo} borderRadius={10} cursor="pointer" onPress={() => removeItem(index)} role="button" aria-label="Togli la voce">
                      <Icon name="x" size={14} color={brand.urgenza} />
                    </XStack>
                  ) : null}
                </div>
              ))}
              <CardButton alignSelf="flex-start" onPress={() => setItems((prev) => [...prev, { name: "", priceMin: "", priceMax: "" }])}>
                + Aggiungi voce
              </CardButton>

              {modeAvailableSlots.length > 0 && !useManualDateTime ? (
                <YStack gap="2">
                  {/* Pillole con i prossimi orari liberi al posto del menu a
                      tendina, che sul telefono apriva la rotella di sistema
                      (docs/CHANGELOG.md §349). */}
                  <Text fontSize={13} fontWeight="700" color={brand.grafite}>
                    Quando
                  </Text>
                  {/* Una settimana alla volta, un giorno per riga
                      (docs/changelog/2026-11-10-date-del-preventivo.md):
                      si apre sulla settimana dell'orario già scelto. */}
                  <WeekSlotPicker slots={modeAvailableSlots} selectedKey={selectedSlotKey} keyOf={slotKey} onSelect={setSelectedSlotKey} label="Orario dall'agenda" marked={requestedSlot ? { key: slotKey(requestedSlot), text: "chiesto dal cliente" } : undefined} />
                  {/* Orario diverso da quello chiesto, o chiesto e non libero (collaudo C-07). */}
                  {requestedSlotText && (!requestedSlot || selectedSlotKey !== slotKey(requestedSlot)) ? (
                    <Text fontSize={13} fontWeight="600" color={brand.ottoneScuro}>
                      {requestedSlot
                        ? `Il cliente aveva chiesto ${requestedSlotText}.`
                        : `Il cliente aveva chiesto ${requestedSlotText}: non è tra i tuoi orari liberi, scegline uno.`}
                    </Text>
                  ) : null}
                  <XStack gap="4" flexWrap="wrap">
                    <button type="button" className="slot-more" onClick={() => setUseManualDateTime(true)}>
                      Altra data
                    </button>
                  </XStack>
                </YStack>
              ) : (
                <YStack gap="2">
                  <XStack gap="2" flexWrap="wrap">
                    <ItalianDateInput ariaLabel="Data" value={manualDate} onChange={setManualDate} style={{ ...smallInputStyle, flex: 1, minWidth: 130 }} />
                    <ItalianTimeInput ariaLabel="Ora di inizio" value={manualStartTime} onChange={setManualStartTime} style={{ ...smallInputStyle, flex: 1, minWidth: 100 }} />
                    <ItalianTimeInput ariaLabel={careTimes ? "Ora di fine" : "Ora di fine (facoltativa)"} value={manualEndTime} onChange={setManualEndTime} style={{ ...smallInputStyle, flex: 1, minWidth: 100 }} />
                  </XStack>
                  {/* Richiesta esplicita dell'utente: una data/orario inserita
                      a mano non fa parte delle fasce configurate in agenda —
                      comparirà comunque nel calendario "Prenotazioni" con
                      l'etichetta "In attesa" finché il cliente non accetta
                      il preventivo (vedi renderBookingDayColumn in
                      /dashboard/agenda). */}
                  <Text fontSize={13} color={brand.grafite70}>
                    Non è tra i tuoi orari: la vedrai in Agenda come &quot;In attesa&quot; finché il cliente non accetta il
                    preventivo.
                  </Text>
                  {modeAvailableSlots.length > 0 ? (
                    <Text
                      fontSize={13}
                      fontWeight="600"
                      color={brand.cianografiaScuro}
                      cursor="pointer"
                      role="button"
                      onPress={() => setUseManualDateTime(false)}
                    >
                      Usa un orario dalla mia agenda
                    </Text>
                  ) : null}
                </YStack>
              )}
              <BusyTimeNotice bookings={quoteBusy.bookings} roomLeft={quoteBusy.roomLeft} />
              {careSlot ? (
                // Babysitter e Dogsitter: orario esatto, obbligatorio (docs/changelog/2026-12-17-babysitter-orari-esatti.md).
                <YStack gap="1" data-testid="orario-esatto">
                  <Text fontSize={13} fontWeight="700" color={brand.grafite} id={`care-start-${gr.id}`}>
                    Dalle
                  </Text>
                  <div className="slot-pills" role="radiogroup" aria-labelledby={`care-start-${gr.id}`}>
                    {careStarts.map((time) => (
                      <button
                        key={time}
                        type="button"
                        role="radio"
                        aria-checked={careStart === time}
                        className={`slot-pill${careStart === time ? " is-on" : ""}`}
                        onClick={() => {
                          setCareStart(time);
                          if (careEnd && careEnd <= time) setCareEnd("");
                        }}
                      >
                        {time}
                      </button>
                    ))}
                  </div>
                  {careStart ? (
                    <>
                      <Text fontSize={13} fontWeight="700" color={brand.grafite} id={`care-end-${gr.id}`}>
                        Alle
                      </Text>
                      <div className="slot-pills" role="radiogroup" aria-labelledby={`care-end-${gr.id}`}>
                        {careEnds.map((time) => (
                          <button
                            key={time}
                            type="button"
                            role="radio"
                            aria-checked={careEnd === time}
                            className={`slot-pill${careEnd === time ? " is-on" : ""}`}
                            onClick={() => setCareEnd(time)}
                          >
                            {careTimeLabel(time)}
                          </button>
                        ))}
                      </div>
                    </>
                  ) : null}
                  <Text fontSize={13} color={brand.grafite70}>
                    {careStart && careEnd
                      ? `Il cliente vede "dalle ${careStart} alle ${careTimeLabel(careEnd)}": è l'orario esatto del lavoro.`
                      : "Scegli l'ora esatta di inizio e di fine: il cliente deve sapere quando arrivi e quando vai via."}
                  </Text>
                </YStack>
              ) : arrivalRange && !careTimes ? (
                // Fascia lunga: ora indicativa di arrivo, facoltativa (scelta di Luca, docs/changelog/2026-11-11-fasce-ampie.md).
                <YStack gap="1">
                  <Text fontSize={13} fontWeight="700" color={brand.grafite} id={`arrival-${gr.id}`}>
                    {isOnline ? "Verso che ora ti colleghi?" : "Verso che ora passi?"} <span style={{ fontWeight: 400, color: brand.grafite70 }}>(facoltativo)</span>
                  </Text>
                  {/* Pillole con i soli orari validi al posto del campo ora libero: niente errore dopo, un tocco da telefono. */}
                  <div className="slot-pills" role="radiogroup" aria-labelledby={`arrival-${gr.id}`}>
                    {arrivalChoices.map((time) => (
                      <button
                        key={time}
                        type="button"
                        role="radio"
                        aria-checked={arrivalTime === time}
                        className={`slot-pill${arrivalTime === time ? " is-on" : ""}`}
                        onClick={() => setArrivalTime(arrivalTime === time ? "" : time)}
                      >
                        {time}
                      </button>
                    ))}
                  </div>
                  {arrivalTime ? (
                    <button type="button" className="slot-more" style={{ alignSelf: "flex-start" }} onClick={() => setArrivalTime("")}>
                      Non indicare l&apos;ora
                    </button>
                  ) : null}
                  <Text fontSize={13} color={brand.grafite70}>
                    {arrivalTime
                      ? `Il cliente vede "${isOnline ? "Ti contatta" : "Arrivo"} tra le ${arrivalTime} e le ${arrivalWindowEndBefore(arrivalTime, arrivalRange.end)}" e in agenda il lavoro si mette a quell'ora.`
                      : `Se non scegli, il cliente vede solo la fascia ${arrivalRange.start}–${arrivalRange.end}.`}
                  </Text>
                </YStack>
              ) : null}

              {/* Lavoro su più giorni (docs/CHANGELOG.md §310): stesso orario ogni giorno, non blocca altri lavori. */}
              <YStack gap="1">
                {/* Durata a pillole (docs/CHANGELOG.md §349); oltre 5 giorni,
                    caso raro, resta il menu fino al massimo. */}
                <Text fontSize={13} fontWeight="700" color={brand.grafite} id={`job-days-${gr.id}`}>
                  Quanti giorni?
                </Text>
                <div className="slot-pills" role="radiogroup" aria-labelledby={`job-days-${gr.id}`}>
                  {JOB_DAY_PILLS.map((n) => (
                    <button
                      key={n}
                      type="button"
                      role="radio"
                      aria-checked={jobDays === n}
                      className={`slot-pill${jobDays === n ? " is-on" : ""}`}
                      onClick={() => {
                        setJobDays(n);
                        setMoreJobDays(false);
                        setJobDaysText("");
                      }}
                    >
                      {n === 1 ? "1 giorno" : `${n} giorni`}
                    </button>
                  ))}
                  {/* Oltre 5 giorni un campo con il numero, non 25 voci da scorrere (collaudo dell'8/11, E6-23). */}
                  {jobDays > JOB_DAY_PILLS.length || moreJobDays ? (
                    <label className={`slot-pill slot-pill-number${jobDays > JOB_DAY_PILLS.length ? " is-on" : ""}`}>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={JOB_DAY_PILLS.length + 1}
                        max={MAX_JOB_DAYS}
                        aria-label={`Quanti giorni (da ${JOB_DAY_PILLS.length + 1} a ${MAX_JOB_DAYS})`}
                        value={jobDaysText || (jobDays > JOB_DAY_PILLS.length ? String(jobDays) : "")}
                        placeholder={String(JOB_DAY_PILLS.length + 1)}
                        onChange={(e) => {
                          setJobDaysText(e.target.value);
                          const n = Number(e.target.value);
                          if (Number.isInteger(n) && n > JOB_DAY_PILLS.length && n <= MAX_JOB_DAYS) setJobDays(n);
                        }}
                        onBlur={() => setJobDaysText("")}
                        style={{ width: 48, border: "none", background: "transparent", font: "inherit", color: "inherit", textAlign: "center" }}
                      />
                      giorni
                    </label>
                  ) : (
                    <button type="button" className="slot-pill" onClick={() => setMoreJobDays(true)}>
                      Di più
                    </button>
                  )}
                </div>
                {weekendInRange ? (
                  <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, color: brand.grafite, marginTop: 4, cursor: "pointer" }}>
                    <input type="checkbox" checked={skipWeekend} onChange={(e) => setSkipWeekend(e.target.checked)} style={{ width: 18, height: 18 }} data-testid="skip-weekend" />
                    Salta sabato e domenica
                  </label>
                ) : null}
                {workDates.length > 1 ? (
                  // Giorni di lavoro a scelta: un tocco toglie un giorno, che si aggiunge in fondo.
                  <YStack gap="1" marginTop="1">
                    <Text fontSize={12} color={brand.grafite70} id={`work-days-${gr.id}`}>
                      Giorni di lavoro · tocca un giorno per toglierlo
                    </Text>
                    <div className="slot-pills" role="group" aria-labelledby={`work-days-${gr.id}`} data-testid="work-days">
                      {workDates.map((date, index) => (
                        <button
                          key={date}
                          type="button"
                          className="slot-pill is-on"
                          disabled={index === 0}
                          aria-label={index === 0 ? `${formatAppointmentDate(`${date}T12:00:00.000Z`, { weekday: "long", day: "numeric", month: "long" })}, primo giorno` : `Togli ${formatAppointmentDate(`${date}T12:00:00.000Z`, { weekday: "long", day: "numeric", month: "long" })}`}
                          onClick={() => setRemovedDays((prev) => [...prev, date])}
                        >
                          {formatAppointmentDate(`${date}T12:00:00.000Z`, { weekday: "short", day: "numeric" })}
                          {index === 0 ? null : <span aria-hidden> ✕</span>}
                        </button>
                      ))}
                    </div>
                    {removedDays.length > 0 ? (
                      <button type="button" className="slot-more" style={{ alignSelf: "flex-start" }} onClick={() => setRemovedDays([])}>
                        Rimetti i giorni tolti
                      </button>
                    ) : null}
                  </YStack>
                ) : null}
                {jobDaysPreview ? (
                  <Text fontSize={12} color={brand.grafite70} data-testid="job-days-preview">
                    {jobDaysPreview}
                  </Text>
                ) : null}
              </YStack>

              {/* Come vuole essere pagato (docs/CHANGELOG.md §237): uno o più modi, il cliente sceglie tra questi. */}
              {canRepeat ? (
                <YStack gap="2" role="group" aria-label="Ogni quanto">
                  <Text fontSize={16} fontWeight="700" color={brand.grafite}>
                    Ogni quanto?
                  </Text>
                  <XStack gap="2" flexWrap="wrap">
                    <Chip selected={repeatEvery === null} onPress={() => setRepeatEvery(null)}>
                      Una volta
                    </Chip>
                    {RECURRING_FREQUENCIES.map((frequency) => (
                      <Chip key={frequency} selected={repeatEvery === frequency} onPress={() => setRepeatEvery(frequency)}>
                        {RECURRING_FREQUENCY_LABELS[frequency]}
                      </Chip>
                    ))}
                  </XStack>
                  {repeatEvery ? (
                    <Text fontSize={13} color={brand.grafite70}>
                      I prezzi sono a visita. Il cliente accetta una volta e le visite entrano da sole nella tua agenda, alla stessa ora; ognuno può saltarne una o interrompere.
                    </Text>
                  ) : null}
                </YStack>
              ) : null}

              <YStack gap="2" role="group" aria-label="Come vuoi essere pagato">
                {/* Senza pagamenti online non c'è niente da scegliere: resta
                    solo la riga (docs/CHANGELOG.md §349). */}
                {onlinePayments ? (
                  <Text fontSize={16} fontWeight="700" color={brand.grafite}>
                    Come vuoi essere pagato? Puoi sceglierne più di uno: il cliente decide tra questi.
                  </Text>
                ) : null}
                {onlinePayments ? (
                  <>
                    {/* Prima i modi online, poi le loro impostazioni (acconto e costo), poi il diretto: "Acconto online 20 %"
                        sotto "Tutto diretto" sembrava riguardare il diretto, e il costo dell'online non era scritto
                        (lettura a freddo del 17/12/2026, docs/changelog/2026-12-17-scritte-pagamenti-chiare.md). */}
                    {[true, false].map((onlineGroup) => (
                      <Fragment key={onlineGroup ? "online" : "diretto"}>
                    {jobPaymentChoices.filter((choice) => !(repeatChosen && choice === "MIXED") && paymentChoiceIsOnline(choice) === onlineGroup).map((choice) => (
                      <YStack key={choice} gap={2}>
                      <label style={{ display: "flex", gap: 8, alignItems: "center", cursor: "pointer", fontSize: 16 }}>
                        <input
                          type="checkbox"
                          checked={paymentOptions.includes(choice)}
                          onChange={(e) =>
                            setPaymentOptions((prev) =>
                              e.target.checked ? jobPaymentChoices.filter((c) => c === choice || prev.includes(c)) : prev.filter((c) => c !== choice),
                            )
                          }
                          // Quadratino più grande, per chi scrive coi guanti (punto 22, docs/changelog/2026-11-08-prova-persone-simulate.md).
                          style={QUOTE_CHECKBOX_STYLE}
                        />
                        {QUOTE_PAYMENT_OPTION_LABEL[choice]}
                      </label>
                      {/* Cosa vuol dire "con la carta, sul sito": chi compila non capiva che c'è un acconto e poi il resto
                          (prova alla cieca e Luca, 20/12/2026, docs/changelog/2026-12-20-scritte-pagamenti-quinto-giro.md).
                          Al 100% il cliente paga tutto subito: lo dice la riga sotto la percentuale. */}
                      {choice === "ONLINE" && !depositPercentIsFull(Number(depositPercentDraft)) ? (
                        <Text fontSize={13} color={brand.grafite70} paddingLeft={QUOTE_CHECKBOX_INDENT} data-testid="quote-online-hint">
                          {QUOTE_ONLINE_OPTION_HINT}
                        </Text>
                      ) : null}
                      </YStack>
                    ))}
                    {onlineGroup && paymentOptions.some(paymentChoiceIsOnline) ? (
                      <YStack gap="2" paddingLeft={QUOTE_CHECKBOX_INDENT} data-testid="quote-online-settings">
                        {/* Il blocco vale per tutti e due i modi online: sotto la seconda casella sembrava solo suo
                            (lettura a freddo e Luca, 17/12/2026, docs/changelog/2026-12-17-percentuali-e-sette-giorni.md). */}
                        <Text fontSize={13} fontWeight="600" color={brand.grafite70}>
                          Per i modi con la carta qui sopra
                        </Text>
                    {paymentOptions.some(paymentChoiceIsOnline) ? (
                      <XStack gap="2" alignItems="center" flexWrap="wrap">
                        <Text fontSize={16} color={brand.grafite}>
                          Acconto online
                        </Text>
                        {/* "% del prezzo minimo": "20 %" da solo non diceva di che cosa (Luca, 20/12/2026). Campo e scritta
                            vanno a capo insieme, così da telefono "%" non resta mai solo su una riga.
                            "Del prezzo minimo": minimo di cosa? Ora "del prezzo più basso del preventivo" (prova alla cieca e
                            Luca, 21/12/2026, docs/changelog/2026-12-21-scritte-pagamenti-sesto-giro.md). */}
                        <XStack gap="2" alignItems="center" flexWrap="nowrap" maxWidth="100%">
                          <input
                            aria-label="Percentuale dell'acconto online"
                            type="number"
                            inputMode="numeric"
                            min={MIN_DEPOSIT_PERCENT}
                            max={MAX_DEPOSIT_PERCENT}
                            step={1}
                            value={depositPercentDraft}
                            onChange={(e) => setDepositPercentDraft(e.target.value)}
                            style={{ ...smallInputStyle, width: 72 }}
                          />
                          <Text fontSize={16} color={brand.grafite} flexShrink={1} minWidth={0} data-testid="quote-deposit-basis">
                            {draftTotals.totalMaxEurCents > 0 && draftTotals.totalMinEurCents >= draftTotals.totalMaxEurCents ? "% del prezzo" : "% del prezzo più basso del preventivo"}
                          </Text>
                        </XStack>
                      </XStack>
                    ) : null}
                    {/* L'importo in euro mentre scrive (docs/changelog/2026-11-18-importo-acconto.md). */}
                    {paymentOptions.some(paymentChoiceIsOnline) && depositPreview ? (
                      <Text
                        fontSize={14}
                        fontWeight={depositPreview.tooLow ? "600" : "400"}
                        color={depositPreview.tooLow ? brand.ottoneScuro : brand.grafite}
                        aria-live="polite"
                      >
                        {depositPreview.text}
                      </Text>
                    ) : null}
                    {/* Al 100% "acconto e saldo diretto" coincide con "tutto online": al cliente si mostra solo quello
                        (docs/changelog/2026-11-13-annullare-data-passata.md). */}
                    {paymentOptions.includes("MIXED") && Number(depositPercentDraft) >= 100 && draftTotals.totalMaxEurCents > 0 && draftTotals.totalMinEurCents >= draftTotals.totalMaxEurCents ? (
                      <Text fontSize={13} color={brand.grafite70}>
                        Con l&apos;acconto al 100% e un prezzo unico il cliente paga tutto con la carta, quindi non vedrà &quot;{QUOTE_PAYMENT_OPTION_LABEL.MIXED}&quot;.
                      </Text>
                    ) : null}
                    {/* "Tutto online" con la forbice: il minimo subito (decisione di Luca, docs/changelog/2026-11-13-tutto-online-forbice.md). */}
                    {paymentOptions.some(paymentChoiceIsOnline) && Number(depositPercentDraft) >= 100 && draftTotals.totalMaxEurCents <= 0 ? (
                      <Text fontSize={13} color={brand.grafite70}>
                        Con un prezzo da-a il cliente paga subito il prezzo più basso e il resto, se serve, a lavoro finito con la stessa carta.
                      </Text>
                    ) : null}
                        {/* Quando riceve i soldi, acconto compreso: "Acconto online" faceva pensare di incassarlo prima
                            di cominciare. Sotto l'elenco dei modi sembrava di "Tutto diretto" (Luca, 17/12/2026,
                            docs/changelog/2026-12-17-pagamento-protetto-limiti.md): qui sta nel blocco dei modi online. */}
                        <OnlinePaymentProNote more={false} />
                        <Text fontSize={13} color={brand.grafite70} data-testid="quote-online-fee">
                          {ONLINE_FEE_QUOTE_NOTE}{" "}
                          <Link href="/per-professionisti/pagamenti" target="_blank" style={{ color: brand.cianografiaScuro, fontWeight: 700 }}>
                            Come vieni pagato
                          </Link>
                        </Text>
                      </YStack>
                    ) : null}
                      </Fragment>
                    ))}
                    {/* Pagamento a tappe (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md): lavori da 5 giorni, tutto online. */}
                    {stagesAvailable ? (
                      <YStack gap="2" marginTop="1" data-testid="quote-stages">
                        <Text fontSize={16} fontWeight="600" color={brand.grafite}>
                          Pagamento a tappe <Text fontSize={14} fontWeight="400" color={brand.grafite70}>(facoltativo)</Text>
                        </Text>
                        <Text fontSize={14} color={brand.grafite70}>
                          Tra acconto e saldo il cliente paga una parte quando premi &quot;Tappa finita&quot; e la conferma (o dopo 48 ore).
                        </Text>
                        {stageDrafts.map((draft, i) => (
                          <XStack key={i} gap="2" alignItems="center" flexWrap="wrap">
                            <Text fontSize={16} color={brand.grafite}>
                              Tappa {i + 1}
                            </Text>
                            <input
                              aria-label={`Percentuale della tappa ${i + 1}`}
                              type="number"
                              inputMode="numeric"
                              min={10}
                              max={80}
                              step={1}
                              value={draft}
                              onChange={(e) => setStageDrafts((prev) => prev.map((d, j) => (j === i ? e.target.value : d)))}
                              style={{ ...smallInputStyle, width: 72 }}
                            />
                            <Text fontSize={16} color={brand.grafite}>
                              %{typeof stageAmountsDraft[i] === "number" && stageAmountsDraft[i] > 0 ? ` · ${formatEur(stageAmountsDraft[i])}` : ""}
                            </Text>
                            <button
                              type="button"
                              onClick={() => setStageDrafts((prev) => prev.filter((_, j) => j !== i))}
                              style={{ background: "none", border: "none", color: brand.verificato, fontSize: 15, cursor: "pointer", padding: "6px 4px", minHeight: 44 }}
                            >
                              Togli
                            </button>
                          </XStack>
                        ))}
                        {stageDrafts.length < MAX_JOB_STAGES ? (
                          <button
                            type="button"
                            onClick={() => setStageDrafts((prev) => [...prev, prev.length === 0 ? "40" : "20"])}
                            style={{ alignSelf: "flex-start", background: "none", border: "none", color: brand.verificato, fontSize: 16, fontWeight: 600, cursor: "pointer", padding: "6px 0", minHeight: 44 }}
                          >
                            + Aggiungi una tappa
                          </button>
                        ) : null}
                        {stageDraftProblem ? (
                          <Text fontSize={14} fontWeight="600" color={brand.ottoneScuro} aria-live="polite">
                            {stageDraftProblem}
                          </Text>
                        ) : stageDrafts.length > 0 ? (
                          <Text fontSize={14} color={brand.grafite} aria-live="polite">
                            Vale solo se il cliente sceglie &quot;{QUOTE_PAYMENT_OPTION_LABEL.ONLINE}&quot;. Il saldo alla fine è il resto.
                          </Text>
                        ) : null}
                      </YStack>
                    ) : null}
                  </>
                ) : (
                  <Text fontSize={16} color={brand.grafite70}>
                    {onlinePaymentsActive ? (
                      <>
                        Il cliente ti paga direttamente. Per offrire anche l&apos;acconto online completa la verifica su Stripe in{" "}
                        <a href="/dashboard/fiscale/pagamenti" style={{ color: brand.verificato }}>
                          Pagamenti online
                        </a>
                        .
                      </>
                    ) : (
                      "Il cliente ti paga direttamente: il pagamento online arriverà a breve."
                    )}
                  </Text>
                )}
                {onlinePayments ? (
                  // Staccata con una riga: subito sotto le caselle dei modi sembrava un quarto modo di pagare
                  // (prova alla cieca e Luca, 20/12/2026, docs/changelog/2026-12-20-scritte-pagamenti-quarto-giro.md).
                  <label
                    data-testid="quote-remember-payment"
                    style={{ display: "flex", gap: 8, alignItems: "center", cursor: "pointer", fontSize: 16, color: brand.grafite70, marginTop: 8, paddingTop: 12, borderTop: `1px solid ${brand.filetto}` }}
                  >
                    <input type="checkbox" checked={rememberPaymentOffer} onChange={(e) => setRememberPaymentOffer(e.target.checked)} style={QUOTE_CHECKBOX_STYLE} />
                    Proponi questi modi anche nei prossimi preventivi
                  </label>
                ) : null}
              </YStack>

              {/* Preavviso per annullare, scelto a ogni preventivo; di serie lo standard del profilo (docs/CHANGELOG.md §348). */}
              <YStack gap="2" role="group" aria-label="Preavviso per annullare">
                <Text fontSize={16} fontWeight="700" color={brand.grafite}>
                  Se il cliente deve annullare, quanto prima deve avvisarti?
                </Text>
                <XStack gap="2" flexWrap="wrap">
                  {CANCELLATION_NOTICE_OPTIONS.map((hours) => (
                    <Chip key={hours} selected={noticeHours === hours} onPress={() => setNoticeHours(hours)}>
                      {cancellationNoticeLabel(hours)}
                    </Chip>
                  ))}
                </XStack>
                {/* Due scelte chiare al posto di una casella: "sempre rimborsabile" non si
                    vedeva, era solo la casella non spuntata (Luca, 11/11,
                    docs/changelog/2026-11-11-rosso-solo-errori.md). */}
                {onlinePayments && paymentOptions.some(paymentChoiceIsOnline) && gr.meetingMode ? (
                  <Text fontSize={13} color={brand.grafite70} data-testid="care-meeting-deposit">
                    Il cliente ha chiesto un incontro di conoscenza: se annulla, l&apos;acconto online gli torna sempre.
                  </Text>
                ) : onlinePayments && paymentOptions.some(paymentChoiceIsOnline) ? (
                  <YStack gap="1" role="radiogroup" aria-label="Acconto online se il cliente annulla più tardi">
                    <Text fontSize={16} fontWeight="700" color={brand.grafite}>
                      Se annulla più tardi, l&apos;acconto online:
                    </Text>
                    {[
                      { keep: false, label: "Torna sempre al cliente" },
                      { keep: true, label: `Resta a me, al massimo il ${MAX_KEPT_DEPOSIT_PERCENT}% del prezzo` },
                    ].map((option) => (
                      <label key={String(option.keep)} style={{ display: "flex", gap: 8, alignItems: "center", cursor: "pointer", fontSize: 16, color: brand.grafite, minHeight: 32 }}>
                        <input type="radio" name={`keep-deposit-${lead.id}`} checked={keepDeposit === option.keep} onChange={() => setKeepDeposit(option.keep)} style={QUOTE_CHECKBOX_STYLE} />
                        {option.label}
                      </label>
                    ))}
                    {/* Nei 14 giorni del ripensamento l'acconto torna comunque: detto accanto alla scelta
                        (docs/changelog/2026-12-23-ripensamento-14-giorni-soldi.md). */}
                    {keepDeposit && gr.withdrawalApplies ? (
                      <Text fontSize={13} color={brand.grafite70} data-testid="keep-deposit-withdrawal">
                        {WITHDRAWAL_KEEP_DEPOSIT_NOTE}
                      </Text>
                    ) : null}
                  </YStack>
                ) : null}
                {/* Preavviso più lungo del tempo che manca (collaudo C-08). */}
                {/* Con un preavviso più breve che va ancora bene: avviso da correggere. Se nemmeno
                    il più breve basta (appuntamento entro 24 ore) non c'è niente da sbagliare: solo
                    un'informazione, senza rosso (prova da utente nuovo del 04/11/2026). */}
                {chosenQuoteStart && isLateCancellation(chosenQuoteStart, noticeHours) ? (
                  CANCELLATION_NOTICE_OPTIONS.some((hours) => hours < noticeHours && !isLateCancellation(chosenQuoteStart, hours)) ? (
                    <Text fontSize={13} fontWeight="600" color={brand.urgenza}>
                      Mancano meno di {cancellationNoticeLabel(noticeHours)} all&apos;appuntamento: il cliente sarebbe già oltre il preavviso. Scegli un preavviso più breve o un&apos;altra data.
                    </Text>
                  ) : (
                    <Text fontSize={13} color={brand.grafite70}>
                      L&apos;appuntamento è tra meno di {cancellationNoticeLabel(CANCELLATION_NOTICE_OPTIONS[0])}: il preavviso per questo lavoro è già passato.
                      {onlinePayments && paymentOptions.some(paymentChoiceIsOnline) && keepDeposit && !gr.meetingMode && !gr.withdrawalApplies
                        ? " Se il cliente annulla, l'acconto online resta a te: glielo diciamo prima che accetti."
                        : " Se il cliente annulla non perde niente: glielo diciamo prima che accetti."}
                    </Text>
                  )
                ) : null}
                <Text fontSize={13} color={brand.grafite70}>
                  Il cliente lo legge prima di accettare. Quello di partenza lo cambi nel Profilo.
                </Text>
              </YStack>

              <textarea aria-label="Messaggio per il cliente" value={quoteNotes} onChange={(e) => setQuoteNotes(e.target.value)} placeholder="Messaggio per il cliente (facoltativo)" rows={2} style={{ ...smallInputStyle, resize: "vertical" }} />

              {quoteError ? (
                <Text color={brand.urgenza} fontSize={16}>
                  {quoteError}
                </Text>
              ) : null}

              {/* Modifica di un preventivo già inviato (collaudo dell'8/11, E6-22): "Salva le modifiche" e cosa succede dopo. */}
              {lead.quote ? (
                <Text fontSize={13} color={brand.grafite70}>
                  Il cliente riceve il preventivo aggiornato al posto di quello di prima.
                </Text>
              ) : null}
              <XStack gap="2" flexWrap="wrap">
                <CardButton
                  tone="primary"
                  arrow
                  disabled={isSubmittingQuote}
                  opacity={1}
                  onPress={handleSendQuote}
                  waitingLabel={isSubmittingQuote ? (lead.quote ? "Salvataggio…" : "Invio del preventivo…") : undefined}
                >
                  {lead.quote ? "Salva le modifiche" : "Invia preventivo"}
                </CardButton>
                <CardButton onPress={() => setShowQuoteForm(false)}>Annulla</CardButton>
              </XStack>
            </YStack>
          ) : null}

          {/* Form "proponi altra data" (contro-proposta) */}
          {showCounterForm ? (
            <YStack id={`move-visit-form-${lead.id}`} gap="3" padding="3" borderRadius={radiusDoc} backgroundColor={brand.gesso} borderWidth={1} borderColor={brand.filetto}>
              {movingVisit ? (
                <Text fontSize={16} fontWeight="700" color={brand.grafite}>
                  Sposta la visita di {formatSlotRange(movingVisit.scheduledAt, movingVisit.scheduledEndAt)}
                </Text>
              ) : null}
              {/* Lavoro su più giorni (§310): la durata resta quella del preventivo. */}
              {lead.quote && jobDayCount(lead.quote.estimatedStartDate, lead.quote.estimatedEndDate, lead.quote.skippedDays) > 1 ? (
                <Text fontSize={12} color={brand.grafite70}>
                  Il lavoro resta di {jobDayCount(lead.quote.estimatedStartDate, lead.quote.estimatedEndDate, lead.quote.skippedDays)} giorni: scegli il primo giorno e l&apos;orario di ogni giorno.
                </Text>
              ) : null}
              {modeAvailableSlots.length > 0 && !useManualCounterDateTime ? (
                <YStack gap="2">
                  {/* Stesso aspetto del preventivo al posto del menu a tendina
                      (docs/changelog/2026-11-10-date-del-preventivo.md). */}
                  <WeekSlotPicker slots={modeAvailableSlots} selectedKey={counterSlotKey} keyOf={slotKey} onSelect={setCounterSlotKey} label="Orario dall'agenda" marked={clientProposedSlotKey ? { key: clientProposedSlotKey, text: "proposto dal cliente" } : undefined} />
                  <Text
                    fontSize={13}
                    fontWeight="600"
                    color={brand.cianografiaScuro}
                    cursor="pointer"
                    role="button"
                    onPress={() => setUseManualCounterDateTime(true)}
                  >
                    Inserisci data e orario manualmente
                  </Text>
                </YStack>
              ) : (
                <YStack gap="2">
                  <XStack gap="2" flexWrap="wrap">
                    <ItalianDateInput ariaLabel="Nuova data" value={manualCounterDate} onChange={setManualCounterDate} style={{ ...smallInputStyle, flex: 1, minWidth: 130 }} />
                    <ItalianTimeInput ariaLabel="Ora di inizio" value={manualCounterStartTime} onChange={setManualCounterStartTime} style={{ ...smallInputStyle, flex: 1, minWidth: 100 }} />
                    <ItalianTimeInput ariaLabel="Ora di fine" value={manualCounterEndTime} onChange={setManualCounterEndTime} style={{ ...smallInputStyle, flex: 1, minWidth: 100 }} />
                  </XStack>
                  {/* Richiesta esplicita dell'utente: la nuova data può non
                      far parte delle fasce configurate in agenda — comparirà
                      comunque sul calendario "Prenotazioni" come "In attesa"
                      finché il cliente non accetta (stesso principio già
                      seguito per la data manuale del primo preventivo). */}
                  <Text fontSize={13} color={brand.grafite70}>
                    Comparirà in agenda come &quot;In attesa&quot; finché il cliente non accetta.
                  </Text>
                  {modeAvailableSlots.length > 0 ? (
                    <Text
                      fontSize={13}
                      fontWeight="600"
                      color={brand.cianografiaScuro}
                      cursor="pointer"
                      role="button"
                      onPress={() => setUseManualCounterDateTime(false)}
                    >
                      Usa un orario dalla mia agenda
                    </Text>
                  ) : null}
                </YStack>
              )}
              <BusyTimeNotice bookings={counterBusy.bookings} roomLeft={counterBusy.roomLeft} />
              <textarea aria-label="Nota per il cliente" value={counterNote} onChange={(e) => setCounterNote(e.target.value)} placeholder="Nota per il cliente (facoltativa)" rows={2} style={{ ...smallInputStyle, resize: "vertical" }} />
              {canProposeBookedDate || movingVisit ? (
                // Prima di "Invia nuova proposta", in vista: finché il cliente non risponde può
                // annullare senza costi (quarta prova alla cieca, Luca sì il 20/12,
                // docs/changelog/2026-12-20-meno-di-48-ore-e-recensione.md).
                <YStack gap="1" backgroundColor={brand.ottoneVelo} borderRadius={radiusDoc} padding="3" data-testid="pro-reschedule-warning">
                  <Text fontSize={16} fontWeight="600" color={brand.ottoneScuro}>
                    Prima di inviare: <CancelRulesText text={lowerFirst(rescheduleFreeCancelText("professional", booking?.payment?.method === "ONLINE", lead.quote?.cancellationNoticeHours, booking?.payment ? booking.payment.paidEurCents - booking.payment.refundedEurCents : null))} />
                  </Text>
                  <Text fontSize={13} color={brand.grafite70}>
                    Il cliente accetta o rifiuta: fino ad allora resta l&apos;appuntamento di adesso.
                  </Text>
                </YStack>
              ) : null}
              {counterError ? (
                <Text color={brand.urgenza} fontSize={16}>
                  {counterError}
                </Text>
              ) : null}
              <XStack gap="2" flexWrap="wrap">
                <CardButton waitingLabel={isCountering ? "Invio in corso…" : undefined} tone="primary" disabled={isCountering} opacity={1} onPress={handleCounterPropose}>
                  Invia nuova proposta
                </CardButton>
                <CardButton
                  onPress={() => {
                    setShowCounterForm(false);
                    setMoveVisitId(null);
                  }}
                >
                  {/* Non "Annulla": sembrava annullare il lavoro (quinta prova alla cieca, Luca sì il 21/12,
                      docs/changelog/2026-12-21-annulla-date-prezzo-motivo.md). */}
                  Chiudi senza inviare
                </CardButton>
              </XStack>
              {/* Riaprendo il modulo si riparte da vuoto (Luca sì il 22/12, docs/changelog/2026-12-22-motivo-voce-aggiunta-importo.md). */}
              <Text fontSize={13} color={brand.grafite70} data-testid="counter-close-hint">
                Con &ldquo;Chiudi senza inviare&rdquo; non parte niente e quello che hai scritto non si salva.
              </Text>
            </YStack>
          ) : null}

          {/* Conferma rifiuto lead */}
          {confirmingDecline ? (
            <YStack gap="2" padding="3" borderRadius={radiusDoc} backgroundColor={brand.urgenzaVelo} borderWidth={1} borderColor={brand.urgenza}>
              <textarea aria-label="Nota per il cliente"
                value={declineNoteDraft}
                onChange={(e) => setDeclineNoteDraft(e.target.value)}
                placeholder="Nota per il cliente (facoltativa)"
                rows={2}
                style={{ ...smallInputStyle, resize: "vertical", backgroundColor: brand.calce }}
              />
              <XStack gap="2" flexWrap="wrap">
                <CardButton tone="dangerSolid" disabled={isDeclining} onPress={handleDecline}>
                  {isDeclining ? "..." : "Conferma rifiuto"}
                </CardButton>
                <CardButton onPress={() => setConfirmingDecline(false)}>Annulla</CardButton>
              </XStack>
            </YStack>
          ) : null}

          {/* Freccetta per richiudere la scheda anche dal fondo — richiesta
              esplicita dell'utente: prima l'unico modo era cliccare di nuovo
              l'intestazione in alto, scomodo su una scheda espansa lunga.
              Stessa icona/interazione di quella in cima (che resta invariata,
              cliccare l'intestazione continua a funzionare). */}
          <XStack justifyContent="center" paddingTop="2" cursor="pointer" onPress={onToggle} role="button" aria-label="Richiudi la scheda">
            <Icon name="chevron-up" size={18} color={brand.grafite70} />
          </XStack>
        </YStack>
      ) : null}

      {/* Fuori dal blocco espanso: si aprono anche dal menu hamburger di una
          scheda chiusa. */}
      {showCompleteModal && booking ? (
        <CompleteJobModal
          quotedItems={booking.items}
          extraItems={booking.extraItems}
          jobName={gr.categoryLabel}
          jobSummary={completeJobSummary(clientName, gr.categoryLabel, booking.scheduledAt, booking.scheduledEndAt, undefined, booking.skippedDays)}
          paidOnline={booking.payment?.method === "ONLINE" && !booking.payment.balanceDirect}
          paidOnlineEurCents={booking.payment?.method === "ONLINE" ? booking.payment.paidEurCents : 0}
          days={{ start: booking.scheduledAt, end: booking.scheduledEndAt, skipped: booking.skippedDays }}
          onDayDone={async (log) => {
            await apiClient.markBookingDayDone(token, booking.id, log);
            onChanged();
          }}
          interrupt={interruptMode || withdrawn}
          withdrawn={withdrawn}
          interruptRequestNote={booking.interruptRequestNote}
          onClose={() => {
            setShowCompleteModal(false);
            setInterruptMode(false);
          }}
          onComplete={handleComplete}
          uploadPhoto={(file) => apiClient.uploadBookingCompletionPhoto(token, file).then((r) => r.imageUrl)}
        />
      ) : null}
      {showCancelModal && booking ? (
        <CancelBookingModal
          {...(booking.recurring && !booking.recurring.stoppedAt
            ? { title: "Salta questa volta", confirmLabel: "Sì, salta questa visita", confirmingLabel: "Un attimo..." }
            : {})}
          // Che fine fa l'acconto pagato online (collaudo F-02).
          description={`Il cliente verrà avvisato ${booking.recurring && !booking.recurring.stoppedAt ? "che questa visita salta (le altre restano)" : "dell'annullamento"}${
            booking.payment?.method === "ONLINE" && booking.payment.paidEurCents - booking.payment.refundedEurCents > 0
              ? ` e gli restituiamo sulla carta i ${formatEurCents(booking.payment.paidEurCents - booking.payment.refundedEurCents)} che ha pagato online`
              : ""
          }. Puoi lasciare una nota facoltativa per spiegargli il motivo.`}
          onClose={() => setShowCancelModal(false)}
          onCancel={handleCancelBooking}
        />
      ) : null}
      {showDocuments ? (
        <JobDocumentsModal
          token={token}
          bookingId={booking?.id ?? null}
          quotes={lead.quote ? [{ id: lead.quote.id, businessName: "", label: "Il tuo preventivo" }] : []}
          onClose={() => setShowDocuments(false)}
        />
      ) : null}
      {showReportModal ? (
        <ReportContentModal
          targetType="GUIDED_REQUEST"
          targetLabel={`la richiesta di ${clientName}`}
          onClose={() => setShowReportModal(false)}
          onSubmit={async (input) => {
            await apiClient.createContentReport(token, { targetType: "GUIDED_REQUEST", targetId: gr.id, ...input });
          }}
        />
      ) : null}
      {showProblemModal && booking ? (
        <ProfessionalProblemModal
          clientName={clientName}
          categorySlug={gr.categorySlug}
          onClose={() => {
            setShowProblemModal(false);
            onChanged();
          }}
          onSubmit={async (input) => {
            await apiClient.reportProfessionalJobProblem(token, booking.id, input);
          }}
          uploadPhoto={(file) => apiClient.uploadBookingCompletionPhoto(token, file).then((r) => r.imageUrl)}
        />
      ) : null}
      {showSeriousModal && booking ? (
        <SeriousIncidentModal
          otherName={clientName}
          reporter="professional"
          onClose={() => setShowSeriousModal(false)}
          onSubmit={async (input) => {
            await apiClient.reportSeriousIncident(token, booking.id, input);
          }}
        />
      ) : null}
      {showClientProfile ? (
        <ClientProfileModal
          name={clientName}
          detailsUnlocked={gr.clientDetailsUnlocked}
          imageUrl={gr.clientImageUrl}
          onClose={() => setShowClientProfile(false)}
        />
      ) : null}
      {showTimeline && myProfileId ? (
        <TimelineModal
          token={token}
          guidedRequestId={gr.id}
          professionalProfileId={myProfileId}
          viewerRole="PROFESSIONAL"
          otherPartyName={gr.clientName}
          otherPartyImageUrl={gr.clientImageUrl}
          onOpenClientProfile={() => setShowClientProfile(true)}
          onClose={() => setShowTimeline(false)}
        />
      ) : null}
      {openPhotoIndex !== null ? <PhotoLightbox photos={gr.photoUrls} initialIndex={openPhotoIndex} onClose={() => setOpenPhotoIndex(null)} /> : null}
    </Surface>
  );
}

/** Riga dei "Dettagli cliente": icona grigia e testo normale, tutte uguali
 *  (docs/changelog/2026-11-18-dettagli-cliente-chiari.md). */
function ClientDetailRow({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <XStack alignItems="flex-start" gap="2">
      <YStack paddingTop={3} flexShrink={0}>
        <Icon name={icon} size={16} color={brand.grafite70} />
      </YStack>
      <Text flex={1} minWidth={0} fontSize={16} color={brand.grafite} style={{ overflowWrap: "anywhere" }}>
        {children}
      </Text>
    </XStack>
  );
}
