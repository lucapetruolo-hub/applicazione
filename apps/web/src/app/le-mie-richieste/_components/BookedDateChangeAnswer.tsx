"use client";

import { useState } from "react";
import type { ClientBooking } from "@professionisti/api-client";
import { CancelRulesText } from "@/components/CancelRulesText";
import { wallClockNow, bookingCancellationMoney, jobDayCount, quotePriceTotals, rescheduleCancellationLine, rescheduleFreeCancelText, type BookingDateChange, NEW_DATE_EARLY_START_NOTE, EARLY_START_REQUEST_TEXT, EARLY_START_REQUIRED_MESSAGE, needsEarlyStartRequest } from "@professionisti/shared";
import { useMinuteClock } from "@/lib/useMinuteClock";
import { Text, XStack, YStack, brand } from "@professionisti/ui";
import { apiClient } from "@/lib/apiClient";
import { CardButton } from "@/components/CardButton";
import { EarlyStartCheckbox } from "@/components/EarlyStartCheckbox";
import { ScheduleChangeBox } from "@/components/ScheduleChangeBox";
import { DateRoundsHint } from "@/components/DateRoundsHint";
import { formatQuoteDateRange } from "./QuoteCard";

/**
 * Il professionista, con "Modifica", propone un'altra data per
 * l'appuntamento già fissato: il cliente risponde come a ogni proposta di
 * data, "Accetta nuova data", "Proponi un'altra data" o "Rifiuta"
 * (docs/changelog/2026-10-28-promemoria-whatsapp.md).
 */
