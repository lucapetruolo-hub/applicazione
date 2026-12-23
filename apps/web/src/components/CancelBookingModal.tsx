"use client";

import { useState, type ReactNode, useRef } from "react";
import { useDialogFocus } from "@/lib/useDialogFocus";
import { Button, Text, XStack, YStack, brand } from "@professionisti/ui";
import { closeOnBackdrop } from "@/lib/closeOnBackdrop";
import { ButtonWaitBar } from "@/components/WaitBar";

const textareaStyle = {
  padding: 10,
  borderRadius: 10,
  border: `1px solid ${brand.bordoCampo}`,
  fontSize: 16,
  fontFamily: "inherit",
  color: brand.grafite,
  resize: "vertical" as const,
  width: "100%",
};

/**
 * "Annulla intervento" (richiesta esplicita dell'utente): a differenza del
 * generico cambio di stato nel calendario, raccoglie una nota facoltativa
 * per il destinatario che spieghi il motivo — stesso pattern overlay di
 * AcceptQuoteModal/CompleteJobModal. Testi parametrizzabili (default
 * invariati) per riuso in altri punti dove serve lo stesso pop-up "nota
 * facoltativa + conferma rossa" — es. rifiuto di una richiesta ricevuta
 * (`DashboardPage`), stesso pattern, destinatario e motivo diversi.
 */
export function CancelBookingModal({
  onClose,
  onCancel,
  title = "Annulla il lavoro",
  description = "Il cliente verrà avvisato dell'annullamento. Puoi lasciare una nota facoltativa per spiegargli il motivo.",
  notePlaceholder = "Es. Imprevisto, ti ricontatterò per riprogrammare.",
  confirmLabel = "Conferma annullamento",
  confirmingLabel = "Annullamento...",
  backLabel = "Torna indietro",
  // Il cliente che annulla una propria prenotazione non lascia una nota
  // (richiesta esplicita dell'utente, decisione di design già presa:
  // "il cliente non deve spiegazioni al professionista") — a differenza
  // dell'annullamento lato professionista, dove il campo resta sempre
  // visibile. Quando false, il popup è un semplice "sei sicuro?" senza
  // testarea, `onCancel` riceve sempre `undefined`.
  showNote = true,
  confirmVariant = "urgent",
  noteMinLength,
  initialNote = "",
  children,
}: {
  onClose: () => void;
  onCancel: (note: string | undefined) => Promise<void>;
  title?: string;
  description?: string;
  notePlaceholder?: string;
  confirmLabel?: string;
  confirmingLabel?: string;
  /** Testo del pulsante che chiude senza confermare. */
  backLabel?: string;
  showNote?: boolean;
  /** Pulsante di conferma rosso (di serie) o verde, per una conferma che non toglie nulla. */
  confirmVariant?: "urgent" | "primary";
  /** Nota obbligatoria di almeno tanti caratteri (le azioni admin che toccano soldi o persone: motivo sempre scritto). */
  noteMinLength?: number;
  /** Nota già scritta, da ritoccare (per esempio la motivazione proposta dall'IA in Admin). */
  initialNote?: string;
  /** Contenuto in più tra la descrizione e i pulsanti, per esempio il motivo di "Elimina richiesta". */
  children?: ReactNode;
}) {
  const [note, setNote] = useState(initialNote);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Fuoco dentro, Tab chiuso nella finestra, Esc chiude, fuoco restituito alla chiusura (lib/useDialogFocus.ts).
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(dialogRef, onClose);

  async function handleSubmit() {
    setError(null);
    if (noteMinLength && note.trim().length < noteMinLength) {
      setError("Scrivi il motivo: è obbligatorio.");
      return;
    }
    setIsSaving(true);
    try {
      await onCancel(note.trim() || undefined);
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
        // Mai "center": una finestra più alta dello schermo perdeva l'inizio, irraggiungibile
        // (docs/changelog/2026-12-23-ripensamento-14-giorni-accettazione.md). A centrarla pensa margin auto.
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
        aria-label={title}
        width="100%"
        maxWidth={480}
        backgroundColor={brand.calce}
        borderRadius="3"
        borderWidth={1.5}
        borderColor={brand.urgenza}
        padding="5"
        gap="4"
        margin="auto"
      >
        <YStack gap="1">
          <Text fontFamily="heading" fontWeight="800" fontSize="6" color={brand.grafite}>
            {title}
          </Text>
          <Text fontSize={16} color={brand.grafite70}>
            {description}
          </Text>
        </YStack>

        {children}

        {showNote ? (
          <YStack gap="2">
            <Text fontFamily="body" fontSize={13} fontWeight="700" color={brand.grafite70}>
              {noteMinLength ? "Motivo (obbligatorio)" : "Nota (facoltativa)"}
            </Text>
            <textarea aria-label={noteMinLength ? "Motivo" : "Nota"} value={note} onChange={(e) => setNote(e.target.value)} placeholder={notePlaceholder} rows={3} style={textareaStyle} />
          </YStack>
        ) : null}

        {error ? (
          <Text color={brand.urgenza} fontSize={16}>
            {error}
          </Text>
        ) : null}

        <XStack gap="2" flexWrap="wrap">
          <Button variant={confirmVariant} size="3" height={44} onPress={handleSubmit} disabled={isSaving}>
            {confirmLabel}
            {isSaving ? <ButtonWaitBar label={confirmingLabel} /> : null}
          </Button>
          <Button variant="ghost" size="3" height={44} onPress={onClose} disabled={isSaving}>
            {backLabel}
          </Button>
        </XStack>
      </YStack>
    </div>
  );
}
