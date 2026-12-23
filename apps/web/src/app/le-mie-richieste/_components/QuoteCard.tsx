"use client";

import { TimelineModal } from "./lazyParts";
import { useMinuteClock } from "@/lib/useMinuteClock";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ProfessionalReviewsLink } from "@/components/ProfessionalReviewsLink";
import type { ClientGuidedRequest } from "@professionisti/api-client";
import {
  arrivalWindowText,
  arrivalWord,
  TAX_BONUS_PAYMENT_NOTE,
  capitalizeItemName,
  cancellationPhase,
  type CancellationPhase,
  type SeenCancellationTerms,
  cancellationTerms,
  categoryMayHaveTaxBonus,
  formatAppointmentTimeRange,
  formatEurCents,
  formatJobDays,
  formatServicePriceRange,
  paymentChoiceIsOnline,
  clientWithholds,
  withholdingPaymentOffer,
  WITHHOLDING_PAYMENT_NOTE,
  professionalPath,
  quotePriceTaxNote,
  quotePriceTotals,
  scheduleChangeBetween,
  scheduleChangeObject,
  type ClientInvoiceRequestInput,
  type JobPaymentChoice,
  sameTimeBooking,
  type SameTimeBookingCandidate,
  recurringSummary,
  appointmentStillAhead,
  careTimeLabel,
  careTimeDiffersNote,
  careMeetingLine,
  CARE_MEETING_QUOTE_NOTE,
  type CareMeetingMode,
  withdrawalEnd,
  offerCancellationMoney, EARLY_START_NOTE, EARLY_START_REQUEST_TEXT, ACCEPT_EARLY_START_REQUIRED_MESSAGE, needsEarlyStartRequest, type QuoteSellerContacts } from "@professionisti/shared";
import { PaymentChoice, PaymentOffer, paymentSplit, selectablePaymentChoices } from "@/components/PaymentChoice";
import { useOnlinePayments } from "@/lib/onlinePayments";
import { Avatar, Badge, BadgeInfo, Icon, InfoTip, ProfessionalKindBadge, Text, XStack, YStack, brand } from "@professionisti/ui";
import { ModalDialog } from "@/components/ModalDialog";
import { ApiError } from "@professionisti/api-client";
import { apiClient } from "@/lib/apiClient";
import { useAuth } from "@/lib/AuthContext";
import { ClientEmailVerificationCard } from "@/components/ClientEmailVerificationCard";
import { CardButton } from "@/components/CardButton";
import { EarlyStartCheckbox } from "@/components/EarlyStartCheckbox";
import { ContactButton } from "@/components/ContactButton";
import { ScheduleChangeBox } from "@/components/ScheduleChangeBox";
import { useDismissableUnreadCount } from "@/lib/useDismissableUnreadCount";
import { textareaStyle } from "./clientRequestHelpers";
import { QuoteDateChooser } from "./QuoteDateChooser";
import { QuoteAcceptSummary } from "./QuoteAcceptSummary";
import { CancellationTermsLines } from "@/components/CancellationTermsLines";
import { InvoiceRequestFields, InvoiceRequestToggle, emptyInvoiceDraft, invoiceDraftFromView, type InvoiceDraft } from "@/components/ClientInvoiceRequestForm";

// Riga della detrazione divisa prima dell'ultima parola, che resta sulla stessa riga della "i".
const taxBonusWords = TAX_BONUS_PAYMENT_NOTE.short.split(" ");
const taxBonusLast = taxBonusWords.pop() ?? "";
const taxBonusLead = taxBonusWords.join(" ");

export function formatQuoteDate(iso: string): string {
  const date = new Date(iso);
  return `${date.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })} · ${date.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" })}`;
}

/**
 * Data + fascia oraria completa ("lunedì 5 agosto · 09:00–13:00") —
 * richiesta esplicita dell'utente: "non visualizzare solo il primo orario
 * ma tutta la fascia d'orario". Mostra solo l'inizio se la fine non è nota
 * (preventivi/proposte precedenti a questa funzionalità).
 */
