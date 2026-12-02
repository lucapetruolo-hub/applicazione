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
