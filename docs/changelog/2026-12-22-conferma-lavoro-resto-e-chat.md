# Finestra di conferma del lavoro: "Scrivi al professionista", un solo nome per "C'è un problema", quanto resta da pagare (22/12/2026)

**Richiesta** (Luca, 22/12/2026, thread "Semplificare le spiegazioni in stile Apple"): "Effettua le 3 migliorie come meglio ritieni da massimo esperto del settore per ognuno", sulle tre proposte dopo la PR #743 (docs/changelog/2026-12-22-conferma-lavoro-come-vinted.md).

## Decisioni

1. **"Scrivi al professionista" nella finestra prima dell'orario.** Quando il professionista segna il lavoro come terminato prima dell'orario, la scheda non offre ancora "C'è un problema": al suo posto, nella finestra, il secondo pulsante apre la chat (`onOpenChat`, solo se il lavoro viene da una richiesta con chat). La "i" dice "premi “Scrivi al professionista” qui sotto". Come Vinted e Airbnb: chi ha un dubbio ha subito la strada per chiederlo.
2. **Un solo nome: "C'è un problema".** Prima la scheda dopo l'orario, "Tocca a te", le email e le notifiche dicevano "C'è stato un problema", mentre durante il lavoro e nella finestra c'era "C'è un problema". Ora `CLIENT_TO_DO_WORDS.problem` è "C'è un problema" ovunque (anche nelle email del promemoria e nella notifica del sito): vale sia durante sia dopo il lavoro, ed è più corto.
3. **Quanto resta da pagare.** Accanto a "Con la carta finora hai pagato…" la finestra dice il resto e come si paga, seguendo quello che fa davvero la conferma (`confirmJobMoneyLine` in `packages/shared/src/onlinePayments.ts`, `JobPaymentsService.confirmDirect`):
   - saldo in attesa delle 48 ore: "Con la carta finora hai pagato 30 € su 100 €. Il resto, 70 €, parte dalla stessa carta: subito se confermi, se no giovedì 24 dicembre, se non segnali un problema." (la conferma lo addebita subito, "Non ora" non lo ferma);
   - saldo da pagare: "… su 100 €. Restano 70 €: li paghi tu con “Paga il saldo”, più in basso nella scheda, prima o dopo aver confermato.";
   - acconto con la carta e resto diretto: "Con la carta hai pagato 30 € di acconto, su 100 €. Il resto, 70 €, lo paghi direttamente al professionista.";
   - prezzo finale non ancora scritto: "Il resto, se c'è, lo vedi quando il professionista scrive il prezzo finale.";
   - tutto pagato: "Con la carta hai pagato X €: è tutto il prezzo finale."

   Quando resta da pagare con la carta, la riga sempre visibile dice "il professionista riceve **tutto quello che paghi** con la carta" invece di "quello che hai pagato" (`confirmJobCardRestDue`): i lettori non capivano se riceveva solo l'acconto. Anche il resto pagato dopo la conferma gli arriva (`onlineCanRelease`).

## Prova alla cieca (tre giri, sei lettori nuovi)

- Giro 1 (cliente, dogsitter; 7 foto + 2 email): "Scrivi al professionista", "C'è un problema" ovunque e le email capiti giusti. Errori: con il saldo in attesa non si diceva che "Non ora" non ferma l'addebito del giorno dopo; "Paga il saldo" non si trovava e non si sapeva se pagarlo prima o dopo. Corretti.
- Giro 2 (cliente, babysitter; 4 foto): giorno dell'addebito e "Paga il saldo" capiti giusti. Errori: "riceve quello che hai pagato" letto come solo l'acconto; il totale si doveva calcolare. Corretti con "tutto quello che paghi" e "30 € su 100 €".
- Giro 3 (pensionato, dogsitter; 2 foto): totale, già pagato, resto, chi lo paga, quando parte e cosa lo ferma capiti giusti da entrambi. Restano dubbi fuori da questa modifica: confrontando i due casi non si capisce perché uno parte da solo e l'altro no (un cliente vero ne vede uno solo), la trattenuta del professionista (non la paga il cliente), cosa succede se il cliente non paga mai il saldo.

## Verifica

- Prova automatica nuova `confirmJobMoneyLine` (cinque casi, pagamento diretto e niente pagato), che fallisce senza la funzione.
- e2e `sposta-e-terminato-in-anticipo.spec.ts`: "Scrivi al professionista" apre la chat e chiude la finestra; la scheda dice "C'è un problema" e mai "C'è stato un problema"; nuovo test "la finestra di conferma dice quanto resta da pagare" (saldo da pagare con "Paga il saldo" presente sulla scheda, poi saldo in attesa delle 48 ore). 14/14 da telefono e computer; aggiornati gli altri e2e e i test delle email con il nome nuovo.
- Prova alla cieca: vedi la PR e `analisi/prove-alla-cieca.md`.
