# Account di prova: un lavoro di più giorni già in corso

**Richiesta** (Luca, 11/12/2026, thread "Elencare tutto ciò che manca al
lancio"): "sì" alla miglioria "un account cliente e uno professionista già
pronti, con un lavoro di più giorni in corso, così il giro 2 parte subito"
(foglio di collaudo `collaudo/2026-11-19-giro-novita/`, giro 2 del
professionista).

**Decisione**: `apps/api/scripts/account-prova.mjs crea` aggiunge una
settima cliente, Marta Russo (Roma, `marta.russo@prova.example.com`), e una
settima storia: imbiancatura dell'appartamento di 4 giorni con Luigi Ricci
(Ricci Decorazioni S.r.l.), iniziata il giorno prima di `crea`, dalle 8 alle
16, pagamento diretto. Il primo giorno è già chiuso con "No, solo per oggi"
(`dayDoneAt`) e una riga nel diario (`BookingDayLog`), così il giorno di
`crea` è il "giorno 2 di 4" e dal telefono si provano subito "Lavoro
terminato" a metà, "Servono altri giorni?", "Un giorno non ci sei?",
"Aggiungi al lavoro" e "Interrompi il lavoro".

`lavoro()` accetta `giorniLavoro` (fine l'ultimo giorno alle 16, anche su
`estimatedEndDate` e nelle condizioni accettate) e lo stato `in-corso`. Gli
altri lavori restano identici. `togli` non cambia: il diario si cancella con
il lavoro.

**Motivo**: senza questa storia il giro 2 deve prima creare richiesta,
preventivo e accettazione, e il "giorno 2 di 4" si vede solo il giorno dopo.
Le date sono relative al momento di `crea`: conviene lanciarlo la mattina del
giro.

**Verifica**: `crea` su Postgres locale con tutte le migrazioni: 7 clienti, 7
storie; per il lavoro di Marta `jobDayOf` dà giorno 2 di 4 e il diario del
giorno prima c'è. `togli` toglie tutto (15 account).
