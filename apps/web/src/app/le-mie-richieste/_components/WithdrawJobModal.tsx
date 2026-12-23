"use client";

import type { ClientBooking } from "@professionisti/api-client";
import { Text, YStack, brand, radiusDoc } from "@professionisti/ui";
import { WITHDRAW_BUTTON, WITHDRAW_CONFIRM_BUTTON, formatAppointmentDate, formatEurCents } from "@professionisti/shared";
import { CancelBookingModal } from "@/components/CancelBookingModal";

/**
 * "Recedi dal contratto qui": chi, quale lavoro e dove arriva la ricevuta, poi
 * "Conferma recesso" (art. 54-bis c. 3-4 del Codice del consumo,
 * docs/changelog/2026-12-23-ripensamento-14-giorni-recedi.md).
 */
export function WithdrawJobModal({
  booking,
  jobLabel,
  clientName,
  clientEmail,
  started,
  paidOnlineEurCents,
  onClose,
  onConfirm,
}: {
  booking: ClientBooking;
  jobLabel: string;
  clientName: string | null;
  clientEmail: string | null;
  started: boolean;
  paidOnlineEurCents: number;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const recurring = Boolean(booking.recurring && !booking.recurring.stoppedAt);
  const rows: [string, string][] = [
    ["Lavoro", `${jobLabel}, ${formatAppointmentDate(booking.scheduledAt, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}`],
    ["Con", booking.businessName],
    ...(clientName ? ([["Tu", clientName]] as [string, string][]) : []),
    ["Ricevuta", clientEmail ? `per email a ${clientEmail}` : "per email"],
  ];
  // "Mai più del preventivo" e "se non sei d'accordo": senza, confermare senza sapere la cifra
  // spaventava, e "se non ti torna" si leggeva come soldi che tornano (prova alla cieca).
  const part = "Paghi solo la parte già fatta, mai più del preventivo. La cifra la scrive il professionista: se non sei d'accordo, puoi segnalarlo.";
  const money = started
    ? paidOnlineEurCents > 0
      ? `${part} Se vale meno dei ${formatEurCents(paidOnlineEurCents)} che hai pagato online, la differenza ti torna sulla carta entro 14 giorni.`
      : `${part} Poi paghi direttamente lui, non sul sito.`
    : paidOnlineEurCents > 0
      ? `Non paghi niente. I ${formatEurCents(paidOnlineEurCents)} che hai pagato online ti tornano tutti sulla carta entro 14 giorni.`
      : "Non paghi niente. Se hai già dato dei soldi al professionista, te li deve restituire entro 14 giorni.";
  return (
    <CancelBookingModal
      title={WITHDRAW_BUTTON}
      description={`${started ? "Il lavoro si ferma adesso." : recurring ? "Annulli questo lavoro e tutte le visite che restano." : "Annulli il lavoro."} Avvisiamo noi il professionista, non devi dare spiegazioni.`}
      confirmLabel={WITHDRAW_CONFIRM_BUTTON}
      confirmingLabel="Un momento..."
      showNote={false}
      onClose={onClose}
      onCancel={onConfirm}
    >
      <Text fontSize={16} fontWeight="600" color={brand.grafite} data-testid="withdraw-money">
        {money}
      </Text>
      <YStack gap="1" backgroundColor={brand.gesso} borderRadius={radiusDoc} padding="3" data-testid="withdraw-details">
        {rows.map(([label, value]) => (
          <Text key={label} fontSize={14} color={brand.grafite} style={{ overflowWrap: "anywhere" }}>
            {`${label}: ${value}`}
          </Text>
        ))}
      </YStack>
    </CancelBookingModal>
  );
}
