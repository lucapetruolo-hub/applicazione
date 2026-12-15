# Copertina scegliibile già prima del primo salvataggio

**Richiesta** (Luca, 15/12/2026): al primo profilo la copertina non si poteva
scegliere ("Salva il profilo, poi potrai aggiungere un'immagine di
copertina"); dopo il salvataggio la riga diventava il riquadro della
copertina e spingeva giù nome e città. Luca sceglie: copertina scegliibile
subito, salvata insieme al profilo come la foto.

**Decisione**: `CoverPicker` con `deferred` al primo profilo: copertina pronta
o foto ritagliata restano nel browser (anteprima con un indirizzo locale) e la
pagina le salva subito dopo il primo `PUT /professionals/me`, con le stesse
chiamate di sempre (`PUT`/`POST /professionals/me/cover`). Nessun cambio
all'API: la foto passa dallo stesso controllo dei contatti, solo dopo il
salvataggio. Se il controllo la rifiuta il profilo resta salvato e sotto la
copertina compare "Copertina non salvata: ..." con il motivo.

**Verifica**: nuova prova in `profilo-resta-sulla-pagina.spec.ts` (copertina
pronta scelta prima di salvare, ancora scelta dopo aver ricaricato la pagina);
prima della modifica il pulsante "Scegli tra quelle pronte" non c'era. Con
`copertina-profilo.spec.ts`, 23 prove verdi su telefono e computer. Non
provata in automatico la foto propria caricata prima del salvataggio (passa
dal controllo dell'IA): stessa strada della copertina pronta.
