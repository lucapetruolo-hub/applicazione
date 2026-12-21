# "Chiudi senza inviare", "né la data di adesso né la nuova", preventivo per confronto, motivo "con le sue parole"

**Richiesta** (Luca, 21/12/2026, thread "Fare il giro delle novità prima di
Natale"): "Tutte e 4 le migliorie" della quinta prova alla cieca (PR #736,
docs/changelog/2026-12-20-meno-di-48-ore-e-recensione.md).

**Decisioni**:
1. Nel modulo del professionista per proporre un'altra data il secondo
   pulsante si chiama "Chiudi senza inviare" (era "Annulla", letto come
   "annulla il lavoro").
2. "Se non ti va bene nessuna delle due date" diventa "Se non ti va bene né la
   data di adesso né la nuova" (cliente, professionista, email:
   `rescheduleFreeCancelText`).
3. Nell'importo finale (scheda del cliente e del professionista) il prezzo del
   preventivo non sta più tra le voci sopra il totale: sotto, piccolo e grigio,
   "Per confronto, il preventivo era 1.350–1.850 €.".
4. Il motivo di un lavoro interrotto: "Il motivo, con le sue parole: "…"" al
   posto di "Motivo: "…"" (`interruptedJobText`): lo scrive il professionista e
   il cliente si leggeva in terza persona.

**Motivo**: nella quinta prova alla cieca i lettori temevano che "Annulla"
annullasse il lavoro, non sapevano quali fossero "le due date", sommavano il
prezzo del preventivo alle voci e si leggevano in terza persona nel motivo.

**Verifica**: `cancellationNotice.test.ts`, `interruptedJob.test.ts`, e2e
`lavoro-interrotto` e `sposta-e-terminato-in-anticipo`; foto in
`collaudo/2026-12-17-giro-novita/migliorie-21-12/`; prova alla cieca nella PR.
