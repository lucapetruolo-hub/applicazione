# Fascia scelta dall'agenda e poi rifiutata all'invio

**Richiesta** (Luca, 15/12/2026, thread "Mostrare solo le fasce offerte dal
professionista"): richiesta a "Traslochi Lorusso" (account di prova), fascia
mer 16 dic 07:30–18:00 a domicilio scelta dall'elenco, poi all'invio
"Il professionista non offre interventi a domicilio su questa fascia oraria."
"E perché me l'ha fatta selezionare allora?"

**Causa** (verificata sull'API di produzione, `GET /professionals/:id/agenda`):
le fasce di quel profilo hanno la casella "A domicilio" spuntata
(`allowsHome = true`) ma nessuna capienza scritta (`homeMaxBookings = null`),
perché lo script degli account di prova (`apps/api/scripts/account-prova.mjs`)
non la scriveva. Lo schema dice che una capienza non scritta vale 1, e così
fa l'agenda mostrata al cliente (fascia libera, 1 posto). I controlli
all'invio invece guardavano solo la capienza: `null` = "non offerta".
Due regole diverse per la stessa domanda.

**Decisione**: una regola sola, `slotCapacity` in
`apps/api/src/common/availability.util.ts`: la modalità è offerta se la
casella è spuntata, e la capienza non scritta vale 1. La usano l'agenda
pubblica (`getPublicAgenda`), la richiesta nuova e "Modifica"
(`resolveGenericSlot`), la data proposta nel preventivo e la sua conferma
(`quotes.service.ts`) e lo spostamento di un lavoro (`bookings.service.ts`).
Lo script degli account di prova ora scrive anche la capienza (1).

Nessuna migrazione: il codice legge già bene le fasce esistenti.

**Verifica**: `slot-capacity.test.ts` (nuovo) e un caso in
`guided-request-change-slot.test.ts` che fallisce senza la correzione
("accetta una fascia a domicilio senza capienza scritta"); tutte le 2.190
prove dell'API verdi, controllo dei tipi pulito.
