# Elenco: colonna "Documenti" e tabella più larga

**Richiesta** (Luca, 01/12/2026, thread "Aggiungere una vista sintetica dei
lavori"): "una colonna dove cliccando può scaricare i documenti se sono
presenti, si clicca e seleziona subito il documento che vuole scaricare",
"sia cliente che pro"; poi "che le righe delle colonne prendano più spazio in
orizzontale visto che sono tanti dati".

**Decisione**:

- Nella vista Elenco di Richieste e lavori (professionista: colonna
  facoltativa in "Colonne", accesa di serie) e di Le mie richieste (cliente:
  colonna fissa) c'è "Documenti": un pulsante con l'icona apre una tendina con
  i documenti già pronti, un tocco scarica il PDF (`DocumentsMenu.tsx`).
- Stessi documenti e stesse regole della finestra "Documenti" della scheda
  (`JobDocumentsModal`): preventivo, copia di cortesia (per il professionista
  si apre la pagina), fatture, avviso di trattenuta ed estratti del mese per il
  professionista, riepilogo dei pagamenti per il cliente. I documenti del
  lavoro si chiedono al server solo quando si apre la tendina, così l'elenco
  resta leggero. Senza preventivo né lavoro la cella mostra "—".
- La tendina è fissata allo schermo e messa in fondo alla pagina (i gruppi
  tagliano quello che esce dai bordi), si apre in su vicino al fondo, si chiude
  con Esc, toccando fuori o scorrendo la pagina.
- In vista Elenco la pagina si allarga fino a 1600 px (prima 1180) sia per il
  professionista sia per il cliente; le Schede restano a 1180 px, più comode da
  leggere.

- **Pallino sul documento nuovo** (Luca, 01/12/2026: "sì" alla miglioria
  proposta): per il cliente, quando la copia del documento del professionista
  (ricevuta) è pronta e lui non l'ha ancora scaricata, o il professionista l'ha
  riscaricata dopo, sul pulsante c'è un pallino verde e nella tendina la voce
  ha "Nuovo". Scaricata la copia (dalla colonna o dalla finestra "Documenti"),
  il pallino se ne va, su ogni dispositivo: lo ricorda il server
  (`CourtesyDocument.clientDownloadedAt`, migrazione additiva, campo
  `newDocument` di `GET /bookings/me`). Verde e non rosso: è una buona
  notizia, il rosso resta per errori e "da chiudere". Per il professionista
  niente pallino: i suoi documenti (fatture nostre ed estratti) sono del mese,
  non di un lavoro, e li trova in Documenti.

**Verifica**: `e2e/tests/vista-elenco-richieste.spec.ts` e
`e2e/tests/elenco-le-mie-richieste.spec.ts` (da computer: apre la tendina,
scarica il preventivo in PDF, Esc la chiude; per il cliente pallino sulla
ricevuta nuova, che sparisce dopo averla scaricata e resta segnata nel
database); passa anche
`richieste-storico.spec.ts`.
