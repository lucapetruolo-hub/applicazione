# Lavori di più giorni: promemoria ogni sera e "Un giorno non ci sei?" (9/12/2026)

**Richiesta di Luca** (9/12): "tutte sì tranne C2-C3" sullo studio
`analisi/lavori-piu-giorni/`, proposta B2.

## Decisioni

- **Promemoria la sera prima di ogni giorno, dal secondo in poi**
  (`JobDayRemindersService.remindNextDay`, alle 18 italiane, recupero fino alle
  20): al cliente, nel sito e per email, mai su WhatsApp (CLAUDE.md §5 punto
  13). "Domani alle 08:00 torna Mario, giorno 3 di 4". Uno solo per giorno
  (`Booking.nextDayReminderFor`); niente per un giorno saltato, per il primo
  giorno (c'è già il promemoria di sempre) né per i lavori ricorrenti. Tipo
  nuovo `JOB_NEXT_DAY_REMINDER`.
- **"Un giorno non ci sei?"** nel riquadro "Lavoro in corso" del cliente: sceglie
  uno dei prossimi giorni (di serie domani), scrive una riga facoltativa e
  "Avvisa il professionista". Non cambia nulla da solo
  (`Booking.skipDayRequestedFor`, `skipDayRequestNote`, tipo
  `JOB_DAY_SKIP_REQUESTED`). Una richiesta alla volta, non con un cambio di date
  o una richiesta di interrompere in sospeso.
- **Il professionista** in Agenda legge "Il cliente non c'è giovedì 10
  dicembre", la riga del cliente e dove finirebbe il lavoro. "Va bene, sposto il
  giorno": quel giorno si salta e se ne aggiunge uno in fondo, stesso orario
  (sabato e domenica si saltano se finora non si è lavorato nel fine settimana,
  stessa regola di "Servono altri giorni?"); il cliente riceve le date nuove con
  il calendario (`JOB_DAY_SKIP_ANSWERED`), il professionista solo l'email col
  calendario (`JOB_DATES_UPDATED` con `skipDay`). "Mi serve quel giorno": resta
  tutto com'è e il cliente lo sa, con l'invito a scrivere in chat.
- Il giorno già passato o il lavoro chiuso: la richiesta si toglie senza
  cambiare nulla.

## Verifica

- API: `giorno-saltato.test.ts` (richiesta, limiti, "va bene", "mi serve",
  promemoria una volta sola, niente per un giorno saltato né di pomeriggio).
- e2e: `lavori-giorno-saltato.spec.ts` (cliente sceglie domani, professionista
  sposta il giorno, date nuove e avviso al cliente), telefono e computer. Foto in
  `anteprime/lavori-piu-giorni/giorno-saltato-*.png`.
- Nota: il 9/12 `main` non compilava per `onlinePayment` in `bookings.service.ts`
  (correzione nella PR 584 di un altro thread): le prove dell'API che passano da
  lì aspettano quella PR.

## Due migliorie (10/12, "Effettua le due migliorie" di Luca)

- **"Domani non ci sono" nell'email della sera**: link sotto "Apri la richiesta"
  (`secondaryLink`) che apre il lavoro con `?nonCiSono=<booking>&giorno=AAAA-MM-GG`;
  `BookingSection` apre "Un giorno non ci sei?" con quel giorno già scelto (solo
  se è ancora uno dei prossimi e non c'è già una richiesta) e toglie i due
  parametri dall'indirizzo, così ricaricando non si riapre. Nella campanella il
  promemoria e la risposta aprono proprio quel lavoro; "Il cliente non c'è"
  apre l'appuntamento in Agenda.
- **Promemoria al professionista**: nello stesso giro delle 18-20, se il cliente
  ha chiesto di saltare domani e il professionista non ha risposto, un avviso
  (`JOB_DAY_SKIP_REQUESTED` con `reminder`, sito ed email "Il cliente aspetta una
  risposta"). Uno solo (`Booking.skipDayReminderAt`), e non se la richiesta è
  arrivata da meno di 3 ore (`skipDayRequestedAt`). Una richiesta per un giorno
  già passato senza risposta si chiude da sola, così il cliente non resta con
  "aspettiamo il professionista".
- Migrazione rinominata in `20261209210000_giorno_saltato_cliente` (non ancora
  unita): `main` aveva già una `20261209200000_…`.
- Verifica: 3 prove API in più in `giorno-saltato.test.ts`; e2e "Domani non ci
  sono dall'email" (foto `giorno-saltato-da-email.png`).
- **Pillola in Agenda e in Oggi** (10/12, "Effettua miglioria e unisci" di
  Luca): finché il cliente aspetta la risposta su "Un giorno non ci sei?",
  l'appuntamento ha la stessa pillola ambra dello spostamento ("Un giorno · il
  cliente non c'è" nella griglia, "Un giorno il cliente non c'è" in Oggi). Prova
  e2e in Oggi (foto `giorno-saltato-oggi.png`).
- **"Ti stanno aspettando" e richiesta di interrompere** (10/12, "Effettua le
  due migliorie" di Luca): in Oggi una riga "Un giorno" o "Interrompere" con
  "Rispondi" (apre l'appuntamento in Agenda), così non compare più "Tutto
  fatto" mentre il cliente aspetta. La stessa pillola ambra anche quando il
  cliente chiede di interrompere ("Il cliente chiede di interrompere" in Oggi,
  "Interrompere · lo chiede il cliente" in Agenda). Prove e2e in
  `lavori-giorno-saltato.spec.ts` e `lavoro-interrotto.spec.ts`.
