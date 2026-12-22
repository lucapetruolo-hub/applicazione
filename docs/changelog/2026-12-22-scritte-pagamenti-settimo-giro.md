# Scritte dei pagamenti online, settimo giro: scelte 74-83, notifiche nel sito e WhatsApp

**Richiesta** (Luca, 22/12/2026, thread "Imparare da TaskRabbit, Thumbtack e
simili"). La prova alla cieca del sesto giro
(docs/changelog/2026-12-21-scritte-pagamenti-sesto-giro.md) aveva lasciato dei
dubbi, proposti come scelte 74-83. Luca il 22/12 alle 12:01 ha scritto "Procedi
con quello che ritieni anche per le notifiche nel sito e su whatsapp" e alle
12:03 "74-83 si tutte".

**Decisione**, scelta per scelta:

Pagine
- **74** Scheda del lavoro del professionista (`JobPaymentStatus.tsx`): "Acconto
  ricevuto" diventa "Acconto pagato dal cliente". Tre lettori avevano capito
  "già incassato", ma i soldi si sbloccano dopo.
- **78** `/problemi-e-rimborsi`, riga "Se il prezzo finale supera il
  preventivo": non finisce più su "il resto rimane da pagare" ma dice cosa
  succede: "te lo ricordiamo per email e ti contatta il nostro team". È quello
  che fa il codice (`JOB_BALANCE_UNPAID` al cliente e `ADMIN_JOB_BALANCE_UNPAID`
  al team, `online-money.service.ts`) e quello che dicono i Termini.
- **79** Finestra "Segnala un problema": la data c'era già quando il lavoro è
  pagato online ("Puoi chiedere un rimborso fino a martedì 8 dicembre",
  `ReportIssueModal.tsx`, provata in `tocca-a-te-cliente.spec.ts`). Col
  pagamento diretto non si aggiunge: lì il sito non può rimborsare e dopo i 7
  giorni si può ancora segnalare, quindi una data direbbe una scadenza che non
  c'è. Nessuna modifica al codice.
- **80** `/per-professionisti`, passo "Scegli tu l'acconto": "del minimo"
  diventa "del prezzo più basso", come nel modulo del preventivo. Stesse parole
  anche in "Come vieni pagato" (`PagamentiContent.tsx`: "del prezzo più basso
  del preventivo", prima "del prezzo minimo"): il lettore della prova alla cieca
  le aveva segnate come due cose diverse.
- **81** Una formula sola per i costi compresi nel 7%: "costi della carta e del
  bonifico compresi" (`OnlinePaymentsCard.tsx`, `PagamentiContent.tsx`,
  `PayoutSummary.tsx`), al posto di "commissioni Stripe comprese". Restano le
  due righe della tabella dei costi ("Commissione Stripe per il pagamento:
  compresa nel 7%, non la paghi a parte", scelta 50 di Luca) e la riga dei
  pagamenti vecchi in `JobPaymentStatus.tsx`, dove la commissione è una voce a sé.
- **82** "Si addebita da solo" con parole di tutti i giorni: "il resto lo
  prendiamo dalla stessa carta", "non prendiamo nulla da soli dalla tua carta",
  "dopo le 48 ore lo prendiamo", "abbiamo preso il saldo dalla carta che hai
  usato per l'acconto". Alla prima lettura alla cieca avevo scritto "si paga da
  solo" e "il pagamento parte": la prima si leggeva anche "non lo pago io", la
  seconda si confondeva con "rimborso partito", che va nel verso opposto.
  Toccati `QUOTE_ONLINE_OPTION_HINT` e `quoteAutoBalanceHint`
  (`packages/shared/src/onlinePayments.ts`), `interruptedJob.ts`,
  `/problemi-e-rimborsi`, `BookingSection.tsx`, `JobPaymentStatus.tsx`, le email
  del saldo e le notifiche. Non toccati: Termini e Privacy (testo legale), le
  scritte dell'abbonamento ("nessun addebito nei mesi gratis", lì "addebito" è la
  parola di Stripe e della banca), le tappe dei lavori lunghi (funzione spenta).
- **77**, anche fuori dalle email: "Quando il professionista chiude il lavoro, in
  automatico sulla stessa carta" (finestra "Accetta", prezzo unico) diventa
  "Quando il professionista segna il lavoro come terminato, in automatico con la
  stessa carta"; in "Tocca a te" "Il lavoro è chiuso: restano … da pagare online"
  diventa "Il professionista ha segnato il lavoro come terminato: restano …"; in
  "Come vieni pagato" "saldo a lavoro chiuso" e "Quando chiudi il lavoro"
  diventano "a lavoro terminato" e "Quando segni il lavoro come terminato"; in
  `/per-professionisti` "Se non conferma, li ricevi dopo 7 giorni" diventa "li
  ricevi 7 giorni dopo che hai segnato il lavoro come terminato" (da quando).
- **83** Rimborsi sulla carta: al posto di "in pochi giorni", "di solito in 5-10
  giorni lavorativi" (`REFUND_CARD_DAYS` e `REFUND_CARD_WHEN` in
  `onlinePayments.ts`, una fonte sola per pagine, email e notifiche). Fonte:
  docs.stripe.com/refunds, letta il 22/12/2026 ("approximately 5-10 business
  days later, depending upon the bank"). "Di solito" perché dipende dalla banca.

Email (`apps/api/src/email/templates/notification-emails.ts`)
- **75** "Paga il saldo" sopra il massimo del preventivo o con voci nuove:
  oggetto "Controlla il conto finale del lavoro", titolo "Controlla il conto
  finale". "Paga il saldo" sembrava un ordine anche per chi non è d'accordo. Con
  il saldo dentro il preventivo, o col pagamento della carta non riuscito, resta
  "Paga il saldo".
- **76** Stessa email: al posto della regola generica, "E i 24 € che hai già
  pagato? Se segnali un problema restano fermi finché non si chiarisce. Se non
  segnali nulla entro mercoledì 21 ottobre alle 11:00, passano al
  professionista." La domanda davanti è nata dalla prova alla cieca: senza, "se
  non fai nulla non prendiamo niente" (il saldo) e "se non segnali nulla passano
  al professionista" (il già pagato) sembravano contraddirsi. La data è `releaseDueAt` (7 giorni dopo "terminato"), che
  `afterCompletion` ora restituisce e `BookingsService` mette nella notifica.
  Verificato sul codice: con una segnalazione aperta `releaseIfDue` non sblocca
  (`issueOpen`); senza, alla scadenza il già pagato passa al professionista.
- **77** "ha chiuso il lavoro" diventa "ha segnato come terminato il lavoro" in
  "Paga il saldo", nell'avviso delle 48 ore e in "Saldo pagato".
- "Saldo pagato" (saldo preso da solo): "abbiamo preso il saldo dalla carta che
  hai usato per l'acconto, come previsto quando hai accettato il preventivo".
  Prima "abbiamo addebitato"; "hai pagato il saldo", provato al primo giro,
  spaventava ("io non ho fatto niente, qualcuno ha usato la mia carta?").

Notifiche nel sito (`apps/web/src/lib/notificationCopy.ts`), stesse parole di
pagine ed email
- Al professionista: "Il cliente ha pagato l'acconto online. Si sblocca quando
  conferma che il lavoro è terminato, o 7 giorni dopo che l'hai segnato come
  terminato, se non segnala problemi." (prima nessuna regola sull'acconto, e sul
  saldo "riceverai l'accredito alla sua conferma o entro 7 giorni", senza dire
  da quando); "Pagamento sbloccato: il bonifico arriva sulla tua banca in 1-4
  giorni lavorativi." (prima "il bonifico è in arrivo").
