# "Traslochi e sgomberi", "Dogsitter e petsitter", prestazioni nuove e sei correzioni (17/12/2026)

**Richiesta di Luca:** studio dei mestieri che non copriamo
(`analisi/mestieri-mancanti-italia.md` nella cartella del progetto), "ok" del
15/12 alle scelte 5 e 6 (rinomine, prestazioni nuove e sei correzioni, una
prova automatica per ognuna) e alla 12 (una PR per rinomine, prestazioni e
correzioni). "ok" del 17/12 per partire.

## Cosa cambia

- **Rinomine** (slug uguali, nessun indirizzo cambia):
  - `traslochi` → "Traslochi e sgomberi", specializzazione nuova "Sgomberi e
    svuota cantine" (su ProntoPro lo svuota cantine ha 17.269 clienti l'anno);
  - `dogsitter` → "Dogsitter e petsitter", specializzazioni nuove "Gatti e
    altri animali" ed "Educazione del cane" (cat sitter 1.661 clienti,
    educatore cinofilo 4.647).
  - Il thread delle babysitter e dei dogsitter cambia i flussi di Dogsitter
    (PR 695 e seguenti): questa PR tocca solo nome, specializzazioni,
    prestazioni, parole del dizionario e altri nomi del mestiere, non il
    modulo della richiesta né il profilo.
- **Prestazioni suggerite nuove**, con le varianti (`serviceNames.ts`) e le
  parole per riconoscerle (`problemServiceWords.ts`):
  Pulizie "Pulizia divani, tappeti e materassi", "Stiratura", "Pulizie
  condominiali"; Giardiniere "Potatura alberi", "Manutenzione piscine";
  Traslochi e sgomberi "Smaltimento ingombranti" (domanda all'avvocato
  sull'Albo gestori ambientali già nell'elenco); Muratore "Rifacimento
  tetto", "Pulizia e riparazione grondaie", "Cappotto termico"; Falegname e
  parquet "Pergolati in legno"; Tuttofare "Montaggio cucine"; Elettrodomestici
  "Riparazione TV"; Dogsitter e petsitter "Visita ai gatti", "Educazione del
  cane".
- **Le sei correzioni del dizionario** (`problemMatch.ts`), una prova
  ciascuna in `problemMatch.test.ts`:
  1. divano da rifoderare: nessun mestiere sicuro, decide l'IA ("Tappezziere"
     come mestiere mancante);
  2. smartphone: non più all'elettricista ("smart" da solo tolto, restano
     prese e lampadine smart);
  3. stufa a pellet e 4. laminato: fatte il 16/12
     (docs/changelog/2026-12-16-falegname-e-parquet.md);
  5. grondaie e pluviali, anche intasati: muratore;
  6. blatte e altri lavori fuori servizio: nessun mestiere preso da parole di
     contorno ("in cucina") se nessuno arriva alla soglia di sicurezza.
- **Televisore guasto → Elettrodomestici** (come nello studio, "Riparazione
  TV"): il 16/12 le istruzioni dell'IA dicevano "nessun mestiere, Tecnico TV";
  ora il dizionario e l'IA lo danno a Elettrodomestici. Segnale, canali,
  antenna e prese restano all'Antennista, e "TV a muro" al Tuttofare.
- Istruzioni dell'IA, "Casi frequenti": TV guasta = elettrodomestici; grondaie
  = muratore; ingombranti = traslochi; divano da rifoderare = nessun mestiere
  (Tappezziere), lavare divani e tappeti = pulizie; smartphone e computer =
  nessun mestiere (Tecnico informatico). Banco rifatto, vedi sotto.
- "Cerca il tuo lavoro": svuotacantine, educatore e addestratore cinofilo.
  Menu: "Locali, lunga distanza, svuota cantine" e "Cani e gatti: passeggiate,
  visite, educazione".
- Frase del banco dei mestieri nuovi M026 ("La televisione non si accende
  più") ora etichettata Elettrodomestici (cartella del progetto).

## Verifica

- Prove nuove che falliscono senza la modifica: sei correzioni e prestazioni
  nuove (`problemMatch.test.ts`), altri nomi (`tradeSearch.test.ts`).
- Banco dell'IA: vedi `docs/banco-ia/esiti.md`, riga del 17/12/2026.
- Foto da telefono e da computer nella cartella del progetto
  (`anteprime/traslochi-sgomberi-petsitter/`).
