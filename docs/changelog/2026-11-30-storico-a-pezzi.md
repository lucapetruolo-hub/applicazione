# Richieste e lavori: lo storico si carica a pezzi

**Richiesta** (Luca, 30/11/2026, thread "Aggiungere una vista sintetica dei
lavori"): con tante righe la pagina non deve scaricare tutto; "fai già ora se
sarà utile, tanto non dà fastidio neanche ora". Segue la vista Elenco
(`2026-11-30-vista-elenco-richieste.md`, PR #511), che dentro ogni gruppo
mostra già le prime 10/20 righe con "Mostra altri".

**Decisione**:

- **Storico** = lavori finiti e fermi da più di 3 mesi (nessun movimento su
  richiesta, lead, preventivo e lavoro): richiesta rifiutata o scaduta senza
  preventivo, preventivo rifiutato o ritirato, lavoro terminato, annullato o
  cliente non presentato. Mai un lavoro con la fattura o ricevuta chiesta e
  non ancora fatta. Nel dubbio una richiesta resta tra le recenti
  (`leadHistoryWhere` in `apps/api/src/professionals/professionals.service.ts`).
- **API**: `GET /professionals/me/leads?recenti=1` dà tutto tranne lo storico;
  `GET /professionals/me/leads/storico?prima=&quanti=&richiesta=` lo dà a
  pezzi da 50 (massimo 200), dal più recente, con il numero totale e il
  cursore per il pezzo dopo; `quanti=0` dà solo il numero. Senza `recenti` la
  rotta di prima resta uguale per Oggi, Agenda e chat.
- **Richieste e lavori** chiede solo le recenti e il numero dello storico. In
  fondo, in Schede e in Elenco, la riga "N lavori finiti da più di 3 mesi ·
  Mostra 50"; con una ricerca in corso "Cerca anche lì" carica tutto lo
  storico e la ricerca guarda anche lì. Un link dalle email o dalle notifiche
  (`?open=`) verso un lavoro dello storico lo va a prendere da solo. Dopo ogni
  azione si rilegge anche lo storico già aperto (fino a 200), così un lavoro
  eliminato o riaperto non resta com'era.
- I riquadri contano quello che è caricato: lo storico si somma quando lo si
  apre.

**Verifica**: `e2e/tests/richieste-storico.spec.ts` (lavori invecchiati di
200 giorni: fuori dalla pagina tranne quello con la fattura da fare, "Mostra"
aggiorna i riquadri, ricerca con "Cerca anche lì", link diretto); passano
anche le prove di Richieste e lavori già esistenti (elimina, lavori fatti,
novità, ricerca, archiviate, schede, vista Elenco).
