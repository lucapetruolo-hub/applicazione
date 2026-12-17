# Via il nome "Pagamento protetto", percentuali controllate e sette giorni detti uguale

**Richiesta** (Luca, 17/12/2026, thread "Imparare da TaskRabbit, Thumbtack e
simili"). Dopo la lettura a freddo della PR #699
(docs/changelog/2026-12-17-scritte-pagamenti-chiare.md) restavano le scelte 1,
2 e 9-15. Luca alle 16:19: "1 possiamo mettere solo un simbolo sui pagamenti
online, e cliccandoci sopra apre ai termini del pagamento online […] 9 si 10 si
11 si controlla che le percentuali siano corrette dappertutto ed effettivamente
che sono quelle che prendiamo, 12 si 13 si 14 non ho capito, 15 si". Alla
proposta 16 (simbolo + "Come funziona" accanto ai due modi con la carta, il
nome "Pagamento protetto" tolto da tutto il sito) ha risposto "si" alle 16:22;
alla 14 spiegata con il testo nuovo ha risposto "si" alle 16:23.

**Decisione**:
1. **Via il nome "Pagamento protetto"** (scelta 16). Luca il mattino aveva
   scritto "forse promettiamo troppo, dobbiamo essere inattaccabili": un nome
   può leggersi come una garanzia, un fatto no. Accanto ai due modi con la
   carta ("Con la carta, sul sito" e "Acconto con la carta, il resto
   direttamente a lui") ora c'è lo scudo con "Come funziona", che apre
   `/problemi-e-rimborsi#pagamento-online` in una scheda nuova; accanto al
   pagamento diretto niente. La spiegazione si intitola "Come funziona il
   pagamento online" e rimanda ai Termini come prima. In home la scheda si
   chiama "Pagamento online"; nel confronto dei preventivi la riga in fondo
   comincia con "Con la carta:". File e nomi nel codice rinominati
   (`OnlinePaymentHow.tsx`, `ONLINE_PAYMENT_HOW_LABEL`, `ONLINE_PAYMENT_NOTE`,
   `ONLINE_DEPOSIT_NOTE`, `ONLINE_PAYMENT_PRO_NOTE`); tolte
   `showsProtectedPaymentBadge` e `offersProtectedPayment`, basta
   `paymentChoiceIsOnline`. La domanda A70 per l'avvocato non serve più.
   `controlla-glossario.mjs` ora ferma "pagamento protetto" e "acconto
   protetto"; riga nuova in `docs/glossario.md`.
2. **Modulo del preventivo del professionista** (scelte 9 e 13,
   `RequestCard.tsx`). Sotto le due caselle online una riga "Per i modi online
   qui sopra", poi la percentuale dell'acconto, poi la nota "Al cliente lo
   diciamo prima che paghi: ricevi i soldi, anche l'acconto, solo quando
   conferma che il lavoro è terminato, o 7 giorni dopo che l'hai segnato come
   terminato, se non segnala problemi.", poi il costo. Prima la nota stava sotto la prima casella e la
   percentuale sembrava solo della seconda.
3. **Oggi del professionista** (scelta 10, `SetupJourney.tsx`). "Per farti
   pagare un acconto online prima del lavoro." si leggeva "lo incassi prima".
   Ora: "Il cliente paga l'acconto con la carta quando accetta. Tu lo ricevi a
   lavoro terminato."
4. **Percentuali controllate sul codice** (scelta 11). La trattenuta è il 7%
   (`ONLINE_APP_FEE_PERCENT`) più l'IVA al 22% sulla trattenuta
   (`ONLINE_FEE_VAT_BASIS_POINTS`): 8,54% di quanto pagato online (su 200 €
   sono 17,08 €). È la cifra che Stripe trattiene davvero al pagamento
   (`application_fee_amount = onlineApplicationFeeHoldEurCents`), e alla
   chiusura `JobPaymentsService.createOnCompletion` la ricalcola con la regola
   in tabella (`PlatformFeeRulesService`, di partenza 700 punti base): se la
   regola è più bassa la differenza torna al professionista. I costi di carta
   e bonifico di Stripe restano a carico nostro (`stripeFeeEurCents` non viene
   mai scritto). Unica altra voce, già nei Termini: 1,4% quando Stripe
   preleva dal conto del professionista somme che deve alla piattaforma
   (`CONNECT_ACCOUNT_DEBIT_FEE_BASIS_POINTS`). Acconto (20% di partenza,
   1-100%), rimborsi 100/50/20%, ritenuta e IVA scritte nel sito coincidono
   con le costanti. "7% + IVA tutto compreso" sembrava contraddirsi: ora
   "7% + IVA (8,54% in tutto)" in `/per-professionisti`, "Come vieni pagato",
   Dati fiscali e pagamenti, modulo del preventivo e domande frequenti. Due
   "7% + IVA" scritti a mano nell'API (email del pagamento, riepilogo PDF del
   lavoro) ora leggono la costante. I Termini ("7% più IVA") non sono stati
   toccati. Non verificabile dal codice: la regola attiva nel database
   pubblicato, che si vede in Admin.
5. **I sette giorni detti uguale** (scelta 12). Al cliente: "…oppure 7 giorni
   dopo che l'ha segnato come terminato, se non segnali problemi."; al
   professionista: "…o 7 giorni dopo che l'hai segnato come terminato, se non
   segnala problemi." Prima
   c'erano "dopo 7 giorni", "7 giorni dopo che l'hai chiuso" e "7 giorni dopo
   la fine" senza dire da quando. "Segnato come terminato" sono le parole del
   pulsante "Lavoro terminato" e della spiegazione; il conto parte da lì nel
   codice (`releaseDueAt`). Toccati `onlinePayments.ts`, `faq.ts`,
   `fiscalCompleteness.ts`, `packages/ui/src/badgeInfo.ts`, le pagine per i
   professionisti e l'email del pagamento.
6. **Detrazione in parole semplici** (scelta 14, `TAX_BONUS_PAYMENT_NOTE` in
   `packages/shared/src/accounting.ts`, `faqHome.ts`). Prima "Di solito serve
   il bonifico parlante, non la carta." Ora: "Vuoi la detrazione fiscale per i
   lavori in casa? Di solito serve un bonifico fatto apposta per le detrazioni
   (la banca lo chiama bonifico parlante), non la carta: scegli il pagamento
   diretto."
7. **Prova della richiesta di preventivo che falliva a caso** (scelta 15):
   ripetuta 74 volte (8 da sola, 66 con tutto il file tre volte), mai fallita;
   nei controlli automatici è verde. La causa più probabile dei fallimenti
   visti era un server vecchio rimasto acceso dopo una ricostruzione in
   locale. Nessuna modifica alla prova.

8. **Dalla lettura a freddo di queste schermate** (dentro la scelta 12): la
   nota per il professionista non diceva "se non segnala problemi", che al
   cliente è scritto ovunque: aggiunto. Nella spiegazione "In una riga: … il
   professionista riceve i soldi solo quando confermi" era smentito due righe
   sotto dai 7 giorni: ora la riga usa la stessa frase del resto del sito
   (`ONLINE_RELEASE_RULE`). Gli altri difetti trovati sono stati proposti a
   Luca come scelte numerate, non fatti.

**Motivo**. Un cliente e un professionista devono leggere la stessa regola con
le stesse parole, e ogni cifra scritta deve essere quella che esce davvero dal
pagamento. Nessun cambiamento a come funzionano addebiti, tempi e trattenute:
cambiano solo le scritte.

**Verifica**. `packages/shared/src/onlinePaymentHow.test.ts` (etichetta,
indirizzo, nessun "protett", frasi dei 7 giorni, 7% + IVA = 8,54%, 200 € →
17,08 € uguale a quanto trattiene Stripe), `packages/ui/src/badgeInfo.test.ts`,
`e2e/tests/pagamento-come-funziona.spec.ts` (due "Come funziona" con tre modi
e nessuno accanto al diretto, confronto, spiegazione, finestra "Accetta",
modulo del professionista, accessibilità) e
`e2e/tests/scritte-pagamenti-chiare.spec.ts` (riga di Oggi, frase della
detrazione, costo con 8,54%), da telefono e da computer. Senza la correzione
`controlla-glossario.mjs` si ferma su "Pagamento online protetto". Lettura a
freddo delle schermate nuove da un lettore senza contesto.
