"use client";

import { ONLINE_PAYMENT_HOW_HREF, ONLINE_PAYMENT_HOW_LABEL, ONLINE_PAYMENT_PRO_NOTE } from "@professionisti/shared";
import { Icon, Text, XStack, brand } from "@professionisti/ui";

/**
 * Simbolo con "Come funziona" accanto ai modi di pagare con la carta dei
 * preventivi: toccandolo si apre la spiegazione completa in
 * /problemi-e-rimborsi, in una nuova scheda per non perdere il preventivo
 * aperto. Sta sempre accanto al modo a cui si riferisce, mai sotto l'elenco
 * dei modi (docs/changelog/2026-12-17-pagamento-protetto-limiti.md). Fino al
 * 17/12/2026 diceva "Pagamento protetto": Luca ha tolto il nome da tutto il
 * sito, restano due parole di solo fatto
 * (docs/changelog/2026-12-17-percentuali-e-sette-giorni.md). Il simbolo è la
 * "i" di informazioni: lo scudo faceva pensare a una protezione senza dirla
 * (lettura a freddo e Luca, 17/12/2026,
 * docs/changelog/2026-12-17-scritte-pagamenti-terzo-giro.md).
 */
export function OnlinePaymentHowLink({ className }: { className?: string }) {
  return (
    <a
      href={ONLINE_PAYMENT_HOW_HREF}
      target="_blank"
      rel="noopener"
      className={className ?? "online-payment-how-link"}
      data-testid="pagamento-come-funziona"
      // Comincia con la scritta che si vede (axe label-content-name-mismatch).
      aria-label={`${ONLINE_PAYMENT_HOW_LABEL} il pagamento online, si apre in una nuova scheda`}
    >
      <Icon name="info" size={14} color={brand.verificato} strokeWidth={2.4} />
      <span>{ONLINE_PAYMENT_HOW_LABEL}</span>
    </a>
  );
}

/**
 * La stessa cosa detta al professionista, dove attiva i pagamenti online, dove
 * sceglie come farsi pagare nel preventivo e in "Per i professionisti": un
 * fatto (quando riceve i soldi, acconto compreso), senza promettere più lavori.
 */
export function OnlinePaymentProNote({ fontSize = 14 }: { fontSize?: number }) {
  return (
    <XStack gap={6} alignItems="flex-start" data-testid="pagamento-online-pro">
      <span style={{ display: "inline-flex", marginTop: 3, flexShrink: 0 }}>
        <Icon name="info" size={14} color={brand.verificato} strokeWidth={2.4} />
      </span>
      <Text fontSize={fontSize} color={brand.grafite70} flex={1} minWidth={0}>
        {ONLINE_PAYMENT_PRO_NOTE}
      </Text>
    </XStack>
  );
}
