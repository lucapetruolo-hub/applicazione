# Mestiere nuovo "Antennista" (16/12/2026)

**Richiesta di Luca:** stesso studio dei mestieri che non copriamo
(`analisi/mestieri-mancanti-italia.md` nella cartella del progetto) e stesso
"ok" del 15/12 di Infissi e serramenti: mestiere nuovo Antennista, con dentro
antifurto e videosorveglianza. Ordine delle PR scelto da Luca: prima Antennista,
poi "Falegname e parquet" con le stufe, poi nomi e prestazioni.
Nella stessa PR la regola del nome intero di "Cerca il tuo lavoro" ("1 sì" di
Luca del 16/12, docs/changelog/2026-12-15-cerca-il-tuo-lavoro.md).

## Perché un mestiere a sé

- Su ProntoPro l'antennista ha 11.746 clienti l'anno e 4.205 professionisti,
  quasi quanto l'elettricista (13.956); il fabbro, mestiere nostro, ne ha circa
  3.000. Su Google "antennista" ha 1.000-10.000 ricerche al mese.
- Fino a oggi erano due lavori "fuori servizio" (`antennista`, `antifurto`):
  il cliente poteva solo lasciare una richiesta in attesa.
- Abilitazione: lettera b del DM 37/2008 (impianti elettronici), la stessa
  che già vede l'elettricista.

## Cosa cambia

- `PROFESSIONAL_CATEGORIES`: `antennista`, "Antennista", icona `antenna`,
  specializzazioni "Antenne e parabole", "Antifurto e allarmi",
  "Videosorveglianza"; 8 prestazioni suggerite (antenna, puntamento, parabola,
  impianto centralizzato, presa TV, antifurto, manutenzione antifurto,
  telecamere) con le loro varianti in `serviceNames.ts`.
- Dizionario (`problemMatch.ts`): antenne, parabole, prese TV, segnale →
  Antennista; antifurto, allarme, sirena, videosorveglianza, DVR/NVR →
  Antennista; telecamere con peso più basso; **citofono e videocitofono restano
  all'elettricista**; rilevatori di fumo e di gas: Elettricista, così l'"allarme
  fumo" non va sicuro all'antennista e decide l'IA. Nomi del mestiere
  (`TRADE_NAMES`): antennista, installatore di antenne, antifurto, allarmi,
  videosorveglianza, telecamere.
- Istruzioni dell'IA: una riga nei "Casi frequenti" (antenne, parabole, prese
  TV, antifurto, allarmi, telecamere = antennista; citofono e videocitofono =
  elettricista); antenne e allarmi tolti dai lavori fuori servizio. L'IA non può
  più rispondere `antennista` o `antifurto` come fuori servizio
  (`ACTIVE_OUT_OF_SERVICE`). Banco rifatto, vedi sotto.
- "Cerca il tuo lavoro": altri nomi (installatore di antenne, di antifurto, di
  allarmi, di impianti di sicurezza, di videosorveglianza) e le descrizioni
  ATECO degli impianti elettronici e dei sistemi di allarme.
- Iscrizione: scegliendo Elettricista compare la riga "Installi anche antenne,
  antifurto o telecamere?" con "Aggiungi" (`CATEGORY_COMPANIONS`).
- Menu "Casa e impianti" accanto all'elettricista; icona a pettine e colore
  bronzo `#ECE8DA` / `#565031` (contrasto 6,6:1); domande SEO; frasi d'esempio
  (normale e urgente); promemoria "riprenota" a un anno (manutenzione
  dell'antifurto); codice attività per Stripe 1731 (impianti elettrici); due
  copertine del profilo fatte con l'IA di Figma, come le altre.
- Foto della scheda: antenna e parabola su un tetto di Bergamo
  (pexels.com/photo/36980321), scelta di Luca al secondo giro di proposte: su
  Pexels non ci sono antennisti al lavoro su una casa. 87 KB a 1024 px, nella
  media delle altre schede (elettricista 101 KB).
- Banco delle frasi (`banco-problemi.csv` nel repo e `frasi-banco-completo.csv`
  nella cartella del progetto): 7 frasi su antenne e allarmi passano da "fuori
  servizio" ad Antennista (i due allarmi con Elettricista come secondo).

## Le richieste in attesa di prima (miglioria 5 scelta da Luca)

Il tipo `ProblemOutOfService` tiene `antennista` e `antifurto`, così le
richieste già salvate restano leggibili, senza migrazione del database.
`OUT_OF_SERVICE_NOW_CATEGORY` dice che ora sono il mestiere Antennista:

- una richiesta in attesa di antenne o antifurto arriva a chi sceglie il
  mestiere Antennista anche se non ha ancora scritto le parole giuste nelle
  prestazioni (`matchProfileToWaitingTrades`), e quando arriva prende la
  categoria Antennista;
- in "Lavori cercati" la scheda sta sotto Antennista e "Rispondi" basta averlo
  scelto (`boardTradeOf`, `boardReplyProblem`);
- le pagine "Lavora con noi" e la bacheca mostrano solo i lavori fuori servizio
  rimasti (`OPEN_WAITING_TRADE_KEYS`); `/lavora-con-noi/antifurto` porta con un
  308 a `/lavora-con-noi/antennista`;
- un vecchio link `/preventivo?attesaChiave=antennista` (o `antifurto`) apre la
  richiesta normale ad Antennista, e se arriva lo stesso all'API diventa una
  richiesta normale a quel mestiere.

Le richieste nuove su antenne e allarmi sono richieste normali di categoria, che
già arrivano da sole a chi si iscrive dopo (`matchProfileToOpenRequests`).

## Verifica

- Prove nuove che falliscono senza la correzione: richiesta in attesa che
  arriva a chi ha scelto Antennista senza prestazioni (`waiting-trade.test.ts`),
  "Rispondi" in bacheca con il solo mestiere e scheda di un antifurto sotto
  Antennista (`board-rules.test.ts`), vecchio link che diventa richiesta ad
  Antennista (`chosen-professionals.test.ts`), dizionario
  (`problemMatch.test.ts`), nome intero davanti (`tradeSearch.test.ts`).
- Prova nel browser `richiesta-in-attesa.spec.ts` spostata su Spurghi (lavoro
  ancora fuori servizio) più il vecchio link di antenne: 9 su 9 in locale.
- Tutto: shared 431 prove, API 2.205, tipi e lint di sito, API e ui.
- Foto da telefono e da computer nella cartella del progetto
  (`anteprime/mestiere-antennista/`).
- Banco dell'IA: vedi `docs/banco-ia/esiti.md`, riga del 16/12/2026.

## Cosa resta

- Controllo TinEye della foto della scheda (dal server non si apre: si fa dal
  browser sul Mac di Luca).
- Domanda A59 per l'avvocato sulla videosorveglianza (già nell'elenco delle
  domande).

## Prova dell'Admin "Approva, No mai e Riproponi"

Con un mestiere in più senza frase d'esempio (Antennista), al "Riproponi" la
frase della Babysitter tornava in Da approvare ma sesta, dopo le 5 che si
vedono. La prova (`admin-proposte.spec.ts`) ora dà alla Babysitter qualche
ricerca, come un mestiere cercato davvero, così torna tra le prime 5 a
prescindere da quanti mestieri nuovi arriveranno. Fallisce senza la modifica
(provato in locale).
