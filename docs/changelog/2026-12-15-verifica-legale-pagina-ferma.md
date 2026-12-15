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
