# Scadenze di chat, foto e altri dati (23/12/2026)

**Richiesta di Luca** (23/12/2026): sì al punto 10 dei cambi legali. La legge non dà
numeri, chiede un motivo per ogni durata (GDPR art. 5.1.e). Risposte A21, A22, A40 in
`analisi/risposte-avvocato-2026-12-22.md`: letture di Claude, non un parere firmato.

**Cosa cambia**
- **Chat, foto e video** di richieste e lavori: 26 mesi dalla fine del lavoro, o
  dall'ultimo messaggio se non c'è stato un lavoro. Prima restavano per sempre. Si
  cancellano dal database e da Cloudinary (`JobContentRetentionService`, ogni notte).
  Restano richiesta, preventivo, importi e recensione con le sue foto.
- Mai con una segnalazione, un reclamo, un ricorso o una contestazione in banca aperti.
- Se Cloudinary non risponde gli indirizzi restano e si riprova la notte dopo.
- **Impronta dell'email** di un account chiuso senza lavori né pagamenti: 24 mesi
  invece di 10 anni. I 10 anni restano per chi ne ha avuti.
- **Richiesta eliminata dal cliente ma segnalata**: 12 mesi dalla decisione. Prima
  restava per sempre (decisione di prima, superata da questo sì).
- Aggiornati Privacy (punto 5), Problemi e rimborsi, Admin "Richieste eliminate" e
  registro dei trattamenti.

**Fatto notare**: l'età non si legge da `updatedAt`, che la pulizia dei contatti (anche
lei a 26 mesi) sposta in avanti: la chat sarebbe rimasta altri 26 mesi.

**Trovato con la prova alla cieca** (due lettori sulle righe della Privacy):
- la richiesta eliminata si cancellava dal database ma **foto e video restavano su
  Cloudinary**: ora si cancellano anche quelli, e se Cloudinary non risponde si riprova;
- chi sceglie più mestieri crea più richieste con **le stesse foto**: una foto si
  cancella solo quando non serve più a nessuna (`requestPhotosNotShared`);
- la Privacy diceva che l'impronta dell'email serve "solo" alle contestazioni, ma Admin la
  usa anche per riconoscere chi si iscrive di nuovo: ora è scritto. "Impronta" si leggeva
  come quella del dito: ora "Codice al posto dell'email".

**Verifica**: `job-content-retention.service.test.ts`,
`account-closures.service.test.ts`, `guided-request-delete.test.ts` e una prova sul
database vero di prova con lavori vecchi, recenti, contestati e segnalati.
