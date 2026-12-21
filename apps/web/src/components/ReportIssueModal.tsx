"use client";

import { useRef, useState } from "react";
import { useDialogFocus } from "@/lib/useDialogFocus";
import { X } from "lucide-react";
import { BAD_WORK_REPORT_DAYS, JOB_ISSUE_PHOTO_MISSING, jobIssuePhotoRequired, JOB_ISSUE_LABEL, NO_SHOW_REPORT_DAYS, refundDeadlineDay, type JobIssueType, type ReportJobIssueInput } from "@professionisti/shared";
import { Button, Text, XStack, YStack, brand } from "@professionisti/ui";
import { MediaPreview } from "@/components/MediaPreview";
import { UploadingDots } from "@/components/UploadingDots";
import { closeOnBackdrop } from "@/lib/closeOnBackdrop";
import { ButtonWaitBar } from "@/components/WaitBar";
import { PhotoPicker } from "@/components/PhotoPicker";

const MAX_PHOTOS = 5;

const HINT: Record<JobIssueType, string> = {
  NO_SHOW: `Dalla fine dell'appuntamento, entro ${NO_SHOW_REPORT_DAYS} giorni.`,
  // Stesse parole della spiegazione del pagamento online: "dalla fine del lavoro" sembrava un altro termine
  // (`jobIssueTypesAllowed`; Luca, 21/12/2026, docs/changelog/2026-12-21-scritte-pagamenti-sesto-giro.md).
  BAD_WORK: `Entro ${BAD_WORK_REPORT_DAYS} giorni dopo che il professionista l'ha segnato come terminato, finché non confermi anche tu che è terminato.`,
};

/**
 * Segnalazione dopo il termine (richieste di Luca del 30/10/2026): una frase
 * e "Scopri di più" verso la pagina unica /problemi-e-rimborsi, che spiega
 * perché niente rimborso, cosa fare con il professionista e la garanzia.
 */
function LateReportInfo({ businessName }: { businessName: string }) {
  return (
    <Text fontSize={16} color={brand.grafite70}>
      Sono passati i giorni per un rimborso dal sito, ma puoi ancora scrivere a {businessName}: la segnalazione gli arriva in chat.{" "}
      {/* In una nuova scheda, per non perdere quanto scritto qui. */}
      <a href="/problemi-e-rimborsi#dopo-i-7-giorni" target="_blank" rel="noopener" style={{ color: brand.cianografia, fontWeight: 700 }}>
        Scopri di più
      </a>
    </Text>
  );
}

/**
 * "Segnala un problema" (docs/CHANGELOG.md §164, decisione dell'utente):
 * il cliente sceglie tra mancata presentazione e lavoro non andato bene
 * (solo quelli ammessi adesso, `allowedTypes`), descrive cosa è successo e
 * può allegare foto/video. Prima fase in chat col professionista (§165);
 * se non si accordano decide il nostro team. Sostituisce il vecchio popup "Non
 * presentato"; i contatti del professionista restano visibili per provare
 * prima a sentirlo.
 */
