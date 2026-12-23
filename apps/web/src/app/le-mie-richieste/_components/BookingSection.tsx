"use client";

import { TimelineModal, CancelBookingModal } from "./lazyParts";
import { useMinuteClock } from "@/lib/useMinuteClock";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import type { ClientBooking } from "@professionisti/api-client";
import { Icon, Text, XStack, YStack, brand, radiusDoc } from "@professionisti/ui";
import { apiClient } from "@/lib/apiClient";
import { confirmJobCardRestDue, confirmJobDirectLine, confirmJobMoneyLine, refundDeadlineDay, bookingCancellationMoney, CLIENT_TO_DO_WORDS, cancellationPhase, cancellationTerms, JOB_ISSUE_LABEL, JOB_ISSUE_STATUS_LABEL, formatEurCents, interruptedJobText, interruptedPaymentText, INTERRUPTED_REVIEW_LATER, formatPhoneForDisplay, formatServicePriceRange, formatAppointmentDate, jobDayOf, quotePriceTotals, wallClockToday, type AppointmentMoment, type JobStage, EXTRA_ITEM_EARLY_START_NOTE, EXTRA_ITEM_EARLY_START_TEXT, EXTRA_ITEM_EARLY_START_REQUIRED_MESSAGE, WITHDRAW_BUTTON, canWithdraw, withdrawButtonNote, withdrawalCoversStart } from "@professionisti/shared";
import { AppointmentWhen, useAppointmentMoment } from "./AppointmentWhen";
import { AddToCalendar } from "./AddToCalendar";
import { WhatsAppReminderLink } from "@/components/WhatsAppReminderLink";
import { CancellationTermsLines } from "@/components/CancellationTermsLines";
import { UnreadDot } from "@/components/UnreadDot";
import { ContactTile } from "@/components/ContactTile";
import { ClientIssueStatus } from "./ClientIssueStatus";
import { JobPaymentStatus } from "@/components/JobPaymentStatus";
import { ConsentCheckbox } from "@/components/ConsentCheckbox";
import { CardButton } from "@/components/CardButton";
import { EarlyStartCheckbox } from "@/components/EarlyStartCheckbox";
import { JobDayLogs } from "@/components/JobDayLogs";
import { useDismissableUnreadCount } from "@/lib/useDismissableUnreadCount";
import { PAYMENT_PAGE_LABEL, startExternalRedirectProgress, stopProgress } from "@/lib/navigationProgress";
import { RebookReminderBox } from "./RebookReminderBox";
import { RecommendProfessional } from "./RecommendProfessional";
import { BookingCareInfo } from "./BookingCareInfo";

// Finestre aperte solo con un tocco: si caricano allora e "Le mie richieste" parte più leggera (docs/changelog/2026-11-09-le-mie-richieste-leggera.md).
const ClientCompleteModal = dynamic(() => import("@/components/ClientCompleteModal").then((module) => module.ClientCompleteModal));
const ReviewModal = dynamic(() => import("@/components/ReviewModal").then((module) => module.ReviewModal));

/**
 * Il lavoro nato dal preventivo accettato, in cima alla scheda come un
 * biglietto dell'appuntamento (docs/CHANGELOG.md §346, variante C scelta
 * dall'utente): quando, dove, chiama o scrivi, quanto e come si paga. La
 * riga in cima e il pulsante principale cambiano col momento (tra qualche
 * giorno, domani, sta arrivando, com'è andata). La trattativa (richiesta,
 * preventivi) resta sotto, chiusa, in `GuidedRequestCard`.
 */
function reviewAskedInUrl(booking: ClientBooking): boolean {
  if (typeof window === "undefined") return false;
  if (new URLSearchParams(window.location.search).get("recensione") !== booking.id) return false;
  return (booking.status === "CONFIRMED" || booking.status === "COMPLETED") && booking.canReview && !booking.hasReview;
}

function forgetParamInUrl(name: "recensione" | "terminato" | "problema" | "nonCiSono" | "giorno"): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (!url.searchParams.has(name)) return;
  url.searchParams.delete(name);
  window.history.replaceState(window.history.state, "", url.toString());
}

function forgetReviewInUrl(): void {
  forgetParamInUrl("recensione");
}

/** "giovedì 11 dicembre" da un giorno AAAA-MM-GG. */
function dayName(date: string): string {
  return formatAppointmentDate(`${date}T12:00:00.000Z`, { weekday: "long", day: "numeric", month: "long" });
}

/** "giovedì 12 dicembre alle 18:30", ora italiana: l'addebito da solo è un momento vero, non un orario d'agenda. */
function romeDayTime(iso: string): string {
  const d = new Date(iso);
  const day = d.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Rome" });
  const time = d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" });
  return `${day} alle ${time}`;
}

// Pagamento a tappe (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md).
const CLIENT_STAGE_STATUS: Record<JobStage["status"], string> = {
  PENDING: "Da fare",
  DONE: "Da confermare",
  AWAITING_PAYMENT: "Da pagare",
  PAID: "Pagata",
  CANCELED: "Nel saldo",
};

