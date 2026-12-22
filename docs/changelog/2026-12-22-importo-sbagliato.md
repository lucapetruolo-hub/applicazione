# 22/12/2026 — Caselle vuote senza "0" e importo sbagliato dopo la conferma

**Richiesta.** Luca, 22/12: "9-10 si", sulle migliorie proposte dopo la PR #750.

**Decisioni.**
9. Le caselle "Ti paga (€)" della chiusura del lavoro non hanno più il "0" grigio: sembrava un
   importo già scritto. Dalla prova alla cieca di questa modifica: finché una casella è vuota, il
   pulsante dice solo "Conferma" (non "Conferma 200,00 €"), il totale dice "200,00 € finora" in
   grigio e la dichiarazione dice "Scrivi tutti gli importi: confermando dichiari quanto ti paga il
   cliente per questo lavoro." Le caselle vuote bloccavano già la conferma; due lettori su due
   temevano di chiudere a una cifra a metà.
10. Nella scheda del professionista, sotto "Importo finale": "Hai sbagliato l'importo? Non si
    cambia più: scrivilo al cliente in Messaggi.", con il link che apre la chat (vero pulsante, si
    usa anche con la tastiera).

**Verifica.** e2e `lavoro-interrotto.spec.ts` (niente placeholder, riga e chat aperta con Invio) e
`oggi-ti-stanno-aspettando.spec.ts` (pulsante "Conferma" senza cifra, "finora", la riga). Foto in
`collaudo/2026-12-17-giro-novita/migliorie-22-12-c/`. Prova alla cieca con quattro lettori nuovi.
