# Lavori su più giorni: pagamento a tappe (B7), spento finché non risponde l'avvocato

**Richiesta** (Luca, 9/12/2026): "tutte sì tranne C2-C3" dello studio in
`analisi/lavori-piu-giorni/` (B7 compreso); 10/12 "Unisci e passa al
successivo" → B7.

**Decisione presa**
- Interruttore `JOB_STAGES_ENABLED` sull'API (Render), **spento**: si accende
  solo dopo la risposta dell'avvocato alla domanda A51 (art. 1666 c.c., 48 ore
  anche per le tappe, contestare tappe già pagate). Spento, il modulo non
  mostra le tappe, l'API le rifiuta e il cliente non le vede.
- Nel preventivo, solo per lavori **da 5 giorni** in su con "Acconto online e
  saldo online": fino a **2 tappe** tra acconto e saldo, ognuna almeno il 10%
  del prezzo minimo (come l'acconto); acconto e tappe insieme lasciano almeno
  il 10% al saldo. Niente tappe nei lavori ricorrenti.
- Il cliente le vede nella finestra "Accetta il preventivo" ("Tappa 1, durante
  il lavoro"), e la pagina di Stripe dell'acconto dice che la carta paga anche
  le tappe. Valgono solo se sceglie "tutto online".
- In Agenda il professionista ha "Pagamento a tappe" e il tasto **Tappa N
  finita** dal primo giorno, una tappa alla volta. Il cliente ha 48 ore: **Va
  bene, paga la tappa** (addebito subito sulla carta dell'acconto) o **Non
  ancora** con una riga su cosa manca (la tappa torna al professionista). Dopo
  48 ore senza risposta si addebita da sola; mai con un problema segnalato
  aperto. Riga al cliente: "Pagando una tappa accetti la parte di lavoro fatta
  fin qui (art. 1666 del Codice civile)".
- Se la banca rifiuta, la tappa resta "da pagare" con **Paga la tappa**
  (pagina di Stripe). Un secondo pagamento della stessa tappa torna subito al
  cliente.
- I soldi delle tappe restano **bloccati fino alla fine del lavoro**, come
  l'acconto, con la trattenuta del 7% a ogni addebito (riga "Tappa N online"
  nell'estratto e nella fattura COM). Alla chiusura, all'interruzione o
  all'annullamento le tappe non pagate si chiudono e quella parte va nel saldo.
- Rimborsi, storni e conguagli contano anche le tappe (dal saldo, poi le
  tappe dall'ultima, poi l'acconto); le contestazioni in banca di una tappa
  si riconoscono ("STAGE"); "Documenti del lavoro" mostra ogni tappa nel suo
  giorno.
- Avvisi nuovi, sito ed email, mai WhatsApp: `JOB_STAGE_DONE`,
  `JOB_STAGE_CHARGED`, `JOB_STAGE_PAYMENT_DUE` (cliente), `JOB_STAGE_PAID`,
  `JOB_STAGE_REJECTED` (professionista).

**Motivo**: nei lavori lunghi il professionista anticipa materiale e giorni di
lavoro; pagare per parti (art. 1666 c.c.) riduce il rischio di non essere
pagato e il cliente paga solo ciò che ha visto finito.

**Codice**: `Quote.stagePercents`, modello `JobPaymentStage`, migrazione
`20261210230000_pagamento_a_tappe`; regole in `packages/shared/src/jobStages.ts`;
`POST /bookings/:id/stages/:stageId/done|answer`,
`POST /bookings/:id/job-payment/stages/:stageId/checkout`; addebito, link e
registrazione in `OnlineMoneyService` (`chargeStage`, `createStageCheckout`,
`recordStagePayment`, `runStageAutoConfirm` ogni ora); `/health/features`
dice al sito se le tappe sono accese.

**Verifica**: prove API `job-stages.test.ts` (addebito una volta sola, banca
che rifiuta, doppio pagamento rimborsato, link e webhook mai come acconto o
saldo, ordine dei rimborsi, 48 ore senza problema aperto) e
`tappe-del-lavoro.test.ts` (ordine, primo giorno, problema aperto, Va bene e
Non ancora, solo il cliente); prove condivise `jobStages.test.ts`; suite API
2039 ok. e2e `lavori-pagamento-a-tappe.spec.ts` da telefono e computer
(Tappa finita, Non ancora, Va bene senza Stripe → da pagare). Foto in
`anteprime/lavori-piu-giorni/tappe-*.png`. Da provare dal vivo con Stripe di
prova prima di accendere l'interruttore.
