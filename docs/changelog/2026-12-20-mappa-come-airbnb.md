# Ricerca sulla mappa come Airbnb: l'elenco segue la mappa

**Richiesta** (Luca, 20/12/2026): "sembra troppo incasinata la modalità della
ricerca, vedi gli altri siti come fanno e cerchiamo un'alternativa più snella e
veloce". Visti dal vivo: Airbnb aggiorna l'elenco da solo quando la mappa si
ferma ("nell'area della mappa"), MioDottore ha una mappa laterale di solo
riepilogo, ProntoPro non ha la mappa, Doctolib blocca le prove automatiche.
Luca ha scelto **come Airbnb** (scheda nel thread). Supera la decisione del
1/12 (`2026-12-01-mappa-cerca-in-quest-area.md`, niente lista che segue la
mappa) e il sistema del 17/12 (`2026-12-17-mappa-ed-elenco-allineati.md`).
Resta il 18/12 (`2026-12-18-mappa-allargata.md`): allargando si vedono tutti.

Nello stesso giro le migliorie 1-3 del 17/12 (sì di Luca del 20/12).

**Decisione**:
- All'apertura elenco della città e, sulla mappa, solo chi è nell'elenco
  (i puntini `outsideList` non si mostrano più).
- Spostata o allargata la mappa, quando si ferma l'elenco mostra chi c'è
  dentro (`handleBoundsChange` imposta la zona; l'inquadratura d'apertura non
  conta). Tolti il pulsante "Cerca/Mostra N in quest'area", i puntini grigi e
  le righe di spiegazione sulla mappa.
- Sopra l'elenco: "84 professionisti nella zona della mappa." e, se la zona va
  oltre i 100 km dalla città, "Non tutti lavorano fino a Roma: su ogni scheda
  c'è la distanza dal centro.", con "Torna a Roma" (elenco della città e mappa
  di nuovo inquadrata come all'apertura).
- Da telefono la barra "N professionisti in elenco · Vedi elenco" segue la
  zona ("Cerco nella zona…" mentre arriva).
- Migliorie: omino accanto al numero dei gruppi di puntini (nella prova alla
  cieca "83" sembrava i km); sulle schede "a 24 km dal centro di Roma" (o "da
  <quartiere>" se il quartiere scritto è stato trovato); sotto "Scegli" la riga
  "Aggiungi alla richiesta" / "Nella tua richiesta", anche nel profilo.

**Prova alla cieca** (20/12, 2 giri, 4 lettori: clienti mai stati sul sito,
babysitter e dogsitter con poca pratica): giro 1, una lettrice pensava che chi
è lontano venisse a casa ("A domicilio") → "anche lontano da Roma" diventa "Non
tutti lavorano fino a Roma". Giro 2: entrambi capiscono che l'elenco segue la
mappa, che i lontani non vengono per forza, l'omino (persone, non km), la
barra, "Torna a Roma", "Aggiungi alla richiesta". Restano (non errori di
questa modifica): il titolo resta "Idraulico a Roma" con la mappa su tutta
Italia; "Roma · a 24 km dal centro di Roma" (comune grande e dati di prova);
"+1", "D4", "Ditta Prova".

**Verifica**:
- `mapList.test.ts`; web typecheck e lint.
- Dal vivo in locale con 12.000 professionisti finti e mappa Google vera: Roma
  106 → trascinata 84 → Italia 800 → "Torna a Roma" 106; telefono 106 → 465.
- Velocità (telefono, CPU 4 volte più lenta, 3 giri, allargando da Milano a
  tutta Italia): la pagina si blocca 376-715 ms in tutto (il compito più lungo
  127-148 ms, sotto i 200 ms) contro 0-55 ms di prima, perché ora a ogni
  fermata della mappa si ridisegna anche l'elenco; puntini stabili in ~3,1 s
  (prima ~2,8 s).

## Seconda parte (20/12, Luca "si" alle migliorie 1 e 3)

**Richiesta**: far cambiare il titolo quando si sposta la mappa; usare lo
stesso modo nella mappa "Lavori cercati" dei professionisti.

**Decisione**:
- Spostata la mappa, sopra l'elenco il titolo diventa "Idraulico nella zona
  della mappa" (al singolare come il titolo della città, perché i mestieri non
  hanno il plurale nel codice) e il titolo "Idraulico a Roma" con il numero
  sparisce (`.results-title:has(+ .results-layout.area-searched)`).
- "Lavori cercati" (`BoardMapSection`): tolto "Cerca in quest'area"; quando la
  mappa si ferma l'elenco cerca da solo nella zona (300 ms di attesa, sotto lo
  zoom 6 torna l'elenco di tutta la zona di lavoro). Il conteggio d'uso
  `CERCA_AREA` resta, contato a ogni spostamento; la Privacy dice "spostamenti
  della mappa".

**Prova alla cieca** (20/12, cliente mai stato sul sito e imbianchino con poca
pratica): entrambi capiscono il titolo nuovo e che l'elenco dei lavori segue la
mappa senza pulsante.

**Verifica**: web typecheck e lint; dal vivo in locale (titolo da computer e
telefono, bacheca: richieste caricate a ogni fermata della mappa dopo lo zoom).
