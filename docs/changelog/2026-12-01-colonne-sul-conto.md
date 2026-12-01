# Colonne dell'Elenco salvate sull'account (01/12/2026)

**Richiesta di Luca**: alla mia proposta di lasciare le colonne solo nel
browser ("perché non farlo?"): le colonne scelte, l'ordine e le larghezze
dell'Elenco di "Richieste e lavori" devono restare uguali su ogni computer.

**Decisione**:
- Campo `User.requestListLayout` (JSON, migrazione
  `20261201160000_colonne_sul_conto`, solo additiva), validato da
  `requestListLayoutSchema` in `packages/shared` (chiavi corte in minuscolo,
  al massimo 30, larghezze tra 3 e 200 come pesi, non pixel).
- Stesso indirizzo delle altre preferenze dell'interfaccia,
  `PATCH /auth/me/preferences`: ora ogni campo è facoltativo e si cambia solo
  ciò che arriva (menu laterale e colonne non si sovrascrivono a vicenda).
  `GET /auth/me` restituisce `requestListLayout`.
- Il sito cambia subito la tabella e il browser, e salva sull'account 0,7 s
  dopo l'ultimo clic o trascinamento (un solo invio per trascinamento).
  All'apertura vince quello che c'è sull'account; se l'account non ha ancora
  nulla e il browser sì (scelta fatta prima di questa modifica), si copia sul
  conto. "Ripristina" svuota anche l'account (`null`). Senza rete resta il
  browser come riserva.
- Le larghezze sono pesi relativi, quindi vanno bene anche su schermi di
  larghezza diversa.

**Verifica**: `pnpm lint`, typecheck, test dell'API (1904), e2e
`vista-elenco-richieste.spec.ts` (3/3) con un passo nuovo: colonne sul
database, browser svuotato e ricaricato, tabella ritrovata uguale;
"Ripristina" porta il campo a `null`.

**Aggiunte nella stessa PR**: nel PDF "Scarica i tuoi dati" il campo resta
fuori (è tecnico, come le preferenze di notifica; resta nel JSON); prova a
mano su iPad e su un secondo computer nel punto 46 della checklist di lancio.
