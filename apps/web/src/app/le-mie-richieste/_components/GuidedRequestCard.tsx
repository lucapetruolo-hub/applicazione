"use client";

import { AddressAutocompleteInput, CancelBookingModal, DeleteRequestModal, JobDocumentsModal, PhoneNumberInput, PhotoLightbox, PhotoPicker, QuoteCompareModal, ReportIssueModal, SeriousIncidentModal, TimelineModal, VideoTooLongChoice, WithdrawJobModal } from "./lazyParts";
import { HighlightMatch, matchesSearch, useSearchHighlight } from "@/lib/requestSearch";
import { NO_REQUEST_PHOTOS_NOTE, seriousIncidentReportable, QUOTE_COMPARE_MIN, comparableQuotes, ilGiorno, isCareCategory, requestPhotosAllowed, requestTimingNote, slotStillOffered, type ClientInvoiceRequestInput, type JobPaymentChoice, type RequestWithdrawReason, type SameTimeBookingCandidate, timeSlotLabel, keptDepositEurCents, WITHDRAW_BUTTON, canWithdraw } from "@professionisti/shared";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import type { ClientBooking, ClientGuidedRequest } from "@professionisti/api-client";
import {
  quotesPriceSpan,
  formatEur,
  formatEurCents,
  cancellationNoticeLabel,
  isLateCancellation,
  formatItalianUntil,
  formatServicePriceRange,
  isPlausiblePhoneNumber,
  quotePriceTotals,
  wallClockNow,
  formatAppointmentDate,
  type GuidedRequestStatusSummary,
} from "@professionisti/shared";
import { Autocomplete, Avatar, Badge, BadgeInfo, Icon, Surface, Text, XStack, YStack, brand } from "@professionisti/ui";
import { setChosenParams } from "@/lib/chosenParams";
import { apiClient } from "@/lib/apiClient";
import { useAuth } from "@/lib/AuthContext";
import { MediaTooLongError, checkMediaFile, durationText, uploadErrorMessage, uploadMediaFile } from "@/lib/mediaUpload";
import { useComuni } from "@/lib/comuniLazy";
import { RequestSlotChoice, flattenFullSlots, flattenPickableSlots, pickableSlotValue, type PickableAgendaSlot } from "@/components/RequestSlotChoice";
import { ProfessionalAvatar } from "@/components/ProfessionalAvatar";
import { ProfessionalReviewsSummary } from "@/components/ProfessionalReviewsLink";
import { moveItem, usePhotoReorder } from "@/lib/usePhotoReorder";
import { MediaPreview } from "@/components/MediaPreview";
import { UploadingDots } from "@/components/UploadingDots";
import { ADDRESS_NOT_CHOSEN_MESSAGE, useChosenAddress } from "@/lib/useChosenAddress";
import { cleanPostalCode, postalCodeCityProblem, usePostalCodeLookup } from "@/lib/usePostalCodeLookup";
import { CardActionsMenu, type CardAction } from "@/components/CardActionsMenu";
import { CardButton } from "@/components/CardButton";
import { ContactButton } from "@/components/ContactButton";
import { ArchivedRestoreBar, buildPersonalStateActions, RequestStateIndicators } from "@/components/RequestCardPersonalActions";
import { combineUnreadCounts } from "@/lib/notificationSections";
import { useInternalLinkClick } from "@/lib/useInternalLinkClick";
import { clientNextAction } from "@/lib/clientNextAction";
import { clientStageLabel, type RequestStage } from "@/lib/requestStage";
import { CanceledInfo } from "@/components/CanceledInfo";
import { canceledInfoForClient } from "@/lib/canceledInfo";
import { BookingSection, ChangeLinks } from "./BookingSection";
import { RecurringVisitsBox } from "@/components/RecurringVisitsBox";
import { QuoteDateChooser } from "./QuoteDateChooser";
import { BookedDateChangeAnswer } from "./BookedDateChangeAnswer";
import { QuoteCard, formatQuoteDateRange } from "./QuoteCard";
import { ClientInvoiceRequestPanel } from "@/components/ClientInvoiceRequestForm";
import { Disclosure } from "./Disclosure";
import { useOnlinePayments } from "@/lib/onlinePayments";
import { highlightDeepLinkTarget } from "@/lib/deepLinkHighlight";
import { clientNews } from "@/lib/requestNewsLabel";
import { announceRequestDeleted } from "./RequestDeletedNotice";
import { ClientMiniTimeline, ClientStagePill, MAX_REQUEST_PHOTOS, STAGE_STYLE, ServiceBadge, formatDateTime, requestJobAddress, textareaStyle } from "./clientRequestHelpers";

/** Acconto online che resta al professionista se il cliente annulla ora, dentro il preavviso (docs/CHANGELOG.md §348). */
/** Pagato online e non ancora rimborsato (collaudo F-02). */
/** Elenco vuoto stabile mentre i comuni arrivano. */
const NO_CITIES: string[] = [];

function paidOnline(booking: ClientBooking | null | undefined): number {
  if (booking?.payment?.method !== "ONLINE") return 0;
  return Math.max(0, booking.payment.paidEurCents - booking.payment.refundedEurCents);
}

function keptDeposit(booking: ClientBooking): number {
  if (!booking.lateCancelKeepsDeposit) return 0;
  // Al massimo il 30% del prezzo (docs/changelog/2026-12-23-ripensamento-14-giorni-soldi.md).
  return keptDepositEurCents(paidOnline(booking), quotePriceTotals(booking.quoteItems).totalMinEurCents);
}

