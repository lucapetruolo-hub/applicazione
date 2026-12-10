# 10/12/2026 — Elenco dei comuni scaricato solo quando serve

**Richiesta** (Luca, thread "Riportare in piedi il sito", 10/12): "Effettua
miglioria 2": misurare quali pagine caricano più librerie del necessario e
correggere.

**Misura**: build con le mappe dei sorgenti (solo in locale), byte di ogni
pagina attribuiti al pacchetto d'origine. La voce più pesante evitabile era
l'elenco dei comuni d'Italia (`packages/shared/src/data/comuniCompatti.ts`,
277 KB) caricato con la pagina Oggi del professionista, che non lo usa: lo
tirava dentro `BoardCards` → `requestBoard.ts`, che lo importava per tre
funzioni usate altrove. Profilo, Dati fiscali e Account lo importavano in modo
fisso (Dati fiscali anche i codici catastali, 163 KB), contro la regola di
`comuniLazy.ts` (collaudo N-01, docs/changelog/2026-10-30-velocita-telefono.md).

**Decisione**:
- `provinceOfCity`, `boardPlacePoint` e `boardUncoveredInviteHref` passano in
  `packages/shared/src/requestBoardPlaces.ts` (stesso nome, sempre esportate da
  `@professionisti/shared`): `requestBoard.ts` non importa più i comuni.
- Profilo, Dati fiscali e Account usano `useComuni(true)`: l'elenco arriva
  subito dopo la pagina, non prima che risponda ai tocchi. Il salvataggio di
  Account, se l'elenco non è ancora arrivato, lo aspetta prima di dire
  "Scegli la città dall'elenco dei comuni".
- Dati fiscali: luogo di nascita dal codice fiscale con `useBirthPlaceLookup`
  (`src/lib/birthPlaceLazy.ts`), che scarica i codici catastali dopo la pagina.

**Verifica** (stesso server, JS scaricato non compresso): Oggi 1508 → 1231 KB;
Profilo, Dati fiscali e Account stesso peso ma l'elenco arriva dopo la pagina;
nessun errore in console. Test di `requestBoard` 4/4, tsc pulito.

**Non fatto (proposto)**: zod (108 KB) arriva su home, Agenda e accesso perché
quelle pagine importano gli schemi condivisi; passare a `zod/mini` nel sito
chiede di rivedere tutti gli schemi.
