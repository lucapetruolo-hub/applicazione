# Registro dei trattamenti aggiornato, fornitori controllati in CI, archivio dei testi legali

**Richiesta** (Luca, 2/12/2026, thread "Studiare le sentenze utili per il
sito"): sì alle tre migliorie proposte nella "seconda versione più profonda"
(aggiungere i servizi mancanti al registro, controllo automatico che ogni
servizio nuovo nel codice stia nel registro e nella Privacy, copia del testo di
Termini e Privacy a ogni nuova data), "controlla dopo aver seguito il prompt
riscritto se servono ancora". L'ispezione simulata AGCM/Garante dello stesso
giorno (analisi/ispezione-simulata-2026-12-02.md nei file del progetto) ha
confermato che servono, e più del previsto.

**Decisione**:
- `docs/registro-trattamenti.md`:
  - nuovi trattamenti: intelligenza artificiale (§9-ter), chat (§9-quater),
    pagamenti online e contestazioni (§9-quinquies), fatture, SdI e DAC7
    (§9-sexies), agenda, calendario ed entrate e uscite (§9-septies),
    sicurezza, conteggi e copie del database (§9-octies);
  - fornitori nuovi nell'elenco dei responsabili: Anthropic, OpenRouter,
    Cloudflare (Turnstile), Open-Meteo (spento) e Backblaze B2 (non ancora
    acceso);
  - Render a Francoforte (prima scritto "USA"), Google Routes aggiunto,
    Openapi anche per lo SdI, Didit con DPA, cancellazione a 30 giorni e
    console sistemata.
- `scripts/controlla-fornitori.mjs` (CI, job `changelog`): legge gli
  indirizzi `https://` e i pacchetti dei servizi esterni in `apps/api/src` e
  `apps/web/src`, test esclusi. Ogni servizio deve essere in `FORNITORI` e
  ogni fornitore nominato nel registro e nella Privacy; endoflife.date è
  escluso dalla Privacy perché non riceve dati personali, con il motivo
  scritto. Un indirizzo nuovo che non è un fornitore né un semplice link
  (`IGNORATI`) fa diventare rossa la CI. Senza il registro aggiornato, il
  primo giro trovava proprio Anthropic, OpenRouter, Cloudflare e Open-Meteo.
- `apps/web/scripts/archivia-testi-legali.mjs`: con `--scrivi`, dopo la build
  del sito, copia il testo di /termini e /privacy in
  `docs/legale/versioni/<pagina>-<AAAA-MM-GG>.md`, con la data di "Ultimo
  aggiornamento". Senza argomenti (CI) controlla che la copia della data
  attuale esista. Prime copie: Termini del 26/11/2026, Privacy del 2/12/2026.

**Motivo**: il registro (art. 30 GDPR) è il primo documento che il Garante
chiede, e quello che dice deve essere vero rispetto al codice (art. 5.2,
responsabilizzazione). All'iscrizione salviamo la data dei Termini accettati
(`User.legalConsentVersion`): con l'archivio, il testo di quella data si legge
subito, senza ricostruirlo da git.

**Verifica**: `node scripts/controlla-fornitori.mjs` rosso prima
dell'aggiornamento del registro (4 fornitori mancanti), verde dopo;
`node apps/web/scripts/archivia-testi-legali.mjs` rosso senza le copie, verde
dopo `--scrivi` sul sito costruito in locale.
