# 22/12/2026 — Chiusura del lavoro più chiara (migliorie 5-8 della settima prova alla cieca)

**Richiesta.** Luca, 22/12: "5-8 si", sulle migliorie proposte dopo la PR #745.

**Decisioni.**
5. Nella finestra "Lavoro terminato" / "Interrompi il lavoro" il pulsante "Annulla" diventa
   "Torna indietro" (anche nella domanda "Hai finito tutto il lavoro?"): il lettore temeva di
   annullare il lavoro.
6. Se il cliente ha già pagato qualcosa online, sopra le voci: "Scrivi il prezzo intero di ogni
   voce: i X € che il cliente ha già pagato online si tolgono da soli." È vero nel codice:
   l'importo finale è il prezzo intero e il resto si calcola come importo meno pagato
   (`onlineBalanceDueEurCents` in `packages/shared/src/onlinePayments.ts`).
7. Accanto alla dichiarazione: "Dopo non puoi più cambiarlo: se il cliente non è d'accordo, può
   segnalare un problema." È vero nel codice: `completeWithFinalAmount` accetta solo un lavoro
   `CONFIRMED`, e il cliente ha "Segnala un problema".
8. Nella scheda del cliente il titolo diventa "Importo finale · lavoro interrotto prima della fine"
   per un lavoro interrotto: senza, sembrava un lavoro finito a metà prezzo.

**Verifica.** e2e `lavoro-interrotto.spec.ts`: "Torna indietro", la riga "Dopo non puoi più
cambiarlo", nessuna riga sull'acconto senza pagamento online, il titolo del cliente, e una prova
nuova con 30 € pagati online. Foto in `collaudo/2026-12-17-giro-novita/migliorie-22-12-b/`.
Prova alla cieca con due lettori nuovi (cliente e imbianchina): tutte e quattro capite giuste.
