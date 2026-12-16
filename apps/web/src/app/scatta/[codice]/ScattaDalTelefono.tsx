"use client";

import { Camera, CheckCircle2, Image as ImageIcon, Play, RotateCcw, Video, X } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { isNetworkError } from "@professionisti/api-client";
import { apiClient } from "@/lib/apiClient";
import { localPreviewUrl, videoPreviewSrc } from "@/lib/media";
import { shrinkPhoto } from "@/lib/photoSearch";
import { checkMediaFile, postWithProgress } from "@/lib/mediaUpload";

type Stato = "apro" | "pronto" | "anteprima" | "invio" | "fatto" | "scaduto";

/** Quante foto ha mandato e quante ne può mandare (docs/changelog/2026-11-17-piu-foto-dal-telefono.md). */
type Conto = { sent: number; max: number; allowVideo: boolean; forChat: boolean };

/** Una foto pronta da mandare, già rimpicciolita, o un video (com'è: lo rimpicciolisce Cloudinary). */
type Pronta = { id: number; blob: Blob; url: string; isVideo: boolean };

/** "3 foto", "1 video", "2 foto e 1 video". */
function quali(pronte: Pronta[]): string {
  const video = pronte.filter((pronta) => pronta.isVideo).length;
  const foto = pronte.length - video;
  if (video === 0) return `${foto} foto`;
  if (foto === 0) return `${video} video`;
  return `${foto} foto e ${video} video`;
}

/** Ogni quanto il telefono rilegge il conto: se sul computer si toglie una foto, torna un posto. */
const REFRESH_MS = 5000;

/** Quanto aspetta il telefono, riprovando, se il server dorme (docs/changelog/2026-12-16-anteprima-video-iphone.md). */
const SVEGLIA_MS = 60_000;
const SVEGLIA_PASSO_MS = 5000;

/**
 * Server che non risponde o si sta svegliando: vale la pena riprovare. Il 503 di
 * Render mentre si sveglia non ha le intestazioni CORS, quindi nel browser è un
 * errore di rete; un 503 nostro (es. video non disponibili) invece è una risposta
 * vera e non si ripete.
 */
function dorme(error: unknown): boolean {
  if (isNetworkError(error)) return true;
  const status = (error as { status?: number }).status;
  return status === 502 || status === 504;
}

/**
 * Prova una chiamata al nostro server; se dorme riprova ogni 5 secondi per un
 * minuto, dicendolo con `onWaiting(true)`, invece di dare subito l'errore.
 */
async function conSveglia<T>(action: () => Promise<T>, onWaiting: (waiting: boolean) => void): Promise<T> {
  const fine = Date.now() + SVEGLIA_MS;
  for (;;) {
    try {
      const result = await action();
      onWaiting(false);
      return result;
    } catch (error) {
      if (!dorme(error) || Date.now() + SVEGLIA_PASSO_MS > fine) {
        onWaiting(false);
        throw error;
      }
      onWaiting(true);
      await new Promise((resolve) => window.setTimeout(resolve, SVEGLIA_PASSO_MS));
    }
  }
}

/**
 * Il telefono scatta (o sceglie dalla galleria), vede la foto e la manda al
 * computer. La foto si rimpicciolisce qui e perde la posizione GPS prima di
 * partire, come nella ricerca con foto. Se il computer ne aspetta più di una,
 * dal 18/11 (docs/changelog/2026-11-17-piu-foto-dal-telefono.md e
 * 2026-11-18-foto-dal-telefono-anteprime.md) se ne scelgono più insieme dalla
 * galleria o se ne scattano più di fila: si vedono in piccolo con una X e
 * partono tutte con un tocco.
 * Dal 15/12 (docs/changelog/2026-12-15-video-dal-telefono.md), dove il computer
 * li ammette (chat e richiesta di preventivo), anche video fino a 1 minuto: vanno
 * direttamente a Cloudinary con un permesso firmato, come in chat.
 */
