"use client";

import { useState, useRef } from "react";
import { useDialogFocus } from "@/lib/useDialogFocus";
import { Button, InfoTip, Text, XStack, YStack, brand } from "@professionisti/ui";
import { formatEurCents } from "@professionisti/shared";
import { closeOnBackdrop } from "@/lib/closeOnBackdrop";
import { ButtonWaitBar } from "@/components/WaitBar";

/**
 * Conferma del cliente che il lavoro è davvero terminato dal suo lato
 * (richiesta esplicita dell'utente: "servono i completed da entrambi"). Solo
 * la conferma: note e foto tolte (docs/CHANGELOG.md §340, decisione
 * dell'utente) perché le leggeva solo l'admin e subito dopo la recensione
 * chiede di nuovo testo e foto. Per un problema c'è "Segnala un problema".
 * Col pagamento diretto la conferma vale anche come "ho pagato"
 * (`JobPaymentsService.confirmDirect`): lo diciamo in mezza riga.
 */
export function ClientCompleteModal({
  directPayment,
  paidOnlineEurCents = 0,
  interrupted = false,
  onClose,
  onConfirm,
}: {
  directPayment: boolean;
  /** Pagato finora con la carta, già tolti i rimborsi (scelta di Luca del 20/12/2026: chi conferma vede quanto ha pagato). */
  paidOnlineEurCents?: number;
  /** Chiuso con "Interrompi il lavoro": non diciamo "finito" (giro delle novità del 17/12/2026). */
  interrupted?: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Fuoco dentro, Tab chiuso nella finestra, Esc chiude, fuoco restituito alla chiusura (lib/useDialogFocus.ts).
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(dialogRef, onClose);

  async function handleSubmit() {
    setError(null);
    setIsSaving(true);
    try {
      await onConfirm();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Errore imprevisto, riprova.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div
      role="presentation"
      onClick={closeOnBackdrop(onClose)}
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: "rgba(20,24,30,0.55)",
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "center",
        zIndex: 1000,
        padding: 16,
        overflowY: "auto",
      }}
    >
      <YStack
        ref={dialogRef as never} role="dialog"
        aria-modal
        aria-label={interrupted ? "Lavoro interrotto" : "Lavoro terminato"}
        width="100%"
        maxWidth={480}
        backgroundColor={brand.calce}
        borderRadius="3"
        borderWidth={1}
        borderColor={brand.filetto}
        padding="5"
        gap="4"
        marginVertical="6"
      >
        <YStack gap="2">
          <Text fontFamily="heading" fontWeight="800" fontSize="6" color={brand.grafite}>
            {interrupted ? "Il lavoro interrotto va bene così?" : "Il lavoro è finito e va bene?"}
          </Text>
          {/* Poche parole e in positivo (docs/changelog/2026-11-19-conferma-lavoro-terminato-semplice.md):
              "C'è un problema" sta già accanto a "Lavoro terminato" sulla scheda. Dal 20/12/2026 (scelta di Luca,
              docs/changelog/2026-12-20-spiegazioni-nella-i-gruppo-2.md) il rimborso che non c'è più è sempre scritto:
              sono soldi, non va dietro "Scopri di più" né nella "i". */}
          <Text fontSize={16} color={brand.grafite70}>
            {directPayment
              ? "Confermando dici anche di aver pagato il professionista. Poi puoi lasciare una recensione."
              : paidOnlineEurCents > 0
                ? `Con la carta finora hai pagato ${formatEurCents(paidOnlineEurCents)}. Subito dopo puoi lasciare una recensione.`
                : "Subito dopo puoi lasciare una recensione, anche con foto."}
          </Text>
          <Text fontSize={16} color={brand.grafite} data-riga-breve>
            {/* Con il pagamento diretto il sito non ha mai i soldi: "non può più rimborsare" faceva pensare il
                contrario (prova alla cieca del 20/12/2026). */}
            {directPayment
              ? "Confermando accetti il lavoro. Se qualcosa non va, non confermare."
              : "Confermando accetti il lavoro: dopo, il sito non può più rimborsare. Se qualcosa non va, non confermare."}{" "}
            <InfoTip label="cosa fare se qualcosa non va" title="Se qualcosa non va" testId="info-conferma-lavoro">
              {/* La chat non ferma i 7 giorni dopo cui il lavoro conta come terminato: li ferma solo "C'è un problema"
                  (COMPLETION_AUTO_CLOSE_DAYS = BAD_WORK_REPORT_DAYS, completion-deadline.service.ts). */}
              Chiudi con Annulla: il lavoro non si cancella. Poi premi “C’è un problema” sulla scheda, entro 7 giorni dall’orario di fine
              del lavoro (o da quando il professionista lo segna come terminato, se succede dopo): se non confermi e non segnali nulla, dopo il lavoro conta come terminato. Prima dell’orario del lavoro quel
              pulsante non c’è: scrivi al professionista in chat.
            </InfoTip>
          </Text>
        </YStack>

        {error ? (
          <Text color={brand.urgenza} fontSize={16}>
            {error}
          </Text>
        ) : null}

        <XStack gap="2" flexWrap="wrap">
          <Button variant="primary" size="3" height={44} onPress={handleSubmit} disabled={isSaving}>
            Sì, conferma
            {isSaving ? <ButtonWaitBar label="Conferma in corso…" /> : null}
          </Button>
          <Button variant="ghost" size="3" height={44} onPress={onClose} disabled={isSaving}>
            Annulla
          </Button>
        </XStack>
      </YStack>
    </div>
  );
}
