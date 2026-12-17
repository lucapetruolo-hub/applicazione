"use client";

import { PROTECTED_PAYMENT_HREF, PROTECTED_PAYMENT_LABEL, PROTECTED_PAYMENT_NOTE, PROTECTED_PAYMENT_PRO_NOTE } from "@professionisti/shared";
import { Icon, Text, XStack, YStack, brand } from "@professionisti/ui";

/**
 * Etichetta "Pagamento protetto" sui preventivi che il cliente può pagare
 * online (scelta di Luca del 17/12/2026, docs/changelog/2026-12-17-pagamento-protetto.md):
 * toccandola si apre la spiegazione completa in /problemi-e-rimborsi, in una
 * nuova scheda per non perdere il preventivo aperto. Sotto, una riga sola che
 * dice cosa vuol dire. Mai "garanzia" né una cifra.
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

export function ProtectedPayment() {
  return (
    <YStack gap={2} alignItems="flex-start">
      <ProtectedPaymentLink />
      <Text fontSize={13} color={brand.grafite70} data-testid="pagamento-protetto-riga">
        {PROTECTED_PAYMENT_NOTE}
      </Text>
    </YStack>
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
