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
