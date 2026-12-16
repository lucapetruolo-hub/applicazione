# Soglie più alte per le parole in "Da approvare"

**Richiesta** (Luca, 16/12/2026): in Admin, "Da approvare" mostra già tante
proposte anche se oggi sul sito ci è quasi solo lui; alcune parole sono state
cercate 2-3 volte. Mettere dei paletti, così dopo il lancio non arriva una
valanga di proposte.

**Cosa succedeva**: le "parole senza risultato" (`NO_RESULT_WORD`, dal sito
che impara, `2026-11-27-il-sito-impara.md`) partivano da **3 ricerche** in 30
giorni. Le ricerche non hanno il nome di chi le fa (scelta voluta, per la
privacy), quindi 3 prove della stessa persona in un pomeriggio bastavano. In
più non contavano dal lancio (regola §395) e il testo diceva "3 clienti hanno
scritto", anche quando era una persona sola. Le parole per il dizionario
(`DICTIONARY_WORD`, `DICTIONARY_SERVICE_WORD`) contavano tutte le descrizioni
di sempre, comprese le prove di prima del lancio.

**Decisione**:
- Regola unica per ogni proposta di parola: scritta in almeno **3 giorni
  diversi** (`WORD_MIN_DAYS` in `apps/api/src/admin-proposals/admin-proposals.ts`),
  la stessa idea di "Scrivilo" in Cerca il tuo lavoro. Vale per parole senza
  risultato, parole per il dizionario, parole legate a una prestazione e
  parole dai mestieri cambiati dai clienti (qui contano i giorni dei cambi
  verso lo stesso mestiere).
- Parole senza risultato: da 3 a **5 ricerche** (`NO_RESULT_MIN_SEARCHES`),
  in 30 giorni e dal lancio.
- Parole per il dizionario e per le prestazioni: dal lancio, come gli altri
  numeri (prima del lancio si vede tutto, per poter provare).
- Il testo dice "è stata scritta in N ricerche, in G giorni diversi", non
  più "N clienti".
- Le proposte di parole senza risultato ancora **in attesa** che non
  superano più la soglia escono dalla coda al giro della notte; tornano da
  sole se la parola continua a essere cercata. Quelle già decise ("No, mai",
  approvate, provate) non si toccano. Nessun dato di ricerca si cancella.

Le soglie già alte restano come sono: 10 risposte uguali dell'IA per una
parola nuova, 5 cambi di mestiere, 3 professionisti per una prestazione, al
massimo 5 proposte per tipo e 5 parole provate per notte, 5 proposte visibili
in Home. La proposta dell'IA dentro ogni caso resta sempre visibile
(decisione del 13/11, `#361`): qui cambia solo quando una parola entra in coda.

**Verifica**: prove automatiche in `admin-proposals.test.ts` e
`ai-learning.test.ts` (9 ricerche in 2 giorni o 4 ricerche non bastano; 12
risposte dell'IA nello stesso giorno non bastano; 5 cambi in 2 giorni non
bastano; la coda si ripulisce solo delle proposte in attesa). Falliscono
senza la correzione.
