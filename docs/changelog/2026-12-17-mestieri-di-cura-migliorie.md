# Babysitter e Dogsitter: le migliorie scelte dopo le PR 2, 3 e 4

**Richiesta** (Luca, 17/12/2026, thread "Adattare il sito a babysitter e
dogsitter"): "sì" alle migliorie proposte prima di unire le PR #701, #702 e
#703 (16:32, 16:33 e dopo), e "si" alla soluzione per il Portfolio.

**Decisione**:
- **Copertina rifiutata** a chi fa Babysitter o Dogsitter: il messaggio dice
  che non devono vedersi bambini, documenti o targhe e suggerisce giochi, un
  parco, un animale o le copertine pronte (`coverRejectedMessage(verdict, care)`
  in `apps/api/src/professionals/cover-image-check.ts`).
- **Admin, fatto grave oltre 24 ore**: in "Da fare" una segnalazione di fatto
  grave ha la scadenza a 24 ore dall'invio ("fatto grave: da decidere entro 24
  ore"); passate le 24 ore diventa rossa, "Fatto grave: oltre 24 ore"
  (`seriousIncidentDue` in `packages/shared/src/seriousIncident.ts`,
  `apps/api/src/admin/admin-queue.service.ts`).
- **Pulsante in vista per il professionista**: nei lavori di Babysitter e
  Dogsitter "Segnala un fatto grave" è in cima al lavoro aperto, non solo nel
  menu (come per il cliente). Per gli altri mestieri resta nel menu.
- **"24:00" al posto di "23:59"** in pillole, suggerimento e orari mostrati al
  cliente (`careTimeLabel`); nel database resta 23:59. Fasce oltre mezzanotte:
  no, per ora (Luca 17/12).
- **Portfolio di Babysitter e Dogsitter**: sul profilo pubblico (e
  nell'anteprima del professionista) si vedono solo le foto già guardate
  dall'IA (`portfolioCheckedUrls`, `publicPortfolio` in
  `apps/api/src/professionals/care-portfolio-check.service.ts`). Una foto
  caricata da chi fa già questi mestieri è guardata al caricamento e si vede
  subito. Le foto di prima (chi aggiunge Babysitter o Dogsitter) si guardano in
  sottofondo al salvataggio del profilo o alla prima visita: quelle con bambini,
  documenti, targhe o contatti e i video si tolgono dal profilo e da Cloudinary
  e il professionista riceve l'avviso `PORTFOLIO_PHOTOS_REMOVED` (argomento
  "Account e sicurezza", email con misura, motivazione, decisione automatica e
  come chiedere che la riveda una persona, DSA art. 17). Una foto che non si
  riesce a guardare resta nascosta e si riprova.
- **"In controllo"** (Luca "si" alle 17:07): nel Portfolio del proprio profilo
  le foto che i clienti non vedono ancora hanno la scritta "In controllo", con
  una riga sotto; la pagina richiede il profilo ogni 5 secondi per mezzo minuto
  e toglie dal modulo una foto tolta, così non torna con il salvataggio
  (`portfolioPendingUrls`).
- **Titolo in Admin**: "Fatto grave: …" invece di "Segnalazione: Fatto grave:
  …" (due volte i due punti, Luca "si" alle 17:07).
- **Prova alla cieca** (Luca 17/12: "fai sempre delle prove alla cieca"): due
  lettori senza contesto, una babysitter con poca pratica e una mamma alla prima
  volta, solo con le foto. Corretti: "Orario chiesto: … 19:00–23:59" ("sembra un
  errore") ora "19:00–24:00" ovunque si mostra una fascia (`timeSlotLabel`:
  richiesta del cliente, Oggi e Richieste del professionista, scelta della
  fascia, email); l'email delle foto tolte ha il link "Chiedi che le ricontrolli
  una persona" e parole più semplici. Esito in `analisi/prove-alla-cieca.md`
  della cartella del progetto.
- **Prova instabile "Cerca il tuo lavoro"**: axe misurava il contrasto durante
  la dissolvenza di 0,18 s delle pillole (`.cat-tiles-ready`). La prova ora
  aspetta la fine delle animazioni; il controllo axe resta uguale. Senza la
  correzione 1 giro su 10 falliva per `color-contrast`, con la correzione 10
  su 10 verdi.

**Dati**: nessun dato personale nuovo. `portfolioCheckedUrls` tiene solo gli
indirizzi delle foto già nel Portfolio. Il controllo IA del Portfolio di cura
(già attivo dalla #701 al caricamento) mancava nella Privacy e nel registro dei
trattamenti: aggiunto in tutti e due (§9-ter), con la copia del 17/12 riscritta
da `archivia-testi-legali.mjs`.

**Verifica**: prove unitarie (`care-portfolio-check.service.test.ts`,
`cover-image-check.test.ts`, `seriousIncident.test.ts`, `careJobs.test.ts`),
e2e `portfolio-cura.spec.ts`, `fatto-grave.spec.ts` (pulsante del
professionista da telefono e computer, Admin oltre 24 ore), `orari-cura.spec.ts`
("24:00"), `richiesta-preventivo.spec.ts`.
