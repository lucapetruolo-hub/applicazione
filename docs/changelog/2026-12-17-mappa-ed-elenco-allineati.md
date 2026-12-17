# Mappa ed elenco dei risultati che dicono la stessa cosa

**Richiesta** (Luca, 17/12/2026): dopo una ricerca, spostando la mappa
comparivano subito i puntini nuovi mentre l'elenco restava quello di prima, e
"Cerca in quest'area" sembrava inutile. Luca ha scelto l'opzione 1 con tutte le
migliorie: puntini pieni per chi è nell'elenco e grigi per gli altri, pulsante
con il numero vero, da telefono una barra "Vedi elenco", una riga che dice cosa
mostra ancora l'elenco. Caricare i puntini solo a mappa ferma: "solo se mostra
rallentamenti con tanti pro".

**Decisione**:
- L'elenco cambia ancora solo con il pulsante (decisione del 1/12,
  `2026-12-01-mappa-cerca-in-quest-area.md`), e la mappa mostra ancora tutti i
  puntini entro 100 km (16/11, `2026-11-16-pagine-da-20.md`).
- `GET /professionals/pins` segna `outsideList: true` chi non è nell'elenco
  della ricerca per luogo (zona di lavoro, il più vicino): la scelta dei
  trovati di `searchScope`, senza rileggere i profili. Senza città nessuno è
  fuori.
- Logica in `packages/shared/src/mapList.ts`: chi è nell'elenco (dopo il
  pulsante: chi sta nella zona cercata, lo stesso controllo dell'API), il
  numero del pulsante (puntini nell'inquadratura), le scritte.
- Mappa: puntini fuori dall'elenco piccoli e grigi (cerchio grigio con il
  numero se vicini), sotto quelli pieni; si toccano lo stesso. L'elenco di
  schede sotto la mappa da telefono mostra solo chi è nell'elenco.
- Pulsante "Mostra N professionisti in quest'area" (al singolare con 1;
  "Nessun professionista in quest'area" senza nessuno; "Cerca in quest'area"
  finché i puntini non sono arrivati). Sotto: "L'elenco mostra ancora la zona
  di Roma", oppure, allargando oltre 150 km dal luogo cercato, "Sulla mappa vedi
  solo chi è entro 100 km da Milano" (Luca, 17/12: allargando su tutta Italia
  non comparivano gli altri e il sito non diceva perché).
- A mappa ferma, se ci sono puntini grigi: "In grigio chi è troppo lontano da
  Roma" / "In grigio chi è fuori dalla zona cercata".
- Da telefono la mappa resta a tutto schermo, con in basso a sinistra (a destra
  ci sono i comandi di Google, e la riga "Google · Termini" resta visibile) la
  barra "106 professionisti in elenco · Vedi elenco", che chiude la mappa e
  porta in cima all'elenco. Il pulsante in alto sta sotto la X.
- Dopo il pulsante, il riquadro sopra l'elenco dice "148 professionisti nella
  zona cercata sulla mappa." e il numero della città accanto al titolo si
  nasconde (`.results-title:has(+ .results-layout.area-searched)`).

**Motivo**: un cliente cerca vicino a casa e decide sull'elenco; la mappa deve
dire onestamente cosa c'è nell'elenco e cosa no, senza far cambiare l'elenco
mentre lo legge.

**Verifica**:
- Prove automatiche: `packages/shared/src/mapList.test.ts` (5) e
  `apps/api/src/professionals/professionals.service.test.ts` ("con una città i
  puntini di chi non è nell'elenco sono segnati fuori"), che fallisce senza il
  segno nell'API.
- Dal vivo in locale con 12.000 professionisti finti e la mappa Google vera:
  "Mostra 148" → dopo il pulsante "148 professionisti qui", stesso numero.
  Foto prima/dopo in `anteprime/mappa-elenco/` (cartella del progetto).
- Velocità da telefono (CPU rallentata 4 volte, 3 giri per lato, mediane):
  apertura della mappa con i puntini di Idraulico a Roma (200 puntini) 3,8 s
  prima, 4,3 s dopo (+0,4 s, dentro la variabilità dei giri: 3,5-4,7 s
  prima); blocco del browser trascinando 0,45 s prima e 0,57 s dopo, con lo
  zoom 1,2 s e 1,3 s, tutti dentro la variabilità. Senza città (800 puntini)
  uguale. API `/pins` con la città 61 → 85 ms, risposta +3% (59 KB). I puntini
  si scaricano una volta per ricerca, non mentre si trascina: nessun
  rallentamento da correggere, quindi niente caricamento "a mappa ferma".
- Prova alla cieca in tre giri (cliente nuovo + babysitter/dogsitter): vedi
  la PR e `analisi/prove-alla-cieca.md`.
