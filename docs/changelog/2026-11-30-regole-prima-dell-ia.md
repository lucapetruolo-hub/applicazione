# Regole prima dell'IA nei casi chiari dell'Admin

**Richiesta** (Luca, 30/11/2026, thread "Ridurre i costi IA dell'Admin",
migliorie 3 e 4 dello studio `analisi/admin-costi-ia-versione-profonda.md`
della cartella del progetto): nei casi più chiari la proposta la scrivono
regole fisse, senza chiamare l'IA. Subito per contestazioni in banca e
recensioni fermate (3); per saldi non pagati, rimborsi e "non si è
presentato" solo se sul banco di prova le regole non sbagliano più dell'IA (4).

**Decisione**:
- Regole in `apps/api/src/admin/case-rules.ts`. Ogni regola risponde con
  una proposta oppure `null` ("non so"): allora la scrive l'IA come prima.
  - Recensione fermata (`heldReviewRule`): stesso telefono, indirizzo o
    email tra cliente e professionista → non pubblicare (legge:
    recensione falsa); lavoro inserito a orario passato, testo sotto i 30
    caratteri e nessuna foto → non pubblicare; solo "cliente nuovo",
    testo di almeno 40 caratteri e almeno una foto → pubblica.
  - Contestazione in banca (`bankDisputeRule`): lavoro annullato, già
    rimborsato per intero o problema accolto sul sito → non mandare le
    prove; lavoro finito dal professionista e confermato dal cliente (o
    chiuso senza segnalazioni) senza problemi aperti → mandare le prove,
    con l'elenco di cosa mandare.
  - Rimborso chiesto (`refundRule`, prova del punto 4): lo chiede il
    professionista stesso e non supera il pagato non ancora rimborsato →
    approvato.
- Saldi non pagati e "non si è presentato" restano all'IA: la decisione
  dipende dalla chat (pagato in contanti, appuntamento spostato
  d'accordo), che una regola non sa leggere. Sul banco una regola
  "nessuna fine lavoro → rimborso" sbaglia il caso 2 (appuntamento
  spostato), che l'IA prende 3 volte su 3.
- La proposta delle regole è uguale a quella dell'IA: stessa scheda con
  Approva e Modifica, titolo "Le regole del sito propongono"
  (`CaseAdvice.source = "RULES"`, `admin_case_advice.model = "regole"`).
  Decide sempre l'admin (decisione del 13/11).
- Pulsante "Chiedi all'IA" sulle proposte delle regole (richiesta di Luca
  del 30/11/2026 prima di unire): l'IA legge il caso e la sua proposta
  prende il posto di quella delle regole, con la riga "Le regole del sito
  proponevano: …" (o "Anche le regole del sito proponevano questo.") per il
  confronto (`admin_case_advice.ruleDecision`, `POST
  /admin/case-advice/:kind/:caseId/ask?ia=1`). Se l'IA è spenta, a tetto
  pieno o non risponde resta la proposta delle regole e si legge il perché.
- Le regole lavorano anche senza chiave e a tetto della spesa pieno: il
  giro delle proposte tratta allora solo i casi con una regola.
- Le proposte delle regole non entrano nel banco di prova dell'IA (Il sito
  impara): un errore delle regole si corregge nel codice, non nelle
  istruzioni dell'IA. Istruzioni dell'IA invariate (impronta del banco
  uguale).

**Motivo**: nei casi chiari la stessa risposta ogni volta, nessun testo del
caso esce dal sito, nessun costo e nessuna attesa se l'IA non risponde.

**Verifica**: `case-rules.test.ts` con i casi del banco (recensioni 17-20,
soldi 1, 2, 6 e 7: la decisione finale di Luca o "non so"),
`case-advice.test.ts` (a tetto pieno propongono solo le regole, la regola
vince anche con l'IA accesa); test dell'API, typecheck di API e sito, lint e
controllo del banco verdi.
