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
