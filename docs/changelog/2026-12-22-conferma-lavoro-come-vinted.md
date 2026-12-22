# "Il lavoro è finito e va bene?" come Vinted (22/12/2026)

**Richiesta.** Luca (20/12): "il sito non può più rimborsare" non spinge il
cliente a non confermare? Guardare come fanno gli altri siti, anche Vinted.
Risposta: Vinted scrive che il pagamento va al venditore e che l'azione non si
annulla, ma mette accanto "Ho un problema"; Airtasker dice lo stesso. Luca 22/12
"1-4 si".

**Decisione.**
1. Con la carta: "Confermando, il professionista riceve quello che hai pagato con
   la carta. Dopo, il sito non può più rimborsarti." (prima cosa succede, poi il
   limite). Vero nel codice: la conferma sblocca i soldi al professionista
   (`ONLINE_RELEASE_RULE`).
2. Tre pulsanti: "Sì, è tutto a posto", "C'è un problema" (solo dove la scheda lo
   offre, `onReportProblem`: dopo l'orario; apre la stessa segnalazione) e "Non
   ora" al posto di "Annulla" (sembrava annullare il lavoro).
3. Nella "i": cosa fa "Non ora", la data precisa entro cui segnalare ("entro
   martedì 29 dicembre", nuovo campo `issueDeadline` dell'API, stesso termine di
   "Il lavoro non è andato bene" con qualunque pagamento) e che dopo il lavoro
   conta come terminato. Prima dell'orario: scrivi in chat, "C'è un problema"
   arriva dopo l'orario.
4. Pagamento diretto: stessa finestra, senza la frase del rimborso.

**Prova alla cieca.** Giro 1 (cliente 66; dogsitter 52): soldi e pulsanti capiti;
errore: la "i" prima dell'orario diceva "qui sotto" senza pulsante → due testi.
Giro 2 (cliente 58; babysitter 61): capito, ma tutti e due chiedevano una data e
non un calcolo → data scritta. Giro 3 (cliente 49; dogsitter 44): date, "Non
ora", soldi con la carta capiti giusti. Restano proposte: nel caso "finito prima
del giorno" con la carta nessuna uscita in vista oltre "Non ora"; "finora hai
pagato" fa chiedere quanto manca; "C'è un problema" nella finestra e "C'è stato
un problema" sulla scheda.

**Verifica.** `e2e/tests/sposta-e-terminato-in-anticipo.spec.ts` (diretto prima
dell'orario senza "C'è un problema" e con la data nella "i"; carta con la frase
nuova; nuova prova dopo l'orario: "C'è un problema" nella finestra apre la
segnalazione, data nella "i"); test delle prenotazioni dell'API 203/203; lint e
typecheck.