export function ReportIssueModal({
  businessName,
  phone,
  email,
  allowedTypes,
  onClose,
  onSubmit,
  uploadPhoto,
  onOpenChat,
  assisted = true,
  late = false,
  hasReview = false,
  refundDeadline = null,
  categorySlug = null,
}: {
  businessName: string;
  phone: string | null;
  email: string | null;
  allowedTypes: JobIssueType[];
  onClose: () => void;
  onSubmit: (input: ReportJobIssueInput) => Promise<void>;
  uploadPhoto: (file: File) => Promise<string>;
  /** Apre la chat col professionista: prima fase della segnalazione (§165). Assente senza chat (prenotazione dall'agenda). */
  onOpenChat?: () => void;
  /** Lavoro pagato online: segnalazione con la nostra assistenza. False con il pagamento diretto (§168). */
  assisted?: boolean;
  /** Passato il termine (7 giorni o lavoro confermato): solo "lavoro non andato bene", senza rimborso. */
  late?: boolean;
  /** Recensione già lasciata (di solito subito dopo "Lavoro terminato"): non la proponiamo di nuovo. */
  hasReview?: boolean;
  /** Fino a quando si può chiedere un rimborso (`issueRefundDeadline`): la stessa data di "Com'è andata?" in Tocca a te. */
  refundDeadline?: string | null;
  /** Mestiere del lavoro: per Babysitter e Dogsitter la foto non è obbligatoria (`jobIssuePhotoRequired`). */
  categorySlug?: string | null;
}) {
  const refundDay = assisted && !late ? refundDeadlineDay(refundDeadline) : null;
  const [type, setType] = useState<JobIssueType | null>(allowedTypes.length === 1 ? (allowedTypes[0] ?? null) : null);
  const [description, setDescription] = useState("");
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [sent, setSent] = useState(false);

  // Fuoco dentro, Tab chiuso nella finestra, Esc chiude, fuoco restituito alla chiusura (lib/useDialogFocus.ts).
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(dialogRef, onClose);

  async function handlePhoto(file: File) {
    setError(null);
    setIsUploading(true);
    try {
      const url = await uploadPhoto(file);
      setPhotoUrls((prev) => [...prev, url].slice(0, MAX_PHOTOS));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Errore durante il caricamento.");
    } finally {
      setIsUploading(false);
    }
  }

  async function handleSubmit() {
    setError(null);
    if (!type) {
      setError("Scegli cosa è successo.");
      return;
    }
    if (description.trim().length < 10) {
      setError("Descrivi cosa è successo (almeno 10 caratteri).");
      return;
    }
    // Prove minime (docs/CHANGELOG.md §167): le foto per un lavoro fatto
    // male; per la mancata presentazione basta la chat.
    if (type && jobIssuePhotoRequired(type, categorySlug) && photoUrls.length === 0) {
      setError(JOB_ISSUE_PHOTO_MISSING);
      return;
    }
    setIsSaving(true);
    try {
      await onSubmit({ type, description: description.trim(), photoUrls });
      setSent(true);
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
        ref={dialogRef as never} role="dialog"
        aria-modal
        aria-label="Segnala un problema"
        width="100%"
        maxWidth={520}
        backgroundColor={brand.calce}
        borderRadius="3"
        borderWidth={1}
        borderColor={brand.filetto}
        padding="5"
        gap="4"
        marginVertical="6"
      >
        {sent ? (
          <YStack gap="3">
            <Text fontFamily="heading" fontWeight="800" fontSize="6" color={brand.grafite}>
              Segnalazione inviata
            </Text>
            {!assisted ? (
              <>
                <Text color={brand.grafite70}>
                  Abbiamo avvisato {businessName} e gli abbiamo scritto in chat cosa è successo. Scrivetevi in chat per trovare insieme
                  una soluzione: dalla scheda del lavoro potrai poi chiudere la segnalazione{hasReview ? " e, se non vi accordate, aggiornare la recensione" : " e lasciare la recensione"}.
                </Text>
                <XStack gap="2" flexWrap="wrap">
                  {onOpenChat ? (
                    <Button variant="primary" size="3" height={44} onPress={onOpenChat}>
                      Apri la chat
                    </Button>
                  ) : null}
                  <Button variant="ghost" size="3" height={44} onPress={onClose}>
                    Chiudi
                  </Button>
                </XStack>
              </>
            ) : onOpenChat ? (
              <>
                <Text color={brand.grafite70}>
                  Abbiamo avvisato {businessName} e gli abbiamo scritto in chat cosa è successo: ha 48 ore per risponderti e proporti una
                  soluzione. Se non risponde, la segnalazione passa da sola al nostro team; se risponde ma non vi accordate, dalla scheda del
                  lavoro puoi chiedere al nostro team di decidere.
                </Text>
                <XStack gap="2" flexWrap="wrap">
                  <Button variant="primary" size="3" height={44} onPress={onOpenChat}>
                    Apri la chat
                  </Button>
                  <Button variant="ghost" size="3" height={44} onPress={onClose}>
                    Chiudi
                  </Button>
                </XStack>
              </>
            ) : (
              <>
                <Text color={brand.grafite70}>
                  Abbiamo avvisato {businessName}, che ha 72 ore per inviare la sua versione: se non risponde, la segnalazione è accolta. Poi il
                  nostro team decide entro 2 giorni lavorativi e ti comunica l&apos;esito. Dopo la decisione potrai lasciare la recensione.
                </Text>
                <Button variant="primary" size="3" height={44} alignSelf="flex-start" onPress={onClose}>
                  Chiudi
                </Button>
              </>
            )}
          </YStack>
        ) : (
          <>
            <YStack gap="1">
              <Text fontFamily="heading" fontWeight="800" fontSize="6" color={brand.grafite}>
                Segnala un problema
              </Text>
              {late ? (
                <LateReportInfo businessName={businessName} />
              ) : (
                <Text fontSize={16} color={brand.grafite70}>
                  {!assisted
                  ? `Hai scelto il pagamento diretto: ti mettiamo in contatto con ${businessName} per trovare un accordo, ma non possiamo rimborsarti né decidere noi. Con il pagamento online avresti avuto la nostra assistenza.`
                  : onOpenChat
                  ? `Come primo passo proverete a risolvere in chat con ${businessName}. Se non vi accordate, decide il nostro team dopo aver sentito entrambi.`
                  : `Il nostro team esamina ogni segnalazione e sente anche ${businessName} prima di decidere.`}
                </Text>
              )}
              {refundDay ? (
                <Text fontSize={16} fontWeight="700" color={brand.grafite}>
                  Puoi chiedere un rimborso fino a {refundDay}.
                </Text>
              ) : null}
            </YStack>

            <YStack gap="2" role="radiogroup" aria-label="Cosa è successo">
              {(["NO_SHOW", "BAD_WORK"] as const).map((option) => {
                const enabled = allowedTypes.includes(option);
                const selected = type === option;
                return (
                  <YStack
                    key={option}
                    padding="3"
                    borderRadius="3"
                    borderWidth={selected ? 2 : 1}
                    borderColor={selected ? brand.cianografia : brand.filetto}
                    opacity={enabled ? 1 : 0.5}
                    cursor={enabled ? "pointer" : "not-allowed"}
                    onPress={() => enabled && setType(option)}
                    role="radio"
                    aria-checked={selected}
                    aria-disabled={!enabled}
                  >
                    <Text fontWeight="700" color={brand.grafite}>
                      {JOB_ISSUE_LABEL[option]}
                    </Text>
                    <Text fontSize={13} color={brand.grafite70}>
                      {late ? (enabled ? "Senza rimborso dal sito: ne parli in chat con il professionista." : "Non disponibile adesso.") : enabled ? HINT[option] : `Non disponibile adesso. ${HINT[option]}`}
                    </Text>
                  </YStack>
                );
              })}
            </YStack>

            {type === "NO_SHOW" && (phone || email) ? (
              <Text fontSize={13} color={brand.grafite70}>
                Se non l&apos;hai già fatto, prova a sentire {businessName}
                {phone ? `: ${phone}` : ""}
                {email ? `${phone ? " · " : ": "}${email}` : ""}.
              </Text>
            ) : null}

            <YStack gap="1">
              <Text fontSize={13} color={brand.grafite70}>
                Cosa è successo? *
              </Text>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value.slice(0, 2000))}
                placeholder={type === "NO_SHOW" ? "Es. ho aspettato fino alle 11, non ha risposto al telefono" : categorySlug === "dogsitter"
                      ? "Es. il cane è tornato senza aver fatto la passeggiata"
                      : categorySlug === "babysitter"
                        ? "Es. è andata via un'ora prima dell'orario concordato"
                        : "Es. la perdita è ricominciata il giorno dopo"}
                aria-label="Cosa è successo"
                style={{
                  width: "100%",
                  boxSizing: "border-box",
                  minHeight: 96,
                  padding: 10,
                  borderRadius: 10,
                  border: `1px solid ${brand.bordoCampo}`,
                  fontSize: 16,
                  fontFamily: "inherit",
                  color: brand.grafite,
                  resize: "vertical",
                }}
              />
            </YStack>

            <YStack gap="1">
              <Text fontSize={13} color={brand.grafite70}>
                {type && jobIssuePhotoRequired(type, categorySlug) ? `Foto o video del lavoro (almeno una, fino a ${MAX_PHOTOS})` : categorySlug === "babysitter" ? `Foto o video (opzionale, fino a ${MAX_PHOTOS}, senza bambini)` : `Foto o video (opzionale, fino a ${MAX_PHOTOS})`}
              </Text>
              <XStack flexWrap="wrap" gap="2">
                {photoUrls.map((url) => (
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
                      onPress={() => setPhotoUrls((prev) => prev.filter((u) => u !== url))}
                      role="button"
                      aria-label="Rimuovi foto"
                    >
                      <X size={11} strokeWidth={2} color="white" />
                    </YStack>
                  </YStack>
                ))}
                {photoUrls.length < MAX_PHOTOS ? (
                  <PhotoPicker
                    accept="image/*,video/*"
                    allowVideo
                    disabled={isUploading}
                    onFile={(file) => void handlePhoto(file)}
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
                          opacity={isUploading ? 0.6 : 1}
                          onPress={open}
                          role="button"
                          aria-label="Aggiungi foto"
                        >
                        {isUploading ? (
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
            </YStack>

            {error ? (
              <Text color={brand.urgenza} fontSize={16}>
                {error}
              </Text>
            ) : null}

            <XStack gap="2" flexWrap="wrap">
              <Button variant="urgent" size="3" height={44} opacity={isUploading && !isSaving ? 0.6 : 1} onPress={handleSubmit} disabled={isSaving || isUploading}>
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
