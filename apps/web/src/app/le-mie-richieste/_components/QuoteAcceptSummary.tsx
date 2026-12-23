"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { COMPARE_PAYMENT_TITLE, paymentSplit } from "@/components/PaymentChoice";
import { CancellationTermsLines } from "@/components/CancellationTermsLines";
import { OnlinePaymentHowLink } from "@/components/OnlinePaymentHow";
import type { ClientGuidedRequest } from "@professionisti/api-client";
import {
  TRADER_STATUS_COPY,
  cancellationPhase,
  cancellationTerms,
  CLIENT_NO_EXTRA_COST_NOTE,
  formatEurCents,
  formatServicePriceRange,
  quotePaymentRestText,
  quoteAutoBalanceHint,
  paymentChoiceIsOnline,
  quotePriceTaxNote,
  recurringSummary,
  stageAmountsEurCents,
  ONLINE_DEPOSIT_NOTE,
  ONLINE_PAYMENT_NOTE,
  UPFRONT_PAYMENT_LEAD,
  type JobPaymentChoice,
  withdrawalEnd,
  offerCancellationMoney, formatPhoneForDisplay, needsEarlyStartRequest, withdrawalRightLine, withdrawalHowText, type QuoteSellerContacts } from "@professionisti/shared";
import { InfoTip, Text, XStack, YStack, brand } from "@professionisti/ui";

/**
 * Riepilogo prima di accettare un preventivo (collaudo A-07, M-02, A-06,
 * C-08, docs/changelog/2026-11-02-collaudo-accettazione-e-chiusure.md):
 * prima un solo tocco fissava il lavoro e passava i contatti. Dice quanto e
 * come si paga, chi esegue il lavoro (Codice del consumo art. 49), il
 * recesso, che il professionista vedrà telefono e indirizzo e, se
 * l'appuntamento è già dentro il preavviso, cosa succede annullando.
 *
 * Dal 18/11/2026 sta nella finestra "Accetta il preventivo"
 * (docs/changelog/2026-11-18-accettare-il-preventivo.md): con chi e quando
 * lo dice il titolo della finestra, le cifre si leggono una volta sola, ogni
 * frase compare una volta e le righe obbligatorie sono corte, col resto
 * dietro "Scopri di più".
 */
