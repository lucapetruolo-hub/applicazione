"use client";

import { CancelBookingModal } from "./lazyParts";
import { useState } from "react";
import { X } from "lucide-react";
import Link from "next/link";
import type { ClientBooking } from "@professionisti/api-client";
import { REFUND_CARD_WHEN, formatEurCents, jobIssueOutcomeText } from "@professionisti/shared";
import { Text, XStack, YStack, brand } from "@professionisti/ui";
import { CardButton } from "@/components/CardButton";
import { formatIssueDeadline } from "@/lib/leadDeadline";
import { MediaPreview } from "@/components/MediaPreview";
import { PhotoPicker } from "@/components/PhotoPicker";
import { UploadingDots } from "@/components/UploadingDots";

/** Foto o video nella risposta al nostro team, come nella segnalazione. */
const MAX_INFO_PHOTOS = 5;

/**
 * Stato di una segnalazione dal lato del cliente, con le scadenze del
 * modello Amazon A-Z adattato a noi (docs/CHANGELOG.md §167): 48 ore al
 * professionista per rispondere in chat, 72 per la sua versione, poi la
 * nostra decisione entro 2 giorni. Dopo una mancata presentazione accolta,
 * il pulsante per inviare la stessa richiesta ad altri professionisti.
 */
function outcomeAskedInUrl(booking: ClientBooking): "resolved" | "escalate" | null {
  if (typeof window === "undefined" || booking.issue?.status !== "CHAT") return null;
  const url = new URL(window.location.href);
  if (url.searchParams.get("segnalazione") !== booking.id) return null;
  const outcome = url.searchParams.get("esito");
  url.searchParams.delete("segnalazione");
  url.searchParams.delete("esito");
  window.history.replaceState(window.history.state, "", url.toString());
  if (outcome === "risolto") return "resolved";
  return outcome === "non-risolto" && booking.issue.canEscalate ? "escalate" : null;
}