export function BookedDateChangeAnswer({
  token,
  quoteId,
  booking,
  dateChange,
  onPropose,
  onChanged,
  onMessage,
}: {
  token: string;
  quoteId: string;
  booking: ClientBooking;
  dateChange: BookingDateChange;
  onPropose: () => void;
  onChanged: () => void;
  onMessage?: (() => void) | null;
}) {
  const [busy, setBusy] = useState<"accept" | "reject" | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Con la data nuova il preavviso può essere già iniziato: si dice prima di accettare (docs/changelog/2026-11-13-annullare-spostamento.md).
  const now = useMinuteClock();
  const cancelLine = rescheduleCancellationLine({
    start: dateChange.start,
    end: dateChange.end,
    hours: booking.cancellationNoticeHours,
    withdrawalUntil: booking.withdrawalUntil,
    money: bookingCancellationMoney(booking.payment, booking.lateCancelKeepsDeposit, quotePriceTotals(booking.quoteItems)),
    audience: "client",
    now,
  });

  // "Servono altri giorni": quanti, per dirlo nel titolo e nel pulsante.
  const extraDays = dateChange.extraDay ? Math.max(1, jobDayCount(dateChange.start, dateChange.end, dateChange.skippedDays) - jobDayCount(booking.scheduledAt, booking.scheduledEndAt, booking.skippedDays)) : 0;
  const extraLabel = extraDays > 1 ? `${extraDays} giorni in più` : "un giorno in più";

  // Anticipato dentro i 14 giorni (docs/changelog/2026-12-23-ripensamento-14-giorni-accettazione.md).
  const earlyStartNeeded = !dateChange.extraDay && !booking.earlyStartRequested && needsEarlyStartRequest(dateChange.start, booking.withdrawalUntil);
  const [earlyStart, setEarlyStart] = useState(false);

  async function run(kind: "accept" | "reject") {
    if (kind === "accept" && earlyStartNeeded && !earlyStart) return setError(EARLY_START_REQUIRED_MESSAGE);
    setBusy(kind);
    setError(null);
    try {
      if (kind === "accept") await apiClient.confirmProposedQuoteDate(token, quoteId, earlyStartNeeded);
      else await apiClient.rejectProposedQuoteDate(token, quoteId);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Errore imprevisto, riprova.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <YStack gap="2">
      {dateChange.extraDay ? (
        // "Serve un giorno in più" (docs/changelog/2026-12-01-lavoro-terminato-piu-giorni.md).
        <ScheduleChangeBox
          title={`Il professionista chiede ${extraLabel}`}
          beforeLabel="Adesso"
          beforeText={formatQuoteDateRange(booking.scheduledAt, booking.scheduledEndAt, booking.skippedDays)}
          afterLabel={extraDays > 1 ? "Con i giorni in più" : "Con il giorno in più"}
          afterText={formatQuoteDateRange(dateChange.start, dateChange.end, dateChange.skippedDays)}
          note={dateChange.note}
          struck={false}
        />
      ) : (
        <ScheduleChangeBox
          title="Il professionista propone un'altra data"
          beforeLabel="Appuntamento di adesso"
          beforeText={formatQuoteDateRange(booking.scheduledAt, booking.scheduledEndAt, booking.skippedDays)}
          afterLabel="Nuova data proposta"
          afterText={formatQuoteDateRange(dateChange.start, dateChange.end, dateChange.skippedDays)}
          note={dateChange.note}
          struck={false}
        />
      )}
      {dateChange.extraDay ? (
        <Text fontSize={13} color={brand.grafite70} data-testid="extra-day-hint">
          Stesso orario. Se rifiuti, il lavoro resta com&apos;è: potete parlarne in chat.
        </Text>
      ) : (
        // Cosa succede con "Rifiuta" (lettura a freddo del 17/12).
        <Text fontSize={13} color={brand.grafite70} data-testid="reject-keeps-date">
          Se rifiuti resta {formatQuoteDateRange(booking.scheduledAt, booking.scheduledEndAt, booking.skippedDays)}.
        </Text>
      )}
      {dateChange.clientCancelsFree ? (
        // Lo spostamento l'ha chiesto il professionista (docs/changelog/2026-11-18-sposta-e-terminato-in-anticipo.md).
        <Text fontSize={13} color={brand.grafite70} data-testid="reschedule-free-cancel">
          <CancelRulesText text={rescheduleFreeCancelText("client", booking.payment?.method === "ONLINE", booking.cancellationNoticeHours, booking.payment ? booking.payment.paidEurCents - booking.payment.refundedEurCents : null, booking.withdrawalUntil && new Date(booking.withdrawalUntil) >= wallClockNow() ? booking.withdrawalUntil : null)} />
        </Text>
      ) : null}
      {cancelLine && !dateChange.extraDay ? (
        <Text
          fontSize={cancelLine.tone === "warning" ? 16 : 13}
          fontWeight={cancelLine.tone === "warning" ? "600" : "400"}
          color={cancelLine.tone === "warning" ? brand.ottoneScuro : brand.grafite70}
          data-testid="reschedule-cancel"
        >
          {cancelLine.text}
        </Text>
      ) : null}
      {earlyStartNeeded ? (
        <EarlyStartCheckbox
          note={NEW_DATE_EARLY_START_NOTE}
          text={EARLY_START_REQUEST_TEXT}
          checked={earlyStart}
          error={error === EARLY_START_REQUIRED_MESSAGE}
          onChange={(checked) => {
            setEarlyStart(checked);
            setError(null);
          }}
        />
      ) : null}
      <XStack gap="2" flexWrap="wrap" flexDirection="xs:column" alignItems="xs:stretch">
        <CardButton tone="primary" height="44px xs:48px" disabled={busy !== null} onPress={() => void run("accept")}>
          {busy === "accept" ? "Conferma..." : dateChange.extraDay ? (extraDays > 1 ? "Accetta i giorni in più" : "Accetta il giorno in più") : "Accetta nuova data"}
        </CardButton>
        {dateChange.extraDay ? null : (
          <CardButton height="44px xs:48px" disabled={busy !== null} onPress={onPropose}>
            Proponi un&apos;altra data
          </CardButton>
        )}
        <CardButton tone="danger" height="44px xs:48px" disabled={busy !== null} onPress={() => void run("reject")}>
          {busy === "reject" ? "..." : "Rifiuta"}
        </CardButton>
      </XStack>
      <DateRoundsHint rounds={dateChange.rounds} onMessage={onMessage} />
      {error ? (
        <Text fontSize={13} color={brand.urgenza} role="alert">
          {error}
        </Text>
      ) : null}
    </YStack>
  );
}
