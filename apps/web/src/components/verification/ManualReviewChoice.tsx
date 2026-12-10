"use client";

import { useState } from "react";
import { MANUAL_REVIEW_TIME } from "@professionisti/shared";
import { Button, Icon, Text, XStack, brand } from "@professionisti/ui";

/**
 * Alternativa al selfie, come Airbnb (docs/changelog/2026-12-10-verifica-a-mano.md):
 * il primo tocco spiega cosa succede e che ci vuole più tempo, il secondo
 * avvia. Niente casella del consenso: il volto non lo confronta nessun programma.
 */
export function ManualReviewChoice({ starting, disabled, onStart }: { starting: boolean; disabled: boolean; onStart: () => void }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button type="button" className="manual-review-link" onClick={() => setOpen(true)} aria-expanded={false}>
        Preferisco un controllo a mano, senza riconoscimento del volto
        <style>{`.manual-review-link{align-self:flex-start;background:none;border:0;padding:4px 0;font:inherit;font-size:16px;font-weight:700;color:${brand.cianografiaScuro};text-decoration:underline;text-underline-offset:3px;cursor:pointer;text-align:left}.manual-review-link:focus-visible{outline:2px solid ${brand.cianografia};outline-offset:2px;border-radius:4px}`}</style>
      </button>
    );
  }
  return (
    <div role="region" aria-label="Controllo a mano" style={{ display: "flex", flexDirection: "column", gap: 12, padding: 16, borderRadius: 20, background: brand.gesso, width: "100%", boxSizing: "border-box", textAlign: "left" }}>
      <Text fontWeight="700" color={brand.grafite}>
        Controllo a mano
      </Text>
      <Text fontSize={16} color={brand.grafite70}>
        Al posto del selfie carichi il documento e una tua foto con il documento in mano. Le guarda una persona del nostro team, senza nessun
        riconoscimento automatico del volto.
      </Text>
      <XStack gap="2" alignItems="flex-start">
        <span style={{ display: "inline-flex", paddingTop: 2, flexShrink: 0 }}>
          <Icon name="clock" size={18} color={brand.grafite} />
        </span>
        <Text fontSize={16} fontWeight="600" color={brand.grafite} flex={1}>
          Ci vuole più tempo: {MANUAL_REVIEW_TIME}, invece di pochi minuti. Fino ad allora non puoi inviare preventivi.
        </Text>
      </XStack>
      <XStack gap="3" flexWrap="wrap">
        <Button variant="secondary" disabled={starting || disabled} onPress={onStart}>
          {starting ? "Apertura…" : "Continua con il controllo a mano"}
        </Button>
        <Button variant="ghost" disabled={starting} onPress={() => setOpen(false)}>
          Faccio il selfie
        </Button>
      </XStack>
    </div>
  );
}
