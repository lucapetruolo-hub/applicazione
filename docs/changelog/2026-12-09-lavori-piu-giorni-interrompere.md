# Lavori su più giorni: interrompere a metà, calendario e conti (gruppo A + C1)

**Richiesta (Luca, 09/12/2026)**: dallo studio `analisi/lavori-piu-giorni/`
(proposte A1-C3) "tutte sì tranne C2-C3". Questa voce copre il gruppo A e C1;
il gruppo B arriva in voci sue.

## Decisioni

- **A2 "Interrompi il lavoro"** (professionista): in un lavoro su più giorni
  già cominciato, prima dell'ultimo giorno. Apre la finestra della cifra in
  modo interruzione: "Scrivi quanto vale il lavoro fatto finora" (anche 0) e
  il **motivo è obbligatorio**, anche dentro il preventivo. Chiude come una
  chiusura anticipata (fine a oggi, giorni dopo liberati), salva
  `interruptedAt` e il motivo in `completionChangeReason`. Niente rimborso
  automatico di tutto l'acconto: se il cliente ha pagato online più del lavoro
  fatto, la differenza torna da sola (`afterCompletion`); il saldo sulla carta
  aspetta sempre le 48 ore del cliente (`waitForClient`).
- **Dal secondo giorno "Annulla" non c'è più** (`CANCEL_STARTED_MULTI_DAY` sul
  server): annullare rimborsava tutto l'acconto anche con giorni di lavoro
  fatti. Il primo giorno resta "Annulla".
- **A3 il cliente chiede di interrompere**: link "Vuoi interrompere il
  lavoro?" sotto "Lavoro in corso", una riga facoltativa, una richiesta sola
  (`POST /bookings/:id/interrupt-request`, `interruptRequestedAt`/`Note`). Al
  professionista l'avviso `JOB_INTERRUPT_REQUESTED` (sito + email, mai
  WhatsApp) e un riquadro in Agenda e in Richieste con "Interrompi il lavoro".
  La richiesta non chiude nulla da sola.
- **A1 calendario**: chiuso prima dell'ultimo giorno, l'email `JOB_COMPLETED`
  porta il calendario aggiornato (stesso UID, fine nuova). Chi accetta una data
  nuova o il giorno in più riceve solo l'email `JOB_DATES_UPDATED` con il
  calendario (prima non riceveva nulla).
- **A4 account**: un lavoro su più giorni in corso blocca la chiusura
  dell'account, per il professionista e per il cliente (prima non si annullava,
  perché già cominciato, e restava appeso).
- **A5**: con un giorno in più (o un'altra data) in attesa, niente "Da
  chiudere" in Oggi né promemoria `JOB_TO_CLOSE`.
- **A6**: "Sposta il tempo" degli account di prova sposta anche `dayDoneAt`,
  `interruptRequestedAt`, `interruptedAt`.
- **C1**: in Entrate e uscite un lavoro fuori dal sito di più giorni conta nel
  mese dell'ultimo giorno (prima nel mese del primo).

## Verifica

- `apps/api/src/bookings/lavoro-interrotto.test.ts` (motivo obbligatorio,
  giorni liberati, 48 ore, niente Annulla dal giorno 2, richiesta del cliente
  una volta sola), `booked-date-change.test.ts` (email col calendario),
  `todayToDo.test.ts` (giorno in più in attesa).
- e2e `e2e/tests/lavoro-interrotto.spec.ts` da telefono e computer; foto in
  `anteprime/lavori-piu-giorni/`.
