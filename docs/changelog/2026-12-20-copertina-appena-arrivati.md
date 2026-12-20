# Copertina in alto nelle schede di "Appena arrivati"

**Richiesta** (Luca, 20/12/2026): "nella homepage in 'Appena arrivati' se
scelgono anche la copertina perché non la inseriamo al posto dello sfondo
standard superiormente?". Scelte 1, 2 e 3 sì: copertina solo in home, sfondo
standard per chi non l'ha scelta, prova alla cieca prima di unire.

**Decisione**:
- La fascia in alto della scheda di "Appena arrivati" mostra la copertina del
  profilo: la foto caricata (ritagliata da Cloudinary a 640×200) oppure la copia
  piccola da 480 px della copertina pronta. Senza copertina resta il colore del
  mestiere di sempre. L'immagine è decorativa (`alt=""`) e si carica solo
  quando la scheda si avvicina (`loading="lazy"`).
- `GET /professionals/newest` manda anche `coverImageUrl` e `coverPreset`
  (gli stessi dati che il profilo pubblico mostra già).
- Le schede dei risultati di ricerca restano senza copertina, come deciso con
  la PR #363.
- Corretto anche un errore trovato dalla prova alla cieca: il nome del mestiere
  aveva un margine fisso di 90 px, più stretto del bollino "Da poco sul sito",
  e "Falegname e pa…" ci passava sotto. Ora mestiere e bollino stanno in una
  riga e il mestiere si accorcia con i puntini.

**Verifica**:
- `e2e/tests/copertina-appena-arrivati.spec.ts` (telefono e computer):
  copertina pronta nella scheda, nessuna immagine per chi non l'ha, mestiere
  che non passa sotto il bollino, nessuna copertina nei risultati di ricerca.
  Senza la modifica fallisce (nessuna immagine; da computer il mestiere sotto
  il bollino).
- Peso: copertine pronte da 480 px tra 1 e 30 KB l'una, caricate solo quando
  la scheda entra nella riga; nessuna nuova chiamata all'API.
- Prova alla cieca in due giri con lettori nuovi (cliente; babysitter, poi
  cliente; dogsitter): registro in `analisi/prove-alla-cieca.md` della cartella
  del progetto.
