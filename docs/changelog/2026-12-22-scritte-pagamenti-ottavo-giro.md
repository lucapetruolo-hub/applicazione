# Scritte dei pagamenti online, ottavo giro: scelte 84-91

**Richiesta** (Luca, 22/12/2026, thread "Imparare da TaskRabbit, Thumbtack e
simili"). La prova alla cieca del settimo giro
(docs/changelog/2026-12-22-scritte-pagamenti-settimo-giro.md) aveva lasciato
dei dubbi, proposti come scelte 84-91. Luca il 22/12 alle 14:32 ha scritto
"84-91 si".

**Decisione**, scelta per scelta:

- **84** `/problemi-e-rimborsi`, riga "Il resto, a lavoro finito": "Se il
  prezzo finale è sopra il minimo del preventivo, prima ti avvisiamo…" diventa
  un esempio con le cifre: "Un esempio, con un preventivo da 120 a 160 €: se il
  prezzo finale è 120 €, prendiamo subito il resto; se è più alto, per esempio
  150 €, prima ti scriviamo il prezzo e aspettiamo 48 ore. Se ti va bene non
  devi fare nulla e dopo le 48 ore prendiamo il resto; se non ti va bene, entro
  le 48 ore scegli «Segnala un problema» e non prendiamo nulla finché la
  segnalazione è aperta." È quello che fa il codice
  (`OnlineMoneyService.afterCompletion`: fino al prezzo più basso subito, sopra
  dopo `BALANCE_AUTO_CHARGE_WAIT_HOURS`).
- **85** Stessa pagina, riga "In una riga": "Al sito non paghi nulla" stava
  accanto a "paghi con la carta sul sito" e sembrava una contraddizione. Ora
  "Il sito a te non costa nulla."
- **86** Email al cliente dopo una segnalazione chiusa (`JOB_BALANCE_DUE` con
  `afterIssue`): il titolo "Il saldo riparte" diventa "Prendiamo il resto dalla
  carta" (oggetto "Segnalazione chiusa: prendiamo il resto dalla carta"). La
  prima riga dice com'è finita la segnalazione: "La tua segnalazione… non è
  stata accolta: il motivo è nell'email «Decisione sulla segnalazione» che ti
  abbiamo mandato" oppure
  "Hai chiuso la segnalazione…: ci hai detto che avete risolto". Poi il giorno
  e l'ora in grassetto e il conto intero (prezzo finale, già pagato, resto).
  Per questo `resumeHeldBalanceAfterIssue` mette nella notifica `issueOutcome`
  e `paidEurCents`. Tolta da questa email la frase "è dentro il preventivo che
  hai accettato": il saldo fermo riparte anche quando il prezzo era sopra il
  massimo, e lì era falsa. Non si scrive "il nostro team ha esaminato": una
  segnalazione può essere respinta anche in automatico (`NO_EVIDENCE`,
  `NO_INFO`). Il tempo vero è 24 ore (`BALANCE_AFTER_ISSUE_HOURS`), non 3
  giorni: i 3 giorni erano solo nell'esempio dell'anteprima, ora corretto.
- **87** Email "Saldo pagato" (`JOB_BALANCE_AUTO_CHARGED`): al posto di "7
  giorni dopo che l'ha segnato come terminato" il giorno e l'ora: "oppure
  **mercoledì 21 ottobre alle 11:00** se prima non segnali problemi. Se
  qualcosa non va, entro quel momento apri il lavoro e scegli «Segnala un
  problema», prima di confermare." `notifyClientPaid` aggiunge `releaseDueAt`
  alla notifica solo se il cliente può ancora segnalare (data futura, nessuna
  segnalazione, lavoro non ancora confermato da lui); senza la data resta la
  regola di sempre.
- **88** "Restano fermi finché non si chiarisce" (pagina ed email del conto
  finale) diventa "finché non trovate un accordo o non decide il nostro team,
  dopo aver sentito entrambi". Nell'email delle 48 ore "non prendiamo nulla
  dalla carta finché non si chiarisce" diventa "finché la segnalazione è
  aperta", come nella finestra "Accetta".
- **89** "Prezzo minimo" e "il minimo del preventivo" diventano "prezzo più
  basso" anche nelle pagine del cliente: finestra "Accetta"
  (`QuoteAcceptSummary.tsx`), frasi dell'acconto (`onlinePayments.ts`), Domande
  frequenti (`faq.ts`), scheda del lavoro del professionista
  (`JobPaymentStatus.tsx`), modulo del preventivo ("Con un prezzo da-a il
  cliente paga subito il prezzo più basso") e pagina di pagamento di Stripe.
  "Massimo" resta. Resta "Prezzo minimo" solo come nome del campo dove il
  professionista scrive i due prezzi.
- **90** "Chiudi/chiude il lavoro" diventa "segna il lavoro come terminato" in
  nella pagina di pagamento di Stripe e nell'errore del saldo. In Documenti e
  nell'email dei documenti da sistemare si dice dove andare e il nome del
  pulsante: "Senza importo: apri il lavoro da Richieste, tocca «Lavoro terminato»
  e scrivi il prezzo finale" (alla prova alla cieca "segna il lavoro come
  terminato" da solo lasciava il dubbio "dove?"). Nel lavoro interrotto il professionista non
  preme "Lavoro terminato" ma "Interrompi il lavoro": la riga del cliente ora
  dice "se è d'accordo, lo interrompe e scrive quanto vale il lavoro fatto
  finora".
- **91** Una parola sola, quella del pulsante "Annulla il lavoro": "lavoro
  annullato" anche nella campanella ("ha annullato il lavoro"), nelle richieste
  di riaprire (campanella, email "Riaprire il lavoro?" e "Lavoro non riaperto",
  schede, cronologia), in `/problemi-e-rimborsi`, in Domande frequenti ("Posso
  annullare un lavoro?"), nelle preferenze di WhatsApp e nei due modelli
  WhatsApp ("Il lavoro di {{1}} con {{2}} è stato annullato…"). I nomi dei
  modelli (`appuntamento_annullato`, `appuntamento_annullato_acconto`) non
  cambiano. `controlla-glossario.mjs` ferma "appuntamento annullato",
  "annullato l'appuntamento" e "riaprire l'appuntamento"; le tre parole sono
  nel glossario (`docs/glossario.md`).

**Motivo.** Sono le frasi su cui i lettori senza contesto si erano fermati:
"sopra il minimo" senza un numero, "al sito non paghi nulla" accanto a "paghi
sul sito", un'email che diceva "il saldo riparte" senza dire cosa succede né
com'è finita la segnalazione, "7 giorni dopo" senza il giorno, "finché non si
chiarisce" senza dire chi decide, e tre cose chiamate ognuna con due nomi.

**Lasciato fuori.**
- Termini e Privacy: non toccati (testo legale). I Termini dicono ancora
  "prezzo minimo del preventivo" e "chiude il lavoro".
- "Pagalo per chiudere il lavoro" (scheda del cliente, saldo da pagare): lì
  "chiudere" è del cliente che paga, non il pulsante del professionista.
- Promemoria "oppure annulla l'appuntamento prima dell'orario" e pagina del
  link al calendario scaduto ("l'appuntamento è stato annullato"): parlano
  dell'appuntamento di quel giorno.
- Visita saltata di un lavoro ricorrente: su WhatsApp arriva lo stesso modello
  dell'annullamento ("Il lavoro di giovedì 21 gennaio… è stato annullato").
  Per dirlo giusto serve un modello in più da far approvare a Meta: proposto a
  Luca, non fatto.
- Dopo una segnalazione chiusa, l'email "Saldo pagato" tiene la regola
  generica dei 7 giorni: in quel caso la data vera è due ore dopo il saldo
  (`resumeHeldBalanceAfterIssue`) e il cliente non può più segnalare. Proposto
  a Luca.

**Verifica.**
- `packages/shared`: prove aggiornate in `onlinePaymentHow.test.ts`,
  `quotePaymentSplit.test.ts`, `onlinePayments.test.ts` (rosse prima della
  correzione).
- API: `email-pagamenti-chiare.test.ts` (prove 86, 87, 88, 90 e 91),
  `online-money.service.test.ts` (esito e conto nella notifica),
  `destination-charges.test.ts` (data solo se il cliente può ancora segnalare),
  `meta-whatsapp.provider.test.ts` (testo dei modelli).
- Browser: `e2e/tests/scritte-pagamenti-ottavo-giro.spec.ts` (Problemi e
  rimborsi, Domande frequenti, campanella e scheda, Documenti) da telefono e da
  computer, più le attese aggiornate in `prima-di-accettare`,
  `scritte-pagamenti-chiare`, `scritte-pagamenti-quinto-giro`,
  `pagamento-come-funziona` e `lavoro-interrotto`.
- `pnpm lint` (glossario con la regola nuova), tsc di sito e API, build.

**Prova alla cieca** (22/12/2026, tre lettori senza contesto, solo le foto da
telefono, due giri). Primo giro, una cliente (58 anni) e un elettricista (46):
capiti l'esempio delle 48 ore, "Il sito a te non costa nulla", l'email dopo la
segnalazione (com'è finita, giorno, ora e cifra), il giorno entro cui segnalare
nell'email "Saldo pagato", chi decide ("vi accordate, o decide il loro team
sentiti entrambi"), "lavoro annullato" e la riga del lavoro interrotto. Capiti
a metà, e corretti: l'esempio non diceva i prezzi tra 120 e 160 € ("con 130 non
so") né se "non prendiamo nulla" è per sempre (ora "se è più alto, per esempio
150 €" e "finché la segnalazione è aperta"); "il motivo è nell'altra email",
quale? (ora il nome dell'email, "Decisione sulla segnalazione"); "segna il
lavoro come terminato", dove? (ora "apri il lavoro da Richieste, tocca «Lavoro
terminato»"). Secondo giro, una pensionata (63 anni) sulle frasi corrette:
risposte giuste sui quattro prezzi (120, 135, 150, 200 €), su chi decide, sul
costo del sito, sull'email e sul documento senza importo. Dubbi rimasti, non
corretti qui e proposti a Luca: "restano fermi" non dice dove stanno i soldi;
l'email dopo la segnalazione non dice se il cliente può ancora fare qualcosa
(sul sito non può: la revisione della decisione oggi è solo per il
professionista); il saldo fermo riparte da solo anche quando il prezzo finale
era sopra il massimo del preventivo, mentre la pagina dice che sopra il massimo
non prendiamo nulla da soli (`resumeHeldBalanceAfterIssue` non lo controlla: è
una regola dei soldi, non una scritta); "saldo" e "resto" sono usati tutti e
due; nell'email "Saldo pagato" manca un pulsante per segnalare.

**Non verificato.** I messaggi WhatsApp dal vivo (WhatsApp è spento finché Meta
non verifica la società; i due testi cambiati vanno rimandati a Meta con gli
altri modelli). La pagina di pagamento di Stripe con la frase nuova si vede
solo con le chiavi di Stripe.
