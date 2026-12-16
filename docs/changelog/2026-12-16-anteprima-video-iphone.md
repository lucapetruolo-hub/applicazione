# Anteprima vuota dei video dal telefono su iPhone (16/12/2026)

**Richiesta (Luca, 16/12/2026, foto da iPhone della pagina "Scatta dal telefono")**: il riquadro del video da mandare era vuoto.

**Causa**: Safari su iPhone non disegna il primo fotogramma di un video locale (`blob:`) finché non parte, anche con `preload="metadata"`.

**Decisione**: nelle anteprime del telefono (`/scatta/[codice]`) e del computer (`PhoneHandoff`) l'indirizzo del video porta `#t=0.1`,
così il browser si posiziona sul primo decimo di secondo e mostra il fotogramma.

Nella stessa prova la pagina diceva "Non riusciamo a collegarci al sito": l'API su Render si stava svegliando
(`x-render-routing: hibernate-wake-error`), un minuto dopo rispondeva. Non è un errore del codice; sparisce con il piano a pagamento
(analisi/cosa-manca-al-lancio.md, A2).

## Aggiunte dello stesso giorno (Luca: "si" e richiesta in chat)

- **Anteprima su iPhone ovunque**: `videoPreviewSrc()` in `apps/web/src/lib/media.ts` aggiunge `#t=0.1`; la usano anche
  `MediaPreview` (chat, richieste, fine lavoro) oltre a `/scatta/[codice]` e `PhoneHandoff`.
- **Triangolo "play" sulle miniature dei video** (Luca: "nelle anteprime nella chat fai capire che è un video"): `MediaPreview`
  mette un cerchio verde scuro con il triangolo al centro (`.media-play-badge`); anche le miniature arrivate dal telefono hanno il
  triangolo al centro (prima era in basso a sinistra), per coerenza.
- **Il telefono aspetta che il sito si svegli**: su `/scatta/[codice]` le chiamate al nostro server (apertura del codice, invio
  della foto, permesso e conferma del video) riprovano da sole ogni 5 secondi per un minuto se il server non risponde (il 503 di Render
  che si sveglia arriva al browser come errore di rete) o dà 502/504; un 503 nostro, come "video non disponibili", non si ripete, con la scritta "Il sito si sta svegliando, un momento…" (`conSveglia`). Il caricamento verso Cloudinary non si
  ripete. Un invio ripetuto non può superare il numero di foto del codice: il server risponde 409 e il telefono mostra "Fatto".

**Verifica**: tsc e eslint di `apps/web` puliti; miniatura con il triangolo vista in una prova a schermo (grande e 72 px).
