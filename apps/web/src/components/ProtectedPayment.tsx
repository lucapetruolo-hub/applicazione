"use client";

import { PROTECTED_PAYMENT_HREF, PROTECTED_PAYMENT_LABEL, PROTECTED_PAYMENT_PRO_NOTE } from "@professionisti/shared";
import { Icon, Text, XStack, brand } from "@professionisti/ui";

/**
 * Bollino "Pagamento protetto" accanto al modo "con la carta" dei preventivi
 * che il cliente può pagare online (scelta di Luca del 17/12/2026,
 * docs/changelog/2026-12-17-pagamento-protetto.md): toccandolo si apre la
 * spiegazione completa in /problemi-e-rimborsi, in una nuova scheda per non
 * perdere il preventivo aperto. Sta sempre accanto al modo a cui si
 * riferisce, mai sotto l'elenco dei modi
 * (docs/changelog/2026-12-17-pagamento-protetto-limiti.md). Mai "garanzia" né
 * una cifra.
 */
export function ProtectedPaymentLink({ className }: { className?: string }) {
  return (
    <a
      href={PROTECTED_PAYMENT_HREF}
      target="_blank"
      rel="noopener"
      className={className ?? "protected-payment-link"}
      data-testid="pagamento-protetto"
      // Comincia con la scritta che si vede (axe label-content-name-mismatch).
      aria-label={`${PROTECTED_PAYMENT_LABEL}: come funziona, si apre in una nuova scheda`}
    >
      <Icon name="shield-check" size={14} color={brand.verificato} strokeWidth={2.4} />
      <span>{PROTECTED_PAYMENT_LABEL}</span>
    </a>
  );
}

/**
 * La stessa cosa detta al professionista, dove attiva i pagamenti online, dove
 * sceglie come farsi pagare nel preventivo e in "Per i professionisti": un
 * fatto (cosa vedono i clienti), senza promettere più lavori.
 */
export function ProtectedPaymentProNote({ fontSize = 14 }: { fontSize?: number }) {
  return (
    <XStack gap={6} alignItems="flex-start" data-testid="pagamento-protetto-pro">
      <span style={{ display: "inline-flex", marginTop: 3, flexShrink: 0 }}>
        <Icon name="shield-check" size={14} color={brand.verificato} strokeWidth={2.4} />
      </span>
      <Text fontSize={fontSize} color={brand.grafite70} flex={1} minWidth={0}>
        {PROTECTED_PAYMENT_PRO_NOTE}
      </Text>
    </XStack>
  );
}
