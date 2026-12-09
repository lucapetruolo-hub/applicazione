# Ricerca per città: misurare da quartiere e indirizzo, sigle sarde, conteggio delle ricerche

**Richiesta** (Luca, 9/12/2026, thread "Correggere la ricerca per città"):
dopo la #566, "1 sì, 2 no, 3 sì, 4 sì" alle migliorie proposte: misurare dal
punto del quartiere o dall'indirizzo della richiesta invece che dal centro
del comune; non la sezione "vicino ma di solito non arriva"; aggiornare le
sigle sarde; allineare il conteggio delle ricerche senza nessuno vicino.

**Decisione**:
- **Quartiere** (ricerca): Google dà anche la posizione del quartiere, che si
  salva in `place_lookups` (`latitude`, `longitude`). La pagina dei risultati
  passa `luogo` all'API; `PlaceLookupService.savedPoint` usa la posizione
  salvata (mai una domanda nuova a Google) solo se il quartiere è nel comune
  cercato e a non più di 30 km dal centro. Lista, conteggi e puntini misurano
  da lì (`searchOrigin` in `professionals.service.ts`). Cercando "Ostia"
  compare chi lavora fino a Ostia, non chi lavora solo nel centro di Roma.
- **Indirizzo** (richieste): il controllo dell'indirizzo con Google
  (`locateAddressInCity`) restituisce anche la posizione, che si salva in
  `GuidedRequest.matchLatitude/matchLongitude` (migrazione additiva
  `20261209160000_posizione_per_lo_smistamento`). Smistamento, nuovi iscritti,
  mestieri in attesa e inoltro misurano da casa del cliente
  (`requestMatchPoint` in `common/work-area.ts`), con la stessa regola della
  zona di lavoro. Senza indirizzo, senza Google o con un punto oltre 30 km dal
  comune si misura dal centro, come prima. La posizione non va in nessuna
  risposta dell'API e non si mostra a nessuno (CLAUDE.md §5.9): serve solo a
  decidere chi riceve la richiesta. Cambiando indirizzo o città si aggiorna.
- **Sigle sarde**: l'elenco dei comuni usa le province di oggi (SS, SU, NU,
  CA, OR) al posto di OT, CI, VS, OG (154 comuni), presi dai codici
  catastali già nel repository. Capoluoghi: Cagliari, Sassari, Nuoro,
  Oristano, Carbonia.
- **Conteggio**: anche `GET /professionals/search` conta "senza nessuno
  vicino" con la zona di lavoro (`searchWithArea`), come la pagina dei
  risultati; tolto `hasNearbyResult` con i 25 km fissi.

**Limite noto**: la riga "La richiesta arriva a N professionisti" prima
dell'invio conta dal centro del comune (l'indirizzo arriva dopo): con
l'indirizzo il numero vero può cambiare di poco.

**Verifica**: banco `banco-ricerca-per-citta.test.ts` con Ostia (lista e
richiesta uguali, entra Fiumicino, esce chi lavora solo in centro) e un punto
lontano ignorato; prove di `place-lookup` (posizione salvata, usata solo nel
suo comune, mai oltre 30 km) e di `geocoding` (posizione dell'indirizzo);
`comuniNomi.test.ts` con le sigle sarde.

## Avviso minimatch

Durante la PR la CI (osv-scanner) ha segnalato GHSA-3924-r96c-gp9w su minimatch
11.0.8, pubblicato il 04/12/2026: l'override in `pnpm-workspace.yaml` passa alla
11.0.10 (solo versione di correzione, uscita da più di una settimana).

## Avviso CodeQL

CodeQL ha segnalato `.replace(/^-+|-+$/g, "")` in `baseSlug` (comuni.ts), ora
raggiunto anche dal nome del quartiere: dopo `[^a-z0-9]+ → "-"` i trattini non
sono mai di seguito, quindi basta `/^-|-$/g`, lineare. Stessi slug, test verdi.

## Mappa che parte dal quartiere

Richiesta di Luca (9/12, "si" alla miglioria proposta): cercando "Idraulico a
Roma" con il luogo "Ostia", la mappa parte da Ostia e non dal centro di Roma.
`GET /professionals/search-page` aggiunge `center` (il punto pubblico del
quartiere, da `place_lookups`) solo quando lo conosce; le pagine `/cerca` e
`/cerca/[categoria]` lo passano alla mappa con `mapStartCenter`, altrimenti
resta il centro del comune.

## "Arriva a N" dall'indirizzo

Richiesta di Luca (9/12, "si" alla miglioria facoltativa): il numero "Arriva a
N professionisti" nel riepilogo della richiesta ora conta dall'indirizzo scelto
dai suggerimenti, come lo smistamento, e non più dal centro del comune. Il
modulo manda a `GET /guided-requests/reach` `lat`/`lon` dell'indirizzo
arrotondati a 3 decimali (~100 m), solo a domicilio; l'API li usa solo per
contare, non li salva, li accetta solo dentro l'Italia larga
(`parseReachPoint`) e oltre 30 km dal comune vale il centro
(`requestMatchPoint`). Nessuna chiamata in più a Google: il punto arriva dal
suggerimento già scelto. Indirizzo scritto a mano o preso dall'account: si
conta dal centro, come prima. Banco: il conteggio da Ostia è uguale allo
smistamento da Ostia e diverso da quello dal centro.
