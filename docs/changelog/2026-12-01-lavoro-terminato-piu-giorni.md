# "Lavoro terminato" nei lavori di più giorni

**Richiesta** (Luca, 01/12/2026): "se si è impostato un lavoro che dura più
giorni e si clicca lavoro terminato su uno di quei giorni, come pensi che
bisogna gestire questa casistica?". Dopo l'analisi Luca ha detto sì alla
proposta e a tre migliorie: riga "Giorno 2 di 4", "Finito per oggi" con un
avviso al cliente, "Serve un giorno in più".

**Com'era** (un lavoro su più giorni è una sola prenotazione, dal primo giorno
all'ultimo, §310):
- "Lavoro terminato" premuto in un giorno a metà chiudeva tutto il lavoro senza
  chiedere niente: importo, recensione, saldo online, lavoro contato nel piano.
  Se il professionista intendeva "ho finito per oggi", chiudeva per sbaglio un
  lavoro a metà.
- I giorni dopo restavano in Agenda come "Terminato" e occupati (nessun cliente
  nuovo poteva prenderli) e il cliente non sapeva che non servivano più.
- Il cliente vedeva "Lavoro terminato" già dal primo giorno, e con il pagamento
  diretto premerlo vale come "ho pagato".

**Decisione**:
- **Domanda nei giorni prima dell'ultimo** (`CompleteJobModal`, uguale da Agenda e
  da Richieste e lavori): "Hai finito tutto il lavoro?", con il giorno
  ("Dal 4 al 7 dicembre: oggi è il giorno 2 di 4").
  - "Sì, è tutto finito": si apre la solita finestra con la cifra, con la riga
    "Il lavoro finisce oggi: i giorni 6 e 7 dicembre si liberano in agenda".
    Sul server la fine del lavoro passa a oggi, con lo stesso orario
    (`laterJobDays`, `jobEndOn`): i giorni dopo si liberano, e fatture e conteggi
    usano la data vera. Il cliente riceve "Il lavoro è finito prima del
    previsto: i giorni 6 e 7 dicembre non servono più" (avviso, email e chat).
    Non serve la conferma del cliente: il lavoro è iniziato, il cliente è lì, e
    restano le 48 ore sul saldo e "Segnala un problema".
  - "No, solo per oggi": il lavoro resta com'è e il cliente riceve "ha finito
    per oggi: torna domani alle 08:00" ("si continua" se online). Un avviso solo
    al giorno (`Booking.dayDoneAt`, `POST /bookings/:id/day-done`, avviso
    `JOB_DAY_DONE` in "Promemoria"). La finestra mostra "A domani".
- **L'ultimo giorno** resta tutto come prima, senza domanda.
- **Cliente**: "Lavoro terminato" solo dall'ultimo giorno, o prima se il
  professionista ha già chiuso il lavoro. Nei giorni a metà la scheda dice
  "Lavoro in corso · giorno 2 di 4 — Potrai confermare che è finito l'ultimo
  giorno", con "C'è un problema". Lo stesso controllo sta sul server.
- **"Oggi: giorno 2 di 4"** nella scheda dell'appuntamento in Agenda, sotto le date.
- **"Serve un giorno in più?"** nella scheda in Agenda, l'ultimo giorno del
  lavoro (non per i lavori ricorrenti): dopo una conferma ("Chiediamo al
  cliente di aggiungere lunedì 8 dicembre, con lo stesso orario") parte una
  proposta sulla **stessa strada di "Proponi un'altra data"** (stesso inizio,
  fine un giorno dopo; `POST /quotes/bookings/:bookingId/extra-day`). Il
  cliente vede "Il professionista chiede un giorno in più" con "Accetta il
  giorno in più" o "Rifiuta" (niente "Proponi un'altra data": il lavoro è già
  iniziato, e niente annullo gratis). Accettando, la fine si allunga di un
  giorno e promemoria e risposte restano com'erano. Se il cliente non risponde,
  la proposta scade quando comincia il giorno in più. In Agenda il giorno
  aggiunto compare "Giorno in più, in attesa del cliente" solo nel giorno nuovo.
  Chiudendo il lavoro, una proposta ancora in sospeso si toglie.

**Quattro migliorie** (Luca, stesso giorno: "Effettua le 4 migliorie proposte"):
- **"Sto arrivando" in ogni giorno del lavoro**: prima il server lo accettava
  solo il primo giorno e una volta per tutto il lavoro. Ora vale in ogni giorno
  del lavoro, un avviso al giorno (`onTheWaySentToday`); "Avvisato alle" si
  vede solo se l'avviso è di oggi, in Agenda e in Oggi.
- **Finestra della cifra**: in cima il giorno di oggi (o l'ultimo, se si chiude
  dopo), non più il primo giorno del lavoro.
- **Cliente, ultimo giorno**: "Lavoro in corso · giorno 4 di 4" sopra "Lavoro
  terminato", come nei giorni prima.
- **Riepilogo della sera prima**: accanto a un lavoro su più giorni "giorno 3
  di 4" (email; anche per i lavori esterni su più giorni).

**Altre tre migliorie** (Luca: "Effettua le 3 migliorie"):
- **WhatsApp solo il primo giorno**: "Sto arrivando" su WhatsApp parte solo il
  primo giorno del lavoro; dal secondo resta su sito ed email (ogni messaggio
  WhatsApp si paga, CLAUDE.md §5 punto 13).
- **Un solo avviso con due tocchi veloci**: il server prende il posto solo se
  `onTheWayAt` è ancora quello letto (`updateMany`), altrimenti risponde con
  l'ora già salvata senza avvisare di nuovo.
- **Campanella**: sotto "Domani hai 2 lavori in agenda." l'elenco dei lavori
  ("08:00–17:00 · Sara Bianchi, Roma · giorno 3 di 4"), al massimo 4 righe con
  "e altri N lavori" (`tomorrowSummaryLines`). Nei popup resta la riga corta.

**Verifica**:
- `packages/shared/src/jobDays.test.ts`: giorno del lavoro, giorni liberati
  ("i giorni dal 6 all'8 dicembre"), fine accorciata e allungata, giorno in
  più distinto da uno spostamento.
- `apps/api/src/bookings/lavoro-piu-giorni.test.ts`: chiusura a metà (fine a
  oggi, avviso con i giorni, chat), ultimo giorno invariato, proposta in
  sospeso tolta, cliente che non conferma prima dell'ultimo giorno, "solo per
  oggi" una volta al giorno.
- `e2e/tests/lavoro-terminato-piu-giorni.spec.ts` da telefono e computer:
  scheda "giorno 2 di 4", domanda, "A domani", cliente "lavoro in corso",
  chiusura con i giorni liberati; ultimo giorno "Serve un giorno in più" fino
  all'accettazione del cliente.
- Migliorie: test di "Sto arrivando" il secondo giorno (una volta al giorno, non
  dopo la fine), del riepilogo con "giorno 3 di 4" e di `onTheWaySentToday`;
  e2e con "Sto arrivando" il giorno 2, data di oggi nella finestra e cliente
  "giorno 4 di 4".
- Altre tre: test WhatsApp (primo giorno sì, secondo no), doppio tocco con un
  solo avviso, e2e della campanella con l'elenco.
- Foto in `anteprime/lavoro-terminato-piu-giorni/` (cartella del progetto).
