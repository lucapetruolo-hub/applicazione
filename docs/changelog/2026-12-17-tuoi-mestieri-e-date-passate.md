# "I tuoi mestieri" nella pagina di un mestiere e richieste con il giorno passato (17/12/2026)

**Richiesta** (Luca, 17/12/2026): "sì" alle due migliorie rimaste dopo il
giro delle pagine (`2026-12-16-migliorie-giro-pagine.md`) e alla correzione
del caso sicuro delle scadenze, in attesa di decidere i tempi veri dopo il
confronto con i concorrenti.

**Decisione**:

1. **"I tuoi mestieri" anche in `/lavora-con-noi/<mestiere>`**: per un
   professionista collegato, i suoi mestieri portano alle richieste della
   provincia del suo indirizzo (`BoardMyTrades` con `current`).
2. **Richiesta con il giorno scelto già passato**: prima restava aperta 60
   giorni dall'invio ("Puoi rispondere fino al 13 febbraio" per un lavoro del
   15/12). Ora si chiude al più tardi 7 giorni dopo il giorno scelto
   (`requestOpenUntil`, `PAST_DATE_GRACE_DAYS` in
   `packages/shared/src/requestOpenUntil.ts`). 7 giorni è la più prudente
   delle proposte: i tempi definitivi (urgenti, normali) li decide Luca dopo il
   confronto con i concorrenti. Il valore si calcola alla lettura e nel
   controllo ogni 5 minuti (`runExpiryCheck`), non si salva: vale anche per le
   richieste già inviate e segue la data se il cliente la sposta. Le richieste
   senza giorno scelto non cambiano.

**Verifica**: `requestOpenUntil.test.ts` (3 prove), prova dell'API
`past-preferred-date.test.ts` (fallisce senza la correzione, passa con),
`guided-requests` e `professionals` 214/214, prova nel browser
`migliorie-giro-pagine.spec.ts` con la pagina di un mestiere.