export function ScattaDalTelefono({ code }: { code: string }) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const videoCameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const [stato, setStato] = useState<Stato>("apro");
  const [pronte, setPronte] = useState<Pronta[]>([]);
  const nextIdRef = useRef(1);
  /** Durante l'invio: quale foto sta partendo, su quante. */
  const [invio, setInvio] = useState<{ n: number; di: number; video: boolean; percento: number | null } | null>(null);
  const [errore, setErrore] = useState<string | null>(null);
  /** Il server si sta svegliando: il telefono riprova da solo. */
  const [sveglia, setSveglia] = useState(false);
  const [conto, setConto] = useState<Conto>({ sent: 0, max: 1, allowVideo: false, forChat: false });
  const conVideo = conto.allowVideo;

  useEffect(() => {
    let alive = true;
    conSveglia(() => apiClient.openPhotoHandoff(code), (waiting) => {
      if (alive) setSveglia(waiting);
    })
      .then((result) => {
        if (!alive) return;
        if (result.max > 0) setConto({ sent: result.sent, max: result.max, allowVideo: result.allowVideo === true, forChat: result.forChat === true });
        setStato(result.status === "opened" ? "pronto" : result.status === "sent" ? "fatto" : "scaduto");
      })
      .catch(() => {
        if (!alive) return;
        // Senza risposta si prova lo stesso: l'invio dirà se il codice vale.
        setStato("pronto");
      });
    return () => {
      alive = false;
    };
  }, [code]);

  // Le anteprime si liberano quando la pagina si chiude.
  const pronteRef = useRef<Pronta[]>([]);
  useEffect(() => {
    pronteRef.current = pronte;
  }, [pronte]);
  useEffect(() => {
    return () => {
      for (const pronta of pronteRef.current) URL.revokeObjectURL(pronta.url);
    };
  }, []);

  // Se sul computer si toglie una foto con la X, il posto torna libero: il
  // telefono rilegge il conto ogni tanto, anche dopo "Fatto".
  useEffect(() => {
    if (conto.max <= 1 || (stato !== "pronto" && stato !== "fatto")) return;
    const timer = window.setInterval(() => {
      apiClient
        .openPhotoHandoff(code)
        .then((result) => {
          if (result.status === "expired") setStato("scaduto");
          else if (result.max > 0) {
            setConto({ sent: result.sent, max: result.max, allowVideo: result.allowVideo === true, forChat: result.forChat === true });
            setStato((attuale) => (attuale === "fatto" && result.sent < result.max ? "pronto" : attuale));
          }
        })
        .catch(() => undefined);
    }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [code, conto.max, stato]);

  const liberi = Math.max(0, conto.max - conto.sent - pronte.length);

  async function scelta(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) return;
    setErrore(null);
    const posti = Math.max(1, conto.max - conto.sent - pronte.length);
    const prese = files.slice(0, posti);
    const nuove: Pronta[] = [];
    let rotte = 0;
    let videoNo: string | null = null;
    for (const file of prese) {
      if (file.type.startsWith("video/")) {
        if (!conVideo) continue;
        try {
          // Peso e durata (1 minuto) prima di caricare, come nel resto del sito.
          await checkMediaFile(file);
          nuove.push({ id: nextIdRef.current++, blob: file, url: localPreviewUrl(file), isVideo: true });
        } catch (error) {
          videoNo = error instanceof Error ? error.message : "Non riusciamo ad aprire il video.";
        }
        continue;
      }
      try {
        const blob = await shrinkPhoto(file);
        nuove.push({ id: nextIdRef.current++, blob, url: localPreviewUrl(new File([blob], "foto.jpg", { type: "image/jpeg" })), isVideo: false });
      } catch {
        rotte += 1;
      }
    }
    if (nuove.length > 0) {
      setPronte((attuali) => [...attuali, ...nuove]);
      setStato("anteprima");
    }
    if (videoNo) setErrore(videoNo);
    else if (rotte > 0) setErrore(rotte === 1 ? "Non riusciamo ad aprire una foto. Prova a sceglierne un'altra." : `Non riusciamo ad aprire ${rotte} foto. Prova a sceglierne altre.`);
    else if (files.length > prese.length) setErrore(`Ne abbiamo prese ${prese.length}: è il massimo che il computer aspetta.`);
  }

  function togli(id: number) {
    setPronte((attuali) => {
      const via = attuali.find((pronta) => pronta.id === id);
      if (via) URL.revokeObjectURL(via.url);
      const rimaste = attuali.filter((pronta) => pronta.id !== id);
      if (rimaste.length === 0) setStato("pronto");
      return rimaste;
    });
    setErrore(null);
  }

  async function manda() {
    if (pronte.length === 0) return;
    setStato("invio");
    setErrore(null);
    const daMandare = pronte;
    let mandate = 0;
    let ultimo: { sent: number; max: number } = conto;
    try {
      for (const pronta of daMandare) {
        setInvio({ n: mandate + 1, di: daMandare.length, video: pronta.isVideo, percento: pronta.isVideo ? 0 : null });
        const sent = pronta.isVideo
          ? await mandaVideo(pronta.blob, (fraction) =>
              setInvio((attuale) => (attuale ? { ...attuale, percento: Math.round(fraction * 100) } : attuale)),
            )
          : await conSveglia(() => apiClient.sendPhotoHandoff(code, pronta.blob), setSveglia);
        setConto((attuale) => ({ ...attuale, sent: sent.sent, max: sent.max }));
        ultimo = sent;
        mandate += 1;
        URL.revokeObjectURL(pronta.url);
        setPronte((attuali) => attuali.filter((item) => item.id !== pronta.id));
      }
      setInvio(null);
      // Se il computer ne aspetta altre si torna ai pulsanti, con il conto.
      setStato(ultimo.sent >= ultimo.max ? "fatto" : "pronto");
    } catch (error) {
      setInvio(null);
      const status = (error as { status?: number }).status;
      if (status === 410) setStato("scaduto");
      else if (status === 409) setStato("fatto");
      else {
        setStato("anteprima");
        const resto = daMandare.length - mandate;
        setErrore(
          mandate > 0
            ? `${conVideo ? `${mandate} su ${daMandare.length} sono arrivati` : mandate === 1 ? "1 foto è arrivata" : `${mandate} foto sono arrivate`}, ${resto === 1 ? "1 no" : `${resto} no`}. Tocca di nuovo "Manda al computer".`
            : error instanceof Error
              ? error.message
              : "Non riusciamo a mandare la foto. Riprova.",
        );
      }
    }
  }

  /**
   * Il video va direttamente a Cloudinary con il permesso del codice (480p, al
   * massimo 1 minuto), poi il server prende il posto. Solo verso Cloudinary.
   */
  async function mandaVideo(file: Blob, onProgress: (fraction: number) => void): Promise<{ sent: number; max: number }> {
    const ticket = await conSveglia(() => apiClient.getPhotoHandoffVideoTicket(code), setSveglia);
    if (!ticket.uploadUrl.startsWith("https://api.cloudinary.com/")) throw new Error("Non riusciamo a mandare il video. Riprova.");
    const form = new FormData();
    for (const [key, value] of Object.entries(ticket.fields)) form.append(key, value);
    form.append("file", file);
    const body = (await postWithProgress(ticket.uploadUrl, form, onProgress)) as { public_id?: unknown; format?: unknown } | null;
    if (typeof body?.public_id !== "string" || typeof body.format !== "string") throw new Error("Non riusciamo a mandare il video. Riprova.");
    const { public_id: publicId, format } = body;
    return conSveglia(() => apiClient.sendPhotoHandoffVideo(code, publicId, format), setSveglia);
  }

  function rifai() {
    for (const pronta of pronte) URL.revokeObjectURL(pronta.url);
    setPronte([]);
    setStato("pronto");
  }

  return (
    <div className="scatta-page">
      <div className="scatta-card">
        {stato === "fatto" ? (
          <div className="scatta-done" role="status">
            <CheckCircle2 size={48} strokeWidth={2} aria-hidden="true" />
            <h1 className="scatta-title">{conVideo ? "Fatto, è tutto sul computer" : conto.sent > 1 ? "Fatto, le foto sono sul computer" : "Fatto, la foto è sul computer"}</h1>
            <p className="scatta-text">Torna al computer per continuare. Puoi chiudere questa pagina.</p>
          </div>
        ) : stato === "scaduto" ? (
          <div className="scatta-done scatta-expired" role="alert">
            <h1 className="scatta-title">Questo codice è scaduto</h1>
            <p className="scatta-text">
              Il codice vale 10 minuti, oppure si è chiusa la finestra sul computer. Dal computer apri di nuovo &quot;Scatta dal telefono&quot; e
              inquadra il codice nuovo.
            </p>
          </div>
        ) : (
          <>
            <h1 className="scatta-title">
              {stato === "anteprima" || stato === "invio"
                ? pronte.length > 1
                  ? pronte.every((pronta) => !pronta.isVideo)
                    ? `Vanno bene queste ${pronte.length} foto?`
                    : `Vanno bene ${quali(pronte)}?`
                  : pronte[0]?.isVideo
                    ? "Va bene questo video?"
                    : "Va bene questa foto?"
                : conto.sent > 0
                  ? conVideo
                    ? "Mandato al computer"
                    : "Foto mandata"
                  : conVideo
                    ? "Foto o video del problema"
                    : conto.max > 1
                      ? "Scatta le foto"
                      : "Scatta la foto del problema"}
            </h1>
            {conto.sent > 0 && stato !== "anteprima" && stato !== "invio" ? (
              <p className="scatta-sent" role="status">
                <CheckCircle2 size={20} strokeWidth={2} aria-hidden="true" />
                {conVideo
                  ? `${conto.sent} su ${conto.max} già sul computer`
                  : conto.sent === 1
                    ? "1 foto è arrivata sul computer"
                    : `${conto.sent} foto sono arrivate sul computer`}
                . Puoi mandarne ancora{" "}
                {conto.max - conto.sent}, oppure torna al computer e tocca &quot;Aggiungi&quot;.
              </p>
            ) : null}
            {pronte.length > 0 && (stato === "anteprima" || stato === "invio") ? (
              <>
                {pronte.length === 1 && liberi === 0 ? (
                  // Una foto sola da mandare: grande, con "Rifai", come prima.
                  pronte[0]!.isVideo ? (
                    // eslint-disable-next-line jsx-a11y/media-has-caption -- il video appena girato dalla persona: nessun sottotitolo esiste
                    <video className="scatta-preview" src={videoPreviewSrc(pronte[0]!.url)} controls playsInline preload="metadata" aria-label="Il video da mandare al computer" />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element -- foto locale (blob:), non un'immagine da ottimizzare
                    <img className="scatta-preview" src={pronte[0]!.url} alt="La foto da mandare al computer" />
                  )
                ) : (
                  <ul className="scatta-grid" aria-label={conVideo ? "Foto e video da mandare al computer" : "Foto da mandare al computer"}>
                    {pronte.map((pronta, index) => (
                      <li key={pronta.id} className="scatta-grid-item">
                        {pronta.isVideo ? (
                          <>
                            <video src={videoPreviewSrc(pronta.url)} muted playsInline preload="metadata" aria-label={`Video ${index + 1} da mandare`} />
                            <span className="handoff-thumb-play" aria-hidden="true">
                              <Play size={14} strokeWidth={2.5} fill="currentColor" />
                            </span>
                          </>
                        ) : (
                          // eslint-disable-next-line @next/next/no-img-element -- foto locale (blob:), non un'immagine da ottimizzare
                          <img src={pronta.url} alt={`Foto ${index + 1} da mandare`} />
                        )}
                        <button
                          type="button"
                          className="handoff-thumb-remove"
                          onClick={() => togli(pronta.id)}
                          disabled={stato === "invio"}
                          aria-label={pronta.isVideo ? `Togli il video ${index + 1}` : `Togli la foto ${index + 1}`}
                        >
                          <X size={16} strokeWidth={2.5} aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="scatta-actions">
                  <button type="button" className="webcam-primary scatta-wide" onClick={() => void manda()} disabled={stato === "invio"}>
                    {invio
                      ? invio.video
                        ? `Mando il video${invio.di > 1 ? ` (${invio.n} di ${invio.di})` : ""}… ${invio.percento ?? 0}%`
                        : invio.di > 1
                          ? `Mando ${conVideo ? "" : "la foto "}${invio.n} di ${invio.di}…`
                          : "Mando la foto…"
                      : pronte.length > 1
                        ? `Manda ${quali(pronte)} al computer`
                        : "Manda al computer"}
                  </button>
                  {liberi > 0 ? (
                    <div className="scatta-more">
                      <button type="button" className="webcam-secondary" onClick={() => cameraRef.current?.click()} disabled={stato === "invio"}>
                        <Camera size={18} strokeWidth={2} aria-hidden="true" />
                        Scatta
                      </button>
                      {conVideo ? (
                        <button type="button" className="webcam-secondary" onClick={() => videoCameraRef.current?.click()} disabled={stato === "invio"}>
                          <Video size={18} strokeWidth={2} aria-hidden="true" />
                          Video
                        </button>
                      ) : null}
                      <button type="button" className="webcam-secondary" onClick={() => galleryRef.current?.click()} disabled={stato === "invio"}>
                        <ImageIcon size={18} strokeWidth={2} aria-hidden="true" />
                        Galleria
                      </button>
                    </div>
                  ) : pronte.length === 1 ? (
                    <button type="button" className="webcam-secondary scatta-wide" onClick={rifai} disabled={stato === "invio"}>
                      <RotateCcw size={18} strokeWidth={2} aria-hidden="true" />
                      Rifai
                    </button>
                  ) : null}
                </div>
                {liberi > 0 ? <p className="scatta-hint">Puoi aggiungerne ancora {liberi}.</p> : null}
              </>
            ) : (
              <>
                {conto.sent === 0 ? (
                  <p className="scatta-text">
                    {conVideo
                      ? `Puoi mandare fino a ${conto.max} foto o video (al massimo 1 minuto l'uno), uno dopo l'altro o più insieme dalla galleria. Arrivano da soli sul computer.${conto.forChat ? "" : " Niente persone o documenti."}`
                      : conto.max > 1
                      ? `Puoi mandare fino a ${conto.max} foto: scattale una dopo l'altra o scegline più insieme dalla galleria. Arrivano da sole sul computer. Niente persone o documenti.`
                      : "Inquadra il problema da vicino, con buona luce. Niente persone o documenti. La foto arriva da sola sul computer."}
                  </p>
                ) : null}
                <div className="scatta-actions">
                  <button type="button" className="webcam-primary scatta-wide" onClick={() => cameraRef.current?.click()} disabled={stato === "apro"}>
                    <Camera size={20} strokeWidth={2} aria-hidden="true" />
                    {conto.sent > 0 ? "Scatta un'altra foto" : "Scatta una foto"}
                  </button>
                  {conVideo ? (
                    <button type="button" className="webcam-secondary scatta-wide" onClick={() => videoCameraRef.current?.click()} disabled={stato === "apro"}>
                      <Video size={20} strokeWidth={2} aria-hidden="true" />
                      Fai un video
                    </button>
                  ) : null}
                  <button type="button" className="webcam-secondary scatta-wide" onClick={() => galleryRef.current?.click()} disabled={stato === "apro"}>
                    <ImageIcon size={20} strokeWidth={2} aria-hidden="true" />
                    Scegli dalla galleria
                  </button>
                </div>
              </>
            )}
            {sveglia ? (
              <p className="scatta-hint scatta-waking" role="status">
                Il sito si sta svegliando, un momento…
              </p>
            ) : null}
            {errore ? (
              <p className="scatta-error" role="alert">
                {errore}
              </p>
            ) : null}
          </>
        )}
      </div>
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(event) => void scelta(event)} />
      {conVideo ? <input ref={videoCameraRef} type="file" accept="video/*" capture="environment" hidden onChange={(event) => void scelta(event)} /> : null}
      <input
        ref={galleryRef}
        type="file"
        accept={conVideo ? "image/jpeg,image/png,image/webp,image/heic,image/heif,video/*" : "image/jpeg,image/png,image/webp,image/heic,image/heif"}
        multiple={conto.max - conto.sent - pronte.length > 1}
        hidden
        onChange={(event) => void scelta(event)}
      />
    </div>
  );
}
