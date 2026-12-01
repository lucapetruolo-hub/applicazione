# Elenco: "Scarica in Excel" per il professionista

**Richiesta** (Luca, 01/12/2026, thread "Aggiungere una vista sintetica dei
lavori"): "sì Excel" alla proposta di scaricare l'elenco con le colonne
scelte, utile per chi lo passa al commercialista o tiene i conti a parte.

**Decisione**:

- Accanto a "Colonne", da computer, il pulsante "Scarica in Excel": un CSV col
  punto e virgola come gli altri Excel del sito (si apre in Excel, Numbers e
  Google Fogli), `richieste-e-lavori-AAAA-MM-GG.csv`.
- Dentro: le righe caricate nella pagina, gruppo per gruppo (prima colonna
  "Gruppo") e nell'ordine scelto, con le colonne che si vedono, tranne
  "Documenti" che è un pulsante. Lo storico entra solo se è stato aperto con
  "Mostra". Ogni testo passa da `csvCell`, che toglie le formule (E2-06).
- "Ultimo aggiornamento" dice chi ha scritto, mai il testo dei messaggi, come
  nella tabella. Nessun dato in più di quelli che si vedono (niente telefono o
  email del cliente).
- Il cliente no: ha pochi lavori e nessun commercialista a cui passarli.

**Verifica**: `e2e/tests/vista-elenco-richieste.spec.ts` (nome del file,
intestazione con le colonne scelte, senza "Documenti", messaggio del cliente
senza il testo).
