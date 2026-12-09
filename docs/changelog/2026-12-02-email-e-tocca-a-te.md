# Email di promemoria e "Tocca a te" dallo stesso calcolo

**Richiesta** (Luca, 02/12/2026, thread "Creare una pagina Oggi per il
cliente", punto 4 della versione profonda di "Tocca a te"): "Email e riquadro
decisi dallo stesso calcolo. Oggi le email di promemoria («Conferma il
lavoro», «Lascia una recensione») seguono regole loro, il riquadro «Tocca a
te» ne segue altre. Può capitare che arrivi un'email per una cosa già fatta, o
che email e sito usino parole diverse." Risposta di Luca: "si".

**Decisione**:

- **Un solo calcolo**: `clientBookingToDos` in
  `packages/shared/src/clientToDo.ts` dà tutte le voci che un lavoro chiede
  adesso al cliente, dalla più urgente. Il riquadro ne mostra la prima (come
  prima, nessun cambio visibile), i promemoria guardano se c'è la loro.
- **Quali promemoria** (`clientReminderKind`): "Conferma il lavoro"
  (`JOB_CONFIRM_REMINDER` → voce "Lavoro da confermare"), "Lascia una
  recensione" (`REVIEW_REMINDER` → "Recensione"), il secondo avviso di
  "Il lavoro è già finito?" (`JOB_EARLY_DONE_ASKED` con `reminder` → "Lavoro
  finito prima"), il promemoria della nuova data proposta dal professionista
  (`QUOTE_DATE_CHANGED` con `booked` e `reminder`, e
  `BOOKING_DATE_CHANGE_UNANSWERED` al cliente quando la data l'ha proposta il
  professionista → "Nuova data proposta"). Gli avvisi di un fatto nuovo (il
  professionista ha finito, ha proposto una data) partono come sempre.
- **Dove si controlla**: in `NotificationsService.notify` (se il riquadro non
  chiede più la cosa non nasce né la notifica né l'email) e di nuovo in
  `sendHeldEmails`, perché la recensione aspetta il riassunto della sera e le
  email della notte partono alle 7: nel frattempo il cliente può aver già
  fatto. I dati sono gli stessi della pagina: `BookingsService.listForClient`
  con il solo lavoro (e le altre visite della sua serie, che decidono se si
  può ancora recensire), registrato all'avvio con `useClientToDos` perché
  BookingsModule dipende già da NotificationsModule. Se il controllo non
  riesce il promemoria parte: perderne uno con una scadenza costa più di un
  doppione.
- **Stesse parole e stesso pulsante**: `CLIENT_TO_DO_WORDS` ("Com'è andata?",
  "Tutto bene", "C'è stato un problema", "Lascia una recensione", "Lavoro
  terminato", "Rispondi") e `clientToDoPath` (indirizzo che apre la scheda con
  la finestra giusta) stanno in shared e li usano riquadro, email e
  campanella. "Conferma il lavoro" ora ha titolo "Com'è andata?", pulsante
  "Tutto bene" e link "C'è stato un problema" (che apre la segnalazione),
  sempre con la scadenza; la recensione apre direttamente la finestra della
  recensione; la nuova data ha il titolo "Nuova data proposta" e il pulsante
  "Rispondi"; la campanella porta allo stesso punto.

**Motivo**: un'email per una cosa già fatta fa perdere fiducia nelle email
successive (le più importanti hanno una scadenza), e due parole diverse per la
stessa azione costringono il cliente a capire che sono la stessa cosa.

**Verifica**: `packages/shared/src/clientReminders.test.ts` (voci, legame
promemoria-voce, indirizzi), `apps/api/src/notifications/client-reminder-gate.test.ts`
(promemoria fermato, promemoria dietro una voce più urgente, controllo in
errore, email rimandata fermata o partita con il pulsante giusto); tutte le
prove dell'API verdi.

**Aggiunta del 09/12/2026** (sì di Luca, thread "Creare una pagina Oggi per il
cliente"): l'email "Com'è andata?" che parte quando il professionista segna il
lavoro come terminato (`JOB_COMPLETED`) dice, solo per i lavori pagati online,
la stessa data della riga di "Tocca a te": "puoi chiedere un rimborso fino a
martedì 15 dicembre: tocca «C'è stato un problema» nella richiesta". La data
(`refundDeadline` nel payload) viene da `jobIssueRefundDeadline`, calcolata
dopo la chiusura; col pagamento diretto resta la riga di prima ("entro 7
giorni"), perché il sito non rimborsa. Prova in `email-templates.test.ts`.

**Migliorie del 09/12/2026** (sì di Luca alle proposte del thread):

- **Email del saldo**: "Paga il saldo" (`JOB_BALANCE_DUE` senza addebito
  automatico) e "Il saldo non risulta pagato" (`JOB_BALANCE_UNPAID`) partono
  subito come prima; se invece aspettano la mattina o la sera
  (`sendHeldEmails`) partono solo se "Tocca a te" ha ancora la voce "Saldo da
  pagare" (`clientHeldEmailKind`). Al momento dell'invio immediato la cosa è
  appena successa, quindi non serve il controllo. Non esiste un'email
  "Acconto da pagare" al cliente: l'acconto si paga mentre accetta.
- **Scadenza nel riquadro**: già fatta con la #565 ("Se non rispondi entro…").
- **Tocchi dalle email contati**: i pulsanti dei promemoria hanno
  `da=email&voce=<tipo>`; Le mie richieste conta `EMAIL` o `EMAIL_PROBLEMA`
  (`clientToDoEmailTap`, stessa tabella `client_todo_use_days` dei contatori
  anonimi, solo tipo di voce e giorno) e toglie i due parametri dall'indirizzo.
  In Admin, Andamento, colonna "Dall'email" (per "Com'è andata?" Tutto bene e
  Problema separati).
