# Cambiare data e ora con "Modifica" prima del preventivo

**Richiesta** (Luca, 01/12/2026): "quando il cliente clicca su modifica su una
richiesta preventivo ad un professionista e non ha ricevuto ancora un
preventivo però ha selezionato già una fascia data/ora non può modificare la
data e ora?". Era così: "Modifica" apriva descrizione, città, indirizzo,
destinatario e foto. L'orario restava in sola lettura e il server lo
ignorava. Per cambiarlo bisognava eliminare la richiesta e rifarla.

**Decisione** (tutte le voci scelte da Luca):
- **Cliente, in "Modifica"**: la stessa scheda "data scelta dall'agenda" con
  "Cambia" del modulo della richiesta, che apre lo stesso elenco a settimane
  con "Nessuna preferenza". Il componente è in comune,
  `apps/web/src/components/RequestSlotChoice.tsx`, usato dal modulo e da
  "Modifica". Vale solo per la richiesta a un professionista e solo finché
  non arriva il preventivo, come il resto della modifica. Se la richiesta era
  senza data e il professionista ha orari liberi, la data si può aggiungere.
  L'orario già scelto resta sceglibile anche se occupa l'unico posto.
- **Server** (`GuidedRequestsService.update`): `preferredDate` e
  `preferredTimeSlot` facoltativi (assenti = invariati, `null` = nessuna
  preferenza). Stessi controlli dell'invio (`resolveGenericSlot`: fascia
  vera, non passata, nella modalità della richiesta). Il conteggio dei posti
  si rifà dentro una transazione Serializable senza contare questa
  richiesta. La vecchia fascia si libera subito. "Quando ti serve?" segue il
  giorno nuovo, tranne per le richieste urgenti.
- **Professionista**: in cronologia "Il cliente ha cambiato l'orario: da gio
  3 dic, 09:00–10:00 a sab 5 dic, 15:00–16:00." e cosa altro è cambiato
  (descrizione, foto, indirizzo) al posto di "ha modificato i dettagli".
  Avvisi nuovi `REQUEST_SLOT_CHANGED` ("Orario cambiato") e `REQUEST_EDITED`
  ("Richiesta modificata"), voce "Richieste modificate" nelle preferenze di
  notifica, testi in `packages/shared/src/requestEdit.ts`. L'etichetta resta
  "Nuovo" se il professionista non aveva mai aperto la richiesta. Niente
  WhatsApp (nessun modello nuovo da far approvare a Meta).
- **Troppi avvisi**: nella campanella resta solo l'ultimo cambio della stessa
  richiesta. L'email parte al massimo una ogni 30 minuti per richiesta
  (`REQUEST_EDIT_EMAIL_GAP_MINUTES`, opzione `noEmail` di `notify`).
- **Modulo del preventivo aperto**: se il cliente cambia orario mentre il
  professionista lo sta compilando, compare "Il cliente ha appena cambiato
  l'orario: ora chiede …". Il pallino "chiesto dal cliente" passa
  sull'orario nuovo, e anche la scelta se era su quello vecchio.
- **Orario passato senza preventivo**: sulla scheda del cliente compare
  "L'orario scelto è passato: scegline un altro." con "Cambia", che apre
  "Modifica" con l'elenco già aperto. Salvando altro senza toccare la data,
  l'orario passato non si toglie da solo.
- Del destinatario (nome, cognome, telefono) non si dice nulla al
  professionista (CLAUDE.md §5 punto 9): se cambia solo quello, resta la riga
  di sempre e nessun avviso. Salvare senza cambiare nulla non scrive nulla.
- I consigli "Domanda in zona" dell'agenda leggono già `preferredDate`: si
  aggiornano da soli.

**Secondo giro** (migliorie scelte da Luca: 1 sì, 2 sì, 3 no, 4 sì):
- nell'elenco di "Modifica" l'orario di prima ha il pallino "scelto prima"
  (stesso `marked` di WeekSlotPicker del "chiesto dal cliente");
- la riga "L'orario scelto è passato" con "Cambia" si vede anche a scheda chiusa;
- la campanella e l'email del professionista aprono proprio quella richiesta
  (`/dashboard/richieste?open=…`);
- NON fatto (no di Luca): togliere dall'elenco le fasce di oggi già iniziate
  (resta la regola "una fascia vale fino alla sua fine").

**Verifica**:
- `apps/api/src/guided-requests/guided-request-change-slot.test.ts` (9 prove:
  cambio, email una ogni mezz'ora, orario preso, modalità non offerta,
  nessuna preferenza, solo descrizione, solo destinatario, nessun cambio,
  preventivo già arrivato). Tutte le prove dell'API verdi (1.873) e quelle di
  `packages/shared`.
- `e2e/tests/cambiare-orario-richiesta.spec.ts`: cambio da telefono e
  computer con "Orario cambiato" per il professionista e la riga da→a,
  orario passato, avviso nel modulo del preventivo aperto. Axe senza
  problemi gravi sull'elenco.
