# Menu "Scatta una foto / Scegli dalla galleria" in tutti i punti con le foto

**Richiesta** (Luca, 01/12/2026): "nel profilo, cambia immagine, non mi dà il
menu che abbiamo scelto, quello per aprire fotocamera o telefono".

**Causa**: il menu scelto il 15/11 (`PhotoPicker`,
`2026-11-15-foto-sotto-la-descrizione.md`) c'era già nella foto e nella
copertina del professionista (`/dashboard/profilo`), nella richiesta, nella
ricerca e negli scontrini, ma non nell'immagine profilo del cliente
(`/account`, "Cambia immagine") né in sei finestre che aprivano ancora la
scelta del file del telefono: segnala un problema (cliente e professionista),
recensione, lavoro completato, modifica della richiesta e nota per la
contestazione della banca. Su Android quella scelta non offre sempre la
fotocamera.

**Decisione**: tutti questi punti usano lo stesso `PhotoPicker`, senza un
componente nuovo:
- da telefono il menu dal basso "Scatta una foto", "Fai un video" (dove sono
  ammessi i video, con "Massimo 1 minuto" dove c'è già il controllo della
  durata) e "Scegli dalla galleria";
- da computer la finestra di sempre: "Scatta con la webcam" (se c'è),
  "Scatta dal telefono" col codice QR, "Scegli dal computer".

Restano com'erano la chat (ha già la sua fotocamera e i suoi pulsanti) e la
pagina `/scatta/<codice>` (è già lei il telefono).

`PhotoPicker` riceve `openRef` per aprire il menu anche da un altro pulsante
("Rifai il video" nella modifica della richiesta). Il menu sta sopra le
finestre (`z-index` 1100 invece di 1000, prima era alla pari e vinceva solo
per l'ordine nella pagina).

**Verifica**: typecheck e lint del sito; con API e sito in locale, Pixel 7 e
computer su `/account` e `/dashboard/profilo` (foto in
`anteprime/menu-foto-ovunque/` della cartella del progetto); da telefono
"Scegli dalla galleria" apre il ritaglio dell'immagine come prima.
