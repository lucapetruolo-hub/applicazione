# Richieste e lavori: riquadri con i numeri e vista "Elenco"

**Richiesta** (Luca, 30/11/2026, thread "Aggiungere una vista sintetica dei
lavori"): tenere la vista di oggi di "Richieste e lavori", ma far scegliere al
professionista una vista più ordinata e sintetica, con la situazione di tutti
i lavori a colpo d'occhio. Delle tre alternative (versione profonda in
`analisi/vista-sintetica-lavori-versione-profonda.md` della cartella del
progetto) ha scelto la **B**, con le migliorie "riquadri al posto delle
pillole", "vista scelta ricordata" e "colonne ordinabili da computer".

**Decisione**:

- **Riquadri al posto delle pillole**: in cima quattro riquadri con il numero
  per stato, Da rispondere (numero rosso se ce n'è, come il pallino di prima),
  In attesa del cliente, Fissati, Terminati. Toccarne uno filtra come la
  pillola di prima, ritoccarlo torna a tutte. Da computer sotto il nome una
  riga di cosa conta adesso ("1 urgente · 1 modifica", "il più vecchio del
  27 nov", "1 da chiudere · prossimo mar 2 dic", "3 in questo mese"), **mai
  soldi** (stessa scelta di Oggi: gli incassi stanno in Statistiche). Da
  telefono restano numero e nome corto, tutti e quattro in vista (le pillole
  scorrevano fuori schermo). Archiviate passa in "Filtri" → "Mostra" insieme
  ad Annullate e Chiuse, più la riga "Hai N richieste archiviate" in fondo che
  c'era già; quando si guarda una di queste schede compare "Stai vedendo:
  Archiviate (N)" con la x per tornare a tutte.
- **Interruttore Schede / Elenco** accanto a "Filtri" (da telefono solo le
  icone), stesso disegno di "A domicilio / Online". Di serie "Schede", la vista
  di prima. La scelta si ricorda nel browser (`richieste-vista`) e si può
  aprire con `?vista=elenco`.
- **Elenco** raggruppato per stato, nell'ordine di quello che tocca fare: Da
  rispondere (con le modifiche chieste), Fissati (per data, quelli già passati
  e da chiudere in cima con l'etichetta "Da chiudere", stessa regola di Oggi),
  In attesa del cliente, Terminati e "Annullate e chiuse" (questi due chiusi
  di serie; si aprono da soli con un filtro, una ricerca o un riquadro
  scelto). Ogni gruppo ha il numero e si apre/chiude toccando l'intestazione.
  Da telefono una riga di due linee (cliente e prezzo; quando e città, con
  l'etichetta solo se diversa dal gruppo: Urgente, Modifica richiesta, Da
  chiudere, motivo della chiusura), pallino rosso dei messaggi non letti
  accanto al nome. Da 801 px una tabella: Cliente, Lavoro, Dove, Quando, Stato,
  Prezzo; Cliente, Dove, Quando, Stato e Prezzo si ordinano toccando il titolo
  (crescente, decrescente, di serie).
- **La riga apre sotto la scheda di sempre** (`RequestCard`, nessuna modifica):
  nessuna pagina nuova, tutte le azioni dove erano. I link dalle email e dalle
  notifiche (`?open=`) aprono la scheda anche in Elenco, aprendo il gruppo.
- Nessun dato nuovo: stati da `classifyLeadStage`, colori da
  `REQUEST_STAGE_STYLE`, conteggi dagli stessi `tabCounts` delle pillole.
  Quattro icone nuove nel registro (`list`, `rows-2`, `arrow-up`,
  `arrow-down`), sia per il sito sia per l'app.

**Secondo giro** (sì di Luca, stesso giorno):

- **Scadenza della risposta nella riga**: in "Da rispondere" la stessa
  scadenza della scheda ("Rispondi entro 3 ore", "Rispondi entro 15:30"),
  rossa sotto la mezz'ora; da telefono prima di quando e dove, da computer
  sotto "Quando".
- **Stato del pagamento**: colonna "Pagamento" da computer con lo stesso
  titolo della scheda (`professionalPaymentLabel`, "Diretto" per il
  pagamento diretto); da telefono nella riga solo il pagamento online.
- **Note personali**: colonna "Note" da computer.
- **"Colonne"** (solo da computer): caselle per accendere e spegnere Lavoro,
  Dove, Quando, Prezzo (accese di serie), Pagamento e Note (spente di
  serie); Cliente e Stato sempre. Scelta ricordata (`richieste-colonne`), Esc
  o un tocco fuori chiudono il pannello; una colonna nascosta smette di
  ordinare l'elenco. Niente trascinamento per l'ordine delle colonne.
- **"Nuovo"/"Novità" nella riga** al posto del pallino rosso, con la stessa
  regola della scheda dopo la PR #508
  (`docs/changelog/2026-11-30-nuovo-sui-lavori-fissati.md`).
- Prova a mano con VoiceOver/TalkBack su un telefono vero aggiunta al punto 46
  della checklist di lancio.

**Terzo giro** (Luca: "valuta tu" e "se nell'elenco ci sono molte righe come
facciamo?"):

- **Pallino rosso sul riquadro Fissati** con il numero dei lavori da chiudere
  (già passati e non chiusi, stessa regola di Oggi), anche da telefono dove la
  riga di dettaglio non c'è; il lettore di schermo legge "2 Fissati, 1 lavoro
  da chiudere". Rosso perché tocca al professionista, come il numero di Da
  rispondere.
- **Tante righe**: ogni gruppo mostra le prime 10 righe da telefono e 20 da
  computer, poi "Mostra altri N" (con "ne restano M" quando sono di più). La
  riga aperta da un link (`?open=`) resta sempre in vista. Ricerca, filtri e
  riquadri restano il modo veloce per trovare un lavoro; niente pagine dal
  server finché i numeri veri non lo chiedono (le richieste arrivano già tutte
  insieme per le schede).

**Colonne in più** (Luca: sì a 1, 2, 3; no a telefono, recensione, ultimo
messaggio, domicilio/online), spente di serie in "Colonne":

- **Ricevuta il**: giorno e ora della richiesta, ordinabile.
- **Mestiere**, ordinabile (con la colonna accesa il mestiere non si ripete
  sotto il lavoro).
- **Fattura o ricevuta**: "Fattura chiesta"/"Ricevuta chiesta" (in evidenza
  a lavoro terminato, quando tocca farla), "… fatta", "Ricevuta preparata";
  stesse informazioni del riquadro della scheda.
- Nel pannello le caselle seguono l'ordine delle colonne nella tabella.

**Non toccato**: la finestra "Lavoro terminato" e l'etichetta "Nuovo" della
scheda (thread "Rendere chiaro Lavoro terminato" e PR #508).

**Verifica**: `e2e/tests/vista-elenco-richieste.spec.ts` (telefono e computer:
numeri dei riquadri, filtro e ritorno a tutte, gruppi aperti e chiusi, da
chiudere in cima ai Fissati, Urgente, ordinamento delle colonne, riga che apre
la scheda, scelta ricordata dopo il ricaricamento, axe senza errori gravi);
`e2e/tests/richieste-archiviate.spec.ts` aggiornata per il professionista
(Archiviate dalla riga "Stai vedendo" e da "Filtri" → "Mostra"). Foto in
`anteprime/vista-sintetica-lavori/` della cartella del progetto.
