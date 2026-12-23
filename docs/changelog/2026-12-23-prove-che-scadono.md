# Due prove nel browser che il 23/12/2026 hanno smesso di passare da sole

**Problema**: dal 23/12/2026 due prove fallivano su qualunque ramo, senza che
il codice fosse cambiato. Il sito era giusto, le prove avevano date a scadenza.

- `calendario-collegato`: cercava un appuntamento del 24/10/2026, ma il
  calendario porta gli ultimi 60 giorni. Ora gli appuntamenti stanno attorno ai
  prossimi due cambi d'ora, calcolati da oggi.
- `lavoro-terminato-piu-giorni`: aveva una sua copia del calcolo dei giorni in
  più, ferma a prima delle feste. Con due giorni in più dal 23 dicembre si
  aspettava il 25, il sito giustamente il 27 (saltando Natale e Santo Stefano).
  Ora usa il calcolo vero di `packages/shared`, provato a date fisse in
  `agendaTools.test.ts`.

**Verifica**: le due prove passano in locale il 23/12/2026 e fallivano prima.