export function formatQuoteDateRange(startIso: string, endIso: string | null, skipped?: string[]): string {
  if (!endIso) return formatQuoteDate(startIso);
  // Lavoro su più giorni (docs/CHANGELOG.md §310): "dal 4 al 6 novembre · ogni giorno 08:00–17:00".
  const days = formatJobDays(startIso, endIso, skipped);
  if (days) return `${days} · ogni giorno ${formatAppointmentTimeRange(startIso, endIso)}`;
  const endLabel = careTimeLabel(new Date(endIso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" }));
  return `${formatQuoteDate(startIso)}–${endLabel}`;
}

/** Data+ora di invio di un preventivo (timestamp reale, fuso orario del browser). */
export function formatSentAt(iso: string): string {
  const date = new Date(iso);
  return `${date.toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Rome" })} alle ${date.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" })}`;
}

/**
 * Preventivo ricevuto: mostra la data proposta dal professionista e
 * permette al cliente di accettarla o proporne un'altra, scelta tra le
 * fasce libere reali dell'agenda del professionista.
 */
export function QuoteCard({
  quote,
  token,
  onChanged,
  onAcceptQuote,
  guidedRequestId,
  serviceMode,
  isNew,
  unreadCount,
  autoOpenTimeline,
  contactInBooking,
  requestOpen,
  notChosen,
  onDeleteRequest,
  categorySlug,
  preferredTimeSlot,
  meetingMode,
  invoiceDefaults,
  sameTradeBookings,
}: {
  /** Fascia chiesta dal cliente ("19:00-23:59"): Babysitter e Dogsitter dicono se l'orario proposto è diverso. */
  preferredTimeSlot?: string | null;
  /** Incontro di conoscenza chiesto dal cliente (Babysitter e Dogsitter): compreso in ogni preventivo. */
  meetingMode?: CareMeetingMode | null;
  /** Appuntamenti confermati dello stesso mestiere in altre richieste: avviso sulla stessa ora (collaudo I-11). */
  sameTradeBookings?: SameTimeBookingCandidate[];
  quote: ClientGuidedRequest["quotes"][number];
  /** Categoria della richiesta: avviso sulle detrazioni per i lavori in casa (docs/CHANGELOG.md §378). */
  categorySlug?: string;
  /** Nome e indirizzo della richiesta, per precompilare i dati della fattura (§378). */
  invoiceDefaults?: Partial<InvoiceDraft>;
  /** Richiesta ancora aperta: dopo un rifiuto il professionista può inviare un nuovo preventivo (docs/CHANGELOG.md §188). */
  requestOpen?: boolean;
  /** Per questa richiesta il cliente ha già accettato un altro preventivo: niente Accetta, Modifica, Rifiuta (docs/CHANGELOG.md §346). */
  notChosen?: boolean;
  token: string;
  onChanged: () => void;
  onAcceptQuote: (quoteId: string, paymentMethod: JobPaymentChoice, invoiceRequest?: ClientInvoiceRequestInput, seen?: SeenCancellationTerms, earlyStartRequested?: boolean) => Promise<void>;
  /** Richiesta di origine, per i messaggi. */
  guidedRequestId: string;
  /** Modalità della richiesta originale — filtra le fasce proponibili a quelle che offrono questa modalità. */
  serviceMode: "HOME" | "ONLINE" | null;
  /** True se proprio QUESTO preventivo ha ricevuto un aggiornamento non letto. */
  isNew?: boolean;
  /** Numero di aggiornamenti non letti per questo preventivo — pallino rosso su "Messaggi". */
  unreadCount?: number;
  /** True se questo preventivo è il thread da cui arriva un nuovo messaggio in chat — apre subito il TimelineModal invece di aspettare un click. */
  autoOpenTimeline?: boolean;
  /** Il preventivo è diventato un intervento: i messaggi stanno lì, non qui (un solo pulsante per scheda). */
  contactInBooking?: boolean;
  /** "Non ti serve più il lavoro? Elimina la richiesta" nella conferma di Rifiuta (docs/CHANGELOG.md §343): chi non vuole più il lavoro sceglieva "Rifiuta". */
  onDeleteRequest?: () => void;
}) {
  // Ora aggiornata ogni minuto: le frasi su annullare cambiano da sole (docs/changelog/2026-11-13-annullare-pagina-aperta.md).
  const now = useMinuteClock();
  // Il momento che il riepilogo prima di "Accetta" mostra adesso, e da quando: va al server con "Accetta".
  const withdrawalUntil = quote.withdrawalApplies ? withdrawalEnd(now) : null;
  const acceptPhase = cancellationPhase(quote.estimatedStartDate, quote.estimatedEndDate, quote.cancellationNoticeHours, now, withdrawalUntil);
  const seenTermsRef = useRef<{ phase: CancellationPhase; at: Date }>({ phase: acceptPhase, at: now });
  useEffect(() => {
    if (seenTermsRef.current.phase !== acceptPhase) seenTermsRef.current = { phase: acceptPhase, at: new Date() };
  }, [acceptPhase]);
  const [isChoosingDate, setIsChoosingDate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isAccepting, setIsAccepting] = useState(false);
  // Email da confermare prima di accettare, quando è obbligatoria
  // (docs/changelog/2026-11-05-verifica-email-cliente.md).
  const { user } = useAuth();
  const [needsEmail, setNeedsEmail] = useState(false);
  // Scelta del metodo di pagamento prima di accettare (§168).
  const [choosingPayment, setChoosingPayment] = useState(false);
  // Con più modi nessuno è scelto di serie: decide il cliente (regole sulle
  // scelte guidate, DSA art. 25; docs/changelog/2026-11-08-prova-persone-simulate.md).
  const [chosenPaymentMethod, setPaymentMethod] = useState<JobPaymentChoice | null>(null);
  // Senza Stripe attivo si offre solo il pagamento diretto (docs/CHANGELOG.md §170).
  const onlinePayments = useOnlinePayments();
  const [confirmingReject, setConfirmingReject] = useState(false);
  const [isRejecting, setIsRejecting] = useState(false);
  // Nota facoltativa per il professionista al rifiuto (docs/CHANGELOG.md §188).
  const [rejectNote, setRejectNote] = useState("");
  const [showTimeline, setShowTimeline] = useState(false);
  // Fattura chiesta al professionista accettando (docs/CHANGELOG.md §378).
  const [invoiceWanted, setInvoiceWanted] = useState(!!quote.invoiceRequest);
  const [invoiceDraft, setInvoiceDraft] = useState<InvoiceDraft>(() => (quote.invoiceRequest ? invoiceDraftFromView(quote.invoiceRequest) : emptyInvoiceDraft(invoiceDefaults)));
  const [invoiceErrors, setInvoiceErrors] = useState<Partial<Record<keyof InvoiceDraft, string>>>({});
  const [effectiveUnreadCount, dismissUnread] = useDismissableUnreadCount(unreadCount);
  const autoOpenedTimelineRef = useRef(false);
  useEffect(() => {
    if (autoOpenTimeline && !autoOpenedTimelineRef.current) {
      autoOpenedTimelineRef.current = true;
      setShowTimeline(true);
    }
  }, [autoOpenTimeline]);
  const priceTotals = useMemo(() => quotePriceTotals(quote.items), [quote.items]);
  const sameTimeConflict = sameTradeBookings?.length ? sameTimeBooking({ start: quote.estimatedStartDate, end: quote.estimatedEndDate }, sameTradeBookings) : null;
  // Totale prima dell'ultima modifica dei prezzi, se diverso da quello di
  // ora (docs/CHANGELOG.md §196).
  const previousPriceText = useMemo(() => {
    if (quote.status !== "SENT" || !quote.previousPrice) return null;
    const before = formatServicePriceRange(quote.previousPrice.minEurCents, quote.previousPrice.maxEurCents);
    return before !== formatServicePriceRange(priceTotals.totalMinEurCents, priceTotals.totalMaxEurCents) ? before : null;
  }, [quote.status, quote.previousPrice, priceTotals]);
  // Solo sul preventivo da decidere e quando non c'è già il riquadro "prima → ora" di una data nuova.
  const timeDiffersNote =
    quote.status === "SENT" && !(quote.previousSchedule && scheduleChangeBetween(quote.previousSchedule, { start: quote.estimatedStartDate, end: quote.estimatedEndDate }))
      ? careTimeDiffersNote(categorySlug, { start: quote.estimatedStartDate, end: quote.estimatedEndDate }, preferredTimeSlot)
      : null;

  // Modi che il cliente può davvero usare: con uno solo si accetta subito,
  // senza il passaggio della scelta (docs/CHANGELOG.md §339).
  // Cliente azienda che trattiene la ritenuta (docs/changelog/2026-11-26-ritenuta-cliente-azienda.md):
  // online al massimo l'80% e saldo di persona. Lo stesso calcolo lo rifà il server.
  const withholds = invoiceWanted && clientWithholds(quote.professionalKind === "PRIVATE", invoiceDraft);
  const offer = withholds ? withholdingPaymentOffer({ paymentOptions: quote.paymentOptions, depositPercent: quote.depositPercent }) : { paymentOptions: quote.paymentOptions, depositPercent: quote.depositPercent };
  const offerQuote = withholds ? { ...quote, ...offer } : quote;
  const paymentMethod = withholds && chosenPaymentMethod === "ONLINE" ? "MIXED" : chosenPaymentMethod;
  const selectablePayments = selectablePaymentChoices(offer.paymentOptions, onlinePayments);
  const onlyPayment = selectablePayments.length === 1 ? selectablePayments[0] : undefined;
  // Data del preventivo già finita (docs/changelog/2026-11-11-fascia-in-corso.md):
  // al posto di "Accetta" si propone subito un'altra data. Il server la rifiuta comunque.
  const datePassed = quote.status === "SENT" && !appointmentStillAhead(quote.estimatedStartDate, quote.estimatedEndDate);
  const hasPrice = priceTotals.totalMinEurCents > 0 || priceTotals.totalMaxEurCents > 0;
  // Il pulsante dice la cifra che si paga ora (05/11/2026).
  const acceptSplit = paymentMethod ? paymentSplit(paymentMethod, priceTotals, offer.depositPercent) : null;
  const acceptLabel = !paymentMethod
    ? "Scegli come pagare"
    : acceptSplit
    ? `Accetta e paga ${formatEurCents(acceptSplit.nowEurCents)}`
    : paymentChoiceIsOnline(paymentMethod)
      ? "Accetta e paga l'acconto"
      : "Accetta con obbligo di pagare";

  async function toggleInvoice() {
    const next = !invoiceWanted;
    setInvoiceWanted(next);
    setInvoiceErrors({});
    // Gli ultimi dati usati, per non riscriverli (docs/CHANGELOG.md §378).
    if (next && !quote.invoiceRequest && !invoiceDraft.taxCode && !invoiceDraft.vatNumber) {
      const last = await apiClient.lastClientInvoiceRequest(token).catch(() => null);
      if (last?.invoiceRequest) setInvoiceDraft(invoiceDraftFromView(last.invoiceRequest));
    }
  }

  // Lavoro dentro i 14 giorni: casella da spuntare, e contatti di chi esegue il lavoro letti
  // solo a finestra aperta (docs/changelog/2026-12-23-ripensamento-14-giorni-accettazione.md).
  const earlyStartNeeded = quote.withdrawalApplies && needsEarlyStartRequest(quote.estimatedStartDate, withdrawalEnd(now));
  const [earlyStart, setEarlyStart] = useState(false);
  const [seller, setSeller] = useState<QuoteSellerContacts | null>(null);
  useEffect(() => {
    if (!choosingPayment || !quote.withdrawalApplies) return;
    let active = true;
    apiClient
      .quoteSellerContacts(token, quote.id)
      .then((result) => {
        if (active) setSeller(result.seller);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [choosingPayment, quote.id, quote.withdrawalApplies, token]);

  /** `emailJustVerified`: appena confermata, l'utente in memoria può essere ancora quello di prima (il server controlla comunque). */
  async function handleAccept(chosen: JobPaymentChoice | null = paymentMethod, emailJustVerified = false) {
    setError(null);
    // Con la ritenuta "tutto online" diventa "acconto online e saldo di persona" (sopra).
    const method = withholds && chosen === "ONLINE" ? "MIXED" : chosen;
    if (!method) return;
    if (!emailJustVerified && user?.emailVerificationRequired && !user.emailVerified) {
      setNeedsEmail(true);
      return;
    }
    let invoiceRequest: ClientInvoiceRequestInput | undefined;
    if (invoiceWanted) {
      const { parseInvoiceDraft } = await import("@/components/clientInvoiceDraftParse");
      const parsed = parseInvoiceDraft(invoiceDraft, quote.professionalKind === "PRIVATE");
      if (!parsed.ok) {
        setInvoiceErrors(parsed.errors);
        setError("Controlla i dati per la fattura.");
        return;
      }
      setInvoiceErrors({});
      invoiceRequest = parsed.data;
    }
    if (earlyStartNeeded && !earlyStart) {
      setError(ACCEPT_EARLY_START_REQUIRED_MESSAGE);
      return;
    }
    setIsAccepting(true);
    try {
      // Cosa c'era scritto sopra "Accetta": il server controlla che valga ancora (docs/changelog/2026-11-13-annullare-pagina-aperta.md).
      const seen = seenTermsRef.current;
      await onAcceptQuote(quote.id, method, invoiceRequest, seen.phase === "over" ? undefined : { phase: seen.phase, at: seen.at.toISOString() }, earlyStartNeeded);
    } catch (err) {
      if (err instanceof ApiError && err.code === "EMAIL_NOT_VERIFIED") {
        setNeedsEmail(true);
        return;
      }
      setError(err instanceof Error ? err.message : "Errore imprevisto, riprova.");
    } finally {
      setIsAccepting(false);
    }
  }

  function startChoosingDate() {
    setError(null);
    setIsChoosingDate(true);
  }

  async function handleRejectQuote() {
    setError(null);
    setIsRejecting(true);
    try {
      await apiClient.rejectQuote(token, quote.id, { note: rejectNote.trim() || undefined });
      setRejectNote("");
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Errore imprevisto, riprova.");
      setConfirmingReject(false);
    } finally {
      setIsRejecting(false);
    }
  }

  // Scelta di un'altra data: sul preventivo appena ricevuto e anche per
  // cambiare una proposta già inviata, mentre si aspetta la risposta del
  // professionista (richiesta esplicita dell'utente, docs/CHANGELOG.md §221).
  // Riparte sempre dall'ultima data proposta (§223): la tua proposta in
  // attesa se c'è, altrimenti quella del preventivo.
  const dateChooser = isChoosingDate ? (
    <QuoteDateChooser
      token={token}
      quote={quote}
      serviceMode={serviceMode}
      from={
        quote.status === "MODIFICATION_REQUESTED" && quote.clientProposedDate
          ? { start: quote.clientProposedDate, end: quote.clientProposedEndDate }
          : { start: quote.estimatedStartDate, end: quote.estimatedEndDate }
      }
      onSent={() => {
        setIsChoosingDate(false);
        onChanged();
      }}
      onCancel={() => setIsChoosingDate(false)}
    />
  ) : null;

  // La data in gioco: quella proposta dal cliente finché il professionista non risponde
  // (tabella dei casi, docs/changelog/2026-11-13-annullare-una-fonte.md).
  const cancelSlot =
    quote.status === "MODIFICATION_REQUESTED" && quote.clientProposedDate
      ? { start: quote.clientProposedDate, end: quote.clientProposedEndDate }
      : { start: quote.estimatedStartDate, end: quote.estimatedEndDate };
  const onlineOffered = onlinePayments && quote.paymentOptions.some(paymentChoiceIsOnline);
  const cancelTerms = cancellationTerms({
    phase: cancellationPhase(cancelSlot.start, cancelSlot.end, quote.cancellationNoticeHours, now, withdrawalUntil),
    start: cancelSlot.start,
    hours: quote.cancellationNoticeHours,
    money: offerCancellationMoney({ online: onlineOffered, keepsDeposit: quote.lateCancelKeepsDeposit, priceMinEurCents: quotePriceTotals(quote.items).totalMinEurCents, depositPercent: quote.depositPercent }),
    withdrawalUntil,
    now,
    stage: "offer",
    audience: "client",
    onlineIsOption: onlineOffered,
  });
  return (
    <YStack id={`quote-${quote.id}`} backgroundColor={brand.gesso} borderRadius="3" padding="3" gap="2">
      <XStack alignItems="center" gap="2">
        {/* Foto accanto al nome (richiesta esplicita dell'utente), iniziali se manca; stesso link del nome, fuori dal Tab. */}
        <Link href={professionalPath({ id: quote.professionalProfileId, businessName: quote.businessName, city: quote.city })} tabIndex={-1} aria-hidden style={{ textDecoration: "none", alignSelf: "flex-start" }}>
          <Avatar name={quote.businessName} imageUrl={quote.imageUrl} size={40} />
        </Link>
        <YStack flex={1} minWidth={0} gap={2}>
          <XStack alignItems="center" gap="2" flexWrap="wrap">
            <Link href={professionalPath({ id: quote.professionalProfileId, businessName: quote.businessName, city: quote.city })} style={{ textDecoration: "none" }}>
              <Text fontWeight="600" color={brand.cianografiaScuro}>
                {quote.businessName}
              </Text>
            </Link>
            {/* Che tipo di lavoratore ha mandato il preventivo, dove il cliente decide (richiesta dell'utente, §338). */}
            {/* "Verificato" come nella scheda in alto: senza, nel preventivo sembrava un altro professionista (Luca, 06/11/2026). */}
            {quote.verified ? (
              <BadgeInfo info="verified">
                <Badge variant="verificato">Verificato</Badge>
              </BadgeInfo>
            ) : null}
            {quote.professionalKind ? <ProfessionalKindBadge kind={quote.professionalKind} /> : null}
            {/* Un preventivo accettato non è più una novità: le novità del lavoro sono sull'intervento (§228). */}
            {/* "Da leggere", non "Nuovo": accanto a "Partita IVA" sembrava un professionista nuovo (punto 13, docs/changelog/2026-11-08-prova-persone-simulate.md). */}
            {isNew && quote.status !== "ACCEPTED" ? <Badge variant="nuovo">Da leggere</Badge> : null}
          </XStack>
          {/* Stelle e numero di recensioni per scegliere tra più preventivi (richiesta dell'utente, §342). */}
          <ProfessionalReviewsLink professional={{ id: quote.professionalProfileId, businessName: quote.businessName, city: quote.city }} reviews={quote.reviews} />
        </YStack>
        {/* Messaggi accanto al nome, leggero: non compete con la scelta sul preventivo (§338). */}
        {contactInBooking ? null : (
          <ContactButton
            light
            unreadCount={effectiveUnreadCount}
            onPress={() => {
              setShowTimeline(true);
              dismissUnread();
            }}
          />
        )}
      </XStack>
      <Text fontSize={13} color={brand.grafite70}>
        {quote.resentAt ? `Nuovo preventivo inviato il ${formatSentAt(quote.resentAt)}, dopo il tuo rifiuto` : `Inviato il ${formatSentAt(quote.sentAt)}`}
      </Text>
      {/* Il messaggio del professionista subito sotto il nome: spesso dice cosa è compreso (05/11/2026). */}
      {quote.notes ? (
        <YStack backgroundColor={brand.calce} borderRadius="3" paddingVertical="2" paddingHorizontal="3" gap={2} borderLeftWidth={3} borderLeftColor={brand.filetto}>
          <Text fontFamily="body" fontSize={13} fontWeight="700" color={brand.grafite70}>
            Messaggio del professionista
          </Text>
          <Text color={brand.grafite} fontSize={16}>
            {quote.notes}
          </Text>
        </YStack>
      ) : null}
      {(() => {
        // Il professionista ha accettato la tua data (collaudo 08/11, E1-02):
        // l'appuntamento si fissa accettando il preventivo, col pagamento.
        if (quote.status === "SENT" && quote.proposedDateAccepted) {
          return (
            <ScheduleChangeBox
              title="Il professionista ha accettato la data che hai proposto: accetta il preventivo per fissare l'appuntamento"
              afterLabel="Appuntamento"
              afterText={formatQuoteDateRange(quote.estimatedStartDate, quote.estimatedEndDate, quote.skippedDays)}
            />
          );
        }
        // Stesso "prima → ora" che vede il professionista quando il cliente
        // propone un'altra data (docs/CHANGELOG.md §186).
        const change =
          quote.status === "SENT" && quote.previousSchedule
            ? scheduleChangeBetween(quote.previousSchedule, { start: quote.estimatedStartDate, end: quote.estimatedEndDate })
            : null;
        if (change && quote.previousSchedule) {
          return (
            <ScheduleChangeBox
              title={`Il professionista ha modificato ${scheduleChangeObject(change)}`}
              beforeLabel="Data originale"
              beforeText={formatQuoteDateRange(quote.previousSchedule.start, quote.previousSchedule.end)}
              afterLabel="Nuova data proposta"
              afterText={formatQuoteDateRange(quote.estimatedStartDate, quote.estimatedEndDate, quote.skippedDays)}
              note={quote.professionalCounterNote}
            />
          );
        }
        // Nota scritta dal cliente senza cambiare data e orario: il
        // preventivo resta accettabile (docs/CHANGELOG.md §196).
        if (quote.status === "SENT" && quote.clientNote) {
          return (
            <ScheduleChangeBox
              title="Hai aggiunto una nota per il professionista (data e orario invariati)"
              afterLabel="Appuntamento"
              afterText={formatQuoteDateRange(quote.estimatedStartDate, quote.estimatedEndDate, quote.skippedDays)}
              note={quote.clientNote}
            />
          );
        }
        // Stessa data e stesso orario della proposta del cliente: il
        // professionista ha solo aggiunto una nota, niente "prima → ora"
        // (docs/CHANGELOG.md §196).
        if (quote.status === "SENT" && quote.previousSchedule && quote.professionalCounterNote) {
          return (
            <ScheduleChangeBox
              title="Il professionista ha aggiunto una nota (data e orario invariati)"
              afterLabel="Appuntamento"
              afterText={formatQuoteDateRange(quote.estimatedStartDate, quote.estimatedEndDate, quote.skippedDays)}
              note={quote.professionalCounterNote}
            />
          );
        }
        // Risposte precedenti a questa versione, senza l'appuntamento sostituito.
        return quote.status === "SENT" && quote.professionalCounterNote ? (
          <YStack gap="2" borderWidth={1} borderColor={brand.ottone} backgroundColor={brand.calce} borderRadius="3" padding="3">
            <Text fontSize={16} fontWeight="600" color={brand.grafite}>
              Il professionista ha risposto proponendo: {formatQuoteDateRange(quote.estimatedStartDate, quote.estimatedEndDate, quote.skippedDays)}
            </Text>
            <Text fontSize={16} color={brand.grafite70}>
              {quote.professionalCounterNote}
            </Text>
          </YStack>
        ) : null;
      })()}
      {/* Un solo riquadro con quando, prezzo, pagamento e annullamento
          (docs/changelog/2026-11-05-scheda-preventivo-semplice.md): prima
          il prezzo compariva due volte e l'acconto era in un paragrafo. */}
      <YStack backgroundColor={brand.calce} borderRadius="3" paddingHorizontal="3" data-testid="quote-facts">
        <QuoteFact label="Quando" first>
          <Text fontSize={16} fontWeight="600" color={brand.grafite}>
            {formatQuoteDateRange(quote.estimatedStartDate, quote.estimatedEndDate, quote.skippedDays)}
          </Text>
          {/* Orario esatto dentro la fascia chiesta (Babysitter e Dogsitter, prova alla cieca del 17/12/2026):
              non è un cambio di data, ma il cliente deve accorgersi che non è tutta la fascia. */}
          {timeDiffersNote ? (
            <Text fontSize={13} color={brand.ottoneScuro} fontWeight="600" data-testid="care-time-differs">
              {timeDiffersNote}
            </Text>
          ) : null}
          {quote.arrivalTime ? (
            // Ora indicativa dentro una fascia lunga (docs/changelog/2026-11-11-fasce-ampie.md).
            <Text fontSize={15} color={brand.grafite70}>
              {arrivalWord(serviceMode)} {arrivalWindowText(quote.arrivalTime, quote.estimatedStartDate, quote.estimatedEndDate)}
            </Text>
          ) : null}
        </QuoteFact>
        {hasPrice ? (
          <QuoteFact label="Prezzo">
            <XStack alignItems="baseline" gap="2" flexWrap="wrap">
              {/* Prezzo cambiato dal professionista: il vecchio sbarrato accanto
                  al nuovo, per non accettare un aumento senza accorgersene
                  (docs/CHANGELOG.md §196). */}
              {previousPriceText ? (
                <Text fontSize={16} color={brand.grafite70} textDecorationLine="line-through">
                  {previousPriceText}
                </Text>
              ) : null}
              <Text fontSize={22} fontWeight="800" color={brand.grafite}>
                {formatServicePriceRange(priceTotals.totalMinEurCents, priceTotals.totalMaxEurCents)}
              </Text>
              {/* "IVA inclusa" solo per chi la applica, altrimenti "Tutto compreso" (docs/CHANGELOG.md §378). */}
              <Text fontSize={13} color={brand.grafite70}>
                {quotePriceTaxNote(quote.chargesVat ?? null)}
              </Text>
            </XStack>
            {previousPriceText ? (
              <Text fontSize={13} color={brand.ottoneScuro} fontWeight="600">
                Il professionista ha cambiato il prezzo
              </Text>
            ) : null}
            {/* Con una voce sola niente importo, che ripeterebbe il totale (scelta di Luca, 05/11/2026),
                ma il nome sì: senza, il cliente leggeva il prezzo e non per cosa
                (Luca, docs/changelog/2026-11-24-voce-unica-nel-preventivo.md). */}
            {/* Una voce per riga, nome a sinistra e importo a destra (richiesta di Luca,
                docs/changelog/2026-11-11-voci-prezzo-in-colonna.md): in fila con "·" non si
                capiva quale importo andava con quale voce. */}
            {quote.items.length > 1 ? (
              <YStack gap={4} marginTop={6} maxWidth={460}>
                {quote.items.map((item) => (
                  <XStack key={item.id} justifyContent="space-between" alignItems="baseline" gap="3">
                    <Text fontSize={15} color={brand.grafite70} flexShrink={1} minWidth={0}>
                      {/* Maiuscola anche sulle voci salvate prima (docs/changelog/2026-11-13-annullare-data-passata.md). */}
                      {capitalizeItemName(item.name)}
                    </Text>
                    <Text fontSize={15} color={brand.grafite} flexShrink={0} style={{ fontVariantNumeric: "tabular-nums" }}>
                      {formatServicePriceRange(item.priceMinEurCents, item.priceMaxEurCents)}
                    </Text>
                  </XStack>
                ))}
              </YStack>
            ) : quote.items.length === 1 ? (
              <Text fontSize={15} color={brand.grafite70} marginTop={6} maxWidth={460}>
                {capitalizeItemName(quote.items[0]!.name)}
              </Text>
            ) : null}
          </QuoteFact>
        ) : quote.items.length > 0 ? (
          <QuoteFact label="Lavori">
            <YStack gap={2}>
              {quote.items.map((item) => (
                <Text key={item.id} fontSize={16} color={brand.grafite}>
                  {item.name}
                </Text>
              ))}
            </YStack>
          </QuoteFact>
        ) : null}
        {/* Incontro di conoscenza chiesto nella richiesta: compreso, gratis
            (docs/changelog/2026-12-17-mestieri-di-cura-incontro-emergenze.md). */}
        {meetingMode && quote.status === "SENT" ? (
          <QuoteFact label="Incontro">
            <Text fontSize={16} fontWeight="600" color={brand.grafite} data-testid="care-meeting-quote">
              {careMeetingLine(meetingMode)}
            </Text>
            <Text fontSize={14} color={brand.grafite70}>
              {CARE_MEETING_QUOTE_NOTE}
            </Text>
          </QuoteFact>
        ) : null}
        {/* Lavoro ricorrente: prezzo a visita (docs/changelog/2026-11-09-lavori-ricorrenti.md). */}
        {quote.repeatEvery ? (
          <QuoteFact label="Ogni quanto">
            <Text fontSize={16} fontWeight="700" color={brand.grafite}>
              {recurringSummary(quote.repeatEvery)}
            </Text>
            <Text fontSize={13} color={brand.grafite70}>
              Accetti una volta e le visite si fissano da sole, alla stessa ora. Puoi saltarne una o interrompere quando vuoi.
            </Text>
          </QuoteFact>
        ) : null}
        {quote.status === "SENT" && !notChosen ? (
          <QuoteFact label="Pagamento">
            <PaymentOffer priceTotals={priceTotals} onlineAvailable={onlinePayments} offered={quote.paymentOptions} depositPercent={quote.depositPercent} />
          </QuoteFact>
        ) : null}
        {/* Preavviso scelto dal professionista nel preventivo, detto prima di Accetta (docs/CHANGELOG.md §347, §348).
            Frasi da una sola fonte, per ogni momento: prima del preavviso, dentro, fascia
            iniziata; a data finita la riga non c'è (docs/changelog/2026-11-13-annullare-una-fonte.md). */}
        {(quote.status === "SENT" || quote.status === "MODIFICATION_REQUESTED") && !notChosen && cancelTerms.notice ? (
          <QuoteFact label="Annullare">
            <CancellationTermsLines terms={cancelTerms} testId="quote-cancel" />
          </QuoteFact>
        ) : null}
      </YStack>

      {sameTimeConflict && quote.status === "SENT" && !notChosen ? (
        <YStack backgroundColor={brand.gesso} borderRadius="3" padding="3" borderLeftWidth={3} borderLeftColor={brand.ottone}>
          <Text fontSize={14} color={brand.grafite}>
            A quell'ora hai già un appuntamento con <Text fontWeight="700">{sameTimeConflict.businessName}</Text>. Se accetti questo, ricordati di annullare l'altro.
          </Text>
        </YStack>
      ) : null}

      {notChosen && (quote.status === "SENT" || quote.status === "MODIFICATION_REQUESTED") ? (
        <Text fontSize={13} color={brand.grafite70} fontWeight="600">
          Non scelto: hai accettato un altro preventivo
        </Text>
      ) : quote.status === "SENT" ? (
        <>
          {/* Da telefono "Accetta preventivo" largo in fondo, dove arriva il
              pollice, con "Proponi un'altra data" e "Rifiuta" affiancati sopra; da
              computer tutti in riga (richiesta dell'utente, §338). Durante
              accettazione, modifica o rifiuto restano solo i pulsanti di
              quel passaggio (docs/CHANGELOG.md §225). */}
          {datePassed && !isChoosingDate && !confirmingReject ? (
            <YStack gap="2">
              <Text fontSize={14} color={brand.grafite}>
                La data di questo preventivo è già passata: proponi al professionista un&apos;altra data.
              </Text>
              <XStack gap="2" flexWrap="wrap" alignItems="center xs:stretch" flexDirection="xs:column-reverse">
                <CardButton tone="primary" arrow={false} height="44px xs:48px" onPress={startChoosingDate}>
                  Proponi un&apos;altra data
                </CardButton>
                <CardButton tone="danger" height="44px xs:48px" paddingHorizontal="24px xs:12px" onPress={() => setConfirmingReject(true)}>
                  Rifiuta
                </CardButton>
              </XStack>
            </YStack>
          ) : !choosingPayment && !isChoosingDate && !confirmingReject ? (
            <XStack gap="2" flexWrap="wrap" alignItems="center xs:stretch" flexDirection="xs:column-reverse">
              <CardButton
                tone="primary"
                arrow={false}
                disabled={isAccepting || selectablePayments.length === 0}
                height="44px xs:48px"
                onPress={() => {
                  // Sempre il riepilogo prima di accettare, anche con un solo
                  // modo di pagamento (collaudo A-07): un tocco per sbaglio da
                  // telefono fissava il lavoro e passava i contatti.
                  // Con un solo modo è già scelto; con più modi sceglie il cliente.
                  setPaymentMethod(onlyPayment ?? null);
                  setChoosingPayment(true);
                }}
              >
                Accetta preventivo
              </CardButton>
              {/* "Proponi un'altra data", non "Modifica": il prezzo non si cambia da qui (collaudo A-05). */}
              <XStack gap="2" flexWrap="wrap">
                <CardButton height="44px xs:48px" flexGrow="xs:1" flexBasis="xs:150px" paddingHorizontal="24px xs:12px" onPress={startChoosingDate}>
                  Proponi un&apos;altra data
                </CardButton>
                <CardButton tone="danger" height="44px xs:48px" flexGrow="xs:1" flexBasis="xs:100px" paddingHorizontal="24px xs:12px" onPress={() => setConfirmingReject(true)}>
                  Rifiuta
                </CardButton>
              </XStack>
            </XStack>
          ) : null}
          {/* Accettare è un passaggio a parte, in una finestra (docs/changelog/2026-11-18-accettare-il-preventivo.md):
              prima il riepilogo si apriva in fondo a una scheda già lunga e ripeteva
              data, prezzo e pagamento tre volte. Da telefono i pulsanti stanno uno
              sopra l'altro, larghi, con "Accetta" in alto dove si legge la cifra. */}
          {choosingPayment ? (
            <ModalDialog label="Accetta il preventivo" maxWidth={520} onClose={() => (isAccepting ? undefined : setChoosingPayment(false))}>
              <YStack backgroundColor={brand.calce} borderRadius="3" padding="4 xs:3" gap="4" data-testid="quote-accept-dialog">
                <XStack justifyContent="space-between" alignItems="flex-start" gap="3">
                  <YStack flex={1} minWidth={0} gap={2}>
                    {/* Il fuoco sul titolo: la finestra si apre dall'inizio e il lettore di schermo legge con chi e quando. */}
                    <Text render="h2" tabIndex={-1} data-autofocus fontFamily="heading" fontWeight="800" fontSize={20} color={brand.inchiostro} margin={0} style={{ outline: "none" }}>
                      Accetta il preventivo
                    </Text>
                    <Text fontSize={15} color={brand.grafite}>
                      <Text fontWeight="700">{quote.businessName}</Text> · {formatQuoteDateRange(quote.estimatedStartDate, quote.estimatedEndDate, quote.skippedDays)}
                      {quote.arrivalTime ? `, ${arrivalWord(serviceMode).toLowerCase()} ${arrivalWindowText(quote.arrivalTime, quote.estimatedStartDate, quote.estimatedEndDate)}` : ""}
                    </Text>
                  </YStack>
                  <button type="button" className="quote-compare-close" data-dialog-close onClick={() => setChoosingPayment(false)} disabled={isAccepting} aria-label="Chiudi">
                    <Icon name="x" size={20} color={brand.grafite} />
                  </button>
                </XStack>
                {selectablePayments.length > 1 ? (
                  <YStack gap="2">
                    <PaymentChoice
                      value={paymentMethod}
                      onChange={setPaymentMethod}
                      quoteMinEurCents={priceTotals.totalMinEurCents}
                      quoteMaxEurCents={priceTotals.totalMaxEurCents}
                      onlineAvailable={onlinePayments}
                      offered={offer.paymentOptions}
                      depositPercent={offer.depositPercent}
                    />
                    {/* Detrazioni per i lavori in casa (domanda 28 al commercialista): accanto alla scelta, dove serve (§378). */}
                    {categoryMayHaveTaxBonus(categorySlug) && selectablePayments.some((choice) => !paymentChoiceIsOnline(choice)) ? (
                      <Text fontSize={13} color={brand.grafite70} data-riga-breve>
                        {taxBonusLead}{" "}
                        {/* L'ultima parola resta attaccata alla "i": da telefono la "i" da sola a capo
                            non sembrava da toccare (prova alla cieca del 18/12/2026). */}
                        <span style={{ whiteSpace: "nowrap" }}>
                          {taxBonusLast}{" "}
                          <InfoTip label="detrazione fiscale e pagamento" title="Detrazione fiscale" testId="info-detrazione">
                            {TAX_BONUS_PAYMENT_NOTE.more}
                          </InfoTip>
                        </span>
                      </Text>
                    ) : null}
                  </YStack>
                ) : null}
                {paymentMethod ? (
                  <QuoteAcceptSummary quote={offerQuote} priceTotals={priceTotals} payment={paymentMethod} onlinePayments={onlinePayments} now={now} seller={seller}>
                    {/* Fattura chiesta al professionista, non a noi (§378): qui, quando si è deciso (05/11/2026). */}
                    <YStack gap="3">
                      <InvoiceRequestToggle professionalName={quote.businessName} checked={invoiceWanted} receipt={quote.professionalKind === "PRIVATE"} onToggle={() => void toggleInvoice()} />
                      {invoiceWanted ? <InvoiceRequestFields draft={invoiceDraft} onChange={setInvoiceDraft} errors={invoiceErrors} receipt={quote.professionalKind === "PRIVATE"} /> : null}
                      {withholds ? (
                        <Text fontSize={13} color={brand.grafite70}>
                          {WITHHOLDING_PAYMENT_NOTE}
                        </Text>
                      ) : null}
                    </YStack>
                  </QuoteAcceptSummary>
                ) : null}
                {paymentMethod && earlyStartNeeded ? (
                  <EarlyStartCheckbox
                    note={EARLY_START_NOTE}
                    text={EARLY_START_REQUEST_TEXT}
                    checked={earlyStart}
                    error={error === ACCEPT_EARLY_START_REQUIRED_MESSAGE}
                    onChange={(checked) => {
                      setEarlyStart(checked);
                      setError(null);
                    }}
                  />
                ) : null}
                {needsEmail ? (
                  <ClientEmailVerificationCard
                    title="Conferma la tua email per fissare l'appuntamento"
                    text="Ti abbiamo mandato un'email: premi il pulsante e l'accettazione va avanti da sola."
                    autoSend
                    allowChangeEmail
                    onVerified={() => {
                      setNeedsEmail(false);
                      // Stessa scelta di pagamento e stessi dati della fattura di prima.
                      void handleAccept(paymentMethod, true);
                    }}
                  />
                ) : null}
                {error ? (
                  <Text color={brand.urgenza} fontSize={16} role="alert">
                    {error}
                  </Text>
                ) : null}
                <XStack gap="2" flexDirection="row xs:column">
                  <CardButton
                    tone="primary"
                    arrow
                    flexGrow="xs:1"
                    height="44px xs:48px"
                    onPress={() => void handleAccept()}
                    disabled={isAccepting || !paymentMethod || !selectablePayments.includes(paymentMethod)}
                  >
                    {/* Il pulsante dice che nasce l'obbligo di pagare (collaudo A-07, Codice del consumo art. 51 c. 2). */}
                    {isAccepting ? "Accettazione..." : acceptLabel}
                  </CardButton>
                  <CardButton height="44px xs:48px" onPress={() => setChoosingPayment(false)} disabled={isAccepting}>
                    Torna indietro
                  </CardButton>
                </XStack>
              </YStack>
            </ModalDialog>
          ) : null}
          {!isChoosingDate && confirmingReject ? (
            <YStack gap="2">
              <Text fontSize={13} color={brand.urgenza}>
                Rifiutare questo preventivo?
              </Text>
              {/* Nota facoltativa (docs/CHANGELOG.md §188): il professionista
                  la legge e può inviarti un nuovo preventivo. */}
              <textarea aria-label="Nota per il professionista"
                value={rejectNote}
                onChange={(e) => setRejectNote(e.target.value)}
                placeholder="Nota per il professionista (facoltativa): es. il prezzo è troppo alto, mi serve prima di venerdì"
                rows={2}
                maxLength={1000}
                style={textareaStyle}
              />
              <XStack gap="2" alignItems="center" flexWrap="wrap">
                <CardButton tone="dangerSolid" onPress={handleRejectQuote} disabled={isRejecting}>
                  {isRejecting ? "Rifiuto..." : "Conferma rifiuto"}
                </CardButton>
                <CardButton onPress={() => setConfirmingReject(false)} disabled={isRejecting}>
                  Annulla
                </CardButton>
              </XStack>
              {onDeleteRequest ? (
                <Text fontSize={13} color={brand.grafite70}>
                  Non ti serve più il lavoro?{" "}
                  <Text
                    fontSize={13}
                    fontWeight="700"
                    color={brand.urgenza}
                    textDecorationLine="underline"
                    cursor="pointer"
                    role="button"
                    onPress={() => {
                      setConfirmingReject(false);
                      onDeleteRequest();
                    }}
                  >
                    Elimina la richiesta
                  </Text>
                </Text>
              ) : null}
            </YStack>
          ) : null}
          {dateChooser}
        </>
      ) : quote.status === "MODIFICATION_REQUESTED" ? (
        <YStack gap="1">
          <Text fontSize={13} color={brand.ottone} fontWeight="600">
            {/* Stessa data e stesso orario: hai solo aggiunto una nota (docs/CHANGELOG.md §196). */}
            {quote.clientProposedDate &&
            !scheduleChangeBetween(
              { start: quote.estimatedStartDate, end: quote.estimatedEndDate },
              { start: quote.clientProposedDate, end: quote.clientProposedEndDate },
            )
              ? "Hai aggiunto una nota, data e orario invariati: in attesa di conferma del professionista per il "
              : "In attesa di conferma del professionista per il "}
            {quote.clientProposedDate ? formatQuoteDateRange(quote.clientProposedDate, quote.clientProposedEndDate) : ""}
          </Text>
          {quote.clientProposedNote ? (
            <Text fontSize={13} color={brand.grafite70}>
              {quote.clientProposedNote}
            </Text>
          ) : null}
          {!isChoosingDate ? (
            <CardButton alignSelf="flex-start" height="44px xs:48px" onPress={startChoosingDate}>
              Cambia proposta
            </CardButton>
          ) : null}
          {dateChooser}
        </YStack>
      ) : quote.status === "ACCEPTED" ? (
        // Niente "Come pago?": il metodo di pagamento è subito sotto, nella sezione dell'intervento (§228).
        <Text fontSize={13} color={brand.verificato} fontWeight="600">
          Accettato
        </Text>
      ) : quote.status === "REJECTED" ? (
        <YStack gap="1">
          <Text fontSize={13} color={brand.grafite70} fontWeight="600">
            Hai rifiutato questo preventivo
          </Text>
          {quote.rejectionNote ? (
            <Text fontSize={13} color={brand.grafite70}>
              La tua nota: &quot;{quote.rejectionNote}&quot;
            </Text>
          ) : null}
          {requestOpen ? (
            <Text fontSize={13} color={brand.grafite70}>
              Il professionista può ancora inviarti un nuovo preventivo finché la richiesta è aperta.
            </Text>
          ) : null}
        </YStack>
      ) : quote.status === "WITHDRAWN" ? (
        <Text fontSize={13} color={brand.grafite70} fontWeight="600">
          Il professionista ha ritirato questo preventivo
        </Text>
      ) : null}

      {error && !choosingPayment ? (
        <Text color={brand.urgenza} fontSize={16}>
          {error}
        </Text>
      ) : null}

      {showTimeline ? (
        <TimelineModal token={token} guidedRequestId={guidedRequestId} professionalProfileId={quote.professionalProfileId} viewerRole="CLIENT" otherPartyName={quote.businessName} otherPartyImageUrl={quote.imageUrl} onClose={() => setShowTimeline(false)} />
      ) : null}
    </YStack>
  );
}

/** Una riga del riquadro della scheda: etichetta a sinistra e valore a destra; da telefono l'etichetta sta sopra. */
function QuoteFact({ label, first, children }: { label: string; first?: boolean; children: ReactNode }) {
  return (
    <XStack gap="12px xs:2px" paddingVertical="2" borderTopWidth={first ? 0 : 1} borderTopColor={brand.filetto} flexDirection="row xs:column" alignItems="baseline xs:stretch">
      <Text fontSize={14} color={brand.grafite70} width="92px xs:auto" flexShrink={0}>
        {label}
      </Text>
      <YStack flex={1} minWidth={0} gap={2}>
        {children}
      </YStack>
    </XStack>
  );
}
