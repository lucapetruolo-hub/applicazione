# Migliorie 1-3 della seconda prova alla cieca

**Richiesta** (Luca, 18/12/2026, thread "Fare il giro delle novità prima di
Natale"): "1-3" sulle migliorie emerse dalla prova alla cieca della PR #714
(docs/changelog/2026-12-17-dubbi-prova-alla-cieca.md).

**Decisioni**:
1. "regole di sempre per annullare", sotto un'altra data chiesta dal
   professionista, è un link a `/problemi-e-rimborsi#prima-del-lavoro`
   (cliente e professionista; `CANCEL_RULES_WORDS`/`CANCEL_RULES_HREF` in
   `cancellationNotice.ts`, componente `CancelRulesText`). Nelle email resta
   testo: il pulsante porta già alla scheda.
2. Sotto "Interrotto", nella scheda del cliente, una riga con chi l'ha
   interrotto, quando, se l'aveva chiesto il cliente, il motivo scritto dal
   professionista e quanto chiede per il lavoro fatto rispetto al preventivo
   (`interruptedJobText` in `packages/shared/src/interruptedJob.ts`).
3. Le voci di "Tocca a te" (e il prossimo appuntamento) dicono il nome del
   lavoro: l'inizio della descrizione del cliente, al massimo 40 caratteri, o il
   mestiere se manca (`jobName` in `clientToDo.ts`).

4. Errore trovato dalla prova alla cieca: un lavoro interrotto prima di un
   giorno saltato diceva "dal 16 al 17 dicembre, tranne il 19". `formatJobDays`
   nomina solo i giorni saltati dentro il lavoro.

**Motivo**: i lettori della prova alla cieca non sapevano quali fossero le
regole, chi avesse fermato il lavoro e cosa si pagasse, e a quale lavoro si
riferisse una voce con due lavori della stessa ditta.

**Verifica**: `interruptedJob.test.ts`, `clientToDo.test.ts`, e2e
`lavoro-interrotto` e `sposta-e-terminato-in-anticipo`; foto da telefono e
computer; prova alla cieca con lettori nuovi (esito nella PR).