export function GuidedRequestCard({
  request,
  booking,
  recurringVisits = [],
  sameTradeBookings,
  stage,
  token,
  onChanged,
  onAcceptQuote,
  isOpen,
  onToggle,
  isNew,
  newTypes,
  newQuoteIds,
  threadUnreadCounts,
  quoteUnreadCounts,
  bookingUnreadCounts,
  autoOpenChatProfessionalId,
  onChatAutoOpenHandled,
  autoStartEditing,
  onAutoEditHandled,
  autoOpenDocuments,
  autoOpenReschedule,
  onAutoRescheduleHandled,
  onAutoDocumentsHandled,
  onMarkedRead,
  statusSummary = null,
}: {
  request: ClientGuidedRequest;
  /**
   * Contattati/risposto/in attesa: arriva dalla pagina con una sola chiamata
   * per tutte le schede (docs/changelog/2026-12-09-le-mie-richieste-leggera.md).
   */
  statusSummary?: GuidedRequestStatusSummary | null;
  /** Prenotazione nata dal preventivo accettato di questa richiesta, se esiste. */
  booking: ClientBooking | null;
  /** Lavoro ricorrente: tutte le visite della serie (docs/changelog/2026-11-09-lavori-ricorrenti.md). */
  recurringVisits?: ClientBooking[];
  /** Appuntamenti confermati dello stesso mestiere in altre richieste: avviso sulla stessa ora (collaudo I-11). */
  sameTradeBookings?: SameTimeBookingCandidate[];
  stage: RequestStage;
  token: string;
  onChanged: () => void;
  onAcceptQuote: (quoteId: string, paymentMethod: JobPaymentChoice, invoiceRequest?: ClientInvoiceRequestInput) => Promise<void>;
  isOpen: boolean;
  onToggle: () => void;
  /** True se questa richiesta (o la sua prenotazione) ha un aggiornamento non letto. */
  isNew?: boolean;
  /** Tipi delle notifiche non lette di questa richiesta, dal più recente: l'etichetta dice cosa è successo. */
  newTypes?: string[];
  /** ID dei preventivi con un aggiornamento non letto — disambigua QUALE preventivo tra più ricevuti per questa richiesta. */
  newQuoteIds?: Set<string>;
  /** Conteggio aggiornamenti non letti per thread (chiave `guidedRequestId:professionalProfileId`) — pallino su "Contatta/Cronologia" nella sezione "Inviata a", prima che esista un preventivo. */
  threadUnreadCounts?: Map<string, number>;
  /** Conteggio aggiornamenti non letti per singolo preventivo. */
  quoteUnreadCounts?: Map<string, number>;
  /** Conteggio aggiornamenti non letti per la prenotazione. */
  bookingUnreadCounts?: Map<string, number>;
  /** Professionista del cui thread arriva un nuovo messaggio in chat — apre subito il TimelineModal giusto. */
  autoOpenChatProfessionalId?: string | null;
  /** Richiamata subito dopo aver gestito `autoOpenChatProfessionalId` — il genitore azzera il proprio stato "in sospeso" così un eventuale rimontaggio successivo non la riapre da sola. */
  onChatAutoOpenHandled?: () => void;
  /** "Modifica richiesta" dall'email di conferma (`?modifica=1`, docs/CHANGELOG.md §355): apre subito il modulo, se la richiesta si può ancora modificare. */
  autoStartEditing?: boolean;
  /** Richiamata dopo aver gestito `autoStartEditing`, così un rimontaggio non riapre il modulo. */
  onAutoEditHandled?: () => void;
  /** "Apri i documenti" dall'avviso della copia pronta (`?documenti=1`, docs/CHANGELOG.md §387): apre subito i documenti del lavoro. */
  autoOpenDocuments?: boolean;
  /** Richiamata dopo aver gestito `autoOpenDocuments`. */
  onAutoDocumentsHandled?: () => void;
  /** "Non posso più" dal promemoria (`?cambiaData=1`): apre subito "Proponi un'altra data". */
  autoOpenReschedule?: boolean;
  /** Richiamata dopo aver gestito `autoOpenReschedule`. */
  onAutoRescheduleHandled?: () => void;
  /** "Segna come letta" dal menu: spegne subito il "Nuovo" locale del genitore. */
  onMarkedRead: () => void;
}) {
  const isOnline = request.serviceMode === "ONLINE";
  const timingNote = requestTimingNote(request.timing, { open: ["da_quotare", "in_attesa", "modifica_richiesta"].includes(stage), preferredDate: request.preferredDate });
  const router = useRouter();

  // Professionista il cui thread è aperto nella cronologia (sezione "Inviata
  // a", prima che esista un preventivo).
  const [openTimelineProfessionalId, setOpenTimelineProfessionalId] = useState<string | null>(null);
  const [dismissedThreadCounts, setDismissedThreadCounts] = useState<Map<string, number>>(new Map());
  const news = isNew ? clientNews({ stage, types: newTypes ?? [], markedUnread: Boolean(request.myState.markedUnreadAt) }) : null;
  function effectiveThreadUnread(key: string): number | undefined {
    const count = threadUnreadCounts?.get(key);
    if (count === undefined) return undefined;
    return Math.max(0, count - (dismissedThreadCounts.get(key) ?? 0));
  }
  function openTimelineForProfessional(professionalId: string) {
    setOpenTimelineProfessionalId(professionalId);
    const key = `${request.id}:${professionalId}`;
    setDismissedThreadCounts((prev) => new Map(prev).set(key, threadUnreadCounts?.get(key) ?? 0));
  }
  const autoOpenedChatRef = useRef<string | null>(null);
  useEffect(() => {
    if (!autoOpenChatProfessionalId) return;
    if (autoOpenedChatRef.current === autoOpenChatProfessionalId) return;
    autoOpenedChatRef.current = autoOpenChatProfessionalId;
    const hasQuote = request.quotes.some((q) => q.professionalProfileId === autoOpenChatProfessionalId);
    // Link seguito una volta sola (ref sopra), poi avvisa la pagina: serve un effetto.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!hasQuote) openTimelineForProfessional(autoOpenChatProfessionalId);
    onChatAutoOpenHandled?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpenChatProfessionalId]);

  const [isEditing, setIsEditing] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  // Confronto dei preventivi fianco a fianco (docs/changelog/2026-11-08-confronto-preventivi.md).
  const [showCompare, setShowCompare] = useState(false);
  const onlineAvailable = useOnlinePayments();
  const [description, setDescription] = useState(request.description);
  const [city, setCity] = useState(request.city);
  const [address, setAddress] = useState(request.address ?? "");
  const [recipientName, setRecipientName] = useState(request.recipientName ?? "");
  const [recipientSurname, setRecipientSurname] = useState(request.recipientSurname ?? "");
  const [recipientPhone, setRecipientPhone] = useState(request.recipientPhone ?? "");
  const [houseNumber, setHouseNumber] = useState(request.houseNumber ?? "");
  const [addressExtra, setAddressExtra] = useState(request.addressExtra ?? "");
  const [postalCode, setPostalCode] = useState(request.postalCode ?? "");
  const [province, setProvince] = useState(request.province ?? "");
  // Stesse regole della richiesta di preventivo (docs/CHANGELOG.md §214):
  // indirizzo solo della città scelta e preso dall'elenco dei suggerimenti.
  const chosenAddress = useChosenAddress(true);
  // Indirizzo scelto senza CAP: lo si cerca da via e civico (docs/CHANGELOG.md §357).
  const [askPostalCode, setAskPostalCode] = useState(false);
  const postalCodeLookup = usePostalCodeLookup({
    enabled: request.serviceMode === "HOME" && (askPostalCode || chosenAddress.serviceDown),
    street: address,
    houseNumber,
    city,
    setPostalCode,
  });
  // Elenco dei comuni scaricato solo quando si apre "Modifica", non con la pagina
  // (collaudo N-01, docs/changelog/2026-11-09-le-mie-richieste-leggera.md).
  const comuni = useComuni(isEditing);
  const cityComune = comuni?.findComuneByName(city);
  function changeCity(next: string) {
    const changed = next.trim().toLowerCase() !== city.trim().toLowerCase();
    setCity(next);
    if (!changed) return;
    if (address.trim()) {
      setAddress("");
      setHouseNumber("");
      setPostalCode("");
    }
    chosenAddress.setChosen(false);
    const comune = comuni?.findComuneByName(next);
    if (comune) setProvince(comune.province);
  }
  const [photoUrls, setPhotoUrls] = useState<string[]>(request.photoUrls);
  // Ordine delle foto, come nel modulo di richiesta (richiesta di Luca del 18/11,
  // docs/changelog/2026-11-18-luci-ia-solo-con-ia.md).
  const {
    containerRef: photoReorderRef,
    itemProps: photoReorderItemProps,
    announcement: photoReorderAnnouncement,
  } = usePhotoReorder({
    count: photoUrls.length,
    move: (from, to) => setPhotoUrls((prev) => moveItem(prev, from, to)),
    label: (index) => `Foto ${index + 1}`,
  });
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [tooLongVideos, setTooLongVideos] = useState<{ id: number; file: File; duration: string }[]>([]);
  const tooLongIdRef = useRef(0);
  // Riga grigia (non un errore) quando si scelgono più file dei posti liberi.
  const [photoNotice, setPhotoNotice] = useState<string | null>(null);
  const openPickerRef = useRef<(() => void) | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Data e orario dall'agenda, cambiabili finché non c'è il preventivo
  // (docs/changelog/2026-12-01-cambiare-orario-richiesta.md, scelta di Luca):
  // stessa scheda con "Cambia" e stesso elenco a settimane della richiesta.
  // Solo per una richiesta a un professionista: in quella a tutti la data la
  // propone il professionista.
  const initialSlotValue = request.preferredDate && request.preferredTimeSlot ? `${request.preferredDate}|${request.preferredTimeSlot}` : "";
  const slotPassed = Boolean(request.preferredDate && request.preferredTimeSlot && !slotStillOffered(request.preferredDate, request.preferredTimeSlot.split("-")[1] ?? "00:00"));
  const editMode: "HOME" | "ONLINE" = request.serviceMode === "ONLINE" ? "ONLINE" : "HOME";
  const [slotValue, setSlotValue] = useState(initialSlotValue);
  const [slotListOpen, setSlotListOpen] = useState(false);
  const [slotListFromChange, setSlotListFromChange] = useState(false);
  const [agendaSlots, setAgendaSlots] = useState<{ free: PickableAgendaSlot[]; full: PickableAgendaSlot[] } | null>(null);
  useEffect(() => {
    if (!isEditing || !request.professionalProfileId) return;
    let cancelled = false;
    apiClient
      .getProfessionalAgenda(request.professionalProfileId)
      .then((agenda) => {
        if (!cancelled) setAgendaSlots({ free: flattenPickableSlots(agenda, editMode), full: flattenFullSlots(agenda, editMode) });
      })
      .catch(() => {
        if (!cancelled) setAgendaSlots({ free: [], full: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [isEditing, request.professionalProfileId, editMode]);
  // L'orario già scelto conta tra i posti presi: per questa richiesta resta sceglibile.
  const ownSlot: PickableAgendaSlot | null =
    request.preferredDate && request.preferredTimeSlot && !slotPassed
      ? { date: request.preferredDate, startTime: request.preferredTimeSlot.split("-")[0]!, endTime: request.preferredTimeSlot.split("-")[1]! }
      : null;
  const editFreeSlots = agendaSlots
    ? ownSlot && !agendaSlots.free.some((slot) => pickableSlotValue(slot) === pickableSlotValue(ownSlot))
      ? [...agendaSlots.free, ownSlot].sort((a, b) => pickableSlotValue(a).localeCompare(pickableSlotValue(b)))
      : agendaSlots.free
    : [];
  const editFullSlots = agendaSlots && ownSlot ? agendaSlots.full.filter((slot) => pickableSlotValue(slot) !== pickableSlotValue(ownSlot)) : (agendaSlots?.full ?? []);
  const slotDirty = slotValue !== initialSlotValue;

  // Uscita dalla modifica (docs/CHANGELOG.md §343): con modifiche non
  // salvate si chiede prima conferma; `href` è la pagina da aprire dopo,
  // null per tornare solo alla scheda.
  const isDirty =
    isEditing &&
    (description !== request.description ||
      city !== request.city ||
      address !== (request.address ?? "") ||
      recipientName !== (request.recipientName ?? "") ||
      recipientSurname !== (request.recipientSurname ?? "") ||
      recipientPhone !== (request.recipientPhone ?? "") ||
      houseNumber !== (request.houseNumber ?? "") ||
      addressExtra !== (request.addressExtra ?? "") ||
      postalCode !== (request.postalCode ?? "") ||
      province !== (request.province ?? "") ||
      photoUrls.join("\n") !== request.photoUrls.join("\n") ||
      slotDirty);
  const [pendingExit, setPendingExit] = useState<{ href: string | null } | null>(null);
  // Il tasto Indietro del browser (o del telefono) mentre si modifica
  // riporta alla scheda, non alla pagina prima: all'apertura del modulo si
  // aggiunge un passo nella cronologia (pushState nativo, che Next.js
  // affianca al proprio router) e lo si toglie uscendo dal modulo.
  const editHistoryPushedRef = useRef(false);
  function leaveEditing() {
    setIsEditing(false);
    if (editHistoryPushedRef.current) {
      editHistoryPushedRef.current = false;
      window.history.back();
    }
  }
  function requestExitEditing() {
    if (isSaving) return;
    if (isDirty) setPendingExit({ href: null });
    else leaveEditing();
  }
  function confirmExitEditing() {
    const href = pendingExit?.href ?? null;
    setPendingExit(null);
    if (href) {
      editHistoryPushedRef.current = false;
      setIsEditing(false);
      router.push(href);
    } else {
      leaveEditing();
    }
  }
  useEffect(() => {
    if (!isEditing) return;
    if (!editHistoryPushedRef.current) {
      window.history.pushState(null, "");
      editHistoryPushedRef.current = true;
    }
    function handlePopState() {
      if (!editHistoryPushedRef.current) return;
      editHistoryPushedRef.current = false;
      if (isDirty) {
        // Resta nel modulo finché non conferma di uscire senza salvare.
        window.history.pushState(null, "");
        editHistoryPushedRef.current = true;
        setPendingExit({ href: null });
      } else {
        setIsEditing(false);
      }
    }
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [isEditing, isDirty]);
  // Un link del menu mentre si modifica: "Le mie richieste" riporta alla
  // scheda invece di lasciare il modulo aperto; con modifiche non salvate
  // qualunque link chiede prima conferma.
  useInternalLinkClick((url, event) => {
    const samePage = url.pathname === window.location.pathname;
    if (isDirty) {
      event.preventDefault();
      setPendingExit({ href: samePage ? null : `${url.pathname}${url.search}${url.hash}` });
    } else if (samePage && url.search === window.location.search) {
      event.preventDefault();
      leaveEditing();
    } else {
      editHistoryPushedRef.current = false;
      setIsEditing(false);
    }
  }, isEditing);
  // Chiusura o ricarica della scheda del browser: avviso del browser stesso.
  useEffect(() => {
    if (!isDirty) return;
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);
  const [error, setError] = useState<string | null>(null);
  const [openPhotoIndex, setOpenPhotoIndex] = useState<number | null>(null);
  // "Annulla prenotazione" (una volta accettato un preventivo) apre un
  // modale a sé, CancelBookingModal — stato tenuto qui perché il pulsante
  // che lo apre vive nell'intestazione (unificata con quella della
  // richiesta), non dentro BookingSection.
  const [showCancelModal, setShowCancelModal] = useState(false);
  const { user } = useAuth();
  const [showWithdrawModal, setShowWithdrawModal] = useState(false);
  // "Segnala un problema" vive solo nel menu hamburger (richiesta esplicita
  // dell'utente, docs/CHANGELOG.md §329): modale e chat della prenotazione
  // stanno qui, così si aprono anche da una scheda chiusa.
  const [showReportModal, setShowReportModal] = useState(false);
  const [showSeriousModal, setShowSeriousModal] = useState(false);
  const [showDocuments, setShowDocuments] = useState(false);
  const [showBookingChat, setShowBookingChat] = useState(false);
  // Conferma breve dopo "Copia riepilogo" (nessun toast globale per azioni locali).
  const [notice, setNotice] = useState<string | null>(null);
  function flashNotice(message: string) {
    setNotice(message);
    setTimeout(() => setNotice(null), 3000);
  }


  // Una richiesta CLOSED ha già portato a una prenotazione (o è stata
  // annullata/è scaduta): non ha senso modificarla o eliminarla a quel
  // punto (stesso confine applicato lato API).
  const canDelete = request.status !== "CLOSED";
  const hasQuote = request.quotes.length > 0;
  // Preventivo diventato l'intervento: il suo Contatta/Cronologia passa nella sezione dell'intervento.
  const acceptedQuote = booking ? request.quotes.find((quote) => quote.status === "ACCEPTED" && quote.professionalProfileId === booking.professionalProfileId) : undefined;
  const canEditDetails = canDelete && !hasQuote;
  const priceSpan = useMemo(() => quotesPriceSpan(request.quotes.map((quote) => quote.items)), [request.quotes]);

  function startEditing(options: { openSlots?: boolean } = {}) {
    setSlotValue(initialSlotValue);
    // Orario passato o "Scegli un orario" dalla scheda: si apre già l'elenco.
    setSlotListOpen(Boolean(options.openSlots) || !initialSlotValue || slotPassed);
    setSlotListFromChange(false);
    setDescription(request.description);
    setCity(request.city);
    setAddress(request.address ?? "");
    setRecipientName(request.recipientName ?? "");
    setRecipientSurname(request.recipientSurname ?? "");
    setRecipientPhone(request.recipientPhone ?? "");
    setHouseNumber(request.houseNumber ?? "");
    setAddressExtra(request.addressExtra ?? "");
    setPostalCode(request.postalCode ?? "");
    setProvince(request.province ?? "");
    setPhotoUrls(request.photoUrls);
    chosenAddress.setChosen(true);
    setPhotoError(null);
    setError(null);
    setIsEditing(true);
  }

  // Link seguito una volta sola, poi avvisa la pagina: serve un effetto. Se
  // c'è già un preventivo resta la scheda aperta con "Non modificabile".
  useEffect(() => {
    if (!autoStartEditing) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (canEditDetails) startEditing();
    onAutoEditHandled?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStartEditing]);

  const [showReschedule, setShowReschedule] = useState(false);
  // "Sposta" su una sola visita di un lavoro ricorrente (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md).
  const [moveVisitId, setMoveVisitId] = useState<string | null>(null);
  const searchHighlight = useSearchHighlight();
  // "Non posso più" dal promemoria: si apre solo con l'appuntamento fissato.
  useEffect(() => {
    if (!autoOpenReschedule) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (booking?.status === "CONFIRMED") setShowReschedule(true);
    onAutoRescheduleHandled?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpenReschedule]);

  // Stesso principio per i documenti: si aprono solo se c'è già il lavoro.
  useEffect(() => {
    if (!autoOpenDocuments) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (booking) setShowDocuments(true);
    onAutoDocumentsHandled?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpenDocuments]);

  // Più foto o video scelti insieme, fino al massimo (richiesta di Luca del 18/11,
  // docs/changelog/2026-11-18-luci-ia-solo-con-ia.md): uno alla volta, nell'ordine scelto.
  async function handlePhotoChange(picked: File[]) {
    if (picked.length === 0) return;
    const kept = picked.slice(0, Math.max(0, MAX_REQUEST_PHOTOS - photoUrls.length));
    setPhotoNotice(
      picked.length > kept.length
        ? `Si possono aggiungere fino a ${MAX_REQUEST_PHOTOS} foto o video: ne abbiamo ${kept.length === 1 ? "aggiunto 1" : `aggiunti ${kept.length}`}.`
        : null,
    );

    setPhotoError(null);
    setIsUploadingPhoto(true);
    setUploadProgress(0);
    // Peso e durata controllati prima, video direttamente a Cloudinary con la
    // percentuale (docs/changelog/2026-11-18-video-che-carica-ancora.md). Un
    // file che non va (troppo lungo, rete) non ferma gli altri: si salta e lo
    // si dice sotto, uno per riga.
    const problems: string[] = [];
    for (const file of kept) {
      setUploadProgress(0);
      try {
        await checkMediaFile(file);
        const url = await uploadMediaFile(token, file, { onProgress: setUploadProgress });
        setPhotoUrls((prev) => [...prev, url].slice(0, MAX_REQUEST_PHOTOS));
      } catch (err) {
        // Video oltre il minuto: due scelte invece dell'errore
        // (docs/changelog/2026-11-20-video-lungo-anche-in-chat.md).
        if (err instanceof MediaTooLongError) {
          const duration = durationText(err.seconds);
          setTooLongVideos((prev) => [...prev, { id: ++tooLongIdRef.current, file, duration }]);
        } else problems.push(kept.length > 1 ? `${file.name}: ${uploadErrorMessage(err)}` : uploadErrorMessage(err));
      }
    }
    setPhotoError(problems.length > 0 ? problems.join("\n") : null);
    setIsUploadingPhoto(false);
  }

  /** "Tieni il primo minuto": si carica com'è, taglia Cloudinary. */
  async function keepFirstMinute(id: number) {
    const item = tooLongVideos.find((video) => video.id === id);
    if (!item || isUploadingPhoto) return;
    setTooLongVideos((prev) => prev.filter((video) => video.id !== id));
    setPhotoError(null);
    setIsUploadingPhoto(true);
    setUploadProgress(0);
    try {
      const url = await uploadMediaFile(token, item.file, { onProgress: setUploadProgress });
      setPhotoUrls((prev) => [...prev, url].slice(0, MAX_REQUEST_PHOTOS));
    } catch (err) {
      setPhotoError(uploadErrorMessage(err));
    }
    setIsUploadingPhoto(false);
  }


  function removePhoto(url: string) {
    setPhotoUrls((prev) => prev.filter((u) => u !== url));
  }

  async function handleSaveEdit() {
    setError(null);
    if (description.trim().length < 10) {
      setError("Descrivi il lavoro con almeno 10 caratteri.");
      return;
    }
    // Città obbligatoria a domicilio e in ogni richiesta generale (§210).
    if ((request.serviceMode !== "ONLINE" || !request.professionalProfileId) && !city.trim()) {
      setError("Indica la città.");
      return;
    }
    if (city.trim() && comuni && !cityComune) {
      setError("Scegli la città dall'elenco dei comuni.");
      return;
    }
    if (request.serviceMode === "HOME" && address.trim() && chosenAddress.missing) {
      setError(ADDRESS_NOT_CHOSEN_MESSAGE);
      return;
    }
    if (recipientPhone.trim() && !isPlausiblePhoneNumber(recipientPhone)) {
      setError("Controlla il numero di telefono: sembra incompleto o troppo lungo.");
      return;
    }
    // CAP scritto a mano: se è di un'altra città lo si dice prima di salvare (§357).
    if (request.serviceMode === "HOME" && postalCodeLookup.typed) {
      const problem = await postalCodeCityProblem(postalCode, city);
      if (problem) {
        setError(problem);
        return;
      }
    }
    setIsSaving(true);
    try {
      await apiClient.updateGuidedRequest(token, request.id, {
        description: description.trim(),
        city: city.trim() || undefined,
        address: address.trim() || undefined,
        recipientName: recipientName.trim() || undefined,
        recipientSurname: recipientSurname.trim() || undefined,
        recipientPhone: recipientPhone.trim() || undefined,
        houseNumber: houseNumber.trim() || undefined,
        addressExtra: addressExtra.trim() || undefined,
        postalCode: postalCode.trim() || undefined,
        province: province.trim() || undefined,
        photoUrls,
        // Solo se l'ha cambiata: un orario passato non si toglie da sé salvando altro.
        ...(slotDirty
          ? slotValue
            ? { preferredDate: slotValue.split("|")[0]!, preferredTimeSlot: slotValue.split("|")[1]! }
            : { preferredDate: null, preferredTimeSlot: null }
          : {}),
      });
      leaveEditing();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Errore imprevisto, riprova.");
    } finally {
      setIsSaving(false);
    }
  }

  // "Elimina richiesta" (docs/CHANGELOG.md §343), dal modulo di modifica e
  // dal menu: l'errore resta nel popup, che lo mostra da sé.
  async function handleDeleteRequest(reason: RequestWithdrawReason | undefined): Promise<void> {
    await apiClient.deleteGuidedRequest(token, request.id, reason);
    setShowDeleteModal(false);
    leaveEditing();
    announceRequestDeleted(request.id);
    onChanged();
  }

  // Riepilogo condivisibile — solo categoria, zona, descrizione e stato:
  // mai indirizzo, telefono o nome del destinatario (chi lo riceve non è
  // detto sia la persona giusta per vederli).
  async function handleShare() {
    const lines = [
      `Richiesta di preventivo: ${request.categoryLabel}${request.city ? ` a ${request.city}` : isOnline ? " (consulenza online)" : ""}`,
      request.description,
      `Stato: ${clientStageLabel(stage, booking)}`,
      `Inviata ${ilGiorno(formatDateTime(request.createdAt))}`,
    ];
    const text = lines.join("\n");
    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({ title: `Richiesta ${request.categoryLabel}`, text });
        return;
      }
      await navigator.clipboard.writeText(text);
      flashNotice("Riepilogo copiato negli appunti.");
    } catch (err) {
      // L'utente che chiude il pannello di condivisione non è un errore.
      if (err instanceof Error && err.name === "AbortError") return;
      setError("Impossibile condividere o copiare il riepilogo da questo browser.");
    }
  }

  async function handleReopenBooking() {
    if (!booking) return;
    setError(null);
    try {
      await apiClient.reopenBooking(token, booking.id);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Errore imprevisto, riprova.");
    }
  }

  // "Togli dai lavori cercati" / "Mostra in Lavori cercati" (docs/changelog/2026-11-18-bacheca-cliente.md).
  async function handleBoard(allowed: boolean) {
    setError(null);
    try {
      await apiClient.setGuidedRequestBoard(token, request.id, allowed);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Errore imprevisto, riprova.");
    }
  }

  // "Recedi dal contratto qui" (docs/changelog/2026-12-23-ripensamento-14-giorni-recedi.md).
  async function handleWithdrawBooking(): Promise<void> {
    if (!booking) return;
    await apiClient.withdrawMyBooking(token, booking.id);
    setShowWithdrawModal(false);
    onChanged();
  }

  async function handleCancelBooking(): Promise<void> {
    if (!booking) return;
    await apiClient.cancelMyBooking(token, booking.id);
    setShowCancelModal(false);
    onChanged();
  }

  if (isEditing) {
    return (
      <Surface gap="3">
        <YStack gap="2">
          {/* Uscita sempre in vista, anche su un modulo lungo dal telefono (§343). */}
          <XStack
            alignSelf="flex-start"
            alignItems="center"
            gap="1"
            minHeight={44}
            marginLeft={-6}
            paddingHorizontal={6}
            borderRadius="3"
            cursor="pointer"
            backgroundColor={`hover:${brand.filetto}`}
            onPress={requestExitEditing}
            role="button"
          >
            <Icon name="chevron-left" size={18} color={brand.grafite} />
            <Text fontSize={16} fontWeight="600" color={brand.grafite}>
              Torna alla richiesta
            </Text>
          </XStack>
          <Text fontFamily="heading" fontWeight="700" fontSize="5" color={brand.grafite}>
            Modifica · {request.categoryLabel}
          </Text>
          <textarea aria-label="Descrizione del lavoro" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} style={textareaStyle} />
          {request.professionalProfileId && agendaSlots && (editFreeSlots.length > 0 || initialSlotValue) ? (
            <YStack gap="2">
              <Text fontSize={13} color={brand.grafite70}>
                Data e orario dell&apos;appuntamento (facoltativo)
              </Text>
              {slotPassed && slotValue === initialSlotValue ? (
                <Text fontSize={16} fontWeight="600" color={brand.ottoneScuro} role="status">
                  {editFreeSlots.length > 0
                    ? "L'orario che avevi scelto è passato: scegline un altro qui sotto."
                    : "L'orario che avevi scelto è passato e ora non ci sono altri orari liberi: scegli \"Nessuna preferenza\", ti proporrà una data con il preventivo."}
                </Text>
              ) : null}
              <RequestSlotChoice
                slots={editFreeSlots}
                fullSlots={editFullSlots}
                value={slotValue}
                onChange={setSlotValue}
                serviceMode={editMode}
                open={slotListOpen}
                onOpen={() => {
                  setSlotListOpen(true);
                  setSlotListFromChange(true);
                }}
                animateIn={slotListFromChange}
                cardNote={slotDirty ? "scelto adesso" : "scelto dall'agenda"}
                marked={ownSlot ? { key: pickableSlotValue(ownSlot), text: "scelto prima" } : undefined}
              />
              {slotDirty ? (
                <Text fontSize={13} color={brand.grafite70}>
                  Il professionista vedrà il cambio nella richiesta.
                </Text>
              ) : null}
            </YStack>
          ) : null}
          {/* Stesso ordine e stesse etichette visibili del modulo della richiesta: prima chi trovi
              sul posto, poi dove (giro delle novità del 17/12/2026: senza etichette, Città, Via,
              Nome, Telefono e Civico in fila non si capiva cosa andava dove). */}
          <XStack gap="2" flexWrap="wrap">
            <YStack flex={1} minWidth={160} gap="1">
              <Text fontSize={13} fontWeight="700" color={brand.grafite70}>
                Nome
              </Text>
              <input aria-label="Nome" value={recipientName} onChange={(e) => setRecipientName(e.target.value)} placeholder="Nome" style={textareaStyle} />
            </YStack>
            <YStack flex={1} minWidth={160} gap="1">
              <Text fontSize={13} fontWeight="700" color={brand.grafite70}>
                Cognome
              </Text>
              <input aria-label="Cognome" value={recipientSurname} onChange={(e) => setRecipientSurname(e.target.value)} placeholder="Cognome" style={textareaStyle} />
            </YStack>
          </XStack>
          <YStack gap="1">
            <Text fontSize={13} fontWeight="700" color={brand.grafite70}>
              Telefono
            </Text>
            <PhoneNumberInput value={recipientPhone} onChange={setRecipientPhone} style={textareaStyle} />
          </YStack>
          <YStack gap="1">
            <Text fontSize={13} fontWeight="700" color={brand.grafite70}>
              Indirizzo
            </Text>
          <AddressAutocompleteInput
            value={address}
            onChange={(next) => {
              setAddress(next);
              chosenAddress.setChosen(false);
            }}
            onSelect={(selected) => {
              // Suggerimenti di Google: compila anche gli altri campi (docs/CHANGELOG.md §141, §214),
              // città compresa: via e città si scrivono insieme (§264).
              const comune = selected.locality ? comuni?.findComuneByName(selected.locality) : undefined;
              if (comune || selected.locality) setCity(comune?.name ?? selected.locality ?? "");
              setAddress(selected.street ?? selected.address);
              setHouseNumber(selected.houseNumber ?? "");
              // Senza CAP non resta quello del vecchio indirizzo: si cerca da via e civico.
              setPostalCode(selected.postalCode ?? "");
              setAskPostalCode(!selected.postalCode);
              postalCodeLookup.reset();
              if (selected.province) setProvince(selected.province);
              chosenAddress.setChosen(true);
            }}
            biasTowards={cityComune ? { latitude: cityComune.lat, longitude: cityComune.lon } : null}
            onServiceUnavailable={chosenAddress.markServiceDown}
            ariaLabel="Indirizzo"
            placeholder="Indirizzo, es. Via Roma 5, Bari"
            style={textareaStyle}
          />
          {chosenAddress.missing && address.trim() ? (
            <Text fontSize={13} color={brand.grafite70}>
              Scegli l&apos;indirizzo dall&apos;elenco che compare mentre scrivi.
            </Text>
          ) : null}
          </YStack>
          <XStack gap="2" flexWrap="wrap">
            <YStack flex={1} minWidth={120} gap="1">
              <Text fontSize={13} fontWeight="700" color={brand.grafite70}>
                Numero civico
              </Text>
              <input aria-label="Numero civico" value={houseNumber} onChange={(e) => setHouseNumber(e.target.value)} placeholder="Numero civico" style={textareaStyle} />
            </YStack>
            <YStack flex={1} minWidth={160} gap="1">
              <Text fontSize={13} fontWeight="700" color={brand.grafite70}>
                {request.serviceMode === "ONLINE" ? "Città (facoltativa)" : "Città"}
              </Text>
          {/* Bianca con il bordo degli altri campi: grigia sembrava già scelta
              (docs/changelog/2026-11-19-campi-obbligatori-profilo.md). */}
          <YStack className="guided-city guided-city-inline guided-city-round" borderWidth={1} borderColor={brand.bordoCampo} borderRadius={10} backgroundColor="#ffffff">
            <Autocomplete items={comuni?.allItalianCityNames() ?? NO_CITIES} getKey={(item) => item} getLabel={(item) => item} onSelect={changeCity} value={city} onChangeText={changeCity} aria-label="Città" placeholder="Città" minChars={3} />
          </YStack>
          {request.serviceMode === "ONLINE" ? (
            <Text fontSize={13} color={brand.grafite70}>
              {/* Stessa frase della richiesta nuova (docs/changelog/2026-12-20-spiegazioni-nella-i-gruppo-2.md). */}
              Per una consulenza online la città non è obbligatoria.
            </Text>
          ) : null}
            </YStack>
          </XStack>
          <XStack gap="2" flexWrap="wrap">
            <YStack flex={1} minWidth={120} gap="1">
              <Text fontSize={13} fontWeight="700" color={brand.grafite70}>
                CAP
              </Text>
              <input
                aria-label="CAP"
                inputMode="numeric"
                autoComplete="postal-code"
                value={postalCode}
                onChange={(e) => {
                  setPostalCode(cleanPostalCode(e.target.value));
                  postalCodeLookup.onTyped();
                }}
                placeholder="CAP"
                style={textareaStyle}
              />
            </YStack>
            <YStack flex={1} minWidth={120} gap="1">
              <Text fontSize={13} fontWeight="700" color={brand.grafite70}>
                Provincia
              </Text>
              <input aria-label="Provincia" value={province} onChange={(e) => setProvince(e.target.value)} placeholder="Provincia" style={textareaStyle} />
            </YStack>
          </XStack>
          {postalCodeLookup.found ? (
            <Text fontSize={13} color={brand.grafite70} role="status">
              CAP trovato in automatico: se non è giusto, cambialo.
            </Text>
          ) : null}
          <YStack gap="1">
            <Text fontSize={13} fontWeight="700" color={brand.grafite70}>
              Scala, piano, interno (facoltativo)
            </Text>
            <input aria-label="Scala, piano, interno" value={addressExtra} onChange={(e) => setAddressExtra(e.target.value)} placeholder="Scala, piano, interno (facoltativo)" style={textareaStyle} />
          </YStack>

          {/* Babysitter: niente foto nella richiesta, anche modificandola (docs/changelog/2026-12-17-mestieri-di-cura-bacheca-foto.md). */}
          {requestPhotosAllowed([request.categorySlug]) ? (
          <YStack gap="1">
            <Text fontSize={13} color={brand.grafite70}>
              Foto o video (opzionale, fino a {MAX_REQUEST_PHOTOS}; i video al massimo 1 minuto)
            </Text>
            <div ref={photoReorderRef} className="portfolio-thumbs">
              {photoUrls.map((url, index) => (
                <div
                  key={url}
                  className={photoUrls.length > 1 ? "portfolio-thumb portfolio-thumb-small reorder-item" : "portfolio-thumb portfolio-thumb-small"}
                  {...(photoUrls.length > 1 ? photoReorderItemProps(index) : {})}
                >
                  <MediaPreview url={url} />
                  <YStack
                    position="absolute"
                    top={2}
                    right={2}
                    width={18}
                    height={18}
                    borderRadius={9}
                    backgroundColor="rgba(20,24,30,0.7)"
                    alignItems="center"
                    justifyContent="center"
                    cursor="pointer"
                    onPress={() => removePhoto(url)}
                    role="button"
                    aria-label="Rimuovi foto"
                  >
                    <X size={11} strokeWidth={2} color="white" />
                  </YStack>
                </div>
              ))}
              {photoUrls.length < MAX_REQUEST_PHOTOS ? (
                <PhotoPicker
                  accept="image/*,video/*"
                  allowVideo
                  videoHint="Massimo 1 minuto"
                  disabled={isUploadingPhoto}
                  maxPhotos={MAX_REQUEST_PHOTOS - photoUrls.length}
                  onFile={(file) => void handlePhotoChange([file])}
                  onFiles={(files) => void handlePhotoChange(files)}
                  openRef={openPickerRef}
                  trigger={(open) => (
                    <YStack
                      width={72}
                      height={72}
                      borderRadius="3"
                      borderWidth={1}
                      borderColor={brand.filetto}
                      borderStyle="dashed"
                      alignItems="center"
                      justifyContent="center"
                      cursor="pointer"
                      opacity={isUploadingPhoto ? 0.6 : 1}
                      onPress={open}
                      role="button"
                      aria-label="Aggiungi foto"
                    >
                      {isUploadingPhoto ? (
                        uploadProgress > 0 ? (
                          <Text fontSize={14} fontWeight="700" color={brand.grafite70} aria-label={`Caricamento: ${Math.round(uploadProgress * 100)}%`}>
                            {Math.round(uploadProgress * 100)}%
                          </Text>
                        ) : (
                          <UploadingDots dotSize={6} />
                        )
                      ) : (
                        <Text fontSize="6" color={brand.grafite70}>
                          +
                        </Text>
                      )}
                    </YStack>
                  )}
                />
              ) : null}
            </div>
            {photoUrls.length > 1 ? (
              <Text fontSize={13} color={brand.grafite70}>
                Per cambiare l&apos;ordine, tieni premuta una foto e spostala.
              </Text>
            ) : null}
            <span className="sr-only" aria-live="polite">
              {photoReorderAnnouncement}
            </span>
            {photoNotice ? (
              <Text fontSize={13} color={brand.grafite70} role="status">
                {photoNotice}
              </Text>
            ) : null}
            {tooLongVideos.map((video) => (
              <VideoTooLongChoice
                key={video.id}
                duration={video.duration}
                onKeep={() => void keepFirstMinute(video.id)}
                onRetake={() => {
                  setTooLongVideos((prev) => prev.filter((item) => item.id !== video.id));
                  openPickerRef.current?.();
                }}
              />
            ))}
            {photoError
              ? photoError.split("\n").map((line) => (
                  <Text key={line} color={brand.urgenza} fontSize={13}>
                    {line}
                  </Text>
                ))
              : null}
          </YStack>
          ) : (
            <Text fontSize={13} color={brand.grafite70}>
              {NO_REQUEST_PHOTOS_NOTE}
            </Text>
          )}

          {error ? (
            <Text color={brand.urgenza} fontSize={16}>
              {error}
            </Text>
          ) : null}
          <XStack gap="2">
            <CardButton waitingLabel={isSaving ? "Salvataggio…" : undefined} tone="primary" onPress={handleSaveEdit} disabled={isSaving || isUploadingPhoto} opacity={isUploadingPhoto && !isSaving ? 0.6 : 1}>
              Salva modifiche
            </CardButton>
            <CardButton onPress={requestExitEditing} disabled={isSaving}>
              Annulla
            </CardButton>
          </XStack>
          {/* Staccato dai pulsanti del salvataggio per non premerlo per sbaglio (§343). */}
          <YStack borderTopWidth={1} borderTopColor={brand.filetto} paddingTop="3" marginTop="2" alignItems="flex-start">
            <CardButton tone="danger" onPress={() => setShowDeleteModal(true)} disabled={isSaving}>
              Elimina richiesta
            </CardButton>
          </YStack>
        </YStack>
        {showDeleteModal ? <DeleteRequestModal stillOpen={canDelete} onClose={() => setShowDeleteModal(false)} onConfirm={handleDeleteRequest} /> : null}
        {pendingExit ? (
          <CancelBookingModal
            title="Uscire senza salvare?"
            description="Le modifiche alla richiesta andranno perse."
            confirmLabel="Esci senza salvare"
            backLabel="Continua a modificare"
            showNote={false}
            onClose={() => setPendingExit(null)}
            onCancel={async () => confirmExitEditing()}
          />
        ) : null}
      </Surface>
    );
  }

  // "Ripeti la richiesta" ripropone i professionisti a cui era andata (il
  // diretto o i 2-5 scelti), ognuno con la X nel modulo per toglierlo;
  // senza nessuno torna una richiesta generale
  // (docs/changelog/2026-11-10-ripeti-richiesta-scelti.md). Nome e foto dalla
  // scheda, il modulo poi li ricarica e toglie chi non è più sul sito.
  const repeatParams = new URLSearchParams({
    // In attesa di un mestiere si rimanda in attesa dello stesso mestiere (docs/changelog/2026-11-17-richieste-in-attesa.md).
    ...(request.waitingTrade
      ? { attesa: request.waitingTrade.name, ...(request.waitingTrade.key ? { attesaChiave: request.waitingTrade.key } : {}) }
      : { categoria: request.categorySlug }),
    ...(request.city ? { citta: request.city } : {}),
    descrizione: request.description,
    ...(request.address ? { via: request.address } : {}),
    ...(request.houseNumber ? { civico: request.houseNumber } : {}),
    ...(request.addressExtra ? { interno: request.addressExtra } : {}),
    ...(request.postalCode ? { cap: request.postalCode } : {}),
    ...(request.province ? { provincia: request.province } : {}),
    ...(request.recipientName ? { nome: request.recipientName } : {}),
    ...(request.recipientSurname ? { cognome: request.recipientSurname } : {}),
    ...(request.recipientPhone ? { telefono: request.recipientPhone } : {}),
    ...(request.serviceMode ? { modalita: request.serviceMode } : {}),
  });
  const repeatTargetIds = request.professionalProfileId ? [request.professionalProfileId] : (request.chosenProfileIds ?? []);
  setChosenParams(
    repeatParams,
    repeatTargetIds.map((id) => {
      const lead = request.sentTo.find((pro) => pro.id === id);
      return { id, businessName: lead?.businessName ?? "", imageUrl: lead?.imageUrl ?? null };
    }),
  );
  const repeatHref = `/preventivo?${repeatParams.toString()}`;
  // "Prenota di nuovo" dopo la recensione (docs/CHANGELOG.md §348): stesso
  // professionista, indirizzo e contatti già scritti, il lavoro nuovo da descrivere.
  const rebookParams = new URLSearchParams(repeatHref.slice("/preventivo?".length));
  rebookParams.delete("descrizione");
  if (booking) {
    setChosenParams(rebookParams, [{ id: booking.professionalProfileId, businessName: booking.businessName, imageUrl: booking.professionalImageUrl ?? null }]);
  }
  const rebookHref = `/preventivo?${rebookParams.toString()}`;

  // Azioni del menu hamburger, filtrate per stato: solo quelle che il
  // backend accetta davvero in quel momento (stessi confini già usati dai
  // bottoni inline della scheda espansa).
  const menuActions: CardAction[] = [];
  if (canEditDetails) menuActions.push({ icon: "pencil", text: "Modifica richiesta", onPress: () => startEditing() });
  menuActions.push({ icon: "send", text: "Ripeti la richiesta", onPress: () => router.push(repeatHref) });
  menuActions.push({ icon: "share-2", text: "Condividi riepilogo", onPress: handleShare });
  // Documenti: i preventivi in PDF appena ne arriva uno (05/11/2026), poi
  // quelli del lavoro: pagamenti e copia della ricevuta (docs/CHANGELOG.md §386).
  if (booking || hasQuote) menuActions.push({ icon: "file-text", text: "Documenti", onPress: () => setShowDocuments(true) });
  menuActions.push(
    ...buildPersonalStateActions({
      token,
      guidedRequestId: request.id,
      myState: request.myState,
      isNew: Boolean(isNew),
      onMarkedRead,
      onChanged,
      onError: setError,
    }),
  );
  // Quali segnalazioni si possono inviare lo decide il server (docs/CHANGELOG.md §164).
  if (booking && booking.issueTypesAllowed.length > 0) {
    menuActions.push({
      icon: "flag",
      text: "Segnala un problema",
      hint: booking.issueLate ? "Senza rimborso, in chat con il professionista" : undefined,
      tone: "danger",
      onPress: () => setShowReportModal(true),
    });
  }
  // "Segnala un fatto grave" (docs/changelog/2026-12-17-segnala-un-fatto-grave.md): per tutti i mestieri.
  const seriousIncidentOpen = booking !== null && booking !== undefined && seriousIncidentReportable(booking, new Date());
  if (seriousIncidentOpen) {
    menuActions.push({ icon: "shield", text: "Segnala un fatto grave", hint: "Una persona ferita, un furto, violenza o minacce", tone: "danger", onPress: () => setShowSeriousModal(true) });
  }
  // Cominciato l'appuntamento non si annulla più (§346): per un problema c'è "Segnala un problema".
  // Nei 14 giorni al suo posto c'è "Recedi dal contratto qui", anche a lavoro iniziato
  // (docs/changelog/2026-12-23-ripensamento-14-giorni-recedi.md).
  const withdrawOpen = Boolean(booking && !booking.professionalAccountDeleted && canWithdraw(booking));
  if (booking && withdrawOpen) {
    menuActions.push({ icon: "x", text: WITHDRAW_BUTTON, hint: "Ci ripensi entro 14 giorni", tone: "danger", onPress: () => setShowWithdrawModal(true) });
  } else if (booking && (booking.status === "PENDING" || booking.status === "CONFIRMED") && new Date(booking.scheduledAt) > wallClockNow()) {
    menuActions.push({ icon: "x", text: "Annulla il lavoro", tone: "danger", onPress: () => setShowCancelModal(true) });
  } else if (booking?.status === "CANCELED") {
    // Un intervento annullato dal professionista non si riapre dal lato cliente.
    if (booking.canceledBy === "CLIENT" && !booking.reopenRequestedBy) {
      menuActions.push({ icon: "rotate-ccw", text: "Chiedi di riaprire", onPress: handleReopenBooking });
    }
  } else if (!booking) {
    // "Lavori cercati": richieste generali non urgenti ancora aperte, e quelle a un
    // professionista scelto con "Poi in Lavori cercati" (docs/changelog/2026-11-19-inoltrate-in-lavori-cercati.md).
    const generalRequest = !request.professionalProfileId && (request.chosenProfileIds ?? []).length === 0 && !request.isUrgent;
    if ((generalRequest || request.boardAfterForward) && request.status !== "CLOSED") {
      menuActions.push(
        request.boardOptOut
          ? { icon: "eye", text: "Mostra in Lavori cercati", hint: "Senza nome, foto e indirizzo", onPress: () => void handleBoard(true) }
          : {
              icon: "eye-off",
              text: "Togli dai lavori cercati",
              hint: request.onBoard ? "Ora la vedono anche i professionisti non iscritti" : "Non la mostriamo ai professionisti non iscritti",
              onPress: () => void handleBoard(false),
            },
      );
    }
    // Una sola voce finché la richiesta non è diventata un lavoro (§343, al
    // posto di "Annulla richiesta" ed "Elimina definitivamente" del §130).
    menuActions.push({ icon: "trash-2", text: "Elimina richiesta", hint: "La ritiri anche per i professionisti", tone: "danger", onPress: () => setShowDeleteModal(true) });
  }

  const nextAction = clientNextAction(stage, request, booking);

  // Biglietto dell'appuntamento e, sotto, la trattativa chiusa (docs/CHANGELOG.md §346).
  const jobChosen = Boolean(booking && booking.status !== "CANCELED");
  const otherQuotes = request.quotes.filter((quote) => quote.id !== acceptedQuote?.id);
  const comparable = booking ? [] : comparableQuotes(request.quotes);
  const sentToWithoutQuote = request.sentTo.filter((professional) => !request.quotes.some((quote) => quote.professionalProfileId === professional.id));
  // Nome e indirizzo della richiesta per precompilare la fattura (docs/CHANGELOG.md §378).
  const invoiceDefaults = {
    name: [request.recipientName, request.recipientSurname].filter(Boolean).join(" "),
    street: request.address ?? "",
    houseNumber: request.houseNumber ?? "",
    postalCode: request.postalCode ?? "",
    city: request.city ?? "",
    province: request.province ?? "",
  };
  const quoteCard = (quote: ClientGuidedRequest["quotes"][number]) => (
    <QuoteCard
      key={quote.id}
      quote={quote}
      token={token}
      onChanged={onChanged}
      onAcceptQuote={onAcceptQuote}
      guidedRequestId={request.id}
      serviceMode={request.serviceMode}
      isNew={newQuoteIds?.has(quote.id)}
      unreadCount={combineUnreadCounts(quoteUnreadCounts?.get(quote.id), threadUnreadCounts?.get(`${request.id}:${quote.professionalProfileId}`))}
      autoOpenTimeline={autoOpenChatProfessionalId === quote.professionalProfileId}
      requestOpen={request.status !== "CLOSED"}
      contactInBooking={quote.status === "ACCEPTED" && booking?.professionalProfileId === quote.professionalProfileId}
      notChosen={jobChosen && quote.id !== acceptedQuote?.id}
      onDeleteRequest={!booking ? () => setShowDeleteModal(true) : undefined}
      categorySlug={request.categorySlug}
      preferredTimeSlot={request.preferredTimeSlot}
      meetingMode={request.meetingMode ?? null}
      invoiceDefaults={invoiceDefaults}
      sameTradeBookings={sameTradeBookings}
    />
  );
  const acceptedTotals = acceptedQuote ? quotePriceTotals(acceptedQuote.items) : null;
  // La proposta di data in sospeso può stare su una sola visita di un lavoro
  // ricorrente; "Sposta" sceglie la visita da spostare
  // (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md).
  const dateChangeBooking = booking ? ([booking, ...recurringVisits].find((visit) => visit.dateChange) ?? booking) : null;
  const movingBooking = (moveVisitId ? recurringVisits.find((visit) => visit.id === moveVisitId) : null) ?? dateChangeBooking;
  const bookingView = booking && dateChangeBooking && movingBooking ? (
    <YStack gap="3">
      <BookingSection
        booking={booking}
        token={token}
        onChanged={onChanged}
        address={requestJobAddress(request)}
        onReportProblem={booking.issueTypesAllowed.length > 0 ? () => setShowReportModal(true) : null}
        rebookHref={rebookHref}
        rebookReminder={{ guidedRequestId: request.id, remindAt: request.myState.rebookRemindAt ?? null, categorySlug: request.categorySlug }}
        careJob={isCareCategory(request.categorySlug)}
        onWithdraw={withdrawOpen ? () => setShowWithdrawModal(true) : null}
        onSeriousIncident={seriousIncidentOpen ? () => setShowSeriousModal(true) : null}
        autoOpenChat={autoOpenChatProfessionalId === booking.professionalProfileId}
        unreadCount={combineUnreadCounts(
          bookingUnreadCounts?.get(booking.id),
          threadUnreadCounts?.get(`${request.id}:${booking.professionalProfileId}`),
          // Il pulsante del preventivo accettato è qui: anche i suoi non letti.
          acceptedQuote ? quoteUnreadCounts?.get(acceptedQuote.id) : undefined,
        )}
      />
      {/* Fattura chiesta al professionista dopo l'accettazione, o i dati già mandati (docs/CHANGELOG.md §378). */}
      {acceptedQuote && booking.status !== "CANCELED" && !booking.professionalAccountDeleted ? (
        <ClientInvoiceRequestPanel
          token={token}
          quoteId={acceptedQuote.id}
          professionalName={acceptedQuote.businessName}
          initial={acceptedQuote.invoiceRequest ?? null}
          defaults={invoiceDefaults}
          onSaved={onChanged}
          receipt={acceptedQuote.professionalKind === "PRIVATE"}
        />
      ) : null}
      <YStack height={1} backgroundColor={brand.filetto} marginVertical="1" />
      {acceptedQuote && acceptedTotals ? (
        <Disclosure
          title="Preventivo accettato"
          summary={[acceptedQuote.items.map((item) => item.name).join(", "), formatServicePriceRange(acceptedTotals.totalMinEurCents, acceptedTotals.totalMaxEurCents)].filter(Boolean).join(" · ")}
        >
          {quoteCard(acceptedQuote)}
        </Disclosure>
      ) : null}
      {request.photoUrls.length > 0 ? (
        <Disclosure title="Foto della richiesta" summary={String(request.photoUrls.length)}>
          <XStack gap="2" flexWrap="wrap" paddingHorizontal="1">
            {request.photoUrls.map((url, index) => (
              <MediaPreview key={url} url={url} onClick={() => setOpenPhotoIndex(index)} style={{ width: 72, height: 72, borderRadius: 10, border: `1px solid ${brand.filetto}`, cursor: "pointer" }} />
            ))}
          </XStack>
        </Disclosure>
      ) : null}
      {otherQuotes.length > 0 ? (
        // Annullato l'appuntamento, gli altri preventivi tornano accettabili e restano aperti.
        <Disclosure
          muted={jobChosen}
          defaultOpen={!jobChosen}
          title={jobChosen ? (otherQuotes.length === 1 ? "1 altro preventivo non scelto" : `${otherQuotes.length} altri preventivi non scelti`) : "Altri preventivi ricevuti"}
        >
          {otherQuotes.map(quoteCard)}
        </Disclosure>
      ) : null}
      {/* Lavoro ricorrente: prossime visite, "Salta questa volta" e "Interrompi". */}
      {booking.recurring ? (
        <RecurringVisitsBox
          side="CLIENT"
          visits={recurringVisits}
          token={token}
          onChanged={onChanged}
          onMove={
            acceptedQuote
              ? (visitId) => {
                  setMoveVisitId(visitId);
                  setShowReschedule(true);
                }
              : undefined
          }
        />
      ) : null}
      <ChangeLinks
        booking={booking}
        // Un'altra data si propone sul preventivo: solo per la prima visita di un lavoro ricorrente.
        onReschedule={acceptedQuote && !showReschedule && (booking.recurring?.number ?? 1) === 1 ? () => setShowReschedule(true) : null}
        onMessage={booking.guidedRequestId ? () => setShowBookingChat(true) : null}
        onCancel={() => setShowCancelModal(true)}
        onWithdraw={() => setShowWithdrawModal(true)}
      />
      {/* Altra data per l'appuntamento: la stessa "Proponi un'altra data" del preventivo (docs/changelog/2026-10-28-promemoria-whatsapp.md). */}
      {acceptedQuote && dateChangeBooking.dateChange?.proposedBy === "CLIENT" && !showReschedule ? (
        <Text fontSize={13} color={brand.ottone} fontWeight="600" paddingHorizontal="1">
          In attesa di conferma del professionista per il {formatQuoteDateRange(dateChangeBooking.dateChange.start, dateChangeBooking.dateChange.end)}. Fino ad allora l&apos;appuntamento resta com&apos;è.
        </Text>
      ) : null}
      {/* Con "Modifica" il professionista propone un'altra data: stessi pulsanti di una proposta. */}
      {acceptedQuote && dateChangeBooking.dateChange?.proposedBy === "PROFESSIONAL" && !showReschedule ? (
        <BookedDateChangeAnswer token={token} quoteId={acceptedQuote.id} booking={dateChangeBooking} dateChange={dateChangeBooking.dateChange} onPropose={() => setShowReschedule(true)} onChanged={onChanged} onMessage={booking.guidedRequestId ? () => setShowBookingChat(true) : null} />
      ) : null}
      {acceptedQuote && showReschedule ? (
        <QuoteDateChooser
          token={token}
          quote={acceptedQuote}
          serviceMode={request.serviceMode}
          from={
            movingBooking.dateChange
              ? { start: movingBooking.dateChange.start, end: movingBooking.dateChange.end }
              : { start: movingBooking.scheduledAt, end: movingBooking.scheduledEndAt }
          }
          booking={movingBooking}
          onSent={() => {
            setShowReschedule(false);
            setMoveVisitId(null);
            onChanged();
          }}
          onCancel={() => {
            setShowReschedule(false);
            setMoveVisitId(null);
          }}
        />
      ) : null}
    </YStack>
  ) : null;


  // Ogni scheda si legge per lavoro (docs/CHANGELOG.md §349): prima la
  // descrizione in una riga, poi "Categoria · Città · con Nome". Prima il
  // titolo era la categoria o, dopo l'accettazione, il professionista: due
  // schede diverse nella stessa lista.
  const professionalName = booking ? (booking.professionalAccountDeleted ? "Account eliminato" : booking.businessName) : null;
  const metaLine = [request.categoryLabel, request.city || (isOnline ? "Online" : null), professionalName ? `con ${professionalName}` : null]
    .filter(Boolean)
    .join(" · ");

  const canceledInfo = stage === "annullata" && booking?.status === "CANCELED" ? canceledInfoForClient(booking) : null;

  return (
    <Surface borderLeftWidth={4} borderLeftColor={STAGE_STYLE[stage].border} gap="0" padding={0} overflow="hidden">
      {/* Tutta l'intestazione si apre con un clic; per tastiera e lettore di
          schermo il comando è "Vedi dettagli" qui sotto: un pulsante che
          contiene altri pulsanti (il menu delle azioni) non si legge e non
          si usa (docs/changelog/2026-10-30-tastiera.md, collaudo L-01). */}
      <YStack padding="4" gap="2" cursor="pointer" onPress={onToggle}>
        <XStack justifyContent="space-between" alignItems="flex-start" gap="2" flexWrap="wrap">
          <XStack gap="2" flexWrap="wrap" flexShrink={1} minWidth={0}>
            {request.isUrgent ? <Badge variant="urgente">Urgente</Badge> : null}
            {/* Chi ha annullato, quando e perché, come nella scheda del professionista
                (docs/changelog/2026-11-24-chi-ha-annullato-e-quando.md). */}
            <CanceledInfo info={canceledInfo}>
              <ClientStagePill stage={stage} moreInfo={canceledInfo !== null} label={clientStageLabel(stage, booking)} interrupted={Boolean(booking?.interruptedAt || booking?.withdrawnAt)} />
            </CanceledInfo>
            <ServiceBadge online={isOnline} />
            {/* Quando serve, scelto alla richiesta (§344), solo finché si aspetta una risposta
                (docs/changelog/2026-12-17-pagine-che-si-capiscono.md). */}
            {timingNote ? (
              <Text fontSize={13} fontWeight="600" color={brand.grafite70} alignSelf="center">
                {timingNote}
              </Text>
            ) : null}
          </XStack>
          <YStack alignItems="flex-end" gap="1">
            <Text fontSize={16} color={brand.grafite70}>
              Inviata {formatDateTime(request.createdAt)}
            </Text>
            {/* "65 €" da solo non diceva cos'era (prova alla cieca,
                docs/changelog/2026-12-17-prova-alla-cieca.md). */}
            {stage === "completata" && booking?.finalAmountEurCents != null ? (
              <Text fontFamily="body" fontSize={16} color={brand.grafite70}>
                Totale del lavoro{" "}
                <Text fontFamily="body" fontWeight="800" fontSize={18} color={brand.grafite}>
                  {formatEur(booking.finalAmountEurCents)}
                </Text>
              </Text>
            ) : null}
            {/* Mai "Nuovo" (sembrava una richiesta nuova): dice cosa è successo
                (docs/changelog/2026-11-30-etichetta-cosa-e-successo.md), e a scheda
                aperta solo "Da leggere" sul preventivo arrivato (collaudo dell'8/11, E6-15). */}
            {news && !(isOpen && newQuoteIds && newQuoteIds.size > 0) ? <Badge variant={news.needsAction ? "dafare" : "nuovo"}>{news.text}</Badge> : null}
          </YStack>
        </XStack>

        {/* Menu hamburger sulla riga del titolo, non su quella dei badge
            (richiesta esplicita dell'utente: con Urgente + stadio + modalità
            la riga dei badge va a capo e il pulsante finiva in conflitto con
            loro). */}
        <XStack alignItems="flex-start" justifyContent="space-between" gap="2">
          {/* Foto del professionista accanto al lavoro quando la richiesta è
              diventata un lavoro (richiesta esplicita dell'utente), iniziali
              se manca. */}
          <XStack flex={1} minWidth={0} alignItems="center" gap="3">
            {booking && !booking.professionalAccountDeleted ? <Avatar name={booking.businessName} imageUrl={booking.professionalImageUrl} size={40} /> : null}
            <YStack flex={1} minWidth={0} gap={2}>
              {/* Con una ricerca che trova la parola nel titolo, il titolo si
                  legge intero e la parola è evidenziata
                  (docs/changelog/2026-11-11-ricerca-fuori-dai-filtri.md). */}
              <Text fontFamily="heading" fontWeight="800" fontSize={20} lineHeight="26px" color={brand.grafite} numberOfLines={isOpen || (searchHighlight && matchesSearch(request.description, searchHighlight)) ? undefined : 1}>
                <HighlightMatch text={request.description} />
              </Text>
              <Text fontSize={16} color={brand.grafite70} numberOfLines={2}>
                <HighlightMatch text={metaLine} />
              </Text>
            </YStack>
          </XStack>
          <CardActionsMenu aria-label="Azioni sulla richiesta" actions={menuActions} />
        </XStack>
        <RequestStateIndicators myState={request.myState} />
        {notice ? (
          <Text color={brand.verificato} fontSize={16} fontWeight="600">
            {notice}
          </Text>
        ) : null}
        {!isOpen && error ? (
          <Text color={brand.urgenza} fontSize={16}>
            {error}
          </Text>
        ) : null}
        {request.sentWith && request.sentWith.length > 0 ? (
          // Richieste nate dallo stesso invio con più categorie (docs/CHANGELOG.md §259).
          <XStack alignItems="center" gap="1">
            <Icon name="send" size={14} color={brand.grafite70} />
            <Text fontSize={16} color={brand.grafite70}>
              Inviata insieme a {new Intl.ListFormat("it-IT", { type: "conjunction" }).format(request.sentWith.map((other) => other.categoryLabel))}
            </Text>
          </XStack>
        ) : null}
        {canceledInfo && booking?.canceledBy ? (
          <Text fontSize={16} fontWeight="700" color={brand.grafite70}>
            {canceledInfo.who}
            {canceledInfo.when ? <Text fontWeight="400">{` · ${canceledInfo.when.charAt(0).toLowerCase()}${canceledInfo.when.slice(1)}`}</Text> : null}
          </Text>
        ) : null}

        {/* Orario passato anche a scheda chiusa (scelta di Luca,
            docs/changelog/2026-12-01-cambiare-orario-richiesta.md): "Cambia"
            apre subito "Modifica" con l'elenco degli orari. */}
        {!isOpen && slotPassed && canEditDetails && !booking ? (
          <XStack alignItems="center" gap="2" flexWrap="wrap" role="status">
            <Text fontSize={16} fontWeight="600" color={brand.ottoneScuro} flex={1} minWidth={200}>
              L&apos;orario scelto è passato: scegline un altro.
            </Text>
            <button
              type="button"
              className="cat-choice-change"
              onClick={(e) => {
                e.stopPropagation();
                startEditing({ openSlots: true });
              }}
            >
              Cambia
            </button>
          </XStack>
        ) : null}
        {/* Scritta al posto della sola freccia (docs/CHANGELOG.md §349): una
            freccia da sola è il controllo che si trova meno. */}
        <XStack
          alignSelf="flex-end"
          alignItems="center"
          gap="1"
          paddingHorizontal="1"
          // 44 px di altezza, da toccare col dito (E7-11 del controllo dell'8/11).
          minHeight={44}
          borderRadius={8}
          onPress={(e: { stopPropagation: () => void }) => {
                    e.stopPropagation();
                    onToggle();
                  }}
          role="button"
          aria-expanded={isOpen}
        >
          <Text fontSize={16} fontWeight="700" color={brand.cianografiaScuro}>
            {isOpen ? "Chiudi dettagli" : "Vedi dettagli"}
          </Text>
          <Icon name={isOpen ? "chevron-up" : "chevron-down"} size={18} color={brand.cianografiaScuro} />
        </XStack>
      </YStack>

      {/* "Cosa devi fare ora" (docs/CHANGELOG.md §147): un solo pulsante,
          fuori dall'intestazione cliccabile, che apre la scheda dove si
          compie l'azione. Nascosto a scheda aperta: l'azione è lì sotto. */}
      {nextAction && !isOpen ? (
        <XStack paddingHorizontal="4" paddingBottom="4" marginTop="-2">
          <CardButton tone="primary" onPress={onToggle}>
            {nextAction}
          </CardButton>
        </XStack>
      ) : null}
      <ArchivedRestoreBar token={token} guidedRequestId={request.id} myState={request.myState} onChanged={onChanged} />

      {isOpen ? (
        <YStack paddingHorizontal="4" paddingBottom="4" gap="4" borderTopWidth={1} borderTopColor={brand.filetto}>
          {/* Con un lavoro la scheda parte dal biglietto dell'appuntamento (§346):
              andamento, riepiloghi e trattativa stanno sotto o spariscono. */}
          {booking ? bookingView : null}

          {stage !== "scaduta" && stage !== "chiusa" && !booking ? (
            <YStack gap="2" paddingTop="3">
              <Text fontSize={13} fontWeight="800" color={brand.grafite70} textTransform="uppercase">
                Andamento
              </Text>
              <ClientMiniTimeline stage={stage} />
            </YStack>
          ) : null}

          {statusSummary && !booking ? (
            <YStack gap="1" backgroundColor={brand.gesso} borderRadius="3" padding="3">
              {statusSummary.statusMessage ? (
                <Text fontSize={13} color={brand.grafite70}>
                  {statusSummary.statusMessage}
                </Text>
              ) : (
                <Text fontSize={13} color={brand.grafite70}>
                  {/* Richiesta generale: senza il numero dei professionisti contattati (docs/CHANGELOG.md §211). */}
                  {!request.professionalProfileId
                    ? statusSummary.responded === 0
                      ? "Nessun preventivo ricevuto ancora."
                      : `${statusSummary.responded} preventiv${statusSummary.responded === 1 ? "o" : "i"} ricevut${statusSummary.responded === 1 ? "o" : "i"}.`
                    : statusSummary.responded === 0
                    ? `Nessun preventivo ricevuto ancora, su ${statusSummary.totalContacted} professionist${statusSummary.totalContacted === 1 ? "a" : "i"} contattat${statusSummary.totalContacted === 1 ? "o" : "i"}.`
                    : `${statusSummary.responded} preventiv${statusSummary.responded === 1 ? "o" : "i"} ricevut${statusSummary.responded === 1 ? "o" : "i"} su ${statusSummary.totalContacted} professionist${statusSummary.totalContacted === 1 ? "a" : "i"} contattat${statusSummary.totalContacted === 1 ? "o" : "i"}.`}
                </Text>
              )}
            </YStack>
          ) : null}

          {request.openUntil ? (
            <XStack alignItems="center" gap="2">
              <Icon name="clock" size={14} color={brand.grafite70} strokeWidth={1.5} />
              <Text fontSize={16} color={brand.grafite70}>
                La richiesta resta aperta ai preventivi fino {formatItalianUntil(request.openUntil, { withTime: false })}.
              </Text>
            </XStack>
          ) : null}

          {/* In bacheca: il cliente sa che la vedono anche i professionisti non iscritti ("sì" di Luca del 18/11,
              docs/changelog/2026-11-18-bacheca-cliente.md). Si toglie dal menu della scheda. */}
          {request.onBoard && !booking ? (
            <XStack alignItems="center" gap="2">
              <Icon name="eye" size={14} color={brand.grafite70} strokeWidth={1.5} />
              <Text fontSize={16} color={brand.grafite70}>
                La vedono anche i professionisti non ancora iscritti, senza nome, foto e indirizzo.
              </Text>
            </XStack>
          ) : null}

          {!request.professionalProfileId && priceSpan !== null && !booking ? (
            <XStack alignItems="center" gap="2" backgroundColor={brand.cianografiaVelo} borderRadius="3" padding="3">
              <Icon name="coins" size={16} color={brand.cianografiaScuro} strokeWidth={1.5} />
              <Text fontSize={16} fontWeight="700" color={brand.cianografiaScuro}>
                {priceSpan.count} preventivi:{" "}
                {priceSpan.minEurCents === priceSpan.maxEurCents
                  ? formatEur(priceSpan.minEurCents)
                  : `da ${formatEur(priceSpan.minEurCents)} a ${formatEur(priceSpan.maxEurCents)}`}
              </Text>
            </XStack>
          ) : null}

          {/* Giorno e orario scelti in agenda, finché non c'è l'appuntamento: prima comparivano
              solo nel preventivo (prova da utente nuovo, docs/changelog/2026-11-05-prova-utente-nuovo.md). */}
          {request.preferredDate && request.preferredTimeSlot && !booking ? (
            <XStack alignItems="center" gap="1">
              <Icon name="calendar" size={14} color={brand.grafite70} strokeWidth={1.5} />
              <Text fontSize={16} color={brand.grafite70}>
                Orario chiesto: {formatAppointmentDate(`${request.preferredDate}T00:00:00.000Z`, { weekday: "long", day: "numeric", month: "long" })} ·{" "}
                {timeSlotLabel(request.preferredTimeSlot)}
              </Text>
            </XStack>
          ) : null}
          {/* Orario passato senza preventivo: si cambia da qui, con l'elenco già aperto
              (docs/changelog/2026-12-01-cambiare-orario-richiesta.md, scelta di Luca). */}
          {slotPassed && canEditDetails && !booking ? (
            <XStack alignItems="center" gap="2" flexWrap="wrap" role="status">
              <Text fontSize={16} fontWeight="600" color={brand.ottoneScuro} flex={1} minWidth={200}>
                L&apos;orario scelto è passato: scegline un altro.
              </Text>
              <button type="button" className="cat-choice-change" onClick={() => startEditing({ openSlots: true })}>
                Cambia
              </button>
            </XStack>
          ) : null}

          {request.address && !booking ? (
            <XStack alignItems="center" gap="1">
              <Icon name="map-pin" size={14} color={brand.grafite70} strokeWidth={1.5} />
              <Text fontSize={16} color={brand.grafite70}>
                {request.address}
                {/* Con il numero civico, che è in un campo a parte. */}
                {request.houseNumber && !request.address.includes(request.houseNumber) ? ` ${request.houseNumber}` : ""}
                {request.city ? `, ${request.city}` : ""}
              </Text>
            </XStack>
          ) : null}

          {request.photoUrls.length > 0 && !booking ? (
            <XStack gap="2" flexWrap="wrap">
              {request.photoUrls.map((url, index) => (
                <MediaPreview key={url} url={url} onClick={() => setOpenPhotoIndex(index)} style={{ width: 72, height: 72, borderRadius: 10, border: `1px solid ${brand.filetto}`, cursor: "pointer" }} />
              ))}
            </XStack>
          ) : null}

          {/* "Ripeti la richiesta" e "Modifica" sulla stessa riga, con bordo
              come gli altri pulsanti della scheda (docs/CHANGELOG.md §195:
              prima il primo era solo testo e il secondo più piccolo). */}
          {/* "Elimina richiesta" in vista finché è aperta (collaudo B-07;
              stesso nome del menu, §343):
              prima era solo in fondo a "Modifica" o nel menu ≡; "Ripeti la
              richiesta" solo quando è chiusa. */}
          {booking ? null : (
            <XStack gap="2" flexWrap="wrap" alignItems="center">
              {canDelete && canEditDetails ? <CardButton onPress={() => startEditing()}>Modifica</CardButton> : null}
              {canDelete ? (
                <CardButton tone="danger" onPress={() => setShowDeleteModal(true)}>
                  Elimina richiesta
                </CardButton>
              ) : (
                <Link href={repeatHref} style={{ textDecoration: "none" }}>
                  <CardButton>Ripeti la richiesta</CardButton>
                </Link>
              )}
            </XStack>
          )}
          {canDelete && !canEditDetails ? (
            <Text fontSize={13} color={brand.grafite70}>
              Non modificabile: hai già ricevuto un preventivo.
            </Text>
          ) : null}
          {error ? (
            <Text color={brand.urgenza} fontSize={16}>
              {error}
            </Text>
          ) : null}

          {/* Elenco dei destinatari solo per una richiesta diretta: una generale arriva a tutti i professionisti della zona (§211). */}
          {/* Chi ha già mandato il preventivo sta solo in "Preventivi ricevuti": prima lo stesso
              professionista compariva due volte (docs/changelog/2026-11-18-accettare-il-preventivo.md). */}
          {request.professionalProfileId && sentToWithoutQuote.length > 0 && !booking ? (
            <YStack gap="2" borderTopWidth={1} borderTopColor={brand.filetto} paddingTop="3">
              <Text fontFamily="body" fontSize={13} fontWeight="700" color={brand.grafite70}>
                Inviata a
              </Text>
              {sentToWithoutQuote.map((professional) => (
                <XStack key={professional.id} gap="3" alignItems="center" backgroundColor={brand.gesso} borderRadius="3" padding="3" opacity={professional.declined ? 0.7 : 1}>
                  <Link href={`/professionista/${professional.id}`} style={{ textDecoration: "none", color: "inherit", flex: 1, minWidth: 0 }}>
                    <XStack gap="3" alignItems="center">
                      <ProfessionalAvatar imageUrl={professional.imageUrl} categorySlug={professional.categorySlug} size={44} />
                      <YStack gap="1" flex={1} minWidth={0}>
                        <XStack gap="2" alignItems="center" flexWrap="wrap">
                          <Text fontWeight="600" color={brand.grafite}>
                            {professional.businessName}
                          </Text>
                          {professional.verified ? (
                            <BadgeInfo info="verified">
                              <Badge variant="verificato">Verificato</Badge>
                            </BadgeInfo>
                          ) : null}
                          {professional.declined ? (
                            <Text fontFamily="body" fontSize={10} fontWeight="700" color={brand.grafite70}>
                              Ha rifiutato
                            </Text>
                          ) : null}
                        </XStack>
                        <Text color={brand.grafite70} fontSize={16}>
                          {professional.categoryLabel} · {professional.city}
                        </Text>
                        <ProfessionalReviewsSummary reviews={professional.reviews} />
                        {professional.declined && professional.declineNote ? (
                          <Text color={brand.grafite70} fontSize={13}>
                            {professional.declineNote}
                          </Text>
                        ) : null}
                      </YStack>
                    </XStack>
                  </Link>
                  {/* "Messaggi" leggero come nei preventivi (§338): da telefono l'icona tonda lascia spazio a nome e stelle (§342). */}
                  <ContactButton
                    light
                    unreadCount={effectiveThreadUnread(`${request.id}:${professional.id}`)}
                    onPress={() => openTimelineForProfessional(professional.id)}
                  />
                </XStack>
              ))}
            </YStack>
          ) : null}

          {openTimelineProfessionalId ? (
            <TimelineModal
              token={token}
              guidedRequestId={request.id}
              professionalProfileId={openTimelineProfessionalId}
              viewerRole="CLIENT"
              otherPartyName={request.sentTo.find((p) => p.id === openTimelineProfessionalId)?.businessName ?? null}
              otherPartyImageUrl={request.sentTo.find((p) => p.id === openTimelineProfessionalId)?.imageUrl ?? null}
              onClose={() => setOpenTimelineProfessionalId(null)}
            />
          ) : null}

          {booking ? null : request.quotes.length > 0 ? (
            <YStack gap="2" borderTopWidth={1} borderTopColor={brand.filetto} paddingTop="3">
              <Text fontFamily="body" fontSize={13} fontWeight="700" color={brand.grafite70}>
                Preventivi ricevuti
              </Text>
              {comparable.length >= QUOTE_COMPARE_MIN ? (
                <button type="button" className="quote-compare-open" onClick={() => setShowCompare(true)}>
                  <Icon name="sliders-horizontal" size={18} color={brand.verificato} />
                  Confronta i {comparable.length} preventivi
                </button>
              ) : null}
              {request.quotes.map((quote) => (
                <div key={quote.id} id={`preventivo-${quote.id}`} className="quote-anchor" tabIndex={-1}>
                  {quoteCard(quote)}
                </div>
              ))}
            </YStack>
          ) : statusSummary ? null : (
            // Con il riepilogo qui sopra la frase c'era due volte (docs/CHANGELOG.md §349).
            <Text color={brand.grafite70} fontSize={16}>
              Nessun preventivo ricevuto ancora.
            </Text>
          )}

          {showCompare ? (
            <QuoteCompareModal
              quotes={comparable}
              sentTo={request.sentTo}
              onlineAvailable={onlineAvailable}
              onClose={() => setShowCompare(false)}
              onPick={(quoteId) => {
                setShowCompare(false);
                // Dopo la chiusura: il preventivo scelto in vista, evidenziato, e il focus lì.
                window.requestAnimationFrame(() => {
                  const target = document.getElementById(`preventivo-${quoteId}`);
                  if (!target) return;
                  target.scrollIntoView({ behavior: "smooth", block: "start" });
                  target.focus({ preventScroll: true });
                  highlightDeepLinkTarget(`preventivo-${quoteId}`);
                });
              }}
            />
          ) : null}

          {openPhotoIndex !== null ? <PhotoLightbox photos={request.photoUrls} initialIndex={openPhotoIndex} onClose={() => setOpenPhotoIndex(null)} /> : null}


          <XStack justifyContent="center" paddingTop="2" cursor="pointer" onPress={onToggle} role="button" aria-label="Richiudi la scheda">
            <Icon name="chevron-up" size={18} color={brand.grafite70} />
          </XStack>
        </YStack>
      ) : null}

      {/* Fuori dal blocco espanso: "Segnala un problema" e "Annulla
          prenotazione" si aprono anche dal menu hamburger di una scheda chiusa. */}
      {showDocuments ? (
        <JobDocumentsModal
          token={token}
          bookingId={booking?.id ?? null}
          // Con un lavoro accettato conta il suo preventivo; prima tutti quelli ricevuti.
          quotes={(acceptedQuote ? [acceptedQuote] : request.quotes.filter((quote) => quote.status !== "WITHDRAWN")).map((quote) => ({
            id: quote.id,
            businessName: quote.businessName,
            label: `Preventivo per ${formatQuoteDateRange(quote.estimatedStartDate, quote.estimatedEndDate).split(" · ")[0]}`,
          }))}
          onClose={() => setShowDocuments(false)}
        />
      ) : null}
      {showSeriousModal && booking ? (
        <SeriousIncidentModal
          otherName={booking.businessName}
          reporter="client"
          onClose={() => setShowSeriousModal(false)}
          onSubmit={async (input) => {
            await apiClient.reportSeriousIncident(token, booking.id, input);
          }}
        />
      ) : null}
      {showReportModal && booking ? (
        <ReportIssueModal
          businessName={booking.businessName}
          phone={booking.professionalPhone}
          email={booking.professionalEmail}
          allowedTypes={booking.issueTypesAllowed}
          assisted={booking.payment?.method !== "DIRECT" && !booking.issueLate}
          late={booking.issueLate}
          hasReview={booking.hasReview}
          refundDeadline={booking.issueRefundDeadline}
          categorySlug={request.categorySlug}
          onClose={() => {
            setShowReportModal(false);
            onChanged();
          }}
          onSubmit={async (input) => {
            await apiClient.reportJobIssue(token, booking.id, input);
          }}
          onOpenChat={
            booking.guidedRequestId
              ? () => {
                  setShowReportModal(false);
                  setShowBookingChat(true);
                  onChanged();
                }
              : undefined
          }
          uploadPhoto={(file) => apiClient.uploadBookingCompletionPhoto(token, file).then((r) => r.imageUrl)}
        />
      ) : null}
      {showBookingChat && booking?.guidedRequestId ? (
        <TimelineModal
          token={token}
          guidedRequestId={booking.guidedRequestId}
          professionalProfileId={booking.professionalProfileId}
          viewerRole="CLIENT"
          otherPartyName={booking.businessName}
          otherPartyImageUrl={booking.professionalImageUrl}
          onClose={() => setShowBookingChat(false)}
        />
      ) : null}
      {showDeleteModal ? <DeleteRequestModal stillOpen={canDelete} onClose={() => setShowDeleteModal(false)} onConfirm={handleDeleteRequest} /> : null}
      {showWithdrawModal && booking ? (
        <WithdrawJobModal
          booking={booking}
          jobLabel={request.categoryLabel}
          clientName={[request.recipientName, request.recipientSurname].filter(Boolean).join(" ") || user?.name || null}
          clientEmail={user?.email ?? null}
          started={new Date(booking.scheduledAt) <= wallClockNow() || Boolean(booking.earlyCompletionAskedAt)}
          paidOnlineEurCents={paidOnline(booking)}
          onClose={() => setShowWithdrawModal(false)}
          onConfirm={handleWithdrawBooking}
        />
      ) : null}
      {showCancelModal ? (
        <CancelBookingModal
          // Stesso nome del pulsante, per cliente e professionista (collaudo A-06, O-03).
          // Visita di un lavoro ricorrente: si salta solo questa, le altre restano.
          title={booking?.recurring && !booking.recurring.stoppedAt ? "Salta questa volta" : "Annulla il lavoro"}
          description={
            // Spostamento chiesto dal professionista e senza risposta: annullare è gratis
            // (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md).
            booking && isLateCancellation(booking.scheduledAt, booking.cancellationNoticeHours, new Date(), booking.withdrawalUntil) && !booking.dateChange?.clientCancelsFree
              ? `Il professionista verrà avvisato. Mancano meno di ${cancellationNoticeLabel(booking.cancellationNoticeHours)}, il preavviso che aveva chiesto.${
                  keptDeposit(booking) > 0
                    ? keptDeposit(booking) < paidOnline(booking)
                      ? ` Come scritto nel preventivo, a lui restano ${formatEurCents(keptDeposit(booking))}. Gli altri ${formatEurCents(paidOnline(booking) - keptDeposit(booking))} ti tornano sulla carta.`
                      : ` Come scritto nel preventivo, l'acconto di ${formatEurCents(keptDeposit(booking))} non è rimborsabile: resta a lui.`
                    : paidOnline(booking) > 0
                      ? ` I ${formatEurCents(paidOnline(booking))} che hai pagato online ti tornano sulla carta.`
                      : // Cosa si perde, detto chiaro (collaudo A-06): con il pagamento diretto niente.
                        " Non paghi niente, ma il professionista vede che hai annullato all'ultimo."
                }`
              : booking?.recurring && !booking.recurring.stoppedAt
                ? `Il professionista verrà avvisato. Le altre visite restano in programma.${
                    paidOnline(booking) > 0 ? ` I ${formatEurCents(paidOnline(booking))} che hai pagato online ti tornano sulla carta.` : ""
                  }`
                : `Il professionista verrà avvisato dell'annullamento.${
                  paidOnline(booking) > 0 ? ` I ${formatEurCents(paidOnline(booking))} che hai pagato online ti tornano sulla carta.` : ""
                }`
          }
          confirmLabel={booking?.recurring && !booking.recurring.stoppedAt ? "Sì, salta questa volta" : "Sì, annulla il lavoro"}
          confirmingLabel="Annullamento..."
          showNote={false}
          onClose={() => setShowCancelModal(false)}
          onCancel={handleCancelBooking}
        />
      ) : null}
    </Surface>
  );
}
