"use client";

import Link from "next/link";
import { CLIENT_PHONE_CONFIRM_INVITE } from "@professionisti/shared";
import { Icon, Text, XStack, brand } from "@professionisti/ui";
import { useWhatsAppStatus } from "@/lib/useWhatsAppStatus";

/**
 * Invito al cliente con una richiesta aperta a confermare il telefono
 * (scelta di Luca del 16/12/2026, docs/changelog/2026-12-16-telefono-confermato.md):
 * i professionisti vedono "Telefono confermato" sulla sua richiesta. Solo con
 * WhatsApp acceso sul sito e numero non ancora confermato; porta alla scheda
 * WhatsApp di Notifiche, dove si conferma con il codice. Mai obbligatorio.
 */
export function PhoneConfirmInvite({ token }: { token: string }) {
  const status = useWhatsAppStatus(token);
  if (!status?.available || status.verified) return null;
  return (
    <Link href="/account/notifiche#whatsapp" className="whatsapp-reminder-link" data-testid="phone-confirm-invite">
      <XStack alignItems="flex-start" gap="2">
        <span style={{ display: "inline-flex", marginTop: 3, flexShrink: 0 }}>
          <Icon name="phone" size={16} color={brand.cianografiaScuro} />
        </span>
        {/* Sottolineata: senza, non si capiva che si può toccare (prova con chi non conosce il sito, 17/12/2026). */}
        <Text fontSize={16} fontWeight="600" color={brand.cianografiaScuro} textDecorationLine="underline">
          {CLIENT_PHONE_CONFIRM_INVITE}
        </Text>
      </XStack>
    </Link>
  );
}
