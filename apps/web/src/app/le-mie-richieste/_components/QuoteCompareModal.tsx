"use client";

import { useMinuteClock } from "@/lib/useMinuteClock";
import { useEffect, useRef, useState } from "react";
import type { ClientGuidedRequest } from "@professionisti/api-client";
import { cancellationPhase, cancellationTerms, formatEurRange, paymentChoiceIsOnline, ONLINE_PAYMENT_NOTE, quoteComparisonHighlights, quotePaymentShortLine, quotePriceTotals, type JobPaymentChoice, withdrawalEnd, offerCancellationMoney } from "@professionisti/shared";
import { Avatar, Badge, BADGE_INFO, Icon, InfoTip, Text, XStack, YStack, brand } from "@professionisti/ui";
import { closeOnBackdrop } from "@/lib/closeOnBackdrop";
import { COMPARE_PAYMENT_TITLE, selectablePaymentChoices } from "@/components/PaymentChoice";
import { OnlinePaymentHowLink } from "@/components/OnlinePaymentHow";
import { formatQuoteDateRange } from "./QuoteCard";

/**
 * Confronto dei preventivi fianco a fianco (docs/changelog/2026-11-08-confronto-preventivi.md):
 * una tabella vera (intestazioni di riga e di colonna per il lettore di
 * schermo) con prezzo, data, pagamento, preavviso, recensioni, verifica e
 * voci. "Vedi e accetta" chiude e porta al preventivo: si accetta sempre dal
 * percorso di sempre, mai da qui.
 */

type Quote = ClientGuidedRequest["quotes"][number];
type SentTo = ClientGuidedRequest["sentTo"][number];

/**
 * "Come funziona" accanto ai modi con la carta, mai sotto l'elenco dei modi:
 * lì sembrava del pagamento diretto (Luca, 17/12/2026,
 * docs/changelog/2026-12-17-pagamento-protetto-limiti.md).
 */
function onlineHowLink(choice: JobPaymentChoice) {
  return paymentChoiceIsOnline(choice) ? (
    <>
      {" "}
      <OnlinePaymentHowLink className="quote-compare-tag quote-compare-tag--link" />
    </>
  ) : null;
}

/**
 * Sotto i modi con la carta, quanto si paga subito in euro, come nella scheda
 * del preventivo: nel confronto mancava proprio la cifra da confrontare (prova
 * alla cieca e Luca, 20/12/2026, docs/changelog/2026-12-20-scritte-pagamenti-quarto-giro.md).
 */
function payNowLine(choice: JobPaymentChoice, quote: Quote) {
  const line = quotePaymentShortLine(choice, quotePriceTotals(quote.items), quote.depositPercent);
  return line ? (
    <span className="quote-compare-note" data-testid="confronto-acconto">
      {line}
    </span>
  ) : null;
}

/**
 * La "i" della riga "Verificato": le stesse parole del fumetto del bollino
 * (`BADGE_INFO.verified`), più cosa vuol dire "Non ancora".
 */
const VERIFIED_ROW_INFO = `"Verificato": ${BADGE_INFO.verified.text.charAt(0).toLowerCase()}${BADGE_INFO.verified.text.slice(1)} "Non ancora": non l'ha ancora fatto. ${BADGE_INFO.verified.note ?? ""}`.trim();

