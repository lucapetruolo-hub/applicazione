# Numeri lunghi non più presi per un telefono, vista della lista d'attesa tolta

**Richiesta** (Luca, 9/12/2026, thread "Rendere il sito sicuro contro gli
abusi"): dopo `2026-12-09-contatti-bloccati-ovunque.md`, "si" a due
migliorie: lasciar passare i numeri di 13 cifre o più che non sembrano un
telefono, e togliere la lista d'attesa anche dall'Admin.

**Cosa c'era**: da 9 cifre di fila il testo era sempre un "telefono". Ora che
il controllo vale anche per la descrizione della richiesta, una matricola
della caldaia, un codice d'ordine o di errore la fermavano (le prove e2e con
`Date.now()` nella descrizione lo hanno mostrato). La lista d'attesa non si
riempiva più (`POST /waitlist` tolto nella stessa giornata) ma l'API aveva
ancora l'elenco, il CSV e il conteggio per l'Admin, senza nessuna pagina che
li usasse.

**Decisione**:
- `looksLikePhoneRun` in `packages/shared/src/adminSignals.ts`: da 9 a 12
  cifre resta un telefono; da 13 in su passa solo se è tutto attaccato e non
  inizia con 3 o 0 (cellulare, fisso, 39, 0039). Con spazi o trattini in
  mezzo resta un telefono: "333 1234567 000" nasconderebbe un cellulare.
- Tolti `GET /admin/waitlist`, `GET /admin/waitlist/export.csv`, il numero
  `waitlist` delle statistiche Admin e `adminListWaitlist` del client.
- La tabella `waitlist_signups` si toglie con una migrazione in una PR a
  parte, almeno un deploy dopo questa (regola delle migrazioni additive,
  `packages/database/CLAUDE.md`).

**Verifica**: prove di `chatContacts.test.ts` con 4 numeri lunghi che
nascondono un cellulare (bloccati) e 3 matricole o codici (passano).

**Seconda PR (stesso giorno, dopo il deploy di #584)**: migrazione
`20261209200000_lista_attesa_tolta` con `DROP TABLE "waitlist_signups"` e
modello `WaitlistSignup` tolto dallo schema. La tabella era vuota: database
rifatto il 9/12 e nessuna pagina la riempiva.
