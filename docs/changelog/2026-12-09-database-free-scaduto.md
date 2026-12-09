# Database gratuito scaduto: sito fermo dal 05/12 al 09/12/2026

**Richiesta** (Luca, 09/12/2026): "Dobbiamo riportare in piedi il sito".

**Causa**: il Postgres Free di Render (`professionisti-db-eu`) è scaduto dopo
30 giorni e non era stato rifatto il 05/12. Sito Vercel e `/health` dell'API
rispondevano, ma `/health/db` dava 503 "non risponde" e ogni pagina che legge
dati dava 500. Il controllo `.github/workflows/uptime.yml` era rosso dal 05/12
e ha mandato l'email di GitHub, che però non è stata vista.

**Decisione**: Luca ha rifatto il database Free (versione 18, l'ultima
supportata da Prisma 6) e ha messo la nuova Internal URL in `DATABASE_URL`.
Il piano Basic si fa dopo la nascita della società (decisione di Luca del
09/12: i costi li paga la società). Promemoria il 05/01/2027 per la scadenza
dell'08/01/2027; passi aggiornati in `docs/ops/protezione-account.md`.

**Verifica**: alle 10:55 UTC `/health/db` → `{"status":"ok","database":"ok"}`,
`/professionals/category-counts` 200, home e `/cerca` 200.

**In più**: osv-scanner era rosso anche su `main` dal 07/12 per un avviso nuovo
su minimatch (GHSA-3924-r96c-gp9w, corretto in 11.0.10): override in
`pnpm-workspace.yaml` portato da 11.0.8 a 11.0.10, solo versione di correzione.

## Registrazione con Google: "Accesso con Google scaduto" dopo la casella

**Richiesta** (Luca, 09/12/2026, da iPhone, registrazione da professionista
con Google sul database nuovo): dopo aver spuntato la casella nella finestra
"Prima di continuare" e premuto "Accetta e continua" usciva "Accesso con
Google scaduto. Riprova.".

**Causa**: il `nonce` di Google (vale una volta sola, controllo dell'08/11)
si consumava all'inizio di `verifyGoogleToken`. La prima chiamata, senza
consenso, tornava indietro con "Devi accettare..." ma il `nonce` era già
bruciato; la finestra ripete la chiamata con lo stesso token e veniva
rifiutata. Succedeva a ogni nuovo iscritto con Google che non aveva spuntato
la casella del modulo prima di premere il pulsante di Google.

**Correzione**: `checkGoogleNonce` controlla il `nonce` subito (un token
estraneo resta rifiutato prima di leggere il database), `redeemGoogleNonce`
lo consuma solo quando l'accesso o la creazione partono davvero, dopo i
controlli di consenso, tipo e categorie. Lo stesso token resta valido una
volta sola.

**Verifica**: test nuovo in `apps/api/src/auth/google-name.test.ts` (consenso
mancante → stesso token crea l'account → terzo uso rifiutato); 107 test di
`src/auth/` verdi.

## Migliorie approvate da Luca (09/12/2026, pomeriggio)

**Richiesta**: "sì" alle tre migliorie proposte nel thread.

1. **`nonce` di Google già usati nel database**: tabella `used_google_nonces`
   (migrazione `20261209120000_nonce_google_usati`, solo additiva). Prima
   stavano in memoria: si perdevano a ogni riavvio dell'API e non valevano tra
   più copie (regola "niente stato solo in memoria" di CLAUDE.md §2). L'uso è
   un solo `INSERT` sulla chiave: due richieste con lo stesso `nonce` non
   passano entrambe. Quelli scaduti si tolgono a ogni nuovo uso.
2. **Note su Render corrette**: `render.yaml`, skill `deploy-ops` e
   `checklist-lancio` dicevano "Basic-256mb, non scade"; il database è Free
   dal 16/11, con scadenza e sintomi scritti.
3. **Prova notturna**: primo passo "Database del sito" su `/health/db`, con
   un errore che dice cosa fare (`.github/workflows/notte.yml`).

**Verifica**: `src/auth/` 109 test verdi (nuovi: già usato resta usato per
un'altra copia, il controllo non consuma, gli scaduti si tolgono); tsc dell'API
pulito.

## "Annulla" nella finestra del consenso lasciava la casella spuntata

**Richiesta** (Luca, 09/12/2026): con un account Google non registrato si apre
la finestra "Prima di continuare"; spuntata la casella e premuto "Annulla", al
tocco successivo su Google l'account si creava senza chiedere più nulla.

**Causa**: finestra e modulo usano la stessa casella; "Annulla" chiudeva la
finestra ma la lasciava spuntata. **Correzione**: "Annulla" la riporta vuota
(la finestra si apre solo quando era vuota), così il tocco successivo chiede di
nuovo il consenso.
