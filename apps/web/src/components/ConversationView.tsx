"use client";

import { Fragment, useEffect, useRef, useState, type ChangeEvent } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { JOB_LIMIT_REACHED_MESSAGE, chatPaymentWarning, chatPaymentWarningText, type ConversationEvent, type MySubscription } from "@professionisti/shared";
import { ApiError } from "@professionisti/api-client";
import { Avatar, Button, Icon, Text, XStack, YStack, brand } from "@professionisti/ui";
import { apiClient } from "@/lib/apiClient";
import { MediaTooLongError, checkMediaFile, durationText, uploadErrorMessage, uploadMediaFile } from "@/lib/mediaUpload";
import { VideoTooLongChoice } from "@/components/VideoTooLongChoice";
import { subscribeRealtimeEvents } from "@/lib/realtimeBus";
import { markConversationOpen } from "@/lib/openConversations";
import { ClientProfileModal } from "@/components/ClientProfileModal";
import { MediaPreview } from "@/components/MediaPreview";
import { PhotoLightbox } from "@/components/PhotoLightbox";
import { UploadingDots } from "@/components/UploadingDots";
import { PhoneHandoff } from "@/components/PhoneHandoff";
import { JobLimitModal } from "@/components/JobLimitModal";
import { attachmentFileName, documentTypeLabel, isDocumentUrl } from "@/lib/media";
import { personalizeEventMessage } from "@/lib/conversationText";
import { ReportContentModal } from "@/components/ReportContentModal";
import { hasRecentlyReported, markReported } from "@/lib/reportedContent";

// Documenti accettati dall'opzione "File" del menu allegati (richiesta
// esplicita dell'utente: "in modo che puo essere caricata anche la fattura
// o ricevuta") — stesso elenco chiuso già validato lato server
// (ALLOWED_TIMELINE_DOCUMENT_MIME_TYPES, guided-requests.controller.ts).
const DOCUMENT_ACCEPT = ".pdf,.doc,.docx,.xls,.xlsx";

const MAX_UPDATE_MEDIA = 5;
// Poll di riserva mentre la conversazione resta aperta — non più la sola
// fonte di aggiornamento (CTO: "socket.io vs websocket vs alternative",
// SSE scelta per questo stadio del progetto): un nuovo messaggio arriva
// ora quasi istantaneo via `realtimeBus`/`AuthContext`, il poll resta solo
// come rete di sicurezza per una disconnessione SSE momentanea — intervallo
// allungato di conseguenza rispetto a prima (era 4s, l'unica fonte allora).
const TIMELINE_POLL_MS = 20_000;

const ACTOR_LABEL: Record<ConversationEvent["actor"], string> = {
  CLIENT: "Cliente",
  PROFESSIONAL: "Professionista",
  SYSTEM: "Sistema",
};

// Sfondo "nuvoletta" per attore — richiesta esplicita dell'utente ("crea
// una sorta di nuvoletta colorata, differenziando i colori in base a se è
// il cliente e professionista"). Due tinte già esistenti nella palette,
// nessun nuovo token: `cianografiaVelo` (verde menta, stesso accento già
// usato per l'etichetta "Cliente") e `gesso` (pesca chiaro, già lo sfondo
// pagina — qui riusato come tinta neutra distinta dal verde, non
// `ottone`: quel colore è riservato ai soli contesti di pagamento/boost,
// CLAUDE.md).
const ACTOR_BUBBLE_BG: Record<ConversationEvent["actor"], string> = {
  CLIENT: brand.cianografiaVelo,
  PROFESSIONAL: brand.gesso,
  SYSTEM: "transparent",
};

/** Solo l'ora sotto ogni messaggio (docs/CHANGELOG.md §198): il giorno lo dice il separatore sopra. Fuso orario del browser. */
function formatEventTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" });
}

/** Etichetta del separatore di giorno: "Oggi", "Ieri", altrimenti "8 ottobre 2026". */
function formatDayLabel(iso: string): string {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "Oggi";
  if (date.toDateString() === yesterday.toDateString()) return "Ieri";
  return date.toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });
}

/** Voci del menu "allega" accanto al campo del messaggio. */
const ATTACH_OPTIONS = [
  { kind: "camera", icon: "camera", label: "Fotocamera", hint: null },
  // Solo da computer, come nella richiesta di preventivo (docs/changelog/2026-12-15-video-dal-telefono.md).
  { kind: "phone", icon: "smartphone", label: "Dal telefono", hint: "Con il codice QR" },
  // I video al massimo 1 minuto (docs/changelog/2026-11-18-video-che-carica-ancora.md).
  { kind: "gallery", icon: "video", label: "Foto o video", hint: "Video al massimo 1 minuto" },
  { kind: "document", icon: "file-text", label: "File", hint: null },
] as const;

/**
 * Corpo della cronologia cliente↔professionista di una richiesta guidata —
 * estratto da `TimelineModal` (che ora ne resta un thin wrapper per i 5
 * mount point esistenti come popup, CLAUDE.md) per essere riusabile anche
 * **inline**, senza backdrop, nel pannello di conversazione della pagina
 * `/chat` (richiesta esplicita dell'utente: "quando si clicca su una chat
 * non deve aprirsi piu come popup ma aprirlo sulla parte restante dello
 * schermo"). Riempie sempre il proprio contenitore (`width/height: 100%`),
 * mai una dimensione propria fissa — la sceglie chi la monta (un popup con
 * `maxWidth`/`maxHeight`, o un pannello a piena altezza).
 */
