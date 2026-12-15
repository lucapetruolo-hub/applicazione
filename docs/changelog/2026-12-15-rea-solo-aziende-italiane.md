# Numero REA: obbligatorio solo per l'azienda italiana, anche sul server

**Richiesta** (Luca, 15/12/2026, thread "Sistemare il campo REA per le
aziende"): compilando un account di prova di tipo Azienda il sito chiede il
numero REA. Sì alla miglioria "campo obbligatorio solo per il tipo Azienda,
facoltativo per chi ha la sola Partita IVA, non chiesto al privato", più la
riga di aiuto "Lo trovi nella visura camerale, es. LT-123456".

**Come era**: il modulo di Dati fiscali chiedeva il REA solo all'azienda
(Privato e Con Partita IVA non lo vedono) e ne controllava già la forma
(sigla di una provincia vera e numero, `reaNumberProblem`). Due buchi:
- il server non lo chiedeva: `fiscalDataMissing` considerava completa
  un'azienda senza REA, quindi una chiamata diretta all'API la rendeva
  visibile in ricerca senza REA;
- il modulo lo pretendeva anche da un'azienda con la sede all'estero, che il
  REA (Camere di commercio italiane) non ce l'ha.

**Decisione**:
- `fiscalDataMissing` (`packages/shared/src/fiscalCompleteness.ts`) aggiunge
  "Numero REA" per un'azienda con residenza e sede in Italia. Per la ditta
  con P.IVA resta non chiesto: l'art. 2250 c.c. lo impone alle società e il
  sito non scrive documenti a nome del professionista.
- Sede all'estero: campo facoltativo "Numero nel registro delle imprese (se
  ce l'hai)", senza esempio italiano; il controllo della sigla vale già solo
  per l'Italia. La DAC7 lo riceve comunque (`legalRegistrationNumber` in
  `dac7.service.ts`).
- Riga di aiuto: "Lo trovi nella visura camerale, es. LT-123456." (prima
  "Sigla della provincia e numero. Lo trovi nella visura camerale.", con
  l'esempio solo nel segnaposto che sparisce scrivendo).

**Verifica**: `public-visibility.test.ts` (fallisce senza la correzione:
"expected [] to deeply equal ['Numero REA']"); e2e `numero-rea.spec.ts` da
telefono e da computer.
