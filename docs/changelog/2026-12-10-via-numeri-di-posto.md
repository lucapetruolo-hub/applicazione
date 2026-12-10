# Via i numeri di posto dei "primi 100" (passo 1: il codice non li usa più)

**Richiesta** (Luca, 10/12/2026, thread "Studiare le sentenze utili per il
sito"): "Effettua la miglioria numero 2" dopo la #599, cioè togliere dall'API
e dal database i vecchi numeri di posto ("fondatore n. X"), che non si
mostrano più da nessuna parte.

**Decisione**:
- Tolta l'assegnazione del posto (`claimFounderSpot`) alla creazione del
  profilo, alla conferma di un profilo creato da un operatore e quando un
  admin toglie il segno "Account di prova"; tolta la costante `FOUNDER_SPOTS`.
- `GET /subscriptions/founders` (pubblico) ora risponde solo
  `{ offerMonths }` (tipo `LaunchOffer`, `launchOffer()` nel servizio e nel
  client). Il percorso resta lo stesso perché sito (Vercel) e API (Render) si
  aggiornano in momenti diversi: il sito leggeva già solo `offerMonths`.
- Statistiche Admin "fine prova → livello scelto": contano tutti, non più
  solo chi non aveva un posto (con i mesi gratis a tutti dal 29/10 quel filtro
  toglieva proprio i primi iscritti).
- Il campo `Subscription.founderNumber` resta nello schema, segnato come non
  più usato.

**Passo 2** (PR a parte, unita dopo che l'API del passo 1 era in produzione):
migrazione `20261210190000_via_numero_di_posto` che toglie la colonna
`founderNumber` con il suo indice, e il campo dallo schema
(`packages/database/CLAUDE.md`: un `DROP` va almeno un deploy dopo il codice
che non usa più la colonna, così il rollback resta possibile). Provata su un
database locale: migrazione applicata e nessuna differenza con lo schema.

**Verifica**: vitest abbonamenti, admin, account di prova e professionisti
(398 prove); typecheck di API e sito; lint del sito.