export function QuoteCompareModal({
  quotes,
  sentTo,
  onlineAvailable,
  onPick,
  onClose,
}: {
  quotes: readonly Quote[];
  sentTo: readonly SentTo[];
  onlineAvailable: boolean;
  onPick: (quoteId: string) => void;
  onClose: () => void;
}) {
  // Ora aggiornata ogni minuto: le frasi su annullare cambiano da sole (docs/changelog/2026-11-13-annullare-pagina-aperta.md).
  const now = useMinuteClock();
  const closeRef = useRef<HTMLButtonElement>(null);
  // La tabella è più larga della finestra (da telefono già con due preventivi): la riga "Scorri di lato"
  // e una sfumatura sul bordo destro lo dicono, finché resta qualcosa da vedere. Prima la riga c'era solo
  // con tre preventivi e la seconda colonna tagliata sembrava un errore (prova alla cieca e Luca, 20/12/2026).
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scroll, setScroll] = useState({ wide: false, more: false });
  const { cheapestId, soonestId } = quoteComparisonHighlights(quotes);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const update = () => {
      const wide = el.scrollWidth - el.clientWidth > 8;
      const more = el.scrollWidth - el.clientWidth - el.scrollLeft > 8;
      setScroll((prev) => (prev.wide === wide && prev.more === more ? prev : { wide, more }));
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => {
      el.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, [quotes.length]);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    function handleKeyDown(e: KeyboardEvent) {
      // Con la "i" di "Verificato" aperta, Esc chiude solo il fumetto: il confronto resta aperto.
      if (e.key === "Escape" && !document.querySelector(".info-tip-pop")) onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, [onClose]);

  const verified = (q: Quote) => sentTo.find((p) => p.id === q.professionalProfileId)?.verified ?? false;

  return (
    <div role="presentation" className="quote-compare-overlay" onClick={closeOnBackdrop(onClose)}>
      <div role="dialog" aria-modal="true" aria-labelledby="quote-compare-title" className="quote-compare-dialog">
        <XStack justifyContent="space-between" alignItems="center" gap="$3" paddingBottom="$3">
          <Text id="quote-compare-title" render="h2" fontFamily="$heading" fontWeight="800" fontSize={20} color={brand.inchiostro} margin={0}>
            Confronta i preventivi
          </Text>
          <button ref={closeRef} type="button" className="quote-compare-close" onClick={onClose} aria-label="Chiudi il confronto">
            <Icon name="x" size={20} color={brand.grafite} />
          </button>
        </XStack>

        {scroll.wide ? (
          // Con il numero: "tutti" non diceva quanti ce ne sono oltre il bordo (Luca, 20/12/2026,
          // docs/changelog/2026-12-20-scritte-pagamenti-quinto-giro.md).
          <p className="quote-compare-swipe" data-testid="confronto-scorri">
            Scorri di lato per vederli tutti e {quotes.length}
          </p>
        ) : null}
        <div className={scroll.more ? "quote-compare-wrap has-more" : "quote-compare-wrap"}>
        {/* Si scorre di lato quando la tabella è più larga della finestra: raggiungibile col Tab per scorrerla con le frecce (WCAG 2.1.1, axe scrollable-region-focusable). */}
        {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
        <div ref={scrollRef} className="quote-compare-scroll" role="region" aria-label="Tabella dei preventivi" tabIndex={0}>
          <table className="quote-compare">
            <thead>
              <tr>
                <td className="quote-compare-corner" />
                {quotes.map((q) => (
                  <th key={q.id} scope="col">
                    <span className="quote-compare-pro">
                      <Avatar name={q.businessName} imageUrl={q.imageUrl} size={40} />
                      <span className="quote-compare-name">{q.businessName}</span>
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Prezzo</th>
                {quotes.map((q) => {
                  const t = quotePriceTotals(q.items);
                  return (
                    <td key={q.id}>
                      <span className="quote-compare-big">{t.totalMinEurCents > 0 || t.totalMaxEurCents > 0 ? formatEurRange(t.totalMinEurCents || null, t.totalMaxEurCents || null) : "Da definire"}</span>
                      {q.id === cheapestId ? <span className="quote-compare-tag">Prezzo più basso</span> : null}
                    </td>
                  );
                })}
              </tr>
              <tr>
                <th scope="row">Quando</th>
                {quotes.map((q) => (
                  <td key={q.id}>
                    {formatQuoteDateRange(q.estimatedStartDate, q.estimatedEndDate)}
                    {q.status === "MODIFICATION_REQUESTED" ? <span className="quote-compare-note">Hai proposto un&apos;altra data</span> : null}
                    {q.id === soonestId ? <span className="quote-compare-tag">Data più vicina</span> : null}
                  </td>
                ))}
              </tr>
              <tr>
                <th scope="row">Pagamento</th>
                {quotes.map((q) => {
                  const choices = selectablePaymentChoices(q.paymentOptions, onlineAvailable);
                  return (
                    <td key={q.id}>
                      {choices.length === 0 ? (
                        "Da accordare in chat"
                      ) : choices.length === 1 ? (
                        <>
                          {COMPARE_PAYMENT_TITLE[choices[0]!]}
                          {payNowLine(choices[0]!, q)}
                          {onlineHowLink(choices[0]!)}
                        </>
                      ) : (
                        <ul className="quote-compare-list">
                          {choices.map((c) => (
                            <li key={c}>
                              {COMPARE_PAYMENT_TITLE[c]}
                              {payNowLine(c, q)}
                              {onlineHowLink(c)}
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                  );
                })}
              </tr>
              <tr>
                <th scope="row">Se annulli</th>
                {/* Anche cosa succede all'acconto: è una differenza vera tra due preventivi
                    (tabella dei casi, docs/changelog/2026-11-13-annullare-una-fonte.md). */}
                {quotes.map((q) => {
                  const onlineOffered = selectablePaymentChoices(q.paymentOptions, onlineAvailable).some(paymentChoiceIsOnline);
                  const start = q.status === "MODIFICATION_REQUESTED" && q.clientProposedDate ? q.clientProposedDate : q.estimatedStartDate;
                  const end = q.status === "MODIFICATION_REQUESTED" && q.clientProposedDate ? q.clientProposedEndDate : q.estimatedEndDate;
                  const withdrawalUntil = q.withdrawalApplies ? withdrawalEnd(now) : null;
                  const terms = cancellationTerms({
                    phase: cancellationPhase(start, end, q.cancellationNoticeHours, now, withdrawalUntil),
                    start,
                    hours: q.cancellationNoticeHours,
                    money: offerCancellationMoney({ online: onlineOffered, keepsDeposit: q.lateCancelKeepsDeposit, priceMinEurCents: quotePriceTotals(q.items).totalMinEurCents, depositPercent: q.depositPercent }),
                    withdrawalUntil,
                    now,
                    stage: "offer",
                    audience: "client",
                    onlineIsOption: onlineOffered,
                  });
                  return (
                    <td key={q.id}>
                      {terms.notice?.text ?? "Data passata"}
                      {terms.money ? (
                        <span className="quote-compare-note" style={terms.money.tone === "warning" ? { color: brand.ottoneScuro, fontWeight: 600 } : undefined}>
                          {terms.money.text}
                        </span>
                      ) : null}
                    </td>
                  );
                })}
              </tr>
              <tr>
                <th scope="row">Recensioni</th>
                {quotes.map((q) => (
                  <td key={q.id}>
                    {q.reviews && q.reviews.count > 0 && q.reviews.rating != null ? (
                      <span className="quote-compare-rating">
                        <Icon name="star" size={14} color={brand.ottone} />
                        {q.reviews.rating.toLocaleString("it-IT", { maximumFractionDigits: 1 })} ({q.reviews.count})
                      </span>
                    ) : (
                      "Ancora nessuna"
                    )}
                  </td>
                ))}
              </tr>
              <tr>
                {/* Cosa vuol dire il bollino, con le parole del bollino stesso: "Non ancora" da solo sembrava un
                    giudizio sul professionista (prova alla cieca e Luca, 20/12/2026). */}
                <th scope="row">
                  Verificato{" "}
                  <InfoTip label="cosa vuol dire Verificato" title={BADGE_INFO.verified.title} testId="info-verificato">
                    {VERIFIED_ROW_INFO}
                  </InfoTip>
                </th>
                {quotes.map((q) => (
                  <td key={q.id}>{verified(q) ? <Badge variant="verificato">Verificato</Badge> : "Non ancora"}</td>
                ))}
              </tr>
              <tr>
                <th scope="row">Voci</th>
                {quotes.map((q) => (
                  <td key={q.id}>
                    <ul className="quote-compare-list">
                      {q.items.map((it) => (
                        <li key={it.id}>
                          {it.name}
                          {it.priceMinEurCents != null || it.priceMaxEurCents != null ? <span className="quote-compare-muted"> · {formatEurRange(it.priceMinEurCents, it.priceMaxEurCents)}</span> : null}
                        </li>
                      ))}
                    </ul>
                    {q.notes ? <span className="quote-compare-note">“{q.notes}”</span> : null}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="quote-compare-corner" />
                {quotes.map((q) => (
                  <td key={q.id}>
                    <button type="button" className="quote-compare-pick" onClick={() => onPick(q.id)} aria-label={`Vedi e accetta il preventivo di ${q.businessName}`}>
                      Vedi e accetta
                    </button>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
        </div>
        <YStack paddingTop="$3">
          <Text fontSize={13} color={brand.grafite70}>
            Prezzi e date sono scritti da ciascun professionista.
          </Text>
          {/* Una riga sola per tutta la tabella, non una per colonna. */}
          {quotes.some((q) => selectablePaymentChoices(q.paymentOptions, onlineAvailable).some(paymentChoiceIsOnline)) ? (
            <Text fontSize={13} color={brand.grafite70} data-testid="confronto-pagamento-online-riga">
              Con la carta: {ONLINE_PAYMENT_NOTE.charAt(0).toLowerCase() + ONLINE_PAYMENT_NOTE.slice(1)}
            </Text>
          ) : null}
        </YStack>
      </div>
    </div>
  );
}
