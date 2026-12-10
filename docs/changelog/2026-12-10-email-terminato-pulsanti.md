# Email "Il lavoro è terminato" con i pulsanti di "Com'è andata?" (10/12/2026)

**Richiesta (Luca, 10/12/2026):** "Effettua le due migliorie" proposte dopo la #583:
1. i pulsanti "Tutto bene" e "C'è stato un problema" anche nell'email "Il lavoro è terminato" (JOB_COMPLETED);
2. l'email dell'acconto non pagato sotto lo stesso calcolo di "Tocca a te".

**Decisione e cosa è cambiato:**
- Quando il professionista segna il lavoro terminato, l'API calcola le voci di "Tocca a te" del lavoro
  (`clientToDosOfBooking`, lo stesso calcolo della pagina). Se c'è "Com'è andata?" (`CONFIRM_DONE`),
  l'email ha come pulsante principale **Tutto bene** e sotto **C'è stato un problema** (quest'ultimo solo
  se la segnalazione è ancora possibile), con gli stessi link di "Tocca a te" e del promemoria
  (`toDoLink`, `da=email&voce=CONFIRM_DONE`: i tocchi si contano nella colonna "Dall'email" di Andamento).
- Se la voce non c'è (per esempio il cliente aveva già confermato) o il calcolo non riesce, l'email resta
  quella di prima con "Lascia una recensione". Il lavoro interrotto non cambia.
- Punto 2: controllando il codice, un'email "acconto da pagare" al cliente **non esiste**. L'acconto si paga
  quando si accetta il preventivo (il lavoro nasce col pagamento); le email sull'acconto che partono
  da sole riguardano un acconto **già pagato** ("puoi annullare e riaverlo fino a…"). Non c'era niente da
  allineare: la proposta della #583 partiva da un'idea sbagliata.

**Aggiunta (sì di Luca, 10/12 pomeriggio):** anche la notifica della campanella "Il lavoro è terminato",
quando ha `confirmAsked`, apre direttamente "Com'è andata?" (`clientToDoPath` con `complete`), come il
promemoria JOB_CONFIRM_REMINDER. Senza `confirmAsked` resta il link di prima.

**Verifica:** `email-templates.test.ts` (pulsanti, senza "problema", senza la voce) e
`lavoro-piu-giorni.test.ts` (payload `confirmAsked`/`problemAllowed` solo con la voce, niente se il calcolo fallisce).
