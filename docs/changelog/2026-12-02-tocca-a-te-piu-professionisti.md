# "Tocca a te": una voce per ogni professionista che aspetta risposta

**Richiesta** (Luca, 02/12/2026, thread "Creare una pagina Oggi per il
cliente", dopo la versione profonda in
`analisi/tocca-a-te-cliente-versione-profonda.md`): "Una voce per ogni
professionista che aspetta risposta": sì.

**Decisione**: in `clientToDos` (`packages/shared/src/clientToDo.ts`) i
messaggi senza risposta non sono più al massimo uno per richiesta e solo se la
richiesta non ha altro da fare: ogni professionista che ha scritto e aspetta ha
la sua voce "Messaggio", anche accanto alla voce principale della richiesta.
Resta una voce sola quando il professionista è lo stesso della voce principale
(per esempio il suo preventivo o il problema in chat): la scheda che si apre è
già la sua. Chiave unica di ogni voce: `clientToDoKey`. Prima, con due
professionisti sulla stessa richiesta, il secondo non si vedeva.

Nella stessa risposta Luca ha deciso (nessun codice): barra della home nascosta
anche col tasto Tab **no**, conferma breve dopo l'azione **no**, "Ricordamelo
domani" **no**; per le scadenze sulle voci ("Ancora 4 giorni per segnalare")
ha chiesto prima di vedere come fanno gli altri siti.

**Verifica**: `packages/shared/src/clientToDo.test.ts` (due professionisti
sulla stessa richiesta, doppioni, stesso professionista della voce
principale), `e2e/tests/tocca-a-te-cliente.spec.ts` (5 voci con due messaggi
sulla stessa richiesta, "Mostra le altre 2" da telefono).

## Data entro cui chiedere un rimborso sotto "Com'è andata?"

**Richiesta** (Luca, 02/12/2026, dopo il confronto con Vinted, eBay, Airbnb,
Amazon ed Etsy in `analisi/tocca-a-te-cliente-versione-profonda.md`): sì alla
frase con la data, come Vinted (scadenza breve con chiusura automatica) e
Amazon (una data, non "ancora N giorni").

**Decisione**: la voce "Com'è andata?" dice fino a che giorno si può chiedere
un rimborso. Se il professionista ha segnato il lavoro come terminato: "Se non
rispondi entro lunedì 7 dicembre il lavoro si considera confermato e non potrai
più chiedere un rimborso"; altrimenti "per un problema puoi chiedere un
rimborso fino a lunedì 7 dicembre". La data viene da
`jobIssueRefundDeadline` (`packages/shared/src/jobIssues.ts`): 7 giorni
(`BAD_WORK_REPORT_DAYS`) dalla fine del lavoro o dal "Lavoro terminato",
lo stesso conto della segnalazione e della conferma automatica; l'API la
manda nella prenotazione del cliente (`issueRefundDeadline`). Data passata o
assente: niente frase. Rispetto al testo proposto ("non potrai più segnalare
problemi") la frase dice "rimborso", perché dopo i 7 giorni una segnalazione
tardiva resta possibile (`JOB_ISSUE_LATE_DAYS`), solo senza rimborso.

## Contatori anonimi del riquadro

**Richiesta** (Luca, 02/12/2026): sì ai contatori "mostrata, toccata, fatta".

**Decisione**: tabella `client_todo_use_days` (tipo di voce, evento, giorno,
numero), `POST /site/todo` come gli altri conteggi (robot scartati, 60 al
minuto, niente admin né account di prova perché il browser non manda nulla
con "Non contare questo browser"), cancellata dopo
`SITE_COUNTERS_RETENTION_MONTHS` mesi. Il sito conta "mostrata" una volta per
voce finché la pagina resta aperta e solo se la riga si vede (prime 3 da
telefono, 5 da computer), "toccata" a ogni tocco di pulsante, link o "Non serve
risposta", "fatta" quando una voce toccata nella stessa visita non è più
nell'elenco (chiave in `sessionStorage`, `tocca-a-te-toccate`, scritta nella
pagina Cookie). Mai chi è il cliente né quale richiesta. In Admin, Andamento
del sito, scheda "Riquadro «Tocca a te» del cliente": viste, toccate e fatte
per tipo di voce negli ultimi 28 giorni dal lancio.

**Verifica**: `clientToDo.test.ts` (frase con la data, data passata o
assente), `apps/api/src/bookings/job-issues.test.ts` (calcolo della data),
`apps/api/src/admin/site-stats.test.ts` (righe della scheda Admin), matrice
degli accessi con `POST /site/todo`.

## La stessa data in "Segnala un problema" (09/12/2026)

**Richiesta** (Luca, 09/12/2026): sì alla miglioria "mettere la stessa data
anche nella finestra Segnala un problema".

**Decisione**: sotto la frase iniziale della finestra, in grassetto, "Puoi
chiedere un rimborso fino a martedì 15 dicembre". Una sola funzione per
riquadro e finestra: `refundDeadlineDay` (`packages/shared/src/clientToDo.ts`).
Correzione trovata nel farlo: con il pagamento diretto il sito non rimborsa
(§168), ma "Com'è andata?" diceva lo stesso "puoi chiedere un rimborso fino
a…". Ora l'API manda `issueRefundDeadline` solo con il pagamento online
(`jobIssueAssisted`), così con il pagamento diretto la data non compare da
nessuna parte.

**Verifica**: `clientToDo.test.ts` (`refundDeadlineDay`),
`e2e/tests/tocca-a-te-cliente.spec.ts` (lavoro pagato online: data nella voce
e nella finestra).

**Nella stessa PR (10/12/2026)**: `css-what` portato alla 8.1.0 con un
override in `pnpm-workspace.yaml`, per tre avvisi pubblicati il 10/12
(GHSA-2xp8-p559-r942, GHSA-4x64-245j-54h4, GHSA-9j36-46c5-8qff) che
bloccavano osv-scanner su tutte le PR. Arriva da react-native-svg tramite
css-select, solo nella parte "css" che né il sito né l'app usano.
