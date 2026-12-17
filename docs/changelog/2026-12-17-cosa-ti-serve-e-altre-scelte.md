# "Cosa ti serve per iscriverti" e altre quattro scelte dal confronto dei moduli

**Richiesta** (Luca, 17/12/2026, thread "Imparare da TaskRabbit, Thumbtack e
simili"): dopo il confronto dei moduli di richiesta e di iscrizione di
TaskRabbit Italia, Thumbtack, ProntoPro e Instapro
(`analisi/concorrenti/moduli-richiesta-iscrizione.md` nei file del progetto),
Luca ha scelto: "1 sì" (cosa serve per iscriversi), "2a sì" (suggerimento sul
materiale, nessun campo nuovo), "3a sì" (lavori terminati per mestiere), "6
sì" (correggere "documento e selfie"), "7 sì" (invito a confermare il telefono
subito dopo l'invio). No al calcolo dei guadagni e all'albero di domande.

**Decisione**:
1. **"Cosa ti serve per iscriverti"** in `/per-professionisti`, nell'ultima
   fascia, prima del pulsante: documento d'identità, codice fiscale o partita
   IVA, una carta, un conto corrente. Ogni riga dice quando serve (la verifica
   prima del primo preventivo, il conto solo per i pagamenti online): nessuna
   blocca la creazione dell'account. TaskRabbit lo dice in un elenco prima di
   cominciare; da noi si scopriva un passo alla volta.
2. **Suggerimento "Se il materiale ce l'hai già, scrivilo qui."** subito
   sotto il campo "Descrivi il lavoro", solo nei mestieri con pezzi
   (`MATERIAL_HINT_CATEGORY_SLUGS`, `showsMaterialHint` in
   `packages/shared/src/categories.ts`), e sparisce quando il cliente ne ha
   già scritto. Nessun campo e nessun passo in più: la domanda vera di
   ProntoPro ("chi fornisce il pezzo") resta un no.
3. **Lavori terminati per mestiere** sul profilo pubblico, sotto il totale:
   "di cui Idraulico: 8 · Climatizzazione e caldaie: 4" (`completedJobsByTrade`,
   `packages/shared/src/completedJobsByTrade.ts`). Solo con almeno due
   mestieri e almeno un lavoro terminato in ognuno, e solo per i lavori nati
   da una richiesta del sito (quelli segnati a mano in agenda non hanno un
   mestiere): per questo "di cui". Mai uno zero accanto a un mestiere.
4. **Promessa del badge "Verificato" senza "selfie"**: piede, home, pagine di
   città e domanda frequente dicono "identità del professionista controllata
   con un documento"
   (`VERIFIED_BADGE_PROMISE`). Dal 10/12/2026 chi non vuole il confronto del
   volto sceglie il controllo a mano
   (docs/changelog/2026-12-10-verifica-a-mano.md): "documento e selfie" non
   era più vero per tutti. I testi che spiegano al professionista il percorso
   di serie (documento e selfie, 2 minuti) restano.
5. **Invito a confermare il telefono nella pagina "Richiesta inviata"**, tra
   "Cosa succede adesso" e il pulsante: lo stesso `PhoneConfirmInvite` di "Le
   mie richieste" (docs/changelog/2026-12-16-telefono-confermato.md), solo con
   WhatsApp acceso sul sito e numero non confermato. Oggi, senza le chiavi di
   Meta, non compare.

**Dati e costi**: nessun dato nuovo raccolto. I lavori per mestiere sono un
conto su lavori già pubblici nel totale; l'API legge in più solo il codice del
mestiere di richieste che caricava già. Nessun servizio nuovo.

**Verifica**:
- `packages/shared`: `materialHint.test.ts`, `completedJobsByTrade.test.ts`,
  `verifiedBadgePromise.test.ts`.
- `e2e/tests/cosa-ti-serve-e-altre-scelte.spec.ts` (telefono e computer):
  elenco con quattro righe sopra il pulsante e senza errori axe; piede e home
  senza "selfie"; suggerimento presente per l'idraulico, collegato al campo
  per il lettore di schermo, assente dopo averne scritto e assente per le
  pulizie; invito dopo l'invio solo con WhatsApp acceso; riga per mestiere
  con lavori in tutti e due i mestieri e assente con lavori in uno solo.
- Non provato dal vivo: l'invito con un codice vero (WhatsApp è spento).

**Dopo la lettura "al buio"** (stesso giorno, vedi
docs/changelog/2026-12-17-pagamento-protetto-limiti.md): le scritte di questa
voce sono state fatte leggere a chi non conosce il sito e ritoccate dove non si
capivano. Il suggerimento sul materiale sta subito sotto il campo e dice "qui";
la riga dei lavori per mestiere ha i due punti e i nomi interi dei mestieri; la
promessa del badge dice di chi è l'identità; "Cosa ti serve" dice che il
documento si fotografa col telefono in 2 minuti, quando parte l'addebito
dell'abbonamento e che il conto può essere in banca o alle Poste; l'invito a
confermare il telefono dice cosa leggono i professionisti ("Telefono
confermato", non il numero).
