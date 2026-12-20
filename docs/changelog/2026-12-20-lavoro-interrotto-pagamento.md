# Lavoro interrotto: come si paga, "Non sei d'accordo?", acconto e data di adesso

**Richiesta** (Luca, 20/12/2026, thread "Fare il giro delle novità prima di
Natale"): "si" alle quattro migliorie della terza prova alla cieca (PR #723,
docs/changelog/2026-12-18-migliorie-prova-alla-cieca.md).

**Decisioni**:
1. Sotto "Interrotto", nella scheda del cliente, una riga su come e quando si
   paga e se l'acconto è già compreso (`interruptedPaymentText` in
   `packages/shared/src/interruptedJob.ts`). Segue la chiusura vera
   (`OnlineMoneyService.afterCompletion`):
   - diretto: "Non paghi nulla sul sito: lo paghi direttamente a X.";
   - acconto online e saldo diretto: l'acconto è compreso, il resto al professionista;
   - online con il saldo in attesa (`balanceAutoChargeAt`, 48 ore): stessa carta
     quando il cliente conferma, o da sola alla scadenza se non segnala un problema;
   - online con il saldo da pagare: pulsante "Paga il saldo" qui sotto;
   - pagato più dell'importo finale: la differenza torna sulla carta in 5-10 giorni lavorativi.
2. Sotto la stessa riga "Non sei d'accordo? Segnala un problema." apre la
   segnalazione (solo se si può ancora segnalare, `issueTypesAllowed`). Con il
   saldo in attesa aggiunge "non addebitiamo nulla finché non è chiarito", come
   già dice il riquadro del pagamento.
3. Un'altra data chiesta dal professionista: "l'acconto di 300 € ti torna sulla
   carta" con la cifra pagata (pagato meno rimborsato), nella pagina del
   cliente, in quella del professionista e nelle email `QUOTE_DATE_CHANGED` e
   `BOOKING_DATE_CHANGE_UNANSWERED` (`depositPaidEurCents` nel payload).
4. Per un appuntamento già fissato la data di adesso non è più barrata mentre
   la nuova aspetta risposta: vale finché l'altro non accetta
   (`ScheduleChangeBox` con `struck={false}`, cliente e professionista). Resta
   barrata nei preventivi non ancora accettati, dove la data è già cambiata.

**Motivo**: nella terza prova alla cieca i lettori non sapevano quando e come
pagare un lavoro interrotto né se l'acconto fosse dentro la cifra, non vedevano
come dire che non erano d'accordo, non sapevano quanto acconto tornava e
leggevano la data barrata come già annullata.

**Verifica**: `interruptedJob.test.ts`, `cancellationNotice.test.ts`,
`acconto-solo-se-c-e.test.ts`, e2e `lavoro-interrotto` e
`sposta-e-terminato-in-anticipo`; foto da telefono e computer in
`collaudo/2026-12-17-giro-novita/migliorie-20-12/`; prova alla cieca nella PR.
