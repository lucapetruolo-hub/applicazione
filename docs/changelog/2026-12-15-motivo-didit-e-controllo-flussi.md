# Verifica che non parte: il motivo di Didit e il controllo dei flussi (15/12/2026)

**Richiesta (Luca, 15/12/2026)**: nella prova del controllo a mano la pagina
diceva "Il servizio di verifica non risponde"; nei log di Render c'era solo
"Didit /session/: risposta 400". Luca ha detto sì a "salvare il motivo che
scrive Didit nei log e nel registro azioni" e a "un controllo all'avvio
dell'API che i due flussi esistano in Didit, con un avviso in Admin".

**Cosa cambia**
- Errore di Didit: oltre al numero si salva il motivo che scrive (`detail`,
  oppure "campo: messaggio"), corto e senza i valori mandati
  (`diditErrorDetail` in `didit.provider.ts`). Va nei log e, quando la
  verifica resta in attesa, nel registro azioni dell'Admin.
- Controllo dei flussi `DIDIT_WORKFLOW_ID` e `DIDIT_MANUAL_WORKFLOW_ID` con
  `GET /v3/workflows/` di Didit: il flusso deve esistere nell'app della chiave
  ed essere pubblicato. Dice anche se è stato messo l'ID di una sola versione
  (`uuid`) al posto dell'ID del flusso (`workflow_id`). Gira 30 secondi dopo
  ogni avvio dell'API (quindi dopo ogni deploy o variabile cambiata) e nel
  controllo della notte: nuovo controllo del sito `IDENTITY_FLOWS`, "La
  verifica dell'identità si può avviare", in Admin › Sito e in Da fare se non
  va, con il motivo in "Per il tecnico".
- Finto Didit delle prove: risponde anche all'elenco dei flussi.

**Verifica**: prove in `identity-verification.test.ts` (motivo dell'errore,
flussi pubblicati, bozza, ID di versione, flusso che non c'è, più pagine,
motivo nel registro azioni) e `site-health.test.ts`.
