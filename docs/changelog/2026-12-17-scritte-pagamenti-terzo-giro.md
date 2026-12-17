# Scritte sui pagamenti, terzo giro: "i" al posto dello scudo e sette frasi più chiare

**Richiesta** (Luca, 17/12/2026, thread "Imparare da TaskRabbit, Thumbtack e
simili"). La lettura a freddo della PR #710
(docs/changelog/2026-12-17-percentuali-e-sette-giorni.md) aveva lasciato otto
migliorie numerate, da 19 a 26. Luca alle 18:34: "si a tutto". La 26 (togliere
le foto vecchie dalla cartella del progetto) non tocca il codice.

**Decisione**:
1. **"i" di informazioni al posto dello scudo** (19, `OnlinePaymentHow.tsx`,
   icona `info` aggiunta a `packages/ui/src/icons*.tsx`). Lo scudo accanto a
   "Come funziona" faceva pensare a una protezione senza dirla, proprio quello
   che Luca ha voluto togliere con il nome "Pagamento protetto". Stessa "i"
   nella nota per il professionista.
2. **Avviso della detrazione anche per "Infissi e serramenti"** (20,
   `HOME_RENOVATION_CATEGORIES` in `packages/shared/src/accounting.ts`): il
   mestiere è nato il 15/12 e non era nell'elenco.
3. **"A lavoro finito" nella finestra "Accetta il preventivo"** (21,
   `quoteAutoBalanceHint`). "Fino a 80,00 € l'addebito parte subito" era stato
   letto "mi addebitano 80 € adesso", e non si capiva cosa succede dicendo di
   no. Ora: "Il prezzo finale lo scrive il professionista a lavoro finito.
   Solo allora, se non supera 80,00 € (il minimo del preventivo), il resto si
   addebita sulla stessa carta. Se lo supera ti avvisiamo e da quel momento
   hai 48 ore: se va bene non devi fare nulla e l'addebito parte, se non sei
   d'accordo segnali un problema e l'addebito non parte finché la
   segnalazione è aperta."
   Controllato sul codice: le 48 ore sono `BALANCE_AUTO_CHARGE_WAIT_HOURS` in
   `OnlineMoneyService.afterCompletion`; la segnalazione azzera
   `balanceAutoChargeAt` in `BookingsService.reportIssue`; chiusa la
   segnalazione l'addebito può ripartire (`BALANCE_AFTER_ISSUE_HOURS`), per
   questo "finché la segnalazione è aperta" e non "mai".
4. **Oggi e pagina per i professionisti** (22). "Tu lo ricevi a lavoro
   terminato" era stato letto "appena finisco". Oggi: "Il cliente paga
   l'acconto con la carta quando accetta. Tu lo ricevi quando conferma che il
   lavoro è terminato, o 7 giorni dopo che l'hai segnato come terminato, se
   non segnala problemi." In `/per-professionisti` il titolo resta e la riga
   sotto dice "I soldi non ti arrivano prima di cominciare e nemmeno appena
   finisci: li ricevi quando il cliente conferma che è terminato, o 7 giorni
   dopo che l'hai segnato come terminato."
5. **"Come vieni pagato"** (23, `PagamentiContent.tsx`). "Arriva subito sul
   tuo conto Stripe" sembrava smentire "ricevi i soldi solo quando conferma",
   e "non lo teniamo noi. Lo sblocchiamo" si contraddiceva. Ora: "Quello che
   il cliente paga online va sul conto Stripe a tuo nome, non lo teniamo noi,
   ma resta in attesa: non puoi ancora spostarlo sulla tua banca. Si sblocca
   quando il cliente conferma…".
6. **Confronto dei preventivi** (24, `COMPARE_PAYMENT_TITLE` in
   `PaymentChoice.tsx`): i modi si chiamano come nella scheda, "Con la carta,
   sul sito" e "Acconto con la carta, il resto direttamente a lui" (prima
   "Online con carta" e "Acconto online, saldo diretto al professionista").
7. **Home** (25, `QualitySection.tsx`): "Contatti privati. Il professionista
   vede telefono e indirizzo solo se accetti il suo preventivo." (prima
   "Telefono e indirizzo solo se accetti un preventivo", senza dire di chi).

**Controllato in Admin il 17/12** (Luca ha fatto l'accesso, la pagina è stata
solo letta): una sola regola di commissione, "Trattenuta unica (default)",
7,00% IVA esclusa, globale, attiva dal 09/12/2026. La regola serve solo ad
abbassare: all'addebito si tiene sempre al massimo il 7% + IVA
(`onlineApplicationFeeHoldEurCents`), una regola più bassa restituisce la
differenza allo sblocco, una più alta non incassa di più. Su Stripe non c'è
nessuna impostazione da cambiare.

**Motivo**. Solo scritte: nessun cambiamento ad addebiti, tempi e trattenute.
Ogni frase dice quello che il codice fa già, con le stesse parole per cliente
e professionista.

**Verifica**. `packages/shared/src/onlinePaymentHow.test.ts` (frase nuova del
prezzo finale nei due casi, detrazione per Infissi),
`e2e/tests/pagamento-come-funziona.spec.ts` ("i" e non scudo, nomi nel
confronto, "Come vieni pagato"), `e2e/tests/scritte-pagamenti-chiare.spec.ts`
(Oggi, pagina per i professionisti, home), `e2e/tests/prima-di-accettare.spec.ts`
(la frase sta nel riquadro, ora fino a otto righe piccole), da telefono e da
computer.

**Prova alla cieca** (regola di Luca del 17/12). Due lettori senza contesto
(una cliente di 60 anni poco pratica, un idraulico di 35), nove schermate,
solo le foto; domande su significato, cose cliccabili, soldi e tempi; risposte
confrontate con il codice. Capito giusto da tutti e due: 16,00 € adesso e il
resto a lavoro finito; sopra il minimo avviso e 48 ore, chi tace paga, chi non
è d'accordo segnala e l'addebito si ferma; 8,54 € su 100 € online e nulla sul
diretto; i soldi stanno sul conto Stripe del professionista e non si possono
spostare; i contatti privati sono quelli del cliente; nessun "protetto",
"garanzia" o scudo. Capito male al primo giro e corretto qui: in Oggi "a
lavoro terminato, quando il cliente conferma o dopo 7 giorni" si leggeva
ancora "appena finisco" e i 7 giorni non avevano un inizio (ora la frase
intera del resto del sito); in "Accetta" "se è fino a 80,00 €" era preso per
il resto e sembrava contraddire "da 64,00 €" (ora "se non supera", e le 48
ore partono "da quel momento"). Secondo giro sulle tre schermate corrette.
Il resto è stato proposto a Luca come scelte numerate.
