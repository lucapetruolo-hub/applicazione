# Finestra di conferma del lavoro: "Scrivi al professionista", un solo nome per "C'è un problema", quanto resta da pagare (22/12/2026)

**Richiesta** (Luca, 22/12/2026, thread "Semplificare le spiegazioni in stile Apple"): "Effettua le 3 migliorie come meglio ritieni da massimo esperto del settore per ognuno", sulle tre proposte dopo la PR #743 (docs/changelog/2026-12-22-conferma-lavoro-come-vinted.md).

## Decisioni

1. **"Scrivi al professionista" nella finestra prima dell'orario.** Quando il professionista segna il lavoro come terminato prima dell'orario, la scheda non offre ancora "C'è un problema": al suo posto, nella finestra, il secondo pulsante apre la chat (`onOpenChat`, solo se il lavoro viene da una richiesta con chat). La "i" dice "premi “Scrivi al professionista” qui sotto". Come Vinted e Airbnb: chi ha un dubbio ha subito la strada per chiederlo.
2. **Un solo nome: "C'è un problema".** Prima la scheda dopo l'orario, "Tocca a te", le email e le notifiche dicevano "C'è stato un problema", mentre durante il lavoro e nella finestra c'era "C'è un problema". Ora `CLIENT_TO_DO_WORDS.problem` è "C'è un problema" ovunque (anche nelle email del promemoria e nella notifica del sito): vale sia durante sia dopo il lavoro, ed è più corto.
3. **Quanto resta da pagare.** Accanto a "Con la carta finora hai pagato…" la finestra dice il resto e come si paga, seguendo quello che fa davvero la conferma (`confirmJobMoneyLine` in `packages/shared/src/onlinePayments.ts`, `JobPaymentsService.confirmDirect`):
   - saldo in attesa delle 48 ore: "Confermando paghi anche il resto, X €, con la stessa carta." (la conferma lo addebita subito);
   - saldo da pagare: "Restano X €: li paghi con “Paga il saldo” sulla scheda del lavoro.";
   - acconto con la carta e resto diretto: "Il resto, X €, lo paghi direttamente al professionista.";
   - prezzo finale non ancora scritto: "Il resto, se c'è, lo vedi quando il professionista scrive il prezzo finale.";
   - tutto pagato: "Con la carta hai pagato X €: è tutto il prezzo finale."

## Verifica

- Prova automatica nuova `confirmJobMoneyLine` (cinque casi, pagamento diretto e niente pagato), che fallisce senza la funzione.
- e2e `sposta-e-terminato-in-anticipo.spec.ts`: "Scrivi al professionista" apre la chat e chiude la finestra; la scheda dice "C'è un problema" e mai "C'è stato un problema"; nuovo test "la finestra di conferma dice quanto resta da pagare" (saldo da pagare con "Paga il saldo" presente sulla scheda, poi saldo in attesa delle 48 ore). 14/14 da telefono e computer; aggiornati gli altri e2e e i test delle email con il nome nuovo.
- Prova alla cieca: vedi la PR e `analisi/prove-alla-cieca.md`.
