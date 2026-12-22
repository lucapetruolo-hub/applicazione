# Dopo la conferma del lavoro: quattro migliorie (22/12/2026)

**Richiesta**: Luca, 22/12/2026 18:22, "si" alle quattro proposte del thread "Semplificare
le spiegazioni in stile Apple".

**Decisioni e cosa è cambiato**
1. **Promemoria del saldo da pagare** a metà tra "Lavoro terminato" e lo sblocco, una volta
   sola, mai di notte (21-8 → 9), con il giorno entro cui pagare
   (`balanceReminderAt`, `OnlineMoneyService.remindUnpaidBalances`, colonna
   `job_payments.balanceReminderSentAt`). È un `JOB_BALANCE_DUE` con `reminder: true`: stesso
   argomento delle notifiche, niente WhatsApp. Non parte con l'addebito automatico in corso,
   col resto pagato direttamente, con una segnalazione o se a metà mancano meno di 24 ore.
2. **Stesso nome del pulsante** nelle email e sul sito: "Tutto bene" al posto di
   "Lavoro terminato" e "Conferma che è terminato" (email del prezzo finale, "Saldo pagato").
   In "Saldo pagato" il pulsante apre la conferma sul sito e lo dice ("l'email da sola non
   conferma nulla").
3. **Segnalazione respinta**: Luca (22/12 18:25) non vuole un ricorso del cliente sul sito
   ("non prendiamoci lavori che non ci competono"). L'email dice che ha deciso una persona
   del team, che sul sito la segnalazione è chiusa e le vie fuori dal sito (accordo,
   mediazione, associazione dei consumatori, giudice), con il link a
   `/problemi-e-rimborsi#se-non-sei-d-accordo`. Domanda all'avvocato A73.
4. **Pagamento diretto**: la finestra di conferma scrive la cifra ("…di aver pagato 120,00 € al
   professionista. Se non l'hai ancora pagato, premi “Non ora”.", `confirmJobDirectLine`),
   solo con il prezzo finale scritto dal professionista.

**Motivo**: alla prova alla cieca dei giri precedenti i lettori non trovavano il pulsante
"Lavoro terminato", non sapevano se potevano contestare e non leggevano la cifra.

**Verifica**: prove automatiche (shared, API, e2e `sposta-e-terminato-in-anticipo.spec.ts`);
prova alla cieca in 2 giri con 4 lettori (analisi/prove-alla-cieca.md).
