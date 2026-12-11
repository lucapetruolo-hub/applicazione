# Acconto: una sola pagina di pagamento anche da due schede insieme

## Richiesta

Luca ha chiesto di chiudere il dubbio rimasto aperto dal collaudo del 29/10
(voce I-02, lavoro cd2296b6): un acconto di 24 € forse addebitato due volte
aprendo lo stesso preventivo in due schede.

## Cosa è venuto fuori

- **Il caso del 29/10 è chiuso, senza soldi persi.** Sul conto Stripe di
  prova di Marco (`acct_1UVsQe…`, letto con la chiave di sola lettura) ci sono
  davvero due pagamenti da 24 € per il preventivo c9e493f4 (15:12:59 e
  15:13:20 UTC). Il primo è stato **rimborsato per intero** alle 16:16:52 UTC
  ("Questo preventivo è già stato accettato."), il secondo è l'acconto del
  lavoro. Il difetto di allora era che il cliente non veniva avvisato.
- **Corretto già il 30/10** (`2026-10-30-collaudo-soldi-online.md`, PR #194):
  una sola pagina di pagamento per preventivo (`Quote.depositCheckoutSessionId`,
  riaperta dalla seconda scheda, "Hai già pagato l'acconto" se è pagata) e un
  secondo pagamento arrivato comunque registrato una volta sola e rimborsato
  subito con l'avviso al cliente (`recordPayment`, `refundDuplicatePayment`).
  Lo stesso vale per saldo e tappe. Webhook ripetuti, ritorno da Checkout e
  rete di sicurezza oraria non registrano mai due volte (idempotenti sul
  payment intent).
- Su tutti i conti di prova (9 conti, circa 190 pagine di pagamento, 44
  pagate) non c'è nessun altro pagamento doppio dopo il 29/10.

## Difetto ancora aperto, corretto qui

Due schede che premono "Accetta e paga" **nello stesso istante** leggevano
entrambe "nessuna pagina aperta" e ne creavano due. I soldi tornavano
comunque indietro (rimborso del secondo pagamento), ma il cliente vedeva due
addebiti e un rimborso sull'estratto conto.

## Decisione

`createQuoteDepositCheckout` prende un blocco sul preventivo
(`pg_advisory_xact_lock`, come `lockGuidedRequest`) prima di cercare o creare
la pagina: la seconda richiesta aspetta la prima e riapre la sua pagina.

## Secondo giro (sì di Luca, stesso giorno)

- **Saldo**: anche la pagina di acconto o saldo di un lavoro già nato
  (`createCheckout`) è una sola. Nuova colonna `JobPayment.checkoutSessionId`
  (migrazione solo additiva `20261211100000_pagina_pagamento_lavoro`), blocco
  sul lavoro, pagina riaperta se stessa parte e stesso importo, "Hai già pagato
  il saldo" se è pagata ma l'avviso di Stripe non è ancora arrivato; se è già
  registrata o l'importo è cambiato se ne apre una nuova (e la vecchia si chiude).
- **Tappe** (sì di Luca): anche la pagina di una tappa (`createStageCheckout`) è
  una sola, con lo stesso blocco e la stessa colonna; "Hai già pagato questa
  tappa" se l'avviso di Stripe non è ancora arrivato.
- **Prova notturna** (`e2e/notte/percorso.spec.ts`): con Nino e Nora, i conti
  di prova collegati a Stripe di prova, due "Accetta e paga" nello stesso
  istante devono dare la stessa pagina di Stripe. Non paga, come la prova di prima.

## Terzo giro (sì di Luca alle migliorie 1, 2 e 4)

- **Pacchetti di visibilità**: una sola pagina per lo stesso pacchetto anche
  da due schede (blocco per professionista, pagine lette da Stripe come per
  l'abbonamento, nessuna colonna nuova); "Hai appena comprato questo
  pacchetto" se è pagato ma non ancora arrivato; un pacchetto comprato con lo
  stesso ancora attivo parte quando finisce l'altro (`nextBoostPeriod`), così
  gli stessi giorni non si pagano due volte. Oggi l'acquisto non è ancora
  acceso sul sito ("In arrivo").
- **Abbonamento**: lo stesso blocco attorno a "riapri la pagina o creane una"
  (`subscription-checkout:<profilo>`), per due schede nello stesso istante.
- **Controllo mensile** `scripts/controlla-pagamenti-doppi.mjs` (sola
  lettura) e voce in checklist-lancio, "Da fare dopo il lancio". Provato sui
  conti di prova: 10 conti, 1304 pagine, 43 pagate, l'unico doppio (quello del
  29/10) risulta già rimborsato.

## Verifica

- Prova nuova in `destination-charges.test.ts` ("due schede che premono
  insieme"): senza la correzione fallisce (due pagine create), con la
  correzione passa (una sola).
- Una prova nuova sulle tappe; tre prove nuove sul saldo in `direct-charges.test.ts` (due schede insieme, già pagato, pagina vecchia).
- Prove nuove su abbonamento (due schede insieme) e pacchetti (due schede, già pagato, pacchetto diverso, partenza dopo quello attivo).