- Al cliente: "Il professionista ha segnato il lavoro come terminato" al posto
  di "Il lavoro è chiuso"; sopra il preventivo o con voci nuove non più "paga il
  saldo" ma "apri il lavoro e controlla il conto. Non prendiamo nulla da soli
  dalla tua carta."; pagamento non riuscito detto in chiaro; "abbiamo preso il
  saldo di … dalla carta che hai usato per l'acconto"; lavoro annullato dal professionista con soldi
  pagati online: "l'acconto di … ti torna per intero sulla carta"; rimborsi "di
  solito in 5-10 giorni lavorativi".

WhatsApp
- "Appuntamento annullato" al cliente che aveva pagato online, quando annulla il
  professionista: "L'appuntamento di giovedì 5 novembre alle 10:30 è stato
  annullato da Rossi Idraulica. I 24 € che avevi pagato online ti tornano per
  intero sulla carta: non devi fare nulla. Trovi i dettagli sul sito." Prima
  diceva solo "è stato annullato. Trovi i dettagli sul sito" e la prima domanda
  di chi legge è che fine fanno i soldi. Chi ha annullato e la cifra sono
  entrati dopo la prima lettura alla cieca ("annullato da me per sbaglio?", "un
  messaggio sui soldi senza cifra sembra una truffa"). È una
  variante dello stesso tipo (`BOOKING_CANCELED_TEMPLATES.refund`, modello
  `appuntamento_annullato_acconto`): nessun tipo nuovo in
  `WHATSAPP_MESSAGE_TYPES` e nessun messaggio in più (§5.13), ma **un modello in
  più da far approvare a Meta** quando WhatsApp si accende, scritto in
  `docs/whatsapp-modelli.md`. Parte solo se la notifica porta
  `onlineRefundEurCents` (lo stesso dato dell'email), mai al professionista, mai
  se annulla il cliente (lì l'acconto può restare al professionista).
- Gli altri messaggi WhatsApp non parlano di soldi, tranne il promemoria con
  l'acconto, già con le parole giuste: non toccati.

**Motivo**. Ogni giro di prova alla cieca trova parole diverse per la stessa
cosa ("chiuso"/"terminato", "addebito"/"pagamento", "minimo"/"prezzo più basso")
e frasi sui soldi senza il quando. Un cliente che non capisce cosa succede ai
suoi soldi non paga online, e il pagamento online è una delle due fonti di
ricavo: per il lancio le scritte dei soldi devono dire la stessa cosa in pagina,
email, campanella e WhatsApp.

**Lasciato fuori** (proposto a Luca, non fatto): "chiudi il lavoro" in Documenti
e nell'email dei documenti, "chiude il lavoro" nella finestra del lavoro
interrotto; "prezzo minimo" nelle pagine del cliente (finestra "Accetta",
domande frequenti); la frase delle 48 ore "sopra il minimo del preventivo";
"Al sito non paghi nulla" accanto a "paghi con la carta sul sito"; l'email "Il
saldo riparte" dopo una segnalazione chiusa; la data dei 7 giorni nell'email
"Saldo pagato"; chi decide in "restano fermi finché non si chiarisce".

**Verifica**
- `packages/shared`: `onlinePaymentHow.test.ts` (82, 77, 83) e
  `interruptedJob.test.ts`.
- `apps/api`: `email-pagamenti-chiare.test.ts` (75, 76, 77, 82, 83),
  `saldo-perche-non-parte.test.ts` (`releaseDueAt` nella notifica),
  `destination-charges.test.ts`, `whatsapp.service.test.ts` (variante col
  rimborso: al cliente sì, al professionista mai, solo se annulla il
  professionista), `meta-whatsapp.provider.test.ts` (regole di Meta sul modello
  nuovo).
- e2e: `scritte-pagamenti-settimo-giro.spec.ts` (scheda del professionista,
  campanella di professionista e cliente, pagine per i professionisti,
  "Problemi e rimborsi", da telefono e da computer) e le attese aggiornate in
  `prima-di-accettare`, `scritte-pagamenti-chiare`, `scritte-pagamenti-quinto-giro`,
  `scritte-pagamenti-sesto-giro`, `pagamento-come-funziona`.

**Prova alla cieca** (22/12/2026, quattro lettori senza contesto, solo foto: 8
foto per la cliente e 5 per il professionista al primo giro, 5 e 3 al secondo;
email, campanella, pagine, messaggio WhatsApp). Risposte confrontate col codice.
- Primo giro, capito bene: l'acconto del professionista non è ancora incassato
  (74), i 36 € già pagati e la data entro cui decidere (76), il rimborso in 5-10
  giorni lavorativi (83), l'8,54% tutto compreso (81), l'acconto sul prezzo più
  basso (80).
- Primo giro, capito male e corretto: "si paga da solo" e "il pagamento parte"
  (82), "hai pagato il saldo", le due frasi sul "non fare nulla" nell'email del
  conto finale, WhatsApp senza chi ha annullato e senza cifra, "prezzo minimo" e
  "chiudi il lavoro" in "Come vieni pagato", "dopo 7 giorni" senza da quando.
- Secondo giro, sulle frasi corrette: la cliente dice per ognuno dei due gruppi
  di soldi cosa succede e entro quando; capisce che il saldo l'ha preso il sito
  come previsto e che il professionista non lo riceve finché non conferma; dice
  chi ha annullato e quanti soldi tornano. Il professionista calcola l'acconto
  giusto (16 € su 80-120 €), chiama il suo gesto sempre "segnare il lavoro come
  terminato" e conta i 7 giorni da lì.
- Dubbi rimasti, su frasi non toccate in questo giro: sono l'elenco "Lasciato
  fuori" qui sopra, proposti a Luca come scelte nuove.

**Non verificato**: il messaggio WhatsApp dal vivo (WhatsApp è spento finché
Meta non verifica la società, e il modello nuovo va approvato); i giorni veri di
un rimborso su una carta italiana (si usa il numero pubblicato da Stripe).
