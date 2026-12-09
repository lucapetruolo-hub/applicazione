# Lavori di più giorni: giorni a scelta e più giorni in una volta (9/12/2026)

**Richiesta di Luca** (9/12): "tutte sì tranne C2-C3" sullo studio
`analisi/lavori-piu-giorni/` (proposte B1 e B3), poi "sì" a due migliorie del
gruppo A: etichetta "Interrotto" sulla scheda chiusa e promemoria al
professionista dopo 24 ore senza risposta alla richiesta di interrompere.

## Decisioni

- **B1 · Giorni a scelta.** Un lavoro resta UNA `Booking` (da `scheduledAt` a
  `scheduledEndAt`, stesso orario ogni giorno) con in più `skippedDays`: i giorni
  in mezzo in cui non si lavora (mai il primo né l'ultimo). Vuoto = giorni di
  fila, come prima. Stesso campo su `Quote` (`skippedDays`,
  `clientProposedSkippedDays` per le proposte di data).
  - Nel preventivo, con un lavoro che tocca il fine settimana: casella "Salta
    sabato e domenica" (accesa di serie) e i giorni di lavoro a pillole: un
    tocco toglie un giorno, che si aggiunge in fondo; "Rimetti i giorni tolti".
  - A parole: "dal 4 al 9 dicembre, sabato e domenica esclusi", "dal 10 al 16
    dicembre, tranne l'11, sabato e domenica esclusi", "dal 7 al 10 dicembre,
    tranne il 9" (`formatJobDays`).
  - Ovunque si contano i giorni (agenda, "giorno 2 di 4", promemoria, email,
    calendario con EXDATE, PDF del preventivo, liberare i giorni dopo) si
    saltano i giorni tolti.
  - Spostando il lavoro, se si saltavano solo sabati e domeniche si saltano i
    sabati e le domeniche della data nuova; altrimenti i giorni si spostano con
    lui (`movedSkippedDays`).
  - Al massimo 30 giorni di lavoro in un arco di 60.
- **B3 · "Servono altri giorni?"** In un giorno qualsiasi del lavoro (prima solo
  l'ultimo), da 1 a 5 giorni in una volta. I giorni nuovi saltano sabato e
  domenica se finora non si è lavorato nel fine settimana (`addWorkDays`). Il
  cliente vede "Il professionista chiede 2 giorni in più" e "Accetta i giorni
  in più". Oltre 30 giorni: "manda un nuovo preventivo dalla richiesta".
- **"Interrotto".** Il cliente vede "Interrotto" al posto di "Terminato" sulla
  pillola e nell'elenco; il riquadro per confermare dice "Lavoro interrotto" con
  "Conferma". Poi (Luca, "solo la 2 sì") anche il professionista legge
  "Interrotto" in Richieste (pillola, elenco, ricerca) e in Agenda (riquadro,
  elenco, ricerca), con `ProfessionalBooking.interruptedAt`.
- Proposte non scelte da Luca: togliere da soli i giorni di agenda chiusa dal
  preventivo, "Giorno libero" in agenda dentro il lavoro.
- **Promemoria dopo 24 ore.** Se il professionista non risponde alla richiesta
  di interrompere, un promemoria (stesso tipo `JOB_INTERRUPT_REQUESTED` con
  `reminder: true`, campanella ed email, mai WhatsApp), uno solo
  (`Booking.interruptReminderAt`), mai di notte (21-8).

## Non fatto

- Giorni di chiusura dell'agenda tolti da soli dal preventivo (NO di Luca): il
  professionista li toglie a mano con le pillole.
- I lavori di più giorni non occupano ancora l'agenda: arriva con B4-bis.

## Verifica

- `packages/shared`: prove su `pickWorkDates`, `cleanSkippedDays`,
  `movedSkippedDays`, `addWorkDays`, `formatJobDays`.
- API: `extra-days.test.ts` (2 giorni con fine settimana saltato, limiti),
  promemoria 24 ore in `date-change-reminders.service.test.ts`; tutte le prove
  dell'API passano.
- e2e: `lavori-giorni-a-scelta.spec.ts` (preventivo di 4 giorni da giovedì,
  venerdì tolto), `lavoro-terminato-piu-giorni.spec.ts` (2 giorni in più
  accettati dal cliente), `lavoro-interrotto.spec.ts` ("Interrotto" sulla scheda
  chiusa). Foto in `anteprime/lavori-piu-giorni/`.
