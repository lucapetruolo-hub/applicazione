"use client";

import { useState, useRef } from "react";
import { useDialogFocus } from "@/lib/useDialogFocus";
import { Button, InfoTip, Text, XStack, YStack, brand } from "@professionisti/ui";
import { CLIENT_TO_DO_WORDS } from "@professionisti/shared";
import { closeOnBackdrop } from "@/lib/closeOnBackdrop";
import { ButtonWaitBar } from "@/components/WaitBar";

/** Nella "i": confermare non toglie i diritti sui difetti che non si vedevano (art. 1667 c.c., docs/changelog/2026-12-23-testi-chiesti-dal-legale.md). */
const HIDDEN_DEFECTS = "Per i difetti nascosti, che scopri dopo, restano i tuoi diritti di legge verso il professionista.";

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
  directLine = null,
  moneyLine = null,
  cardRestDue = false,
  interrupted = false,
  onReportProblem = null,
  onOpenChat = null,
  problemDeadlineDay = null,
  onClose,
  onConfirm,
}: {
  directPayment: boolean;
  /** Pagamento diretto: "…di aver pagato 120,00 € al professionista" (`confirmJobDirectLine`, Luca 22/12/2026). */
  directLine?: string | null;
  /**
   * Con la carta: quanto hai pagato e quanto resta (`confirmJobMoneyLine`). Dal 20/12/2026 chi conferma vede
   * quanto ha pagato; dal 22/12/2026 anche il resto e come lo paga (Luca, "3 migliorie").
   */
  moneyLine?: string | null;
  /** Resta da pagare con la carta (`confirmJobCardRestDue`): "tutto quello che paghi", non solo il già pagato. */
  cardRestDue?: boolean;
  /** Chiuso con "Interrompi il lavoro": non diciamo "finito" (giro delle novità del 17/12/2026). */
  interrupted?: boolean;
  /** "C'è un problema" nella finestra, accanto al sì (come "Ho un problema" di Vinted, Luca 22/12/2026); null dove la scheda non lo offre. */
  onReportProblem?: (() => void) | null;
  /** Prima dell'orario "C'è un problema" non c'è: al suo posto "Scrivi al professionista" apre la chat (Luca 22/12/2026). */
  onOpenChat?: (() => void) | null;
  /** Ultimo giorno per "C'è un problema" ("lunedì 28 dicembre", `refundDeadlineDay`): i lettori volevano una data, non un calcolo. */
  problemDeadlineDay?: string | null;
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
          {/* Dopo l'accettazione i difetti che si vedevano non si possono più contestare (art. 1667 c.c.,
              docs/changelog/2026-12-23-testi-chiesti-dal-legale.md). */}
          <Text fontSize={16} fontWeight="600" color={brand.grafite} data-testid="controlla-prima">
            Controlla il lavoro prima di confermare.
          </Text>
          <Text fontSize={16} color={brand.grafite70}>
            {directPayment
              ? (directLine ?? "Confermando dici anche di aver pagato il professionista. Poi puoi lasciare una recensione.")
              : moneyLine
                ? moneyLine
                : "Subito dopo puoi lasciare una recensione, anche con foto."}
          </Text>
          <Text fontSize={16} color={brand.grafite} data-riga-breve>
            {/* Con il pagamento diretto il sito non ha mai i soldi: "non può più rimborsare" faceva pensare il
                contrario (prova alla cieca del 20/12/2026). */}
            {/* Prima cosa succede ai soldi, poi il limite (Luca 22/12/2026, docs/changelog/2026-12-22-conferma-lavoro-come-vinted.md). */}
            {directPayment
              ? "Confermando accetti il lavoro come lo vedi."
              : cardRestDue
                ? "Confermando, il professionista riceve tutto quello che paghi con la carta. Dopo, il sito non può più rimborsarti."
                : "Confermando, il professionista riceve quello che hai pagato con la carta. Dopo, il sito non può più rimborsarti."}{" "}
            <InfoTip label="cosa fare se qualcosa non va" title="Se qualcosa non va" testId="info-conferma-lavoro">
              {/* La chat non ferma i 7 giorni dopo cui il lavoro conta come terminato: li ferma solo "C'è un problema"
                  (COMPLETION_AUTO_CLOSE_DAYS = BAD_WORK_REPORT_DAYS, completion-deadline.service.ts). */}
              {/* Due testi: con il pulsante qui sotto e prima dell'orario, quando la scheda non lo offre ancora
                  ("qui sotto" senza pulsante si contraddiceva, prova alla cieca del 22/12/2026). */}
              {onReportProblem
                ? `“Non ora” chiude la finestra: il lavoro non si cancella. Se qualcosa non va, premi “${CLIENT_TO_DO_WORDS.problem}” qui sotto${
                    problemDeadlineDay
                      ? ` entro ${problemDeadlineDay}`
                      : ", entro 7 giorni dall’orario di fine del lavoro o da quando il professionista lo segna come terminato, se succede dopo"
                  }. Se non confermi e non segnali nulla, dopo quel giorno il lavoro conta come terminato. ${HIDDEN_DEFECTS}`
                : `“Non ora” chiude la finestra: il lavoro non si cancella. Se qualcosa non va, ${
                    onOpenChat ? "premi “Scrivi al professionista” qui sotto" : "scrivi al professionista in chat"
                  }. Dopo l’orario del lavoro sulla scheda trovi anche “${CLIENT_TO_DO_WORDS.problem}”${
                    problemDeadlineDay ? `, da usare entro ${problemDeadlineDay}` : ": hai 7 giorni per usarlo"
                  }; poi il lavoro conta come terminato. ${HIDDEN_DEFECTS}`}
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
            Sì, è tutto a posto
            {isSaving ? <ButtonWaitBar label="Conferma in corso…" /> : null}
          </Button>
          {onReportProblem ? (
            <Button variant="secondary" size="3" height={44} onPress={onReportProblem} disabled={isSaving}>
              {CLIENT_TO_DO_WORDS.problem}
            </Button>
          ) : onOpenChat ? (
            <Button variant="secondary" size="3" height={44} onPress={onOpenChat} disabled={isSaving}>
              Scrivi al professionista
            </Button>
          ) : null}
          {/* "Non ora" e non "Annulla": sembrava annullare il lavoro (prova alla cieca del 20/12/2026). */}
          <Button variant="ghost" size="3" height={44} onPress={onClose} disabled={isSaving}>
            Non ora
          </Button>
        </XStack>
      </YStack>
    </div>
  );
}
