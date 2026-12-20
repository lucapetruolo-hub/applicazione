# Email dei pagamenti online più chiare e pulsante "Prova gratis"

**Richiesta** (Luca, 20/12/2026 16:25, thread "Imparare da TaskRabbit, Thumbtack
e simili"). La prova alla cieca delle email del 17/12
(docs/changelog/2026-12-17-prova-alla-cieca.md) aveva lasciato sei frasi dei
pagamenti capite male e un pulsante, proposti come scelte 38-44. Luca: "38si
39si 40 si 41si 42si 43si 44si". Le pagine (27-37) sono in
docs/changelog/2026-12-20-scritte-pagamenti-quarto-giro.md.

**Decisione** (`apps/api/src/email/templates/notification-emails.ts`):
1. **"Acconto pagato" e "Saldo pagato" al professionista** (38): "Lo ricevi in
   banca quando il cliente conferma che il lavoro è terminato, o 7 giorni dopo
   che l'hai segnato come terminato, se non segnala problemi." Senza la seconda
   metà restava la domanda "e se non conferma mai?".
2. **"Paga il saldo" e "Saldo pagato" al cliente** (39): la regola intera, con
   la stessa frase delle pagine (`ONLINE_RELEASE_RULE`).
3. **"Paga il saldo" dice perché il saldo non parte da solo** (40): "Il prezzo
   finale supera il preventivo che hai accettato: per questo non lo addebitiamo
   noi sulla tua carta. Il pulsante qui sotto apre il lavoro: se sei d'accordo
   paghi il saldo, se non lo sei scegli "Segnala un problema"." Il motivo
   arriva dal server (`BookingsService.completeWithFinalAmount`): `aboveQuote`
   sopra il massimo, `newItems` con voci che nel preventivo non c'erano;
   `autoChargeFailed` (c'era già) quando la carta rifiuta l'addebito. Senza un
   motivo noto l'email resta com'era. Il pulsante ora apre quel lavoro e non
   l'elenco delle richieste.
4. **"Lavoro annullato" al cliente** (41): "L'acconto di €36 che avevi pagato
   online ti torna per intero sulla carta. Non devi fare nulla: ti scriviamo
   quando il rimborso parte, poi lo rivedi sulla carta in pochi giorni." Solo
   se c'era davvero qualcosa di pagato online: `JobPaymentsService.refundOnCancel`
   ora restituisce quanto torna, e le tre strade dell'annullamento del
   professionista lo passano all'email (`onlineRefundEurCents`).
5. **"Saldo pagato" al cliente** (42): "Se qualcosa non va, prima di confermare
   apri il lavoro e scegli "Segnala un problema"."
6. **"Pagamento sbloccato" al professionista** (43): il conto riga per riga,
   "Pagato online dal cliente", "Nostra trattenuta", eventuali "Restituito per
   un lavoro precedente", "Commissione di Stripe per una contestazione", "Già
   preso da Stripe per rimborsi o contestazioni", e "Bonifico". I dati arrivano
   da `OnlineMoneyService` (`collectedEurCents`, `feeEurCents`). Se le righe non
   tornano al centesimo l'email mostra solo il bonifico, come prima. Testo: "La
   nostra trattenuta è già tolta dal bonifico: non devi pagare altro. La trovi,
   già pagata, nella fattura del mese."
7. **"Prova gratis" al posto di "Iscriviti gratis"** (44): in testata, in home
   nella fascia per i professionisti, in /per-professionisti, in "Come vieni
   pagato" e nel piè di pagina. I primi mesi sono gratis ma serve la carta e poi
   l'abbonamento si paga: "gratis" da solo era letto "gratis per sempre". Sul
   telefono stretto resta "Iscriviti".

**Motivo**. Sono email che arrivano quando si muovono soldi: chi le legge deve
capire quanto, quando e cosa fare senza aprire il sito. Nessuna regola cambia.

**Verifica**.
- API: `email-pagamenti-chiare.test.ts` (sette prove, una per scelta),
  `saldo-perche-non-parte.test.ts` (il motivo e la cifra del rimborso arrivano
  dal server), il conto controllato in `destination-charges.test.ts` (pagato
  meno trattenuta meno debito = bonifico). 499 prove di email, notifiche,
  lavori e pagamenti passate.
- Browser: `prova-gratis.spec.ts`, da telefono e da computer, da visitatore.
- Anteprima delle email (`pnpm --filter @professionisti/api email:preview`)
  aggiornata con i dati nuovi.
- **Prova alla cieca** (20/12, due lettori senza contesto, sei foto delle
  email: una pensionata di 61 anni poco pratica e un elettricista di 54).
  Capito giusto da tutti e due: perché il saldo lo paga il cliente e cosa fare
  se il prezzo non va; i soldi non sono ancora del professionista dopo
  l'addebito del saldo; l'acconto torna per intero se annulla il
  professionista; il conto del bonifico (180 − 15,37 = 164,63, "la cosa più
  chiara di tutte"); i 7 giorni se il cliente non conferma; nessuna idea di
  garanzia sul lavoro. Corretto dopo la prova: dove si segnala un problema
  (non c'era scritto), "non devi fare nulla" e i tempi del rimborso, "è già
  tolta… non devi pagarla" che sembrava contraddirsi. Gli altri dubbi sono
  proposti a Luca come scelte nuove.

**Non verificato**: le email non sono state mandate davvero (Resend manda solo
all'indirizzo di Luca); le notifiche dentro il sito e i messaggi WhatsApp degli
stessi eventi non sono cambiati.
