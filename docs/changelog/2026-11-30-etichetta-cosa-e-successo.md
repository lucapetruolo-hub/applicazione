# L'etichetta della scheda dice cosa è successo

**Richiesta** (Luca, 30/11/2026, thread "Togliere Nuovo dai lavori già
fissati", dopo `2026-11-30-nuovo-sui-lavori-fissati.md`): sì alle migliorie
1 e 2, la 3 da valutare.

**Decisione** (scheda in "Richieste e lavori" del professionista,
`apps/web/src/lib/requestNewsLabel.ts`):

1. **Cosa è successo al posto di "Novità"**: "Nuovo messaggio" / "Nuovi
   messaggi", "Preventivo accettato", "Data proposta", "Data confermata",
   "Acconto pagato", "Fattura richiesta", "Problema segnalato" e gli altri
   tipi di notifica del professionista. Se sono arrivate cose diverse:
   "N novità". Un tipo senza parola sua resta "Novità". Una scheda segnata a
   mano dal menu dice "Da leggere" (stessa parola del menu). Sulle richieste
   ancora da preventivare resta "Nuovo".
2. **A scheda aperta, solo un messaggio = niente etichetta**: il numero è
   già sul pulsante "Messaggi". Sparisce anche dopo aver aperto la
   conversazione, insieme a quel numero.
3. **Da computer l'etichetta va sotto l'importo** (prima stava tra data e
   importo): data e importo si leggono insieme, come da telefono.

I tipi arrivano dallo stesso controllo delle notifiche non lette che già
contava gli aggiornamenti (`unreadGuidedRequestTypes` accanto a
`unreadGuidedRequestCounts`): nessuna chiamata nuova all'API.

**Verifica**: `e2e/tests/novita-lavori-fissati.spec.ts` (telefono e computer):
"Preventivo accettato" con la notifica vera dell'API, "Nuovo messaggio" che
sparisce aprendo la scheda, "Nuovo" sulla richiesta da preventivare. Foto
nella cartella del progetto `anteprime/etichetta-cosa-e-successo/`.