export function BookingSection({
  booking,
  token,
  onChanged,
  unreadCount,
  address,
  onReportProblem,
  rebookHref,
  rebookReminder,
  careJob = false,
  onSeriousIncident = null,
  onWithdraw = null,
  autoOpenChat = false,
}: {
  booking: ClientBooking;
  token: string;
  onChanged: () => void;
  unreadCount?: number;
  /** Dove si svolge il lavoro (dalla richiesta), null per una consulenza online. */
  address: string | null;
  /** "C'è un problema" dopo l'orario: apre la segnalazione della scheda. Null se non si può segnalare. */
  onReportProblem: (() => void) | null;
  /** "Prenota di nuovo": nuova richiesta allo stesso professionista con indirizzo e contatti già scritti (docs/CHANGELOG.md §348). */
  rebookHref?: string;
  /** "Ti servirà di nuovo?" a lavoro terminato (docs/changelog/2026-11-08-promemoria-manutenzione.md). */
  rebookReminder?: { guidedRequestId: string; remindAt: string | null; categorySlug: string };
  /** Babysitter o Dogsitter: niente "Mostra le foto del lavoro nel profilo", il profilo non le mostra (docs/changelog/2026-12-17-mestieri-di-cura-bacheca-foto.md). */
  careJob?: boolean;
  /** "Segnala un fatto grave": in vista nella scheda per Babysitter e Dogsitter, per gli altri nel menu. */
  onSeriousIncident?: (() => void) | null;
  /** "Recedi dal contratto qui", null quando non si può più (docs/changelog/2026-12-23-ripensamento-14-giorni-recedi.md). */
  onWithdraw?: (() => void) | null;
  /**
   * Arrivo da un link `?chat=<professionista>` (email dei messaggi, "Scrivi in chat" dell'email "Lavoro annullato"):
   * con un lavoro fissato o annullato il preventivo accettato è richiuso e la chat non si apriva
   * (Luca, 21/12/2026, docs/changelog/2026-12-21-scritte-pagamenti-sesto-giro.md).
   */
  autoOpenChat?: boolean;
}) {
  const [showClientCompleteModal, setShowClientCompleteModal] = useState(false);
  // Da "Le mie recensioni" si arriva con ?recensione=<id>: la finestra si apre
  // subito, senza un secondo "Lascia una recensione" (collaudo dell'8/11, E6-16).
  const [showReviewModal, setShowReviewModal] = useState(() => reviewAskedInUrl(booking));
  const [showUpdateReviewModal, setShowUpdateReviewModal] = useState(false);
  const [isReopening, setIsReopening] = useState(false);
  const [confirmReopen, setConfirmReopen] = useState(false);
  const [reopenError, setReopenError] = useState<string | null>(null);
  const [confirmingDeleteBooking, setConfirmingDeleteBooking] = useState(false);
  const [isDeletingBooking, setIsDeletingBooking] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [showTimeline, setShowTimeline] = useState(false);
  const [issueBusy, setIssueBusy] = useState(false);
  const [issueError, setIssueError] = useState<string | null>(null);
  const [effectiveUnreadCount, dismissUnread] = useDismissableUnreadCount(unreadCount);
  // Una volta sola, come `autoOpenTimeline` di QuoteCard. Mai con l'account del professionista chiuso: non c'è più nessuno a cui scrivere.
  const autoOpenedChatRef = useRef(false);
  useEffect(() => {
    if (autoOpenChat && !autoOpenedChatRef.current && booking.guidedRequestId && !booking.professionalAccountDeleted) {
      autoOpenedChatRef.current = true;
      setShowTimeline(true);
    }
  }, [autoOpenChat, booking.guidedRequestId, booking.professionalAccountDeleted]);

  async function handleReopenBooking() {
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

  async function handleDeleteBooking() {
    setDeleteError(null);
    setIsDeletingBooking(true);
    try {
      await apiClient.deleteBooking(token, booking.id);
      onChanged();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Errore imprevisto, riprova.");
      setConfirmingDeleteBooking(false);
    } finally {
      setIsDeletingBooking(false);
    }
  }

  async function handleClientConfirmComplete() {
    await apiClient.clientConfirmComplete(token, booking.id, { photoUrls: [] });
    setShowClientCompleteModal(false);
    // Subito la recensione, anche se il professionista non ha ancora segnato
    // il lavoro come terminato (§189). Mai con una segnalazione in corso.
    // Lavoro ricorrente: una recensione per la serie, la propone la scheda solo se manca ancora.
    if (!booking.hasReview && (!booking.recurring || booking.recurring.number === 1) && booking.issue?.status !== "OPEN" && booking.issue?.status !== "CHAT") {
      setShowReviewModal(true);
    } else {
      onChanged();
    }
  }

  async function handleSubmitReview(input: { rating: number; comment?: string; mediaUrls: string[]; showcase: boolean }) {
    await apiClient.createReview(token, { bookingId: booking.id, rating: input.rating, comment: input.comment, photoUrls: input.mediaUrls, showcase: input.showcase });
    setShowReviewModal(false);
    forgetReviewInUrl();
    onChanged();
  }

  async function handleUpdateReview(input: { rating: number; comment?: string; mediaUrls: string[] }) {
    if (!booking.myReview) return;
    await apiClient.updateReview(token, booking.myReview.id, { rating: input.rating, comment: input.comment, photoUrls: input.mediaUrls });
    setShowUpdateReviewModal(false);
    onChanged();
  }

  function closeReviewModal() {
    setShowReviewModal(false);
    forgetReviewInUrl();
    onChanged();
  }

  // Fine della fase in chat di una segnalazione (§165), decisa dal cliente.
  async function closeIssueChat(outcome: "RESOLVED" | "ESCALATE") {
    setIssueError(null);
    setIssueBusy(true);
    try {
      await apiClient.closeJobIssueChat(token, booking.id, outcome);
      onChanged();
    } catch (err) {
      setIssueError(err instanceof Error ? err.message : "Errore imprevisto, riprova.");
    } finally {
      setIssueBusy(false);
    }
  }

  // Rimborso proposto dal professionista in chat (collaudo F-03).
  async function acceptIssueRefund() {
    setIssueError(null);
    setIssueBusy(true);
    try {
      await apiClient.acceptJobIssueRefund(token, booking.id);
      onChanged();
    } catch (err) {
      setIssueError(err instanceof Error ? err.message : "Errore imprevisto, riprova.");
    } finally {
      setIssueBusy(false);
    }
  }

  // Risposta alle informazioni chieste dal nostro team (docs/changelog/2026-12-02-tempi-segnalazioni.md).
  async function answerIssueInfo(response: string, photoUrls: string[]): Promise<boolean> {
    setIssueError(null);
    setIssueBusy(true);
    try {
      await apiClient.answerJobIssueClientInfo(token, booking.id, response, photoUrls);
      onChanged();
      return true;
    } catch (err) {
      setIssueError(err instanceof Error ? err.message : "Errore imprevisto, riprova.");
      return false;
    } finally {
      setIssueBusy(false);
    }
  }

  // Mancata presentazione accolta: stessa richiesta ad altri professionisti (§167).
  async function redispatch() {
    setIssueError(null);
    setIssueBusy(true);
    try {
      await apiClient.redispatchJobIssue(token, booking.id);
      onChanged();
    } catch (err) {
      setIssueError(err instanceof Error ? err.message : "Errore imprevisto, riprova.");
    } finally {
      setIssueBusy(false);
    }
  }

  // Chiedere di interrompere un lavoro su più giorni (docs/changelog/2026-12-09-lavori-piu-giorni-interrompere.md).
  const [interruptOpen, setInterruptOpen] = useState(false);
  const [interruptNote, setInterruptNote] = useState("");
  const [interruptBusy, setInterruptBusy] = useState(false);
  const [interruptError, setInterruptError] = useState<string | null>(null);
  async function sendInterruptRequest() {
    setInterruptError(null);
    setInterruptBusy(true);
    try {
      await apiClient.requestBookingInterrupt(token, booking.id, interruptNote.trim() || undefined);
      setInterruptOpen(false);
      onChanged();
    } catch (err) {
      setInterruptError(err instanceof Error ? err.message : "Non è andata, riprova.");
    } finally {
      setInterruptBusy(false);
    }
  }

  // "Un giorno non ci sei?" (docs/changelog/2026-12-09-lavori-piu-giorni-promemoria-ogni-giorno.md).
  const [skipOpen, setSkipOpen] = useState(false);
  const [skipDate, setSkipDate] = useState<string | null>(null);
  const [skipNote, setSkipNote] = useState("");
  const [skipBusy, setSkipBusy] = useState(false);
  const [skipError, setSkipError] = useState<string | null>(null);
  async function sendSkipRequest(date: string) {
    setSkipError(null);
    setSkipBusy(true);
    try {
      await apiClient.requestBookingSkipDay(token, booking.id, date, skipNote.trim() || undefined);
      setSkipOpen(false);
      onChanged();
    } catch (err) {
      setSkipError(err instanceof Error ? err.message : "Non è andata, riprova.");
    } finally {
      setSkipBusy(false);
    }
  }

  // "Aggiungi al lavoro": il cliente accetta o rifiuta con un tocco (docs/changelog/2026-12-10-lavori-aggiungi-al-lavoro.md).
  const [extraBusy, setExtraBusy] = useState<string | null>(null);
  const [extraError, setExtraError] = useState<string | null>(null);
  // Ogni voce è un accordo nuovo con i suoi 14 giorni (docs/changelog/2026-12-23-ripensamento-14-giorni-accettazione.md).
  const [extraEarlyStart, setExtraEarlyStart] = useState<Record<string, boolean>>({});
  async function answerExtra(itemId: string, accept: boolean) {
    if (accept && booking.withdrawalUntil && !extraEarlyStart[itemId]) return setExtraError(EXTRA_ITEM_EARLY_START_REQUIRED_MESSAGE);
    setExtraError(null);
    setExtraBusy(itemId);
    try {
      await apiClient.answerBookingExtraItem(token, booking.id, itemId, accept, accept && !!booking.withdrawalUntil);
      onChanged();
    } catch (err) {
      setExtraError(err instanceof Error ? err.message : "Non è andata, riprova.");
    } finally {
      setExtraBusy(null);
    }
  }
  // Pagamento a tappe (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md).
  const [stageBusy, setStageBusy] = useState<string | null>(null);
  const [stageError, setStageError] = useState<string | null>(null);
  const [stageRejecting, setStageRejecting] = useState(false);
  const [stageNote, setStageNote] = useState("");
  async function answerStage(stageId: string, accept: boolean) {
    setStageError(null);
    if (!accept && stageNote.trim().length < 3) return setStageError("Scrivi in una riga cosa manca.");
    setStageBusy(stageId);
    try {
      await apiClient.answerJobStage(token, booking.id, stageId, accept ? { accept } : { accept, note: stageNote.trim() });
      setStageRejecting(false);
      setStageNote("");
      onChanged();
    } catch (err) {
      setStageError(err instanceof Error ? err.message : "Non è andata, riprova.");
    } finally {
      setStageBusy(null);
    }
  }
  async function payStage(stageId: string) {
    setStageError(null);
    setStageBusy(stageId);
    try {
      const { url } = await apiClient.createJobStageCheckout(token, booking.id, stageId);
      if (url) window.location.assign(url);
    } catch (err) {
      setStageError(err instanceof Error ? err.message : "Non è andata, riprova.");
      setStageBusy(null);
    }
  }
  const jobStages = booking.jobStages ?? [];
  const stageToAnswer = booking.status === "CONFIRMED" ? (jobStages.find((st) => st.status === "DONE" || st.status === "AWAITING_PAYMENT") ?? null) : null;
  const proposedExtras = booking.status === "CONFIRMED" ? (booking.extraItems ?? []).filter((item) => item.status === "PROPOSED") : [];
  const acceptedExtras = booking.status === "CONFIRMED" ? (booking.extraItems ?? []).filter((item) => item.status === "ACCEPTED") : [];

  const moment = useAppointmentMoment(booking);
  const live = booking.status === "CONFIRMED" || booking.status === "PENDING";
  const proGone = booking.professionalAccountDeleted;
  const upcoming = live && !proGone && isUpcoming(moment);
  const issueOpen = booking.issue?.status === "OPEN" || booking.issue?.status === "CHAT";
  // "Lavoro terminato" solo da quando l'appuntamento è iniziato (§346):
  // prima compariva già giorni prima. Se il professionista l'ha già chiuso, subito.
  const started = moment?.kind === "inProgress" || moment?.kind === "over" || booking.status === "COMPLETED";
  // Prima del giorno fissato solo se il professionista dice che l'ha già finito
  // (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md).
  const earlyDoneAsked = booking.status === "CONFIRMED" && !started && !!booking.earlyCompletionAskedAt;
  // Lavoro su più giorni: "Lavoro terminato" solo dall'ultimo giorno, perché con
  // il pagamento diretto vale anche come "ho pagato" (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md).
  const jobDay = booking.status === "CONFIRMED" ? jobDayOf(booking.scheduledAt, booking.scheduledEndAt, wallClockToday().toISOString().slice(0, 10), booking.skippedDays) : null;
  const midJob = jobDay && !jobDay.isLast && moment?.kind !== "over" ? jobDay : null;
  // Ci ha ripensato a lavoro iniziato: prima il professionista scrive la parte fatta, poi si conferma la cifra.
  const withdrawnWaiting = booking.status === "CONFIRMED" && Boolean(booking.withdrawnAt);
  const canConfirmDone =
    !withdrawnWaiting && (booking.status === "CONFIRMED" || booking.status === "COMPLETED") && (started || earlyDoneAsked) && !midJob && !booking.hasReview && !booking.canReview && !issueOpen && !booking.clientConfirmedCompletedAt;
  // Chiuso con "Interrompi il lavoro" (docs/changelog/2026-12-09-lavori-piu-giorni-giorni-a-scelta.md).
  const interrupted = booking.status === "COMPLETED" && Boolean(booking.interruptedAt);
  const canWriteReview = (booking.status === "CONFIRMED" || booking.status === "COMPLETED") && booking.canReview && !booking.hasReview;
  // Dai pulsanti di "Tocca a te" (docs/changelog/2026-12-01-tocca-a-te-cliente.md):
  // ?terminato=<id> apre subito "Lavoro terminato", ?recensione=<id> la recensione,
  // anche con la scheda già aperta (prima la recensione si apriva solo al primo disegno);
  // ?problema=<id> la segnalazione, da "C'è un problema" di "Com'è andata?".
  const searchParams = useSearchParams();
  const askedDone = searchParams.get("terminato") === booking.id;
  const askedReview = searchParams.get("recensione") === booking.id;
  const askedProblem = searchParams.get("problema") === booking.id;
  useEffect(() => {
    if (askedDone && canConfirmDone) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- apre la finestra chiesta dal link, una volta
      setShowClientCompleteModal(true);
      forgetParamInUrl("terminato");
    } else if (askedProblem && canConfirmDone && onReportProblem) {
      onReportProblem();
      forgetParamInUrl("problema");
    } else if (askedReview && canWriteReview) {
      setShowReviewModal(true);
    }
  }, [askedDone, askedProblem, askedReview, canConfirmDone, canWriteReview, onReportProblem]);
  // "Domani non ci sono" dal promemoria della sera (?nonCiSono=<id>&giorno=AAAA-MM-GG):
  // apre "Un giorno non ci sei?" con quel giorno già scelto, se è ancora uno dei prossimi.
  const askedSkipDate = searchParams.get("nonCiSono") === booking.id ? searchParams.get("giorno") : null;
  useEffect(() => {
    if (!askedSkipDate) return;
    forgetParamInUrl("nonCiSono");
    forgetParamInUrl("giorno");
    if (!midJob || booking.skipDayRequestedFor || !midJob.daysAfter.includes(askedSkipDate)) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- apre il modulo chiesto dal link, una volta
    setSkipDate(askedSkipDate);
    setSkipOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askedSkipDate]);
  const onTheWay = live && moment?.kind === "onTheWay" && !canConfirmDone ? moment : null;
  const phone = booking.professionalAccountDeleted ? null : booking.professionalPhone;
  const totals = quotePriceTotals(booking.quoteItems);
  const interruptedMoney = interrupted ? interruptedPaymentText(booking.payment, booking.businessName, Boolean(booking.clientConfirmedCompletedAt)) : null;
  const priceText = totals.totalMinEurCents > 0 || totals.totalMaxEurCents > 0 ? formatServicePriceRange(totals.totalMinEurCents, totals.totalMaxEurCents) : null;
  // Un solo pulsante pieno per momento: quando tocca al cliente confermare o recensire, la videochiamata passa in secondo piano.
  const stripAction = canConfirmDone || canWriteReview;

  return (
    <YStack gap="3" paddingTop="3">
      {interrupted && booking.interruptedAt ? (
        // Chi, quando, perché e quanto (Luca sì il 18/12, docs/changelog/2026-12-18-migliorie-prova-alla-cieca.md),
        // poi come si paga e se l'acconto è compreso, e "Non sei d'accordo?" (Luca sì il 20/12,
        // docs/changelog/2026-12-20-lavoro-interrotto-pagamento.md).
        <YStack gap="1" data-testid="interrupted-info">
          <Text fontSize={15} color={brand.grafite}>
            {interruptedJobText({
              businessName: booking.businessName,
              interruptedAt: booking.interruptedAt,
              askedByClient: Boolean(booking.interruptRequestedAt),
              withdrawn: Boolean(booking.withdrawnAt),
              reason: booking.completionChangeReason,
              finalAmountEurCents: booking.finalAmountEurCents,
              quoteMinEurCents: totals.totalMinEurCents,
              quoteMaxEurCents: totals.totalMaxEurCents,
            })}
          </Text>
          {interruptedMoney ? (
            <Text fontSize={15} color={brand.grafite} data-testid="interrupted-payment">
              {interruptedMoney}
            </Text>
          ) : null}
          {onReportProblem ? (
            <Text
              fontSize={15}
              fontWeight="600"
              color={brand.cianografiaScuro}
              textDecorationLine="underline"
              cursor="pointer"
              role="button"
              alignSelf="flex-start"
              onPress={onReportProblem}
              data-testid="interrupted-disagree"
            >
              {booking.payment?.balanceAutoChargeAt
                ? "Non sei d'accordo? Segnala un problema: non prendiamo nulla dalla carta finché non è chiarito."
                : "Non sei d'accordo? Segnala un problema."}
            </Text>
          ) : null}
        </YStack>
      ) : null}
      {onTheWay ? (
        <XStack gap="3" alignItems="center" backgroundColor={brand.cianografiaVelo} borderRadius={radiusDoc} padding="3">
          <Icon name="truck" size={22} color={brand.cianografiaScuro} />
          <YStack flex={1} minWidth={0}>
            <Text fontFamily="heading" fontWeight="800" fontSize={18} color={brand.grafite}>
              {booking.businessName} sta arrivando
            </Text>
            <Text fontSize={14} color={brand.grafite70}>
              Partito alle {onTheWay.since}
            </Text>
          </YStack>
        </XStack>
      ) : null}

      {stageToAnswer && !proGone ? (
        <YStack gap="3" backgroundColor={brand.ottoneVelo} borderRadius={radiusDoc} padding="4" data-testid="client-stage">
          <YStack gap={2}>
            <XStack gap="3" alignItems="baseline" justifyContent="space-between">
              <Text fontFamily="heading" fontWeight="800" fontSize={20} color={brand.grafite} flex={1} minWidth={0}>
                {stageToAnswer.status === "DONE" ? `Tappa ${stageToAnswer.number} finita` : `Paga la tappa ${stageToAnswer.number}`}
              </Text>
              <Text fontSize={20} fontWeight="800" color={brand.grafite}>
                {formatEurCents(stageToAnswer.amountEurCents)}
              </Text>
            </XStack>
            <Text fontSize={16} color={brand.grafite70}>
              {stageToAnswer.status === "DONE"
                ? `${booking.businessName} dice di aver finito questa parte del lavoro. Se va bene, la paghi con la carta dell'acconto${stageToAnswer.autoConfirmAt ? `: se non rispondi, succede da solo ${romeDayTime(stageToAnswer.autoConfirmAt)}` : ""}.`
                : "La carta dell'acconto non ha pagato questa tappa: pagala con una carta."}
            </Text>
          </YStack>
          {stageToAnswer.status === "DONE" ? (
            stageRejecting ? (
              <YStack gap="2">
                <label htmlFor={`stage-note-${stageToAnswer.id}`}>
                  <Text fontSize={16} fontWeight="600" color={brand.grafite}>
                    Cosa manca?
                  </Text>
                </label>
                <textarea
                  id={`stage-note-${stageToAnswer.id}`}
                  value={stageNote}
                  onChange={(e) => setStageNote(e.target.value)}
                  maxLength={300}
                  rows={2}
                  placeholder="Es. manca ancora la seconda stanza"
                  style={{ fontSize: 16, padding: 10, borderRadius: 10, border: `1px solid ${brand.filetto}`, fontFamily: "inherit", resize: "vertical" }}
                />
                <XStack gap="2" flexWrap="wrap">
                  <CardButton flex="xs:1" fill="#0E7F7A" onPress={() => void answerStage(stageToAnswer.id, false)} disabled={stageBusy !== null}>
                    {stageBusy ? "Invio..." : "Manda al professionista"}
                  </CardButton>
                  <CardButton flex="xs:1" onPress={() => setStageRejecting(false)} disabled={stageBusy !== null}>
                    Indietro
                  </CardButton>
                </XStack>
              </YStack>
            ) : (
              <XStack gap="2" flexWrap="wrap">
                <CardButton flex="xs:1" fill="#0E7F7A" onPress={() => void answerStage(stageToAnswer.id, true)} disabled={stageBusy !== null}>
                  {stageBusy ? "Pagamento..." : "Va bene, paga la tappa"}
                </CardButton>
                <CardButton flex="xs:1" onPress={() => setStageRejecting(true)} disabled={stageBusy !== null}>
                  Non ancora
                </CardButton>
              </XStack>
            )
          ) : (
            <CardButton fill="#0E7F7A" onPress={() => void payStage(stageToAnswer.id)} disabled={stageBusy !== null}>
              {stageBusy ? "Apro il pagamento..." : "Paga la tappa"}
            </CardButton>
          )}
          {stageError ? (
            <div role="alert">
              <Text fontSize={16} color={brand.urgenza}>
                {stageError}
              </Text>
            </div>
          ) : null}
          <Text fontSize={13} color={brand.grafite70}>
            Pagando una tappa accetti la parte di lavoro fatta fin qui (art. 1666 del Codice civile). Il professionista riceve i soldi alla fine del lavoro.
          </Text>
        </YStack>
      ) : null}

      {jobStages.length > 0 && (booking.status === "CONFIRMED" || booking.status === "COMPLETED") ? (
        <YStack gap="2" backgroundColor={brand.gesso} borderRadius={radiusDoc} padding="4" data-testid="client-stages">
          <Text fontFamily="heading" fontWeight="800" fontSize={18} color={brand.grafite}>
            Pagamento a tappe
          </Text>
          {jobStages.map((st) => (
            <XStack key={st.id} gap="3" alignItems="baseline" justifyContent="space-between">
              <Text fontSize={16} color={brand.grafite} flex={1} minWidth={0}>
                Tappa {st.number}
              </Text>
              <Text fontSize={15} color={st.status === "PAID" ? brand.verificato : brand.grafite70}>
                {CLIENT_STAGE_STATUS[st.status]}
              </Text>
              <Text fontSize={16} fontWeight="700" color={brand.grafite}>
                {formatEurCents(st.amountEurCents)}
              </Text>
            </XStack>
          ))}
        </YStack>
      ) : null}

      {proposedExtras.length > 0 && !proGone ? (
        <YStack gap="3" backgroundColor={brand.ottoneVelo} borderRadius={radiusDoc} padding="4" data-testid="client-extra-items">
          <YStack gap={2}>
            <Text fontFamily="heading" fontWeight="800" fontSize={20} color={brand.grafite}>
              {proposedExtras.length === 1 ? "Una voce in più per il lavoro" : `${proposedExtras.length} voci in più per il lavoro`}
            </Text>
            <Text fontSize={16} color={brand.grafite70}>
              {booking.businessName} propone di aggiungere{proposedExtras.length === 1 ? ":" : " queste voci:"} se accetti, entra nella cifra finale del lavoro.
            </Text>
          </YStack>
          {proposedExtras.map((item) => (
            <YStack key={item.id} gap="2" data-testid="client-extra-item">
              <XStack gap="3" alignItems="baseline" justifyContent="space-between">
                <Text fontSize={17} fontWeight="700" color={brand.grafite} flex={1} minWidth={0}>
                  {item.name}
                </Text>
                <Text fontSize={17} fontWeight="700" color={brand.grafite}>
                  {formatEurCents(item.priceEurCents)}
                </Text>
              </XStack>
              {item.photoUrls?.length ? (
                <XStack gap="2" flexWrap="wrap">
                  {item.photoUrls.map((url, index) => (
                    <a key={url} href={url} target="_blank" rel="noreferrer" aria-label={`Foto ${index + 1} di ${item.name}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- miniatura di Cloudinary */}
                      <img src={url} alt="" width={72} height={72} style={{ display: "block", objectFit: "cover", borderRadius: 10 }} />
                    </a>
                  ))}
                </XStack>
              ) : null}
              {booking.withdrawalUntil ? (
                <EarlyStartCheckbox
                  testId="extra-item-early-start"
                  note={EXTRA_ITEM_EARLY_START_NOTE}
                  text={EXTRA_ITEM_EARLY_START_TEXT}
                  checked={!!extraEarlyStart[item.id]}
                  error={extraError === EXTRA_ITEM_EARLY_START_REQUIRED_MESSAGE && !extraEarlyStart[item.id]}
                  onChange={(checked) => {
                    setExtraEarlyStart((previous) => ({ ...previous, [item.id]: checked }));
                    setExtraError(null);
                  }}
                />
              ) : null}
              <XStack gap="2" flexWrap="wrap">
                <CardButton flex="xs:1" fill="#0E7F7A" onPress={() => void answerExtra(item.id, true)} disabled={extraBusy !== null}>
                  {extraBusy === item.id ? "Invio..." : "Accetta"}
                </CardButton>
                <CardButton flex="xs:1" onPress={() => void answerExtra(item.id, false)} disabled={extraBusy !== null}>
                  No, grazie
                </CardButton>
              </XStack>
            </YStack>
          ))}
          {extraError ? (
            <div role="alert">
              <Text fontSize={16} color={brand.urgenza}>
                {extraError}
              </Text>
            </div>
          ) : null}
          <Text fontSize={13} color={brand.grafite70}>
            Hai un dubbio? Scrivigli prima in chat.
          </Text>
        </YStack>
      ) : null}

      {(booking.status === "CONFIRMED" || booking.status === "COMPLETED") && (booking.dayLogs ?? []).length > 0 ? (
        <YStack backgroundColor={brand.gesso} borderRadius={radiusDoc} padding="4">
          <JobDayLogs logs={booking.dayLogs} scheduledAt={booking.scheduledAt} scheduledEndAt={booking.scheduledEndAt} skippedDays={booking.skippedDays} />
        </YStack>
      ) : null}

      {acceptedExtras.length > 0 ? (
        <Text fontSize={14} color={brand.grafite70} data-testid="client-extra-accepted">
          Hai accettato di aggiungere: {acceptedExtras.map((item) => `${item.name} (${formatEurCents(item.priceEurCents)})`).join(", ")}.
        </Text>
      ) : null}

      {live && proGone && isUpcoming(moment) ? (
        <YStack gap="1" backgroundColor={brand.gesso} borderRadius={radiusDoc} padding="4">
          <Text fontFamily="heading" fontWeight="800" fontSize={18} color={brand.grafite}>
            Questo appuntamento non si farà
          </Text>
          <Text fontSize={16} color={brand.grafite70}>
            Il professionista ha chiuso il suo account. Puoi eliminare il lavoro e ripetere la richiesta.
          </Text>
        </YStack>
      ) : null}

      {booking.status === "NO_SHOW" ? (
        <YStack gap="1" backgroundColor={brand.gesso} borderRadius={radiusDoc} padding="4">
          <Text fontFamily="heading" fontWeight="800" fontSize={18} color={brand.grafite}>
            Appuntamento segnato come mancato
          </Text>
          <Text fontSize={16} color={brand.grafite70}>
            Il professionista ha segnato che non eri presente. Se non è andata così, scrivigli un messaggio.
          </Text>
        </YStack>
      ) : null}

      {/* Ci ha ripensato a lavoro iniziato (docs/changelog/2026-12-23-ripensamento-14-giorni-recedi.md). */}
      {withdrawnWaiting ? (
        <YStack gap="1" backgroundColor={brand.cianografiaVelo} borderRadius={radiusDoc} padding="4" data-testid="client-withdrawn">
          <Text fontFamily="heading" fontWeight="800" fontSize={20} color={brand.grafite}>
            Ci hai ripensato: il lavoro è fermo
          </Text>
          <Text fontSize={16} color={brand.grafite70}>
            {booking.businessName} deve scrivere quanto vale la parte già fatta. Paghi solo quella, mai più del preventivo. Ti avvisiamo appena c&apos;è la cifra: se non sei d&apos;accordo, potrai segnalarlo.
          </Text>
        </YStack>
      ) : null}

      {midJob && live && !proGone && !issueOpen && !withdrawnWaiting ? (
        <YStack gap="3" backgroundColor={brand.cianografiaVelo} borderRadius={radiusDoc} padding="4" data-testid="client-mid-job">
          <YStack gap={2}>
            <Text fontFamily="heading" fontWeight="800" fontSize={20} color={brand.grafite}>
              Lavoro in corso · giorno {midJob.day} di {midJob.total}
            </Text>
            <Text fontSize={16} color={brand.grafite70}>
              Potrai confermare che è finito l&apos;ultimo giorno.
            </Text>
          </YStack>
          {booking.interruptRequestedAt ? (
            <Text fontSize={16} color={brand.grafite} data-testid="client-interrupt-pending" role="status">
              Hai chiesto di interrompere il lavoro: aspettiamo la risposta del professionista. Se è d&apos;accordo, scrive quanto vale il lavoro fatto finora.
            </Text>
          ) : interruptOpen ? (
            <YStack gap="2" data-testid="client-interrupt-form">
              <Text fontSize={16} fontWeight="700" color={brand.grafite}>
                Vuoi interrompere il lavoro?
              </Text>
              <Text fontSize={13} color={brand.grafite70}>
                Lo chiediamo al professionista: se è d&apos;accordo, lo interrompe e scrive quanto vale il lavoro fatto finora. Se l&apos;importo non ti torna, potrai segnalarlo.
              </Text>
              <textarea
                value={interruptNote}
                onChange={(e) => setInterruptNote(e.target.value.slice(0, 500))}
                placeholder="Perché? (facoltativo)"
                aria-label="Perché vuoi interrompere il lavoro"
                style={{ width: "100%", boxSizing: "border-box", minHeight: 64, padding: 10, borderRadius: 10, border: `1px solid ${brand.bordoCampo}`, fontSize: 16, fontFamily: "inherit", color: brand.grafite, background: "#fff" }}
              />
              {interruptError ? (
                <div role="alert">
                  <Text fontSize={16} color={brand.urgenza}>
                    {interruptError}
                  </Text>
                </div>
              ) : null}
              <XStack gap="2" flexWrap="wrap">
                <CardButton flex="xs:1" fill="#0E7F7A" onPress={() => void sendInterruptRequest()} disabled={interruptBusy}>
                  {interruptBusy ? "Invio..." : "Chiedi di interrompere"}
                </CardButton>
                <CardButton flex="xs:1" onPress={() => setInterruptOpen(false)} disabled={interruptBusy}>
                  Non ora
                </CardButton>
              </XStack>
            </YStack>
          ) : null}
          {booking.skipDayRequestedFor ? (
            <Text fontSize={16} color={brand.grafite} data-testid="client-skip-pending" role="status">
              Hai chiesto di saltare {dayName(booking.skipDayRequestedFor)}: aspettiamo il professionista. Se va bene, quel giorno si aggiunge in fondo, stesso orario.
            </Text>
          ) : skipOpen && midJob.daysAfter.length > 0 ? (
            <YStack gap="2" data-testid="client-skip-form">
              <Text fontSize={16} fontWeight="700" color={brand.grafite} id={`skip-day-${booking.id}`}>
                Quale giorno non ci sei?
              </Text>
              <div className="slot-pills" role="radiogroup" aria-labelledby={`skip-day-${booking.id}`}>
                {midJob.daysAfter.map((date) => {
                  const on = (skipDate ?? midJob.daysAfter[0]) === date;
                  return (
                    <button key={date} type="button" role="radio" aria-checked={on} className={`slot-pill${on ? " is-on" : ""}`} onClick={() => setSkipDate(date)}>
                      {formatAppointmentDate(`${date}T12:00:00.000Z`, { weekday: "short", day: "numeric", month: "short" })}
                    </button>
                  );
                })}
              </div>
              <Text fontSize={13} color={brand.grafite70}>
                Lo chiediamo al professionista: se va bene, quel giorno non si lavora e se ne aggiunge uno in fondo, stesso orario.
              </Text>
              <textarea
                value={skipNote}
                onChange={(e) => setSkipNote(e.target.value.slice(0, 500))}
                placeholder="Una riga per il professionista (facoltativa)"
                aria-label="Una riga per il professionista"
                style={{ width: "100%", boxSizing: "border-box", minHeight: 56, padding: 10, borderRadius: 10, border: `1px solid ${brand.bordoCampo}`, fontSize: 16, fontFamily: "inherit", color: brand.grafite, background: "#fff" }}
              />
              {skipError ? (
                <div role="alert">
                  <Text fontSize={16} color={brand.urgenza}>
                    {skipError}
                  </Text>
                </div>
              ) : null}
              <XStack gap="2" flexWrap="wrap">
                <CardButton flex="xs:1" fill="#0E7F7A" onPress={() => void sendSkipRequest(skipDate ?? midJob.daysAfter[0]!)} disabled={skipBusy}>
                  {skipBusy ? "Invio..." : "Avvisa il professionista"}
                </CardButton>
                <CardButton flex="xs:1" onPress={() => setSkipOpen(false)} disabled={skipBusy}>
                  Non ora
                </CardButton>
              </XStack>
            </YStack>
          ) : null}
          {onReportProblem ? (
            <XStack gap="2" flexWrap="wrap">
              <CardButton flex="xs:1" onPress={onReportProblem}>
                C&apos;è un problema
              </CardButton>
            </XStack>
          ) : null}
          {!booking.skipDayRequestedFor && !skipOpen && !interruptOpen && !booking.interruptRequestedAt && !booking.dateChange && midJob.daysAfter.length > 0 ? (
            <Text
              fontSize={16}
              fontWeight="600"
              color={brand.cianografiaScuro}
              textDecorationLine="underline"
              cursor="pointer"
              role="button"
              alignSelf="flex-start"
              onPress={() => setSkipOpen(true)}
              data-testid="client-skip-open"
            >
              Un giorno non ci sei?
            </Text>
          ) : null}
          {/* Nei 14 giorni basta "Recedi dal contratto qui", senza chiedere il permesso: due strade per la stessa cosa confondono. */}
          {!booking.interruptRequestedAt && !interruptOpen && !skipOpen && !onWithdraw ? (
            <Text
              fontSize={16}
              fontWeight="600"
              color={brand.cianografiaScuro}
              textDecorationLine="underline"
              cursor="pointer"
              role="button"
              alignSelf="flex-start"
              onPress={() => setInterruptOpen(true)}
              data-testid="client-interrupt-open"
            >
              Vuoi interrompere il lavoro?
            </Text>
          ) : null}
        </YStack>
      ) : null}

      {canConfirmDone || canWriteReview ? (
        <YStack gap="3" backgroundColor={brand.cianografiaVelo} borderRadius={radiusDoc} padding="4">
          <YStack gap={2}>
            <Text fontFamily="heading" fontWeight="800" fontSize={20} color={brand.grafite}>
              {canConfirmDone && booking.withdrawnAt ? "La parte già fatta" : canConfirmDone && interrupted ? "Lavoro interrotto" : canConfirmDone && earlyDoneAsked ? "Il lavoro è già finito?" : canConfirmDone && moment?.kind === "inProgress" ? (jobDay?.isLast ? `Lavoro in corso · giorno ${jobDay.day} di ${jobDay.total}` : "Lavoro in corso") : "Com'è andata?"}
            </Text>
            <Text fontSize={16} color={brand.grafite70}>
              {canConfirmDone && booking.withdrawnAt
                ? `${booking.businessName} ha scritto quanto vale${booking.finalAmountEurCents !== null ? `: ${formatEurCents(booking.finalAmountEurCents)}` : ""}. Se per te è giusto, confermalo qui; se no, segnala un problema.`
                : canConfirmDone && interrupted
                ? `${booking.businessName} ha interrotto il lavoro, come vi siete detti. Se è così, confermalo qui.`
                : canConfirmDone && earlyDoneAsked
                ? `${booking.businessName} dice di averlo già finito. Se è così, confermalo; se no, l'appuntamento resta com'è.`
                : canConfirmDone && moment?.kind === "inProgress"
                  ? "Quando ha finito, confermalo qui."
                  : canConfirmDone
                  ? "Se è tutto a posto confermalo; se qualcosa non va, segnalalo."
                  : `Una recensione aiuta altri clienti a scegliere.${interrupted ? ` ${INTERRUPTED_REVIEW_LATER}` : ""}`}
            </Text>
          </YStack>
          <XStack gap="2" flexWrap="wrap">
            {canConfirmDone ? (
              // Turchese come dal lato del professionista (richiesta esplicita dell'utente).
              <CardButton fill="#0E7F7A" flex="xs:1" onPress={() => setShowClientCompleteModal(true)}>
                {/* Dopo l'orario le stesse parole di "Tocca a te" e delle email (docs/changelog/2026-12-11-parole-uguali-com-e-andata.md). */}
                {interrupted ? "Conferma" : earlyDoneAsked || moment?.kind === "inProgress" ? "Lavoro terminato" : CLIENT_TO_DO_WORDS.allGood}
              </CardButton>
            ) : (
              <CardButton tone="primary" flex="xs:1" onPress={() => setShowReviewModal(true)}>
                Lascia una recensione
              </CardButton>
            )}
            {canConfirmDone && onReportProblem ? (
              <CardButton flex="xs:1" onPress={onReportProblem}>
                {CLIENT_TO_DO_WORDS.problem}
              </CardButton>
            ) : null}
          </XStack>
        </YStack>
      ) : null}

      {/* A lavoro iniziato, finché non è finito: prima dell'inizio il pulsante sta in "Serve cambiare?". */}
      {onWithdraw && booking.withdrawalUntil && live && !isUpcoming(moment) ? (
        <YStack gap="2" paddingHorizontal="1" alignItems="flex-start" data-testid="client-withdraw-started">
          <Text fontSize={14} color={brand.grafite70}>
            {withdrawButtonNote(booking.withdrawalUntil, { started: true, paidOnline: false })}
          </Text>
          <CardButton compact tone="danger" onPress={onWithdraw}>
            {WITHDRAW_BUTTON}
          </CardButton>
        </YStack>
      ) : null}

      {/* Babysitter e Dogsitter: "Segnala un fatto grave" in vista, gli altri lo trovano nel menu
          (docs/changelog/2026-12-17-segnala-un-fatto-grave.md). */}
      {careJob && onSeriousIncident ? (
        <XStack gap="2" flexWrap="wrap">
          <CardButton flex="xs:1" onPress={onSeriousIncident}>
            Segnala un fatto grave
          </CardButton>
        </XStack>
      ) : null}

      {/* Chi deve fare ancora cosa (collaudo A-17): prima restava "Accettata" senza spiegazione. */}
      {booking.status === "CONFIRMED" && booking.clientConfirmedCompletedAt ? (
        <YStack gap="1" backgroundColor={brand.gesso} borderRadius={radiusDoc} padding="4">
          <Text fontFamily="heading" fontWeight="800" fontSize={18} color={brand.grafite}>
            Hai confermato che il lavoro è terminato
          </Text>
          <Text fontSize={16} color={brand.grafite70}>
            Ora {proGone ? "il professionista" : booking.businessName} segna l&apos;importo finale: poi il lavoro risulta completato. Te lo diciamo noi.
          </Text>
        </YStack>
      ) : null}

      <XStack gap="4" flexWrap="wrap" alignItems="flex-start">
        <YStack flex={1} flexBasis={300} minWidth={0} gap="3">
          <AppointmentWhen booking={booking} moment={moment} />
          {address ? (
            <XStack alignItems="center" gap="2">
              <Icon name="map-pin" size={18} color={brand.grafite70} />
              <Text flex={1} fontSize={16} color={brand.grafite}>
                {address}
              </Text>
            </XStack>
          ) : null}
          {booking.meetingLink && booking.status !== "CANCELED" ? (
            <a href={booking.meetingLink} target="_blank" rel="noreferrer" style={{ textDecoration: "none", alignSelf: "flex-start" }}>
              <CardButton tone={stripAction ? "outline" : "primary"}>
                <XStack alignItems="center" gap="2">
                  <Icon name="video" size={16} color={stripAction ? brand.grafite : "white"} strokeWidth={1.5} />
                  <Text fontFamily="body" fontSize={16} color={stripAction ? brand.grafite : "white"} fontWeight="600">
                    Partecipa alla videochiamata
                  </Text>
                </XStack>
              </CardButton>
            </a>
          ) : null}
          {upcoming ? <AddToCalendar token={token} bookingId={booking.id} /> : null}
          {upcoming ? <WhatsAppReminderLink token={token} /> : null}
          {/* Babysitter e Dogsitter: incontro di conoscenza e contatti per le emergenze. */}
          <BookingCareInfo booking={booking} token={token} />
        </YStack>

        {booking.status !== "CANCELED" ? (
          <YStack flex={1} flexBasis={300} minWidth={0} gap="3" backgroundColor={brand.gesso} borderRadius={radiusDoc} padding="4">
            {/* Stessi pulsanti dei "Dettagli cliente" del professionista: icona sopra,
                scritta sotto, tutti uguali; il numero in piccolo sotto
                (docs/changelog/2026-11-18-dettagli-cliente-chiari.md). */}
            {phone || (booking.guidedRequestId && !proGone) ? (
              <YStack gap="2">
                <XStack gap={6}>
                  {phone ? <ContactTile href={`tel:${phone.replace(/\s+/g, "")}`} icon="phone" label="Chiama" /> : null}
                  {booking.guidedRequestId && !proGone ? (
                    <ContactTile
                      icon="message-circle"
                      label="Messaggi"
                      badge={<UnreadDot count={effectiveUnreadCount} />}
                      onPress={() => {
                        setShowTimeline(true);
                        dismissUnread();
                      }}
                    />
                  ) : null}
                </XStack>
                {phone ? (
                  <Text fontSize={13} color={brand.grafite70} style={{ userSelect: "text" }}>
                    {formatPhoneForDisplay(phone)}
                  </Text>
                ) : null}
              </YStack>
            ) : null}
            {priceText || booking.payment ? <YStack height={1} backgroundColor={brand.filetto} /> : null}
            {priceText && booking.status !== "COMPLETED" ? (
              <XStack justifyContent="space-between" alignItems="baseline" gap="2" flexWrap="wrap">
                <Text fontSize={16} color={brand.grafite70}>
                  {withdrawnWaiting ? "Il preventivo era" : "Prezzo"}
                </Text>
                <Text fontSize={18} fontWeight="800" color={brand.grafite}>
                  {priceText}
                </Text>
              </XStack>
            ) : null}
            {/* Pagamento del lavoro (docs/CHANGELOG.md §168). */}
            {booking.payment ? (
              <JobPaymentStatus
                payment={booking.payment}
                audience="client"
                issueOpen={issueOpen}
                priceRange={{ minEurCents: totals.totalMinEurCents, maxEurCents: totals.totalMaxEurCents }}
                onPay={async (part) => {
                  startExternalRedirectProgress(PAYMENT_PAGE_LABEL);
                  try {
                    const { url } = await apiClient.jobPaymentCheckout(token, booking.id, part);
                    if (url) window.location.href = url;
                    else stopProgress();
                  } catch (err) {
                    stopProgress();
                    throw err;
                  }
                }}
              />
            ) : null}
          </YStack>
        ) : null}
      </XStack>

      {/* Chi ha annullato chiede di riaprire, l'altro accetta (collaudo F-08). */}
      {booking.status === "CANCELED" && booking.canceledBy === "CLIENT" && booking.reopenRequestedBy === "CLIENT" ? (
        <Text fontSize={16} color={brand.grafite70}>
          Hai chiesto di riaprire il lavoro: aspetta la risposta di {booking.businessName}.
        </Text>
      ) : booking.status === "CANCELED" && booking.canceledBy === "CLIENT" ? (
        <XStack gap="2" alignItems="center" flexWrap="wrap">
          <CardButton onPress={() => setConfirmReopen(true)} disabled={isReopening}>
            {isReopening ? "Invio..." : "Chiedi di riaprire"}
          </CardButton>
        </XStack>
      ) : booking.status === "CANCELED" && booking.reopenRequestedBy === "PROFESSIONAL" ? (
        <YStack gap="2">
          <Text fontSize={16} color={brand.grafite}>
            {booking.businessName} chiede di riaprire il lavoro annullato. Se accetti torna valido.
          </Text>
          <XStack gap="2" alignItems="center" flexWrap="wrap">
            <CardButton onPress={() => handleAnswerReopen(true)} disabled={isReopening}>
              Accetta
            </CardButton>
            <CardButton tone="danger" onPress={() => handleAnswerReopen(false)} disabled={isReopening}>
              Rifiuta
            </CardButton>
          </XStack>
        </YStack>
      ) : booking.status === "CANCELED" ? (
        <Text fontSize={16} color={brand.grafite70}>
          Il professionista ha annullato questo lavoro, quindi non si può riaprire. Con &ldquo;Ripeti la richiesta&rdquo; puoi inviarla
          ad altri professionisti della zona.
        </Text>
      ) : null}
      {/* Che fine fa l'acconto pagato online dopo l'annullamento (collaudo F-02). */}
      {booking.status === "CANCELED" && booking.payment?.method === "ONLINE" && booking.payment.paidEurCents > 0 ? (
        <JobPaymentStatus payment={booking.payment} audience="client" />
      ) : null}
      {/* Conferma prima di riaprire (collaudo F-08). */}
      {confirmReopen ? (
        <CancelBookingModal
          title="Chiedere di riaprire?"
          description={`${booking.businessName} riceve la richiesta: se accetta, l'appuntamento torna valido.${
            booking.payment?.method === "ONLINE" && booking.payment.stage === "REFUNDED" ? " L'acconto che ti avevamo rimborsato va pagato di nuovo." : ""
          }`}
          confirmLabel="Chiedi di riaprire"
          confirmingLabel="Invio..."
          backLabel="Torna indietro"
          confirmVariant="primary"
          showNote={false}
          onClose={() => setConfirmReopen(false)}
          onCancel={async () => {
            setConfirmReopen(false);
            await handleReopenBooking();
          }}
        />
      ) : null}
      {reopenError ? (
        <Text color={brand.urgenza} fontSize={16}>
          {reopenError}
        </Text>
      ) : null}

      {booking.issue ? (
        <YStack gap="1" paddingTop="1" borderTopWidth={1} borderTopColor={brand.filetto}>
          {/* Grafite, non rosso: il rosso è solo per gli errori (docs/changelog/2026-12-10-tempi-segnalazioni-migliorie.md). */}
          <Text fontSize={13} fontWeight="600" color={brand.grafite}>
            Hai segnalato: {JOB_ISSUE_LABEL[booking.issue.type].toLowerCase()} · {JOB_ISSUE_STATUS_LABEL[booking.issue.status]}
          </Text>
          <ClientIssueStatus
            booking={booking}
            busy={issueBusy}
            error={issueError}
            onOpenChat={booking.guidedRequestId ? () => setShowTimeline(true) : null}
            onCloseChat={closeIssueChat}
            onAcceptRefund={() => void acceptIssueRefund()}
            onAnswerInfo={answerIssueInfo}
            uploadPhoto={(file) => apiClient.uploadReviewPhoto(token, file).then((r) => r.imageUrl)}
            onRedispatch={redispatch}
          />
        </YStack>
      ) : booking.status === "CONFIRMED" && booking.refundRequested ? (
        <YStack gap="1" paddingTop="1" borderTopWidth={1} borderTopColor={brand.filetto}>
          <Text fontSize={13} fontWeight="600" color={brand.grafite}>
            Hai segnalato la mancata presentazione
          </Text>
        </YStack>
      ) : null}

      {booking.status === "COMPLETED" && booking.finalAmountEurCents !== null ? (
        // A 16 px come il resto della scheda: a 13 era la tabella meno leggibile (docs/CHANGELOG.md §349).
        <YStack gap="1" paddingTop="1" borderTopWidth={1} borderTopColor={brand.filetto}>
          {/* "Lavoro interrotto" accanto all'importo: senza, sembrava un lavoro finito a metà prezzo
              (settima prova alla cieca, Luca sì il 22/12, docs/changelog/2026-12-22-chiusura-lavoro-chiara.md). */}
          <Text fontSize={16} fontWeight="600" color={brand.grafite} data-testid="final-amount-title">
            {interrupted ? "Importo finale · lavoro interrotto prima della fine" : "Importo finale"}
          </Text>
          {booking.finalItems.map((item) => (
            <XStack key={item.id} justifyContent="space-between" gap="2">
              <Text fontSize={16} color={brand.grafite70}>
                {item.name}
                {/* Voce che non era nel preventivo (Luca sì il 22/12, docs/changelog/2026-12-22-motivo-voce-aggiunta-importo.md). */}
                {item.added ? (
                  <Text fontSize={13} color={brand.ottoneScuro} fontWeight="600" data-testid="final-item-added">
                    {" "}· aggiunta a fine lavoro
                  </Text>
                ) : item.acceptedDuringJob ? (
                  <Text fontSize={13} color={brand.grafite70} data-testid="final-item-accepted">
                    {" "}· aggiunta durante il lavoro, l&apos;hai accettata tu
                  </Text>
                ) : null}
              </Text>
              <Text fontSize={16} color={brand.grafite}>
                {formatEurCents(item.priceEurCents)}
              </Text>
            </XStack>
          ))}
          <XStack justifyContent="space-between" gap="2">
            <Text fontSize={16} fontWeight="700" color={brand.grafite}>
              Totale
            </Text>
            <Text fontSize={16} fontWeight="700" color={brand.cianografiaScuro}>
              {formatEurCents(booking.finalAmountEurCents)}
            </Text>
          </XStack>
          {/* Il preventivo sotto il totale, solo per confronto: tra le voci sembrava una spesa
              in più (quinta prova alla cieca, Luca sì il 21/12, docs/changelog/2026-12-21-annulla-date-prezzo-motivo.md). */}
          {priceText && (totals.totalMinEurCents !== booking.finalAmountEurCents || totals.totalMaxEurCents !== booking.finalAmountEurCents) ? (
            <Text fontSize={13} color={brand.grafite70} data-testid="quote-price-compare">
              Per confronto, il preventivo era {priceText}.
            </Text>
          ) : null}
          {/* Lavoro interrotto: il motivo c'è già in alto, una volta sola (Luca sì il 22/12). */}
          {booking.completionChangeReason && !interrupted ? (
            <Text fontSize={13} color={brand.grafite70}>
              Perché è diverso dal preventivo: {booking.completionChangeReason}
            </Text>
          ) : null}
        </YStack>
      ) : null}

      {booking.status === "CANCELED" && booking.cancellationNote ? (
        <YStack gap="1" paddingTop="1" borderTopWidth={1} borderTopColor={brand.filetto}>
          <Text fontSize={13} fontWeight="600" color={brand.grafite}>
            Nota del professionista
          </Text>
          <Text fontSize={13} color={brand.grafite70}>
            {booking.cancellationNote}
          </Text>
        </YStack>
      ) : null}

      {booking.status === "CONFIRMED" || booking.status === "COMPLETED" ? (
        booking.hasReview ? (
          <YStack gap="2" alignItems="flex-start">
            {/* Grigio con la spunta: in verde sembrava un link (docs/CHANGELOG.md §349). */}
            <XStack alignItems="center" gap="1">
              <Icon name="check" size={14} color={brand.grafite70} strokeWidth={2} />
              <Text fontSize={13} color={brand.grafite70} fontWeight="600">
                Recensione inviata
              </Text>
            </XStack>
            {/* "Lavori fatti": l'ok alle foto del professionista si dà o si toglie anche dopo (docs/changelog/2026-11-08-lavori-fatti.md). */}
            {booking.myReview && booking.status === "COMPLETED" && booking.professionalCompletionPhotoUrls.length > 0 && !booking.professionalAccountDeleted && !careJob ? (
              <ShowcaseToggle token={token} reviewId={booking.myReview.id} initial={booking.myReview.showcase} professionalName={booking.businessName} />
            ) : null}
            {/* Una volta sola, dopo una segnalazione a lavoro chiuso senza accordo (decisione di Luca del 30/10/2026). */}
            {booking.canUpdateReview ? (
              <YStack gap="1" alignItems="flex-start">
                <Text fontSize={13} color={brand.grafite70}>
                  {booking.reviewCorrectionRequested
                    ? "Ti abbiamo chiesto di correggere la recensione: puoi cambiarla una volta."
                    : "Non vi siete accordati sul problema: puoi aggiornare la recensione una volta, perché anche gli altri clienti lo sappiano."}
                </Text>
                <CardButton tone="primary" onPress={() => setShowUpdateReviewModal(true)}>
                  Aggiorna la recensione
                </CardButton>
              </YStack>
            ) : null}
            {/* Recensione da 4-5 stelle: "Consiglialo a un amico" (docs/changelog/2026-11-09-passaparola.md). */}
            {booking.myReview && booking.myReview.rating >= 4 && !booking.professionalAccountDeleted ? (
              <RecommendProfessional professionalProfileId={booking.professionalProfileId} businessName={booking.businessName} />
            ) : null}
            {/* Il prossimo lavoro con lo stesso professionista passa dal sito (docs/CHANGELOG.md §348). */}
            {rebookHref && booking.status === "COMPLETED" && !booking.professionalAccountDeleted ? (
              <Link href={rebookHref} style={{ textDecoration: "none" }}>
                <CardButton tone="primary" arrow>
                  Prenota di nuovo
                </CardButton>
              </Link>
            ) : null}
          </YStack>
        ) : !booking.canReview && (booking.issue?.status === "OPEN" || booking.issue?.status === "CHAT") ? (
          <Text fontSize={13} color={brand.grafite70}>
            Potrai lasciare la recensione quando la segnalazione sarà chiusa.
          </Text>
        ) : null
      ) : null}

      {/* Non con il saldo ancora da pagare: "Ti servirà di nuovo?" sotto un conto aperto (o una segnalazione
          appena respinta) suonava fuori posto (Luca, 22/12/2026, docs/changelog/2026-12-22-scritte-pagamenti-decimo-giro.md). */}
      {rebookReminder && booking.status === "COMPLETED" && !booking.withdrawnAt && !booking.professionalAccountDeleted && !confirmJobCardRestDue(booking.payment) ? (
        <RebookReminderBox
          token={token}
          guidedRequestId={rebookReminder.guidedRequestId}
          remindAt={rebookReminder.remindAt}
          categorySlug={rebookReminder.categorySlug}
          businessName={booking.businessName}
          rebookHref={!booking.hasReview && rebookHref ? rebookHref : null}
          onChanged={onChanged}
        />
      ) : null}

      {/* Elimina sempre per ultimo (richiesta esplicita dell'utente). */}
      {booking.professionalAccountDeleted ? (
        <XStack gap="2" alignItems="center" flexWrap="wrap" paddingTop="1" borderTopWidth={1} borderTopColor={brand.filetto}>
          {confirmingDeleteBooking ? (
            <>
              <Text fontSize={13} color={brand.urgenza}>
                Eliminare questo lavoro dalla lista?
              </Text>
              <CardButton tone="dangerSolid" onPress={handleDeleteBooking} disabled={isDeletingBooking}>
                {isDeletingBooking ? "Eliminazione..." : "Conferma"}
              </CardButton>
              <CardButton onPress={() => setConfirmingDeleteBooking(false)}>Annulla</CardButton>
            </>
          ) : (
            <CardButton tone="danger" onPress={() => setConfirmingDeleteBooking(true)}>
              Elimina prenotazione
            </CardButton>
          )}
        </XStack>
      ) : null}
      {deleteError ? (
        <Text color={brand.urgenza} fontSize={16}>
          {deleteError}
        </Text>
      ) : null}


      {showClientCompleteModal ? (
        <ClientCompleteModal
          directPayment={booking.payment?.method === "DIRECT"}
          directLine={confirmJobDirectLine(booking.payment)}
          moneyLine={confirmJobMoneyLine(booking.payment)}
          cardRestDue={confirmJobCardRestDue(booking.payment)}
          interrupted={interrupted}
          onReportProblem={
            onReportProblem
              ? () => {
                  setShowClientCompleteModal(false);
                  onReportProblem();
                }
              : null
          }
          onOpenChat={
            booking.guidedRequestId
              ? () => {
                  setShowClientCompleteModal(false);
                  setShowTimeline(true);
                }
              : null
          }
          problemDeadlineDay={refundDeadlineDay(booking.issueDeadline)}
          onClose={() => setShowClientCompleteModal(false)}
          onConfirm={handleClientConfirmComplete}
        />
      ) : null}
      {showReviewModal ? (
        <ReviewModal
          title="Recensisci il professionista"
          subtitle="Com'è andato il lavoro? Raccontalo ora, finché è fresco."
          uploadPhoto={(file) => apiClient.uploadReviewPhoto(token, file).then((r) => r.imageUrl)}
          showcase={booking.professionalCompletionPhotoUrls.length > 0 && !careJob ? { photoUrls: booking.professionalCompletionPhotoUrls, professionalName: booking.businessName } : undefined}
          onSubmit={handleSubmitReview}
          onClose={closeReviewModal}
        />
      ) : null}

      {showUpdateReviewModal && booking.myReview ? (
        <ReviewModal
          title="Aggiorna la recensione"
          subtitle="Racconta cosa è successo dopo il lavoro. Puoi farlo una volta sola: sotto comparirà la data dell'aggiornamento."
          initial={{ rating: booking.myReview.rating, comment: booking.myReview.comment, mediaUrls: booking.myReview.photoUrls }}
          submitLabel="Aggiorna la recensione"
          uploadPhoto={(file) => apiClient.uploadReviewPhoto(token, file).then((r) => r.imageUrl)}
          onSubmit={handleUpdateReview}
          onClose={() => setShowUpdateReviewModal(false)}
        />
      ) : null}

      {showTimeline && booking.guidedRequestId ? (
        <TimelineModal token={token} guidedRequestId={booking.guidedRequestId} professionalProfileId={booking.professionalProfileId} viewerRole="CLIENT" otherPartyName={booking.businessName} otherPartyImageUrl={booking.professionalImageUrl} onClose={() => setShowTimeline(false)} />
      ) : null}
    </YStack>
  );
}

/**
 * Casella "Mostra le foto del lavoro nel profilo di …" sotto "Recensione
 * inviata": salva al tocco, torna com'era se il server non risponde.
 */
function ShowcaseToggle({ token, reviewId, initial, professionalName }: { token: string; reviewId: string; initial: boolean; professionalName: string }) {
  const [checked, setChecked] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  async function toggle() {
    if (isSaving) return;
    const next = !checked;
    setChecked(next);
    setError(null);
    setIsSaving(true);
    try {
      await apiClient.setReviewShowcase(token, reviewId, next);
    } catch (err) {
      setChecked(!next);
      setError(err instanceof Error ? err.message : "Non siamo riusciti a salvare, riprova.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <YStack className="review-showcase-toggle" gap="1">
      <ConsentCheckbox checked={checked} onToggle={toggle}>
        Mostra le foto del lavoro nel profilo di {professionalName}, senza il tuo nome.
      </ConsentCheckbox>
      {error ? (
        <Text color={brand.urgenza} fontSize={13}>
          {error}
        </Text>
      ) : null}
    </YStack>
  );
}

/** L'appuntamento deve ancora cominciare: calendario, cambio data e annullamento hanno senso solo prima (§346). */
function isUpcoming(moment: AppointmentMoment | null): boolean {
  return moment !== null && moment.kind !== "inProgress" && moment.kind !== "over";
}

/**
 * "Serve cambiare? Proponi un'altra data · Scrivi un messaggio · Annulla il lavoro" sotto la
 * trattativa chiusa (§346): solo prima dell'appuntamento, quando il
 * professionista c'è ancora. Dopo, per qualcosa che non va c'è "C'è un problema".
 */
export function ChangeLinks({ booking, onReschedule, onMessage, onCancel, onWithdraw }: { booking: ClientBooking; onReschedule: (() => void) | null; onMessage: (() => void) | null; onCancel: () => void; onWithdraw: () => void }) {
  const moment = useAppointmentMoment(booking);
  // Ora aggiornata ogni minuto: le frasi su annullare cambiano da sole (docs/changelog/2026-11-13-annullare-pagina-aperta.md).
  const now = useMinuteClock();
  // Ripensato con il lavoro "già finito" prima della data: aspetta solo la cifra, niente da cambiare.
  if ((booking.status !== "CONFIRMED" && booking.status !== "PENDING") || booking.withdrawnAt || booking.professionalAccountDeleted || !isUpcoming(moment)) return null;
  // Nei 14 giorni il pulsante è quello del ripensamento (docs/changelog/2026-12-23-ripensamento-14-giorni-recedi.md).
  const withdrawOpen = canWithdraw(booking, now);
  const recurringSkip = Boolean(booking.recurring && !booking.recurring.stoppedAt);
  return (
    <YStack gap="2" paddingHorizontal="1" paddingTop="1">
    {/* Pulsanti come nella scheda del professionista, non più link sottolineati
        (Luca, docs/changelog/2026-11-24-serve-cambiare-pulsanti.md). Annullare per ultimo e in rosso. */}
    <XStack alignItems="center" gap="2" flexWrap="wrap">
      <Text fontSize={16} color={brand.grafite70} marginRight="1">
        Serve cambiare?
      </Text>
      {/* "Non posso più" → un'altra data invece di perdere l'appuntamento (docs/changelog/2026-10-28-promemoria-whatsapp.md). */}
      {/* Con una proposta del professionista in attesa il pulsante sta già nel suo riquadro: niente doppione (giro delle novità del 17/12). */}
      {onReschedule && booking.status === "CONFIRMED" && booking.dateChange?.proposedBy !== "PROFESSIONAL" ? (
        <CardButton compact onPress={onReschedule}>
          Proponi un&apos;altra data
        </CardButton>
      ) : null}
      {onMessage ? (
        <CardButton compact onPress={onMessage}>
          Scrivi un messaggio
        </CardButton>
      ) : null}
      {!withdrawOpen || recurringSkip ? (
        <CardButton compact tone="danger" onPress={onCancel}>
          {/* Visita di un lavoro ricorrente: si salta solo questa (docs/changelog/2026-11-09-lavori-ricorrenti.md). */}
          {recurringSkip ? "Salta questa volta" : "Annulla il lavoro"}
        </CardButton>
      ) : null}
      {withdrawOpen ? (
        <CardButton compact tone="danger" onPress={onWithdraw}>
          {WITHDRAW_BUTTON}
        </CardButton>
      ) : null}
    </XStack>
      {withdrawOpen && booking.withdrawalUntil ? (
        <Text fontSize={14} color={brand.grafite70} data-testid="withdraw-note">
          {withdrawButtonNote(booking.withdrawalUntil, { started: false, start: booking.scheduledAt, paidOnline: Boolean(booking.payment?.method === "ONLINE" && booking.payment.paidEurCents > 0) })}
        </Text>
      ) : null}
      {/* Preavviso scelto dal professionista (docs/CHANGELOG.md §347); già dentro il
          preavviso si dice cosa succede, non "avvisa prima" (collaudo A-06). Frasi da una
          sola fonte (docs/changelog/2026-11-13-annullare-una-fonte.md). */}
      {/* Se il lavoro inizia nei 14 giorni la riga del ripensamento dice già tutto: mai due volte la stessa cosa. */}
      {booking.dateChange?.clientCancelsFree || (withdrawOpen && withdrawalCoversStart(booking.scheduledAt, booking.withdrawalUntil)) ? null : (
        // Spostamento chiesto dal professionista e senza risposta: annullare è gratis, lo dice
        // il riquadro della proposta (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md).
        <CancellationTermsLines
          terms={cancellationTerms({
            phase: cancellationPhase(booking.scheduledAt, booking.scheduledEndAt, booking.cancellationNoticeHours, now, booking.withdrawalUntil),
            start: booking.scheduledAt,
            hours: booking.cancellationNoticeHours,
            money: bookingCancellationMoney(booking.payment, booking.lateCancelKeepsDeposit, quotePriceTotals(booking.quoteItems)),
            withdrawalUntil: booking.withdrawalUntil,
            now,
            stage: "booked",
            audience: "client",
          })}
          noticeSize={13}
          testId="booking-cancel"
        />
      )}
    </YStack>
  );
}
