# Scadenze delle richieste, chiusura dopo l'accettazione e "Hai trovato qualcuno?" (17/12/2026)

**Richiesta** (Luca, 17/12/2026, dopo il confronto con ProntoPro, MyBuilder,
Bark e Instapro in `analisi/scadenze-richieste-concorrenti.md`): "urgenti 1
settimana, normali 15 giorni dopo la data"; poi "1 sì 2 sì 3 sì" alle tre
migliorie e "sì" alla scelta "Quando ti serve?" per le richieste senza data.

**Decisione** (supera i 7 giorni dopo la data di
`2026-12-17-tuoi-mestieri-e-date-passate.md`):

1. **Fino a quando si può rispondere** (`requestOpenUntil` in
   `packages/shared/src/requestOpenUntil.ts`, calcolato alla lettura e nel
   controllo ogni 5 minuti, vale anche per le richieste già inviate):
   - urgente ("Oggi"): 7 giorni dall'invio (prima 30);
   - con un giorno scelto dal cliente (richieste dirette con l'agenda o dal
     link personale): fino a 15 giorni dopo quel giorno, compreso;
   - senza giorno: "In settimana" 15 giorni dall'invio, "Con calma" 30 (prima
     60);
   - per un mestiere che nessuno fa ancora: restano i 60 giorni promessi.
2. **Il cliente accetta un preventivo → la richiesta si chiude per gli
   altri**: chi non ha ancora mandato un preventivo non può più mandarlo (409
   "Il cliente ha già scelto un altro professionista", in
   `QuotesService.createOrUpdate`), non vede più "Puoi rispondere fino al…" e
   la scheda passa a "chiusa" (`otherProfessionalChosen` sul lead).
3. **"Hai trovato qualcuno?"**: a metà del tempo della richiesta, se il
   cliente ha preventivi ma non ne ha accettato nessuno, riceve una volta sola
   (`choiceReminderSentAt`, migrazione additiva
   `20261217120000_avviso_scelta_preventivo`) la notifica
   `REQUEST_CHOICE_REMINDER` sul sito e per email, mai di notte (22-7).
   Argomento "Le tue richieste" → "Novità sulla richiesta", si spegne dalle
   preferenze. Niente WhatsApp.

**Verifica**: `requestOpenUntil.test.ts` (10 prove), `request-deadlines.test.ts`
(chiusura e avviso a metà tempo, non prima e non di notte),
`other-professional-chosen.test.ts` (fallisce senza il controllo nel servizio
dei preventivi), tutte le prove dell'API 2230/2230, tsc del sito e `pnpm lint`.
