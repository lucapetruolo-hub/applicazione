# "Cerca il tuo lavoro" sopra le schede dei mestieri

**Richiesta** (Luca, 15/12/2026, thread "Trovare i mestieri che non copriamo"):
con i mestieri nuovi le schede non bastano più. Serve un campo di ricerca in
iscrizione e ovunque si scelgono i mestieri, che cerchi anche "cosa c'è dentro"
un mestiere, non solo il nome. Studio in
`analisi/cerca-il-tuo-lavoro-versione-profonda.md` (cartella del progetto);
Luca ha detto sì a tutte le scelte, alle parole ISTAT e regionali, al banco di
80 parole, al caricamento al primo tocco e a contare solo le parole ripetute.

**Decisione**
- Campo "Cerca il tuo lavoro" sopra le schede in `CategoryTiles`: vale per
  iscrizione, profilo e Admin professionisti (`CategoryMultiPicker`) e per le
  pillole "Chi ti serve" della richiesta (`CategoryChoice`). Il pannello
  "Cambia" della richiesta usa la stessa ricerca, con il perché al posto di
  "Suggerita"/"Può servire".
- Ricerca in `packages/shared/src/tradeSearch.ts` (`searchTrades`), senza IA:
  nome del mestiere, altri nomi anche regionali (`TRADE_OTHER_NAMES`: stagnaro,
  trombaio, conciatetti...), nomi del dizionario (`TRADE_NAMES`),
  specializzazioni, prestazioni con le varianti di `serviceNames.ts`, attività
  dalle descrizioni ATECO 2025 dell'ISTAT (`TRADE_ACTIVITIES`, solo il testo).
  Plurali, parole non finite ed errori di battitura (questi solo se non c'è
  niente di scritto giusto). Il dizionario dei problemi solo se tutto il resto
  non trova niente.
- Il perché sotto ogni mestiere trovato (`tradeSearchReason`: "Si chiama anche
  stagnaro", "Specializzazione: …", "Prestazione: …"). Risultati dal motivo
  più forte; le scelte già fatte restano in vista sotto "Già scelti". Senza
  testo nel campo le schede sono quelle di sempre, nello stesso ordine.
- Indice e dizionario si scaricano al primo tocco del campo
  (`apps/web/src/lib/tradeSearchLazy.ts`, import dinamico come
  `problemMatchLazy.ts`): chi non cerca non scarica niente di più. Il testo del
  perché sta in un file piccolo a parte (`tradeSearchReason.ts`).
- Professionista senza risultati: "Non c'è il tuo lavoro? Scrivilo". La parola
  va a `POST /site/missing-job` e si conta come una ricerca senza risultato
  (`recordUnknownJobSearch`): per giorno solo l'impronta, la parola compare in
  Admin > Andamento, "Lavori cercati che non esistono sul sito", solo se torna
  in 3 giorni diversi. Nessun dato nuovo salvato.
- Accessibilità: campo con nome, Esc svuota, riga di stato letta dal lettore di
  schermo ("3 mestieri trovati."), il perché è dentro il nome del pulsante.

**Verifica**
- `packages/shared/src/tradeSearch.test.ts`: un caso per ogni motivo, i due
  mestieri del termoidraulico, il dizionario solo come ultima risorsa, e il
  banco `docs/cerca-il-tuo-lavoro/banco-parole-professionisti.csv` (80 parole
  scritte prima del codice, mai usate per scegliere le parole): mestiere giusto
  tra i primi due in 76 su 79 (96%, obiettivo 90%), senza risultati 2 su 79
  (obiettivo meno di 1 su 20). Le 3 mancate: "manutentore" (Tuttofare quarto,
  il nome vale anche per verde, caldaie e impianti), "toelettatura" (non è un
  nostro servizio) e "antennista" (arriva con la PR Antennista).
- `apps/api/src/site-counts/site-counts.controller.test.ts`: "Scrivilo" conta
  la parola, i robot no, solo parole da 3 a 40 lettere.
- `e2e/tests/richiesta-preventivo.spec.ts`: ricerca nelle pillole (stagnaro,
  porte blindate, Già scelti, Esc, axe senza errori) e pannello "Cambia",
  passate in locale su telefono Italia, telefono New York e computer Tokyo.
- Foto da telefono e computer in `anteprime/cerca-il-tuo-lavoro/` (cartella
  del progetto).

## 16/12/2026: il nome intero passa davanti

**Richiesta** (Luca, "1 sì"): chi scriveva solo "manutentore" vedeva il
Tuttofare al quarto posto, dietro "manutentore del verde", "manutentore
caldaie" e "manutentore di impianti idraulici", che pesavano uguale.
**Decisione**: regola generale in `searchTrades`. Se lo scritto è un nome
intero, quel nome passa davanti ai nomi dello stesso tipo che soltanto
cominciano così (`wholeName`). Nessuna parola ritoccata a mano.
**Verifica**: prova "il nome intero passa davanti..." in
`packages/shared/src/tradeSearch.test.ts`, che fallisce senza la regola.
Banco delle 80 parole: giusto tra i primi due in 77 su 79 (prima 76).

## 16/12/2026: esempio nel campo

Richiesta di Luca: togliere "stagnino" dall'esempio del campo. Ora è
"Cerca il tuo lavoro: piastrellista, porte blindate…": un nome di mestiere
conosciuto in tutta Italia che porta al Muratore, più un lavoro che porta a
Infissi e serramenti.
