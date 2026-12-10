# 10/12/2026 — Dizionario dei problemi scaricato al primo tocco

**Richiesta** (Luca, thread "Riportare in piedi il sito", 10/12): "Effettua le
migliorie", tra cui il dizionario dei problemi caricato al primo tocco del
campo di ricerca (consiglio "sì" della risposta precedente).

**Prima**: home e Cerca scaricavano con la pagina il dizionario
(`problemMatch.ts` + `problemServiceWords.ts`, ~70 KB), anche per chi non
scrive nulla. Lo tiravano dentro le etichette dei lavori fuori servizio
(`OUT_OF_SERVICE_LABELS`), i tipi della risposta, `normalizeProblemText` e le
frasi d'esempio della home calcolate col dizionario quando l'API non risponde.

**Decisione**:
- `packages/shared/src/problemLabels.ts`: tipi, etichette, parole dei lavori
  fuori servizio, `normalizeProblemText` e `problemMatchFromDictionary`, senza
  il dizionario. Sempre esportati da `@professionisti/shared` (l'API non cambia).
- `problemExamplesMatch.ts`: `describeProblemExample` e `orderProblemExamples`
  (usano il dizionario). La home usa `DEFAULT_PROBLEM_EXAMPLES_RESPONSE`, lo
  stesso risultato già calcolato; un test controlla che resti uguale.
- Nel sito `src/lib/problemMatchLazy.ts` (come `comuniLazy.ts`): il dizionario
  arriva al primo campo toccato, o subito se il campo arriva già scritto
  (`?descrizione=`, ricerca ripresa). Lo usano la barra di ricerca ("Ti serve:
  Idraulico"), la richiesta di preventivo (avviso di sicurezza e mestiere
  suggerito), il pannello "Cambia" e la navigazione della ricerca (che lo
  aspetta prima di decidere se il testo è un problema).

**Verifica** (stesso server, JS non compresso): home 1580 → 1515 KB, Cerca
1287 → 1221 KB; il dizionario non arriva più prima del tocco. Dal vivo: "il
rubinetto gocciola" → "Ti serve: Idraulico" come prima; "sento puzza di gas"
nella richiesta mostra l'avviso, anche con la descrizione già nell'indirizzo;
nessun errore. Test di shared 411/411, problem-match dell'API 74/74.

## Seconda parte: zod solo dove serve

**Richiesta** (Luca, 10/12/2026, "Effettua le migliorie"): la miglioria
proposta era passare a `zod/mini` nel sito (~90 KB in meno su home, Agenda e
accesso).

**Decisione**: invece di riscrivere in `zod/mini` gli oltre 400 schemi che il
sito divide con l'API (lavoro lungo e rischioso sui controlli del server), zod
si toglie dalle pagine che lo caricavano senza usarlo. Lo tiravano dentro
costanti e funzioni leggere che stavano nei file degli schemi:
- `NO_CATEGORY_MESSAGE`, `capitalizeItemName`, `MAX_PENDING_EXTRA_ITEMS`,
  `MAX_ENGAGEMENT_RADIUS_KM`, `MAX_URGENT_ENGAGEMENT_RADIUS_KM`,
  `PROFILE_DECLARATION_TEXT` e `DUPLICATE_REQUEST_CODE` passano da
  `schemas.ts` a `limits.ts` (senza zod);
- `newPasswordSchema` passa da `password.ts` a `passwordSchema.ts`, così le
  regole della password (`passwordProblem`) restano senza zod;
- nell'accesso (`/accedi` e "Continua con l'email") i controlli dei campi
  arrivano al primo tocco di un campo (`src/lib/authSchemasLazy.ts`); se non
  arrivano il modulo parte lo stesso, perché l'API rifà gli stessi controlli.
Tutto resta esportato da `@professionisti/shared`: l'API non cambia.

**Verifica** (stesso server, JS non compresso): home 1515 → 1348 KB, Agenda
1595 → 1433 KB, Le mie richieste e Oggi senza zod; `/accedi` senza zod nella
pagina (arriva solo al tocco o con l'anteprima del link "Registrati"). Dal
vivo: email sbagliata → "Email non valida" sia in `/accedi` sia in
"Continua con l'email"; accesso riuscito; email già iscritta → passo
"Hai già un account". Test di shared 411/411, API auth/inviti/preventivi
159/159.