export function QuoteAcceptSummary({
  quote,
  priceTotals,
  payment,
  onlinePayments,
  now,
  seller,
  children,
}: {
  quote: ClientGuidedRequest["quotes"][number];
  priceTotals: { totalMinEurCents: number; totalMaxEurCents: number };
  payment: JobPaymentChoice;
  onlinePayments: boolean;
  /** Ora aggiornata ogni minuto dalla scheda (docs/changelog/2026-11-13-annullare-pagina-aperta.md). */
  now: Date;
  /** Telefono, email e sede di chi esegue il lavoro, letti aprendo la finestra (docs/changelog/2026-12-23-ripensamento-14-giorni-accettazione.md). */
  seller?: QuoteSellerContacts | null;
  /** Richiesta della fattura, chiesta qui e non prima di decidere (05/11/2026). */
  children?: ReactNode;
}) {
  const hasPrice = priceTotals.totalMinEurCents > 0 || priceTotals.totalMaxEurCents > 0;
  const priceText = hasPrice ? formatServicePriceRange(priceTotals.totalMinEurCents, priceTotals.totalMaxEurCents) : null;
  const executor = quote.executor ?? null;
  const isPrivate = quote.professionalKind === "PRIVATE";
  const split = paymentSplit(payment, priceTotals, quote.depositPercent);
  const online = onlinePayments && paymentChoiceIsOnline(payment) && !!split && split.nowEurCents > 0;
  // Tappe tra acconto e saldo, solo con "tutto online" (docs/changelog/2026-12-10-lavori-pagamento-a-tappe.md).
  const stageAmounts = payment === "ONLINE" && split ? stageAmountsEurCents(priceTotals.totalMinEurCents, quote.stagePercents ?? []) : [];
  const stagesTotal = stageAmounts.reduce((sum, cents) => sum + cents, 0);
  const restSplit = split ? { ...split, restMinEurCents: Math.max(0, split.restMinEurCents - stagesTotal), restMaxEurCents: Math.max(0, split.restMaxEurCents - stagesTotal) } : null;
  // Con il ripensamento di 14 giorni, che parte da "Accetta", l'acconto torna sempre
  // (docs/changelog/2026-12-23-ripensamento-14-giorni-soldi.md).
  const withdrawalUntil = quote.withdrawalApplies ? withdrawalEnd(now) : null;
  const cancelTerms = cancellationTerms({
    phase: cancellationPhase(quote.estimatedStartDate, quote.estimatedEndDate, quote.cancellationNoticeHours, now, withdrawalUntil),
    start: quote.estimatedStartDate,
    hours: quote.cancellationNoticeHours,
    money: offerCancellationMoney({
      online,
      keepsDeposit: quote.lateCancelKeepsDeposit,
      nowEurCents: split?.nowEurCents,
      full: split?.restMaxEurCents === 0,
      priceMinEurCents: priceTotals.totalMinEurCents,
      depositPercent: quote.depositPercent,
    }),
    withdrawalUntil,
    now,
    stage: "offer",
    audience: "client",
  });
  const taxNote = quotePriceTaxNote(quote.chargesVat ?? null);
  // Una riga del riquadro: cosa e cifra sulla stessa riga, la spiegazione
  // sotto a tutta larghezza. Prima la colonna del testo si stringeva fino a
  // una lettera per riga (collaudo dell'08/11/2026, E6-01), poi la cifra
  // scendeva da sola sotto la spiegazione (18/11/2026).
  const line = (label: string, hint: string | null, amount: string, strong = false) => (
    <YStack gap={2}>
      <XStack justifyContent="space-between" alignItems="baseline" gap="3">
        <Text fontSize={16} fontWeight={strong ? "700" : "400"} color={brand.grafite} flexShrink={1} minWidth={0}>
          {label}
        </Text>
        <Text fontSize={strong ? 24 : 18} fontWeight="800" color={strong ? brand.cianografiaScuro : brand.grafite} whiteSpace="nowrap" flexShrink={0}>
          {amount}
        </Text>
      </XStack>
      {hint ? (
        <Text fontSize={13} color={brand.grafite70}>
          {hint}
        </Text>
      ) : null}
    </YStack>
  );
  return (
    <YStack gap="3">
      {/* Quanto paghi ora e quanto dopo, in cifre (05/11/2026): prima si leggeva solo "acconto del 20%". */}
      {hasPrice && priceText ? (
        <YStack gap="2" borderRadius="3" padding="3" backgroundColor="white" borderWidth={2} borderColor={split ? brand.cianografiaPieno : brand.filetto} data-testid="quote-accept-amounts">
          {split ? (
            <>
              {line(
                "Paghi ora, con la carta",
                // "Tutto online" con la forbice: adesso il minimo (docs/changelog/2026-11-13-tutto-online-forbice.md).
                split.nowIsMinimum
                  ? "Il prezzo più basso"
                  : split.restMaxEurCents > 0
                    ? "Acconto"
                    : split.restIsRange
                      ? "Il prezzo massimo: se costa meno, la differenza ti torna sulla carta"
                      : "Tutto il prezzo",
                formatEurCents(split.nowEurCents),
                true,
              )}
              {stageAmounts.map((cents, i) => (
                <YStack key={i} data-testid="quote-accept-stage">
                  {line(`Tappa ${i + 1}, durante il lavoro`, "Quando la confermi, o 48 ore dopo \"Tappa finita\", sulla stessa carta", formatEurCents(cents))}
                </YStack>
              ))}
              {/* Acconto con la carta e resto diretto: la riga sta subito sotto l'acconto, l'unica cifra a
                  cui si riferisce, e dice che il resto non passa dal sito. In fondo al riquadro sembrava
                  valere per tutto il prezzo (prova con chi non conosce il sito, 17/12/2026). */}
              {!split.restOnline ? (
                <YStack gap={2} alignItems="flex-start" data-testid="quote-accept-deposit-note">
                  <Text fontSize={13} color={brand.grafite70}>
                    {ONLINE_DEPOSIT_NOTE}
                  </Text>
                  <OnlinePaymentHowLink />
                </YStack>
              ) : null}
              {split.restMaxEurCents > 0 && restSplit
                ? line(
                    "A lavoro finito",
                    // Il saldo online parte da solo: prima lo diceva solo la pagina di Stripe (docs/changelog/2026-11-08-prova-persone-simulate.md).
                    // Chi fissa la cifra e quando parte l'addebito (docs/changelog/2026-12-17-scritte-pagamenti-chiare.md).
                    split.restOnline
                      ? quoteAutoBalanceHint(split, priceTotals)
                      : split.nowIsMinimum
                        ? "Solo se il prezzo finale è più alto, direttamente al professionista"
                        : "Direttamente al professionista",
                    quotePaymentRestText(restSplit),
                  )
                : null}
            </>
          ) : (
            <Text fontSize={16} fontWeight="700" color={brand.grafite}>
              Paghi a lavoro finito, direttamente al professionista
            </Text>
          )}
          <XStack justifyContent="space-between" alignItems="baseline" gap="3" borderTopWidth={1} borderTopColor={brand.filetto} paddingTop="2">
            <Text fontSize={16} color={brand.grafite}>
              Prezzo <Text fontSize={13} color={brand.grafite70}>· {taxNote}</Text>
            </Text>
            <Text fontSize={16} fontWeight="800" color={brand.grafite} whiteSpace="nowrap">
              {priceText}
            </Text>
          </XStack>
          {/* Il cliente non paga nulla al sito: detto accanto al prezzo, dove nasce il dubbio
              (docs/changelog/2026-12-16-imparato-dai-siti-simili.md; Termini, punto 5). */}
          <Text fontSize={13} color={brand.grafite70} data-testid="quote-accept-no-fees">
            {CLIENT_NO_EXTRA_COST_NOTE}
          </Text>
          {/* Una volta sola, dentro il riquadro delle cifre: prima la stessa frase compariva tre volte. */}
          {/* Tutto con la carta: la riga vale per tutto il riquadro (Luca, 17/12/2026,
              docs/changelog/2026-12-17-pagamento-protetto-limiti.md). Dice chi riceve i soldi, quando e
              a quale condizione; sotto, "Come funziona" porta alla spiegazione completa (il nome di prima
              è stato tolto: docs/changelog/2026-12-17-percentuali-e-sette-giorni.md). */}
          {split && split.restOnline ? (
            <YStack gap={2} alignItems="flex-start" data-testid="quote-accept-online-note">
              <Text fontSize={13} color={brand.grafite70}>
                {split.restMaxEurCents === 0 ? `${UPFRONT_PAYMENT_LEAD} ` : ""}
                {ONLINE_PAYMENT_NOTE}
              </Text>
              <OnlinePaymentHowLink />
            </YStack>
          ) : null}
        </YStack>
      ) : (
        <Text fontSize={16} fontWeight="700" color={brand.grafite}>
          {COMPARE_PAYMENT_TITLE[payment]}
        </Text>
      )}
      {/* Le righe da sapere prima dell'impegno, una per argomento. Preavviso e
          acconto (decisioni di Luca dell'11/11,
          docs/changelog/2026-11-11-rosso-solo-errori.md): rosso solo per gli
          errori; ocra per l'acconto non rimborsabile. Frasi da una sola fonte,
          anche a fascia già iniziata (docs/changelog/2026-11-13-annullare-una-fonte.md). */}
      <YStack gap="2">
        {/* Prima di accettare, in vista: i 14 giorni per ripensarci (docs/changelog/2026-12-23-ripensamento-14-giorni-accettazione.md). */}
        {withdrawalUntil ? (
          <Text fontSize={15} color={brand.grafite} data-testid="quote-accept-withdrawal">
            {withdrawalRightLine(withdrawalUntil, needsEarlyStartRequest(quote.estimatedStartDate, withdrawalUntil))}{" "}
            <InfoTip label="come ripensarci" title="Se ci ripensi" moreHref="/termini#recesso" moreLabel="Regole e modulo" testId="info-ripensamento">
              {withdrawalHowText(paymentChoiceIsOnline(payment))}
            </InfoTip>
          </Text>
        ) : null}
        <CancellationTermsLines terms={cancelTerms} noticeSize={15} moneySize={15} testId="quote-accept-cancel" />
        {/* Lavoro ricorrente: le visite dopo la prima si pagano come questa (decisione di Luca del 09/11, docs/changelog/2026-11-09-lavori-ricorrenti.md). */}
        {quote.repeatEvery ? (
          <Text fontSize={15} color={brand.grafite} data-testid="quote-accept-recurring">
            <Text fontWeight="700">{recurringSummary(quote.repeatEvery)}.</Text>{" "}
            {paymentChoiceIsOnline(payment) ? "Le visite dopo la prima le paghi a visita terminata, con la stessa carta." : "Le visite dopo la prima le paghi a visita terminata, al professionista."} Puoi saltarne una o
            interrompere quando vuoi.
          </Text>
        ) : null}
        <Text fontSize={15} color={brand.grafite}>
          Accettando, {quote.businessName} vedrà il tuo telefono e l&apos;indirizzo del lavoro.
        </Text>
        {/* Chi esegue il lavoro e recesso (collaudo M-02): il contratto è con il professionista. Per il privato la riga breve, il resto nella pagina del recesso. */}
        <Text fontSize={13} color={brand.grafite70}>
          {executor
            ? `Esegue il lavoro: ${executor.name}${executor.vatNumber ? ` · P.IVA ${executor.vatNumber}` : ""}${executor.seat ? ` · sede a ${executor.seat}` : ""}. `
            : isPrivate
              ? `${TRADER_STATUS_COPY.PRIVATE.short} `
              : ""}
          <Link href="/termini#recesso" target="_blank" style={{ color: brand.cianografiaScuro, fontWeight: 600 }}>
            Recesso e annullamento
          </Link>
        </Text>
        {seller ? (
          <Text fontSize={13} color={brand.grafite70} data-testid="quote-accept-seller">
            {`Contatti di ${seller.name}: `}
            {[seller.address && seller.address !== executor?.seat ? `sede ${seller.address}` : null, seller.phone ? `telefono ${formatPhoneForDisplay(seller.phone)}` : null, seller.email ? `email ${seller.email}` : null].filter(Boolean).join(" · ")}
          </Text>
        ) : null}
      </YStack>
      {children}
    </YStack>
  );
}