export function ConversationView({
  token,
  guidedRequestId,
  professionalProfileId,
  viewerRole,
  otherPartyName,
  otherPartyImageUrl,
  onOpenClientProfile,
  onBack,
  backIcon = "x",
  escapeToBack = false,
  title = "Cronologia della richiesta",
  requestDescription,
  requestPhotoUrl,
  onOpenRequest,
  initialMessage,
}: {
  token: string;
  guidedRequestId: string;
  professionalProfileId: string;
  /** Determina quale lato mostra i messaggi di chi sta guardando (richiesta
      esplicita dell'utente: "sulla parte sinistra ci saranno gli
      aggiornamenti dell'altra parte") — i messaggi SYSTEM restano sempre
      centrati, non hanno un "lato". */
  viewerRole: "CLIENT" | "PROFESSIONAL";
  /**
   * Nome reale dell'altra parte del thread (nome del cliente, più il cognome a preventivo accettato, se
   * `viewerRole` è "PROFESSIONAL", nome attività del professionista se è
   * "CLIENT") — richiesta esplicita dell'utente: "al posto di cliente e
   * professionista deve esserci scritto il nome esatto". Ogni chiamante lo
   * ha già a disposizione nei propri dati (nessuna nuova chiamata API).
   * `null`/assente ricade sull'etichetta generica "Cliente"/"Professionista"
   * (es. account eliminato, dato non ancora noto).
   */
  otherPartyName?: string | null;
  /** Mostrata nell'intestazione (richiesta esplicita dell'utente per la pagina /chat: "nome e ultimo messaggio... sulla parte sinistra", l'intestazione del pannello ripete lo stesso nome per chiarezza). */
  otherPartyImageUrl?: string | null;
  /**
   * Richiesta esplicita dell'utente: "se si clicca sul nome del cliente...
   * deve aprirsi la pagina relativa" — il cliente non ha un profilo
   * pubblico in questo marketplace (solo i professionisti ne hanno uno,
   * CLAUDE.md §20/§45), quindi "la pagina relativa" è la stessa
   * `ClientProfileModal` già usata altrove per lo stesso identico cliente
   * (es. `RequestCard`, `/dashboard/richieste`) — passata dal chiamante
   * che ha già i dati per aprirla, mai duplicata qui.
   */
  onOpenClientProfile?: () => void;
  /** Controllo indietro/chiudi nell'intestazione — "✕" per un popup (TimelineModal), freccetta "←" per il pannello a schermo intero da mobile (richiesta esplicita dell'utente). Assente (nessun controllo) quando la vista non ha una "chiusura" ovvia, es. il pannello desktop della pagina /chat. */
  onBack?: () => void;
  backIcon?: "x" | "chevron-left";
  /** Solo per l'uso a popup (TimelineModal): Escape chiude. Il pannello inline della pagina /chat non lo attiva — Escape mentre si scrive un messaggio non deve far perdere la bozza uscendo dalla conversazione. */
  escapeToBack?: boolean;
  title?: string;
  /** Descrizione del lavoro sotto il nome in intestazione (docs/CHANGELOG.md §198); senza, resta "Cronologia della richiesta". */
  requestDescription?: string | null;
  /**
   * Prima foto della richiesta, piccola a destra nell'intestazione: un tocco
   * apre la richiesta con tutte le foto
   * (docs/changelog/2026-11-03-foto-richiesta-nei-messaggi.md). Solo nella
   * pagina /chat: le finestre si aprono dalla richiesta, che le mostra già.
   */
  requestPhotoUrl?: string | null;
  onOpenRequest?: () => void;
  /** Messaggio già scritto nella casella, da controllare e mandare (rubrica "I miei clienti", "Proponi una data"). */
  initialMessage?: string;
}) {
  // Fuori da React Compiler: usa `<style jsx>` (docs/CHANGELOG.md §345).
  "use no memo";
  const router = useRouter();
  // Nomi cliccabili da entrambe le parti (docs/CHANGELOG.md §149, richiesta
  // esplicita dell'utente): professionista → profilo pubblico; cliente →
  // la sua scheda (vista dal professionista) o il proprio Account (visto
  // da sé). Se il chiamante non ha passato `onOpenClientProfile` (es. la
  // pagina /chat), la scheda si carica qui al clic dalle richieste
  // ricevute: stessi dati di `RequestCard`, niente contatti prima
  // dell'accettazione (CLAUDE.md §5.9).
  const [clientCard, setClientCard] = useState<{ name: string; detailsUnlocked: boolean; imageUrl: string | null } | null>(null);
  // "Segnala" su un messaggio dell'altra parte (docs/changelog/2026-11-02-collaudo-recensioni-abusi.md).
  const [reportEventId, setReportEventId] = useState<string | null>(null);
  const [reportedIds, setReportedIds] = useState<Set<string>>(() => new Set());
  async function openClientCard() {
    try {
      const leads = await apiClient.myLeads(token);
      const request = leads.find((lead) => lead.guidedRequest.id === guidedRequestId)?.guidedRequest;
      setClientCard({
        name: request?.clientName ?? otherPartyName ?? ACTOR_LABEL.CLIENT,
        detailsUnlocked: request?.clientDetailsUnlocked ?? false,
        imageUrl: request ? request.clientImageUrl : (otherPartyImageUrl ?? null),
      });
    } catch {
      setClientCard({ name: otherPartyName ?? ACTOR_LABEL.CLIENT, detailsUnlocked: false, imageUrl: otherPartyImageUrl ?? null });
    }
  }
  function openProfileOf(actor: ConversationEvent["actor"]): (() => void) | undefined {
    if (actor === "PROFESSIONAL") return () => router.push(`/professionista/${professionalProfileId}`);
    if (actor !== "CLIENT") return undefined;
    if (viewerRole === "CLIENT") return () => router.push("/account");
    return onOpenClientProfile ?? (() => void openClientCard());
  }
  const otherActor: ConversationEvent["actor"] = viewerRole === "PROFESSIONAL" ? "CLIENT" : "PROFESSIONAL";
  const headerOnPress = openProfileOf(otherActor);

  // Nelle chat a finestra (Richieste, Agenda) chi apre non passa la
  // descrizione: la si prende dall'elenco chat, una sola chiamata
  // all'apertura (docs/CHANGELOG.md §198).
  const [fetchedDescription, setFetchedDescription] = useState<string | null>(null);
  useEffect(() => {
    if (requestDescription !== undefined) return;
    let cancelled = false;
    apiClient
      .myChatThreads(token)
      .then((threads) => {
        const thread = threads.find((t) => t.guidedRequestId === guidedRequestId && t.professionalProfileId === professionalProfileId);
        if (!cancelled) setFetchedDescription(thread?.requestDescription ?? null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [token, guidedRequestId, professionalProfileId, requestDescription]);
  const headerDescription = requestDescription ?? fetchedDescription;

  const [events, setEvents] = useState<ConversationEvent[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [message, setMessage] = useState(initialMessage ?? "");
  const [mediaUrls, setMediaUrls] = useState<string[]>([]);
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [tooLongVideo, setTooLongVideo] = useState<{ file: File; duration: string } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  // Prima risposta con i lavori esauriti (docs/CHANGELOG.md §362): la stessa
  // finestra del preventivo, con la richiesta e il livello superiore.
  const [jobLimit, setJobLimit] = useState<{ sub: MySubscription; request: string } | null>(null);

  async function openJobLimit(): Promise<boolean> {
    try {
      const [sub, leads] = await Promise.all([apiClient.getMySubscription(token), apiClient.myLeads(token)]);
      const request = leads.find((lead) => lead.guidedRequest.id === guidedRequestId)?.guidedRequest;
      setJobLimit({ sub, request: request ? `${request.categoryLabel} · ${request.city}` : "questa richiesta" });
      return true;
    } catch {
      return false;
    }
  }
  const [openPhoto, setOpenPhoto] = useState<{ photos: string[]; index: number } | null>(null);
  // Tre input distinti al posto di un unico "+" (richiesta esplicita
  // dell'utente: "al posto del file più, metti il simbolo di una graffetta
  // per allegare, e fai selezionare: fotocamera, foto/video, File"):
  // stesso `handleMediaChange` per tutti e tre, solo `accept`/`capture`
  // cambia — il backend valida comunque il tipo reale del file caricato.
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const documentInputRef = useRef<HTMLInputElement>(null);
  const [isAttachMenuOpen, setIsAttachMenuOpen] = useState(false);
  const attachMenuContainerRef = useRef<HTMLDivElement>(null);
  // Fotocamera vera sia da telefono che da computer (richiesta esplicita
  // dell'utente: "devi aprire la fotocamera del telefono o del computer").
  // Su un telefono, `cameraInputRef` con `capture="environment"` apre già
  // l'app fotocamera nativa del sistema operativo — è il modo più
  // affidabile, nessuna interfaccia da costruire. Su un computer, quello
  // stesso attributo non ha alcun effetto garantito (non esiste un'app
  // fotocamera di sistema equivalente per ogni browser/OS): serve una vera
  // cattura in-app via `getUserMedia`. `videoRef`/`cameraStream`/
  // `cameraError` sostengono l'overlay `CameraCaptureOverlay` più sotto in
  // questo file, montato solo su richiesta (mai un permesso fotocamera
  // chiesto in anticipo senza un'azione esplicita dell'utente).
  const videoRef = useRef<HTMLVideoElement>(null);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  // "Dal telefono" (Luca 15/12/2026, docs/changelog/2026-12-15-video-dal-telefono.md):
  // da computer un codice QR, come nella richiesta di preventivo; foto e video
  // arrivano qui come file e si caricano come quelli scelti dal computer.
  const [isPhoneHandoffOpen, setIsPhoneHandoffOpen] = useState(false);
  const [isComputer, setIsComputer] = useState(false);
  const attachButtonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // Dopo il primo disegno: il server non sa se è un telefono.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsComputer(!(/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) || navigator.maxTouchPoints > 2));
  }, []);
  // Da computer "Foto o video" vuol dire i file del computer: lo si dice, così non sembra un doppione di "Dal telefono".
  const attachOptions = ATTACH_OPTIONS.filter((item) => item.kind !== "phone" || isComputer).map((item) =>
    item.kind === "gallery" && isComputer ? { ...item, hint: "Dal computer, video al massimo 1 minuto" } : item,
  );

  function closePhoneHandoff() {
    setIsPhoneHandoffOpen(false);
    attachButtonRef.current?.focus();
  }

  /** Più file insieme dal telefono: uno dopo l'altro, come se si fossero scelti uno alla volta. */
  async function uploadFiles(files: File[]) {
    for (const file of files) await uploadFile(file);
  }

  function stopCameraStream() {
    cameraStream?.getTracks().forEach((track) => track.stop());
    setCameraStream(null);
  }

  async function handleCameraOption() {
    setIsAttachMenuOpen(false);
    // Stesso principio "touch primario" già in uso altrove nel progetto
    // per distinguere telefono/computer — un telefono ha già un'app
    // fotocamera di sistema più affidabile di qualunque overlay costruito
    // qui, un computer no.
    const isMobile =
      typeof navigator !== "undefined" && (/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) || navigator.maxTouchPoints > 2);
    if (isMobile) {
      cameraInputRef.current?.click();
      return;
    }
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      // Nessuna webcam API disponibile (browser molto vecchio, contesto non
      // sicuro): ripiega sul selettore file nativo invece di restare bloccati
      // su un'azione che non può funzionare.
      cameraInputRef.current?.click();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      setCameraStream(stream);
    } catch {
      // Permesso negato o nessuna webcam collegata: stesso ripiego sul
      // selettore file nativo, mai lasciare l'utente bloccato su un errore
      // senza alternativa.
      cameraInputRef.current?.click();
    }
  }

  useEffect(() => {
    if (videoRef.current && cameraStream) videoRef.current.srcObject = cameraStream;
  }, [cameraStream]);

  useEffect(() => stopCameraStream, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function capturePhoto() {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    stopCameraStream();
    if (!blob) {
      setMediaError("Impossibile catturare la foto dalla fotocamera.");
      return;
    }
    await uploadFile(new File([blob], `foto-${new Date().getTime()}.jpg`, { type: "image/jpeg" }));
  }

  function openAttachOption(kind: (typeof ATTACH_OPTIONS)[number]["kind"]) {
    if (kind === "camera") return void handleCameraOption();
    if (kind === "phone") {
      setIsAttachMenuOpen(false);
      setIsPhoneHandoffOpen(true);
      return;
    }
    openAttachPicker(kind);
  }

  function openAttachPicker(kind: "gallery" | "document") {
    setIsAttachMenuOpen(false);
    (kind === "gallery" ? galleryInputRef : documentInputRef).current?.click();
  }

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const shouldAutoScrollRef = useRef(true);
  const lastEventIdRef = useRef<string | null>(null);

  function isNearBottom(): boolean {
    const el = scrollContainerRef.current;
    if (!el) return true;
    return el.scrollHeight - el.scrollTop - el.clientHeight < 140;
  }

  useEffect(() => {
    apiClient
      .guidedRequestTimeline(token, guidedRequestId, professionalProfileId)
      .then((fresh) => {
        setEvents(fresh);
        lastEventIdRef.current = fresh[fresh.length - 1]?.id ?? null;
      })
      .catch((err) => setLoadError(err instanceof Error ? err.message : "Errore nel caricamento della cronologia."));
  }, [token, guidedRequestId, professionalProfileId]);

  // Chat a schermo: i suoi messaggi nuovi non fanno popup né suono (§332).
  useEffect(() => markConversationOpen(guidedRequestId, professionalProfileId), [guidedRequestId, professionalProfileId]);

  // Push in tempo reale (CTO — SSE): un evento "chat_message" per QUESTA
  // esatta coppia richiesta+professionista viene aggiunto subito, senza
  // aspettare il poll di riserva sotto. Deduplicato per id (lo stesso
  // evento potrebbe comunque arrivare anche dal poll in un giro di
  // sovrapposizione — mai un doppio messaggio a schermo).
  useEffect(() => {
    return subscribeRealtimeEvents((realtimeEvent) => {
      if (realtimeEvent.kind !== "chat_message") return;
      if (realtimeEvent.guidedRequestId !== guidedRequestId || realtimeEvent.professionalProfileId !== professionalProfileId) return;
      setEvents((prev) => {
        if (prev?.some((e) => e.id === realtimeEvent.event.id)) return prev;
        lastEventIdRef.current = realtimeEvent.event.id;
        shouldAutoScrollRef.current = isNearBottom();
        return [...(prev ?? []), realtimeEvent.event];
      });
    });
  }, [guidedRequestId, professionalProfileId]);

  // Poll di riserva (vedi TIMELINE_POLL_MS sopra): confronta solo l'id
  // dell'ultimo evento per evitare un re-render ad ogni tick quando non è
  // cambiato nulla — refetch completo, nessun endpoint "solo i nuovi"
  // introdotto apposta (la cronologia di una singola richiesta resta
  // piccola, CLAUDE.md §7).
  useEffect(() => {
    const interval = setInterval(() => {
      apiClient
        .guidedRequestTimeline(token, guidedRequestId, professionalProfileId)
        .then((fresh) => {
          const freshLastId = fresh[fresh.length - 1]?.id ?? null;
          if (freshLastId === lastEventIdRef.current) return;
          lastEventIdRef.current = freshLastId;
          setEvents(fresh);
        })
        .catch(() => {});
    }, TIMELINE_POLL_MS);
    return () => clearInterval(interval);
  }, [token, guidedRequestId, professionalProfileId]);

  useEffect(() => {
    if (!events) return;
    if (shouldAutoScrollRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [events]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      if (isPhoneHandoffOpen) {
        closePhoneHandoff();
        return;
      }
      // Stesso principio già in uso per `openPhoto`: un Escape mentre la
      // cattura fotocamera è aperta deve chiudere solo quella, non anche
      // il resto (stesso bug del "doppio Escape" già corretto altrove per
      // PhotoLightbox/BookingDetailPanel).
      if (cameraStream) {
        stopCameraStream();
        return;
      }
      if (escapeToBack && !openPhoto) onBack?.();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onBack, escapeToBack, openPhoto, cameraStream, isPhoneHandoffOpen]);

  useEffect(() => {
    if (!isAttachMenuOpen) return;
    function handleClickOutside(event: MouseEvent) {
      if (attachMenuContainerRef.current && !attachMenuContainerRef.current.contains(event.target as Node)) {
        setIsAttachMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isAttachMenuOpen]);

  // Estratto da `handleMediaChange` (che resta il gestore dei tre `<input
  // type="file">`): riusato anche dalla cattura fotocamera desktop
  // (`CameraCaptureOverlay`, sotto), che produce un `File` senza passare
  // da un `<input>` — stessa identica pipeline di upload/errore per
  // entrambe le sorgenti.
  async function uploadFile(file: File, keepFirstMinute = false) {
    setMediaError(null);
    setTooLongVideo(null);
    setIsUploadingMedia(true);
    setUploadProgress(0);
    try {
      // Peso e durata controllati prima, video direttamente a Cloudinary con la
      // percentuale; "Invia" resta fermo finché non è caricato
      // (docs/changelog/2026-11-18-video-che-carica-ancora.md).
      // Tenuto il primo minuto: la durata non si ricontrolla, taglia Cloudinary.
      if (!keepFirstMinute) await checkMediaFile(file);
      const url = await uploadMediaFile(token, file, { forChat: true, onProgress: setUploadProgress });
      setMediaUrls((prev) => [...prev, url].slice(0, MAX_UPDATE_MEDIA));
    } catch (err) {
      // Video oltre il minuto: due scelte invece dell'errore.
      if (err instanceof MediaTooLongError) setTooLongVideo({ file, duration: durationText(err.seconds) });
      else setMediaError(uploadErrorMessage(err));
    } finally {
      setIsUploadingMedia(false);
    }
  }

  async function handleMediaChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    await uploadFile(file);
  }

  function removeMedia(url: string) {
    setMediaUrls((prev) => prev.filter((u) => u !== url));
  }

  // Click su una miniatura di un evento: un documento (PDF/Word/Excel) non
  // è "ingrandibile" in un lightbox fatto per immagini/video — richiesta
  // esplicita dell'utente: deve poter essere scaricato da chi lo riceve,
  // non solo aperto in anteprima. Le sole foto/video dell'evento restano
  // navigabili in `PhotoLightbox`. Passa dal nostro stesso backend
  // (`apiClient.downloadTimelineAttachment`, proxy server-to-server con
  // `Content-Disposition: attachment` impostato da noi): il blob risultante
  // è scaricato da un URL `blob:`, sempre trattato come "stessa origine" da
  // qualunque browser — nessuna dipendenza dal comportamento della CDN
  // esterna.
  async function openMediaAt(urls: string[], url: string) {
    if (isDocumentUrl(url)) {
      setMediaError(null);
      try {
        const { blob, filename } = await apiClient.downloadTimelineAttachment(token, url);
        const blobUrl = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = blobUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);
      } catch (err) {
        setMediaError(err instanceof Error ? err.message : "Impossibile scaricare il file.");
      }
      return;
    }
    const viewable = urls.filter((u) => !isDocumentUrl(u));
    const index = viewable.indexOf(url);
    setOpenPhoto({ photos: viewable, index: index === -1 ? 0 : index });
  }

  const canSend = (message.trim().length > 0 || mediaUrls.length > 0) && !isSubmitting && !isUploadingMedia;

  // Il campo cresce col testo fino a ~6 righe, poi scorre (max-height nel
  // CSS del riquadro); torna a una riga dopo l'invio.
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [message]);

  async function handleSubmit() {
    if (isSubmitting || isUploadingMedia) return;
    if (!message.trim() && mediaUrls.length === 0) {
      setSubmitError("Scrivi un messaggio o allega almeno una foto/video.");
      return;
    }
    setSubmitError(null);
    setIsSubmitting(true);
    try {
      const created = await apiClient.addTimelineUpdate(token, guidedRequestId, { professionalProfileId, message, mediaUrls });
      lastEventIdRef.current = created.id;
      shouldAutoScrollRef.current = true;
      // Deduplicato per id, stesso principio del push SSE sopra: il
      // backend pubblica l'evento "chat_message" a ENTRAMBE le parti del
      // thread, incluso chi lo ha appena inviato (`TimelineService.
      // publishChatMessage`) — se l'eco SSE del proprio messaggio arriva
      // prima che questa POST si risolva, senza questo controllo il
      // messaggio veniva aggiunto due volte (bug reale segnalato
      // dall'utente: "quando invio un messaggio lo invia due volte").
      setEvents((prev) => (prev?.some((e) => e.id === created.id) ? prev : [...(prev ?? []), created]));
      setMessage("");
      setMediaUrls([]);
    } catch (err) {
      if (viewerRole === "PROFESSIONAL" && err instanceof ApiError && err.status === 403 && err.message === JOB_LIMIT_REACHED_MESSAGE && (await openJobLimit())) return;
      setSubmitError(err instanceof Error ? err.message : "Errore durante l'invio dell'aggiornamento.");
    } finally {
      setIsSubmitting(false);
    }
  }

  // Foto/video e documenti di un messaggio, sia nelle nuvolette sia nei
  // messaggi automatici (che possono averne, es. la segnalazione del
  // professionista, §197).
  function renderEventMedia(event: ConversationEvent) {
    // Lavoro annullato: il professionista non vede più foto e file del cliente
    // mandati mentre il lavoro era preso (docs/changelog/2026-12-14-migliorie-attacchi.md).
    if (event.mediaWithheld) {
      return (
        <Text color={brand.grafite70} fontSize={14} fontStyle="italic">
          {event.mediaWithheld === 1 ? "Allegato non più visibile" : `${event.mediaWithheld} allegati non più visibili`}: il lavoro è stato annullato.
        </Text>
      );
    }
    if (event.mediaUrls.length === 0) return null;
    return (
      <XStack gap="2" flexWrap="wrap">
        {event.mediaUrls.map((url) =>
          // Un documento (PDF/Word/Excel) deve mostrare già
          // il proprio nome in chat, non solo un'icona
          // generica "PDF" — richiesta esplicita
          // dell'utente ("deve essere già visibile il nome
          // del file in chat"): chip icona+nome invece
          // della tessera quadrata riservata a foto/video.
          isDocumentUrl(url) ? (
            <XStack
              key={url}
              alignItems="center"
              gap="1-5"
              maxWidth={200}
              paddingHorizontal="2"
              paddingVertical="1-5"
              borderRadius="2"
              borderWidth={1}
              borderColor={brand.filetto}
              backgroundColor={brand.calce}
              cursor="pointer"
              onPress={() => openMediaAt(event.mediaUrls, url)}
              role="button"
            >
              <Icon name="file-text" size={14} color={brand.cianografiaScuro} />
              <Text fontSize={13} color={brand.grafite} numberOfLines={1} flexShrink={1}>
                {attachmentFileName(url) ?? `Documento.${documentTypeLabel(url).toLowerCase()}`}
              </Text>
            </XStack>
          ) : (
            <MediaPreview
              key={url}
              url={url}
              onClick={() => openMediaAt(event.mediaUrls, url)}
              style={{ width: 64, height: 64, borderRadius: 10, cursor: "pointer", border: `1px solid ${brand.filetto}` }}
            />
          ),
        )}
      </XStack>
    );
  }

  return (
    // `flex={1}` + `minHeight={0}`, non `height="100%"` (bug reale
    // segnalato dall'utente: "le chat che sono rimaste popup... non
    // viene visualizzata correttamente" da /dashboard/richieste e
    // dall'agenda). `height:"100%"` è un'unità percentuale: si risolve
    // solo contro un antenato con un'altezza DEFINITA, non contro uno che
    // ha solo `maxHeight` (il caso di `TimelineModal.tsx`, che imposta
    // solo `maxHeight="85vh"` sul contenitore del popup, mai un `height`
    // esplicito) — per spec CSS quell'antenato resta "auto" agli occhi
    // del calcolo percentuale, quindi il 100% veniva ignorato e questo
    // YStack cresceva alla sua altezza naturale di contenuto (verificato:
    // oltre 1100px con una decina di messaggi, contro i 765px disponibili
    // del popup), tagliato a metà da `overflow:hidden` del genitore —
    // intestazione e casella di invio finivano fuori dall'area visibile.
    // `flex:1` non ha questo problema: si distribuisce sempre contro
    // l'altezza EFFETTIVA (già vincolata da `maxHeight`) del contenitore
    // flex padre, funziona identico sia qui (popup) sia nel pannello
    // inline di `/chat` (altezza vera in px/vh su `.chat-conversation-pane`,
    // mai stato rotto lì). `minHeight={0}` evita che il minimo di
    // contenuto predefinito di un flex item (`min-height:auto`) blocchi
    // comunque la riduzione, stesso principio già applicato all'area
    // scrollabile dei messaggi qui sotto (`minHeight: 0` nello style
    // inline).
    <YStack width="100%" flex={1} minHeight={0} backgroundColor={brand.calce} overflow="hidden">
      <XStack justifyContent="space-between" alignItems="center" flexShrink={0} paddingHorizontal="5" paddingTop="5" paddingBottom="3">
        <XStack alignItems="center" gap="3" flex={1} minWidth={0}>
          {onBack && backIcon === "chevron-left" ? (
            <XStack
              width={32}
              height={32}
              alignItems="center"
              justifyContent="center"
              cursor="pointer"
              onPress={onBack}
              role="button"
              aria-label="Torna all'elenco delle chat"
              flexShrink={0}
            >
              <Icon name="chevron-left" size={22} color={brand.grafite} />
            </XStack>
          ) : null}
          {/* Nome+foto dell'altra parte in intestazione quando disponibili
              (richiesta implicita dal nuovo pannello inline di /chat: nel
              layout a due colonne l'elenco a sinistra non resta sempre
              visibile su mobile mentre la conversazione è aperta, serve
              sapere "con chi" anche qui) — ricade sul titolo generico
              altrove (i 5 punti di montaggio esistenti come popup, dove
              questo comportamento è invariato rispetto a prima). */}
          {otherPartyName ? (
            // Foto e nome sono un solo comando (docs/changelog/2026-12-14-migliorie-attacchi.md):
            // prima erano due ("Apri il profilo di …" sulla foto e sul nome),
            // due tappe uguali con la tastiera, e il nome detto non conteneva
            // quello scritto (WCAG 2.5.3). Ora il nome è il testo che si vede.
            <XStack
              flex={1}
              minWidth={0}
              alignItems="center"
              gap="3"
              cursor={headerOnPress ? "pointer" : undefined}
              onPress={headerOnPress}
              role={headerOnPress ? "button" : undefined}
              className={headerOnPress ? "chat-header-profile" : undefined}
            >
              {/* Foto a 40px in una zona da toccare di 44px, comoda dal telefono (§226). */}
              <XStack width={44} height={44} alignItems="center" justifyContent="center" flexShrink={0}>
                <Avatar name={otherPartyName} imageUrl={otherPartyImageUrl} size={40} />
              </XStack>
              <YStack minWidth={0} flex={1}>
                <Text fontFamily="heading" fontWeight="800" fontSize="5" color={brand.grafite} numberOfLines={1} className="chat-header-name">
                  {headerOnPress ? <span className="sr-only">Apri il profilo di </span> : null}
                  {otherPartyName}
                </Text>
                <Text fontSize={13} color={brand.grafite70} numberOfLines={1}>
                  {headerDescription?.trim() || "Cronologia della richiesta"}
                </Text>
              </YStack>
            </XStack>
          ) : (
            <Text fontFamily="heading" fontWeight="800" fontSize="6" color={brand.grafite} numberOfLines={1}>
              {title}
            </Text>
          )}
          {requestPhotoUrl && onOpenRequest ? (
            <XStack
              width={44}
              height={44}
              alignItems="center"
              justifyContent="center"
              flexShrink={0}
              cursor="pointer"
              onPress={onOpenRequest}
              role="button"
              aria-label="Apri la richiesta con le foto"
            >
              <YStack width={40} height={40} borderRadius={10} overflow="hidden" backgroundColor={brand.gesso}>
                <Image src={requestPhotoUrl} alt="" width={40} height={40} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              </YStack>
            </XStack>
          ) : null}
        </XStack>
        {onBack && backIcon === "x" ? (
          // 44x44 attorno alla ✕: prima era grande quanto il segno (collaudo D-07).
          <XStack width={44} height={44} marginVertical={-8} marginRight={-10} borderRadius={999} alignItems="center" justifyContent="center" cursor="pointer" onPress={onBack} role="button" aria-label="Chiudi">
            <Text fontSize="5" color={brand.grafite70}>
              ✕
            </Text>
          </XStack>
        ) : null}
      </XStack>

      {/* Avviso di sicurezza sempre visibile in cima alla chat
          (docs/CHANGELOG.md §166, richiesta esplicita dell'utente). */}
      <XStack
        gap="2"
        alignItems="center"
        paddingHorizontal="3"
        paddingVertical="2"
        marginHorizontal={20}
        marginTop="3"
        marginBottom="2"
        flexShrink={0}
        borderRadius="3"
        backgroundColor={brand.cianografiaVelo}
        role="note"
      >
        <YStack flexShrink={0}>
          <Icon name="shield-check" size={16} color={brand.cianografiaScuro} strokeWidth={1.75} />
        </YStack>
        {/* Una riga sola (docs/CHANGELOG.md §198): il dettaglio è in /sicurezza. */}
        <Text fontSize={13} color={brand.grafite} flex={1}>
          Resta in questa chat: non condividere numeri, dati personali o QR code.{" "}
          <Link href="/sicurezza" target="_blank" style={{ color: brand.cianografiaScuro, fontWeight: 700 }}>
            Scopri di più
          </Link>
        </Text>
      </XStack>
      {/* Unica regione scorrevole del pannello — intestazione e modulo di
          invio restano sempre visibili sopra/sotto, come in una chat vera,
          invece di scorrere via insieme ai messaggi su una cronologia
          lunga. */}
      <div
        ref={scrollContainerRef}
        // I messaggi nuovi vengono letti dal lettore di schermo appena arrivano (migliorie del controllo dell'8/11).
        role="log"
        aria-label="Messaggi"
        onScroll={() => {
          shouldAutoScrollRef.current = isNearBottom();
        }}
        style={{ flex: 1, overflowY: "auto", paddingLeft: 20, paddingRight: 20, minHeight: 0 }}
      >
        <YStack gap="3" paddingBottom="2">
          {loadError ? (
            <Text color={brand.urgenza} fontSize={16}>
              {loadError}
            </Text>
          ) : events === null ? (
            <Text color={brand.grafite70} fontSize={16}>
              Caricamento...
            </Text>
          ) : events.length === 0 ? (
            <Text color={brand.grafite70} fontSize={16}>
              Nessun aggiornamento ancora.
            </Text>
          ) : (
            events.map((event, index) => {
              // Separatore di giorno quando la data cambia rispetto al
              // messaggio prima (docs/CHANGELOG.md §198, come nella chat
              // d'esempio mandata dall'utente).
              const dayLabel = formatDayLabel(event.createdAt);
              const previous = events[index - 1];
              const daySeparator =
                !previous || formatDayLabel(previous.createdAt) !== dayLabel ? (
                  <Text fontSize={13} fontWeight="600" color={brand.grafite70} textAlign="center" paddingTop="1">
                    {dayLabel}
                  </Text>
                ) : null;
              if (event.actor === "SYSTEM" || event.automatic) {
                // Eventi automatici (fan-out, scadenze, e da §198 anche
                // quelli scritti dal sistema a nome di una parte, "Il
                // cliente ha accettato il preventivo"): mai un "lato",
                // restano centrati e discreti — non sono un messaggio
                // scritto a mano.
                return (
                  <Fragment key={event.id}>
                    {daySeparator}
                    {/* In un riquadro per essere più visibili (richiesta
                        esplicita dell'utente, §198): bianco con bordo,
                        distinto dalle nuvolette colorate. */}
                    {/* Una riga compatta con l'ora accanto, in seconda persona
                        per chi ha fatto l'azione (docs/CHANGELOG.md §349). */}
                    <YStack
                      gap="1"
                      alignItems="center"
                      alignSelf="center"
                      maxWidth="90%"
                      paddingHorizontal="3"
                      paddingVertical={6}
                      borderRadius="3"
                      borderWidth={1}
                      borderColor={brand.filetto}
                      backgroundColor={brand.calce}
                    >
                      <Text fontSize={13} color={brand.grafite} textAlign="center">
                        {personalizeEventMessage(event.message, event.actor, viewerRole)}
                        <Text fontSize={13} color={brand.grafite70}>
                          {" · "}
                          {formatEventTime(event.createdAt)}
                        </Text>
                      </Text>
                      {renderEventMedia(event)}
                    </YStack>
                  </Fragment>
                );
              }
              // I messaggi di chi sta guardando vanno a destra (come in
              // qualunque chat), quelli dell'altra parte a sinistra —
              // richiesta esplicita dell'utente.
              const isMine = event.actor === viewerRole;
              const reported = reportedIds.has(event.id) || hasRecentlyReported("CHAT_MESSAGE", event.id);
              // Niente nome dentro la nuvoletta (docs/CHANGELOG.md §198): in
              // una chat a due il lato dice già chi scrive, il nome
              // dell'altra parte è nell'intestazione.
              return (
                <Fragment key={event.id}>
                  {daySeparator}
                  <YStack alignItems={isMine ? "flex-end" : "flex-start"} gap={2}>
                    <YStack
                      gap="1-5"
                      maxWidth="85%"
                      backgroundColor={ACTOR_BUBBLE_BG[event.actor]}
                      borderRadius="4"
                      borderTopRightRadius={isMine ? 4 : undefined}
                      borderTopLeftRadius={isMine ? undefined : 4}
                      paddingHorizontal="3"
                      paddingVertical="2-5"
                    >
                      {event.hidden ? (
                        <Text color={brand.grafite70} fontSize={15} fontStyle="italic">
                          Messaggio nascosto dopo una segnalazione.
                        </Text>
                      ) : event.message ? (
                        <Text color={brand.grafite} fontSize={16}>
                          {event.message}
                        </Text>
                      ) : null}
                      {renderEventMedia(event)}
                    </YStack>
                    {/* Link, IBAN o bonifico chiesti dall'altra parte: una riga di avviso, non un blocco
                        (docs/changelog/2026-12-11-attacchi-altri-siti.md, la truffa "paga qui" di Booking.com). */}
                    {!isMine && !event.hidden && event.message && chatPaymentWarning(event.message) ? (
                      // Stesso aspetto della riga "Resta in questa chat" in cima.
                      <XStack
                        gap="2"
                        alignItems="center"
                        maxWidth="85%"
                        paddingHorizontal="3"
                        paddingVertical="2"
                        borderRadius="3"
                        backgroundColor={brand.cianografiaVelo}
                        role="note"
                      >
                        <YStack flexShrink={0}>
                          <Icon name="shield-check" size={16} color={brand.cianografiaScuro} strokeWidth={1.75} />
                        </YStack>
                        <Text fontSize={13} color={brand.grafite} flexShrink={1}>
                          {chatPaymentWarningText(viewerRole)}{" "}
                          <Link href="/sicurezza" target="_blank" style={{ color: brand.cianografiaScuro, fontWeight: 700 }}>
                            Scopri di più
                          </Link>
                        </Text>
                      </XStack>
                    ) : null}
                    <XStack gap="1-5" alignItems="center" paddingHorizontal="1">
                      <Text fontSize={10} color={brand.grafite70}>
                        {formatEventTime(event.createdAt)}
                      </Text>
                      {/* Solo sui messaggi dell'altra parte, mai su quelli nascosti. */}
                      {!isMine && !event.hidden ? (
                        reported ? (
                          <Text fontSize={11} color={brand.grafite70}>
                            · Segnalato
                          </Text>
                        ) : (
                          <button type="button" className="report-message" onClick={() => setReportEventId(event.id)} aria-label="Segnala questo messaggio">
                            · Segnala
                          </button>
                        )
                      ) : null}
                    </XStack>
                  </YStack>
                </Fragment>
              );
            })
          )}
          <div ref={bottomRef} />
        </YStack>
      </div>

      {/* Riquadro di scrittura (docs/CHANGELOG.md §198, richiesta esplicita
          dell'utente con una chat di esempio): campo a pillola che cresce
          col testo, invio rotondo con freccia dentro il campo a destra,
          tasto rotondo "+" a sinistra per allegare. Stessa logica di invio e
          allegati di prima, cambia solo l'aspetto. */}
      <YStack gap="2" borderTopWidth={1} borderTopColor={brand.filetto} paddingHorizontal="4" paddingTop="3" paddingBottom="4" flexShrink={0}>
        {mediaUrls.length > 0 ? (
          <XStack gap="2" flexWrap="wrap" paddingLeft={52}>
            {mediaUrls.map((url) =>
              // Un documento non ancora inviato mostra già il proprio nome
              // reale (richiesta esplicita dell'utente, stesso principio
              // applicato sopra ai messaggi già inviati) — chip icona+nome
              // con un tasto "x" in coda invece della tessera quadrata con
              // l'overlay circolare usato per foto/video.
              isDocumentUrl(url) ? (
                <XStack
                  key={url}
                  alignItems="center"
                  gap="1-5"
                  maxWidth={220}
                  paddingHorizontal="2"
                  paddingVertical="1-5"
                  borderRadius="2"
                  borderWidth={1}
                  borderColor={brand.filetto}
                  backgroundColor={brand.gesso}
                  cursor="pointer"
                  onPress={() => openMediaAt(mediaUrls, url)}
                  role="button"
                >
                  <Icon name="file-text" size={14} color={brand.cianografiaScuro} />
                  <Text fontSize={13} color={brand.grafite} numberOfLines={1} flexShrink={1}>
                    {attachmentFileName(url) ?? `Documento.${documentTypeLabel(url).toLowerCase()}`}
                  </Text>
                  <YStack
                    width={16}
                    height={16}
                    borderRadius={8}
                    alignItems="center"
                    justifyContent="center"
                    cursor="pointer"
                    onPress={(e) => {
                      e.stopPropagation();
                      removeMedia(url);
                    }}
                    role="button"
                    aria-label="Rimuovi allegato"
                  >
                    <Icon name="x" size={11} color={brand.grafite70} strokeWidth={2} />
                  </YStack>
                </XStack>
              ) : (
                <YStack key={url} width={56} height={56} borderRadius="2" overflow="hidden" position="relative" borderWidth={1} borderColor={brand.filetto}>
                  <MediaPreview url={url} onClick={() => openMediaAt(mediaUrls, url)} style={{ cursor: "pointer" }} />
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
                    onPress={() => removeMedia(url)}
                    role="button"
                    aria-label="Rimuovi foto"
                  >
                    <Icon name="x" size={11} color="white" strokeWidth={2} />
                  </YStack>
                </YStack>
              ),
            )}
          </XStack>
        ) : null}
        {tooLongVideo ? (
          <VideoTooLongChoice
            duration={tooLongVideo.duration}
            recipient={viewerRole === "PROFESSIONAL" ? "al cliente" : "al professionista"}
            onKeep={() => void uploadFile(tooLongVideo.file, true)}
            onRetake={() => {
              setTooLongVideo(null);
              galleryInputRef.current?.click();
            }}
          />
        ) : null}
        {mediaError ? (
          <Text color={brand.urgenza} fontSize={13} paddingLeft={52}>
            {mediaError}
          </Text>
        ) : null}
        {isUploadingMedia && uploadProgress > 0 ? (
          <Text color={brand.grafite70} fontSize={13} paddingLeft={52}>
            Caricamento dell&apos;allegato: {Math.round(uploadProgress * 100)}%. Puoi inviare appena è pronto.
          </Text>
        ) : null}
        {reportEventId ? (
          <ReportContentModal
            targetType="CHAT_MESSAGE"
            targetLabel="questo messaggio"
            onClose={() => setReportEventId(null)}
            onSubmit={async (input) => {
              await apiClient.createContentReport(token, { targetType: "CHAT_MESSAGE", targetId: reportEventId, ...input });
              // Solo se la chiamata non ha lanciato (es. già segnalato nelle ultime 24 ore).
              markReported("CHAT_MESSAGE", reportEventId);
              setReportedIds((prev) => new Set(prev).add(reportEventId));
            }}
          />
        ) : null}
        {jobLimit ? (
          <JobLimitModal
            sub={jobLimit.sub}
            request={jobLimit.request}
            onClose={() => setJobLimit(null)}
            onUpgraded={() => {
              // Passaggio fatto senza lasciare il sito: il messaggio scritto parte subito.
              setJobLimit(null);
              void handleSubmit();
            }}
          />
        ) : null}
        {submitError ? (
          <Text color={brand.urgenza} fontSize={13} paddingLeft={52}>
            {submitError}
          </Text>
        ) : null}
        <XStack alignItems="flex-end" gap="2">
          {/* "+" rotondo con menu (Fotocamera, Foto o video, File) aperto
              verso l'alto: il tasto vive in fondo al pannello, un menu
              verso il basso finirebbe tagliato dal bordo. */}
          <YStack ref={attachMenuContainerRef as never} position="relative" flexShrink={0}>
            <button
              ref={attachButtonRef}
              type="button"
              className="composer-round composer-attach"
              disabled={isUploadingMedia || mediaUrls.length >= MAX_UPDATE_MEDIA}
              onClick={() => setIsAttachMenuOpen((open) => !open)}
              aria-label="Allega foto, video o documento"
              aria-expanded={isAttachMenuOpen}
              title={mediaUrls.length >= MAX_UPDATE_MEDIA ? `Massimo ${MAX_UPDATE_MEDIA} allegati` : "Allega"}
            >
              {isUploadingMedia ? <UploadingDots dotSize={4} /> : <Icon name="plus" size={22} color={brand.grafite} strokeWidth={1.75} />}
            </button>

            {isAttachMenuOpen ? (
              <YStack
                // Si apre morbida verso l'alto (globals.css, `.pop-in-up`).
                className="pop-in pop-in-up"
                position="absolute"
                bottom="100%"
                left={0}
                marginBottom="2"
                // Larghezza fissa: il menu sta sopra un pulsante piccolo e, a
                // misura libera, si stringeva fino a schiacciare icone e scritte.
                width={300}
                backgroundColor={brand.calce}
                borderRadius="3"
                overflow="hidden"
                zIndex={1200}
                borderWidth={1}
                borderColor={brand.filetto}
              >
                {attachOptions.map((item) => (
                  <XStack
                    key={item.label}
                    paddingHorizontal="4"
                    paddingVertical="3"
                    alignItems="center"
                    gap="2"
                    cursor="pointer"
                    backgroundColor={`hover:${brand.gesso}`}
                    onPress={() => openAttachOption(item.kind)}
                    role="button"
                  >
                    <YStack flexShrink={0} width={18} alignItems="center">
                      <Icon name={item.icon} size={18} color={brand.grafite} />
                    </YStack>
                    <YStack flex={1} minWidth={0}>
                      <Text fontSize={16} color={brand.grafite} fontWeight="600">
                        {item.label}
                      </Text>
                      {item.hint ? (
                        <Text fontSize={13} color={brand.grafite70}>
                          {item.hint}
                        </Text>
                      ) : null}
                    </YStack>
                  </XStack>
                ))}
              </YStack>
            ) : null}
          </YStack>

          <div className="composer-pill">
            <textarea
              ref={textareaRef}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              onKeyDown={(e) => {
                // Invio manda, Maiusc+Invio va a capo. Su telefono (puntatore
                // "grossolano") Invio va sempre a capo: lì si manda col tasto
                // freccia, come nelle app di messaggi.
                if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
                if (typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches) return;
                e.preventDefault();
                if (canSend) void handleSubmit();
              }}
              placeholder="Scrivi un messaggio"
              aria-label="Scrivi un messaggio"
              rows={1}
              maxLength={2000}
            />
            <button type="button" className="composer-round composer-send" disabled={!canSend} onClick={() => void handleSubmit()} aria-label="Invia">
              {isSubmitting ? <UploadingDots dotSize={4} color="#ffffff" /> : <Icon name="arrow-right" size={20} color="#ffffff" strokeWidth={2.25} />}
            </button>
          </div>
        </XStack>
        {isPhoneHandoffOpen
          ? createPortal(
              <div className="photo-sheet-layer photo-sheet-layer-center">
                <button type="button" className="photo-sheet-backdrop" aria-label="Chiudi" onClick={closePhoneHandoff} />
                <div className="photo-sheet photo-sheet-webcam" role="dialog" aria-modal="true" aria-label="Scatta dal telefono">
                  <PhoneHandoff
                    maxPhotos={Math.max(1, MAX_UPDATE_MEDIA - mediaUrls.length)}
                    allowVideo
                    forChat
                    onPhoto={(file) => void uploadFile(file)}
                    onPhotos={(files) => void uploadFiles(files)}
                    onDone={closePhoneHandoff}
                    onChooseFile={() => {
                      setIsPhoneHandoffOpen(false);
                      galleryInputRef.current?.click();
                    }}
                    onClose={closePhoneHandoff}
                  />
                </div>
              </div>,
              document.body,
            )
          : null}
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleMediaChange}
          disabled={isUploadingMedia}
          style={{ display: "none" }}
        />
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*,video/*"
          onChange={handleMediaChange}
          disabled={isUploadingMedia}
          style={{ display: "none" }}
        />
        <input
          ref={documentInputRef}
          type="file"
          accept={DOCUMENT_ACCEPT}
          onChange={handleMediaChange}
          disabled={isUploadingMedia}
          style={{ display: "none" }}
        />
      </YStack>
      <style jsx>{`
        .report-message {
          background: none;
          border: 0;
          padding: 4px 2px;
          min-height: 24px;
          font: inherit;
          font-size: 11px;
          color: ${brand.grafite70};
          text-decoration: underline;
          cursor: pointer;
        }
        .report-message:focus-visible {
          outline: 2px solid ${brand.cianografiaScuro};
          outline-offset: 2px;
          border-radius: 4px;
        }
        .composer-round {
          width: 44px;
          height: 44px;
          border-radius: 999px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          padding: 0;
          cursor: pointer;
          flex-shrink: 0;
          transition: background-color 0.15s ease, opacity 0.15s ease;
        }
        .composer-round:disabled {
          cursor: default;
        }
        .composer-round:focus {
          outline: none;
        }
        .composer-round:focus-visible {
          outline: 2px solid ${brand.cianografia};
          outline-offset: 2px;
        }
        .composer-attach {
          background: ${brand.calce};
          border: 1px solid ${brand.filetto};
        }
        .composer-attach:not(:disabled):hover {
          background: ${brand.gesso};
        }
        .composer-attach:disabled {
          opacity: 0.5;
        }
        .composer-pill {
          flex: 1;
          min-width: 0;
          display: flex;
          align-items: flex-end;
          gap: 6px;
          min-height: 44px;
          box-sizing: border-box;
          padding: 4px 4px 4px 18px;
          border: 1px solid ${brand.filetto};
          border-radius: 24px;
          background: ${brand.calce};
          transition: border-color 0.15s ease, box-shadow 0.15s ease;
        }
        .composer-pill:focus-within {
          border-color: ${brand.cianografia};
          box-shadow: 0 0 0 3px ${brand.cianografiaVelo};
        }
        .composer-pill textarea {
          flex: 1;
          min-width: 0;
          border: none;
          outline: none;
          background: transparent;
          resize: none;
          padding: 8px 0;
          margin: 0;
          font-size: 15px;
          line-height: 20px;
          font-family: inherit;
          color: ${brand.grafite};
          max-height: 140px;
          overflow-y: auto;
        }
        .composer-pill textarea::placeholder {
          color: ${brand.grafite70};
        }
        .composer-send {
          width: 36px;
          height: 36px;
          border: none;
          background: ${brand.cianografiaPieno};
        }
        .composer-send:not(:disabled):hover {
          background: ${brand.cianografiaScuro};
        }
        .composer-send:disabled {
          opacity: 0.4;
        }
      `}</style>

      {openPhoto ? <PhotoLightbox photos={openPhoto.photos} initialIndex={openPhoto.index} onClose={() => setOpenPhoto(null)} /> : null}
      {clientCard ? (
        <ClientProfileModal
          name={clientCard.name}
          detailsUnlocked={clientCard.detailsUnlocked}
          imageUrl={clientCard.imageUrl}
          onClose={() => setClientCard(null)}
        />
      ) : null}

      {cameraStream ? (
        // Cattura webcam da computer, stesso pattern overlay DOM grezzo già
        // in uso altrove nel prodotto (sfondo `role="presentation"`,
        // `role="dialog"` sulla finestra, chiusura su Escape/click sullo
        // sfondo) — sopra a questo pannello (z-index
        // maggiore), unico modo di restare visibile sopra un contenuto già
        // aperto (popup o pannello inline).
        <div
          role="presentation"
          onClick={(e) => {
            // Sempre `stopPropagation`: in modalità popup (TimelineModal)
            // questo overlay vive annidato dentro il backdrop del popup
            // stesso, che chiude su qualunque click che gli arrivi — senza
            // fermare la bolla qui, cliccare "Scatta foto"/"Annulla"
            // richiuderebbe anche il popup sottostante per intero (bug
            // reale già riprodotto e corretto in passato).
            e.stopPropagation();
            if (e.target === e.currentTarget) stopCameraStream();
          }}
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(43,32,19,0.55)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 2000,
            padding: 16,
          }}
        >
          <YStack role="dialog" aria-modal aria-label="Scatta una foto" backgroundColor={brand.calce} borderRadius="4" padding="4" gap="3" maxWidth={480} width="100%">
            <Text fontSize={16} fontWeight="700" color={brand.grafite}>
              Scatta una foto
            </Text>
            <div style={{ borderRadius: 10, overflow: "hidden", backgroundColor: "#000" }}>
              <video ref={videoRef} autoPlay playsInline muted style={{ width: "100%", display: "block" }} />
            </div>
            <XStack gap="3" justifyContent="flex-end">
              <Button variant="ghost" onPress={stopCameraStream}>
                Annulla
              </Button>
              <Button variant="primary" onPress={capturePhoto}>
                Scatta foto
              </Button>
            </XStack>
          </YStack>
        </div>
      ) : null}
    </YStack>
  );
}