export function ClientIssueStatus({
  booking,
  busy,
  error,
  onOpenChat,
  onCloseChat,
  onAcceptRefund,
  onAnswerInfo,
  uploadPhoto,
  onRedispatch,
}: {
  booking: ClientBooking;
  busy: boolean;
  error: string | null;
  onOpenChat: (() => void) | null;
  onCloseChat: (outcome: "RESOLVED" | "ESCALATE") => void;
  /** Accetta il rimborso proposto dal professionista (collaudo F-03). */
  onAcceptRefund: () => void;
  /** Risposta alle informazioni chieste dal nostro team; true se è partita. */
  onAnswerInfo: (response: string, photoUrls: string[]) => Promise<boolean>;
  uploadPhoto: (file: File) => Promise<string>;
  onRedispatch: () => void;
}) {
  // Dai pulsanti dell'email "avete risolto?" (?segnalazione=<lavoro>&esito=...):
  // si apre la conferma, mai l'azione da sola, perché un link si può aprire per sbaglio
  // (docs/changelog/2026-12-10-tempi-segnalazioni-migliorie.md).
  const [confirm, setConfirm] = useState<"resolved" | "refund" | "escalate" | null>(() => outcomeAskedInUrl(booking));
  const [infoAnswer, setInfoAnswer] = useState("");
  const [infoPhotos, setInfoPhotos] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  async function addInfoPhoto(file: File) {
    setUploadError(null);
    setUploading(true);
    try {
      const url = await uploadPhoto(file);
      setInfoPhotos((prev) => [...prev, url].slice(0, MAX_INFO_PHOTOS));
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Errore durante il caricamento.");
    } finally {
      setUploading(false);
    }
  }
  const issue = booking.issue;
  if (!issue) return null;
  const pro = booking.businessName;
  const errorText = error ? (
    <Text fontSize={13} color={brand.urgenza}>
      {error}
    </Text>
  ) : null;

  if (issue.status === "CHAT") {
    return (
      <YStack gap="2">
        <Text fontSize={13} color={brand.grafite70}>
          {issue.late
            ? `Scrivi a ${pro} in chat per trovare insieme una soluzione. Sono passati i giorni per un rimborso dal sito, ma per legge ${pro} risponde comunque dei difetti del suo lavoro.`
            : !issue.assisted
            ? `Hai scelto il pagamento diretto: scrivi a ${pro} in chat per trovare insieme una soluzione. In questo caso non possiamo rimborsarti né decidere noi, ma potrai sempre lasciare la recensione.`
            : issue.proRepliedInChat
            ? `${pro} ti ha risposto in chat. Se non trovate un accordo, chiedi al nostro team di decidere.`
            : `${pro} ha tempo fino a ${formatIssueDeadline(issue.chatReplyDueAt)} per risponderti in chat e proporti una soluzione. Se non risponde, la segnalazione passa da sola al nostro team. Se risponde ma non vi accordate, potrai chiederci subito di decidere.`}
        </Text>
        {issue.refundOfferEurCents !== null ? (
          <YStack gap="2" padding="2" borderRadius="3" backgroundColor={brand.calce} borderWidth={1} borderColor={brand.filetto}>
            <Text fontSize={16} fontWeight="700" color={brand.grafite}>
              {pro} ti propone un rimborso di {formatEurCents(issue.refundOfferEurCents)}
            </Text>
            <Text fontSize={13} color={brand.grafite70}>
              Se lo accetti parte subito sulla tua carta e la segnalazione si chiude.
            </Text>
            <CardButton tone="primary" alignSelf="flex-start" disabled={busy} onPress={() => setConfirm("refund")}>
              Accetta il rimborso
            </CardButton>
          </YStack>
        ) : null}
        <XStack gap="2" flexWrap="wrap">
          {onOpenChat ? (
            <CardButton tone="primary" onPress={onOpenChat}>
              Apri la chat
            </CardButton>
          ) : null}
          <CardButton disabled={busy} onPress={() => setConfirm("resolved")}>
            Abbiamo risolto
          </CardButton>
          {issue.canEscalate ? (
            <CardButton disabled={busy} onPress={() => setConfirm("escalate")}>
              Non abbiamo risolto
            </CardButton>
          ) : null}
        </XStack>
        {errorText}
        {/* Conferma con cosa succede ai soldi (collaudo F-03). */}
        {confirm === "refund" && issue.refundOfferEurCents !== null ? (
          <CancelBookingModal
            title="Accettare il rimborso?"
            description={`Ti rimborsiamo ${formatEurCents(issue.refundOfferEurCents)} sulla carta: li rivedi ${REFUND_CARD_WHEN}. La segnalazione si chiude e il resto del pagamento va a ${pro}.`}
            confirmLabel="Accetta il rimborso"
            confirmingLabel="Rimborso..."
            confirmVariant="primary"
            showNote={false}
            onClose={() => setConfirm(null)}
            onCancel={async () => {
              setConfirm(null);
              onAcceptRefund();
            }}
          />
        ) : null}
        {confirm === "escalate" && issue.canEscalate ? (
          <CancelBookingModal
            title="Non avete risolto?"
            description={
              issue.assisted
                ? `La segnalazione passa al nostro team: ${pro} ha 72 ore per mandarci la sua versione, poi decidiamo noi e vi scriviamo il perché.`
                : "La segnalazione si chiude tra voi, senza rimborso dal sito. Potrai lasciare la recensione."
            }
            confirmLabel={issue.assisted ? "Sì, decidete voi" : "Sì, chiudi la segnalazione"}
            confirmingLabel="Invio..."
            confirmVariant="primary"
            showNote={false}
            onClose={() => setConfirm(null)}
            onCancel={async () => {
              setConfirm(null);
              onCloseChat("ESCALATE");
            }}
          />
        ) : null}
        {confirm === "resolved" ? (
          <CancelBookingModal
            title="Avete risolto?"
            description={
              issue.paidOnline
                ? `La segnalazione si chiude senza rimborso e il pagamento va a ${pro} come previsto.${
                    issue.refundOfferEurCents !== null ? " Se vi siete accordati sul rimborso proposto, usa invece \"Accetta il rimborso\"." : ""
                  }`
                : "La segnalazione si chiude. Potrai comunque lasciare la recensione."
            }
            confirmLabel="Sì, abbiamo risolto"
            confirmingLabel="Chiusura..."
            confirmVariant="primary"
            showNote={false}
            onClose={() => setConfirm(null)}
            onCancel={async () => {
              setConfirm(null);
              onCloseChat("RESOLVED");
            }}
          />
        ) : null}
      </YStack>
    );
  }

  if (issue.status === "UNRESOLVED") {
    return (
      <YStack gap="2">
        <Text fontSize={13} color={brand.grafite70}>
          Non avete trovato un accordo con {pro}. Puoi lasciare la recensione per raccontare com&apos;è andata.
        </Text>
        {issue.canRedispatch ? (
          <CardButton tone="primary" alignSelf="flex-start" disabled={busy} onPress={onRedispatch}>
            Invia la richiesta ad altri professionisti
          </CardButton>
        ) : null}
        {errorText}
      </YStack>
    );
  }

  if (issue.status === "RESOLVED") {
    return (
      <Text fontSize={13} color={brand.grafite70}>
        {issue.agreedRefundEurCents !== null
          ? `Hai accettato il rimborso di ${formatEurCents(issue.agreedRefundEurCents)} da ${pro}: lo rivedi sulla carta ${REFUND_CARD_WHEN}.`
          : `Hai indicato che avete risolto il problema con ${pro}.`}
      </Text>
    );
  }

  if (issue.status === "OPEN" && issue.clientInfoDueAt && issue.clientInfoRequestText) {
    // Il nostro team chiede qualcosa al cliente: 72 ore, poi decide con quello che c'è.
    const tooShort = infoAnswer.trim().length < 3;
    return (
      <YStack gap="2">
        <Text fontSize={13} color={brand.grafite70}>
          {`Il nostro team ti chiede qualche informazione in più. Rispondi entro ${formatIssueDeadline(issue.clientInfoDueAt)}: se non rispondi, decidiamo con quello che abbiamo.`}
        </Text>
        <YStack gap="1" padding="2" borderRadius="3" backgroundColor={brand.calce} borderWidth={1} borderColor={brand.filetto}>
          <Text fontSize={13} fontWeight="700" color={brand.grafite}>
            La domanda del nostro team
          </Text>
          <Text fontSize={14} color={brand.grafite}>
            {issue.clientInfoRequestText}
          </Text>
        </YStack>
        <textarea
          value={infoAnswer}
          onChange={(e) => setInfoAnswer(e.target.value.slice(0, 2000))}
          placeholder="Scrivi la tua risposta"
          aria-label="La tua risposta al nostro team"
          style={{
            width: "100%",
            boxSizing: "border-box",
            minHeight: 80,
            padding: 10,
            borderRadius: 10,
            border: `1px solid ${brand.bordoCampo}`,
            fontSize: 16,
            fontFamily: "inherit",
          }}
        />
        <YStack gap="1">
          <Text fontSize={13} color={brand.grafite70}>
            {`Foto o video (facoltativi, fino a ${MAX_INFO_PHOTOS})`}
          </Text>
          <XStack flexWrap="wrap" gap="2">
            {infoPhotos.map((url) => (
              <YStack key={url} width={64} height={64} borderRadius="3" overflow="hidden" position="relative" borderWidth={1} borderColor={brand.filetto}>
                <MediaPreview url={url} />
                <YStack
                  position="absolute"
                  top={2}
                  right={2}
                  width={18}
                  height={18}
                  borderRadius={9}
                  backgroundColor="rgba(20,24,30,0.7)"
                  alignItems="center"
                  justifyContent="center"
                  cursor="pointer"
                  onPress={() => setInfoPhotos((prev) => prev.filter((u) => u !== url))}
                  role="button"
                  aria-label="Rimuovi foto"
                >
                  <X size={11} strokeWidth={2} color="white" />
                </YStack>
              </YStack>
            ))}
            {infoPhotos.length < MAX_INFO_PHOTOS ? (
              <PhotoPicker
                accept="image/*,video/*"
                allowVideo
                disabled={uploading}
                onFile={(file) => void addInfoPhoto(file)}
                trigger={(open) => (
                  <YStack
                    width={64}
                    height={64}
                    borderRadius="3"
                    borderWidth={1}
                    borderColor={brand.filetto}
                    borderStyle="dashed"
                    alignItems="center"
                    justifyContent="center"
                    cursor="pointer"
                    opacity={uploading ? 0.6 : 1}
                    onPress={open}
                    role="button"
                    aria-label="Aggiungi foto"
                  >
                    {uploading ? (
                      <UploadingDots dotSize={6} />
                    ) : (
                      <Text fontSize="6" color={brand.grafite70}>
                        +
                      </Text>
                    )}
                  </YStack>
                )}
              />
            ) : null}
          </XStack>
          {uploadError ? (
            <Text fontSize={13} color={brand.urgenza}>
              {uploadError}
            </Text>
          ) : null}
        </YStack>
        <CardButton
          tone="primary"
          alignSelf="flex-start"
          disabled={busy || uploading || tooShort}
          onPress={async () => {
            if (await onAnswerInfo(infoAnswer.trim(), infoPhotos)) {
              setInfoAnswer("");
              setInfoPhotos([]);
            }
          }}
        >
          {busy ? "Invio..." : "Invia la risposta"}
        </CardButton>
        {errorText}
      </YStack>
    );
  }

  if (issue.status === "OPEN") {
    const due = formatIssueDeadline(issue.phaseDueAt);
    const text =
      issue.reviewPhase === "AWAITING_INFO"
        ? `Il nostro team ha chiesto altre informazioni a ${pro}, che ha tempo fino a ${due} per rispondere. Se non risponde, la segnalazione è accolta.`
        : issue.reviewPhase === "AWAITING_CLIENT_INFO"
          ? "Il nostro team la sta esaminando. Ti comunichiamo la decisione qui e per notifica."
          : issue.reviewPhase === "TO_DECIDE"
          ? `Il nostro team la sta esaminando e decide entro ${due}. Ti comunichiamo la decisione qui e per notifica.`
          : `Il nostro team la sta esaminando. ${pro} ha tempo fino a ${due} per inviare la sua versione: se non risponde, la segnalazione è accolta.`;
    return (
      <Text fontSize={13} color={brand.grafite70}>
        {text}
      </Text>
    );
  }

  // Decisa (accolta o respinta), eventualmente dopo un ricorso del professionista.
  const appealAccepted = issue.appealDecision === "ACCEPTED";
  return (
    <YStack gap="2">
      {issue.resolutionNote && !appealAccepted ? (
        <Text fontSize={13} color={brand.grafite70}>
          {jobIssueOutcomeText({
            type: issue.type,
            decision: issue.status === "UPHELD" ? "UPHELD" : "REJECTED",
            note: issue.resolutionNote,
            audience: "client",
            paidOnline: issue.paidOnline,
            refundPercent: issue.refundPercent,
          })}
        </Text>
      ) : null}
      {appealAccepted ? (
        <Text fontSize={13} color={brand.grafite70}>
          {pro} ha fatto ricorso e un'altra persona del nostro team gli ha dato ragione: la segnalazione è respinta. Motivazione: {issue.appealNote}
        </Text>
      ) : null}
      {issue.canRedispatch ? (
        <YStack gap="1">
          <CardButton tone="primary" alignSelf="flex-start" disabled={busy} onPress={onRedispatch}>
            Invia la richiesta ad altri professionisti
          </CardButton>
          <Text fontSize={13} color={brand.grafite70}>
            La stessa richiesta, con descrizione e foto, arriva ad altri professionisti della zona. {pro} non la riceve.
          </Text>
        </YStack>
      ) : null}
      {issue.redispatchedGuidedRequestId ? (
        <YStack gap="2" alignItems="flex-start">
          <Text fontSize={13} fontWeight="600" color={brand.grafite70}>
            Hai inviato la richiesta ad altri professionisti.
          </Text>
          <Link href={`/le-mie-richieste?tab=richieste&open=${issue.redispatchedGuidedRequestId}`} style={{ textDecoration: "none" }}>
            <CardButton>Vedi i preventivi</CardButton>
          </Link>
        </YStack>
      ) : null}
      {errorText}
    </YStack>
  );
}
