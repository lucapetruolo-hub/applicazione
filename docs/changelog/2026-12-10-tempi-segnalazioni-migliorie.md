# Tempi delle segnalazioni: le migliorie della versione profonda

**Richiesta** di Luca (10/12/2026): "Effettua tutte le migliorie", "tranne
quelle che valuti con no", dalla versione profonda sui tempi delle
segnalazioni (`analisi/tempi-segnalazioni-versione-profonda.md` nella
cartella del progetto). Resta fuori solo il "no": spostare le scadenze del
professionista a Natale e Ferragosto.

**Decisione.**
- **Promemoria mai di notte** (`jobIssueReminderSendAt`): un promemoria che
  cadrebbe dopo le 20 o prima delle 8 parte alle 20 della sera prima.
  **Scadenza dell'Admin mai in un giorno non lavorativo**
  (`jobIssueWorkingDeadline`): prima una scadenza del venerdì sera, spostata
  alle 9, finiva di sabato.
- **Saldo dopo la segnalazione**: respinta, o chiusa con "Abbiamo risolto"
  senza rimborso concordato, il saldo online fermo si addebita **24 ore dopo**
  sulla carta dell'acconto (`resumeHeldBalanceAfterIssue`,
  `balanceChargeableAfterIssue`), con l'avviso al cliente (`JOB_BALANCE_DUE`
  con `afterIssue`). Accolta o con un rimborso concordato resta fermo come prima.
- **Contestazione in banca aperta: decide la banca.** `refundOnline` rifiuta il
  rimborso (Stripe lo rifiuterebbe, e uno approvato dopo darebbe i soldi due
  volte); la decisione su una segnalazione non manda il rimborso e lo scrive
  nel registro (`BANK_DISPUTE_OPEN`); in Admin → Problemi la scheda lo dice.
- **Il professionista non annulla un lavoro con una segnalazione aperta** (in
  chat o col team), né da "Annulla" né dal calendario (`CANCEL_WITH_OPEN_ISSUE`).
- **Il cliente chiude l'account con la chat aperta**: pagata sul sito la
  segnalazione passa al nostro team (`CLIENT_ACCOUNT_CLOSED`, il professionista
  ha le solite 72 ore); col pagamento diretto si chiude tra le parti. Prima la
  chat restava aperta per sempre.
- **Avviso agli admin 12 ore prima** della scadenza di una decisione o di un
  ricorso (stage `DUE_SOON`, mai di notte, `JobIssue.adminReminderKey`). **Il
  ricorso ha una scadenza: 5 giorni lavorativi** (`jobIssueAppealDueAt`), anche
  nella coda dell'Admin.
- **Promemoria al cliente** "Il professionista ti ha risposto: avete risolto?"
  3 e 7 giorni dopo la prima risposta del professionista in chat
  (`JOB_ISSUE_CLIENT_NUDGE`, argomento "Le tue segnalazioni", mai WhatsApp, mai
  di notte, `JobIssue.clientReminderKey`). La chat non scade: decisione di
  Luca, è solo un promemoria.
  Nell'email i pulsanti "Abbiamo risolto" e "Non abbiamo risolto" (seconda
  richiesta di Luca, stesso giorno) aprono la scheda con la conferma
  (`?segnalazione=<lavoro>&esito=risolto|non-risolto`, tocco contato come in
  "Tocca a te"), mai l'azione da sola: un link si apre anche per sbaglio o
  dai controlli antivirus delle caselle. Anche "Non abbiamo risolto" sul sito
  ora chiede conferma, con cosa succede dopo.
- **Etichetta "Problema segnalato"** sulla scheda del lavoro del professionista
  finché la segnalazione è aperta, non solo finché la notifica è da leggere.
- **"Fermo per la segnalazione"** nel riquadro del pagamento del cliente, al
  posto di "In attesa della tua conferma".
- **"Non si è presentato" dalla fine del primo giorno** nei lavori di più giorni.
- **Titolo della segnalazione in grafite** nella scheda del cliente: il rosso è
  solo per gli errori.
- **Numeri in Admin → Andamento** ("Segnalazioni sul lavoro", ultimi 90 giorni
  dal lancio, senza account di prova): chiuse in chat, passate al team (soglia
  30%), accolte, respinte, decise in ritardo (soglia: una), ricorsi accolti
  (soglia 20%).
- **Checklist del lancio, punto 52**: un secondo admin (Moderatore) prima del
  lancio, per i ricorsi e le assenze.
- Termini aggiornati (versione 2026-12-10, `notify: false` prima del lancio).

**Motivo.** Sono le falle trovate dalla versione profonda: promemoria e
scadenze nelle ore sbagliate, soldi fermi senza una fine, rimborsi impossibili
con la banca di mezzo, segnalazioni senza uscita, ricorsi senza scadenza.

**Verifica.** Prova dal vivo con Stripe di prova (conto collegato, addebito
diretto): segnalazione respinta, addebito fissato a 24 ore, niente dopo
un'ora, 150 € addebitati sulla carta dell'acconto dopo 24 ore ("succeeded").
Anteprime delle email nuove in `apps/api/scripts/email-preview.ts`.
 Prove a proprietà in `packages/shared/src/jobIssues.properties.test.ts`
(migliaia di orari a caso) e prove in `jobIssues.migliorie.test.ts`,
`apps/api/src/bookings/segnalazioni-migliorie.test.ts`,
`job-issue-reminders.test.ts`, `online-money.service.test.ts`. Migrazione
additiva `20261210120000_promemoria_segnalazioni`.
