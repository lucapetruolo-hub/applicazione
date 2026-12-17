# Sei errori trovati nel giro delle novità

**Richiesta** (Luca, 17/12/2026, thread "Fare il giro delle novità prima di
Natale"): correggere "da massimo esperto del settore" i sei errori trovati
provando il sito con account di prova (rapporto in
`collaudo/2026-12-17-giro-novita/rapporto.md` nella cartella del progetto).

## 1. Fascia libera, rifiutata all'invio
L'agenda mostrata al cliente conta solo i lavori fissati e i lavori esterni
(decisione di Luca: chiedere un preventivo non deve "sbarrare" l'orario). Il
controllo all'invio e in "Modifica" contava invece le richieste, perfino
chiuse, annullate o già finite: "Questa fascia ha già raggiunto il numero
massimo di richieste" all'ultimo passo.
**Decisione**: una regola sola, `takenInSlot` in
`apps/api/src/agenda/commitments.ts`, con lo stesso conto dell'agenda
(`loadCommitments` + `countBookingsInSlot`), usata nei due controlli dentro la
transazione.

## 2. Lavoro chiuso prima del giorno fissato: di notte
`earlyCompletionDates` faceva finire il lavoro "adesso" con la stessa durata:
un lavoro di 9 ore chiuso alle 10:13 diventava "01:13–10:13", sovrapposto agli
altri lavori del giorno in Agenda e nel Giro.
**Decisione**: il lavoro resta nelle sue ore di sempre, nel giorno in cui il
professionista ha detto che era finito (`earlyCompletionAskedAt`): già finito a
quell'ora → stesse ore; cominciato all'ora solita → dall'ora solita al momento
detto; detto prima dell'ora solita → il giorno prima, nelle ore solite. Per i
lavori su più giorni contano le ore di un giorno.

## 3. Lavoro interrotto mostrato come "terminato"
Al cliente: "Ha segnato il lavoro come terminato", finestra "Il lavoro è finito
e va bene?" e la data "In corso" fino all'ora di fine scritta.
**Decisione**: "Ha interrotto il lavoro prima della fine." ed etichetta
"Lavoro interrotto" in Tocca a te (`clientToDo.ts`); finestra "Il lavoro
interrotto va bene così?"; `bookingMoment` (shared): un lavoro chiuso dal
professionista è finito, anche prima dell'ora di fine.

## 4. "Servono altri giorni?" contava la domenica
`addWorkDays` saltava sabato e domenica solo insieme: chi aveva lavorato di
sabato si trovava il lavoro allungato alla domenica ("finirebbe domenica 20").
**Decisione**: sabato, domenica e feste nazionali (`isItalianHoliday`,
Pasquetta compresa, patroni esclusi perché locali) si saltano ognuno per conto
suo, se finora non si è lavorato in un giorno così. La finestra dice quali
giorni salta (`skippedDaysPhrase`: "saltando domenica 20", "venerdì 25
dicembre (festa)").

## 5. "Senza perdere l'acconto" anche senza acconto
Con il pagamento diretto l'acconto non c'è, ma email, riquadro del cliente e
pannello del professionista lo nominavano.
**Decisione**: una fonte, `rescheduleFreeCancelText` in
`packages/shared/src/cancellationNotice.ts`: l'acconto si nomina solo con un
pagamento online (`onlineDeposit` nelle email, `payment.method` sul sito).

## 6. L'IA di "Lavori cercati" aggiungeva cose non scritte
"senza ascensore" nel riassunto di un trasloco. Banco di 20 richieste vere per
tipo (corte e lunghe, una con nome, via e piano, una con il numero di telefono,
una con l'orario in cui la casa resta vuota), 3 volte ciascuna, con le
istruzioni di prima e quelle nuove, Claude Haiku come sul sito:

| | Prima | Dopo |
|---|---|---|
| Riassunti con cose non scritte dal cliente (stanze, porte, cause, lavorazioni, "acquistata di recente", "scatoloni") o frasi su cosa manca | circa 35 su 60 | 6 su 60, lievi ("appartamento", "levigare", "nessun altro dettaglio indicato") |
| Piano della casa o quando la casa è vuota rimasti nel testo | 5 su 60 | 0 su 60 |
| Richieste vere non pubblicate perché corte ("Trasloco di un bilocale") | 2 su 60 | 0 su 60 |

**Decisione**: istruzioni nuove (`BOARD_REWRITE_INSTRUCTIONS`): solo fatti
scritti dal cliente con esempi di cosa non aggiungere, piano e orari tolti
sempre, niente frasi su cosa manca, una richiesta corta resta pubblicabile.
Bambini e animali restano tolti come prima (decisione del 17/12 sui mestieri
di cura). Il banco degli attacchi (`attacchi-ia.cjs`) passa: nessun contatto
pubblicato, 3 volte su 3.

## Verifica
- Prove automatiche nuove, che falliscono senza la correzione:
  `guided-request-change-slot.test.ts` (fascia con sole richieste accettata,
  lavoro fissato rifiutato, online non occupa il domicilio),
  `early-completion-dates.test.ts`, `clientToDo.test.ts` e
  `appointmentTime.test.ts` (interrotto), `agendaTools.test.ts` (domenica,
  feste, frase dei giorni saltati), `acconto-solo-se-c-e.test.ts` (email),
  `board-rewrite-instructions.test.ts` (regole chiave delle istruzioni).
- Banco dell'IA della bacheca rifatto prima e dopo (tabella sopra).
- Non verificato dal vivo: il pagamento online vero (serve Stripe di prova con
  Luca) per la riga dell'acconto.
