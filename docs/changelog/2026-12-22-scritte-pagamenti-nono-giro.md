# Scritte dei pagamenti online, nono giro: scelte 92, 93, 94, 96 e 98

**Richiesta** (Luca, 22/12/2026, thread "Imparare da TaskRabbit, Thumbtack e
simili"). La prova alla cieca dell'ottavo giro
(docs/changelog/2026-12-22-scritte-pagamenti-ottavo-giro.md) aveva lasciato
dei dubbi e fatto trovare un difetto nel codice, proposti come scelte 92-98.
Luca il 22/12 alle 15:49 ha scritto "92-93-94 96 98 si".

**Decisione**, scelta per scelta:

- **92** Dopo una segnalazione chiusa (respinta, o chiusa dal cliente con
  "abbiamo risolto") il saldo fermo ripartiva da solo dopo 24 ore anche quando
  il prezzo finale era sopra il massimo del preventivo o conteneva voci nuove,
  contro la pagina ("Sopra il prezzo massimo… non prendiamo nulla da soli dalla
  tua carta") e contro il punto 5 dei Termini. Ora la regola è una sola,
  `balanceAutoChargeAllowed` in `packages/shared/src/completion.ts` (niente voci
  nuove, totale non sopra il massimo, un massimo che esiste), usata sia alla
  chiusura del lavoro (`BookingsService.complete`) sia da
  `OnlineMoneyService.resumeHeldBalanceAfterIssue`, che rilegge voci del
  preventivo, voci aggiunte e accettate durante il lavoro e voci finali. Fuori
  dal preventivo nessun addebito programmato: il cliente riceve l'avviso
  `JOB_BALANCE_DUE` con `afterIssue` e senza `autoChargeAt`, e paga lui.
  - Email: oggetto "Segnalazione chiusa: il resto rimane da pagare", titolo "Il
    resto rimane da pagare". Dice com'è finita la segnalazione, perché il resto
    non lo prendiamo noi ("Il prezzo finale supera il massimo del preventivo
    che hai accettato" oppure "Nel prezzo finale ci sono voci che nel preventivo
    non c'erano"), entro quando pagarlo e cosa succede quel giorno: "Pagalo
    entro **giorno e ora**. Quel giorno i **€X** che hai già pagato passano al
    professionista, anche se il resto non è pagato. Se non lo paghi, te lo
    ricordiamo per email e ti contatta il nostro team." Pulsante "Paga il
    saldo", che apre il lavoro.
  - Campanella: "La tua segnalazione non è stata accolta: il resto rimane da
    pagare. Non lo prendiamo da soli dalla tua carta: pagalo dalla scheda del
    lavoro." ("Hai chiuso la segnalazione" se l'ha chiusa il cliente).
  - Lo sblocco di quanto già pagato aspetta almeno 24 ore dalla chiusura della
    segnalazione, fino alle 23 italiane di quel giorno (lo stesso momento
    dell'addebito automatico, docs/changelog/2026-12-22-addebito-a-fine-giornata.md):
    il cliente ha un giorno per pagare prima del percorso "saldo non pagato".
  - Termini, punto 6: "si addebita 24 ore dopo la chiusura della segnalazione,
    se resta da pagare" diventa "se resta da pagare, 24 ore dopo la chiusura
    della segnalazione si addebita alle condizioni del punto 5 (importo finale
    entro il massimo del preventivo), altrimenti lo paga il cliente."
- **93** Email "Saldo pagato" (`JOB_BALANCE_AUTO_CHARGED`): un secondo pulsante
  sotto "Conferma che è terminato", che apre la finestra della segnalazione
  (`toDoLink` con `problem`, come in "Com'è andata?"). Si chiama **"C'è un
  problema"**, non "Segnala un problema" come nella proposta: è il nome unico
  del pulsante deciso da Luca il 22/12
  (docs/changelog/2026-12-22-conferma-lavoro-resto-e-chat.md). La frase
  diventa "Se qualcosa non va, entro quel momento tocca **C'è un problema** qui
  sotto, invece di confermare." Il secondo pulsante c'è solo finché il cliente
  può ancora segnalare (stessa condizione della data).
- **94** "Restano fermi" diceva poco: ora "restano fermi: il professionista non
  li riceve finché non trovate un accordo o non decide il nostro team, dopo
  aver sentito entrambi", in `/problemi-e-rimborsi` e nell'email del conto
  sopra il preventivo (`paidStaysRule`). È quello che fa il codice
  (`releaseIfDue` non sblocca con una segnalazione aperta).
- **96** Visita saltata di un lavoro ricorrente: su WhatsApp partiva "Il lavoro
  di… è stato annullato", che faceva credere annullate tutte le visite. Un
  modello in più, `visita_saltata` (`BOOKING_CANCELED_TEMPLATES.skip`), stesso
  tipo `BOOKING_CANCELED` e stesso invio: "Questa volta la visita di {{1}} non
  si fa: {{2}} ha avvisato che la salta. Le altre visite restano in programma,
  non devi fare nulla. Trovi i dettagli sul sito." {{2}} è sempre chi l'ha
  saltata, perché l'avviso parte solo verso l'altro. `onNotification` passa
  `recurringSkip` dal payload della notifica. Per una visita saltata non parte
  mai il modello del rimborso: resta coerente con l'email "Questa volta la
  visita salta". Il modello va fatto approvare a Meta con gli altri
  (docs/whatsapp-modelli.md); WhatsApp è ancora spento.
- **98** Termini, punto 5, con le parole delle altre pagine: "prezzo più basso
  del preventivo" al posto di "prezzo minimo del preventivo" (tre volte),
  "quando il professionista segna il lavoro come terminato e scrive l'importo
  finale" al posto di "chiude il lavoro con l'importo finale", "può segnare il
  lavoro come terminato solo dopo che il cliente ha confermato" al posto di
  "può chiudere il lavoro". Fatto subito e non "al prossimo cambio dei
  Termini": data "22 dicembre 2026", voce `2026-12-22` in
  `packages/shared/src/termsChanges.ts` (`notify: false`, prima del lancio),
  copia archiviata `docs/legale/versioni/termini-2026-12-22.md`.

**Motivo**. La 92 è un difetto vero: il sito prometteva in tre posti di non
prendere nulla da solo sopra il massimo e in un caso lo faceva. Le altre
tolgono dubbi di chi legge senza sapere nulla del sito.

**Lasciato fuori**. Scelte 95 ("Non sei d'accordo? Scrivici" nell'email dopo la
segnalazione respinta) e 97 (una parola sola per "saldo" e "resto"): Luca non
le ha scelte. Con l'addebito consentito ma senza carta salvata
`resumeHeldBalanceAfterIssue` continua a non avvisare il cliente, come prima.

**Verifica**.

- `packages/shared/src/completion.test.ts` (nuovo): la regola
  `balanceAutoChargeAllowed`, anche con le voci accettate durante il lavoro.
- `apps/api/src/job-payments/online-money.service.test.ts`: sopra il massimo,
  con una voce nuova e con una voce proposta ma non accettata non c'è nessun
  `balanceAutoChargeAt` e la notifica non ha `autoChargeAt`; dentro il
  preventivo e con una voce accettata il saldo riparte come prima. Senza la
  correzione le tre prove nuove falliscono.
- `apps/api/src/email/email-pagamenti-chiare.test.ts`: prove 92, 93 e 94.
- `apps/api/src/whatsapp/whatsapp.service.test.ts` e
  `meta-whatsapp.provider.test.ts`: il modello della visita saltata, a chi
  parte, senza la cifra del rimborso (una variabile in più e Meta rifiuta
  l'invio: errore trovato dalla prova mentre si scriveva).
- `e2e/tests/scritte-pagamenti-nono-giro.spec.ts` (nuovo): campanella e scheda
  del lavoro dopo la segnalazione chiusa, `/problemi-e-rimborsi`, Termini
  (punti 5 e 6, data), da telefono e da computer, senza scorrimento laterale.
- Giri completi: shared 545 prove, API 794 (71 file), browser 134 passate; tsc
  e lint di sito e API puliti.

**Prova alla cieca**. Due giri, tre lettori senza contesto, solo le foto.
Primo giro (cliente di 52 anni, pensionato di 61): capiti l'esito, il "non lo
prendiamo da soli", il pulsante e la scadenza. Non capiti e corretti: la
campanella diceva solo "la segnalazione è chiusa" (ora dice l'esito); "se non
paghi… passano al professionista" sembrava una punizione (ora "Quel giorno…
passano al professionista, anche se il resto non è pagato"); "prima di
confermare" faceva pensare di dover confermare dopo (ora "invece di
confermare"); nel WhatsApp non si capiva chi avesse deciso né se fare qualcosa
(ora chi salta e "non devi fare nulla"). Secondo giro (commerciante di 58
anni): tutte le risposte giuste. Dopo la sua lettura due ritocchi non riletti:
"ha avvisato che la salta" al posto di "l'ha saltata" (letto come "non si è
presentata") e la frase della scadenza senza la ripetizione "il resto rimane
da pagare".

**Non verificato**. WhatsApp dal vivo (spento finché Meta non verifica la
società; il modello nuovo va mandato a Meta). Un saldo vero fermato da una
segnalazione su Stripe di prova: la regola è provata con le prove automatiche,
non con un pagamento.
