"use client";

import { useState, type CSSProperties, type KeyboardEvent } from "react";
import { Play } from "lucide-react";
import { Icon, brand } from "@professionisti/ui";
import { isVideoUrl, isDocumentUrl, documentTypeLabel, formatVideoDuration, videoPreviewSrc } from "@/lib/media";
import { noSaveProps } from "@/lib/noSaveMedia";

const DEFAULT_STYLE: CSSProperties = { width: "100%", height: "100%", objectFit: "cover", display: "block" };

/**
 * Sostituto drop-in di `<img>` nelle griglie di miniature che ora possono
 * contenere anche video (richiesta esplicita dell'utente): stesso
 * riempimento di default (`objectFit: cover`, 100% del contenitore) usato
 * ovunque finora, con `style`/`onClick` opzionali per i pochi punti che
 * impostano dimensioni/bordo direttamente sull'elemento invece che su un
 * wrapper. `muted` + `playsInline` sul video: nessun autoplay sonoro
 * indesiderato in una griglia di miniature, e niente fullscreen forzato su
 * iOS al solo passaggio del mouse/tap.
 *
 * Fallback su errore di caricamento (URL Cloudinary scaduto/eliminato, foto
 * demo con hotlink rotto, ecc.): invece di lasciare l'icona di rottura
 * nativa del browser (segnalata come "dà un'impressione di sito non
 * finito" in un giro di revisione UX), mostra un riquadro neutro con
 * un'icona fotocamera — un solo `useState` locale, nessuna dipendenza dal
 * contesto (categoria, ecc.) del chiamante, per restare un drop-in valido
 * nei 13 punti del sito che già lo usano.
 */
export function MediaPreview({
  url,
  alt = "",
  style,
  onClick,
  forceVideo,
  forceDocument,
}: {
  url: string;
  alt?: string;
  style?: CSSProperties;
  /** Apre l'anteprima: l'elemento diventa un pulsante, usabile anche da tastiera. */
  onClick?: () => void;
  /**
   * Forza il tipo video indipendentemente dall'estensione dell'URL — serve
   * per gli URL `blob:` di un file selezionato ma non ancora caricato
   * (nessuna estensione riconoscibile da `isVideoUrl`, che guarda solo la
   * stringa dell'URL): il chiamante che conosce già il `File.type` reale lo
   * passa qui invece di lasciar indovinare all'URL.
   */
  forceVideo?: boolean;
  /** Stesso principio di `forceVideo`, per un documento (PDF/Word/Excel) selezionato ma non ancora caricato. */
  forceDocument?: boolean;
}) {
  const [broken, setBroken] = useState(false);
  /** Durata del video ("0:12"), scritta in basso a destra quando il browser la conosce. */
  const [durata, setDurata] = useState<string | null>(null);
  const mergedStyle = { ...DEFAULT_STYLE, ...style };
  // Con Invio o spazio come con un clic.
  const onKeyDown = onClick
    ? (event: KeyboardEvent) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onClick();
      }
    : undefined;
  const role = onClick ? "button" : undefined;
  const tabIndex = onClick ? 0 : undefined;

  if (broken) {
    return (
      <div
        style={{
          ...mergedStyle,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: brand.gesso,
          cursor: onClick ? "pointer" : undefined,
        }}
        role={role}
        aria-label={onClick ? alt || "Apri la foto" : undefined}
        tabIndex={tabIndex}
        onClick={onClick}
        onKeyDown={onKeyDown}
      >
        <Icon name="camera" size={20} color={brand.grafite70} />
      </div>
    );
  }

  // Un documento (PDF/Word/Excel, allegabile in chat — richiesta esplicita
  // dell'utente: "in modo che puo essere caricata anche la fattura o
  // ricevuta") non è un'immagine renderizzabile in un `<img>`: mostra
  // invece una tessera con icona + estensione, coerente col resto del
  // registro icone/token brand del prodotto.
  if (forceDocument || isDocumentUrl(url)) {
    return (
      <div
        style={{
          ...mergedStyle,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 2,
          backgroundColor: brand.gesso,
          cursor: onClick ? "pointer" : undefined,
        }}
        role={role}
        aria-label={onClick ? "Apri il documento" : undefined}
        tabIndex={tabIndex}
        onClick={onClick}
        onKeyDown={onKeyDown}
      >
        <Icon name="file-text" size={20} color={brand.cianografiaScuro} />
        <span style={{ fontSize: 9, fontWeight: 700, color: brand.grafite70 }}>{documentTypeLabel(url)}</span>
      </div>
    );
  }

  if (forceVideo || isVideoUrl(url)) {
    // Triangolo "play" al centro, così si capisce subito che è un video e non
    // una foto (richiesta di Luca del 16/12, docs/changelog/2026-12-16-anteprima-video-iphone.md),
    // e la durata in basso a destra (docs/changelog/2026-12-16-durata-video-miniature.md).
    // Il contenitore prende le misure della miniatura; il clic resta sul video.
    return (
      <span className="media-preview-video" style={{ width: mergedStyle.width, height: mergedStyle.height }}>
        <video src={videoPreviewSrc(url)} preload="metadata" muted playsInline {...noSaveProps} controlsList="nodownload" disablePictureInPicture role={role} aria-label={onClick ? `${alt || "Apri il video"}${durata ? `, ${durata}` : ""}` : undefined} tabIndex={tabIndex} onClick={onClick} onKeyDown={onKeyDown} style={mergedStyle} onError={() => setBroken(true)} onLoadedMetadata={(event) => setDurata(formatVideoDuration(event.currentTarget.duration))} />
        <span className="media-play-badge" aria-hidden="true">
          <Play size={16} strokeWidth={2.5} fill="currentColor" />
        </span>
        {durata ? (
          <span className="media-duration" aria-hidden="true">
            {durata}
          </span>
        ) : null}
      </span>
    );
  }
  // `<img>` grezzo deliberato, non `next/image`: `url` può essere un
  // `blob:` locale (anteprima di un file selezionato ma non ancora
  // caricato, `forceVideo`/`forceDocument` esistono proprio per questo
  // caso) — non supportato dal loader di `next/image` — e questo
  // componente è usato in 13 punti del sito con dimensioni/aspect ratio
  // diversi passati via `style`, mai una dimensione nota in anticipo.
  if (onClick) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt={alt || "Apri la foto"} {...noSaveProps} role="button" tabIndex={0} onClick={onClick} onKeyDown={onKeyDown} style={mergedStyle} onError={() => setBroken(true)} />;
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={alt} {...noSaveProps} style={mergedStyle} onError={() => setBroken(true)} />;
}
