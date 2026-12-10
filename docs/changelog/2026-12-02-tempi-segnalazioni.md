# Tempi delle segnalazioni "il lavoro non è andato bene"

**Richiesta** di Luca: valutare da esperto quanto aspettare prima di mostrare
"Abbiamo risolto" / "Non abbiamo risolto" e tutti i tempi di un lavoro non
andato bene. Analisi in `analisi/tempi-lavori-non-andati-bene-versione-profonda.md`
(cartella del progetto). Luca ha detto sì a 1, 3, 4, 5, 6 e 7 delle migliorie;
la scadenza della chat dopo la risposta del professionista (punto 2) aspetta
la sua scelta sui giorni.

**Decisione.**
- Le 48 ore prima di "Non abbiamo risolto" restano (o prima, se il
  professionista risponde). "Abbiamo risolto" resta subito visibile.
- **Promemoria al professionista** 24 e 4 ore prima delle scadenze che gli
  fanno perdere la segnalazione: risposta in chat (solo pagamento online), sua
  versione (72 ore), informazioni chieste (72 ore). Notifica
  `JOB_ISSUE_DEADLINE_REMINDER` sul sito e per email, argomento "Problemi e
  contestazioni" (sempre acceso), mai WhatsApp. `JobIssue.proReminderKey`
  ("CHAT-24", "EVIDENCE-4", "INFO<data>-24"...) fa partire ognuno una volta
  sola anche con due copie dell'API; se mancano già meno di 4 ore parte solo
  quello delle 4. Gira con le altre scadenze, ogni ora (`runDeadlines`).
- **Decisione dell'Admin entro 2 giorni lavorativi** dalle prove complete
  (`jobIssueDecisionDueAt`, `addItalianWorkingDays`): niente sabato, domenica
  e feste nazionali, Pasquetta compresa; se le prove arrivano in un giorno non
  lavorativo si conta dalle 9 del primo giorno lavorativo.
- **Scadenze mai di notte** (`jobIssueDeadlineOutOfNight`): una scadenza che
  cade tra le 21 e le 8, ora italiana, si sposta alle 9 del mattino. Vale per
  le 48 ore della chat (anche per il passaggio automatico al team), le 72 ore
  della versione e delle informazioni, e la decisione.
- **Il cliente sa cosa aspettarsi**: mentre il professionista ha tempo per
  rispondere, la scheda dice anche "Se risponde ma non vi accordate, potrai
  chiederci subito di decidere".
- **L'Admin può chiedere informazioni anche al cliente** (scelta "Al
  professionista / Al cliente" nel modulo): 72 ore per rispondere dalla scheda
  del lavoro (`PATCH /bookings/:id/issue/client-info`), con notifica, email e
  riquadro "Tocca a te". Se il cliente non risponde non c'è decisione
  automatica contro di lui: passate le 72 ore si decide con quello che c'è
  (fase `AWAITING_CLIENT_INFO`, poi `TO_DECIDE`). Colonne nuove
  `clientInfoRequestText`, `clientInfoRequestedAt`, `clientInfoResponse`,
  `clientInfoRespondedAt` (migrazione additiva `20261202170000_job_issue_tempi`).
  Una risposta nuova del cliente chiede una proposta nuova all'IA dell'Admin
  (`jobIssueAdviceId`). Con la risposta il cliente può aggiungere fino a 5
  foto o video (ok di Luca, `clientInfoPhotoUrls`, solo file caricati da lui
  con `OwnMediaUrlsPipe`), che l'Admin vede sotto la versione del cliente e
  l'IA conta nella proposta.
- Termini punto 6 aggiornati (2 giorni lavorativi, scadenze di notte,
  domande al cliente), versione `2026-12-02` in `termsChanges.ts` senza avviso
  (prima del lancio). Domanda A47 all'avvocato sui 7 giorni rispetto
  all'art. 2226 c.c.
- Commento vecchio corretto: il ricorso è entro 30 giorni, non 14.
- **Foto della segnalazione anche in chat** (Luca: "quando un cliente segnala
  un problema e carica una foto, questa non compare nella chat del
  professionista, come mai?"): il messaggio automatico della segnalazione
  in chat aveva solo il testo, le foto erano solo nella scheda del lavoro.
  Ora le passa a `timelineService.log` come già la segnalazione del
  professionista (§197). Le segnalazioni già fatte restano senza.
- **Pagine informative allineate** (Luca: "c'è segnato tutto bene nei
  termini o nelle varie pagine informative?"): in /problemi-e-rimborsi la
  decisione entro 2 giorni lavorativi e le 72 ore per le informazioni chieste
  al cliente; nelle domande frequenti del professionista ("E se il cliente
  contesta?") tolto "avete 48 ore per accordarvi", che non era vero (48 ore
  sono per la sua risposta), con il promemoria, le 72 ore per la versione e
  i 2 giorni lavorativi.
- Non fatte per scelta di Luca ("per ora nessuna delle due"): scadenza della
  chat dopo la risposta del professionista e pulsante "Mi serve più tempo".

**Verifica.** Test nuovi in `job-issue-disputes.test.ts` (notte e cambio
d'ora, chat che scade al mattino, giorni lavorativi con Immacolata e
Pasquetta, domande al cliente senza decisione automatica, promemoria 24/4 ore
una volta sola) e `job-issue-reminders.test.ts` (notifica col promemoria,
seconda copia dell'API, pagamento diretto, domanda al cliente e risposta solo
dal suo cliente).
