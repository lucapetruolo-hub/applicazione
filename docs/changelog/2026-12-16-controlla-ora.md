# "Controlla ora" in Admin › Sito (16/12/2026)

**Richiesta (Luca, 16/12/2026)**: "Effettua miglioria" (pulsante "Controlla
ora" proposto dopo la PR 673) e "spiega anche cosa fa quel pulsante in admin
in modo che tutti possono farlo".

**Decisione**: in Admin › Sito, accanto a "Controllo della notte", il pulsante
"Controlla ora" rifà subito gli stessi controlli della notte
(`SiteHealthService.checkNow`, `POST /admin/site-health/check-now`, solo super
admin, al massimo 3 volte al minuto). Sotto, una riga spiega quando usarlo e
"Scopri di più" spiega cosa fa: legge soltanto, non cambia niente sul sito;
se il problema è risolto la riga diventa «Va bene» ed esce da Da fare; una
modifica su Render vale solo dopo il nuovo avvio. L'esito ("va tutto bene" o
"N cose non vanno ancora") compare sotto il pulsante ed è letto dai lettori
di schermo. Ogni pressione resta nel registro azioni.

**Motivo**: dopo una correzione (per esempio l'ID di un flusso Didit) prima
bisognava aspettare il riavvio dell'API o la notte per sapere se era a posto.

**Verifica**: prova in `site-health.test.ts` (esito salvato, reso alla pagina
e scritto nel registro azioni) ed e2e `e2e/verifica/controlla-ora.spec.ts` (pulsante, "Scopri di più", esito, riga della verifica "Va bene"); foto da telefono e computer.

**Aggiunte dello stesso giorno (Luca, 16/12/2026)**
- "Scrivi anche quali sono i controlli che effettua": sotto il nome di ogni
  controllo c'è una riga che dice cosa guarda (`SITE_CHECK_HELP` in
  `packages/shared/src/siteHealth.ts`).
- Il controllo dei flussi della verifica, quando un flusso non va, elenca in
  "Per il tecnico" i flussi che la chiave vede davvero (nome, ID, stato),
  così l'ID giusto si copia da lì (`workflowsSeen` in `didit.provider.ts`).
  Motivo: dal vivo l'ID del controllo a mano era pubblicato nella console ma
  la chiave su Render non lo vedeva, e dalla console non si capiva quale
  flusso vedesse la chiave.
