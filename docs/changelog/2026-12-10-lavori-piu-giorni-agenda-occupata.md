# Lavori su più giorni: agenda occupata e avviso di sovrapposizione (B4 e B4-bis)

**Richiesta** (Luca, 9/12/2026): "tutte sì tranne C2-C3" sullo studio
`analisi/lavori-piu-giorni/3-proposte.md`, quindi anche B4 (avviso quando si
propone un lavoro negli orari di uno su più giorni) e B4-bis (agenda occupata
di serie). **B4-bis cambia la decisione del 22/10/2026 (§310)**, secondo cui
"un lavoro su più giorni non occupa nulla": chi lavora da solo riceveva
prenotazioni negli orari di un lavoro già fissato, perché i clienti non vedono
nessun avviso.

**Decisione**:
- **Interruttore in Agenda → Orari**: "I lavori di più giorni occupano i miei
  orari", acceso di serie (`ProfessionalProfile.multiDayJobsBlockAgenda`,
  `PUT /agenda/multi-day-blocks`, `MultiDayBlocksCard`). Acceso, un lavoro su
  più giorni occupa l'orario di ognuno dei suoi giorni (non le notti, non i
  giorni saltati): `loadCommitments` in `apps/api/src/agenda/commitments.ts` lo
  divide in un impegno per giorno (`jobDayIntervals` in `packages/shared`), così
  orari liberi per i clienti, ricerca "libero oggi", controllo quando il
  cliente accetta e bordo rosso in Agenda lo contano senza altre modifiche.
  Spento, tutto come prima (per chi lavora in squadra). La lettura in più
  sull'interruttore parte solo se c'è un lavoro su più giorni.
- Un lavoro **nuovo** su più giorni non viene bloccato quando il cliente
  accetta (lo propone il professionista, che vede l'avviso sotto).
- **Avviso nel preventivo e in "Proponi un'altra data"** (`bookingsOverlapping`
  e `BusyTimeNotice` in `requestHelpers.tsx`): un orario che cade in un giorno
  di un lavoro su più giorni dice, color ottone, "In quegli orari sei da Giulia
  Bianchi (giorno 2 di 4). Scegli un altro orario o mandalo lo stesso." Non
  blocca l'invio. Prima un lavoro su più giorni contava come un unico blocco dal
  primo all'ultimo giorno, anche di notte, e l'avviso non diceva quale giorno.
  Per un preventivo nuovo su più giorni si guarda ognuno dei suoi giorni.

**Verifica**:
- API: `apps/api/src/agenda/commitments.test.ts` (acceso: occupa 08-17 di ogni
  giorno, non la sera, non il giorno saltato, non l'online; spento: niente).
  Suite completa 2.024 prove.
- Shared: `jobDayIntervals` in `agendaTools.test.ts`.
- e2e: `e2e/tests/lavori-agenda-occupata.spec.ts` (telefono e computer): il
  secondo giorno non è prenotabile, l'avviso "giorno 2 di 4" nel preventivo,
  niente avviso di pomeriggio, interruttore spento → il giorno torna libero.
  Foto in `anteprime/lavori-piu-giorni/agenda-occupata-*.png`.
