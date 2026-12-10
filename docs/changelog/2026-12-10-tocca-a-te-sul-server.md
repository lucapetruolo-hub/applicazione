# 10/12/2026 — "Tocca a te" contato sul server

**Richiesta** (Luca, thread "Riportare in piedi il sito", 10/12): "Effettua le
due migliorie e unisci ogni volta che lo ritieni". Prima miglioria: calcolare
sul server il numero del pallino su "Richieste" e mandare al sito solo quello.

**Prima**: su ogni pagina dell'area cliente (tranne Le mie richieste) il sito
scaricava tutte le richieste, tutti i lavori e le chat in attesa
(`/guided-requests/me`, `/bookings/me`, `/guided-requests/chat-threads/awaiting-my-reply`)
e faceva `clientToDos` sul telefono, solo per mostrare un pallino.

**Decisione**: nuova rotta `GET /client-to-do/count` (`apps/api/src/client-to-do/`),
con il login, che usa gli stessi tre elenchi del sito, li passa dallo stesso
JSON che riceverebbe il sito e fa lo stesso `clientToDos` di
`packages/shared`: il numero è per forza uguale a quello del riquadro.
Risponde solo `{ count }`. Se le chat non rispondono conta il resto, come la
pagina. `apps/web/src/lib/clientToDoCount.ts` chiama solo questa rotta, con
la stessa regola dei 2 minuti; Le mie richieste continua a scrivere il numero da sé.

**Motivo**: meno dati scaricati e meno calcolo sul telefono a ogni pagina;
l'ora italiana del calcolo è fissa (`wallClockNow`), quindi il server dà lo
stesso risultato del telefono.

**Verifica**: test `client-to-do.test.ts` (conto con preventivi e chat, e
senza chat); dal vivo con il cliente delle prove e2e: nuova rotta 4, vecchio
calcolo 4; senza login 401; voce in `access-policy.mjs`.
