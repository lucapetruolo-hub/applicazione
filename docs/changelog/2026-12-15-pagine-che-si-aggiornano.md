# Pagine che si aggiornano da sole

**Richiesta** (Luca, 15/12/2026, dopo la pagina Verifica identità rimasta
ferma): "fai un controllo su tutto dove altro c'è bisogno che la pagina si
aggiorni da sola".

**Controllo**: per ogni avviso (`lib/notificationSections.ts`) si è guardata
la pagina dove porta. Si aggiornavano già da sole: Oggi, Richieste e lavori,
Le mie richieste, Agenda, Messaggi, Verifica identità, la pagina del legale
rappresentante e "Scatta" (foto dal telefono). Restavano ferme fino a un
ricaricamento:

| Pagina | Cosa arriva mentre è aperta |
|---|---|
| Abbonamento | pagamento confermato da Stripe, pausa, mesi gratis iniziati, recesso |
| Fatture e documenti | documenti del mese pronti, fattura chiesta da un cliente |
| Dati fiscali | esito del controllo di codice fiscale e partita IVA ("In verifica") |
| Pagamenti online | conto Stripe attivato o da completare, IBAN confrontato |
| Recensioni (professionista) | recensione nuova |
| Le mie recensioni (cliente) | risposta del professionista, lavoro da recensire |
| I miei clienti | cliente nuovo dopo un preventivo accettato |
| Segnalazioni | decisione sulla segnalazione |
| Admin, Da fare | caso nuovo nella coda |
| Admin: Verifiche, Problemi, Segnalazioni, Pagamenti | casi, ricorsi, contestazioni e rimborsi nuovi (sì di Luca) |

**Decisione**: tutte usano `useLiveRefresh`, come Oggi: rileggono i dati a
ogni notifica in tempo reale, al ritorno sulla scheda e ogni due minuti
mentre la scheda è visibile. Nei Dati fiscali si rilegge solo lo stato dei
controlli, mai il modulo che si sta compilando.

**Peso**: nessun file in più da scaricare (l'aggancio è già nel sito); al
massimo una richiesta all'API ogni due minuti per pagina aperta e visibile.

**Verifica**: `e2e/tests/pagine-si-aggiornano-da-sole.spec.ts` (tornando sulla
scheda ogni pagina chiede di nuovo i dati): 7 su 7 verdi, 7 su 7 rosse con il
sito costruito senza la correzione. Per l'Admin
`e2e/tests/admin-si-aggiorna-da-solo.spec.ts` (accesso da admin con i due
passaggi già fatti, come `admin-da-fare.spec.ts`): 5 su 5 verdi, le 4 pagine
nuove rosse senza la correzione.

In Problemi la rilettura in sottofondo non cambia la chiave delle righe:
niente scheletro e una motivazione già scritta resta. Le proposte dell'IA
dell'Admin non costano di più: la pagina chiede all'IA solo i casi senza
proposta, al massimo un giro ogni 5 minuti (`kickIfIdle`).

La pagina del legale rappresentante, a verifica finita, diceva già "Puoi
chiudere questa pagina": nessun cambiamento (un pulsante "Chiudi" non
funziona sulle pagine aperte da un link, i browser lo bloccano).
