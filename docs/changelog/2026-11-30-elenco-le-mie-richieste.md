# Le mie richieste: vista "Elenco" anche per il cliente

**Richiesta** (Luca, 30/11/2026, thread "Aggiungere una vista sintetica dei
lavori"): sì alla stessa vista Elenco di Richieste e lavori
(`2026-11-30-vista-elenco-richieste.md`) anche per il cliente.

**Decisione**:

- **Interruttore Schede / Elenco** nella riga di "Filtri", come per il
  professionista; di serie "Schede", scelta ricordata nel browser
  (`le-mie-richieste-vista`), apribile con `?vista=elenco`. Le pillole degli
  stati restano: un cliente ha poche richieste, i riquadri con i numeri non
  servono.
- **Gruppi** con le parole delle pillole del cliente, nell'ordine di quello
  che tocca fare: Da rispondere (preventivi arrivati, anche con una data
  proposta), Fissati (per data), In attesa di preventivo, Terminati e
  "Annullate e chiuse" (chiusi di serie, si aprono da soli con un filtro, una
  ricerca o una pillola scelta). Prime 10 righe da telefono e 20 da computer
  per gruppo, poi "Mostra altre".
- **Riga**: mestiere e prezzo; sotto professionista (o "2 preventivi"),
  quando e città. Il prezzo è quello finale, quello del lavoro o, con più
  preventivi, il più basso ("da 80 €"). "Novità" come nella scheda. Da
  computer una tabella: Richiesta, Professionista, Dove, Quando, Stato,
  Prezzo; Richiesta, Quando, Stato e Prezzo si ordinano. Niente "Colonne":
  con poche richieste bastano colonne fisse.
- **La riga apre sotto la scheda di sempre** (`GuidedRequestCard`, nessuna
  modifica): stesse azioni, stessi link dalle email (`?open=`).

**Verifica**: `e2e/tests/elenco-le-mie-richieste.spec.ts` (telefono e
computer: gruppi, Terminati chiuso e poi aperto, "2 preventivi", nome del
professionista nei Fissati, riga che apre la scheda, axe senza errori gravi,
scelta ricordata dopo il ricaricamento).
