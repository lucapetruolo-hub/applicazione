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

## Secondo giro (16/12/2026, stesso giorno)

**Richiesta**: Luca ha detto sì alle migliorie 1-4 del primo giro e ai
paletti in percentuale 1-5 (no alla 6 e alla 7: una percentuale anche sulle
ricerche senza risultato e sui mestieri che non abbiamo).

**Decisione**:
- **Ricerche di admin e prove fuori dalle proposte**: il sito manda
  `uncounted: true` quando il browser ha "Non contare questo browser" (gli
  admin lo hanno da soli) o è un robot; la ricerca si salva con
  `problem_descriptions.counted = false` (solo sì/no, nessun dato di chi
  cerca: nessun trattamento nuovo). Resta in "Mestieri richiesti", ma non fa
  nascere parole in "Da approvare".
- **Soglia che cresce con il traffico**: una parola senza risultato serve in
  almeno 1 ricerca ogni 500 del mese (`NO_RESULT_SEARCHES_PER_WORD`), mai
  meno di 5.
- **Al massimo 10 parole in coda** (`WORDS_IN_QUEUE_MAX`), tutti i tipi
  insieme: le più cercate per prime, le altre aspettano un posto.
- **Percentuali, sempre insieme al minimo fisso** (con pochi dati una
  percentuale da sola inganna):
  - prestazione scritta a mano da suggerire: almeno 3 professionisti e almeno
    il 5% del mestiere (`HANDWRITTEN_SUGGEST_MIN_SHARE`, anche nel bollino
    "Da valutare" di Mestieri richiesti);
  - domanda da mettere in Contatti: almeno 5 "No" e almeno il 30% dei voti;
  - motivi di disdetta: almeno 3 e almeno il 20% delle disdette con un motivo;
  - regole nuove per l'IA dell'Admin: almeno 4 decisioni diverse (prima 2) e
    almeno il 10% dei casi decisi di quel tipo negli ultimi 60 giorni;
  - invii rifiutati o persi per la rete: almeno 10 e almeno il 2% degli invii
    del modulo. Gli invii riusciti li conta l'API (`SubmitOkInterceptor`,
    tipo `OK` nella stessa tabella giornaliera, senza dati di chi invia). Gli
    errori del sito restano a numero fisso (5): sono guasti anche se rari.
- Lo stesso "non contare" vale anche per i numeri vicini alle proposte (controllo
  "cosa stiamo tralasciando"): "Mestieri che non abbiamo" e il suo consiglio da
  10 richieste, i numeri del mese di Mestieri richiesti, le prestazioni più
  cercate e i casi che entrano nel banco di prova dell'IA. Le prestazioni
  scritte a mano e il totale del mestiere non contano più gli account di prova.
- Dove la percentuale **non** va: soldi, sicurezza, ondate di recensioni,
  professionisti che non rispondono, zone senza professionisti.

**Verifica**: prove automatiche nuove per ognuna (falliscono senza la
correzione); tutta la suite dell'API passa (2.218 prove), lint e tipi del
sito puliti.

## Terzo giro (16/12/2026, sì di Luca a 1-4)

- **Rivedere le soglie un mese dopo il lancio**: voce in "Da fare dopo il
  lancio" della skill `checklist-lancio`.
- **"Da approvare" vuota**: resta il titolo con una riga che dice quando
  arriva una parola e che admin e prove non contano, così non sembra un guasto.
- **"Altre N parole aspettano un posto"**: le parole fuori dalla coda piena
  si salvano con stato `WAITING` (non si vedono né si approvano) e
  `GET /admin/proposals` dice quante sono (`waiting`). Quando si libera un
  posto, al giro della notte la più cercata entra in coda.
- **L'API riconosce da sola admin e account di prova collegati**
  (`UncountedSearcher`): il sito manda il token, se c'è, anche alla ricerca
  pubblica; un token mancante o scaduto vuol dire solo "conta". Così basta
  essere collegati, anche da un browser nuovo.
- Luca: "per ora saranno tutti account di prova". Per questo le pagine di
  Admin (Mestieri richiesti, prestazioni scritte a mano, "Mestieri che non
  abbiamo") tolgono ricerche "non contare" e account di prova **dal lancio**,
  come gli altri numeri (prima si vede tutto, per provarle). Le proposte di
  "Da approvare" e il banco dell'IA li tolgono sempre: fino al lancio la coda
  resterà quasi vuota, ed è voluto.
