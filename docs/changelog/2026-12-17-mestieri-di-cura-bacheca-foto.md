# Babysitter e Dogsitter: bacheca, foto, segnalazioni

**Richiesta** (Luca, 17/12/2026, thread "Adattare il sito a babysitter e
dogsitter", seconda di cinque PR; studio in
`analisi/mestieri-di-cura-babysitter-dogsitter.md` nella cartella del progetto):
proposte 3, 4, 5 e 7, con il "sì" di Luca delle 09:14.

**Decisione**:
- **Bacheca** (proposta 3): le richieste per la babysitter non vanno nella
  bacheca pubblica delle richieste (`boardTradeOf` in
  `apps/api/src/request-board/board-rules.ts`), restano solo a chi fa il
  mestiere. Nelle istruzioni dell'IA della bacheca "artigiano" diventa
  "professionista".
- **Foto nella richiesta** (proposta 4): per la babysitter niente foto, né nel
  modulo né modificando la richiesta, e l'API le rifiuta
  (`requestPhotosAllowed`, `NO_REQUEST_PHOTOS_ERROR` in
  `packages/shared/src/careJobs.ts`). Per il dogsitter "Foto del cane
  (facoltative)", senza l'obbligo della prima foto da vicino.
- **Segnalazioni** (proposta 5): per Babysitter e Dogsitter "Il lavoro non è
  andato bene" si manda anche senza foto (`jobIssuePhotoRequired`,
  controllo spostato dallo schema al server perché dipende dal mestiere);
  nella babysitter la foto è "senza bambini". Esempi del campo per mestiere.
  Il professionista ha il motivo nuovo "Il cliente non è rientrato all'orario
  concordato" (solo per la cura). Due frasi pronte per l'esito in Admin.
- **Foto con bambini** (proposta 7):
  - copertina: le istruzioni dell'IA ora nominano babysitter e dogsitter e
    fermano ogni minore, anche di spalle o in parte (vale per tutti i mestieri);
  - Lavori fatti (galleria del profilo) di Babysitter e Dogsitter: solo foto,
    niente video, guardate dall'IA con `CARE_PORTFOLIO_CHECK_INSTRUCTIONS`
    (niente bambini, documenti, targhe; gli adulti vanno bene). Il controllo
    vale anche quando il mestiere è appena scelto nel modulo (`?cura=1`);
  - recensioni di un lavoro di cura: sul profilo solo le foto già guardate
    dall'IA delle recensioni in home (`homePhotoUrls`), il controllo parte
    alla prima visita;
  - "Lavori fatti tramite il sito" (foto di fine lavoro del professionista):
    per i lavori di cura non vanno sul profilo e la casella "Mostra le foto
    del lavoro nel profilo" non compare. Conta il mestiere della richiesta:
    chi fa anche l'idraulico tiene i suoi.

**Verifica**:
- IA vera (Claude Haiku, 17/12) su 6 foto: bambino con adulta e bambino da
  solo fermati da copertina, Lavori fatti e recensioni; stanza dei giochi e
  parco senza persone passano; dogsitter adulta con cinque cani passa in
  copertina e nei Lavori fatti (al primo giro la fermava per il volto
  dell'adulta: tolta la regola, la decisione di Luca riguarda i bambini); i
  soli cani passano nelle recensioni.
- Prove: `careJobs.test.ts`, `board-rules.test.ts`, `cover-image-check.test.ts`,
  `job-issue-disputes.test.ts`, `bookings.service.test.ts` (idraulico senza
  foto fermato, babysitter no); e2e `e2e/tests/mestieri-di-cura.spec.ts`
  (modulo babysitter e dogsitter da telefono e computer, API che rifiuta le
  foto, modifica senza foto, video rifiutato, recensione e Lavori fatti,
  segnalazioni del cliente e della babysitter).
- Lettura a freddo delle scritte nuove: riscritte nota della babysitter, testo
  delle foto del cane, foto della segnalazione, messaggio dei video, frasi
  pronte dell'Admin.
