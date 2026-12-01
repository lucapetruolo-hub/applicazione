# Elenco: ordine e larghezza delle colonne, "Ripristina"

**Richiesta** (Luca, 01/12/2026, thread "Aggiungere una vista sintetica dei
lavori"): "le colonne modificabili come ordine e come larghezza e un tasto
ripristina all'interno del menu delle colonne"; "sì" alla proposta.

**Decisione** (solo professionista, solo da computer):

- **Ordine** con le frecce su e giù accanto a ogni voce del menu "Colonne",
  non trascinando le intestazioni: un tocco sull'intestazione ordina già le
  righe, e trascinare la stessa intestazione porta a sbagliare tra le due
  cose; le frecce vanno anche da tastiera e con VoiceOver (resta il "niente
  trascinamento" deciso con il pulsante "Colonne"). Cliente resta sempre la
  prima colonna; Stato si sposta ma si vede sempre.
- **Larghezza** trascinando il bordo destro dell'intestazione, come in Excel:
  al passaggio una linea verde; doppio clic torna alla misura di serie; da
  tastiera il bordo è un separatore con le frecce sinistra e destra. Si sposta
  il confine tra due colonne vicine, così il totale resta e la tabella non
  scorre di lato; nessuna colonna scende sotto gli 80 px (una già più stretta,
  con tante colonne accese, non si stringe di più). Le intestazioni strette
  non finiscono sopra quella accanto.
- **"Ripristina"** in fondo al menu: colonne visibili, ordine, larghezze e
  ordinamento tornano di serie, senza conferma.
- Tutto ricordato su quel computer (`richieste-colonne`,
  `richieste-colonne-ordine`, `richieste-colonne-larghezze`); un ordine salvato
  prima di una colonna nuova la mette in fondo. Il cliente no: poche colonne
  fisse.

**Verifica**: `e2e/tests/vista-elenco-richieste.spec.ts` (Prezzo spostato
prima di Documenti e ricordato, larghezza con le frecce e trascinando,
ricordata dopo aver ricaricato, "Ripristina" toglie tutto).

## Aggiunta: lineetta visibile tra i titoli (01/12/2026)

**Richiesta di Luca**: chi usa il sito non capisce che tra un titolo e l'altro
si può tirare col mouse per allargare la colonna; serve qualcosa di leggero
che si veda.

**Decisione**: come in Excel e nei gestionali, una lineetta grigia corta
(2 px, colore `#d8cfc3`) sempre visibile sul bordo destro di ogni titolo che
si può allargare; al passaggio del mouse, al fuoco da tastiera o mentre si
tira diventa verde di marca e alta quanto tutto il titolo. Con
"riduci movimento" niente transizione.

**Verifica**: `pnpm lint`, build del sito, e2e `vista-elenco-richieste.spec.ts`
(3/3) e foto `vista-elenco-computer-elenco.png`.
