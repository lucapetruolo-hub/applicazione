"use client";

import { useRef, useState } from "react";
import { useDialogFocus } from "@/lib/useDialogFocus";
import {
  SERIOUS_INCIDENT_GOOD_FAITH_MISSING,
  SERIOUS_INCIDENT_HOLD_DAYS,
  SERIOUS_INCIDENT_KINDS,
  SERIOUS_INCIDENT_REVIEW_HOURS,
  type ReportSeriousIncidentInput,
  type SeriousIncidentKind,
} from "@professionisti/shared";
import { Button, Text, XStack, YStack, brand } from "@professionisti/ui";
import { closeOnBackdrop } from "@/lib/closeOnBackdrop";
import { ButtonWaitBar } from "@/components/WaitBar";
import { ConsentCheckbox } from "@/components/ConsentCheckbox";

const fieldStyle = {
  padding: 10,
  borderRadius: 10,
  border: `1px solid ${brand.bordoCampo}`,
  fontSize: 16,
  fontFamily: "inherit",
  color: brand.grafite,
  backgroundColor: brand.calce,
  width: "100%",
};

/**
 * "Segnala un fatto grave" (proposta 6, Luca 17/12/2026,
 * docs/changelog/2026-12-17-segnala-un-fatto-grave.md), per il cliente e per il
 * professionista. Prima il 112, poi la segnalazione al nostro team. Niente foto:
 * in un fatto grave con dei bambini non devono finire qui; se servono le chiediamo noi.
 * Stesso overlay di `ProfessionalProblemModal`.
 */
export function SeriousIncidentModal({
  otherName,
  reporter,
  onClose,
  onSubmit,
}: {
  /** Nome dell'altra parte del lavoro (il professionista per il cliente, il cliente per il professionista). */
  otherName: string;
  reporter: "client" | "professional";
  onClose: () => void;
  onSubmit: (input: ReportSeriousIncidentInput) => Promise<void>;
}) {
  const [kind, setKind] = useState<SeriousIncidentKind>(SERIOUS_INCIDENT_KINDS[0].value);
  const [description, setDescription] = useState("");
  const [goodFaith, setGoodFaith] = useState(false);
  const [triedSend, setTriedSend] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(dialogRef, onClose);

  async function handleSubmit() {
    setError(null);
    setTriedSend(true);
    if (description.trim().length < 20) {
      setError("Racconta cosa è successo (almeno 20 caratteri).");
      return;
    }
    if (!goodFaith) {
      setError(SERIOUS_INCIDENT_GOOD_FAITH_MISSING);
      return;
    }
    setIsSaving(true);
    try {
      await onSubmit({ kind, description: description.trim(), goodFaith: true });
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Errore imprevisto, riprova.");
    } finally {
      setIsSaving(false);
    }
  }

  const emergency = (
    <YStack gap="2" padding="3" borderRadius="3" backgroundColor={brand.urgenzaVelo} data-testid="fatto-grave-112">
      <Text fontSize={16} fontWeight="700" color={brand.grafite}>
        Se qualcuno è in pericolo o si è fatto male, chiama subito il 112.
      </Text>
      <a href="tel:112" className="serious-incident-call">
        Chiama il 112
      </a>
    </YStack>
  );

  return (
    <div
      role="presentation"
      onClick={closeOnBackdrop(onClose)}
      style={{
        position: "fixed",
        inset: 0,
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
        ref={dialogRef as never}
        role="dialog"
        aria-modal
        aria-label="Segnala un fatto grave"
        width="100%"
        maxWidth={480}
        backgroundColor={brand.calce}
        borderRadius="3"
        borderWidth={1.5}
        borderColor={brand.urgenza}
        padding="5"
        gap="4"
        marginVertical="6"
      >
        {sent ? (
          <YStack gap="3">
            <Text fontFamily="heading" fontWeight="800" fontSize="6" color={brand.grafite}>
              Segnalazione inviata
            </Text>
            <Text fontSize={16} color={brand.grafite70}>
              Una persona del nostro team la esamina entro {SERIOUS_INCIDENT_REVIEW_HOURS} ore e ti scrive l&apos;esito per email.
            </Text>
            {emergency}
            <Button variant="secondary" size="3" onPress={onClose}>
              Chiudi
            </Button>
          </YStack>
        ) : (
          <>
            <YStack gap="1">
              <Text fontFamily="heading" fontWeight="800" fontSize="6" color={brand.grafite}>
                Segnala un fatto grave
              </Text>
              <Text fontSize={16} color={brand.grafite70}>
                Per un fatto successo durante il lavoro con {otherName}: una persona o un animale feriti, un animale perso, un furto, violenza o minacce. Per un lavoro fatto male o un danno per sbaglio usa invece "Segnala un problema".
              </Text>
            </YStack>

            {emergency}

            <YStack gap="2">
              <Text fontFamily="body" fontSize={13} fontWeight="700" color={brand.grafite70}>
                Cosa è successo
              </Text>
              <select aria-label="Cosa è successo" value={kind} onChange={(e) => setKind(e.target.value as SeriousIncidentKind)} style={fieldStyle}>
                {SERIOUS_INCIDENT_KINDS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </YStack>

            <YStack gap="2">
              <Text fontFamily="body" fontSize={13} fontWeight="700" color={brand.grafite70}>
                Racconta i fatti
              </Text>
              <textarea
                aria-label="Racconta i fatti"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Quando, dove, chi c'era e cosa è successo."
                rows={5}
                maxLength={2000}
                style={{ ...fieldStyle, resize: "vertical" }}
              />
            </YStack>

            <Text fontSize={13} color={brand.grafite70}>
              {reporter === "client"
                ? `Una persona del nostro team la esamina entro ${SERIOUS_INCIDENT_REVIEW_HOURS} ore. ${otherName} saprà per email che c'è una segnalazione su questo lavoro, ma non leggerà quello che scrivi. Intanto non riceve richieste nuove (al massimo per ${SERIOUS_INCIDENT_HOLD_DAYS} giorni).`
                : `Una persona del nostro team la esamina entro ${SERIOUS_INCIDENT_REVIEW_HOURS} ore. ${otherName} non riceve nessun avviso.`}
            </Text>

            <ConsentCheckbox checked={goodFaith} onToggle={() => setGoodFaith((value) => !value)} invalid={triedSend}>
              Confermo che racconto i fatti come li ricordo. Chi inventa una segnalazione apposta può perdere l&apos;account.
            </ConsentCheckbox>

            {error ? (
              <Text color={brand.urgenza} fontSize={16} role="alert">
                {error}
              </Text>
            ) : null}

            <XStack gap="2" flexWrap="wrap">
              <Button variant="urgent" size="3" height={44} onPress={handleSubmit} disabled={isSaving}>
                Invia segnalazione
                {isSaving ? <ButtonWaitBar label="Invio in corso…" /> : null}
              </Button>
              <Button variant="ghost" size="3" height={44} onPress={onClose} disabled={isSaving}>
                Annulla
              </Button>
            </XStack>
          </>
        )}
      </YStack>
    </div>
  );
}
