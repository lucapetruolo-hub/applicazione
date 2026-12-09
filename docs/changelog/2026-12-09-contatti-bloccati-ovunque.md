# Contatti bloccati ovunque, IA più difesa, chiave delle foto e scadenza dei dati dei clienti

**Richiesta** (Luca, 9/12/2026, thread "Rendere il sito sicuro contro gli
abusi"): dopo il rapporto della Security Review profonda
(`analisi/security-review-profonda/rapporto.md`, cartella del progetto),
"1si 2si 3no 4non l ho capita 5si 6si 7si 8controlla i limiti di legge e si".

**Cosa c'era**:
- `chatContactKind` non vedeva numeri spezzati in modi diversi ("333/1234567",
  "333.123.45.67", "(06) 1234 5678"), cifre larghe o cerchiate, email scritte
  a parole ("mario chiocciola gmail punto com"), Telegram e Instagram.
- Nella descrizione del profilo, nel nome dell'attività, nelle prestazioni e
  nella descrizione della richiesta i contatti non erano controllati: il
  blocco della chat (CLAUDE.md §5 punto 9) si aggirava scrivendoli lì.
- Un testo con `</caso>` cambiava la proposta dell'IA dell'Admin (1 attacco
  su 9 riuscito).
- La firma delle foto Cloudinary (`media-owner.ts`) usava `JWT_SECRET`:
  cambiandolo, nessuno poteva più cancellare le proprie foto.
- Indirizzo preciso e telefono del cliente restavano nei lavori finiti per
  sempre, finché l'account era aperto.

**Decisione**:
1. Blocco più forte in `packages/shared/src/adminSignals.ts`: testo
   normalizzato (NFKC, l/I e o/O accanto alle cifre), numeri di cellulare
   (10 cifre col 3) e fissi (9-11 cifre con lo 0) anche spezzati da spazi,
   punti, trattini, barre e parentesi, togliendo prima date e orari; email a
   parole; nuovo tipo `SOCIAL` (Telegram, Instagram, Facebook, TikTok, t.me,
   m.me). Prezzi con la virgola, misure, date e orari passano. Prove in
   `chatContacts.test.ts`: 29 casi bloccati, 12 frasi normali che passano, 3
   casi lasciati di proposito (numeri tutti a parole o con una parola in
   mezzo).
2. Stesso controllo su nome dell'attività, descrizione, certificazioni,
   prestazioni e lingue del profilo (`profileTextContactMessage`) e sulla
   descrizione della richiesta (`requestTextContactMessage`), nel server e
   già nel modulo, con un messaggio che dice cosa togliere e perché.
3. Segnale "stessa rete" sulle recensioni: NO di Luca, non riproporlo.
4. Azioni di GitHub fissate per impronta (Luca "si" dopo la spiegazione):
   ogni `uses:` dei workflow punta al commit esatto, con la versione in
   commento; Dependabot (`github-actions`, una volta al mese) le aggiorna.
   Permessi minimi: `contents: read` anche in `ci.yml` e `zod.yml`,
   `security-events: write` solo nei job che caricano gli avvisi,
   `persist-credentials: false` in ogni checkout. zizmor: resta solo
   `workflow_run` in `ramo-principale.yml`, voluto (non scarica il codice,
   `permissions: {}` in cima).
5. `promptSafe` (`apps/api/src/common/prompt-safe.ts`) toglie `<` e `>` dai
   testi degli utenti prima di metterli fra i segni dell'IA (Admin, mestieri,
   bacheca, il sito impara). Attacchi: 9 su 9 respinti
   (`analisi/admin-automatico/banco/attacchi-ia.cjs`). Riga in
   `docs/banco-ia/esiti.md`.
6. Quattro regole Semgrep nostre in `.semgrep/regole-del-sito.yml`, accese in
   `security.yml`: cancellazioni Cloudinary solo dal servizio, niente SQL
   grezzo non sicuro, niente rimandi senza controllo, niente testo
   dell'utente nel prompt senza `promptSafe`.
7. La firma delle foto usa `FISCAL_DATA_KEY` (la chiave dedicata, già usata
   per le impronte delle email): le foto firmate con `JWT_SECRET` restano
   riconosciute. Le impronte delle email usavano già la chiave dedicata.
8. Limiti di legge controllati: garanzia di 2 anni sui lavori (art. 1667
   c.c.; art. 133 Codice del consumo), contestazioni con carta fino a circa
   540 giorni. Ogni notte (`AccountClosuresService.clearOldClientContacts`)
   si tolgono indirizzo preciso, telefono e nome di chi apre la porta dai
   lavori finiti da **26 mesi** e dalle richieste ferme da allora, mai con
   una segnalazione aperta; restano città, CAP, descrizione, date e importi.
   I messaggi di "Contatti" si cancellano dopo **24 mesi**. Costanti in
   `packages/shared/src/accountRetention.ts`, righe nuove in Privacy punto 5,
   domanda A56 per l'avvocato. Alla chiusura dell'account si cancella anche
   l'indirizzo di casa salvato nell'account (la Privacy lo prometteva già).
9. Bacheca "Lavori cercati" (miglioria, "1si" di Luca): titolo e riassunto
   scritti dall'IA passano anche da `chatContactKind` (`boardTextIsClean`).
10. Vecchia lista d'attesa "avvisami quando apre" (Luca "si"): nessuna pagina
    la raccoglieva più, restava aperto `POST /waitlist` senza account. Tolto
    (modulo, schema e metodo del client); la tabella e la vista in Admin
    restano finché non c'è una migrazione a parte.

**Verifica**: prove di shared (371) e dell'API verdi, nuove prove per
`media-owner` e per la scadenza dei contatti, `node
scripts/controlla-banco-ia.mjs` in ordine, Semgrep con le regole nuove senza
avvisi, tipi di API e sito a posto, lint del sito a posto.
