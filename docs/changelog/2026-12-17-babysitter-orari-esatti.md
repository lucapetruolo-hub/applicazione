# Babysitter e Dogsitter: orari esatti, sera e domenica, niente serie per la Babysitter

**Richiesta** (Luca, 17/12/2026, thread "Adattare il sito a babysitter e
dogsitter", quarta di cinque PR; studio in
`analisi/mestieri-di-cura-babysitter-dogsitter.md` nella cartella del progetto):
proposte 8 e 9 ("sì" delle 09:14) e serie spenta per la Babysitter ("niente
serie e teniamo il 7%", 09:22).

**Decisione**:
- **Orario esatto** (proposta 8, va contro la finestra di un'ora solo per
  questi due mestieri): nel preventivo di Babysitter e Dogsitter, al posto di
  "Verso che ora passi?", il professionista sceglie "Dalle" e "Alle" ogni
  mezz'ora dentro la fascia (`careStartChoices`, `careEndChoices` in
  `packages/shared/src/careJobs.ts`); con "Altra data" l'ora di fine è
  obbligatoria. Il server rifiuta un preventivo di cura senza fine o con l'ora
  di arrivo (`careQuoteTimesProblem` in `apps/api/src/quotes/arrival-time.ts`),
  e l'ora di arrivo dopo l'accettazione. Il cliente vede "20:00–23:00"; un
  orario esatto dentro la fascia chiesta lo stesso giorno non è più mostrato
  come "Nuova data proposta" (`scheduleWithin`).
- **Sera e domenica** (proposta 9): gli orari di partenza di un nuovo profilo
  con Babysitter o Dogsitter sono tutti i giorni 8–13, 14–19 e 19–23:59
  (`starterWeekTemplateFor` in `packages/shared/src/agendaTools.ts`); la
  Babysitter resta a 1 cliente per fascia. In agenda 23:59 conta come
  mezzanotte ("19–24", ore libere tonde). Testi del profilo e dell'email di
  benvenuto aggiornati.
- **Niente serie per la Babysitter**: "Ogni quanto?" sparisce dal preventivo
  della Babysitter e il server lo rifiuta (`RECURRING_CATEGORY_SLUGS`); ogni
  volta una richiesta nuova con la trattenuta normale. Dogsitter, pulizie e
  giardiniere la tengono. Nessun pulsante nuovo; "Prenota di nuovo" dopo un
  lavoro terminato resta com'era per tutti.

**Fuori da questa PR**: le fasce che passano la mezzanotte (serate fino
all'una, notti). Oggi un orario che finisce il giorno dopo vale come lavoro di
due giorni con lo stesso orario: cambiarlo tocca agenda, posti liberi,
promemoria e pagamenti, va fatto a parte.

**Verifica**:
- prove interne: `careJobs.test.ts` (ore, settimana di cura valida, orario
  dentro la fascia), `recurringJobs.test.ts` (babysitter senza serie),
  `arrival-time.test.ts` (`careQuoteTimesProblem`);
- prove dal browser `e2e/tests/orari-cura.spec.ts` (4): preventivo della
  babysitter da telefono e computer (niente "Verso che ora passi?" né "Ogni
  quanto?", errore senza orario, 20:00–23:00 salvato senza ora di arrivo, il
  cliente vede l'orario senza "Nuova data proposta", axe) e agenda con
  "tutti i giorni, 8–13, 14–19 e 19–24" senza "h 59"; verdi anche le prove
  vecchie di agenda, fasce ampie, date del preventivo e lavori ricorrenti.
