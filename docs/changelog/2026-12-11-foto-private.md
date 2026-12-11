# Foto private con link che scadono

**Richiesta** (Luca, 11/12/2026, thread "Proteggere il sito dagli attacchi
subiti da altri", punto 8): le foto della chat, degli scontrini e di fine
lavoro non devono essere aperte a chiunque abbia il link (caso Fiverr, aprile
2026: file su Cloudinary con link pubblici finiti su Google). Fra tre strade
Luca ha scelto "Link che scadono dopo 1 ora" (le altre: link firmati che non
scadono, lasciare com'è). Prima ha chiesto velocità e costi: circa 0,1-0,3 s
in più alla prima apertura di una foto; traffico su Render ~7 GB al mese con
1.000 lavori, ~75 GB (circa 7-8 € al mese) con 10.000.

**Decisione**:
- Le cartelle `guided-requests`, `timeline-updates`, `booking-completions` e
  `receipts` si caricano su Cloudinary come `authenticated`
  (`PRIVATE_MEDIA_FOLDERS` in `apps/api/src/cloudinary/private-media.ts`),
  anche i video caricati direttamente dal telefono (`type` dentro la firma).
  Profilo, copertina, vetrina e recensioni restano pubbliche. I documenti
  della chat erano già privati (si scaricano dall'API).
- `PrivateMediaInterceptor` (globale): nelle risposte e negli eventi in tempo
  reale ogni indirizzo privato diventa `<API>/media/<biglietto>/<nome>`,
  firmato con la chiave dei dati delicati e valido fino alla fine della
  mezz'ora in corso più 30 minuti (tra 30 e 60 minuti; nella stessa mezz'ora
  l'indirizzo resta uguale e il browser tiene la foto in memoria). Le regole
  su chi vede cosa restano nei servizi: si firma solo ciò che l'API manda già.
- Nei corpi che arrivano un indirizzo firmato torna quello da salvare (anche
  scaduto: un modulo aperto da più di un'ora si salva lo stesso); un
  indirizzo privato "nudo" passa solo se l'ha caricato chi scrive
  (`media-owner.ts`), altrimenti chi conosce l'indirizzo della foto di un
  altro potrebbe farsela firmare mettendola nella sua chat.
- `GET /media/:token/:name` (`PrivateMediaController`, pubblica: il
  biglietto è il permesso) chiede la foto a Cloudinary con un indirizzo
  firmato dall'SDK e la passa com'è, anche a pezzi per i video (`Range`),
  con `Cache-Control: private` fino alla scadenza. Larghezze da una lista
  fissa (`?w=` di next/image), ritagli solo da `PRIVATE_MEDIA_PRESETS`
  (fotogramma della lista chat, miniature delle email): nessuno può chiedere
  trasformazioni a nostre spese. Scaduto: 410.
- Email con le foto della richiesta: miniature e link firmati che valgono 7
  giorni (un'email si apre anche giorni dopo).
- PDF delle contestazioni e foto mandate all'IA: scaricate dall'API con
  l'indirizzo firmato (`common/cloudinary-photo.ts`).
- Video caricato dal telefono: il sito chiede l'anteprima firmata a
  `POST /guided-requests/video-upload/done`.
- Indirizzo dell'API: `API_PUBLIC_URL` se c'è, altrimenti `RENDER_EXTERNAL_URL`
  che Render dà da solo. Il sito accetta i video dall'API (`media-src`).

**Cosa resta come prima**: chi era nella chat di un lavoro annullato
continua a vederne le foto (tornando nella chat riceve link nuovi); alla
chiusura dell'account le foto si cancellano (anche quelle private).

**Verifica**:
- `apps/api/src/cloudinary/private-media.test.ts`: solo indirizzi privati
  interi del nostro cloud, scadenza tra 30 e 60 minuti e stabile nella
  mezz'ora, biglietto ritoccato o scaduto rifiutato (410 senza chiamare
  Cloudinary), risposte firmate senza toccare testo e date, corpi con
  indirizzi firmati o propri sì, foto di un altro no, indirizzo firmato verso
  Cloudinary con la larghezza arrotondata e `Cache-Control: private`.
- Aggiornati `cloudinary-direct-video.test.ts` (`type` nella firma) e
  `cloudinary-documents.test.ts` (cancellazione per tipo di consegna).
- Tutte le prove dell'API (2099) passano. Senza le chiavi Cloudinary qui non
  si prova la foto vera: va guardata una foto della chat sul sito dopo il
  deploy (checklist-lancio).
