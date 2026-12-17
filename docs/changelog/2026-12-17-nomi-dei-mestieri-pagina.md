# I nomi dei mestieri aprono la pagina del mestiere (17/12/2026)

**Richiesta**: scelta 8 di Luca del 15/12/2026 nello studio dei mestieri che
non copriamo (thread "Trovare i mestieri che non copriamo"): chi scrive il nome
di un mestiere va alla pagina del mestiere. "Ok" di Luca del 17/12 per partire.

**Prima**: "Idraulico" (nome della categoria) apriva `/cerca/idraulico`, ma
"parquettista", "pittore", "colf", "serramentista", "spazzacamino",
"piastrellista" andavano ai risultati per problema (`/cerca?problema=…`), con
"Ti serve: …" nell'elenco mentre si scrive.

**Decisione**:
- `tradeByName` in `packages/shared/src/tradeSearch.ts`: il mestiere quando
  tutto quello scritto è un suo nome (nome della categoria, altri nomi di
  "Cerca il tuo lavoro", nomi del dizionario `TRADE_NAMES`), anche al plurale e
  con l'articolo ("un parquettista"). Mai specializzazioni ("parquet"),
  prestazioni o errori di battitura.
- Un nome che porta a più mestieri ("termoidraulico", "impiantista",
  "tapparellista") resta ai risultati per problema, che li mostrano tutti.
- `buildSearchDestination` (`apps/web/src/lib/searchNavigation.ts`) porta il
  nome a `/cerca/<mestiere>[/<comune>]`, come il nome della categoria.
- Nell'elenco mentre si scrive, al posto di "Ti serve: …" compare il mestiere
  con la riga "Fa anche il parquettista" (scelta di Luca del 17/12: spiega
  perché compare un nome diverso); al plurale il nome tra «».
- `tradeByName` arriva con il dizionario (`problemMatchData.ts`), al primo
  tocco del campo: nessun peso in più all'apertura della pagina.

**Verifica**:
- `packages/shared`: 2 prove nuove in `tradeSearch.test.ts` (487 passano).
- e2e `e2e/tests/nomi-mestieri-pagina.spec.ts`, telefono e computer: 8 su 8;
  senza la modifica falliscono 3 su 4.
- Peso: home al primo caricamento 401.661 → 401.824 byte compressi (+163);
  il dizionario scaricato al primo tocco ~+1,9 KB compressi.
- Foto in `anteprime/nomi-mestieri-pagina/` (cartella del progetto).
- Istruzioni dell'IA non toccate: banco di prova non da rifare.
