# Verifica del legale rappresentante: la pagina si aggiorna da sola

**Richiesta** (Luca, 15/12/2026, con una foto della pagina): con un'azienda di
prova il legale rappresentante ha fatto la verifica dal link; è arrivata la
notifica "Identità verificata", ma la pagina "Verifica identità" restava al
"Passo 3 di 4" con il riquadro "Link pronto" e il pallino rosso nel menu.

**Causa**: la pagina leggeva lo stato una volta sola all'apertura, e lo
rileggeva da sola solo dopo il ritorno da Didit sullo stesso dispositivo. Con
il link la verifica la fa un'altra persona da un altro telefono: la pagina
non lo sapeva, anche se il riquadro promette "il risultato lo vedi qui".

**Decisione**: la pagina usa `useLiveRefresh`, lo stesso aggancio di Oggi e
Richieste e lavori: rilegge lo stato a ogni notifica in tempo reale, quando si
torna sulla scheda e ogni due minuti, finché l'identità non è verificata. Con
lo stato nuovo si aggiornano anche la barra dei passi e il pallino del menu
(il percorso si ripubblica da `JourneyProgress`).

**Verifica**: `e2e/tests/verifica-legale-pagina-si-aggiorna.spec.ts` (stato
dell'API finto: link pronto, poi verifica fatta e ritorno sulla scheda →
"Identità verificata" senza ricaricare). Fallisce senza la correzione.

## Secondo giro: nome con le maiuscole e link che resta (sì di Luca a 1 e 2)

**Richiesta** (Luca, 15/12/2026, "1si 2si, 3no"):
1. il nome scritto tutto minuscolo ("marco rossi") si mostra con le iniziali
   maiuscole, senza cambiare il dato salvato;
2. dopo un ricaricamento il link creato non sparisce più: "Link per Marco
   Rossi creato il 15 dicembre", "Vale fino al 22 dicembre", "Copia di nuovo".
3. (riga "Marco ha aperto il link": no.)

**Decisione**:
1. `displayPersonName` in `packages/shared/src/identityVerification.ts`: solo
   un nome tutto minuscolo o tutto maiuscolo prende le iniziali maiuscole
   (anche dopo apostrofo e trattino); scritto già con le maiuscole resta
   com'è. Lo usa l'API per il nome del legale rappresentante nella pagina
   dell'azienda, nel link e nella pagina del legale rappresentante.
2. Due colonne nuove in `fiscal_representatives` (`linkCreatedAt`,
   `linkExpiresAt`, migrazione additiva). Il link non si salva: la firma si
   rifà dalla scadenza (`representativeLinkTokenUntil`), quindi è lo stesso
   link mandato prima. Si rimostra finché vale e finché il profilo non è
   verificato; se nei dati fiscali cambiano nome o cognome del legale
   rappresentante le due date si cancellano (il link di prima non vale più).

**Verifica**: prove dell'API (link rimostrato uguale e funzionante, sparisce
verificato o scaduto; stessa persona a maiuscole diverse), prova di
`displayPersonName`, prova nel browser "il link già creato si rivede dopo un
ricaricamento" (telefono Italia, New York, computer Tokyo). Foto in
`anteprime/verifica-legale/` della cartella del progetto.
