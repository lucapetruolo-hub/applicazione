# Saldo che parte da solo: alle 23 del giorno scritto, mai a un'ora "strana" (22/12/2026)

**Richiesta** (Luca, 22/12/2026, thread "Semplificare le spiegazioni in stile Apple"): "5 e 6 si". Punto 5: l'addebito automatico del saldo mostrava l'ora esatta del conto alla rovescia ("giovedì 24 dicembre alle 07:01"), che ai lettori sembrava strana; proposta di scrivere solo il giorno. Punto 6: controllare cosa fa il sito se il cliente non paga mai "Paga il saldo".

## Decisione (punto 5)

- Il saldo in attesa (prezzo sopra il minimo, 48 ore; dopo una segnalazione chiusa, 24 ore) parte **alle 23 italiane** del giorno in cui scadono le ore, o del giorno dopo se scadono più tardi (`endOfItalianDayFrom` in `packages/shared/src/appointmentTime.ts`, usato da `OnlineMoneyService.afterCompletion` e `resumeHeldBalanceAfterIssue`). Il cliente ha quindi sempre almeno le 48 (o 24) ore, più il resto di quel giorno.
- Dappertutto si scrive "giovedì 24 dicembre alle 23" (`formatAutoChargeDay`): finestra di conferma, scheda del pagamento (cliente e professionista), email "Controlla il prezzo finale" e "Prendiamo il resto dalla carta", avvisi del sito ("segnala un problema entro giovedì 24 dicembre alle 23", al posto di "entro 48 ore" e "domani"), lavoro interrotto.
- **Perché non solo il giorno**: due giri di prova alla cieca. Con il solo giorno ("entro giovedì 24 dicembre") i lettori non sapevano se il 24 fosse compreso e segnalavano "entro mercoledì per sicurezza"; con "a fine giornata" chiedevano "le 18? mezzanotte?". Un'ora tonda, le 23, toglie il dubbio senza sembrare strana come "alle 07:01".
- Al professionista: "il cliente può controllarlo fino a giovedì 24 dicembre alle 23: se non segnala un problema, a quell'ora prendiamo il saldo dalla sua carta" (prima "ha 48 ore", e i lettori contavano 48 ore dalla fine del lavoro).
- Il giro orario degli addebiti (`runHeldBalanceCharges`) resta ogni ora: l'addebito parte tra le 23:00 e le 23:59. Le email che partono di notte sono già rimandate al mattino (docs/changelog/2026-10-29-notifiche-email-riassunto-e-notte.md).

## Controllo (punto 6): se il cliente non paga mai "Paga il saldo"

Oggi: alla chiusura il cliente riceve l'email "Paga il saldo" e in "Tocca a te" resta "Saldo da pagare". Al momento dello sblocco (7 giorni dopo "terminato") l'acconto passa al professionista, il pagamento si segna `balanceUnpaidAt`, il cliente riceve "Saldo non pagato" e il team Finanza un avviso in Admin (`reportUnpaidBalance`, `case-advice.service.ts`). In mezzo non c'è nessun promemoria: proposto a Luca.

## Prova alla cieca

Tre giri, sei lettori nuovi (cliente 45, babysitter 58; cliente 52, dogsitter 63; cliente 38, babysitter 61), foto della finestra e della scheda, due email, due avvisi e la scritta del professionista. Giro 1: "entro giovedì 24" senza sapere se compreso. Giro 2: "a fine giornata" senza ora; "48 ore" del professionista contate dalla fine del lavoro. Giro 3: giorno, ora, importo, chi paga e fino a quando segnalare capiti giusti da entrambi.

## Verifica

- `endOfItalianDayFrom` e `formatAutoChargeDay`: test nuovi (inverno, estate, dopo le 23, dopo mezzanotte, giorno del cambio d'ora).
- Test API aggiornati sull'ora fissata (`destination-charges.test.ts`, `online-money.service.test.ts`) e sulle email: 2.339/2.339. Shared 542/542.
- e2e: `sposta-e-terminato-in-anticipo.spec.ts` 14/14 (la scheda dice "giovedì … alle 23 prendiamo 70,00 €"); pagamenti 36/36 (`scritte-pagamenti-*`, `prima-di-accettare`, `pagamento-come-funziona`).
