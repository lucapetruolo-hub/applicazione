# "Mancano meno di 48 ore" spiegato, recensione dopo un lavoro interrotto, avviso al professionista

**Richiesta** (Luca, 20/12/2026, thread "Fare il giro delle novità prima di
Natale"): "1si 2si 3no 4si" sulle migliorie della quarta prova alla cieca (PR
#726, docs/changelog/2026-12-20-lavoro-interrotto-pagamento.md).

**Decisioni**:
1. "Con questa data mancano meno di N ore all'appuntamento" dice cosa cambia se
   poi si annulla, con le parole della finestra "Annulla il lavoro" e delle
   email legali (`rescheduleCancellationLine`): col diretto "non paghi niente,
   ma il professionista vede che hai annullato all'ultimo"; con l'acconto
   rimborsabile "i X € che hai pagato online ti tornano sulla carta, ma…".
   Lato professionista lo stesso, detto per lui. Con l'acconto trattenuto
   resta l'avviso in ocra di prima.
2. Lavoro interrotto: sotto la richiesta di recensione (scheda e "Tocca a te")
   "Se il lavoro riprenderà, puoi lasciarla anche più avanti."
   (`INTERRUPTED_REVIEW_LATER`). La recensione non ha scadenza (`clientCanReview`).
3. NO (Luca): niente suggerimento su come pagare col diretto.
4. Il professionista che propone un'altra data per un lavoro fissato legge, in
   un riquadro in vista sopra "Invia nuova proposta", "Prima di inviare: se al
   cliente non va bene nessuna delle due date, finché non risponde può
   annullare…" (prima era una riga grigia piccola sopra la nota).

**Motivo**: nella quarta prova alla cieca i lettori chiedevano "meno di 48 ore,
e quindi?", non sapevano cosa scrivere in una recensione di un lavoro che
riprenderà, e il professionista non si accorgeva che il cliente può annullare
gratis finché non risponde.

**Verifica**: `cancellationTerms.test.ts`, `clientToDo.test.ts`, e2e
`sposta-e-terminato-in-anticipo`; foto in
`collaudo/2026-12-17-giro-novita/migliorie-20-12-b/`; prova alla cieca nella PR.
