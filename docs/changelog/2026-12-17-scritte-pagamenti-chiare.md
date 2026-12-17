# Scritte più vecchie sui pagamenti: sei correzioni dalla lettura a freddo

**Richiesta** (Luca, 17/12/2026, thread "Imparare da TaskRabbit, Thumbtack e
simili"). Dopo "ci sono troppi difetti, ricontrolla bene tutto, fai delle prove
come se fossi allo scuro" le due letture a freddo fatte per "Pagamento
protetto" (docs/changelog/2026-12-17-pagamento-protetto-limiti.md) avevano
trovato difetti anche in scritte più vecchie. Proposti a Luca in otto scelte;
alle scelte 3-8 ha risposto "si tutte, per la 8 senza la riga" (niente riga
"Diretto: il sito non tiene soldi"). Le scelte 1 e 2 (tenere il nome
"Pagamento protetto", bollino "Acconto protetto") aspettano la sua risposta.

**Decisione**:
1. **Pagina per i professionisti** (scelta 3, `PerProfessionistiContent.tsx`).
   Il titolo "Il cliente paga l'acconto prima. Tu lavori tranquillo." faceva
   credere di incassare l'acconto prima di cominciare. Ora: "Il cliente paga
   l'acconto quando accetta. Tu lo ricevi a lavoro terminato.", e sotto "I
   soldi non ti arrivano prima di cominciare: restano in attesa fino a lavoro
   terminato." Nei tre passi: l'acconto si calcola sul prezzo minimo se il
   prezzo è da-a, e "Il bonifico parte quando il cliente conferma che il
   lavoro è terminato, o 7 giorni dopo che l'hai chiuso se non segnala
   problemi" al posto di "Il bonifico parte alla conferma".
2. **"A lavoro finito" nella finestra "Accetta il preventivo"** (scelta 4,
   `quoteAutoBalanceHint` in `packages/shared/src/onlinePayments.ts`,
   `QuoteAcceptSummary.tsx`). Prima "In automatico, sulla stessa carta": non
   diceva chi sceglie la cifra dentro la forbice né se il cliente può dire la
   sua. Ora dice quello che il sito fa già: "Il prezzo finale lo scrive il
   professionista a lavoro finito. Fino a 80,00 € (il minimo del preventivo)
   l'addebito parte subito sulla stessa carta; se è di più ti avvisiamo e hai
   48 ore per dire se va bene, poi l'addebito parte." Con il prezzo unico:
   "Quando il professionista chiude il lavoro, in automatico sulla stessa
   carta." Nessun cambiamento a come funziona l'addebito.
3. **Home** (scelta 5, `QualitySection.tsx`). "Assistenza e rimborso"
   prometteva un rimborso che dipende dall'esito della segnalazione. Ora
   "Assistenza se qualcosa va storto. Con il pagamento online segnali il
   problema: se la segnalazione è accolta ti torna tutto o una parte di quello
   che hai pagato."
4. **Mai "confermi il lavoro"** (scelta 6): si leggeva anche "accetti il
   preventivo". Ora "confermi che il lavoro è terminato" nello stato del
   pagamento per cliente e professionista (`JobPaymentStatus.tsx`), nella
   scelta del modo di pagare (`jobPaymentChoiceCopy`), in "Com'è andata?"
   (`clientToDo.ts`) e in cinque email (`notification-emails.ts`: quattro frasi,
   il pulsante "Conferma che è terminato" e l'oggetto del promemoria).
   `pnpm lint` ora ferma "conferma il lavoro" e "a lavoro confermato"
   (`controlla-glossario.mjs`, riga nuova in `docs/glossario.md`): le ultime
   due email le ha trovate questo controllo.
5. **Modulo del preventivo del professionista** (scelta 7, `RequestCard.tsx`).
   "Acconto online 20 %" stava sotto "Tutto diretto" e il costo non era
   scritto. Ora i modi online vengono prima, subito sotto ci sono la
   percentuale dell'acconto, l'importo e la riga "Su quello che il cliente
   paga online tratteniamo il 7% + IVA. Sul pagamento diretto nulla." con il
   link "Come vieni pagato" (`ONLINE_FEE_QUOTE_NOTE`); "Tutto diretto" viene
   dopo. Il blocco sparisce se è scelto solo il diretto.
6. **"oppure" tra i modi di pagare** nella scheda del preventivo (scelta 8,
   `PaymentChoice.tsx`): tre righe una sotto l'altra si leggevano come tre
   cose da pagare tutte. Senza la riga sul diretto, come deciso.

**Motivo**. Sono frasi sui soldi: chi le capisce male si aspetta soldi prima
del lavoro (professionista) o un addebito diverso da quello che arriva
(cliente). Nessuna promette più di quello che il sito fa: i tempi vengono
dalle costanti del codice (`ONLINE_RELEASE_DAYS`,
`BALANCE_AUTO_CHARGE_WAIT_HOURS`, `ONLINE_APP_FEE_PERCENT`).

**Verifica**.
- Prove a unità: `packages/shared/src/protectedPayment.test.ts` (le tre frasi
  di "A lavoro finito", la riga del costo, nessun "confermi il lavoro") e
  `clientToDo.test.ts`. Falliscono senza le correzioni.
- Prove nel browser, telefono e computer: `e2e/tests/scritte-pagamenti-chiare.spec.ts`
  (titolo e passi della pagina per i professionisti, punto della home,
  "oppure" solo tra più modi, frase della finestra, posto e contenuto del
  blocco dell'acconto nel modulo, controllo di accessibilità axe) e
  `prima-di-accettare.spec.ts` (la frase nuova sta nel riquadro senza
  sporgere).
- `pnpm lint` del sito senza la correzione di `JobPaymentStatus.tsx` si ferma
  su quattro righe (provato).
- Lettura a freddo di dieci schermate da parte di un lettore senza codice né
  contesto: capite giuste le domande su quando arriva l'acconto, chi lo
  decide, quando parte il bonifico, a quali condizioni tornano i soldi,
  quanti modi di pagare ci sono e a quale si riferisce il bollino. Dalla
  lettura è uscita la seconda versione della frase delle 48 ore (prima "Sopra
  80,00 € hai 48 ore": non diceva 80 di che cosa né che fino al minimo
  l'addebito parte subito).
- Non verificato: le email dal vivo (solo le prove dei modelli) e la tenuta
  legale del nome "Pagamento protetto" (domanda A70 per l'avvocato).

**Restano aperti** (proposti a Luca, non fatti): nel modulo la percentuale
dell'acconto sta sotto la seconda casella online e può sembrare solo sua; il
modulo non dice che anche l'acconto arriva a lavoro terminato; "7% + IVA
tutto compreso" nella pagina per i professionisti; "48 ore" e "7 giorni"
nello stesso riquadro; i 7 giorni contati con parole diverse per cliente e
professionista.
