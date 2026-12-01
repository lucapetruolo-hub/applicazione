# "Tocca a te": le cose da fare del cliente in Le mie richieste

**Richiesta** (Luca, 01/12/2026, thread "Creare una pagina Oggi per il
cliente"): "per il cliente potremo creare una pagina stile Oggi del
professionista dove sono elencate le cose che deve fare, del tipo segnalare
il lavoro terminato o altro che può essere utile". Proposte tre strade con le
foto (A riquadro in Le mie richieste, B pagina Oggi nuova, C scheda "Da
fare"); Luca ha scelto la **A** "con tutte le migliorie che ritieni".

**Decisione**:

- **Niente pagina nuova**: il cliente entra di rado, ha da 1 a 10 richieste e
  arriva già su Le mie richieste dalle email e dalle notifiche. In cima alla
  pagina, sopra le schede di stato, il riquadro **"Tocca a te"** con il numero
  rosso, fatto con le stesse righe di "Ti stanno aspettando" in Oggi del
  professionista (classi `today-*` di `globals.css`): etichetta, chi e che
  mestiere, una riga di spiegazione, un pulsante. Da telefono le prime 3, dal
  computer 5, poi "Mostra le altre". Sotto, il **prossimo appuntamento**.
  Senza niente da fare una riga verde "Niente da fare per ora". Con una sola
  richiesta il riquadro non c'è: la sua scheda è già aperta con l'azione.
- **Una voce per richiesta**, la più urgente, in quest'ordine: problema
  segnalato (rimborso proposto o risposta del professionista in chat), nuova
  data proposta dal professionista, lavoro finito prima del giorno fissato da
  confermare, acconto o saldo online da pagare (non quando il saldo parte da
  solo sulla carta), lavoro annullato che il professionista chiede di
  riaprire, preventivi arrivati, lavoro finito da confermare (solo dopo la
  fine dell'appuntamento, anche nei lavori di più giorni), recensione da
  lasciare, recensione da correggere, messaggio del professionista senza
  risposta. Le richieste archiviate non contano. Niente avvisi sulle
  recensioni fermate (decisione già presa).
- **Il pulsante fa l'azione**: "Lavoro terminato" apre la scheda con la
  conferma già aperta (`?terminato=<id>`), "Lascia una recensione" la
  recensione (`?recensione=<id>`, ora anche con la scheda già aperta), "Paga"
  va dritto al pagamento di Stripe, "Rispondi" sul messaggio apre la chat; le
  altre voci aprono la scheda della richiesta.
- **Messaggi senza risposta**: nuovo `GET /guided-requests/chat-threads/awaiting-my-reply`
  (`TimelineService.listAwaitingReplyForClient`), il contrario di "Ti stanno
  aspettando": ultime due settimane, ultima parola scritta a mano dal
  professionista (`chatTurnOfClient`), solo con professionisti ancora in
  gioco, mai il testo. "Non serve risposta" (`POST /guided-requests/:id/chat/:professionalProfileId/no-reply-needed`)
  la toglie finché il professionista non riscrive: tabella nuova
  `client_chat_reply_dismissals` (migrazione solo additiva).
- **Un solo calcolo** in `packages/shared/src/clientToDo.ts` (`clientToDos`,
  `nextClientAppointment`), usato dal riquadro, dal pallino del menu e, in
  futuro, dall'app.
- **Migliorie scelte con la A**: pallino su "Le mie richieste" nel menu (laterale,
  barra da telefono e tendina dell'account) quando c'è qualcosa in "Tocca a
  te" (`useNavAttention`, numero tenuto in `apps/web/src/lib/clientToDoCount.ts`:
  Le mie richieste lo scrive a ogni ricarica, le altre pagine lo chiedono al
  massimo ogni 2 minuti); "Da rispondere" non ha più il numero rosso, mostra il
  suo numero come le altre schede: il numero rosso è uno solo, quello di
  "Tocca a te".

- **Le 4 migliorie approvate da Luca** ("Effettua le 4 migliorie", stesso
  giorno):
  - il pallino del menu si legge "Da fare" per il cliente ("Da completare"
    resta per il professionista, `navAttentionLabel`);
  - sulla home, per il cliente con qualcosa da fare, la barra "Hai N cose da
    fare" con "Vedi" (`HomeClientToDo`). Sta **in basso e galleggia** invece
    che in cima: il numero arriva dopo l'apertura e una riga sopra la ricerca
    farebbe saltare la pagina (CLS). Si nasconde con la ✕ per la visita e
    mentre si scrive; il codice si scarica solo per il cliente con accesso;
  - **"Com'è andata?"** sul lavoro da confermare: "Tutto bene" apre la
    conferma, "C'è stato un problema" apre la segnalazione (`?problema=<id>`),
    solo finché si può ancora segnalare (`issueTypesAllowed`);
  - sui preventivi arrivati **da quando aspettano** ("Arrivato ieri",
    "Il primo aspetta da 3 giorni"), a giorni di calendario italiani.
- Mentre la pagina carica, al posto del riquadro c'è la sua sagoma, così le
  schede di stato non vengono spinte giù (Lighthouse in CI misurava CLS 0,52).

**Verifica**: `packages/shared/src/clientToDo.test.ts`,
`packages/shared/src/todayToDo.test.ts` (`chatTurnOfClient`),
`apps/api/src/timeline/timeline-awaiting-client-reply.test.ts`,
`e2e/tests/tocca-a-te-cliente.spec.ts` (ordine delle voci, "Mostra l'altra"
da telefono, prossimo appuntamento, "Non serve risposta", "Tutto bene"
che apre la conferma, "C'è stato un problema", barra sulla home, pallino "Da fare", pallino nel menu, accessibilità con axe, riga verde
senza niente da fare). Foto in `anteprime/da-fare-cliente/fatto/`.
