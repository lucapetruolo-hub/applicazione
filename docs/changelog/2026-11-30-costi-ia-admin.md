# Costi dell'IA: misura, tetto del mese e niente casi richiesti ogni 10 minuti

**Richiesta** (Luca, 30/11/2026, thread "Ridurre i costi IA dell'Admin"):
capire quali proposte dell'Admin nascono dai numeri e quali dall'IA, usare
l'IA il meno possibile e valutare se spostare il lavoro su Claude dal PC con
l'abbonamento. Studio in `analisi/admin-costi-ia-versione-profonda.md` della
cartella del progetto. Dalle migliorie Luca ha scelto: misurare il costo vero
con un tetto al mese e l'avviso (1), fermare il caso richiesto ogni 10
minuti (2), regole fisse prima dell'IA per contestazioni in banca e recensioni
fermate (3), e per saldi non pagati, rimborsi e "non si è presentato" dopo la
prova sul banco (4), piano Team per la società (7). No a: banco della
domenica solo se cambia qualcosa, routine sul PC con l'abbonamento, Batch e
modello più piccolo. Questa voce copre 1 e 2; 3 e 4 hanno una voce loro.

**Decisione**:
- Ogni chiamata a Claude (proposte dell'Admin, Il sito impara, ricerca a
  parole e con foto, Lavori cercati, controllo copertine e foto delle
  recensioni) passa da `apps/api/src/common/ai-usage.ts`: prima
  `aiBudgetOpen()`, dopo `recordAiUsage()` con i token restituiti da
  Anthropic. Una riga al giorno per funzione e modello in `ai_usage_days`,
  con il costo in milionesimi di dollaro (listino Haiku 5.5 al 3/11/2026:
  0,10 $ entrata, 0,50 $ uscita, cache un decimo in lettura e +25% in
  scrittura; i modelli gratuiti di OpenRouter contano zero). Conto nel
  database, uguale per tutte le copie dell'API; la risposta "tetto aperto?"
  resta in memoria un minuto.
- Tetto del mese (ora di Roma) in euro: `AI_MONTHLY_BUDGET_EUR` su Render,
  senza valore 20 € (dieci volte la spesa stimata a sito avviato), 0 spegne
  l'IA. A tetto pieno ogni funzione fa come senza chiave: la ricerca usa il
  dizionario, la ricerca con foto chiede di scrivere, le copertine e le foto
  delle recensioni restano "non controllate", i casi dell'Admin si decidono
  senza proposta (il pulsante "Chiedi la proposta" dice il perché).
- Avviso `ADMIN_AI_BUDGET` (email e campanella) ai super admin all'80% e al
  tetto, una volta al mese per livello (`AiCostService.checkBudget`, ogni
  ora alle :05).
- Riquadro "Quanto costa l'IA" in Admin → Impostazioni → Proposte dell'IA,
  solo super admin (`GET /admin/ai-cost`): spesa del mese col tetto, barra,
  "Vedi per funzione" e mese scorso; i nomi tecnici in "Per il tecnico".
- Caso su cui l'IA risponde ma la risposta non si può usare (non leggibile o
  decisione non permessa): prima si richiedeva ogni 10 minuti, fino a 144
  volte al giorno, pagando ogni risposta. Ora riprova al giro dopo, poi dopo
  un'ora, poi una volta al giorno (`admin_case_advice_attempts`,
  `nextAdviceTry`). Se l'IA non risponde affatto (rete, credito) non c'è
  attesa: quelle chiamate non si pagano.

**Motivo**: le stime dello studio (circa 0,07 centesimi a caso) erano fatte
leggendo il codice; ora il costo si legge. Il tetto ferma una spesa che
scappa (un errore, un attacco alla ricerca) anche oltre i tetti giornalieri
che c'erano già.

**Verifica**: prove nuove `common/ai-usage.test.ts` (costi, mese italiano,
tetto, conto che non si scrive), `admin/ai-cost.test.ts` (livelli, un avviso
al mese, solo super admin) e in `admin/case-advice.test.ts` (attesa dopo una
risposta sbagliata, niente attesa senza risposta, tetto pieno); tutte le
1.846+ prove dell'API verdi; prova vera su PostgreSQL locale della scrittura e
della somma del mese; `prisma migrate diff` senza differenze; impronta del
banco dell'IA invariata (istruzioni non toccate).
